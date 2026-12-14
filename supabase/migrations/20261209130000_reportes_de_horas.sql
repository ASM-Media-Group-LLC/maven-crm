-- REPORTES DE HORAS (planilla, pieza 5 de 6; Alvaro, 09/12/2026).
-- Copiado de Hubstaff (Reports; docs/horarios-y-horas.md §23): «Totales por día»,
-- «Lo que se debe» y «Tiempo y actividad», con Enviar, Programar, Exportar y Columnas.
--
-- NO cambia nada de lo que ya se usa: solo LEE las horas guardadas (horas_dia), lo
-- puesto a mano (horas_dia_pagables, pieza 2) y los sueldos. No toca planilla_calcular,
-- el cierre del día, Argos ni el reloj.
--
-- Quién ve qué:
--   · cada persona, lo suyo;
--   · el jefe, a su equipo (puede_vigilar_a), sin montos;
--   · el Dueño y quien tiene «Planilla» en su Posición, a todos y con montos.
-- Enviar por correo y programar: solo el Dueño y quien tiene «Planilla» (los correos
-- pueden salir de la empresa).

-- ─── 1. Los datos del reporte ──────────────────────────────────────────────────
-- Un día por persona con sus horas a pagar; la extra se cuenta igual que la planilla
-- (por día o acumulada en la semana, solo a quien cobra por hora).
create or replace function public.reporte_horas_de(_tenant uuid, _yo uuid, _desde date, _hasta date,
                                                   _uids uuid[], _mi_monto boolean)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare gestor boolean; r jsonb;
begin
  if _tenant is null or _yo is null
     or not exists (select 1 from public.tenant_members m where m.user_id = _yo and m.tenant_id = _tenant) then
    raise exception 'No tienes acceso a estos reportes' using errcode = '42501';
  end if;
  if _desde is null or _hasta is null or _hasta < _desde or _hasta - _desde > 92 then
    raise exception 'El rango del reporte va de 1 a 93 días' using errcode = '22023';
  end if;
  gestor := public.es_dueno(_yo) or public.tiene_funcion(_yo, 'N:planilla.gestionar')
            or public.tiene_funcion(_yo, 'N:planilla.aprobar');

  with cfg as (
    select coalesce(c.extra_modo, 'no') as extra_modo, coalesce(c.extra_desde_h, 8) as desde_h,
           round(coalesce(c.extra_desde_h, 8) * 3600)::int as lim, coalesce(c.extra_factor, 1.5) as factor
      from (select 1) x left join public.planilla_config c on c.tenant_id = _tenant
  ), gente as (
    select p.id as uid, coalesce(nullif(btrim(p.full_name), ''), '—') as nombre, p.avatar_url,
           (gestor or (p.id = _yo and coalesce(_mi_monto, false))) as ve_monto
      from public.tenant_members m
      join public.profiles p on p.id = m.user_id and p.deleted_at is null
     where m.tenant_id = _tenant
       and (_uids is null or p.id = any(_uids))
       and (gestor or p.id = _yo or public.puede_vigilar_a(_yo, p.id))
  ), pag as (                            -- la semana entera, para el acumulado
    select h.user_id as uid, h.dia, h.a_pagar_seg as seg, h.estado, h.ajuste_seg,
           sum(h.a_pagar_seg) over (partition by h.user_id, date_trunc('week', h.dia) order by h.dia)::int as acum
      from public.horas_dia_pagables(_tenant, date_trunc('week', _desde)::date, _hasta) h
      join gente g on g.uid = h.user_id
  ), dias as (
    select w.uid, w.dia, w.seg, w.estado, w.ajuste_seg, s.tipo, s.monto, s.moneda,
           case when s.tipo is distinct from 'hora' then 0
                when cfg.extra_modo = 'dia' then greatest(0, w.seg - cfg.lim)
                when cfg.extra_modo = 'semana' then greatest(0, least(w.seg, w.acum - cfg.lim))
                else 0 end as extra,
           cfg.factor
      from pag w cross join cfg
      left join lateral public.planilla_sueldo_en(_tenant, w.uid, w.dia) s on true
     where w.dia between _desde and _hasta
       and (w.seg > 0 or w.ajuste_seg <> 0 or w.estado in ('tarde', 'falto'))
  )
  select jsonb_build_object(
    'desde', _desde, 'hasta', _hasta, 'gestor', gestor,
    'extra', (select jsonb_build_object('modo', cfg.extra_modo, 'desde_h', cfg.desde_h, 'factor', cfg.factor) from cfg),
    'personas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'user_id', g.uid, 'nombre', g.nombre, 'avatar_url', g.avatar_url,
               'tipo', case when g.ve_monto then v.tipo end,
               'monto', case when g.ve_monto then v.monto end,
               'moneda', case when g.ve_monto then v.moneda end) order by g.nombre, g.uid)
        from gente g
        left join lateral public.planilla_sueldo_en(_tenant, g.uid, _hasta) v on true), '[]'::jsonb),
    'dias', coalesce((
      select jsonb_agg(jsonb_build_object(
               'user_id', d.uid, 'dia', d.dia, 'seg', d.seg, 'extra_seg', d.extra, 'a_mano_seg', d.ajuste_seg,
               'estado', d.estado, 'entrada', h.entrada, 'salida', h.salida,
               'trabajo_seg', coalesce(h.trabajo_seg, 0), 'pausa_seg', coalesce(h.pausa_seg, 0),
               'descuento_seg', coalesce(h.descuento_seg, 0), 'tarde_min', coalesce(h.tarde_min, 0),
               'tarifa', case when g.ve_monto and d.tipo = 'hora' then d.monto end,
               'moneda', case when g.ve_monto and d.tipo = 'hora' then d.moneda end,
               'valor', case when g.ve_monto and d.tipo = 'hora'
                             then round((d.seg - d.extra) / 3600.0 * d.monto, 2)
                                  + round(d.extra / 3600.0 * d.monto * d.factor, 2) end)
             order by d.dia, g.nombre, d.uid)
        from dias d
        join gente g on g.uid = d.uid
        left join public.horas_dia h on h.user_id = d.uid and h.dia = d.dia), '[]'::jsonb))
    into r;
  return r;
end
$$;
revoke all on function public.reporte_horas_de(uuid, uuid, date, date, uuid[], boolean) from public, anon, authenticated;
grant execute on function public.reporte_horas_de(uuid, uuid, date, date, uuid[], boolean) to service_role;

-- Lo que llama la pantalla: mi empresa, yo, y mis montos solo si mi Posición ve «Mi pago».
create or replace function public.reporte_horas(_desde date, _hasta date, _uids uuid[] default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select public.reporte_horas_de(public.current_tenant_id(), (select auth.uid()), _desde, _hasta, _uids,
                                 public.planilla_mia_puedo());
$$;
revoke all on function public.reporte_horas(date, date, uuid[]) from public, anon;
grant execute on function public.reporte_horas(date, date, uuid[]) to authenticated;

-- ─── 2. Reportes programados ───────────────────────────────────────────────────
create table if not exists public.reportes_programados (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null,
  creado_por   uuid not null references auth.users(id) on delete cascade,
  reporte      text not null check (reporte in ('totales', 'debe', 'actividad')),
  nombre       text not null check (length(btrim(nombre)) between 1 and 80),
  correos      text[] not null check (cardinality(correos) between 1 and 20),
  mensaje      text not null default '' check (length(mensaje) <= 1000),
  formato      text not null default 'csv' check (formato in ('csv', 'pdf')),
  rango        text not null check (rango in ('ayer', 'esta_semana', 'semana_pasada', 'este_mes', 'mes_pasado', 'periodo_pasado')),
  frecuencia   text not null check (frecuencia in ('diario', 'semanal', 'mensual')),
  dia_semana   integer not null default 1 check (dia_semana between 1 and 7),   -- 1 = lunes
  dia_mes      integer not null default 1 check (dia_mes between 1 and 28),
  hora         integer not null default 8 check (hora between 0 and 23),        -- hora de Bogotá
  uids         uuid[],                                                         -- null = todas las personas
  activo       boolean not null default true,
  proxima_at   timestamptz not null,
  ultimo_at    timestamptz,
  ultimo_error text,
  creado_at    timestamptz not null default now()
);
comment on table public.reportes_programados is
  'Reportes de horas que se envían solos por correo (como «Schedule» de Hubstaff). Solo los crea el Dueño o quien tiene «Planilla».';
create index if not exists reportes_programados_proxima on public.reportes_programados (proxima_at) where activo;
alter table public.reportes_programados enable row level security;
revoke all on public.reportes_programados from anon, authenticated;

-- El próximo envío después de _desde, a la hora de Bogotá.
create or replace function public.reporte_proxima(_frecuencia text, _dia_semana integer, _dia_mes integer,
                                                  _hora integer, _desde timestamptz)
returns timestamptz language sql stable set search_path = public as $$
  with l as (select (_desde at time zone 'America/Bogota') as ahora),
       c as (select (l.ahora::date + n) as dia, l.ahora from l, generate_series(0, 62) n)
  select min((c.dia + make_interval(hours => _hora)) at time zone 'America/Bogota')
    from c
   where (c.dia + make_interval(hours => _hora)) > c.ahora
     and case _frecuencia when 'diario' then true
                          when 'semanal' then extract(isodow from c.dia) = _dia_semana
                          else extract(day from c.dia) = _dia_mes end;
$$;
revoke all on function public.reporte_proxima(text, integer, integer, integer, timestamptz) from public, anon, authenticated;

-- De qué día a qué día va un rango con nombre, visto desde _hoy.
create or replace function public.reporte_rango(_rango text, _hoy date, _frecuencia text)
returns table(desde date, hasta date) language sql stable set search_path = public as $$
  select case _rango
           when 'ayer' then _hoy - 1
           when 'esta_semana' then date_trunc('week', _hoy)::date
           when 'semana_pasada' then date_trunc('week', _hoy)::date - 7
           when 'este_mes' then date_trunc('month', _hoy)::date
           when 'mes_pasado' then (date_trunc('month', _hoy) - interval '1 month')::date
           else (select p.desde from public.planilla_periodo_de(
                   (select a.desde - 1 from public.planilla_periodo_de(_hoy, _frecuencia) a), _frecuencia) p) end,
         case _rango
           when 'ayer' then _hoy - 1
           when 'esta_semana' then _hoy
           when 'semana_pasada' then date_trunc('week', _hoy)::date - 1
           when 'este_mes' then _hoy
           when 'mes_pasado' then date_trunc('month', _hoy)::date - 1
           else (select a.desde - 1 from public.planilla_periodo_de(_hoy, _frecuencia) a) end;
$$;
revoke all on function public.reporte_rango(text, date, text) from public, anon, authenticated;

-- Lo que la pantalla necesita al abrir: si puedo enviar y programar, cada cuánto paga
-- la empresa (para «período pasado») y los reportes programados de la empresa.
create or replace function public.reportes_inicio()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'puedo_enviar', public.planilla_puedo('gestionar'),
    'frecuencia', coalesce((select c.frecuencia from public.planilla_config c
                             where c.tenant_id = public.current_tenant_id()), 'quincenal'),
    'programados', case when public.planilla_puedo('gestionar') then coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', r.id, 'reporte', r.reporte, 'nombre', r.nombre, 'correos', r.correos, 'mensaje', r.mensaje,
                 'formato', r.formato, 'rango', r.rango, 'frecuencia', r.frecuencia, 'dia_semana', r.dia_semana,
                 'dia_mes', r.dia_mes, 'hora', r.hora, 'uids', r.uids, 'activo', r.activo,
                 'proxima_at', r.proxima_at, 'ultimo_at', r.ultimo_at, 'ultimo_error', r.ultimo_error,
                 'por', (select nullif(btrim(p.full_name), '') from public.profiles p where p.id = r.creado_por))
               order by r.creado_at desc)
          from public.reportes_programados r
         where r.tenant_id = public.current_tenant_id()), '[]'::jsonb) else '[]'::jsonb end);
$$;
revoke all on function public.reportes_inicio() from public, anon;
grant execute on function public.reportes_inicio() to authenticated;

-- Crear o cambiar un reporte programado. Devuelve su id.
create or replace function public.reporte_programar(
  _id uuid, _reporte text, _nombre text, _correos text[], _mensaje text, _formato text, _rango text,
  _frecuencia text, _dia_semana integer, _dia_mes integer, _hora integer, _uids uuid[], _activo boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); yo uuid := (select auth.uid()); limpios text[]; nuevo uuid;
begin
  if not public.planilla_puedo('gestionar') then
    raise exception 'Solo el Dueño o quien tiene «Planilla» puede programar reportes' using errcode = '42501';
  end if;
  select array_agg(distinct lower(btrim(c))) into limpios from unnest(coalesce(_correos, '{}')) c where btrim(c) <> '';
  if limpios is null or cardinality(limpios) > 20 then
    raise exception 'Escribe entre 1 y 20 correos' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(limpios) c where c !~ '^[^@[:space:],;]+@[^@[:space:],;]+\.[^@[:space:],;]+$') then
    raise exception 'Hay un correo mal escrito' using errcode = '22023';
  end if;
  if _uids is not null and cardinality(_uids) = 0 then _uids := null; end if;
  if _id is null then
    insert into public.reportes_programados (tenant_id, creado_por, reporte, nombre, correos, mensaje, formato, rango,
                                             frecuencia, dia_semana, dia_mes, hora, uids, activo, proxima_at)
    values (t, yo, _reporte, btrim(_nombre), limpios, coalesce(_mensaje, ''), coalesce(_formato, 'csv'), _rango,
            _frecuencia, coalesce(_dia_semana, 1), coalesce(_dia_mes, 1), coalesce(_hora, 8), _uids, coalesce(_activo, true),
            public.reporte_proxima(_frecuencia, coalesce(_dia_semana, 1), coalesce(_dia_mes, 1), coalesce(_hora, 8), now()))
    returning id into nuevo;
  else
    update public.reportes_programados r
       set reporte = _reporte, nombre = btrim(_nombre), correos = limpios, mensaje = coalesce(_mensaje, ''),
           formato = coalesce(_formato, 'csv'), rango = _rango, frecuencia = _frecuencia,
           dia_semana = coalesce(_dia_semana, 1), dia_mes = coalesce(_dia_mes, 1), hora = coalesce(_hora, 8),
           uids = _uids, activo = coalesce(_activo, true), creado_por = yo, ultimo_error = null,
           proxima_at = public.reporte_proxima(_frecuencia, coalesce(_dia_semana, 1), coalesce(_dia_mes, 1), coalesce(_hora, 8), now())
     where r.id = _id and r.tenant_id = t
    returning r.id into nuevo;
    if nuevo is null then raise exception 'Ese reporte programado ya no existe' using errcode = 'P0002'; end if;
  end if;
  return nuevo;
end
$$;
revoke all on function public.reporte_programar(uuid, text, text, text[], text, text, text, text, integer, integer, integer, uuid[], boolean) from public, anon;
grant execute on function public.reporte_programar(uuid, text, text, text[], text, text, text, text, integer, integer, integer, uuid[], boolean) to authenticated;

create or replace function public.reporte_programado_quitar(_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.planilla_puedo('gestionar') then
    raise exception 'Solo el Dueño o quien tiene «Planilla» puede quitar reportes programados' using errcode = '42501';
  end if;
  delete from public.reportes_programados r where r.id = _id and r.tenant_id = public.current_tenant_id();
end
$$;
revoke all on function public.reporte_programado_quitar(uuid) from public, anon;
grant execute on function public.reporte_programado_quitar(uuid) to authenticated;

-- ─── 3. Lo que usa el envío automático (solo el servidor) ──────────────────────
-- Los que ya toca enviar, con su rango resuelto y si quien lo creó aún puede.
create or replace function public.reportes_por_enviar()
returns table(id uuid, tenant_id uuid, creado_por uuid, reporte text, nombre text, correos text[], mensaje text,
              formato text, desde date, hasta date, uids uuid[], puede boolean)
language sql stable security definer set search_path = public as $$
  select r.id, r.tenant_id, r.creado_por, r.reporte, r.nombre, r.correos, r.mensaje, r.formato, g.desde, g.hasta, r.uids,
         exists (select 1 from public.tenant_members m where m.user_id = r.creado_por and m.tenant_id = r.tenant_id)
           and (public.es_dueno(r.creado_por) or public.tiene_funcion(r.creado_por, 'N:planilla.gestionar')
                or public.tiene_funcion(r.creado_por, 'N:planilla.aprobar'))
    from public.reportes_programados r
    cross join lateral public.reporte_rango(
      r.rango, (now() at time zone 'America/Bogota')::date,
      coalesce((select c.frecuencia from public.planilla_config c where c.tenant_id = r.tenant_id), 'quincenal')) g
   where r.activo and r.proxima_at <= now()
   order by r.proxima_at
   limit 20;
$$;
revoke all on function public.reportes_por_enviar() from public, anon, authenticated;
grant execute on function public.reportes_por_enviar() to service_role;

-- Anota el resultado y deja lista la próxima fecha.
create or replace function public.reporte_programado_enviado(_id uuid, _error text)
returns void language sql security definer set search_path = public as $$
  update public.reportes_programados r
     set ultimo_at = now(), ultimo_error = nullif(btrim(coalesce(_error, '')), ''),
         proxima_at = public.reporte_proxima(r.frecuencia, r.dia_semana, r.dia_mes, r.hora, now())
   where r.id = _id;
$$;
revoke all on function public.reporte_programado_enviado(uuid, text) from public, anon, authenticated;
grant execute on function public.reporte_programado_enviado(uuid, text) to service_role;

-- ─── 4. El despertador: cada 15 minutos mira si hay algo que enviar ────────────
-- Misma llamada que el resumen del Drive (mismas llaves), a otra función.
do $mig$
begin
  -- Con «execute»: donde no hay cron (el banco de pruebas) esto ni se lee.
  if to_regclass('cron.job') is not null then
    execute $q$
      select cron.schedule('reportes-enviar', '*/15 * * * *',
               replace(replace(j.command, 'drive-aporte-nas', 'reportes-enviar'), '{"resumen": true}', '{"cron": true}'))
        from cron.job j
       where j.jobname = 'drive-resumen-diario'
         and not exists (select 1 from cron.job x where x.jobname = 'reportes-enviar')
    $q$;
  end if;
end
$mig$;
