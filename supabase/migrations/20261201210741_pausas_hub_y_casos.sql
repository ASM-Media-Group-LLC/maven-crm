-- PAUSAS Y ARGOS, LO QUE FALTABA (Alvaro, 01/12/2026: «sí, arréglalos»). Sigue a
-- 20261201205122_pausas_reglas_y_vigilante: dentro de su pausa nadie molesta a la
-- persona. Dos piezas todavía no lo sabían:
--
--  1. hub_problemas_ahora (tablero y avisos de supervisores): «equipo dormido» o
--     «sin conexión» con el Hub abierto, y cámara/pantalla, salían aunque la persona
--     estuviera comiendo con la pausa abierta desde el menú. Ahora en_pausa() manda
--     (las dos tablas de pausa).
--  2. argos_actividad_dia (lo que arma los casos de RR. HH.): el rato sin tocar nada,
--     la pantalla bloqueada y las apps ajenas DURANTE la comida contaban como falta.
--     Ahora lo que cae dentro de una pausa no cuenta (el total medido sí).
--
-- ⚠️ Fuera de una pausa nada cambia.
do $mig$
declare d text; ancla text;
begin
  -- 1. Hub: ningún problema mientras está en pausa.
  d := pg_get_functiondef('public.hub_problemas_ahora(timestamptz)'::regprocedure);
  ancla := 'where sup.viva and sup.en_hub and sup.conexion in (''desconectada'', ''dormido'')';
  if position(ancla in d) = 0 then raise exception 'hub_problemas_ahora cambió (1a)'; end if;
  d := replace(d, ancla, ancla || '
     and not public.en_pausa(sup.uid, _ahora)');
  ancla := 'and not sup.cam_on and not sup.en_pausa and not coalesce(us.pausa_abierta, false)';
  if position(ancla in d) = 0 then raise exception 'hub_problemas_ahora cambió (cámara)'; end if;
  d := replace(d, ancla, ancla || ' and not public.en_pausa(sup.uid, _ahora)');
  ancla := 'and sup.pantalla <> ''compartiendo'' and not sup.en_pausa and not coalesce(us.pausa_abierta, false)';
  if position(ancla in d) = 0 then raise exception 'hub_problemas_ahora cambió (pantalla)'; end if;
  d := replace(d, ancla, ancla || ' and not public.en_pausa(sup.uid, _ahora)');
  execute d;

  -- 2. Actividad del día: lo que cae dentro de una pausa no es falta.
  d := pg_get_functiondef('public.argos_actividad_dia(uuid,date)'::regprocedure);
  ancla := '           public.argos_app_clase(a.app, a.titulo, a.url) as clase
      from public.argos_uso_apps a, r';
  if position(ancla in d) = 0 then raise exception 'argos_actividad_dia cambió (u)'; end if;
  d := replace(d, ancla, '           public.argos_app_clase(a.app, a.titulo, a.url) as clase,
           (exists (select 1 from public.cowork_breaks b
                     where b.user_id = a.user_id
                       and b.started_at <= a.desde + (a.hasta - a.desde) / 2
                       and coalesce(b.ended_at, now()) > a.desde + (a.hasta - a.desde) / 2)
            or exists (select 1 from public.turno_pausas tp
                        where tp.user_id = a.user_id
                          and tp.inicio <= a.desde + (a.hasta - a.desde) / 2
                          and coalesce(tp.fin, now()) > a.desde + (a.hasta - a.desde) / 2)) as pausa
      from public.argos_uso_apps a, r');
  ancla := 'from u where u.clase = ''ajena''';
  if position(ancla in d) = 0 then raise exception 'argos_actividad_dia cambió (aj)'; end if;
  d := replace(d, ancla, 'from u where u.clase = ''ajena'' and not u.pausa');
  ancla := 'sum(case when u.clase in (''trabajo'', ''neutra'') then u.inac else 0 end)';
  if position(ancla in d) = 0 then raise exception 'argos_actividad_dia cambió (sin tocar)'; end if;
  d := replace(d, ancla, 'sum(case when u.clase in (''trabajo'', ''neutra'') and not u.pausa then u.inac else 0 end)');
  ancla := 'sum(case when u.clase = ''bloqueada'' then u.seg else 0 end)';
  if position(ancla in d) = 0 then raise exception 'argos_actividad_dia cambió (bloqueada)'; end if;
  d := replace(d, ancla, 'sum(case when u.clase = ''bloqueada'' and not u.pausa then u.seg else 0 end)');
  ancla := 'sum(case when u.clase = ''ajena'' then u.seg else 0 end)';
  if position(ancla in d) = 0 then raise exception 'argos_actividad_dia cambió (ajenas)'; end if;
  d := replace(d, ancla, 'sum(case when u.clase = ''ajena'' and not u.pausa then u.seg else 0 end)');
  execute d;
end $mig$;
