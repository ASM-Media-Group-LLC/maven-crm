-- HORAS DE QUIEN NO TRABAJA EN COWORK (planilla, pieza A1 del catálogo de Hubstaff)
--
-- Alvaro (09/12/2026): «De entrada a salida, menos pausas». Hasta hoy, a quien
-- tiene una Posición que no trabaja en Cowork el cierre del día le guardaba
-- 0 horas a pagar, porque la cuenta de Argos (argos_gracia_calculo) solo suma
-- tramos de Cowork. Ahora, para esas personas, el cierre cuenta el tiempo entre
-- sus marcas de entrada y salida y descuenta la pausa que pase de lo permitido.
--
--   · Quien SÍ trabaja en Cowork: nada cambia (misma cuenta de Argos).
--   · Argos y sus alertas no se tocan.
--   · Vale de hoy en adelante: lo ya guardado en horas_dia no se mueve.
--   · Con horario, solo cuenta lo marcado DENTRO del horario (el tiempo fuera
--     del turno va por la bandeja de horas por aprobar, como siempre).
--   · Las filas nuevas llevan regla = 'v2-sin-cowork'.
--
-- Para deshacer: volver a crear horas_cerrar_dia como en
-- 20261206163902_horas_dia_guardado.sql y
--   drop function if exists public.horas_sin_cowork_calculo(uuid, date, timestamptz, timestamptz);

-- ─── 1. La cuenta: marcas menos pausa de más ─────────────────────────────────
create or replace function public.horas_sin_cowork_calculo(_uid uuid, _dia date, _ini timestamptz, _fin timestamptz)
returns table (conectado_seg integer, trabajo_seg integer, pausa_seg integer, descuento_seg integer, a_pagar_seg integer)
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
#variable_conflict use_column
declare
  v_con numeric := 0; v_bano numeric := 0; v_otra numeric := 0; v_pag numeric := 0;
  v_comida_min integer; v_bano_min integer;
begin
  -- Tiempo marcado (recortado al horario, si lo hay).
  select coalesce(sum(greatest(0, extract(epoch from (
           least(m.fin, coalesce(_fin, m.fin)) - greatest(m.inicio, coalesce(_ini, m.inicio)))))), 0)
    into v_con
    from public.horario_marcas_del_dia(_uid, _dia) m
   where not m.abierta;

  -- Pausas tomadas dentro de ese tiempo marcado, por tipo.
  select coalesce(sum(z.d) filter (where z.kind = 'bano'), 0),
         coalesce(sum(z.d) filter (where z.kind is distinct from 'bano'), 0)
    into v_bano, v_otra
    from (
      select b.kind,
             greatest(0, extract(epoch from (
               least(coalesce(b.ended_at, m.fin), m.fin, coalesce(_fin, m.fin))
               - greatest(b.started_at, m.inicio, coalesce(_ini, m.inicio))))) as d
        from public.horario_marcas_del_dia(_uid, _dia) m
        join public.cowork_breaks b
          on b.user_id = _uid
         and b.started_at < m.fin
         and coalesce(b.ended_at, m.fin) > m.inicio
       where not m.abierta
    ) z;

  select p.comida_min, p.bano_min into v_comida_min, v_bano_min from public.argos_pausas_de(_uid) p;
  v_bano := least(v_bano, v_con);
  v_otra := least(v_otra, v_con - v_bano);
  -- La misma regla de pausa pagada que Argos: cada tipo hasta su cupo.
  v_pag := least(v_bano, coalesce(v_bano_min, 10) * 60) + least(v_otra, coalesce(v_comida_min, 30) * 60);

  conectado_seg := round(v_con)::int;
  pausa_seg := round(v_bano + v_otra)::int;
  trabajo_seg := round(v_con - v_bano - v_otra)::int;
  descuento_seg := round(v_bano + v_otra - v_pag)::int;
  a_pagar_seg := round(v_con - (v_bano + v_otra - v_pag))::int;
  return next;
end;
$$;
revoke all on function public.horas_sin_cowork_calculo(uuid, date, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.horas_sin_cowork_calculo(uuid, date, timestamptz, timestamptz) to service_role;

-- ─── 2. El cierre del día: mismo de antes + la rama de quien no está en Cowork ─
create or replace function public.horas_cerrar_dia(_dia date)
returns integer
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  u record; t record; g record;
  _entrada timestamptz; _salida timestamptz;
  _tarde int; _estado text; _n int := 0; _hecho int;
  _sin_cowork boolean; sc record;
begin
  for u in
    select distinct on (tm.user_id) tm.user_id, tm.tenant_id
      from public.tenant_members tm
     order by tm.user_id, tm.created_at
  loop
    if not coalesce((select c.registra_horas from public.jornada_config_de(u.user_id) c), false) then continue; end if;
    if exists (select 1 from public.horas_dia h where h.user_id = u.user_id and h.dia = _dia) then continue; end if;
    -- Algo pendiente de revisar ese día: se espera a que RR. HH. decida.
    if exists (select 1 from public.horario_revisiones r
                where r.user_id = u.user_id and r.dia = _dia and r.estado = 'pendiente') then continue; end if;

    select m.ini, m.fin into _entrada, _salida
      from (select min(x.inicio) ini, max(x.fin) fin, bool_or(x.abierta) abierta
              from public.horario_marcas_del_dia(u.user_id, _dia) x) m;
    -- Turno aún abierto: no se cierra todavía.
    if exists (select 1 from public.horario_marcas_del_dia(u.user_id, _dia) x where x.abierta) then continue; end if;

    select d.inicio, d.fin into t from public.turno_del_dia(u.user_id, _dia) d;
    -- Quien NO trabaja en Cowork (09/12/2026): su cuenta sale de sus marcas.
    _sin_cowork := not coalesce(public.debe_estar_en_cowork(u.user_id), true);

    if t.inicio is null then
      -- Sin horario ese día: solo se guarda si trabajó.
      if _entrada is null then continue; end if;
      if _sin_cowork then
        select * into sc from public.horas_sin_cowork_calculo(u.user_id, _dia, null, null);
        insert into public.horas_dia (user_id, dia, tenant_id, entrada, salida,
          conectado_seg, trabajo_seg, pausa_seg, descuento_seg, a_pagar_seg, estado, regla)
        values (u.user_id, _dia, u.tenant_id, _entrada, _salida,
          sc.conectado_seg, sc.trabajo_seg, sc.pausa_seg, sc.descuento_seg, sc.a_pagar_seg, 'sin_horario', 'v2-sin-cowork')
        on conflict do nothing;
        get diagnostics _hecho = row_count; _n := _n + _hecho;
        continue;
      end if;
      insert into public.horas_dia (user_id, dia, tenant_id, entrada, salida, conectado_seg, estado)
      values (u.user_id, _dia, u.tenant_id, _entrada, _salida,
              greatest(0, extract(epoch from (_salida - _entrada)))::int, 'sin_horario')
      on conflict do nothing;
      get diagnostics _hecho = row_count; _n := _n + _hecho;
      continue;
    end if;

    -- Le dejamos 2 h después del fin del turno por si sigue trabajando.
    if t.fin + interval '2 hours' > now() then continue; end if;

    select * into g from public.argos_gracia_calculo(u.user_id, _dia) limit 1;

    if _entrada is null then
      _estado := 'falto'; _tarde := 0;
    else
      _tarde := greatest(0, floor(extract(epoch from (_entrada - t.inicio)) / 60))::int;
      if _tarde > coalesce(public.tolerancia_de(u.user_id), 5) then _estado := 'tarde';
      else _estado := 'a_tiempo'; _tarde := 0; end if;
    end if;

    if _sin_cowork then
      select * into sc from public.horas_sin_cowork_calculo(u.user_id, _dia, t.inicio, t.fin);
      insert into public.horas_dia (user_id, dia, tenant_id, horario_inicio, horario_fin, entrada, salida,
        conectado_seg, trabajo_seg, pausa_seg, descuento_seg, a_pagar_seg, tarde_min, estado, regla)
      values (u.user_id, _dia, u.tenant_id, t.inicio, t.fin, _entrada, _salida,
        sc.conectado_seg, sc.trabajo_seg, sc.pausa_seg, sc.descuento_seg, sc.a_pagar_seg, _tarde, _estado, 'v2-sin-cowork')
      on conflict do nothing;
      get diagnostics _hecho = row_count; _n := _n + _hecho;
      continue;
    end if;

    insert into public.horas_dia (user_id, dia, tenant_id, horario_inicio, horario_fin, entrada, salida,
      conectado_seg, trabajo_seg, pausa_seg, sin_pantalla_seg, sin_camara_seg, descuento_seg, a_pagar_seg,
      tarde_min, estado)
    values (u.user_id, _dia, u.tenant_id, t.inicio, t.fin, _entrada, _salida,
      coalesce(g.conectado_seg, 0), coalesce(g.trabajo_seg, 0), coalesce(g.pausa_seg, 0),
      coalesce(g.sin_pantalla_seg, 0), coalesce(g.sin_camara_seg, 0), coalesce(g.descuento_seg, 0),
      coalesce(g.a_pagar_seg, 0), _tarde, _estado)
    on conflict do nothing;
    get diagnostics _hecho = row_count; _n := _n + _hecho;
  end loop;
  return _n;
end;
$$;
revoke all on function public.horas_cerrar_dia(date) from public, anon, authenticated;
grant execute on function public.horas_cerrar_dia(date) to service_role;
