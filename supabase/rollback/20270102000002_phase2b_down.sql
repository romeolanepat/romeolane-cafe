begin;
grant update on public.bookings to authenticated;
create policy "owner updates" on public.bookings for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));
commit;
