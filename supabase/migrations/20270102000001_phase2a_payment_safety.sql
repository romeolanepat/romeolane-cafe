-- Phase 2a: payment safety. Adds columns, tables and server-only functions, and updates four Phase 1 functions.
begin;

alter table public.bookings
  add column cancel_reason text check (cancel_reason in ('expired', 'released', 'order_failed', 'staff')),
  add column refund_needed boolean not null default false,
  add column refund_status text check (refund_status in ('pending', 'processed', 'failed')),
  add column refunded_paise integer not null default 0,
  add column reconciled_at timestamptz;
create unique index bookings_razorpay_payment_id_key on public.bookings (razorpay_payment_id) where razorpay_payment_id is not null;

/* anything a person has to look at: money without a booking, wrong amounts, refunds owed */
create table public.payment_alerts (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('unknown_order', 'mismatch', 'refund_needed', 'duplicate_payment', 'refund_failed')),
  razorpay_order_id text, razorpay_payment_id text, amount_paise integer, booking_id uuid,
  resolved_at timestamptz, resolved_by uuid,
  unique nulls not distinct (kind, razorpay_order_id, razorpay_payment_id)
);
alter table public.payment_alerts enable row level security;
revoke all on public.payment_alerts from anon, authenticated;
grant select on public.payment_alerts to authenticated;
create policy "staff reads" on public.payment_alerts for select to authenticated using ((select public.is_staff()));

create table private.webhook_events (event_id text primary key, event text not null, processed_at timestamptz not null default now());
create table private.refunds (refund_id text primary key, payment_id text not null, amount_paise integer not null, status text not null);
alter table private.webhook_events enable row level security;
alter table private.refunds enable row level security;
alter table private.app_config add column cron_key text not null default encode(extensions.gen_random_bytes(32), 'hex');

create function private.alert(p_kind text, p_order text, p_payment text, p_amount int, p_booking uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.payment_alerts (kind, razorpay_order_id, razorpay_payment_id, amount_paise, booking_id)
  values (p_kind, p_order, p_payment, p_amount, p_booking) on conflict do nothing
$$;

/* is there still room for this cancelled booking? The caller holds the date lock. */
create function private.room_for(p_date date, p_time time, p_party int) returns boolean
language sql stable security definer set search_path = 'public' as $$
  select p_date >= (now() at time zone 'Asia/Kolkata')::date
     and not exists (select 1 from public.blackout_dates where day = p_date)
     and public.cap_used(p_date) + case when public.cap_unit() = 'guests' then p_party else 1 end <= public.day_cap(p_date)
     and (public.slot_cap(p_date, p_time) is null
          or public.cap_used(p_date, p_time) + case when public.cap_unit() = 'guests' then p_party else 1 end <= public.slot_cap(p_date, p_time))
$$;

/* THE one place a booking becomes paid. Used by verify, the webhook and the scheduled check. Safe to repeat. */
create function public.apply_payment(p_order text, p_payment text, p_amount int, p_currency text) returns text
language plpgsql security definer set search_path = '' as $$
declare b public.bookings; v_date date;
begin
  select booking_date into v_date from public.bookings where razorpay_order_id = p_order;
  if v_date is null then
    perform private.alert('unknown_order', p_order, p_payment, p_amount, null);
    return 'unknown_order';
  end if;
  perform pg_advisory_xact_lock(hashtext('booking:' || v_date::text));
  select * into b from public.bookings where razorpay_order_id = p_order for update;

  if p_currency is distinct from 'INR' or p_amount is distinct from b.advance_paise then
    perform private.alert('mismatch', p_order, p_payment, p_amount, b.id);
    return 'mismatch';
  end if;
  if b.payment_status = 'paid' then
    if b.razorpay_payment_id = p_payment then return 'already'; end if;
    perform private.alert('duplicate_payment', p_order, p_payment, p_amount, b.id);
    return 'duplicate_payment';
  end if;

  update public.bookings set payment_status = 'paid', razorpay_payment_id = p_payment, paid_at = now() where id = b.id;
  if b.status <> 'cancelled' then return 'paid'; end if;

  /* the money arrived after the hold was let go: give the table back if there is room, never if staff cancelled it */
  if b.cancel_reason is distinct from 'staff' and private.room_for(b.booking_date, b.booking_time, b.party_size) then
    update public.bookings set status = 'pending', cancel_reason = null where id = b.id;
    return 'restored';
  end if;
  update public.bookings set refund_needed = true where id = b.id;
  perform private.alert('refund_needed', p_order, p_payment, p_amount, b.id);
  return 'refund_needed';
end $$;

/* refunds only move forward: a late "created" event never undoes "processed" */
create function public.apply_refund(p_refund text, p_payment text, p_amount int, p_status text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_done int; v_status text;
begin
  if p_status not in ('pending', 'processed', 'failed') then return 'ignored'; end if;
  insert into private.refunds as r values (p_refund, p_payment, p_amount, p_status)
  on conflict (refund_id) do update set status = excluded.status where r.status = 'pending';
  select id into v_id from public.bookings where razorpay_payment_id = p_payment;
  if v_id is null then return 'unknown_payment'; end if;
  select coalesce(sum(amount_paise) filter (where status = 'processed'), 0),
         case when bool_or(status = 'pending') then 'pending' when bool_or(status = 'processed') then 'processed' else 'failed' end
    into v_done, v_status from private.refunds where payment_id = p_payment;
  update public.bookings set refunded_paise = v_done, refund_status = v_status,
         refund_needed = refund_needed and v_done < coalesce(advance_paise, 0) where id = v_id;
  if v_status = 'failed' then perform private.alert('refund_failed', null, p_payment, p_amount, v_id); end if;
  return v_status;
end $$;

/* Duplicate check and processing are ONE transaction: if processing fails, nothing is recorded and Razorpay sends it again. */
create function public.process_webhook(p_event_id text, p_event text, p_data jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare v_pay jsonb := p_data -> 'payment' -> 'entity'; v_ref jsonb := p_data -> 'refund' -> 'entity'; v_out text := 'ignored';
begin
  insert into private.webhook_events (event_id, event) values (p_event_id, p_event) on conflict (event_id) do nothing;
  if not found then return 'duplicate'; end if;
  if p_event in ('payment.captured', 'order.paid') and v_pay ->> 'status' = 'captured' and v_pay ->> 'order_id' is not null then
    v_out := public.apply_payment(v_pay ->> 'order_id', v_pay ->> 'id', (v_pay ->> 'amount')::int, v_pay ->> 'currency');
  elsif p_event in ('refund.created', 'refund.processed', 'refund.failed') and v_ref is not null then
    v_out := public.apply_refund(v_ref ->> 'id', v_ref ->> 'payment_id', (v_ref ->> 'amount')::int,
      case p_event when 'refund.processed' then 'processed' when 'refund.failed' then 'failed' else coalesce(v_ref ->> 'status', 'pending') end);
  end if;
  return v_out;
end $$;

/* ---------- holds: cancelled only after Razorpay has been asked ---------- */
create function public.order_info(p_order text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('order', razorpay_order_id, 'amount', advance_paise) from public.bookings where razorpay_order_id = p_order
$$;

create function public.release_allowed(p_order text, p_token text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.bookings b join private.holds h on h.booking_id = b.id
    where b.razorpay_order_id = p_order and b.status = 'pending' and b.payment_status = 'unpaid'
      and h.release_hash = extensions.digest(convert_to(coalesce(p_token, ''), 'UTF8'), 'sha256'))
$$;

/* what the scheduled job must ask Razorpay about: open holds, and holds let go in the last two days (a late payment) */
create function public.holds_to_check(p_limit int) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_mins int; v jsonb;
begin
  select hold_minutes into v_mins from private.app_config;
  with due as (
    select id from public.bookings
     where payment_status = 'unpaid' and created_at > now() - interval '2 days'
       and (reconciled_at is null or reconciled_at < now() - interval '4 minutes')
     order by reconciled_at nulls first, created_at limit p_limit for update skip locked),
  marked as (update public.bookings b set reconciled_at = now() from due where b.id = due.id
    returning b.id, b.razorpay_order_id, b.status, b.created_at)
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'order', razorpay_order_id, 'pending', status = 'pending',
           'age_minutes', floor(extract(epoch from now() - created_at) / 60), 'hold_minutes', v_mins)), '[]'::jsonb)
    into v from marked;
  return v;
end $$;

create function public.expire_hold(p_booking uuid) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.bookings set status = 'cancelled', cancel_reason = 'expired'
   where id = p_booking and status = 'pending' and payment_status = 'unpaid'
     and created_at < now() - make_interval(mins => (select hold_minutes from private.app_config));
  return found;
end $$;

create function public.cron_check(p_key text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.app_config where cron_key = p_key)
$$;

/* payments whose refunds should be looked up */
create function public.refunds_to_check(p_limit int) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(razorpay_payment_id), '[]'::jsonb) from (
    select razorpay_payment_id from public.bookings
     where razorpay_payment_id is not null and (refund_needed or refund_status = 'pending') limit p_limit) x
$$;

create function public.staff_resolve_alert(p_id bigint) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'Not allowed' using errcode = '42501'; end if;
  update public.payment_alerts set resolved_at = now(), resolved_by = auth.uid() where id = p_id and resolved_at is null;
end $$;

/* ---------- Phase 1 functions, now recording why a booking was cancelled ---------- */
create or replace function public.cancel_hold(p_booking uuid) returns void language sql security definer set search_path = '' as $$
  update public.bookings set status = 'cancelled', cancel_reason = 'order_failed'
   where id = p_booking and status = 'pending' and payment_status = 'unpaid'
$$;

create or replace function public.release_hold(p_order text, p_token text) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.bookings b set status = 'cancelled', cancel_reason = 'released' from private.holds h
   where b.razorpay_order_id = p_order and h.booking_id = b.id
     and h.release_hash = extensions.digest(convert_to(coalesce(p_token, ''), 'UTF8'), 'sha256')
     and b.status = 'pending' and b.payment_status = 'unpaid';
  return found;
end $$;

create or replace function public.staff_set_booking_status(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = 'public' as $$
begin
  if not public.is_staff() then raise exception 'Not allowed' using errcode = '42501'; end if;
  update public.bookings set status = p_status, cancel_reason = case when p_status = 'cancelled' then 'staff' end where id = p_id;
end $$;

/* same as before, except that it no longer cancels old holds itself (the scheduled job does, after asking Razorpay),
   and holds past their time no longer count against the per-address and per-date hold limits */
create or replace function public.book_hold(p_ip text, p_test_code text, p_release_token text, p_booking jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c private.app_config; k bytea := private.ip_hash(p_ip);
  v_date date := (p_booking ->> 'date')::date; v_party int := (p_booking ->> 'party')::int;
  v_digits text := right(regexp_replace(coalesce(p_booking ->> 'phone', ''), '\D', '', 'g'), 10);
  v_id uuid; v_paise int; v_since timestamptz;
begin
  if not private.may_book(p_test_code) then raise exception 'Online booking is closed for now.' using errcode = 'P0001'; end if;
  if coalesce(char_length(p_release_token), 0) < 32 then raise exception 'Bad request' using errcode = '22023'; end if;
  if v_date is null or v_party is null then raise exception 'Choose a date and the number of guests' using errcode = '22023'; end if;
  select * into c from private.app_config;
  v_since := now() - make_interval(mins => c.hold_minutes);

  perform pg_advisory_xact_lock(hashtext('hold-ip:' || encode(k, 'hex')));
  perform pg_advisory_xact_lock(hashtext('booking:' || v_date::text));

  if (select count(*) from private.holds h join public.bookings b on b.id = h.booking_id
       where h.ip_hash = k and b.status = 'pending' and b.payment_status = 'unpaid' and b.created_at > v_since) >= c.holds_per_ip then
    raise exception 'You already have a booking waiting for payment. Please finish it or try again in 15 minutes.' using errcode = 'P0001';
  end if;
  if (select coalesce(sum(party_size), 0) from public.bookings
       where booking_date = v_date and status = 'pending' and payment_status = 'unpaid' and created_at > v_since) + v_party > c.held_guests_per_day then
    raise exception 'Many tables are being paid for on that day right now. Please try again in a few minutes.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.bookings where booking_date = v_date and status <> 'cancelled'
       and right(regexp_replace(phone, '\D', '', 'g'), 10) = v_digits) >= 3 then
    raise exception 'There are already bookings for this phone number on that day' using errcode = 'P0001';
  end if;

  v_id := (public.create_booking(
    p_booking ->> 'name', p_booking ->> 'phone', p_booking ->> 'email', v_date, (p_booking ->> 'time')::time, v_party,
    p_booking ->> 'floor', p_booking ->> 'occasion', p_booking ->> 'notes', nullif(p_booking ->> 'event', '')::uuid) ->> 'id')::uuid;

  v_paise := (case when v_party = 1 then 500 else v_party * 500 - 1 end) * 100;
  update public.bookings set payment_status = 'unpaid', advance_paise = v_paise where id = v_id;
  insert into private.holds (booking_id, release_hash, ip_hash)
  values (v_id, extensions.digest(convert_to(p_release_token, 'UTF8'), 'sha256'), k);
  return jsonb_build_object('id', v_id, 'amount', v_paise);
end $$;

revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.apply_payment(text,text,int,text), public.apply_refund(text,text,int,text),
  public.process_webhook(text,text,jsonb), public.order_info(text), public.release_allowed(text,text), public.holds_to_check(int),
  public.expire_hold(uuid), public.cron_check(text), public.refunds_to_check(int), public.staff_resolve_alert(bigint)
  from public, anon, authenticated;
grant execute on function public.apply_payment(text,text,int,text), public.apply_refund(text,text,int,text),
  public.process_webhook(text,text,jsonb), public.order_info(text), public.release_allowed(text,text), public.holds_to_check(int),
  public.expire_hold(uuid), public.cron_check(text), public.refunds_to_check(int)
  to service_role;
grant execute on function public.staff_resolve_alert(bigint) to authenticated;   -- checks the staff role inside

commit;
