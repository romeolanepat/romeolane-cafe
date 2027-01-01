-- Undo Phase 2a. First redeploy the Phase 1 payments function. Payment records added since are dropped with the columns.
begin;
create or replace function public.cancel_hold(p_booking uuid) returns void language sql security definer set search_path = '' as $$
  update public.bookings set status = 'cancelled' where id = p_booking and status = 'pending' and payment_status = 'unpaid'
$$;
create or replace function public.release_hold(p_order text, p_token text) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.bookings b set status = 'cancelled' from private.holds h
   where b.razorpay_order_id = p_order and h.booking_id = b.id
     and h.release_hash = extensions.digest(convert_to(coalesce(p_token, ''), 'UTF8'), 'sha256')
     and b.status = 'pending' and b.payment_status = 'unpaid';
  return found;
end $$;
create or replace function public.book_hold(p_ip text, p_test_code text, p_release_token text, p_booking jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c private.app_config; k bytea := private.ip_hash(p_ip);
  v_date date := (p_booking ->> 'date')::date; v_party int := (p_booking ->> 'party')::int;
  v_digits text := right(regexp_replace(coalesce(p_booking ->> 'phone', ''), '\D', '', 'g'), 10);
  v_id uuid; v_paise int;
begin
  if not private.may_book(p_test_code) then raise exception 'Online booking is closed for now.' using errcode = 'P0001'; end if;
  if coalesce(char_length(p_release_token), 0) < 32 then raise exception 'Bad request' using errcode = '22023'; end if;
  if v_date is null or v_party is null then raise exception 'Choose a date and the number of guests' using errcode = '22023'; end if;
  select * into c from private.app_config;

  perform pg_advisory_xact_lock(hashtext('hold-ip:' || encode(k, 'hex')));
  perform pg_advisory_xact_lock(hashtext('booking:' || v_date::text));      -- same lock create_booking takes

  update public.bookings set status = 'cancelled'
   where status = 'pending' and payment_status = 'unpaid' and created_at < now() - make_interval(mins => c.hold_minutes);

  if (select count(*) from private.holds h join public.bookings b on b.id = h.booking_id
       where h.ip_hash = k and b.status = 'pending' and b.payment_status = 'unpaid') >= c.holds_per_ip then
    raise exception 'You already have a booking waiting for payment. Please finish it or try again in 15 minutes.' using errcode = 'P0001';
  end if;
  if (select coalesce(sum(party_size), 0) from public.bookings
       where booking_date = v_date and status = 'pending' and payment_status = 'unpaid') + v_party > c.held_guests_per_day then
    raise exception 'Many tables are being paid for on that day right now. Please try again in a few minutes.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.bookings where booking_date = v_date and status <> 'cancelled'
       and right(regexp_replace(phone, '\D', '', 'g'), 10) = v_digits) >= 3 then
    raise exception 'There are already bookings for this phone number on that day' using errcode = 'P0001';
  end if;

  v_id := (public.create_booking(
    p_booking ->> 'name', p_booking ->> 'phone', p_booking ->> 'email', v_date, (p_booking ->> 'time')::time, v_party,
    p_booking ->> 'floor', p_booking ->> 'occasion', p_booking ->> 'notes', nullif(p_booking ->> 'event', '')::uuid) ->> 'id')::uuid;

  -- advance: ₹500 for one guest, otherwise guests x 500 - 1
  v_paise := (case when v_party = 1 then 500 else v_party * 500 - 1 end) * 100;
  update public.bookings set payment_status = 'unpaid', advance_paise = v_paise where id = v_id;
  insert into private.holds (booking_id, release_hash, ip_hash)
  values (v_id, extensions.digest(convert_to(p_release_token, 'UTF8'), 'sha256'), k);
  return jsonb_build_object('id', v_id, 'amount', v_paise);
end $$;
create or replace function public.staff_set_booking_status(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = 'public' as $$
begin
  if not public.is_staff() then raise exception 'Not allowed' using errcode = '42501'; end if;
  update public.bookings set status = p_status where id = p_id;
end $$;
drop function public.apply_payment(text,text,int,text), public.apply_refund(text,text,int,text), public.process_webhook(text,text,jsonb),
  public.order_info(text), public.release_allowed(text,text), public.holds_to_check(int), public.expire_hold(uuid),
  public.cron_check(text), public.refunds_to_check(int), public.staff_resolve_alert(bigint);
drop function private.alert(text,text,text,int,uuid), private.room_for(date,time,int);
drop table public.payment_alerts, private.webhook_events, private.refunds;
drop index public.bookings_razorpay_payment_id_key;
alter table private.app_config drop column cron_key;
alter table public.bookings drop column cancel_reason, drop column refund_needed, drop column refund_status,
  drop column refunded_paise, drop column reconciled_at;
commit;
