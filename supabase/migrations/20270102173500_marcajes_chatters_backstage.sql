-- Solo la función del servidor de Maven puede invocar esta lectura.
-- La llave de Backstage no concede acceso a otras rutas ni contiene permisos de escritura.
create or replace function public.backstage_horas_chatters(_huella text, _mes date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  llave public.api_keys%rowtype;
  uso record;
  hasta date;
  salida jsonb;
begin
  select * into llave from public.api_keys
  where key_hash = _huella and revoked_at is null and (expires_at is null or expires_at > now())
    and scopes = array['backstage:horas:read']::text[] and cardinality(ip_whitelist) = 0;
  if not found or not exists(select 1 from public.profiles where id=llave.acts_as_user_id and is_owner and deleted_at is null)
    then return jsonb_build_object('status',403); end if;
  select * into uso from public.api_key_consumir(llave.id);
  if uso.usuario_activo is not true then return jsonb_build_object('status',403); end if;
  if uso.permitido is not true then return jsonb_build_object('status',429); end if;
  -- Los informes de Cowork originales suman por usuario, sin agencia.
  if (select count(*) from public.tenants) <> 1 then return jsonb_build_object('status',409); end if;
  hasta := least((_mes + interval '1 month')::date - 1,(now() at time zone 'America/Bogota')::date);
  if _mes is null or extract(day from _mes) <> 1 or _mes > hasta then return jsonb_build_object('status',400); end if;
  with equipo as materialized (
    select p.id, lower(trim(u.email)) correo
    from public.profiles p join auth.users u on u.id=p.id
    where p.deleted_at is null and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now())
      and lower(u.email) like '%@maven-ai.me'
      and exists(select 1 from public.tenant_members t where t.user_id=p.id and t.tenant_id=llave.tenant_id)
      and exists(select 1 from public.user_roles r where r.user_id=p.id and r.role='Chatter')
  ), bloques as (
    select _mes + i inicio, least(_mes+i+6,hasta) fin from generate_series(0,hasta-_mes,7) i
  ), horas as materialized (
    select b.inicio,h.* from bloques b cross join lateral public.cowork_tiempo_diario(b.inicio,b.fin,null,500,0) h
  ), pausas as materialized (
    select b.inicio,p.* from bloques b cross join lateral public.cowork_pausas_resumen(b.inicio,b.fin,null,null,2000,0) p
  ), marcajes as (
    -- Solo los relojes del equipo autorizado. Incluye el cruce de mes y las entradas antiguas aún abiertas.
    select e.id,jsonb_agg(jsonb_build_object('entrada',t.inicio,'salida',t.fin) order by t.inicio desc) marcas
    from equipo e join public.turno_marcas t on t.user_id=e.id
    where t.inicio < ((hasta+1)::timestamp at time zone 'America/Bogota')
      and t.inicio <= now()
      and (t.inicio >= (_mes::timestamp at time zone 'America/Bogota')
        or t.fin >= (_mes::timestamp at time zone 'America/Bogota') or t.fin is null)
    group by e.id
  ), diarios as (
    select e.id, jsonb_agg(jsonb_build_object(
      'fecha',h.dia,'activo',h.seg_activo,'pausa',h.seg_pausa,'sinCamara',h.seg_sin_camara,
      'sinPantalla',h.seg_sin_pantalla,'fuera',h.seg_fuera_de_camara,
      'bano',coalesce(p.seg_bano,0),'descanso',coalesce(p.seg_break,0),'almuerzo',coalesce(p.seg_almuerzo,0)
    ) order by h.dia) dias from equipo e join horas h on h.user_id=e.id
    left join pausas p on p.user_id=h.user_id and p.dia=h.dia group by e.id
  )
  select case when exists(select 1 from horas group by inicio having count(*)>=500)
    or exists(select 1 from pausas group by inicio having count(*)>=2000)
    then jsonb_build_object('status',503)
    else jsonb_build_object('status',200,'mes',to_char(_mes,'YYYY-MM'),'hasta',hasta,
      'personas',coalesce(jsonb_agg(jsonb_build_object('correo',e.correo,'marcas',coalesce(m.marcas,'[]'::jsonb),'dias',coalesce(d.dias,'[]'::jsonb))),'[]'::jsonb)) end
  into salida from equipo e left join diarios d on e.id=d.id left join marcajes m on e.id=m.id;
  return salida;
end;
$$;
revoke all on function public.backstage_horas_chatters(text,date) from public,anon,authenticated;
grant execute on function public.backstage_horas_chatters(text,date) to service_role;
