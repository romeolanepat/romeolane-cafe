-- Phase 1b: run AFTER the new Edge Functions and website are live. Closes the direct API.
begin;
do $$ begin
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('create_booking', 'create_enquiry')) <> 2 then
    raise exception 'Unexpected overloads of create_booking / create_enquiry: review before revoking';
  end if;
end $$;
revoke execute on function public.create_booking(text,text,text,date,time,integer,text,text,text,uuid) from public, anon, authenticated;
revoke execute on function public.create_enquiry(text,text,text,text,integer,date,text,text) from public, anon, authenticated;
grant execute on function public.create_booking(text,text,text,date,time,integer,text,text,text,uuid) to service_role;
grant execute on function public.create_enquiry(text,text,text,text,integer,date,text,text) to service_role;
commit;
