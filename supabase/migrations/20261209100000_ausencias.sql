-- PLANILLA, pieza 4 de 6 (09/12/2026): ausencias (vacaciones, permisos, incapacidades).
-- Copiado de Hubstaff (Time off: policies, requests, balances).
--
-- Decisión del dueño (09/12/2026): cuando RR. HH. aprueba una ausencia de día
-- completo, Argos deja de marcar a esa persona como «No vino» ese día.
--
-- LO ÚNICO QUE SE AJUSTA DE LO QUE KASH YA USA: una línea al principio de
-- turno_del_dia(): si ese día hay una ausencia aprobada de día completo, la
-- persona no tiene turno (igual que un día de descanso). Sin ausencias aprobadas
-- —como está Kash hoy— la función devuelve exactamente lo mismo que antes.
-- Nada más de Argos, del reloj ni del cierre del día cambia.
--
-- Para deshacer: quitar esa línea de turno_del_dia, volver a crear
-- planilla_calcular desde 20261209090000 y borrar lo de este archivo.

-- ─── 1. Tablas ───────────────────────────────────────────────────────────
create table if not exists public.ausencias_tipos (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null,
  nombre     text not null check (char_length(btrim(nombre)) between 2 and 60),
  pagada     boolean not null default true,
  dias_ano   numeric(5,1) check (dias_ano is null or (dias_ano > 0 and dias_ano <= 366)),   -- vacío = sin tope
  activo     boolean not null default true,
  orden      integer not null default 0,
  creado_at  timestamptz not null default now()
);
create index if not exists ausencias_tipos_tenant on public.ausencias_tipos (tenant_id, orden);

create table if not exists public.ausencias (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null,
  user_id       uuid not null references auth.users(id) on delete cascade,
  tipo_id       uuid not null references public.ausencias_tipos(id),
  desde         date not null,
  hasta         date not null,
  completo      boolean not null default true,       -- día completo: ese día no hay turno
  horas_dia     numeric(4,2) not null default 8 check (horas_dia > 0 and horas_dia <= 24),
  nota          text check (nota is null or char_length(nota) <= 500),
  estado        text not null default 'pendiente' check (estado in ('pendiente', 'aprobada', 'negada', 'cancelada')),
  pedida_por    uuid,
  creado_at     timestamptz not null default now(),
  decidida_por  uuid,
  decidida_at   timestamptz,
  decidida_nota text check (decidida_nota is null or char_length(decidida_nota) <= 500),
  check (hasta >= desde and hasta - desde <= 366)
);
create index if not exists ausencias_persona on public.ausencias (user_id, desde, hasta);
create index if not exists ausencias_tenant on public.ausencias (tenant_id, estado, desde);

alter table public.ausencias_tipos enable row level security;
alter table public.ausencias enable row level security;
revoke all on public.ausencias_tipos, public.ausencias from anon, authenticated;

-- ─── 2. Lecturas internas ───────────────────────────────────────────────────────
-- ¿Ese día la persona tiene una ausencia APROBADA de día completo? (lo que lee Argos)
create or replace function public.ausencia_cubre(_uid uuid, _dia date)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.ausencias a
                  where a.user_id = _uid and a.estado = 'aprobada' and a.completo and _dia between a.desde and a.hasta);
$$;
revoke all on function public.ausencia_cubre(uuid, date) from public, anon, authenticated;
grant execute on function public.ausencia_cubre(uuid, date) to service_role;

-- ¿Ese día le tocaba trabajar? Según su horario; quien no tiene horario, de lunes a viernes.
create or replace function public.ausencia_dia_laborable(_uid uuid, _dia date)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_tipo text;
begin
  select t.tipo into v_tipo from public.tipo_horario_de(_uid) t;
  if coalesce(v_tipo, 'fijo') = 'fijo' then
    if exists (select 1 from public.turno_del_dia_fijo(_uid, _dia)) then return true; end if;
    if exists (select 1 from generate_series(1, 6) i where exists (select 1 from public.turno_del_dia_fijo(_uid, _dia + i))) then
      return false;                                   -- tiene horario y ese día descansa
    end if;
    return extract(isodow from _dia) < 6;             -- sin horario: lunes a viernes
  end if;
  if v_tipo = 'opciones' then
    return exists (select 1 from public.horario_opciones_ventanas(_uid, _dia));
  end if;
  return extract(isodow from _dia) < 6;
end $$;
revoke all on function public.ausencia_dia_laborable(uuid, date) from public, anon, authenticated;

-- Las ausencias aprobadas de la empresa, día por día (solo los días que tocaba trabajar).
create or replace function public.ausencias_dias(_tenant uuid, _desde date, _hasta date)
returns table(user_id uuid, dia date, tipo text, pagada boolean, horas numeric, completo boolean)
language sql stable security definer set search_path = public as $$
  select a.user_id, d::date, t.nombre, t.pagada, a.horas_dia, a.completo
    from public.ausencias a
    join public.ausencias_tipos t on t.id = a.tipo_id
    cross join lateral generate_series(greatest(a.desde, _desde)::timestamp, least(a.hasta, _hasta)::timestamp, interval '1 day') d
   where a.tenant_id = _tenant and a.estado = 'aprobada' and a.desde <= _hasta and a.hasta >= _desde
     and public.ausencia_dia_laborable(a.user_id, d::date);
$$;
revoke all on function public.ausencias_dias(uuid, date, date) from public, anon, authenticated;

-- Cuántos días de trabajo tiene una ausencia.
create or replace function public.ausencia_cuantos_dias(_uid uuid, _desde date, _hasta date)
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::int from generate_series(_desde::timestamp, _hasta::timestamp, interval '1 day') d
   where public.ausencia_dia_laborable(_uid, d::date);
$$;
revoke all on function public.ausencia_cuantos_dias(uuid, date, date) from public, anon, authenticated;

-- ─── 3. Argos: con ausencia aprobada de día completo, ese día no hay turno ────────
do $$
declare def text; ancla text := 'if _uid is null or _dia is null then return; end if;';
begin
  select pg_get_functiondef('public.turno_del_dia(uuid,date)'::regprocedure) into def;
  if position('ausencia_cubre' in def) > 0 then return; end if;
  if position(ancla in def) = 0 then
    raise exception 'turno_del_dia cambió: no encuentro dónde poner la ausencia';
  end if;
  def := replace(def, ancla, ancla || E'\n  -- 09/12/2026: ausencia aprobada de día completo = ese día no hay turno.\n  if public.ausencia_cubre(_uid, _dia) then return; end if;');
  execute def;
end $$;

-- ─── 4. La planilla ───────────────────────────────────────────────────────
-- Igual que antes, más: la ausencia pagada suma sus horas a quien cobra por hora;
-- la no pagada descuenta sus días al sueldo fijo (sueldo ÷ 30 por día); y un día
-- con ausencia aprobada nunca cuenta como falta.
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
  ), semana as (
    select t.*, sum(t.a_pagar_seg) over (partition by t.uid, date_trunc('week', t.dia) order by t.dia)::int as acum
      from topado t
  ), dias as (
    select w.uid, w.dia, w.a_pagar_seg, w.estado, w.feriado, s.tipo, s.monto, s.moneda,
           case when s.tipo = 'hora' then w.bruto - w.a_pagar_seg else 0 end as sobre,
           z.fer_trab, y.doble, y.extra_total - y.doble as extra
      from semana w cross join cfg
      left join lateral public.planilla_sueldo_en(_tenant, w.uid, w.dia) s on true
      cross join lateral (select case when s.tipo = 'hora' and w.feriado and cfg.fer_factor > 1 then w.a_pagar_seg else 0 end as fer_trab) z
      cross join lateral (select case when s.tipo is distinct from 'hora' or z.fer_trab > 0 then 0
                                      when cfg.extra_modo = 'dia' then greatest(0, w.a_pagar_seg - cfg.lim)
                                      when cfg.extra_modo = 'semana' then greatest(0, least(w.a_pagar_seg, w.acum - cfg.lim))
                                      else 0 end as extra_total) x
      cross join lateral (select case when x.extra_total > 0 and cfg.extra_modo = 'dia' and cfg.doble_lim is not null
                                      then least(x.extra_total, greatest(0, w.a_pagar_seg - greatest(cfg.doble_lim, cfg.lim)))
                                      else 0 end as doble, x.extra_total) y
     where w.dia between _desde and _hasta
  ), tramos as (                         -- horas por cada tarifa distinta
    select d.uid, d.monto, d.moneda,
           sum(d.a_pagar_seg - d.extra - d.doble - d.fer_trab)::int as seg_n, sum(d.extra)::int as seg_x,
           sum(d.doble)::int as seg_d, sum(d.fer_trab)::int as seg_f,
           round(sum(d.a_pagar_seg - d.extra - d.doble - d.fer_trab) / 3600.0 * d.monto, 2) as valor_n,
           round(sum(d.extra) / 3600.0 * d.monto * (select factor from cfg), 2) as valor_x,
           round(sum(d.doble) / 3600.0 * d.monto * (select doble_factor from cfg), 2) as valor_d,
           round(sum(d.fer_trab) / 3600.0 * d.monto * (select fer_factor from cfg), 2) as valor_f
      from dias d where d.tipo = 'hora'
     group by d.uid, d.monto, d.moneda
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
                  round(case cfg.frecuencia when 'mensual' then v.monto when 'quincenal' then v.monto / 2 else v.monto * 12 / 52 end, 2)
                end as cuota,
           case when v.tipo = 'fijo' and cfg.desc_falta and coalesce(s.faltas, 0) > 0 then
                  -least(round(case cfg.frecuencia when 'mensual' then v.monto when 'quincenal' then v.monto / 2 else v.monto * 12 / 52 end, 2),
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
                else coalesce((select sum(t.valor_n + t.valor_x + t.valor_d + t.valor_f) from tramos t where t.uid = b.uid), 0)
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
                       select t.monto * 10 + 1, 0, jsonb_build_object('que', 'extra', 'seg', t.seg_x, 'tarifa', t.monto, 'factor', (select factor from cfg), 'valor', t.valor_x)
                         from tramos t where t.uid = b.uid and t.seg_x > 0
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

-- ─── 5. Lo que usa la pantalla ────────────────────────────────────────────────
-- Tipos de la empresa. La primera vez se siembran los de fábrica (cada empresa los cambia).
create or replace function public.ausencias_ajustes()
returns jsonb language plpgsql security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); u uuid := (select auth.uid());
begin
  if u is null or t is null then return null; end if;
  if not exists (select 1 from public.ausencias_tipos x where x.tenant_id = t) then
    insert into public.ausencias_tipos (tenant_id, nombre, pagada, dias_ano, orden) values
      (t, 'Vacaciones', true, 15, 1), (t, 'Incapacidad médica', true, null, 2),
      (t, 'Permiso personal', false, null, 3), (t, 'Licencia', true, null, 4);
  end if;
  return jsonb_build_object(
    'puedo_gestionar', public.planilla_puedo('gestionar'),
    'tengo_equipo', public.planilla_puedo('gestionar') or exists (
        select 1 from public.tenant_members m where m.tenant_id = t and m.user_id <> u and public.puede_vigilar_a(u, m.user_id)),
    'tipos', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'nombre', x.nombre, 'pagada', x.pagada,
                                                           'dias_ano', x.dias_ano, 'activo', x.activo) order by x.orden, x.creado_at)
                         from public.ausencias_tipos x where x.tenant_id = t), '[]'::jsonb));
end $$;
revoke all on function public.ausencias_ajustes() from public, anon;
grant execute on function public.ausencias_ajustes() to authenticated;

create or replace function public.ausencia_tipo_poner(_id uuid, _nombre text, _pagada boolean, _dias_ano numeric, _activo boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); r uuid;
begin
  if not public.planilla_puedo('gestionar') then
    raise exception 'No tienes permiso para esto' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(_nombre, ''))) not between 2 and 60 or (_dias_ano is not null and (_dias_ano <= 0 or _dias_ano > 366)) then
    raise exception 'Revisa el nombre y los días por año' using errcode = '22023';
  end if;
  if _id is null then
    insert into public.ausencias_tipos (tenant_id, nombre, pagada, dias_ano, activo, orden)
    values (t, btrim(_nombre), coalesce(_pagada, true), _dias_ano, coalesce(_activo, true),
            coalesce((select max(x.orden) + 1 from public.ausencias_tipos x where x.tenant_id = t), 1))
    returning id into r;
  else
    update public.ausencias_tipos x
       set nombre = btrim(_nombre), pagada = coalesce(_pagada, x.pagada), dias_ano = _dias_ano, activo = coalesce(_activo, x.activo)
     where x.id = _id and x.tenant_id = t
    returning x.id into r;
    if r is null then raise exception 'Ese tipo no existe' using errcode = '22023'; end if;
  end if;
  return r;
end $$;
revoke all on function public.ausencia_tipo_poner(uuid, text, boolean, numeric, boolean) from public, anon;
grant execute on function public.ausencia_tipo_poner(uuid, text, boolean, numeric, boolean) to authenticated;

-- Pedir una ausencia (para uno mismo: queda por decidir) o ponerla a alguien del
-- equipo (queda aprobada). El Dueño se aprueba la suya.
create or replace function public.ausencia_pedir(_uid uuid, _tipo uuid, _desde date, _hasta date, _completo boolean, _horas_dia numeric, _nota text)
returns uuid language plpgsql security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); u uuid := (select auth.uid()); quien uuid := coalesce(_uid, (select auth.uid()));
        directo boolean; r uuid; v_tipo text;
begin
  if u is null or t is null then raise exception 'No tienes permiso para esto' using errcode = '42501'; end if;
  directo := public.hoja_gestiono_a(quien);
  if quien <> u and not directo then
    raise exception 'No tienes permiso para poner ausencias a esta persona' using errcode = '42501';
  end if;
  if _desde is null or _hasta is null or _hasta < _desde or _hasta - _desde > 366
     or coalesce(_horas_dia, 8) <= 0 or coalesce(_horas_dia, 8) > 24 or char_length(coalesce(_nota, '')) > 500 then
    raise exception 'Revisa las fechas y las horas de la ausencia' using errcode = '22023';
  end if;
  select x.nombre into v_tipo from public.ausencias_tipos x where x.id = _tipo and x.tenant_id = t and x.activo;
  if v_tipo is null then raise exception 'Elige un tipo de ausencia' using errcode = '22023'; end if;
  if exists (select 1 from public.ausencias a where a.user_id = quien and a.estado in ('pendiente', 'aprobada')
                and a.desde <= _hasta and a.hasta >= _desde) then
    raise exception 'Ya hay una ausencia en esas fechas' using errcode = '22023';
  end if;
  if public.ausencia_cuantos_dias(quien, _desde, _hasta) = 0 then
    raise exception 'En esas fechas no hay días de trabajo' using errcode = '22023';
  end if;
  insert into public.ausencias (tenant_id, user_id, tipo_id, desde, hasta, completo, horas_dia, nota, estado, pedida_por, decidida_por, decidida_at)
  values (t, quien, _tipo, _desde, _hasta, coalesce(_completo, true), coalesce(_horas_dia, 8), nullif(btrim(coalesce(_nota, '')), ''),
          case when directo then 'aprobada' else 'pendiente' end, u,
          case when directo then u end, case when directo then now() end)
  returning id into r;
  if directo and quien <> u then
    insert into public.notifications
      (user_id, type, title, message, reference_type, module_origin, priority, status, visibility_scope, deep_link_url)
    values (quien, 'ausencia', 'Te pusieron una ausencia',
            format('%s: del %s al %s.', v_tipo, to_char(_desde, 'DD/MM/YYYY'), to_char(_hasta, 'DD/MM/YYYY')),
            'turno', 'Cowork', 'medium', 'new', 'personal', '/hr/ausencias');
  end if;
  return r;
end $$;
revoke all on function public.ausencia_pedir(uuid, uuid, date, date, boolean, numeric, text) from public, anon;
grant execute on function public.ausencia_pedir(uuid, uuid, date, date, boolean, numeric, text) to authenticated;

create or replace function public.ausencia_decidir(_id uuid, _aprobar boolean, _nota text)
returns void language plpgsql security definer set search_path = public as $$
declare a public.ausencias; u uuid := (select auth.uid()); v_tipo text;
begin
  select * into a from public.ausencias x where x.id = _id and x.tenant_id = public.current_tenant_id();
  if a.id is null or not public.hoja_gestiono_a(a.user_id) then
    raise exception 'No tienes permiso para decidir esta ausencia' using errcode = '42501';
  end if;
  if a.estado <> 'pendiente' then raise exception 'Esta ausencia ya se decidió' using errcode = '22023'; end if;
  update public.ausencias x
     set estado = case when coalesce(_aprobar, false) then 'aprobada' else 'negada' end,
         decidida_por = u, decidida_at = now(), decidida_nota = nullif(btrim(coalesce(_nota, '')), '')
   where x.id = _id;
  select x.nombre into v_tipo from public.ausencias_tipos x where x.id = a.tipo_id;
  insert into public.notifications
    (user_id, type, title, message, reference_type, module_origin, priority, status, visibility_scope, deep_link_url)
  values (a.user_id, 'ausencia',
          case when coalesce(_aprobar, false) then 'Aprobaron tu ausencia' else 'Negaron tu ausencia' end,
          format('%s: del %s al %s.%s', v_tipo, to_char(a.desde, 'DD/MM/YYYY'), to_char(a.hasta, 'DD/MM/YYYY'),
                 case when nullif(btrim(coalesce(_nota, '')), '') is not null then ' ' || btrim(_nota) else '' end),
          'turno', 'Cowork', 'medium', 'new', 'personal', '/hr/ausencias');
end $$;
revoke all on function public.ausencia_decidir(uuid, boolean, text) from public, anon;
grant execute on function public.ausencia_decidir(uuid, boolean, text) to authenticated;

-- Cancelar: la persona, la suya mientras esté por decidir; quien gestiona, cualquiera.
create or replace function public.ausencia_cancelar(_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare a public.ausencias; u uuid := (select auth.uid());
begin
  select * into a from public.ausencias x where x.id = _id and x.tenant_id = public.current_tenant_id();
  if a.id is null or not (public.hoja_gestiono_a(a.user_id) or (a.user_id = u and a.estado = 'pendiente')) then
    raise exception 'No tienes permiso para cancelar esta ausencia' using errcode = '42501';
  end if;
  if a.estado not in ('pendiente', 'aprobada') then raise exception 'Esta ausencia ya no está vigente' using errcode = '22023'; end if;
  update public.ausencias x set estado = 'cancelada', decidida_por = u, decidida_at = now() where x.id = _id;
end $$;
revoke all on function public.ausencia_cancelar(uuid) from public, anon;
grant execute on function public.ausencia_cancelar(uuid) to authenticated;

-- Las mías y las de la gente que gestiono, entre dos fechas.
create or replace function public.ausencias_lista(_desde date, _hasta date)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', a.id, 'user_id', a.user_id, 'nombre', coalesce(nullif(btrim(p.full_name), ''), '—'), 'avatar_url', p.avatar_url,
           'tipo_id', a.tipo_id, 'tipo', t.nombre, 'pagada', t.pagada, 'desde', a.desde, 'hasta', a.hasta,
           'completo', a.completo, 'horas_dia', a.horas_dia, 'dias', public.ausencia_cuantos_dias(a.user_id, a.desde, a.hasta),
           'nota', a.nota, 'estado', a.estado, 'creado_at', a.creado_at, 'decidida_nota', a.decidida_nota,
           'decidida_por_nombre', (select d.full_name from public.profiles d where d.id = a.decidida_por),
           'es_mia', a.user_id = x.u, 'puedo_decidir', g.gestiono)
           order by (a.estado = 'pendiente') desc, a.desde desc, a.creado_at desc), '[]'::jsonb)
    from (select public.current_tenant_id() as t, (select auth.uid()) as u) x
    join public.ausencias a on a.tenant_id = x.t and a.desde <= _hasta and a.hasta >= _desde
    join public.ausencias_tipos t on t.id = a.tipo_id
    join public.profiles p on p.id = a.user_id
    cross join lateral (select public.hoja_gestiono_a(a.user_id) as gestiono) g
   where x.u is not null and (a.user_id = x.u or g.gestiono);
$$;
revoke all on function public.ausencias_lista(date, date) from public, anon;
grant execute on function public.ausencias_lista(date, date) to authenticated;

-- El saldo del año de una persona, por tipo: cupo, días aprobados y por decidir.
create or replace function public.ausencias_saldo(_uid uuid, _ano integer)
returns table(tipo_id uuid, nombre text, pagada boolean, dias_ano numeric, usados integer, pendientes integer)
language sql stable security definer set search_path = public as $$
  with x as (select public.current_tenant_id() as t, (select auth.uid()) as u, coalesce(_uid, (select auth.uid())) as quien),
  rango as (select make_date(coalesce(_ano, extract(year from now())::int), 1, 1) as ini,
                   make_date(coalesce(_ano, extract(year from now())::int), 12, 31) as fin)
  select t.id, t.nombre, t.pagada, t.dias_ano,
         coalesce(sum(public.ausencia_cuantos_dias(a.user_id, greatest(a.desde, r.ini), least(a.hasta, r.fin))) filter (where a.estado = 'aprobada'), 0)::int,
         coalesce(sum(public.ausencia_cuantos_dias(a.user_id, greatest(a.desde, r.ini), least(a.hasta, r.fin))) filter (where a.estado = 'pendiente'), 0)::int
    from x cross join rango r
    join public.ausencias_tipos t on t.tenant_id = x.t and t.activo
    left join public.ausencias a on a.tipo_id = t.id and a.user_id = x.quien and a.estado in ('aprobada', 'pendiente')
                                and a.desde <= r.fin and a.hasta >= r.ini
   where x.u is not null and (x.quien = x.u or public.hoja_gestiono_a(x.quien))
   group by t.id, t.nombre, t.pagada, t.dias_ano, t.orden
   order by t.orden;
$$;
revoke all on function public.ausencias_saldo(uuid, integer) from public, anon;
grant execute on function public.ausencias_saldo(uuid, integer) to authenticated;
