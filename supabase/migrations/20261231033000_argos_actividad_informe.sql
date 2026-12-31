-- Un registro por persona y dia, sin enviar al navegador miles de rutas.
-- Se conserva el alcance de informes y se vuelve a comprobar el de imagen.
create or replace function public.argos_actividad_informe(_dia date, _semana boolean default false)
returns table (
  persona uuid, nombre text, dia date, capturas bigint, revisadas bigint, ia bigint,
  ultima timestamptz, ruta text, nas boolean, revision timestamptz, actividad text, senales jsonb
)
language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
  with limites as materialized (
    select (select auth.uid()) lector,
      case when _semana then date_trunc('week',_dia::timestamp)::date else _dia end inicio,
      (now() at time zone 'America/Bogota')::date hoy
    from public.monitor_config cfg
    where cfg.id=1 and cfg.empresa_por_turno=(select public.current_tenant_id())
      and (select auth.uid()) is not null and isfinite(_dia)
      and _dia <= (now() at time zone 'America/Bogota')::date
  ), periodo as materialized (
    select lector,inicio,least(hoy+1,inicio+case when _semana then 7 else 1 end) fin
    from limites
  ), equipo as materialized (
    select e.user_id, p.full_name, d.inicio, d.fin
    from periodo d cross join lateral public.argos_equipo_informe(d.lector,d.inicio,d.fin,false) e
    join public.profiles p on p.id=e.user_id
    where public.argos_puede_ver_foto(d.lector,e.user_id)
  ), fotos as (
    select e.user_id,e.full_name,(c.created_at at time zone 'America/Bogota')::date fecha,
      c.id,c.created_at,c.analizado,c.juzgada_por,coalesce(c.en_nas,false) en_nas,
      case when c.en_nas then c.nas_path else c.path end archivo,
      left(nullif(btrim(c.veredicto),''),200) descripcion,
      c.analizado and c.fuera_de_lugar and c.perdonado is not true
        and c.juzgada_por is distinct from 'filtro_igual' revisar
    from equipo e join public.monitor_capturas c on c.user_id=e.user_id
    where c.tipo='pantalla' and c.created_at>=(e.inicio::timestamp at time zone 'America/Bogota')
      and c.created_at<(e.fin::timestamp at time zone 'America/Bogota')
  )
  select f.user_id,coalesce(f.full_name,'')::text,f.fecha,count(*),
    count(*) filter(where f.analizado),
    count(*) filter(where f.analizado and f.juzgada_por in ('argos','argos_azar','ia_chica')),
    max(f.created_at),(array_agg(f.archivo order by f.created_at desc,f.id))[1],
    (array_agg(f.en_nas order by f.created_at desc,f.id))[1],
    max(f.created_at) filter(where f.analizado and f.descripcion is not null),
    (array_agg(f.descripcion order by f.created_at desc,f.id)
      filter(where f.analizado and f.descripcion is not null))[1],
    coalesce(jsonb_agg(jsonb_build_object('hora',f.created_at,'motivo',f.descripcion,
      'ruta',f.archivo,'nas',f.en_nas) order by f.created_at desc,f.id)
      filter(where f.revisar),'[]'::jsonb)
  from fotos f group by f.user_id,f.full_name,f.fecha
  order by max(f.created_at) desc,f.user_id
$$;
revoke all on function public.argos_actividad_informe(date,boolean) from public,anon,authenticated;
grant execute on function public.argos_actividad_informe(date,boolean) to authenticated;

-- El aviso del lunes debe abrir la semana cerrada aunque se consulte mas tarde.
create or replace function public.argos_entregar_informes(_periodo text)
returns int language plpgsql security definer set search_path=public,pg_temp as $$
declare
  corte date := (now() at time zone 'America/Bogota')::date;
  fila record;
  n int := 0;
begin
  perform pg_advisory_xact_lock(hashtext('maven.argos.informes'),hashtext(_periodo));
  for fila in select * from public.argos_preparar_informes(_periodo,corte) loop
    if not exists(select 1 from public.notifications a
      where a.user_id=fila.destino and a.type=fila.tipo and a.title=fila.titulo) then
      if _periodo='semana' then
        fila.enlace:='/argos/resumen?vista=semana&dia='||to_char(date_trunc('week',corte::timestamp)::date-7,'YYYY-MM-DD');
      end if;
      perform public.argos_caso_avisar(fila.destino,fila.tipo,fila.titulo,fila.detalle,fila.enlace,null,'medium');
      n:=n+1;
    end if;
  end loop;
  return n;
end $$;
revoke all on function public.argos_entregar_informes(text) from public,anon,authenticated;
