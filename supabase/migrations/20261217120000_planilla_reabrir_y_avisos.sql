-- PLANILLA: REABRIR, HOJA CON TODA LA GENTE Y AVISO DE DÍAS YA PAGADOS
-- (Alvaro, 17/12/2026, «Sí, arréglalas»; fallas halladas al probar un pago completo).
--
--   1. Una planilla aprobada o congelada se puede REABRIR mientras nadie esté marcado
--      como pagado. Pide la opción de aprobar; borra la foto y queda anotado quién.
--      planilla_ver dice si se puede (puedo_reabrir); la pantalla solo muestra el botón ahí.
--   2. hojas_bandeja trae a TODA la gente que gestiona quien mira, también con 0 horas,
--      para poder agregarle tiempo a mano.
--   3. hoja_ver dice, a quien gestiona, si ese día ya está en una planilla aprobada,
--      congelada o pagada, para avisar antes de corregirlo. Corregir sigue permitido.
--
-- No cambia ningún cálculo ni quién puede ver qué. Se puede correr dos veces.
-- Banco: supabase/tests/planilla_periodo_pago.ts (sección 11)
-- Vuelta atrás: planilla_avanzar y planilla_ver de 20261209140000; hoja_ver y
-- hojas_bandeja de 20261209080000.

alter table public.planilla_periodos
  add column if not exists reabierta_por uuid,
  add column if not exists reabierta_at  timestamptz;

-- ¿En qué va la planilla de ese día para esa persona? null = en ninguna todavía.
create or replace function public.hoja_dia_en_planilla(_tenant uuid, _uid uuid, _dia date)
returns text language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from public.planilla_pagos_horas h
                  where h.tenant_id = _tenant and h.user_id = _uid and h.quitado_at is null
                    and _dia between h.desde and h.hasta) then 'pagada'
    else (select case when l.pagada_at is not null then 'pagada' else pp.estado end
            from public.planilla_lineas l
            join public.planilla_periodos pp on pp.id = l.periodo_id
           where pp.tenant_id = _tenant and l.user_id = _uid and _dia between pp.desde and pp.hasta
             and pp.estado in ('aprobada', 'congelada', 'pagada')
           order by (l.pagada_at is not null) desc, pp.desde desc limit 1)
  end;
$$;
revoke all on function public.hoja_dia_en_planilla(uuid, uuid, date) from public, anon, authenticated;

-- ─── Los pasos: ahora también reabrir ───
create or replace function public.planilla_avanzar(_desde date, _hasta date, _a text, _fecha date default null, _nota text default null)
returns text language plpgsql security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); yo uuid := (select auth.uid()); pp public.planilla_periodos; quien text;
begin
  if not public.planilla_puedo('gestionar') then
    raise exception 'No tienes la opción de trabajar la planilla' using errcode = '42501';
  end if;
  if _desde is null or _hasta is null or _hasta < _desde or _hasta - _desde > 62 then
    raise exception 'Período no válido' using errcode = '22023';
  end if;
  insert into public.planilla_periodos (tenant_id, desde, hasta) values (t, _desde, _hasta)
  on conflict (tenant_id, desde, hasta) do nothing;
  select * into pp from public.planilla_periodos x
   where x.tenant_id = t and x.desde = _desde and x.hasta = _hasta for update;

  if _a = 'revision' and pp.estado = 'abierta' then
    update public.planilla_periodos set estado = 'revision', revision_por = yo, revision_at = now() where id = pp.id;

  elsif _a = 'abierta' and pp.estado = 'revision' then
    update public.planilla_periodos set estado = 'abierta' where id = pp.id;

  elsif _a = 'abierta' and pp.estado in ('aprobada', 'congelada') then
    -- Reabrir (17/12/2026): se borra la foto y las cuentas vuelven a salir de las horas.
    if not public.planilla_puedo('aprobar') then
      raise exception 'No tienes la opción de reabrir la planilla' using errcode = '42501';
    end if;
    if exists (select 1 from public.planilla_lineas l where l.periodo_id = pp.id and l.pagada_at is not null) then
      raise exception 'Ya hay personas marcadas como pagadas en este período. Quita esos pagos antes de reabrirla.' using errcode = '22023';
    end if;
    delete from public.planilla_lineas where periodo_id = pp.id;
    update public.planilla_periodos
       set estado = 'abierta', revision_por = null, revision_at = null, aprobada_por = null, aprobada_at = null,
           congelada_por = null, congelada_at = null, reabierta_por = yo, reabierta_at = now()
     where id = pp.id;

  elsif _a = 'aprobada' and pp.estado = 'revision' then
    if not public.planilla_puedo('aprobar') then
      raise exception 'No tienes la opción de aprobar la planilla' using errcode = '42501';
    end if;
    if _hasta >= (now() at time zone 'America/Bogota')::date then
      raise exception 'El período todavía no termina' using errcode = '22023';
    end if;
    if exists (select 1 from public.planilla_calcular(t, _desde, _hasta) c
                where c.falta is not null and c.horas_seg > 0 and public.planilla_en_periodo(t, c.user_id, _desde, _hasta)) then
      raise exception 'Hay personas con horas y sin sueldo cargado. Carga su sueldo antes de aprobar.' using errcode = '22023';
    end if;
    select c.nombre into quien
      from public.planilla_calcular(t, _desde, _hasta) c
      join public.planilla_pagos_horas h on h.tenant_id = t and h.user_id = c.user_id and h.quitado_at is null
                                        and h.desde <= _hasta and h.hasta >= _desde
     where c.horas_seg > 0 and public.planilla_en_periodo(t, c.user_id, _desde, _hasta)
     order by c.nombre limit 1;
    if quien is not null then
      raise exception 'A % ya se le pagaron por horas días de este período. Quita ese pago o cámbiale cada cuánto se le paga.', quien using errcode = '22023';
    end if;
    delete from public.planilla_lineas where periodo_id = pp.id;
    insert into public.planilla_lineas (periodo_id, user_id, nombre, tipo, monto, moneda, horas_seg, dias, tardes, faltas, total, partes, falta, extra_seg)
    select pp.id, c.user_id, c.nombre, c.tipo, c.monto, c.moneda, c.horas_seg, c.dias, c.tardes, c.faltas, c.total, c.partes, c.falta, c.extra_seg
      from public.planilla_calcular(t, _desde, _hasta) c
     where public.planilla_en_periodo(t, c.user_id, _desde, _hasta);
    update public.planilla_periodos set estado = 'aprobada', aprobada_por = yo, aprobada_at = now() where id = pp.id;

  elsif _a = 'congelada' and pp.estado = 'aprobada' then
    if not public.planilla_puedo('aprobar') then
      raise exception 'No tienes la opción de congelar la planilla' using errcode = '42501';
    end if;
    update public.planilla_periodos set estado = 'congelada', congelada_por = yo, congelada_at = now() where id = pp.id;

  elsif _a = 'pagada' and pp.estado = 'congelada' then
    if not public.planilla_puedo('aprobar') then
      raise exception 'No tienes la opción de marcar la planilla como pagada' using errcode = '42501';
    end if;
    if _fecha is null then
      raise exception 'Falta la fecha de pago' using errcode = '22023';
    end if;
    update public.planilla_lineas
       set pagada_at = now(), pagada_por = yo, pagada_fecha = _fecha, pagada_nota = nullif(btrim(coalesce(_nota, '')), '')
     where periodo_id = pp.id and pagada_at is null;
    update public.planilla_periodos
       set estado = 'pagada', pagada_por = yo, pagada_at = now(), pagada_fecha = _fecha,
           pagada_nota = nullif(btrim(coalesce(_nota, '')), '')
     where id = pp.id;

  else
    raise exception 'Ese paso no se puede dar desde «%»', pp.estado using errcode = '22023';
  end if;
  return _a;
end $$;

-- ─── Ver la planilla ───
create or replace function public.planilla_ver(_desde date, _hasta date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); pp public.planilla_periodos; _lineas jsonb;
begin
  if not public.planilla_puedo('gestionar') then
    raise exception 'No tienes la opción de ver la planilla' using errcode = '42501';
  end if;
  if _desde is null or _hasta is null or _hasta < _desde or _hasta - _desde > 62 then
    raise exception 'Período no válido' using errcode = '22023';
  end if;
  select * into pp from public.planilla_periodos x where x.tenant_id = t and x.desde = _desde and x.hasta = _hasta;
  if pp.id is not null and pp.estado in ('aprobada', 'congelada', 'pagada') then
    select coalesce(jsonb_agg(to_jsonb(l) - 'periodo_id' order by l.nombre), '[]'::jsonb) into _lineas
      from public.planilla_lineas l where l.periodo_id = pp.id;
  else
    select coalesce(jsonb_agg(to_jsonb(c) order by c.nombre), '[]'::jsonb) into _lineas
      from public.planilla_calcular(t, _desde, _hasta) c
     where public.planilla_en_periodo(t, c.user_id, _desde, _hasta);
  end if;
  return jsonb_build_object(
    'desde', _desde, 'hasta', _hasta,
    'estado', coalesce(pp.estado, 'abierta'),
    'terminado', _hasta < (now() at time zone 'America/Bogota')::date,
    'pagada_fecha', pp.pagada_fecha, 'pagada_nota', pp.pagada_nota,
    'aprobada_at', pp.aprobada_at, 'pagada_at', pp.pagada_at,
    'ya_por_horas', coalesce((select jsonb_agg(distinct h.user_id) from public.planilla_pagos_horas h
                               where h.tenant_id = t and h.quitado_at is null and h.desde <= _hasta and h.hasta >= _desde), '[]'::jsonb),
    'puedo_reabrir', coalesce(pp.estado in ('aprobada', 'congelada') and public.planilla_puedo('aprobar')
                       and not exists (select 1 from public.planilla_lineas l
                                        where l.periodo_id = pp.id and l.pagada_at is not null), false),
    'lineas', _lineas);
end $$;

-- ─── La hoja de una persona ───
create or replace function public.hoja_ver(_uid uuid, _desde date, _hasta date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); yo uuid := (select auth.uid()); gestiono boolean;
begin
  if yo is null or t is null then raise exception 'sin sesión' using errcode = '42501'; end if;
  if _hasta < _desde or _hasta - _desde > 62 then raise exception 'Rango de fechas no válido'; end if;
  gestiono := public.hoja_gestiono_a(_uid);
  if _uid <> yo and not gestiono then
    raise exception 'No puedes ver las horas de esta persona' using errcode = '42501';
  end if;
  if not exists (select 1 from public.tenant_members m where m.user_id = _uid and m.tenant_id = t) then
    raise exception 'No puedes ver las horas de esta persona' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'gestiono', gestiono,
    'config', (select to_jsonb(c) from public.hoja_config_de(t) c),
    'dias', coalesce((
      select jsonb_agg(jsonb_build_object(
               'dia', g.dia, 'estado', h.estado, 'horario_inicio', h.horario_inicio, 'horario_fin', h.horario_fin,
               'entrada', h.entrada, 'salida', h.salida, 'trabajo_seg', coalesce(h.trabajo_seg, 0),
               'pausa_seg', coalesce(h.pausa_seg, 0), 'descuento_seg', coalesce(h.descuento_seg, 0),
               'tarde_min', coalesce(h.tarde_min, 0), 'guardado_seg', coalesce(h.a_pagar_seg, 0),
               'ajuste_seg', coalesce(a.aprobado, 0),
               'total_seg', greatest(0, coalesce(h.a_pagar_seg, 0) + coalesce(a.aprobado, 0)),
               'bloqueado', public.hoja_bloqueada(t, _uid, g.dia),
               'planilla', case when gestiono then public.hoja_dia_en_planilla(t, _uid, g.dia) end,
               'ajustes', coalesce(a.lista, '[]'::jsonb)) order by g.dia)
        from (select generate_series(_desde, _hasta, interval '1 day')::date as dia) g
        left join public.horas_dia h on h.user_id = _uid and h.dia = g.dia
        left join lateral (
          select sum(x.segundos) filter (where x.estado = 'aprobado' and not x.es_pausa)::int as aprobado,
                 jsonb_agg(jsonb_build_object('id', x.id, 'segundos', x.segundos, 'desde', x.desde, 'hasta', x.hasta,
                             'es_pausa', x.es_pausa, 'motivo', x.motivo, 'nota', x.nota, 'estado', x.estado,
                             'pedido_por', x.pedido_por,
                             'pedido_por_nombre', (select p.full_name from public.profiles p where p.id = x.pedido_por),
                             'creado_at', x.creado_at, 'decidido_at', x.decidido_at, 'decidido_nota', x.decidido_nota,
                             'decidido_por_nombre', (select p.full_name from public.profiles p where p.id = x.decidido_por))
                           order by x.creado_at) as lista
            from public.horas_ajustes x
           where x.tenant_id = t and x.user_id = _uid and x.dia = g.dia and x.estado <> 'quitado') a on true), '[]'::jsonb),
    'hojas', coalesce((
      select jsonb_agg(jsonb_build_object('desde', j.desde, 'hasta', j.hasta, 'estado', j.estado, 'enviada_at', j.enviada_at,
                         'decidida_at', j.decidida_at, 'nota', j.nota,
                         'decidida_por_nombre', (select p.full_name from public.profiles p where p.id = j.decidida_por))
                       order by j.desde)
        from public.horas_hojas j
       where j.tenant_id = t and j.user_id = _uid and j.desde <= _hasta and j.hasta >= _desde), '[]'::jsonb));
end $$;

-- ─── La bandeja: toda la gente ───
create or replace function public.hojas_bandeja(_desde date, _hasta date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); yo uuid := (select auth.uid());
begin
  if yo is null or t is null then raise exception 'sin sesión' using errcode = '42501'; end if;
  if _hasta < _desde or _hasta - _desde > 62 then raise exception 'Rango de fechas no válido'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'user_id', p.id, 'nombre', coalesce(nullif(btrim(p.full_name), ''), '—'), 'avatar_url', p.avatar_url,
             'horas_seg', coalesce(h.seg, 0) + coalesce(a.aprobado, 0),
             'a_mano_seg', coalesce(a.aprobado, 0), 'dias', coalesce(h.dias, 0),
             'tardes', coalesce(h.tardes, 0), 'faltas', coalesce(h.faltas, 0),
             'pendientes', coalesce(a.pendientes, 0),
             'hoja', (select jsonb_build_object('estado', j.estado, 'enviada_at', j.enviada_at, 'nota', j.nota)
                        from public.horas_hojas j
                       where j.tenant_id = t and j.user_id = p.id and j.desde = _desde and j.hasta = _hasta))
           order by coalesce(nullif(btrim(p.full_name), ''), '—'))
      from public.tenant_members m
      join public.profiles p on p.id = m.user_id and p.deleted_at is null
      left join lateral (
        select sum(d.a_pagar_seg)::int as seg, count(*) filter (where d.a_pagar_seg > 0)::int as dias,
               count(*) filter (where d.estado = 'tarde')::int as tardes,
               count(*) filter (where d.estado = 'falto')::int as faltas
          from public.horas_dia d where d.user_id = p.id and d.dia between _desde and _hasta) h on true
      left join lateral (
        select sum(x.segundos) filter (where x.estado = 'aprobado' and not x.es_pausa)::int as aprobado,
               count(*) filter (where x.estado = 'pendiente')::int as pendientes
          from public.horas_ajustes x
         where x.tenant_id = t and x.user_id = p.id and x.dia between _desde and _hasta) a on true
     where m.tenant_id = t and public.hoja_gestiono_a(p.id)), '[]'::jsonb);
end $$;

revoke all on function public.planilla_avanzar(date, date, text, date, text) from public, anon;
revoke all on function public.planilla_ver(date, date) from public, anon;
revoke all on function public.hoja_ver(uuid, date, date) from public, anon;
revoke all on function public.hojas_bandeja(date, date) from public, anon;
grant execute on function public.planilla_avanzar(date, date, text, date, text) to authenticated;
grant execute on function public.planilla_ver(date, date) to authenticated;
grant execute on function public.hoja_ver(uuid, date, date) to authenticated;
grant execute on function public.hojas_bandeja(date, date) to authenticated;
