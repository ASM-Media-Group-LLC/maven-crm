-- ═══════════════════════════════════════════════════════════════════════════
-- REUNIONES Y LLAMADAS DE MAVEN CUENTAN COMO TRABAJO + «INVITAR GENTE DE AFUERA»
-- COMO FUNCIÓN DE POSICIÓN (Alvaro, 02/12/2026).
--
--  1. N:meet.invitar_externos: quién reparte links para gente de afuera (y la
--     admite en la sala de espera) lo decide la Posición. La edge meet-room ya
--     la mira (tiene_funcion); acá solo se vuelve una clave VÁLIDA, para que el
--     editor de Posiciones pueda guardarla. Igual que N:pausas.equipo
--     (20261202210127). No se prende en ninguna Posición: lo decide el dueño o
--     RR. HH. Supervisores y arriba siguen pudiendo sin ella (en la edge).
--  2. latir_llamada_maven: estar en una llamada de Maven —un Meet (meet_…) o una
--     llamada interna del Messenger (call-…)— deja el tramo 'meet' en el reloj
--     de Cowork para CUALQUIER persona del equipo, no solo anfitriones, aunque
--     tenga Cowork cerrado. Para quien no es anfitrión, solo EN TURNO (en_turno)
--     y nunca desde el celular si su empresa o Posición no lo permite (como el
--     resto del reloj). Admins y dueño siguen fuera, como en el vigía y Argos.
--     No se toca ningún aviso de Argos: el vigía «fuera de Cowork» ya respetaba
--     este latido.
--
-- Idempotente: se puede correr dos veces.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── 1. La clave en los catálogos de la base ──────────────────────────────────
do $mig$
declare d text;
begin
  d := pg_get_functiondef('public.posiciones_funciones_catalogo'::regproc);
  if position('N:meet.invitar_externos' in d) = 0 then
    if position('(''Meet|Terminar reunión'',''Reuniones''),' in d) = 0 then
      raise exception 'posiciones_funciones_catalogo cambió: no se encuentra Meet|Terminar reunión';
    end if;
    execute replace(d, '(''Meet|Terminar reunión'',''Reuniones''),',
                       '(''Meet|Terminar reunión'',''Reuniones''),' || chr(10) || '(''N:meet.invitar_externos'',''Reuniones''),');
  end if;
  d := pg_get_functiondef('public.posicion_clave_valida'::regproc);
  if position('N:meet.invitar_externos' in d) = 0 then
    if position('''Meet|Terminar reunión'',' in d) = 0 then
      raise exception 'posicion_clave_valida cambió: no se encuentra Meet|Terminar reunión';
    end if;
    execute replace(d, '''Meet|Terminar reunión'',', '''Meet|Terminar reunión'',''N:meet.invitar_externos'',');
  end if;
end
$mig$;

-- ─── 2. ¿A qué sesión de Cowork va el tiempo de la llamada? ──────────────────
-- La del anfitrión, como antes (cowork_sesion_de_anfitrion). Si no es
-- anfitrión: la sesión activa de su último tramo de hoy; si no, la activa donde
-- tiene sala asignada; si no, la activa donde es miembro. null = ninguna.
create or replace function public.cowork_sesion_de_persona(_uid uuid)
returns uuid
language sql
stable
security definer
set search_path to 'public'
as $$
  with activas as (
    select s.id from public.cowork_sessions s where s.status = 'active'
  )
  select coalesce(
    public.cowork_sesion_de_anfitrion(_uid),
    (select t.session_id
       from public.cowork_tiempo_segmentos t
      where t.user_id = _uid
        and t.last_seen_at > now() - interval '16 hours'
        and t.session_id in (select id from activas)
      order by t.last_seen_at desc
      limit 1),
    (select a.session_id
       from public.cowork_room_assignments a
      where a.user_id = _uid and a.is_active
        and a.session_id in (select id from activas)
      limit 1),
    (select m.session_id
       from public.cowork_memberships m
      where m.user_id = _uid
        and m.session_id in (select id from activas)
      order by m.joined_at desc nulls last
      limit 1)
  );
$$;
revoke all on function public.cowork_sesion_de_persona(uuid) from public, anon, authenticated;

-- ─── 3. El latido de la llamada (copia de 20261117200000, con el cambio) ──────
-- La llamada (que no es Cowork) late mientras está abierta. Si es un Meet o una
-- llamada del Messenger, el reloj de Cowork de quien late corre como 'meet'.
create or replace function public.latir_llamada_maven(_sala text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := (select auth.uid());
  v_ahora timestamptz := now();
  v_sesion uuid;
  v_abierto record;
begin
  if v_uid is null then return; end if;

  insert into public.llamada_maven_latido (user_id, sala, last_seen_at)
  values (v_uid, left(_sala, 200), v_ahora)
  on conflict (user_id) do update set sala = excluded.sala, last_seen_at = excluded.last_seen_at;

  -- Reuniones de Meet y llamadas internas del Messenger (02/12/2026). Las de
  -- Cowork (cowork_…) tienen su propio reloj.
  if _sala is null or (left(_sala, 5) <> 'meet_' and left(_sala, 5) <> 'call-') then return; end if;
  if public.es_admin_o_dueno(v_uid) then return; end if;
  v_sesion := public.cowork_sesion_de_anfitrion(v_uid);
  if v_sesion is null then
    -- Quien no es anfitrión: solo en su turno, y desde el celular solo si su
    -- empresa o Posición lo permite (20261202205915).
    if not public.en_turno(v_uid) then return; end if;
    if public.pedido_desde_celular() and not public.celular_cuenta_horas(v_uid) then return; end if;
    v_sesion := public.cowork_sesion_de_persona(v_uid);
  end if;
  if v_sesion is null then return; end if;

  -- El reloj nunca rompe el latido de la llamada: cualquier falla aquí (una
  -- carrera con el latido del Hub por el «un tramo abierto por persona», la
  -- guarda de agencia) se deja pasar y el próximo latido lo intenta de nuevo.
  begin
    select s.id, s.estado, s.room_id, s.last_seen_at
      into v_abierto
      from public.cowork_tiempo_segmentos s
     where s.user_id = v_uid and s.ended_at is null
     for update;

    if found then
      if v_abierto.last_seen_at > v_ahora - interval '90 seconds' then
        -- Ya hay un tramo vivo. Si es el de la reunión (o el Hub ya marca
        -- 'meet'), se estira; si es otro (Cowork abierto, una pausa), manda
        -- ese y no se pisa: la edge cowork-session ya lo marca 'meet'.
        if v_abierto.estado = 'meet' and v_abierto.room_id is null then
          update public.cowork_tiempo_segmentos set last_seen_at = v_ahora where id = v_abierto.id;
        end if;
        return;
      end if;
      -- Vencido: termina en su último latido, como en la edge.
      update public.cowork_tiempo_segmentos set ended_at = v_abierto.last_seen_at where id = v_abierto.id;
    end if;

    insert into public.cowork_tiempo_segmentos
      (session_id, room_id, user_id, estado, detalle, started_at, last_seen_at, equipo)
    values (v_sesion, null, v_uid, 'meet', 'meet_maven', v_ahora, v_ahora, 'meet_maven');
  exception when others then
    null;
  end;
end;
$$;
revoke all on function public.latir_llamada_maven(text) from public, anon;
grant execute on function public.latir_llamada_maven(text) to authenticated;

-- Salir: solo el latido de ESA llamada (si viene la sala) y el tramo de la
-- reunión o llamada se cierra en su último latido. Sin sala (versiones
-- anteriores de la app), como antes: borra el latido.
create or replace function public.salir_llamada_maven(_sala text default null)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then return; end if;
  delete from public.llamada_maven_latido
   where user_id = v_uid and (_sala is null or sala = left(_sala, 200));
  if _sala is null or left(_sala, 5) = 'meet_' or left(_sala, 5) = 'call-' then
    update public.cowork_tiempo_segmentos
       set ended_at = last_seen_at
     where user_id = v_uid and ended_at is null and equipo = 'meet_maven';
  end if;
end;
$$;
revoke all on function public.salir_llamada_maven(text) from public, anon;
grant execute on function public.salir_llamada_maven(text) to authenticated;
