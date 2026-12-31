-- Maven recuperado. Usar únicamente las capturas admitidas por argos_mi_turno.
-- Los lectores de la web siguen sujetos a los permisos actuales de expediente.
-- Las entregas automáticas son solo para el jefe directo y el dueño del espacio.
-- No tocar jefes_directos (lo usan también otros circuitos de RR. HH.).
create or replace function public.argos_equipo_informe(
  _lector uuid, _desde date, _fin date, _automatico boolean
) returns table(user_id uuid, pantallas bigint, revisadas bigint)
language sql stable security definer set search_path=public,pg_temp as $$
  with muestras as materialized (
    select c.user_id,count(*) n,count(*) filter(where c.analizado) vistas
    from public.monitor_capturas c
    where c.tipo='pantalla' and c.created_at>=(_desde::timestamp at time zone 'America/Bogota')
      and c.created_at<(_fin::timestamp at time zone 'America/Bogota')
    group by c.user_id
  )
  select distinct m.user_id,m.n,m.vistas
  from public.monitor_config cfg
  join public.tenant_members l on l.tenant_id=cfg.empresa_por_turno and l.user_id=_lector
  join public.profiles lector on lector.id=l.user_id and lector.deleted_at is null
  join public.tenant_members t on t.tenant_id=l.tenant_id and t.user_id<>l.user_id
  join muestras m on m.user_id=t.user_id
  join public.profiles p on p.id=t.user_id and p.deleted_at is null
  where cfg.id=1 and not public.es_dueno(t.user_id)
    and not exists(select 1 from public.personas_borrador_marcas b where b.user_id in (l.user_id,t.user_id) and b.deshabilitada)
    and exists(select 1 from public.posiciones_borrador_personas a join public.posiciones_borrador b
      on b.id=a.posicion_id where a.user_id=t.user_id and b.tenant_id=t.tenant_id and b.activa
      and b.nombre in ('Chatter','Chatter Supervisor'))
    and (exists(select 1 from public.tenant_owners o where o.tenant_id=l.tenant_id and o.user_id=l.user_id)
      or (public.posicion_persona_en_alcance(l.user_id,t.user_id,'N:argos.expediente')
        and (not _automatico or exists (
          select 1 from public.personas_grupo a
          join public.grupos_empresa g on g.id=a.grupo_id and g.tenant_id=a.tenant_id
          join public.personas_grupo j on j.tenant_id=a.tenant_id and j.grupo_id=g.padre_id
          where a.tenant_id=l.tenant_id and a.user_id=t.user_id and j.user_id=l.user_id))))
$$;
revoke all on function public.argos_equipo_informe(uuid,date,date,boolean) from public,anon,authenticated;

-- La página conserva el formato original. Los hallazgos automáticos no se
-- convierten en faltas. No se envían nombres ni imágenes en las notificaciones.
create or replace function public.argos_resumen_dia(_dia date)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare
  lector uuid := auth.uid();
  equipo uuid[];
  r jsonb;
  visibles jsonb;
  n int;
begin
  if not exists(select 1 from public.monitor_config where id=1 and empresa_por_turno is not null) then
    return public.argos_resumen_de(array(select user_id from public.argos_vigilables()),_dia);
  end if;
  select coalesce(array_agg(e.user_id),'{}'::uuid[]) into equipo
    from public.argos_equipo_informe(lector,_dia,_dia+1,false) e;
  if cardinality(equipo)=0 then
    return jsonb_build_object('dia',_dia,'medidas',0,'casos',0,'peores','[]'::jsonb,'mejores','[]'::jsonb);
  end if;
  r := public.argos_resumen_de(equipo,_dia);
  select count(*) into n from public.argos_casos c where c.dia=_dia and c.user_id=any(equipo)
    and public.argos_caso_visible(lector,c.user_id,c.veredicto);
  select coalesce(jsonb_agg(x.v order by x.ord),'[]'::jsonb) into visibles
    from jsonb_array_elements(r->'peores') with ordinality x(v,ord)
    where x.v->>'veredicto'='cometio' and public.argos_caso_visible(lector,(x.v->>'user_id')::uuid,'cometio');
  return r||jsonb_build_object('peores',visibles,'casos',n);
end $$;

create or replace function public.argos_tendencia_semana(_lunes date default null)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare
  lunes date := coalesce(_lunes,date_trunc('week',now() at time zone 'America/Bogota')::date);
  equipo uuid[];
begin
  if not exists(select 1 from public.monitor_config where id=1 and empresa_por_turno is not null) then
    return public.argos_tendencia_de(array(select user_id from public.argos_vigilables()),lunes);
  end if;
  equipo := array(select user_id from public.argos_equipo_informe(auth.uid(),lunes-7,lunes,false)
                  intersect select user_id from public.argos_equipo_informe(auth.uid(),lunes-14,lunes-7,false));
  if cardinality(equipo)=0 then
    return jsonb_build_object('semana',lunes-7,'comparadas',0,'mejoran','[]'::jsonb,'empeoran','[]'::jsonb);
  end if;
  return public.argos_tendencia_de(equipo,lunes);
end $$;

-- Vista previa sin escrituras. El lunes muestra la cobertura de la semana
-- cerrada, aunque aún no haya dos semanas con cinco horas por persona.
create or replace function public.argos_preparar_informes(_periodo text,_corte date)
returns table(destino uuid, tipo text, titulo text, detalle text, enlace text)
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare
  semanal boolean := _periodo='semana';
  fin date := case when semanal then date_trunc('week',_corte::timestamp)::date else _corte+1 end;
  inicio date := fin-case when semanal then 7 else 1 end;
  fila record;
  comparables uuid[];
  tendencia jsonb;
begin
  if _periodo is null or _periodo not in ('dia','semana') or _corte is null then raise exception 'Periodo no válido'; end if;
  for fila in
    with lectores as (
      select o.user_id from public.tenant_owners o join public.monitor_config c on c.id=1 and o.tenant_id=c.empresa_por_turno
      union
      select j.user_id from public.personas_grupo j join public.monitor_config c on c.id=1 and j.tenant_id=c.empresa_por_turno
      join public.grupos_empresa g on g.tenant_id=j.tenant_id and g.padre_id=j.grupo_id
    )
    select l.user_id, array_agg(e.user_id) gente, sum(e.pantallas) total, sum(e.revisadas) revisadas
    from lectores l cross join lateral public.argos_equipo_informe(l.user_id,inicio,fin,true) e
    where exists(select 1 from public.monitor_config where id=1 and activo_por_turno)
    group by l.user_id
  loop
    destino := fila.user_id;
    tipo := case when semanal then 'argos_tendencia_semana' else 'argos_resumen_dia' end;
    titulo := case when semanal then 'Argos · Semana del ' else 'Argos · Resumen del ' end || to_char(inicio,'DD/MM/YYYY');
    detalle := format('%s personas con capturas. %s de %s pantallas revisadas, incluidos los filtros automáticos.',
                      cardinality(fila.gente),fila.revisadas,fila.total);
    enlace := '/argos/resumen?dia='||to_char(inicio,'YYYY-MM-DD');
    if semanal then
      comparables := array(select e.user_id from public.argos_equipo_informe(destino,inicio-7,inicio,true) e where e.user_id=any(fila.gente));
      tendencia := case when cardinality(comparables)>0 then public.argos_tendencia_de(comparables,fin)
                         else '{"comparadas":0}'::jsonb end;
      detalle := detalle || case when (tendencia->>'comparadas')::int>0
        then format(' %s personas con dos semanas comparables.',tendencia->>'comparadas')
        else ' Aún faltan dos semanas con al menos 5 h medidas por persona en cada una para comparar.' end;
      enlace := '/argos/resumen?vista=semana';
    end if;
    return next;
  end loop;
end $$;
revoke all on function public.argos_preparar_informes(text,date) from public,anon,authenticated;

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
      perform public.argos_caso_avisar(fila.destino,fila.tipo,fila.titulo,fila.detalle,fila.enlace,null,'medium');
      n:=n+1;
    end if;
  end loop;
  return n;
end $$;
revoke all on function public.argos_entregar_informes(text) from public,anon,authenticated;

-- Conservar los dos trabajos originales, sus identificadores e historial.
do $jobs$
declare j record;
begin
  if not exists(select 1 from public.monitor_config where id=1 and empresa_por_turno is not null and activo_por_turno)
    then return; end if;
  if coalesce(current_setting('cron.timezone',true),'GMT') not in ('GMT','UTC','Etc/UTC') then
    raise exception 'Revisar la zona de cron'; end if;
  if (select count(*) from cron.job where jobname in ('argos-resumen-dia','argos-tendencia-semana'))<>2 then
    raise exception 'Faltan los dos trabajos originales de informes'; end if;
  for j in select * from cron.job where jobname in ('argos-resumen-dia','argos-tendencia-semana') loop
    if j.jobname='argos-resumen-dia' then
      perform cron.alter_job(j.jobid,schedule:='55 4 * * *',command:=$d$select public.argos_entregar_informes('dia');$d$,active:=true);
    else
      perform cron.alter_job(j.jobid,schedule:='0 12 * * 1',command:=$s$select public.argos_entregar_informes('semana');$s$,active:=true);
    end if;
  end loop;
  -- Restituir las dos reglas de aplicaciones de escritorio del 09/12.
  -- No aprobar un título web, modificar una decisión existente ni sustituir un rechazo.
  insert into public.argos_apps_trabajo(campo,patron,aprobado,contenedor,nota)
    values ('app','Maven',true,false,'Maven'),('app','Blu App',true,false,'Blu App')
    on conflict (campo,patron) do nothing;
end $jobs$;
