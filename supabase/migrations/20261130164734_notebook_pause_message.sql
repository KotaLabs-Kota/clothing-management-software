-- Expose only the current pause message to signed-in shop users, not the audit trail.
-- No changes to pause state, role membership, stored records or photograph retention.
begin;
create or replace function public.notebook_access() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 return (select jsonb_build_object(
  'is_admin',public.notebook_is_admin(),'paused',c.paused,
  'media_verified',c.media_verified,'changed_at',c.changed_at,
  'pause_reason',case when c.paused then (
   select a.reason from notebook_private.audit a
   where a.action='pause' and a.target='shop' order by a.id desc limit 1
  ) else null end
 ) from notebook_private.control c where c.singleton);
end$$;
revoke all on function public.notebook_access() from public,anon,authenticated,service_role;
grant execute on function public.notebook_access() to authenticated;
commit;
