-- PLANILLA, pieza 3 de 6 (09/12/2026): límites de horas, hora doble y feriados.
-- Copiado de Hubstaff (Limits, Overtime policies, Holidays).
--
-- Solo cosas NUEVAS: tres tablas y sus funciones. Lo único que se vuelve a crear
-- es planilla_calcular (la planilla está apagada en Kash). No se toca horas_dia,
-- ni el cierre del día, ni el reloj, ni Argos: el límite NO detiene el reloj de
-- nadie; avisa a RR. HH. o, si la empresa lo elige, no paga lo que pasa del tope.
-- Con todo en su valor inicial el cálculo da exactamente lo mismo que antes.
--
-- Para deshacer: volver a crear planilla_calcular como queda después de
-- 20261209080000_hoja_de_horas.sql y borrar las funciones y tablas de este archivo.

-- ─── 1. Tablas ───────────────────────────────────────────────────────────
create table if not exists public.planilla_reglas_mas (
  tenant_id      uuid primary key,
  doble_desde_h  numeric(5,2) check (doble_desde_h is null or (doble_desde_h > 0 and doble_desde_h <= 24)),
  doble_factor   numeric(4,2) not null default 2 check (doble_factor >= 1 and doble_factor <= 5),
  feriado_factor numeric(4,2) not null default 1 check (feriado_factor >= 1 and feriado_factor <= 5),
  limite_accion  text not null default 'avisar' check (limite_accion in ('avisar', 'no_pagar')),
  cambiado_por   uuid,
  cambiado_at    timestamptz not null default now()
);

-- Un tope para toda la empresa (user_id vacío) y, si hace falta, uno por persona.
create table if not exists public.planilla_limites (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null,
  user_id    uuid references auth.users(id) on delete cascade,
  semana_h   numeric(5,2) check (semana_h is null or (semana_h > 0 and semana_h <= 168)),
  dia_h      numeric(4,2) check (dia_h is null or (dia_h > 0 and dia_h <= 24)),
  puesto_por uuid,
  puesto_at  timestamptz not null default now(),
  check (semana_h is not null or dia_h is not null)
);
create unique index if not exists planilla_limites_uno
  on public.planilla_limites (tenant_id, coalesce(user_id, '00000000-0000-0000-0000-000000000000'::uuid));

create table if not exists public.planilla_feriados (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null,
  dia        date not null,
  nombre     text not null check (char_length(btrim(nombre)) between 2 and 60),
  cada_ano   boolean not null default false,
  pagado     boolean not null default true,
  horas      numeric(4,2) not null default 8 check (horas >= 0 and horas <= 24),
  creado_por uuid,
  creado_at  timestamptz not null default now(),
  unique (tenant_id, dia)
);

alter table public.planilla_reglas_mas enable row level security;
alter table public.planilla_limites enable row level security;
alter table public.planilla_feriados enable row level security;
revoke all on public.planilla_reglas_mas, public.planilla_limites, public.planilla_feriados from anon, authenticated;

-- ─── 2. Lecturas internas ───────────────────────────────────────────────────────
-- El tope de una persona: el suyo si tiene; si no, el de la empresa.
create or replace function public.planilla_limite_de(_tenant uuid, _uid uuid)
returns table(semana_seg integer, dia_seg integer)
language sql stable security definer set search_path = public as $$
  select round(l.semana_h * 3600)::int, round(l.dia_h * 3600)::int
    from public.planilla_limites l
   where l.tenant_id = _tenant and (l.user_id = _uid or l.user_id is null)
   order by (l.user_id is null) limit 1;
$$;
revoke all on function public.planilla_limite_de(uuid, uuid) from public, anon, authenticated;

-- Los feriados que caen entre dos fechas. «Cada año» se repite desde su año en
-- adelante; si un año tiene uno puesto a mano ese mismo día, manda el puesto a mano.
create or replace function public.planilla_feriados_en(_tenant uuid, _desde date, _hasta date)
returns table(dia date, nombre text, pagado boolean, horas numeric)
language sql stable security definer set search_path = public as $$
  select distinct on (d.dia) d.dia, d.nombre, d.pagado, d.horas
    from (
      select f.dia, f.nombre, f.pagado, f.horas, 0 as orden
        from public.planilla_feriados f
       where f.tenant_id = _tenant and not f.cada_ano
      union all
      select make_date(y, extract(month from f.dia)::int,
                       case when extract(month from f.dia) = 2 and extract(day from f.dia) = 29
                                 and not ((y % 4 = 0 and y % 100 <> 0) or y % 400 = 0)
                            then 28 else extract(day from f.dia)::int end),   -- 29 feb en año corto: el 28
             f.nombre, f.pagado, f.horas, 1
        from public.planilla_feriados f
        cross join generate_series(extract(year from _desde)::int, extract(year from _hasta)::int) y
       where f.tenant_id = _tenant and f.cada_ano and y >= extract(year from f.dia)::int
    ) d
   where d.dia between _desde and _hasta
   order by d.dia, d.orden;
$$;
revoke all on function public.planilla_feriados_en(uuid, date, date) from public, anon, authenticated;

-- ─── 3. El cálculo ────────────────────────────────────────────────────────
-- Igual que antes, más:
--  · Tope: con «no pagar lo que pasa», primero se recorta cada día a su tope y
--    después la semana (lunes a domingo). Lo recortado sale como parte en cero
--    («sobre_limite») para que se vea. Con «avisar» no se recorta nada.
--  · Hora doble: solo con la extra por día; lo que pasa de N horas del día.
--  · Feriado trabajado (por hora): si la empresa paga más ese día, todo el día
--    va con ese factor y no se cuenta además como extra.
--  · Feriado pagado (por hora): las horas del feriado a la tarifa de ese día.
--  · Sueldo fijo: faltar en feriado no es falta.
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
  ), suma as (
    select d.uid, sum(d.a_pagar_seg)::int as seg, sum(d.extra + d.doble)::int as extra, sum(d.sobre)::int as sobre,
           count(*) filter (where d.a_pagar_seg > 0)::int as dias,
           count(*) filter (where d.estado = 'tarde')::int as tardes,
           count(*) filter (where d.estado = 'falto' and not d.feriado)::int as faltas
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
           case when v.tipo is null then 'sin_sueldo'
                when v.tipo = 'hora' and exists (select 1 from dias d where d.uid = g.uid and d.tipo is null and d.a_pagar_seg > 0)
                  then 'sueldo_empieza_despues'
                when v.tipo = 'hora' and (select count(distinct t.moneda) from tramos t where t.uid = g.uid) > 1
                  then 'dos_monedas' end as falta
      from gente g cross join cfg
      left join suma s on s.uid = g.uid
      left join lateral public.planilla_sueldo_en(_tenant, g.uid, _hasta) v on true
     where s.uid is not null or v.tipo is not null
  ), ganado as (
    select b.*,
           case when b.tipo is null then null
                when b.tipo = 'fijo' then b.cuota + coalesce(b.desc_faltas, 0)
                else coalesce((select sum(t.valor_n + t.valor_x + t.valor_d + t.valor_f) from tramos t where t.uid = b.uid), 0)
                   + coalesce((select sum(p.valor) from fer_pago p where p.uid = b.uid), 0) end as ganado,
           case when b.tipo = 'fijo' then
                  jsonb_build_array(jsonb_build_object('que', 'fijo', 'valor', b.cuota))
                  || case when b.desc_faltas is not null
                          then jsonb_build_array(jsonb_build_object('que', 'falta_fijo', 'dias', b.faltas, 'valor', b.desc_faltas))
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

-- ─── 4. Lo que usa la pantalla ────────────────────────────────────────────────
create or replace function public.planilla_reglas_mas()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'doble_desde_h', r.doble_desde_h, 'doble_factor', coalesce(r.doble_factor, 2),
    'feriado_factor', coalesce(r.feriado_factor, 1), 'limite_accion', coalesce(r.limite_accion, 'avisar'),
    'puedo_reglas', public.planilla_puedo('aprobar'),
    'limite_empresa', (select jsonb_build_object('semana_h', l.semana_h, 'dia_h', l.dia_h)
                         from public.planilla_limites l where l.tenant_id = x.t and l.user_id is null),
    'limites', coalesce((select jsonb_agg(jsonb_build_object('user_id', l.user_id, 'nombre', coalesce(nullif(btrim(p.full_name), ''), '—'),
                                                              'avatar_url', p.avatar_url, 'semana_h', l.semana_h, 'dia_h', l.dia_h)
                                          order by p.full_name)
                           from public.planilla_limites l join public.profiles p on p.id = l.user_id
                          where l.tenant_id = x.t and l.user_id is not null), '[]'::jsonb),
    'feriados', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'dia', f.dia, 'nombre', f.nombre, 'cada_ano', f.cada_ano,
                                                               'pagado', f.pagado, 'horas', f.horas) order by f.cada_ano, f.dia)
                            from public.planilla_feriados f where f.tenant_id = x.t), '[]'::jsonb))
    from (select public.current_tenant_id() as t) x
    left join public.planilla_reglas_mas r on r.tenant_id = x.t
   where public.planilla_puedo('gestionar');
$$;
revoke all on function public.planilla_reglas_mas() from public, anon;
grant execute on function public.planilla_reglas_mas() to authenticated;

-- Las reglas de pago (hora doble, feriado trabajado, qué pasa al pasar el tope): solo quien aprueba.
create or replace function public.planilla_reglas_mas_poner(_doble_desde_h numeric, _doble_factor numeric, _feriado_factor numeric, _limite_accion text)
returns void language plpgsql security definer set search_path = public as $$
declare t uuid := public.current_tenant_id();
begin
  if not public.planilla_puedo('aprobar') then
    raise exception 'Solo quien aprueba la planilla cambia las reglas' using errcode = '42501';
  end if;
  if (_doble_desde_h is not null and (_doble_desde_h <= 0 or _doble_desde_h > 24))
     or _doble_factor is null or _doble_factor < 1 or _doble_factor > 5
     or _feriado_factor is null or _feriado_factor < 1 or _feriado_factor > 5
     or _limite_accion is null or _limite_accion not in ('avisar', 'no_pagar') then
    raise exception 'Revisa las horas y cuánto se paga' using errcode = '22023';
  end if;
  insert into public.planilla_reglas_mas (tenant_id, doble_desde_h, doble_factor, feriado_factor, limite_accion, cambiado_por)
  values (t, _doble_desde_h, _doble_factor, _feriado_factor, _limite_accion, (select auth.uid()))
  on conflict (tenant_id) do update
    set doble_desde_h = excluded.doble_desde_h, doble_factor = excluded.doble_factor, feriado_factor = excluded.feriado_factor,
        limite_accion = excluded.limite_accion, cambiado_por = excluded.cambiado_por, cambiado_at = now();
end $$;
revoke all on function public.planilla_reglas_mas_poner(numeric, numeric, numeric, text) from public, anon;
grant execute on function public.planilla_reglas_mas_poner(numeric, numeric, numeric, text) to authenticated;

-- El tope de la empresa (_uid vacío) o de una persona. Sin horas en ninguno de los dos: se quita.
create or replace function public.planilla_limite_poner(_uid uuid, _semana_h numeric, _dia_h numeric)
returns void language plpgsql security definer set search_path = public as $$
declare t uuid := public.current_tenant_id();
begin
  if not public.planilla_puedo('gestionar') then
    raise exception 'No tienes permiso para esto' using errcode = '42501';
  end if;
  if _uid is not null and not exists (select 1 from public.tenant_members m where m.tenant_id = t and m.user_id = _uid) then
    raise exception 'Esa persona no es de tu empresa' using errcode = '42501';
  end if;
  if (_semana_h is not null and (_semana_h <= 0 or _semana_h > 168)) or (_dia_h is not null and (_dia_h <= 0 or _dia_h > 24)) then
    raise exception 'Revisa las horas del tope' using errcode = '22023';
  end if;
  delete from public.planilla_limites l where l.tenant_id = t and l.user_id is not distinct from _uid;
  if _semana_h is not null or _dia_h is not null then
    insert into public.planilla_limites (tenant_id, user_id, semana_h, dia_h, puesto_por)
    values (t, _uid, _semana_h, _dia_h, (select auth.uid()));
  end if;
end $$;
revoke all on function public.planilla_limite_poner(uuid, numeric, numeric) from public, anon;
grant execute on function public.planilla_limite_poner(uuid, numeric, numeric) to authenticated;

create or replace function public.planilla_feriado_poner(_dia date, _nombre text, _cada_ano boolean, _pagado boolean, _horas numeric)
returns uuid language plpgsql security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); r uuid;
begin
  if not public.planilla_puedo('gestionar') then
    raise exception 'No tienes permiso para esto' using errcode = '42501';
  end if;
  if _dia is null or char_length(btrim(coalesce(_nombre, ''))) not between 2 and 60
     or coalesce(_horas, 8) < 0 or coalesce(_horas, 8) > 24 then
    raise exception 'Revisa la fecha, el nombre y las horas del feriado' using errcode = '22023';
  end if;
  insert into public.planilla_feriados (tenant_id, dia, nombre, cada_ano, pagado, horas, creado_por)
  values (t, _dia, btrim(_nombre), coalesce(_cada_ano, false), coalesce(_pagado, true), coalesce(_horas, 8), (select auth.uid()))
  on conflict (tenant_id, dia) do update
    set nombre = excluded.nombre, cada_ano = excluded.cada_ano, pagado = excluded.pagado, horas = excluded.horas
  returning id into r;
  return r;
end $$;
revoke all on function public.planilla_feriado_poner(date, text, boolean, boolean, numeric) from public, anon;
grant execute on function public.planilla_feriado_poner(date, text, boolean, boolean, numeric) to authenticated;

create or replace function public.planilla_feriado_quitar(_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.planilla_puedo('gestionar') then
    raise exception 'No tienes permiso para esto' using errcode = '42501';
  end if;
  delete from public.planilla_feriados f where f.id = _id and f.tenant_id = public.current_tenant_id();
end $$;
revoke all on function public.planilla_feriado_quitar(uuid) from public, anon;
grant execute on function public.planilla_feriado_quitar(uuid) to authenticated;

-- Quién pasó su tope entre dos fechas (por día y por semana de lunes a domingo).
-- Es la lista de RR. HH.: sirve igual con «avisar» que con «no pagar».
create or replace function public.planilla_limites_pasados(_desde date, _hasta date)
returns table(user_id uuid, nombre text, avatar_url text, que text, dia date, horas_seg integer, limite_seg integer)
language sql stable security definer set search_path = public as $$
  with x as (select public.current_tenant_id() as t),
  h as (
    select d.user_id, d.dia, d.a_pagar_seg, l.semana_seg, l.dia_seg
      from x, public.horas_dia_pagables(x.t, date_trunc('week', _desde)::date, _hasta) d
      join lateral public.planilla_limite_de(x.t, d.user_id) l on true
     where public.planilla_puedo('gestionar') and _hasta - _desde <= 400
  ), pasados as (
    select h.user_id, 'dia'::text as que, h.dia, h.a_pagar_seg as seg, h.dia_seg as lim
      from h where h.dia >= _desde and h.dia_seg is not null and h.a_pagar_seg > h.dia_seg
    union all
    select h.user_id, 'semana', date_trunc('week', h.dia)::date, sum(h.a_pagar_seg)::int, max(h.semana_seg)
      from h where h.semana_seg is not null
     group by h.user_id, date_trunc('week', h.dia)
    having sum(h.a_pagar_seg) > max(h.semana_seg)
  )
  select p.user_id, coalesce(nullif(btrim(pr.full_name), ''), '—'), pr.avatar_url, p.que, p.dia, p.seg, p.lim
    from pasados p join public.profiles pr on pr.id = p.user_id
   order by p.dia desc, 2;
$$;
revoke all on function public.planilla_limites_pasados(date, date) from public, anon;
grant execute on function public.planilla_limites_pasados(date, date) to authenticated;
