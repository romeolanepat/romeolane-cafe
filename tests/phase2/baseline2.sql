-- More of the live database, needed by the Phase 2 tests: roles of staff and the direct update the owner could do.
create table public.staff (user_id uuid primary key, note text);
create table public.owners (user_id uuid primary key);
create function public.is_owner() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.owners where user_id = auth.uid()) $$;
create function public.is_staff() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.staff where user_id = auth.uid()) or public.is_owner() $$;
create function public.staff_set_booking_status(p_id uuid, p_status text) returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_staff() then raise exception 'Not allowed' using errcode = '42501'; end if;
  update public.bookings set status = p_status where id = p_id;
end $$;
revoke all on function public.staff_set_booking_status(uuid,text) from public;
grant execute on function public.staff_set_booking_status(uuid,text), public.is_staff(), public.is_owner() to authenticated;
grant select, update on public.bookings to authenticated;
create policy "read own or owner" on public.bookings for select to authenticated using (public.is_owner() or public.is_staff());
create policy "owner updates" on public.bookings for update to authenticated using (public.is_owner()) with check (public.is_owner());
insert into public.staff values ('00000000-0000-0000-0000-000000000001', 'desk');
insert into public.owners values ('00000000-0000-0000-0000-000000000002');
