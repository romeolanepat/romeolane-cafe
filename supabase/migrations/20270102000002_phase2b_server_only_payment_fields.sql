-- Phase 2b: staff and owner browser sessions can no longer edit bookings directly. Status changes go through
-- staff_set_booking_status; payment fields are written only by the server.
begin;
revoke insert, update, delete on public.bookings from anon, authenticated;
drop policy if exists "owner updates" on public.bookings;
commit;
