-- PLANILLA, pieza 7 (09/12/2026): horas extra por reglas con nombre, copiado de
-- Hubstaff (Overtime policies). Cada regla: nombre, por día o por semana, «si pasa
-- de N horas paga × M», desde qué fecha vale, y a quién: Posiciones y personas
-- (la persona manda sobre su Posición). Una persona (o Posición) va en UNA regla
-- por día y UNA por semana. Si alguien tiene las dos, primero se cuenta la del día
-- y la de la semana sobre lo que queda: una hora nunca se paga extra dos veces.
-- Quien no está en ninguna regla sigue con la regla de la empresa, igual que antes.
--
-- Solo cosas NUEVAS más planilla_calcular, que se vuelve a crear (la planilla de
-- Kash no tiene datos). No se toca horas_dia, ni el cierre del día, ni el reloj,
-- ni Argos. Sin ninguna regla cargada, la planilla da exactamente lo mismo.
--
-- Para deshacer: volver a crear planilla_calcular como queda después de
-- 20261209140000_planilla_periodo_pago_moneda.sql y borrar las funciones y tablas
-- de este archivo.

-- ─── 1. Tablas ───────────────────────────────────────────────────────────────
create table if not exists public.planilla_extras (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null,
  nombre        text not null check (char_length(btrim(nombre)) between 1 and 60),
  tipo          text not null check (tipo in ('dia', 'semana')),
  desde_h       numeric(5,2) not null,
  factor        numeric(4,2) not null check (factor > 0 and factor <= 5),
  empieza       date not null,
  archivada_at  timestamptz,
  archivada_por uuid,
  creado_por    uuid,
  creado_at     timestamptz not null default now(),
  check ((tipo = 'dia' and desde_h > 0 and desde_h < 24) or (tipo = 'semana' and desde_h > 0 and desde_h < 168))
);
create index if not exists planilla_extras_empresa on public.planilla_extras (tenant_id);
alter table public.planilla_extras enable row level security;
revoke all on public.planilla_extras from anon, authenticated;

-- A quién toca cada regla: una Posición o una persona por fila. «activa» se apaga al
-- archivar la regla (la fila queda, para que los días pasados se sigan contando igual).
create table if not exists public.planilla_extras_gente (
  tenant_id   uuid not null,
  regla_id    uuid not null references public.planilla_extras(id) on delete cascade,
  tipo        text not null check (tipo in ('dia', 'semana')),
  user_id     uuid references auth.users(id) on delete cascade,
  posicion_id uuid references public.posiciones_borrador(id) on delete cascade,
  activa      boolean not null default true,
  check ((user_id is null) <> (posicion_id is null))
);
create index if not exists planilla_extras_gente_regla on public.planilla_extras_gente (regla_id);
create unique index if not exists planilla_extras_gente_una_persona
  on public.planilla_extras_gente (tenant_id, tipo, user_id) where user_id is not null and activa;
create unique index if not exists planilla_extras_gente_una_posicion
  on public.planilla_extras_gente (tenant_id, tipo, posicion_id) where posicion_id is not null and activa;
alter table public.planilla_extras_gente enable row level security;
revoke all on public.planilla_extras_gente from anon, authenticated;

-- ─── 2. La regla que le toca a alguien un día ────────────────────────────────
-- Con alguna regla propia (o de su Posición) vale solo eso; si no, la de la empresa.
-- Devuelve el tope del día y el de la semana (en segundos), su × y su nombre.
create or replace function public.planilla_extra_reglas_de(_tenant uuid, _uid uuid, _dia date)
returns table(d_lim integer, d_factor numeric, d_nombre text, s_lim integer, s_factor numeric, s_nombre text, propia boolean)
language sql stable security definer set search_path = public as $$
  with r as (
    select distinct on (e.tipo) e.tipo, e.nombre, round(e.desde_h * 3600)::int as lim, e.factor
      from public.planilla_extras_gente g
      join public.planilla_extras e on e.id = g.regla_id and e.tenant_id = _tenant
     where g.tenant_id = _tenant
       and e.empieza <= _dia
       and (e.archivada_at is null or (e.archivada_at at time zone 'America/Bogota')::date > _dia)
       and (g.user_id = _uid
            or g.posicion_id in (select a.posicion_id from public.posiciones_borrador_personas a
                                   join public.posiciones_borrador p on p.id = a.posicion_id
                                  where a.user_id = _uid and p.tenant_id = _tenant and p.activa))
     order by e.tipo, (g.user_id is null), e.empieza desc, e.nombre
  ), c as (
    select coalesce(pc.extra_modo, 'no') as modo, round(coalesce(pc.extra_desde_h, 8) * 3600)::int as lim,
           coalesce(pc.extra_factor, 1.5) as factor
      from (select 1) z left join public.planilla_config pc on pc.tenant_id = _tenant
  )
  select case when exists (select 1 from r) then (select r.lim from r where r.tipo = 'dia') when c.modo = 'dia' then c.lim end,
         case when exists (select 1 from r) then (select r.factor from r where r.tipo = 'dia') when c.modo = 'dia' then c.factor end,
         (select r.nombre from r where r.tipo = 'dia'),
         case when exists (select 1 from r) then (select r.lim from r where r.tipo = 'semana') when c.modo = 'semana' then c.lim end,
         case when exists (select 1 from r) then (select r.factor from r where r.tipo = 'semana') when c.modo = 'semana' then c.factor end,
         (select r.nombre from r where r.tipo = 'semana'),
         exists (select 1 from r)
    from c;
$$;
revoke all on function public.planilla_extra_reglas_de(uuid, uuid, date) from public, anon, authenticated;

-- ─── 3. El cálculo ───────────────────────────────────────────────────────────
-- Igual que antes; la extra sale de planilla_extra_reglas_de y cada regla es su
-- propia parte («Extra · Grupo 44 h»), con su ×. La hora doble sigue siendo solo de
-- la regla de la empresa por día.
create or replace function public.planilla_calcular(_tenant uuid, _desde date, _hasta date)
returns table(user_id uuid, nombre text, tipo text, monto numeric, moneda text,
              horas_seg integer, dias integer, tardes integer, faltas integer,
              total numeric, partes jsonb, falta text, extra_seg integer)
language sql stable security definer set search_path = public as $$
  with cfg as (
    select coalesce(c.frecuencia, 'quincenal') as frecuencia, coalesce(c.extra_modo, 'no') as extra_modo,
           round(coalesce(c.extra_desde_h, 8) * 3600)::int as lim, coalesce(c.extra_factor, 1.5) as factor,
           coalesce(c.fijo_descuenta_falta, false) as desc_falta,
           round(r.doble_desde_h * 3600)::int as doble_lim, coalesce(r.doble_factor, 2) as doble_factor,
           coalesce(r.feriado_factor, 1) as fer_factor, coalesce(r.limite_accion, 'avisar') = 'no_pagar' as recorta
      from (select 1) x
      left join public.planilla_config c on c.tenant_id = _tenant
      left join public.planilla_reglas_mas r on r.tenant_id = _tenant
  ), gente as (
    select p.id as uid, coalesce(nullif(btrim(p.full_name), ''), '—') as nombre
      from public.tenant_members m
      join public.profiles p on p.id = m.user_id and p.deleted_at is null
     where m.tenant_id = _tenant
  ), fer as (
    select * from public.planilla_feriados_en(_tenant, date_trunc('week', _desde)::date, _hasta)
  ), crudo as (                          -- la semana entera, para los acumulados
    select h.user_id as uid, h.dia, h.a_pagar_seg as bruto, h.estado, (f.dia is not null) as feriado, l.semana_seg,
           case when cfg.recorta and l.dia_seg is not null then least(h.a_pagar_seg, l.dia_seg) else h.a_pagar_seg end as pd
      from public.horas_dia_pagables(_tenant, date_trunc('week', _desde)::date, _hasta) h
      join gente g on g.uid = h.user_id
      cross join cfg
      left join lateral public.planilla_limite_de(_tenant, h.user_id) l on true
      left join fer f on f.dia = h.dia
  ), crudo2 as (
    select c.*, sum(c.pd) over (partition by c.uid, date_trunc('week', c.dia) order by c.dia) as acum_pd from crudo c
  ), topado as (
    select c.uid, c.dia, c.bruto, c.estado, c.feriado,
           case when cfg.recorta and c.semana_seg is not null
                then greatest(0, least(c.pd, c.semana_seg - (c.acum_pd - c.pd)))::int else c.pd end as a_pagar_seg
      from crudo2 c cross join cfg
  ), semana as (                         -- el sueldo del día y la regla de extra que le toca
    select t.*, s.tipo, s.monto, s.moneda, r.d_lim, r.d_factor, r.d_nombre, r.s_lim, r.s_factor, r.s_nombre, r.propia,
           case when s.tipo = 'hora' and t.feriado and cfg.fer_factor > 1 then t.a_pagar_seg else 0 end as fer_trab
      from topado t cross join cfg
      left join lateral public.planilla_sueldo_en(_tenant, t.uid, t.dia) s on true
      cross join lateral public.planilla_extra_reglas_de(_tenant, t.uid, t.dia) r
  ), semana2 as (                        -- primero la extra del día
    select w.*, case when w.tipo = 'hora' and w.fer_trab = 0 and w.d_lim is not null
                     then greatest(0, w.a_pagar_seg - w.d_lim) else 0 end as ed
      from semana w
  ), semana3 as (                        -- y la semana se cuenta sobre lo que queda (nada se paga extra dos veces)
    select w.*, sum(w.a_pagar_seg - w.ed) over (partition by w.uid, date_trunc('week', w.dia) order by w.dia)::int as acum
      from semana2 w
  ), dias as (
    select w.uid, w.dia, w.a_pagar_seg, w.estado, w.feriado, w.tipo, w.monto, w.moneda,
           case when w.tipo = 'hora' then w.bruto - w.a_pagar_seg else 0 end as sobre,
           w.fer_trab, y.doble, w.ed - y.doble as extra_d, x.ew as extra_w, w.ed - y.doble + x.ew as extra,
           w.d_factor, w.d_nombre, w.s_factor, w.s_nombre
      from semana3 w cross join cfg
      cross join lateral (select case when w.tipo = 'hora' and w.fer_trab = 0 and w.s_lim is not null
                                      then greatest(0, least(w.a_pagar_seg - w.ed, w.acum - w.s_lim)) else 0 end as ew) x
      cross join lateral (select case when w.ed > 0 and not w.propia and cfg.doble_lim is not null
                                      then least(w.ed, greatest(0, w.a_pagar_seg - greatest(cfg.doble_lim, w.d_lim)))
                                      else 0 end as doble) y
     where w.dia between _desde and _hasta
  ), tramos as (                         -- horas por cada tarifa distinta
    select d.uid, d.monto, d.moneda,
           sum(d.a_pagar_seg - d.extra - d.doble - d.fer_trab)::int as seg_n, sum(d.extra)::int as seg_x,
           sum(d.doble)::int as seg_d, sum(d.fer_trab)::int as seg_f,
           round(sum(d.a_pagar_seg - d.extra - d.doble - d.fer_trab) / 3600.0 * d.monto, 2) as valor_n,
           round(sum(d.doble) / 3600.0 * d.monto * (select doble_factor from cfg), 2) as valor_d,
           round(sum(d.fer_trab) / 3600.0 * d.monto * (select fer_factor from cfg), 2) as valor_f
      from dias d where d.tipo = 'hora'
     group by d.uid, d.monto, d.moneda
  ), extras as (                        -- la extra, por tarifa y por regla (cada una con su ×)
    select z.uid, z.monto, z.moneda, z.factor, z.nombre, sum(z.seg)::int as seg,
           round(sum(z.seg) / 3600.0 * z.monto * z.factor, 2) as valor
      from (select d.uid, d.monto, d.moneda, d.d_factor as factor, d.d_nombre as nombre, d.extra_d as seg
              from dias d where d.tipo = 'hora' and d.extra_d > 0
            union all
            select d.uid, d.monto, d.moneda, d.s_factor, d.s_nombre, d.extra_w
              from dias d where d.tipo = 'hora' and d.extra_w > 0) z
     group by z.uid, z.monto, z.moneda, z.factor, z.nombre
  ), fer_pago as (                       -- feriado pagado a quien cobra por hora ese día
    select g.uid, f.dia, f.nombre, round(f.horas * 3600)::int as seg, s.monto, s.moneda, round(f.horas * s.monto, 2) as valor
      from gente g
      join fer f on f.pagado and f.horas > 0 and f.dia between _desde and _hasta
      join lateral public.planilla_sueldo_en(_tenant, g.uid, f.dia) s on s.tipo = 'hora'
  ), aus as (                            -- ausencias aprobadas, día por día
    select a.user_id as uid, a.dia, a.tipo, a.pagada, a.horas, a.completo
      from public.ausencias_dias(_tenant, _desde, _hasta) a
  ), aus_pago as (                       -- ausencia pagada a quien cobra por hora ese día
    select a.uid, a.tipo as nombre, count(*)::int as dias, round(sum(a.horas) * 3600)::int as seg,
           s.monto, s.moneda, round(sum(a.horas) * s.monto, 2) as valor
      from aus a
      join lateral public.planilla_sueldo_en(_tenant, a.uid, a.dia) s on s.tipo = 'hora'
     where a.pagada and a.horas > 0
     group by a.uid, a.tipo, s.monto, s.moneda
  ), aus_np as (                         -- días completos de ausencia NO pagada (para el sueldo fijo)
    select a.uid, count(*)::int as dias from aus a where not a.pagada and a.completo group by a.uid
  ), suma as (
    select d.uid, sum(d.a_pagar_seg)::int as seg, sum(d.extra + d.doble)::int as extra, sum(d.sobre)::int as sobre,
           count(*) filter (where d.a_pagar_seg > 0)::int as dias,
           count(*) filter (where d.estado = 'tarde')::int as tardes,
           count(*) filter (where d.estado = 'falto' and not d.feriado
                              and not exists (select 1 from aus a where a.uid = d.uid and a.dia = d.dia and a.completo))::int as faltas
      from dias d group by d.uid
  ), base as (
    select g.uid, g.nombre, v.tipo, v.monto, v.moneda,
           coalesce(s.seg, 0) as seg, coalesce(s.extra, 0) as extra, coalesce(s.dias, 0) as dias,
           coalesce(s.tardes, 0) as tardes, coalesce(s.faltas, 0) as faltas, coalesce(s.sobre, 0) as sobre,
           case when v.tipo = 'fijo' then
                  round(public.planilla_cuota(v.monto, public.planilla_frecuencia_de(_tenant, g.uid)), 2)
                end as cuota,
           case when v.tipo = 'fijo' and cfg.desc_falta and coalesce(s.faltas, 0) > 0 then
                  -least(round(public.planilla_cuota(v.monto, public.planilla_frecuencia_de(_tenant, g.uid)), 2),
                         round(v.monto / 30 * s.faltas, 2))
                end as desc_faltas,
           case when v.tipo = 'fijo' and coalesce(n.dias, 0) > 0 then -round(v.monto / 30 * n.dias, 2) end as desc_aus,
           coalesce(n.dias, 0) as dias_aus,
           case when v.tipo is null then 'sin_sueldo'
                when v.tipo = 'hora' and exists (select 1 from dias d where d.uid = g.uid and d.tipo is null and d.a_pagar_seg > 0)
                  then 'sueldo_empieza_despues'
                when v.tipo = 'hora' and (select count(distinct t.moneda) from tramos t where t.uid = g.uid) > 1
                  then 'dos_monedas' end as falta
      from gente g cross join cfg
      left join suma s on s.uid = g.uid
      left join aus_np n on n.uid = g.uid
      left join lateral public.planilla_sueldo_en(_tenant, g.uid, _hasta) v on true
     where s.uid is not null or v.tipo is not null
  ), ganado as (
    select b.*,
           case when b.tipo is null then null
                when b.tipo = 'fijo' then greatest(0, b.cuota + coalesce(b.desc_faltas, 0) + coalesce(b.desc_aus, 0))
                else coalesce((select sum(t.valor_n + t.valor_d + t.valor_f) from tramos t where t.uid = b.uid), 0)
                   + coalesce((select sum(e.valor) from extras e where e.uid = b.uid), 0)
                   + coalesce((select sum(p.valor) from fer_pago p where p.uid = b.uid), 0)
                   + coalesce((select sum(p.valor) from aus_pago p where p.uid = b.uid), 0) end as ganado,
           case when b.tipo = 'fijo' then
                  jsonb_build_array(jsonb_build_object('que', 'fijo', 'valor', b.cuota))
                  || case when b.desc_faltas is not null
                          then jsonb_build_array(jsonb_build_object('que', 'falta_fijo', 'dias', b.faltas, 'valor', b.desc_faltas))
                          else '[]'::jsonb end
                  || case when b.desc_aus is not null
                          then jsonb_build_array(jsonb_build_object('que', 'ausencia_no_pagada', 'dias', b.dias_aus,
                                 'valor', greatest(b.desc_aus, -(b.cuota + coalesce(b.desc_faltas, 0)))))
                          else '[]'::jsonb end
                when b.tipo = 'hora' then coalesce((select jsonb_agg(x.parte order by x.orden, x.orden2) from (
                       select t.monto * 10 as orden, 0 as orden2, jsonb_build_object('que', 'horas', 'seg', t.seg_n, 'tarifa', t.monto, 'valor', t.valor_n) as parte
                         from tramos t where t.uid = b.uid and (t.seg_n > 0 or t.seg_x + t.seg_d + t.seg_f = 0)
                       union all
                       select e.monto * 10 + 1, e.factor, jsonb_build_object('que', 'extra', 'seg', e.seg, 'tarifa', e.monto, 'factor', e.factor, 'valor', e.valor)
                                || case when e.nombre is not null then jsonb_build_object('nombre', e.nombre) else '{}'::jsonb end
                         from extras e where e.uid = b.uid
                       union all
                       select t.monto * 10 + 2, 0, jsonb_build_object('que', 'doble', 'seg', t.seg_d, 'tarifa', t.monto, 'factor', (select doble_factor from cfg), 'valor', t.valor_d)
                         from tramos t where t.uid = b.uid and t.seg_d > 0
                       union all
                       select t.monto * 10 + 3, 0, jsonb_build_object('que', 'feriado_trabajado', 'seg', t.seg_f, 'tarifa', t.monto, 'factor', (select fer_factor from cfg), 'valor', t.valor_f)
                         from tramos t where t.uid = b.uid and t.seg_f > 0
                       union all
                       select 1e12, (p.dia - date '2000-01-01'), jsonb_build_object('que', 'feriado', 'nombre', p.nombre, 'dia', p.dia, 'seg', p.seg, 'tarifa', p.monto, 'valor', p.valor)
                         from fer_pago p where p.uid = b.uid
                       union all
                       select 15e11, row_number() over (order by p.nombre, p.monto), jsonb_build_object('que', 'ausencia', 'nombre', p.nombre, 'dias', p.dias, 'seg', p.seg, 'tarifa', p.monto, 'valor', p.valor)
                         from aus_pago p where p.uid = b.uid
                       union all
                       select 2e12, 0, jsonb_build_object('que', 'sobre_limite', 'seg', b.sobre, 'valor', 0)
                        where b.sobre > 0) x), '[]'::jsonb)
                else '[]'::jsonb end as partes0
      from base b
  ), aplican as (                        -- las sumas y descuentos que tocan a este período
    select a.*, g.ganado
      from ganado g
      join public.planilla_sumas a on a.tenant_id = _tenant and a.user_id = g.uid and a.quitado_at is null
     where g.tipo is not null and (g.seg > 0 or g.tipo = 'fijo')
       and case a.cuando
             when 'una' then a.desde between _desde and _hasta
             when 'cada' then a.desde <= _hasta and (a.hasta is null or a.hasta >= _desde)
             else a.desde <= _hasta and (a.hasta is null or a.hasta >= _desde)
                  and date_trunc('month', _hasta)::date >= _desde end
  ), fijos as (
    select a.user_id as uid, sum(case a.signo when 'suma' then a.monto else -a.monto end) as total,
           jsonb_agg(jsonb_build_object('que', 'ajuste', 'id', a.id, 'nombre', a.nombre,
                                        'valor', case a.signo when 'suma' then a.monto else -a.monto end)
                     order by a.creado_at, a.id) as partes
      from aplican a where a.como = 'monto' group by a.user_id
  ), pct as (
    select a.user_id as uid,
           sum(round(greatest(0, a.ganado + coalesce(f.total, 0)) * a.monto / 100, 2) * case a.signo when 'suma' then 1 else -1 end) as total,
           jsonb_agg(jsonb_build_object('que', 'ajuste', 'id', a.id, 'nombre', a.nombre, 'pct', a.monto,
                                        'valor', round(greatest(0, a.ganado + coalesce(f.total, 0)) * a.monto / 100, 2) * case a.signo when 'suma' then 1 else -1 end)
                     order by a.creado_at, a.id) as partes
      from aplican a left join fijos f on f.uid = a.user_id
     where a.como = 'porcentaje' group by a.user_id
  ), fin as (
    select g.*, g.ganado + coalesce(f.total, 0) + coalesce(p.total, 0) as bruto,
           g.partes0 || coalesce(f.partes, '[]'::jsonb) || coalesce(p.partes, '[]'::jsonb) as partes1
      from ganado g left join fijos f on f.uid = g.uid left join pct p on p.uid = g.uid
  )
  select f.uid, f.nombre, f.tipo, f.monto, f.moneda, f.seg, f.dias, f.tardes, f.faltas,
         case when f.tipo is null then null else greatest(0, f.bruto) end,
         case when f.tipo is not null and f.bruto < 0
              then f.partes1 || jsonb_build_array(jsonb_build_object('que', 'minimo', 'valor', -f.bruto))
              else f.partes1 end,
         f.falta, f.extra
    from fin f;
$$;
revoke all on function public.planilla_calcular(uuid, date, date) from public, anon, authenticated;

-- ─── 4. Lo que usa la pantalla ───────────────────────────────────────────────
-- La lista: cada regla con su gente y su estado (activa, programada, archivada), y
-- las Posiciones de la empresa para elegir.
create or replace function public.planilla_extras_lista()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); hoy date := (now() at time zone 'America/Bogota')::date;
begin
  if not public.planilla_puedo('gestionar') then
    raise exception 'No tienes la opción de ver la planilla' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'puedo_cambiar', public.planilla_puedo('aprobar'),
    'hoy', hoy,
    'reglas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', e.id, 'nombre', e.nombre, 'tipo', e.tipo, 'desde_h', e.desde_h, 'factor', e.factor,
               'empieza', e.empieza, 'archivada_at', e.archivada_at,
               'estado', case when e.archivada_at is not null then 'archivada' when e.empieza > hoy then 'programada' else 'activa' end,
               'posiciones', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'nombre', p.nombre) order by p.nombre)
                                         from public.planilla_extras_gente g join public.posiciones_borrador p on p.id = g.posicion_id
                                        where g.regla_id = e.id), '[]'::jsonb),
               'personas', coalesce((select jsonb_agg(jsonb_build_object('user_id', g.user_id,
                                              'nombre', coalesce(nullif(btrim(pr.full_name), ''), '—')) order by pr.full_name)
                                       from public.planilla_extras_gente g join public.profiles pr on pr.id = g.user_id
                                      where g.regla_id = e.id), '[]'::jsonb),
               'alcanza', (select count(distinct u.uid) from (
                             select g.user_id as uid from public.planilla_extras_gente g where g.regla_id = e.id and g.user_id is not null
                             union
                             select a.user_id from public.planilla_extras_gente g
                               join public.posiciones_borrador_personas a on a.posicion_id = g.posicion_id
                               join public.tenant_members m on m.user_id = a.user_id and m.tenant_id = t
                              where g.regla_id = e.id) u))
             order by (e.archivada_at is not null), e.tipo desc, e.desde_h, e.nombre)
        from public.planilla_extras e where e.tenant_id = t), '[]'::jsonb),
    'posiciones', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'nombre', p.nombre,
                                          'personas', (select count(*) from public.posiciones_borrador_personas a where a.posicion_id = p.id))
                       order by p.orden, p.nombre)
        from public.posiciones_borrador p where p.tenant_id = t and p.activa), '[]'::jsonb));
end $$;
revoke all on function public.planilla_extras_lista() from public, anon;
grant execute on function public.planilla_extras_lista() to authenticated;

-- Quién de esta lista ya está en OTRA regla activa del mismo tipo (para decirlo con nombre).
create or replace function public.planilla_extras_choque(_tenant uuid, _regla uuid, _tipo text, _posiciones uuid[], _personas uuid[])
returns text language sql stable security definer set search_path = public as $$
  select format('%s ya está en la regla «%s». Cada persona y cada Posición va en una sola regla %s.',
                x.quien, x.regla, case _tipo when 'dia' then 'por día' else 'por semana' end)
    from (select coalesce(nullif(btrim(pr.full_name), ''), '—') as quien, e.nombre as regla, 0 as o
            from public.planilla_extras_gente g
            join public.planilla_extras e on e.id = g.regla_id
            join public.profiles pr on pr.id = g.user_id
           where g.tenant_id = _tenant and g.tipo = _tipo and g.activa and g.regla_id is distinct from _regla
             and g.user_id = any(coalesce(_personas, '{}'))
          union all
          select p.nombre, e.nombre, 1
            from public.planilla_extras_gente g
            join public.planilla_extras e on e.id = g.regla_id
            join public.posiciones_borrador p on p.id = g.posicion_id
           where g.tenant_id = _tenant and g.tipo = _tipo and g.activa and g.regla_id is distinct from _regla
             and g.posicion_id = any(coalesce(_posiciones, '{}'))) x
   order by x.o, x.quien limit 1;
$$;
revoke all on function public.planilla_extras_choque(uuid, uuid, text, uuid[], uuid[]) from public, anon, authenticated;

-- Crear (sin _id) o cambiar una regla. Devuelve su id.
create or replace function public.planilla_extra_poner(_id uuid, _nombre text, _tipo text, _desde_h numeric, _factor numeric,
                                                       _empieza date, _posiciones uuid[], _personas uuid[])
returns uuid language plpgsql security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); yo uuid := (select auth.uid()); rid uuid := _id; choque text;
begin
  if not public.planilla_puedo('aprobar') then
    raise exception 'Solo quien aprueba la planilla cambia las reglas de horas extra' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(_nombre, ''))) not between 1 and 60 then
    raise exception 'Ponle un nombre a la regla' using errcode = '22023';
  end if;
  if _tipo is null or _tipo not in ('dia', 'semana') then
    raise exception 'Elige si la regla es por día o por semana' using errcode = '22023';
  end if;
  if _desde_h is null or _desde_h <= 0 or (_tipo = 'dia' and _desde_h >= 24) or (_tipo = 'semana' and _desde_h >= 168) then
    raise exception 'Revisa desde cuántas horas cuenta como extra' using errcode = '22023';
  end if;
  if _factor is null or _factor <= 0 or _factor > 5 then
    raise exception 'Revisa cuántas veces la tarifa se paga la extra' using errcode = '22023';
  end if;
  if _empieza is null then
    raise exception 'Falta desde cuándo vale' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(coalesce(_personas, '{}')) u(uid)
              where not exists (select 1 from public.tenant_members m where m.tenant_id = t and m.user_id = u.uid)) then
    raise exception 'Alguna de esas personas no es de tu empresa' using errcode = '42501';
  end if;
  if exists (select 1 from unnest(coalesce(_posiciones, '{}')) u(pid)
              where not exists (select 1 from public.posiciones_borrador p where p.id = u.pid and p.tenant_id = t)) then
    raise exception 'Alguna de esas Posiciones no es de tu empresa' using errcode = '42501';
  end if;
  if rid is not null and not exists (select 1 from public.planilla_extras e where e.id = rid and e.tenant_id = t and e.archivada_at is null) then
    raise exception 'Esa regla no existe o está archivada' using errcode = '22023';
  end if;
  choque := public.planilla_extras_choque(t, rid, _tipo, _posiciones, _personas);
  if choque is not null then raise exception '%', choque using errcode = '22023'; end if;

  if rid is null then
    insert into public.planilla_extras (tenant_id, nombre, tipo, desde_h, factor, empieza, creado_por)
    values (t, btrim(_nombre), _tipo, _desde_h, _factor, _empieza, yo) returning id into rid;
  else
    update public.planilla_extras set nombre = btrim(_nombre), tipo = _tipo, desde_h = _desde_h, factor = _factor, empieza = _empieza
     where id = rid;
    delete from public.planilla_extras_gente where regla_id = rid;
  end if;
  insert into public.planilla_extras_gente (tenant_id, regla_id, tipo, posicion_id)
  select distinct t, rid, _tipo, u.pid from unnest(coalesce(_posiciones, '{}')) u(pid);
  insert into public.planilla_extras_gente (tenant_id, regla_id, tipo, user_id)
  select distinct t, rid, _tipo, u.uid from unnest(coalesce(_personas, '{}')) u(uid);
  return rid;
end $$;
revoke all on function public.planilla_extra_poner(uuid, text, text, numeric, numeric, date, uuid[], uuid[]) from public, anon;
grant execute on function public.planilla_extra_poner(uuid, text, text, numeric, numeric, date, uuid[], uuid[]) to authenticated;

-- Archivar (deja de valer desde hoy; los días pasados se siguen contando con ella) o
-- sacarla del archivo (vuelve a valer, si su gente no está ya en otra regla).
create or replace function public.planilla_extra_archivar(_id uuid, _archivar boolean)
returns void language plpgsql security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); e public.planilla_extras; choque text;
begin
  if not public.planilla_puedo('aprobar') then
    raise exception 'Solo quien aprueba la planilla cambia las reglas de horas extra' using errcode = '42501';
  end if;
  select * into e from public.planilla_extras x where x.id = _id and x.tenant_id = t for update;
  if e.id is null then raise exception 'Esa regla no existe' using errcode = '22023'; end if;
  if coalesce(_archivar, true) then
    update public.planilla_extras set archivada_at = now(), archivada_por = (select auth.uid()) where id = e.id and archivada_at is null;
    update public.planilla_extras_gente set activa = false where regla_id = e.id;
  else
    choque := public.planilla_extras_choque(t, e.id, e.tipo,
                (select array_agg(g.posicion_id) from public.planilla_extras_gente g where g.regla_id = e.id and g.posicion_id is not null),
                (select array_agg(g.user_id) from public.planilla_extras_gente g where g.regla_id = e.id and g.user_id is not null));
    if choque is not null then raise exception '%', choque using errcode = '22023'; end if;
    update public.planilla_extras set archivada_at = null, archivada_por = null where id = e.id;
    update public.planilla_extras_gente set activa = true where regla_id = e.id;
  end if;
end $$;
revoke all on function public.planilla_extra_archivar(uuid, boolean) from public, anon;
grant execute on function public.planilla_extra_archivar(uuid, boolean) to authenticated;
