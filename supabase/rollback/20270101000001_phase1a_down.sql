-- Undo Phase 1a. Run only after the old payments function and site are back. No booking rows are touched.
begin;
drop function if exists public.submit_enquiry(text,jsonb), public.release_hold(text,text), public.cancel_hold(uuid),
  public.attach_order(uuid,text), public.book_hold(text,text,text,jsonb), public.booking_open(), public.api_quota(text), public.api_gate(text,text,text);
drop schema if exists private cascade;
commit;
