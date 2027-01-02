-- Solo lectura para el servicio de Argos. No concede permisos sobre Storage.
-- El nombre puede venir del dispositivo. La antigüedad se comprueba en el servidor.
create function public.argos_pantallas_sueltas_vencidas()
returns table (id uuid, ruta text, version text, creada timestamptz)
language sql stable security invoker
set search_path = ''
as $$
  with candidatas as materialized (
    select o.id, o.name as ruta, o.version::text as version, o.created_at as creada
    from storage.objects o
    where o.bucket_id = 'monitor-capturas'
      and o.created_at >= timestamptz '2026-12-30 00:00:00-05'
      and o.created_at < now() - interval '720 hours'
      and o.updated_at < now() - interval '720 hours'
      and o.version is not null
      and o.owner_id = split_part(o.name, '/', 1)
      and o.metadata ->> 'mimetype' = 'image/jpeg'
      and o.name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9]{4}-[0-9]{2}-[0-9]{2}/pantalla/[0-9]{13}[.]jpg$'
      and split_part(o.name, '/', 2) >= '2026-12-30'
  )
  select o.id, o.ruta, o.version, o.creada
  from candidatas o
  where not exists (select from public.monitor_capturas c where c.path = o.ruta)
    and not exists (select from public.monitor_eventos e where e.captura_path = o.ruta)
  order by o.creada, o.id
  limit 25
$$;
revoke all on function public.argos_pantallas_sueltas_vencidas() from public, anon, authenticated;
grant execute on function public.argos_pantallas_sueltas_vencidas() to service_role;
