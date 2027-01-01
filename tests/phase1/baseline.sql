-- Stand-in for the live database as it was on 1 January 2027 (structure only, no data): enough for the booking API.
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create schema extensions; create extension pgcrypto schema extensions;
grant usage on schema extensions, public, auth to anon, authenticated, service_role;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;

create table public.settings (key text primary key, value jsonb not null);
insert into public.settings values ('cap_unit','"guests"'),('default_daily_cap','180'),('weekday_percent','70'),('weekend_percent','50');
create table public.blackout_dates (day date primary key, reason text, created_at timestamptz not null default now());
create table public.booking_caps (day date primary key, max_bookings int not null);
create table public.slot_caps (day date, slot time, max_count int not null, primary key (day, slot));
create table public.events (id uuid primary key default gen_random_uuid(), title text not null, published boolean not null default true);
create table public.bookings (
  id uuid primary key default gen_random_uuid(), user_id uuid, name text not null, phone text not null, email text,
  booking_date date not null, booking_time time not null, party_size int not null, floor_pref text not null default 'No preference',
  occasion text, notes text, status text not null default 'pending' check (status in ('pending','confirmed','cancelled')),
  created_at timestamptz not null default now(), event_id uuid,
  payment_status text not null default 'none' check (payment_status in ('none','unpaid','paid')),
  advance_paise int, razorpay_order_id text unique, razorpay_payment_id text, paid_at timestamptz);
create table public.enquiries (
  id uuid primary key default gen_random_uuid(), user_id uuid, name text not null, phone text not null, email text,
  event_type text not null, guests int not null, event_date date, message text, status text not null default 'new',
  created_at timestamptz not null default now(), budget text);
alter table public.bookings enable row level security; alter table public.enquiries enable row level security;

create function public.cap_unit() returns text language sql stable security definer set search_path to 'public' as $$
  select case when (select value #>> '{}' from settings where key = 'cap_unit') = 'guests' then 'guests' else 'tables' end $$;
create function public.day_cap(p_day date) returns integer language sql stable security definer set search_path to 'public' as $$
  select coalesce((select max_bookings from booking_caps where day = p_day),
    floor(coalesce((select (value #>> '{}')::numeric from settings where key = 'default_daily_cap'), 180)
      * case when extract(isodow from p_day) in (6, 7) then coalesce((select (value #>> '{}')::numeric from settings where key = 'weekend_percent'), 50)
             else coalesce((select (value #>> '{}')::numeric from settings where key = 'weekday_percent'), 70) end / 100)::integer) $$;
create function public.cap_used(p_day date, p_slot time default null) returns integer language sql stable security definer set search_path to 'public' as $$
  select coalesce(case when public.cap_unit() = 'guests' then sum(party_size) else count(*) end, 0)::int
  from bookings where booking_date = p_day and status <> 'cancelled' and (p_slot is null or booking_time = p_slot) $$;
create function public.slot_cap(p_day date, p_slot time) returns integer language sql stable security definer set search_path to 'public' as $$
  select coalesce((select max_count from slot_caps where day = p_day and slot = p_slot),
                  (select (value #>> '{}')::int from settings where key = 'default_slot_cap')) $$;

create function public.create_booking(p_name text, p_phone text, p_email text, p_date date, p_time time, p_party integer, p_floor text, p_occasion text, p_notes text, p_event uuid default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare
  v_ist timestamp := now() at time zone 'Asia/Kolkata';
  v_today date := v_ist::date;
  v_id uuid; v_event uuid;
  v_name text := trim(coalesce(p_name, ''));
  v_phone text := trim(coalesce(p_phone, ''));
  v_email text := trim(coalesce(p_email, ''));
  v_floor text := coalesce(nullif(trim(p_floor), ''), 'No preference');
  v_add int; v_cap int; v_used int; v_scap int;
begin
  if char_length(v_name) < 1 or char_length(v_name) > 100 then raise exception 'Please add your name' using errcode = '22023'; end if;
  if length(regexp_replace(v_phone, '\D', '', 'g')) < 10 or char_length(v_phone) > 20 then raise exception 'Please add a valid phone number' using errcode = '22023'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then raise exception 'Please add a valid email for your confirmation' using errcode = '22023'; end if;
  if p_date is null or p_date < v_today or p_date > v_today + 90 then raise exception 'Choose a date within the next 90 days' using errcode = '22023'; end if;
  if p_time is null or p_time not in (time '12:00', time '13:30', time '15:00', time '16:30', time '18:00', time '19:30', time '21:00', time '22:30') then raise exception 'Choose one of the listed times' using errcode = '22023'; end if;
  if p_date = v_today and p_time <= v_ist::time then raise exception 'That time has already passed' using errcode = '22023'; end if;
  if p_party is null or p_party < 1 or p_party > 12 then raise exception 'For groups over 12, please message us on WhatsApp' using errcode = '22023'; end if;
  if v_floor not in ('No preference','First floor','Second floor') then raise exception 'Invalid floor' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtext('booking:' || p_date::text));
  if exists (select 1 from blackout_dates where day = p_date) then
    raise exception 'We are not taking bookings on that date. Please choose another date.' using errcode = 'P0001';
  end if;
  v_add := case when public.cap_unit() = 'guests' then p_party else 1 end;
  v_cap := public.day_cap(p_date); v_used := public.cap_used(p_date);
  if v_used >= v_cap then raise exception 'Bookings are full for this day. Please choose another date.' using errcode = 'P0001'; end if;
  if v_used + v_add > v_cap then raise exception 'There is not enough space left on that day for a party of %. Please choose another date.', p_party using errcode = 'P0001'; end if;
  v_scap := public.slot_cap(p_date, p_time);
  if v_scap is not null and public.cap_used(p_date, p_time) + v_add > v_scap then
    raise exception 'That time is full. Please choose another time.' using errcode = 'P0001';
  end if;
  if (select count(*) from bookings where phone = v_phone and booking_date = p_date and status <> 'cancelled') >= 3 then
    raise exception 'There are already bookings for this phone number on that day' using errcode = 'P0001';
  end if;
  select id into v_event from events where id = p_event and published;
  insert into bookings (user_id, name, phone, email, booking_date, booking_time, party_size, floor_pref, occasion, notes, event_id)
  values (auth.uid(), v_name, v_phone, v_email, p_date, p_time, p_party, v_floor,
          nullif(left(trim(coalesce(p_occasion, '')), 40), ''), nullif(left(trim(coalesce(p_notes, '')), 500), ''), v_event)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'status', 'pending');
end $function$;

create function public.create_enquiry(p_name text, p_phone text, p_email text, p_type text, p_guests integer, p_date date, p_message text, p_budget text default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare v_id uuid; v_name text := trim(coalesce(p_name, '')); v_phone text := trim(coalesce(p_phone, ''));
begin
  if char_length(v_name) < 1 or char_length(v_name) > 100 then raise exception 'Please add your name' using errcode = '22023'; end if;
  if length(regexp_replace(v_phone, '\D', '', 'g')) < 10 or char_length(v_phone) > 20 then raise exception 'Please add a valid phone number' using errcode = '22023'; end if;
  if p_email is not null and trim(p_email) <> '' and p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Please add a valid email' using errcode = '22023'; end if;
  if p_type not in ('Birthday','Party','Corporate','Anniversary','Other') then raise exception 'Choose an event type' using errcode = '22023'; end if;
  if p_guests is null or p_guests < 1 or p_guests > 500 then raise exception 'Add the number of guests' using errcode = '22023'; end if;
  if (select count(*) from enquiries where phone = v_phone and created_at > now() - interval '1 day') >= 3 then
    raise exception 'We already have your enquiries. We will be in touch.' using errcode = 'P0001';
  end if;
  insert into enquiries (user_id, name, phone, email, event_type, guests, event_date, message, budget)
  values (auth.uid(), v_name, v_phone, nullif(trim(p_email), ''), p_type, p_guests, p_date,
          nullif(left(trim(coalesce(p_message, '')), 1500), ''), nullif(left(trim(coalesce(p_budget, '')), 40), ''))
  returning id into v_id;
  return jsonb_build_object('id', v_id);
end $function$;

-- the same grants as live
revoke all on function public.cap_unit(), public.day_cap(date), public.cap_used(date,time), public.slot_cap(date,time),
  public.create_booking(text,text,text,date,time,integer,text,text,text,uuid), public.create_enquiry(text,text,text,text,integer,date,text,text) from public;
grant execute on function public.create_booking(text,text,text,date,time,integer,text,text,text,uuid) to anon, authenticated, service_role;
grant execute on function public.create_enquiry(text,text,text,text,integer,date,text,text) to anon, authenticated;
