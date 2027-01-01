-- Phase 1a: ADDITIVE. New private schema and server-only functions. The live site keeps working after this step alone.
begin;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table private.app_config (
  id boolean primary key default true check (id),           -- exactly one row
  bookings_open boolean not null default false,             -- the server-side switch; closed until turned on
  test_code_hash bytea,                                    -- SHA-256 of the tester code, null = no testers
  hash_key bytea not null default extensions.gen_random_bytes(32),
  ip_per_hour int not null default 8,
  ip_per_day int not null default 20,
  all_per_hour int not null default 60,
  holds_per_ip int not null default 2,                     -- unpaid holds one address may keep at once
  held_guests_per_day int not null default 36,             -- guests that unpaid holds may take from one date
  hold_minutes int not null default 15
);
insert into private.app_config default values;

create table private.rate_counters (
  scope text not null, key bytea not null, window_start timestamptz not null, hits int not null default 1,
  primary key (scope, key, window_start)
);

create table private.holds (
  booking_id uuid primary key references public.bookings (id) on delete cascade,
  release_hash bytea not null,                             -- SHA-256 of the token only the guest's browser holds
  ip_hash bytea not null,                                  -- keyed hash, never the address itself
  created_at timestamptz not null default now()
);
create index holds_ip_idx on private.holds (ip_hash);

alter table private.app_config enable row level security;
alter table private.rate_counters enable row level security;
alter table private.holds enable row level security;

create function private.ip_hash(p_ip text) returns bytea language sql stable security definer set search_path = '' as $$
  select extensions.hmac(convert_to(coalesce(p_ip, 'unknown'), 'UTF8'), hash_key, 'sha256') from private.app_config
$$;

create function private.may_book(p_test_code text) returns boolean language sql stable security definer set search_path = '' as $$
  select bookings_open
      or (test_code_hash is not null and p_test_code is not null
          and test_code_hash = extensions.digest(convert_to(p_test_code, 'UTF8'), 'sha256'))
  from private.app_config
$$;

/* counts one request in a fixed window; true while within the limit. Atomic: one upsert. */
create function private.hit(p_scope text, p_key bytea, p_seconds int, p_max int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_hits int;
begin
  insert into private.rate_counters as r (scope, key, window_start)
  values (p_scope, p_key, to_timestamp(floor(extract(epoch from now()) / p_seconds) * p_seconds))
  on conflict (scope, key, window_start) do update set hits = r.hits + 1
  returning hits into v_hits;
  return v_hits <= p_max;
end $$;

/* Run in the SQL editor to choose the tester code. It is never stored in plain text. */
create function private.set_test_code(p_code text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_code is not null and char_length(p_code) < 12 then raise exception 'Use at least 12 characters'; end if;
  update private.app_config set test_code_hash =
    case when p_code is null then null else extensions.digest(convert_to(p_code, 'UTF8'), 'sha256') end;
end $$;
revoke all on all functions in schema private from public, anon, authenticated;

/* ---------- called only by the Edge Functions ---------- */

/* First call of every request, in its own transaction so that refused attempts are still counted. */
create function public.api_gate(p_scope text, p_ip text, p_test_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare c private.app_config; k bytea := private.ip_hash(p_ip); v_ok boolean;
begin
  select * into c from private.app_config;
  delete from private.rate_counters where window_start < now() - interval '2 days';
  v_ok := private.hit(p_scope || ':hour', k, 3600, c.ip_per_hour);
  v_ok := private.hit(p_scope || ':day', k, 86400, c.ip_per_day) and v_ok;
  if not v_ok then return 'limited'; end if;
  if not private.may_book(p_test_code) then return 'closed'; end if;
  return 'ok';
end $$;

/* The site-wide limit is counted only after Turnstile has passed, so that bots failing it cannot use it up. */
create function public.api_quota(p_scope text) returns boolean language sql security definer set search_path = '' as $$
  select private.hit(p_scope || ':all', '\x00'::bytea, 3600, all_per_hour) from private.app_config
$$;

create function public.booking_open() returns boolean language sql stable security definer set search_path = '' as $$
  select bookings_open from private.app_config
$$;

/* Makes an unpaid hold: switch, limits, the existing booking rules, amount and release token, all in one transaction. */
create function public.book_hold(p_ip text, p_test_code text, p_release_token text, p_booking jsonb) returns jsonb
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

create function public.attach_order(p_booking uuid, p_order text) returns void language sql security definer set search_path = '' as $$
  update public.bookings set razorpay_order_id = p_order
   where id = p_booking and razorpay_order_id is null and status = 'pending' and payment_status = 'unpaid'
$$;

/* when Razorpay cannot create the order */
create function public.cancel_hold(p_booking uuid) returns void language sql security definer set search_path = '' as $$
  update public.bookings set status = 'cancelled' where id = p_booking and status = 'pending' and payment_status = 'unpaid'
$$;

/* the guest closed the payment window: needs that booking's own token, and never touches paid or confirmed bookings */
create function public.release_hold(p_order text, p_token text) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.bookings b set status = 'cancelled' from private.holds h
   where b.razorpay_order_id = p_order and h.booking_id = b.id
     and h.release_hash = extensions.digest(convert_to(coalesce(p_token, ''), 'UTF8'), 'sha256')
     and b.status = 'pending' and b.payment_status = 'unpaid';
  return found;
end $$;

create function public.submit_enquiry(p_test_code text, p_enquiry jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_digits text := right(regexp_replace(coalesce(p_enquiry ->> 'phone', ''), '\D', '', 'g'), 10);
  v_date date := nullif(p_enquiry ->> 'date', '')::date;
begin
  if not private.may_book(p_test_code) then raise exception 'Online enquiries are closed for now.' using errcode = 'P0001'; end if;
  if v_date is not null and (v_date < (now() at time zone 'Asia/Kolkata')::date or v_date > (now() at time zone 'Asia/Kolkata')::date + 730) then
    raise exception 'Choose a date in the future' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('enquiry:' || v_digits));
  if (select count(*) from public.enquiries where created_at > now() - interval '1 day'
       and right(regexp_replace(phone, '\D', '', 'g'), 10) = v_digits) >= 3 then
    raise exception 'We already have your enquiries. We will be in touch.' using errcode = 'P0001';
  end if;
  return public.create_enquiry(p_enquiry ->> 'name', p_enquiry ->> 'phone', p_enquiry ->> 'email', p_enquiry ->> 'type',
    (p_enquiry ->> 'guests')::int, v_date, p_enquiry ->> 'message', p_enquiry ->> 'budget');
end $$;

revoke all on function public.api_gate(text,text,text), public.api_quota(text), public.booking_open(), public.book_hold(text,text,text,jsonb),
  public.attach_order(uuid,text), public.cancel_hold(uuid), public.release_hold(text,text), public.submit_enquiry(text,jsonb)
  from public, anon, authenticated;
grant execute on function public.api_gate(text,text,text), public.api_quota(text), public.booking_open(), public.book_hold(text,text,text,jsonb),
  public.attach_order(uuid,text), public.cancel_hold(uuid), public.release_hold(text,text), public.submit_enquiry(text,jsonb)
  to service_role;

commit;
