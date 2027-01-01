-- Undo Phase 1b: gives visitors the direct database calls again (the old, open behaviour).
begin;
grant execute on function public.create_booking(text,text,text,date,time,integer,text,text,text,uuid) to anon, authenticated;
grant execute on function public.create_enquiry(text,text,text,text,integer,date,text,text) to anon, authenticated;
commit;
