-- La restauración anterior dejó las dos acciones internas disponibles para
-- clientes. Solo las invoca el servidor. Aplicar antes de generar secretos.
revoke execute on function public.internal_secret(text),public.expire_meeting_recordings()
  from public,anon,authenticated;
grant execute on function public.internal_secret(text),public.expire_meeting_recordings()
  to service_role;

