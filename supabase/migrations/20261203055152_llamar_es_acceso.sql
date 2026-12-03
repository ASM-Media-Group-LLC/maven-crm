-- ═══════════════════════════════════════════════════════════════════════════
-- LLAMAR ES UN ACCESO + INTERRUPTORES POR PERSONA (Alvaro, 02/12/2026).
--
-- «No todos pueden llamar; todos pueden recibir.» Cerrado por defecto: una
-- Posición sin la opción no inicia llamadas. Cuatro opciones de Posición:
--   · N:msg.llamar             llamar a una persona (1 a 1) — ya existía
--   · N:msg.llamar_grupo       llamada de grupo desde un chat de grupo — nueva
--   · N:meet.crear             crear un Meet (y mandar el link al equipo) — nueva
--   · N:meet.invitar_externos  invitar gente de afuera — ya existía
-- Dueño y «acceso total» pasan solos (tiene_funcion ya lo hacía).
--
--  1. Las claves nuevas en el catálogo y en las claves válidas (igual que
--     N:pausas.equipo y N:meet.invitar_externos).
--  2. INTERRUPTORES POR PERSONA (lista corta; lo demás sigue solo por Posición):
--     las 4 de llamar, «Mensajes masivos» (N:msg.grupo + N:msg.difusion),
--     «Cowork obligatorio» y «Celular cuenta horas». Lo de la persona gana a la
--     Posición. Los cambia el Dueño o RR. HH., nunca los propios, nunca más de
--     lo que uno tiene. «Celular cuenta horas» solo el Dueño, y en Kash está
--     prohibido. Cambiar de Posición borra los interruptores de esa persona.
--     tiene_funcion, debe_estar_en_cowork y celular_cuenta_horas los respetan:
--     lo hace cumplir la base, no la pantalla.
--  3. EL SERVIDOR FRENA: iniciar una llamada (fila en calls), hacer sonar a otra
--     persona (call_participants) y, en las edges, crear un Meet o abrir una
--     llamada sin fila (livekit-token, meet-room) exigen la opción. Contestar o
--     entrar a una llamada a la que te invitaron siempre se puede.
--  4. DEVOLVER LA LLAMADA: quien no puede llamar sí puede devolver una llamada
--     perdida, solo a quien lo llamó y dentro de 30 minutos (se mira en calls).
--  5. KASH: solo los jefes llaman. «Dueño» (acceso total), «Admin», «Chatter
--     Supervisor», «Jefe de RR. HH.» y «HHRR» con las 4 prendidas; las demás
--     Posiciones de Kash con las 4 apagadas. Otras empresas: cerrado por
--     defecto (no se toca ninguna Posición suya).
--
-- Antes (01/12) se quitaron los bloqueos sueltos por persona
-- (personas_accesos_revision.denegadas): esto NO los revive. Es otra tabla, con
-- una lista corta y cerrada de claves.
--
-- Idempotente: se puede correr dos veces.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── 1. Las claves nuevas en los catálogos de la base ──────────────────────────
do $mig$
declare d text;
begin
  d := pg_get_functiondef('public.posiciones_funciones_catalogo'::regproc);
  if position('N:msg.llamar_grupo' in d) = 0 then
    if position('(''N:msg.llamar'',''Mensajes''),' in d) = 0 then
      raise exception 'posiciones_funciones_catalogo cambió: no se encuentra N:msg.llamar';
    end if;
    d := replace(d, '(''N:msg.llamar'',''Mensajes''),',
                    '(''N:msg.llamar'',''Mensajes''),' || chr(10) || '(''N:msg.llamar_grupo'',''Mensajes''),');
    execute d;
  end if;
  d := pg_get_functiondef('public.posiciones_funciones_catalogo'::regproc);
  if position('N:meet.crear' in d) = 0 then
    if position('(''Meet|Terminar reunión'',''Reuniones''),' in d) = 0 then
      raise exception 'posiciones_funciones_catalogo cambió: no se encuentra Meet|Terminar reunión';
    end if;
    execute replace(d, '(''Meet|Terminar reunión'',''Reuniones''),',
                       '(''Meet|Terminar reunión'',''Reuniones''),' || chr(10) || '(''N:meet.crear'',''Reuniones''),');
  end if;

  d := pg_get_functiondef('public.posicion_clave_valida'::regproc);
  if position('N:msg.llamar_grupo' in d) = 0 then
    if position('''N:msg.llamar'',' in d) = 0 then
      raise exception 'posicion_clave_valida cambió: no se encuentra N:msg.llamar';
    end if;
    d := replace(d, '''N:msg.llamar'',', '''N:msg.llamar'',''N:msg.llamar_grupo'',');
    execute d;
  end if;
  d := pg_get_functiondef('public.posicion_clave_valida'::regproc);
  if position('N:meet.crear' in d) = 0 then
    if position('''Meet|Terminar reunión'',' in d) = 0 then
      raise exception 'posicion_clave_valida cambió: no se encuentra Meet|Terminar reunión';
    end if;
    execute replace(d, '''Meet|Terminar reunión'',', '''Meet|Terminar reunión'',''N:meet.crear'',');
  end if;
end
$mig$;

-- ─── 2. Interruptores por persona ──────────────────────────────────────────────
create table if not exists public.personas_interruptores (
  user_id uuid not null references auth.users(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  clave text not null check (clave in (
    'N:msg.llamar', 'N:msg.llamar_grupo', 'N:meet.crear', 'N:meet.invitar_externos',
    'N:msg.grupo', 'N:msg.difusion', 'cowork_obligatorio', 'celular_cuenta_horas')),
  valor boolean not null,
  cambiado_por uuid references auth.users(id) on delete set null,
  cambiado_at timestamptz not null default now(),
  primary key (user_id, clave)
);
create index if not exists personas_interruptores_tenant on public.personas_interruptores (tenant_id);
alter table public.personas_interruptores enable row level security;

-- Leer: la persona lo suyo; Dueño y RR. HH. los de su empresa. Nadie escribe con
-- su sesión: solo persona_interruptor_guardar.
do $mig$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'personas_interruptores'
                  and policyname = 'personas_interruptores_ver') then
    create policy personas_interruptores_ver on public.personas_interruptores
      for select to authenticated
      using (user_id = (select auth.uid())
             or (tenant_id = public.current_tenant_id()
                 and (public.es_dueno((select auth.uid())) or public.es_rh((select auth.uid())))));
  end if;
end
$mig$;
revoke insert, update, delete on public.personas_interruptores from anon, authenticated;
grant select on public.personas_interruptores to authenticated;

-- Celular: una empresa puede prohibir que el Dueño lo prenda a una persona.
alter table public.celular_reglas_empresa add column if not exists persona_puede boolean not null default true;

-- ─── 3. tiene_funcion respeta el interruptor de la persona ─────────────────────
-- Lo de la Posición, sin el interruptor (la ficha muestra «Como su Posición: …»).
create or replace function public.funcion_por_posicion(_uid uuid, _clave text)
returns boolean language sql stable security definer set search_path to 'public', 'pg_temp' as $function$
  select _uid is not null
    and not coalesce((select m.deshabilitada from public.personas_borrador_marcas m where m.user_id=_uid),false)
    and (public.es_dueno(_uid) or exists(select 1 from public.posiciones_borrador_personas a
        join public.posiciones_borrador p on p.id=a.posicion_id
        join public.tenant_members m on m.user_id=a.user_id and m.tenant_id=p.tenant_id
        where a.user_id=_uid and p.activa and (p.acceso_total or p.checks->_clave='true'::jsonb)));
$function$;
revoke all on function public.funcion_por_posicion(uuid, text) from public, anon, authenticated;

-- El Dueño siempre pasa; si no, gana el interruptor de la persona; si no, su Posición.
create or replace function public.tiene_funcion(_uid uuid, _clave text)
returns boolean language sql stable security definer set search_path to 'public', 'pg_temp' as $function$
  select _uid is not null
    and not coalesce((select m.deshabilitada from public.personas_borrador_marcas m where m.user_id=_uid),false)
    and (public.es_dueno(_uid) or coalesce(
      (select i.valor from public.personas_interruptores i where i.user_id=_uid and i.clave=_clave),
      exists(select 1 from public.posiciones_borrador_personas a
        join public.posiciones_borrador p on p.id=a.posicion_id
        join public.tenant_members m on m.user_id=a.user_id and m.tenant_id=p.tenant_id
        where a.user_id=_uid and p.activa and (p.acceso_total or p.checks->_clave='true'::jsonb))));
$function$;

-- La pantalla (mis_funciones_posicion / funciones_posicion_de) recibe también
-- los interruptores de la persona, para esconder o mostrar los mismos botones.
do $mig$
declare d text; f text; ancla text := '''uid'',e.id,';
begin
  foreach f in array array['public.mis_funciones_posicion()', 'public.funciones_posicion_de(uuid)'] loop
    d := pg_get_functiondef(f::regprocedure);
    if position('personas_interruptores' in d) = 0 then
      if position(ancla in d) = 0 then
        raise exception '% cambió: no se encuentra «%»', f, ancla;
      end if;
      execute replace(d, ancla, ancla || '''interruptores'',coalesce((select jsonb_object_agg(i.clave,i.valor) from public.personas_interruptores i where i.user_id=e.id and i.clave like ''N:%''),''{}''::jsonb),');
    end if;
  end loop;
end
$mig$;

-- ─── 4. «Cowork obligatorio» y «Celular cuenta horas» por persona ─────────────
-- Lo de la Posición (copia de 20261127060000), y encima, el interruptor.
create or replace function public.debe_estar_en_cowork_por_posicion(_uid uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select _uid is not null and (
    case
      when exists (
        select 1 from public.posiciones_borrador_personas pp
          join public.posiciones_borrador pb on pb.id = pp.posicion_id and pb.activa
         where pp.user_id = _uid)
      then not exists (
        select 1 from public.posiciones_borrador_personas pp
          join public.posiciones_borrador pb on pb.id = pp.posicion_id and pb.activa
         where pp.user_id = _uid and not pb.debe_cowork)
      else not public.es_admin_o_dueno(_uid)
    end
  );
$$;
revoke all on function public.debe_estar_en_cowork_por_posicion(uuid) from public, anon, authenticated;

create or replace function public.debe_estar_en_cowork(_uid uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select _uid is not null and coalesce(
    (select i.valor from public.personas_interruptores i where i.user_id = _uid and i.clave = 'cowork_obligatorio'),
    public.debe_estar_en_cowork_por_posicion(_uid));
$$;

-- Lo de la Posición y la empresa (copia de 20261202205915), y encima, el interruptor.
create or replace function public.celular_cuenta_horas_por_posicion(_uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(
    (select bool_or(pb.celular_cuenta_horas)
       from public.posiciones_borrador_personas bp
       join public.posiciones_borrador pb on pb.id = bp.posicion_id and pb.activa
      where bp.user_id = _uid and pb.celular_cuenta_horas is not null),
    (select r.cuenta_horas
       from public.tenant_members tm
       join public.celular_reglas_empresa r on r.tenant_id = tm.tenant_id
      where tm.user_id = _uid limit 1),
    false);
$$;
revoke all on function public.celular_cuenta_horas_por_posicion(uuid) from public, anon, authenticated;

-- Un «Sí» de la persona no vale si su empresa lo prohíbe (Kash).
create or replace function public.celular_cuenta_horas(_uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(
    (select i.valor from public.personas_interruptores i
      where i.user_id = _uid and i.clave = 'celular_cuenta_horas'
        and (not i.valor or not exists (select 1 from public.celular_reglas_empresa r
                                         where r.tenant_id = i.tenant_id and not r.persona_puede))),
    public.celular_cuenta_horas_por_posicion(_uid));
$$;
revoke all on function public.celular_cuenta_horas(uuid) from public, anon, authenticated;
grant execute on function public.celular_cuenta_horas(uuid) to service_role;

-- ─── 5. Ver y cambiar los interruptores de una persona ─────────────────────────
-- ¿Puedo tocar los interruptores de esta persona? Dueño o RR. HH., de mi
-- empresa, nunca los míos ni los del Dueño; los de un admin, solo el Dueño.
create or replace function public.puedo_cambiar_interruptores(_persona uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select auth.uid()) is not null
    and _persona is not null and _persona <> (select auth.uid())
    and public.current_tenant_id() is not null
    and exists (select 1 from public.tenant_members m where m.user_id = _persona and m.tenant_id = public.current_tenant_id())
    and not exists (select 1 from public.tenant_owners o where o.user_id = _persona and o.tenant_id = public.current_tenant_id())
    and (public.es_dueno((select auth.uid()))
         or (public.es_rh((select auth.uid())) and not public.es_admin_o_dueno(_persona))), false);
$$;
revoke all on function public.puedo_cambiar_interruptores(uuid) from public, anon;
grant execute on function public.puedo_cambiar_interruptores(uuid) to authenticated;

create or replace function public.interruptores_de_persona(_persona uuid)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  yo uuid := (select auth.uid());
  t uuid := public.current_tenant_id();
begin
  if yo is null or t is null
     or not exists (select 1 from public.tenant_members m where m.user_id = _persona and m.tenant_id = t)
     or not (_persona = yo or public.es_dueno(yo) or public.es_rh(yo)) then
    raise exception 'interruptor_sin_permiso: no puedes ver los ajustes de esta persona'
      using errcode = '42501', hint = 'interruptor_sin_permiso';
  end if;
  return jsonb_build_object(
    'puedo', public.puedo_cambiar_interruptores(_persona),
    'soy_dueno', public.es_dueno(yo),
    'celular_prohibido', exists (select 1 from public.celular_reglas_empresa r where r.tenant_id = t and not r.persona_puede),
    'posicion', jsonb_build_object(
      'N:msg.llamar', public.funcion_por_posicion(_persona, 'N:msg.llamar'),
      'N:msg.llamar_grupo', public.funcion_por_posicion(_persona, 'N:msg.llamar_grupo'),
      'N:meet.crear', public.funcion_por_posicion(_persona, 'N:meet.crear'),
      'N:meet.invitar_externos', public.funcion_por_posicion(_persona, 'N:meet.invitar_externos'),
      'mensajes_masivos', public.funcion_por_posicion(_persona, 'N:msg.grupo') and public.funcion_por_posicion(_persona, 'N:msg.difusion'),
      'cowork_obligatorio', public.debe_estar_en_cowork_por_posicion(_persona),
      'celular_cuenta_horas', public.celular_cuenta_horas_por_posicion(_persona)),
    'filas', coalesce((select jsonb_agg(jsonb_build_object(
        'clave', i.clave, 'valor', i.valor, 'cambiado_at', i.cambiado_at,
        'cambiado_por', i.cambiado_por, 'por_nombre', p.full_name) order by i.clave)
      from public.personas_interruptores i
      left join public.profiles p on p.id = i.cambiado_por
      where i.user_id = _persona), '[]'::jsonb));
end $$;
revoke all on function public.interruptores_de_persona(uuid) from public, anon;
grant execute on function public.interruptores_de_persona(uuid) to authenticated;

-- _valor: true = «Sí», false = «No», null = «Como su Posición» (borra la fila).
create or replace function public.persona_interruptor_guardar(_persona uuid, _interruptor text, _valor boolean)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  yo uuid := (select auth.uid());
  t uuid := public.current_tenant_id();
  dueno boolean := public.es_dueno((select auth.uid()));
  claves text[];
  k text;
begin
  if _persona = yo then
    raise exception 'interruptor_propio: nadie cambia sus propios ajustes'
      using errcode = '42501', hint = 'interruptor_propio';
  end if;
  if not public.puedo_cambiar_interruptores(_persona) then
    raise exception 'interruptor_sin_permiso: solo el Dueño o RR. HH. cambian esto'
      using errcode = '42501', hint = 'interruptor_sin_permiso';
  end if;
  claves := case _interruptor
    when 'mensajes_masivos' then array['N:msg.grupo', 'N:msg.difusion']
    when 'N:msg.llamar' then array[_interruptor]
    when 'N:msg.llamar_grupo' then array[_interruptor]
    when 'N:meet.crear' then array[_interruptor]
    when 'N:meet.invitar_externos' then array[_interruptor]
    when 'cowork_obligatorio' then array[_interruptor]
    when 'celular_cuenta_horas' then array[_interruptor]
    else null end;
  if claves is null then
    raise exception 'interruptor_desconocido: ese ajuste no existe' using errcode = '22023', hint = 'interruptor_desconocido';
  end if;

  if _interruptor = 'celular_cuenta_horas' then
    if not dueno then
      raise exception 'interruptor_solo_dueno: solo el Dueño cambia si el celular cuenta horas'
        using errcode = '42501', hint = 'interruptor_solo_dueno';
    end if;
    if _valor is true and exists (select 1 from public.celular_reglas_empresa r where r.tenant_id = t and not r.persona_puede) then
      raise exception 'interruptor_celular_prohibido: en esta empresa el celular nunca cuenta horas'
        using errcode = '42501', hint = 'interruptor_celular_prohibido';
    end if;
  end if;

  -- Nunca dar más de lo que uno tiene.
  if not dueno then
    if _valor is true and (_interruptor like 'N:%' or _interruptor = 'mensajes_masivos') then
      foreach k in array claves loop
        if not public.tiene_funcion(yo, k) then
          raise exception 'interruptor_mas_de_lo_tuyo: no puedes dar algo que tú no tienes'
            using errcode = '42501', hint = 'interruptor_mas_de_lo_tuyo';
        end if;
      end loop;
    end if;
    if _interruptor = 'cowork_obligatorio' and _valor is false and public.debe_estar_en_cowork(yo) then
      raise exception 'interruptor_mas_de_lo_tuyo: no puedes dar algo que tú no tienes'
        using errcode = '42501', hint = 'interruptor_mas_de_lo_tuyo';
    end if;
  end if;

  foreach k in array claves loop
    if _valor is null then
      delete from public.personas_interruptores where user_id = _persona and clave = k;
    else
      insert into public.personas_interruptores (user_id, tenant_id, clave, valor, cambiado_por, cambiado_at)
      values (_persona, t, k, _valor, yo, now())
      on conflict (user_id, clave) do update
        set valor = excluded.valor, tenant_id = excluded.tenant_id,
            cambiado_por = excluded.cambiado_por, cambiado_at = excluded.cambiado_at;
    end if;
  end loop;
end $$;
revoke all on function public.persona_interruptor_guardar(uuid, text, boolean) from public, anon;
grant execute on function public.persona_interruptor_guardar(uuid, text, boolean) to authenticated;

-- Cambiar de Posición borra los interruptores de esa persona.
create or replace function public.personas_interruptores_al_cambiar_posicion()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    delete from public.personas_interruptores where user_id = old.user_id;
  else
    delete from public.personas_interruptores where user_id = new.user_id;
    if tg_op = 'UPDATE' and old.user_id is distinct from new.user_id then
      delete from public.personas_interruptores where user_id = old.user_id;
    end if;
  end if;
  return null;
end $$;
revoke all on function public.personas_interruptores_al_cambiar_posicion() from public, anon, authenticated;
drop trigger if exists personas_interruptores_al_cambiar_posicion on public.posiciones_borrador_personas;
create trigger personas_interruptores_al_cambiar_posicion
  after insert or delete or update of posicion_id, user_id on public.posiciones_borrador_personas
  for each row execute function public.personas_interruptores_al_cambiar_posicion();

-- ─── 6. ¿Puede iniciar esta llamada? (una sola regla para base y edges) ────────
-- Devolver una llamada perdida: quien me llamó (o me hizo sonar) en los últimos
-- 30 minutos y no contesté.
create or replace function public.puede_devolver_llamada(_uid uuid, _a uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(_uid is not null and _a is not null and _uid <> _a and (
    exists (select 1 from public.calls c
              join public.call_participants p on p.call_id = c.id and p.user_id = _uid
             where c.created_at > now() - interval '30 minutes'
               and coalesce(p.invitado_por, c.caller_id) = _a
               and p.status in ('missed', 'ringing', 'declined'))
    or exists (select 1 from public.calls c
                where c.created_at > now() - interval '30 minutes'
                  and c.caller_id = _a and c.receiver_id = _uid and c.start_time is null
                  and not exists (select 1 from public.call_participants p
                                   where p.call_id = c.id and p.user_id = _uid and p.status = 'accepted'))
  ), false);
$$;
revoke all on function public.puede_devolver_llamada(uuid, uuid) from public, anon, authenticated;
grant execute on function public.puede_devolver_llamada(uuid, uuid) to service_role;

create or replace function public.puedo_devolver_llamada(_a uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select public.puede_devolver_llamada((select auth.uid()), _a);
$$;
revoke all on function public.puedo_devolver_llamada(uuid) from public, anon;
grant execute on function public.puedo_devolver_llamada(uuid) to authenticated;

-- null = puede; si no, el código del error (la pantalla lo traduce).
create or replace function public.puede_iniciar_llamada(_uid uuid, _conversacion uuid, _receptor uuid)
returns text language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_grupo boolean;
begin
  if _uid is null then return 'llamar_sin_permiso'; end if;
  select c.type = 'group' into v_grupo from public.chat_conversations c where c.id = _conversacion;
  if coalesce(v_grupo, false) then
    if public.tiene_funcion(_uid, 'N:msg.llamar_grupo') then return null; end if;
    return 'llamar_grupo_sin_permiso';
  end if;
  if public.tiene_funcion(_uid, 'N:msg.llamar') then return null; end if;
  if _receptor is not null and public.puede_devolver_llamada(_uid, _receptor) then return null; end if;
  return 'llamar_sin_permiso';
end $$;
revoke all on function public.puede_iniciar_llamada(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.puede_iniciar_llamada(uuid, uuid, uuid) to service_role;

-- El candado de calls: crear la fila de una llamada es iniciarla. Las edges
-- (service_role, sin auth.uid()) revisan por su lado con puede_iniciar_llamada.
create or replace function public.calls_quien_puede_llamar()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_yo uuid := (select auth.uid());
  v_codigo text;
begin
  if v_yo is null then return new; end if;
  v_codigo := public.puede_iniciar_llamada(v_yo, new.conversation_id,
                case when new.is_group then null else new.receiver_id end);
  if v_codigo is not null then
    raise exception '%: tu Posición no permite iniciar esta llamada', v_codigo
      using errcode = '42501', hint = v_codigo;
  end if;
  return new;
end $$;
revoke all on function public.calls_quien_puede_llamar() from public, anon, authenticated;
drop trigger if exists calls_quien_puede_llamar on public.calls;
create trigger calls_quien_puede_llamar before insert on public.calls
  for each row execute function public.calls_quien_puede_llamar();

-- Hacer sonar a otra persona (sumarla o volver a llamarla) también es llamar.
-- Se deja: entrar uno mismo, y que quien inició el 1 a 1 haga sonar a su receptor
-- (eso ya lo revisó el candado de calls, devolver la llamada incluido).
create or replace function public.call_participants_quien_puede_llamar()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_yo uuid := (select auth.uid());
  v_call record;
begin
  if v_yo is null or new.user_id = v_yo or new.status is distinct from 'ringing' then return new; end if;
  if tg_op = 'UPDATE' and old.status = 'ringing' then return new; end if;
  select c.caller_id, c.receiver_id into v_call from public.calls c where c.id = new.call_id;
  if v_call.caller_id = v_yo and v_call.receiver_id = new.user_id then return new; end if;
  if public.tiene_funcion(v_yo, 'N:msg.llamar') or public.tiene_funcion(v_yo, 'N:msg.llamar_grupo') then return new; end if;
  raise exception 'llamar_sin_permiso: tu Posición no permite sumar gente a una llamada'
    using errcode = '42501', hint = 'llamar_sin_permiso';
end $$;
revoke all on function public.call_participants_quien_puede_llamar() from public, anon, authenticated;
drop trigger if exists call_participants_quien_puede_llamar on public.call_participants;
create trigger call_participants_quien_puede_llamar before insert or update of status on public.call_participants
  for each row execute function public.call_participants_quien_puede_llamar();

-- La política vieja exigía N:msg.llamar también a las llamadas de grupo y a la
-- devolución: ahora eso lo decide el candado de arriba. Queda Messenger|*.
alter policy posiciones_crear_llamada on public.calls
  with check (public.posicion_decision((select auth.uid()), 'Messenger|*') is distinct from false);

-- ─── 7. Kash: solo los jefes llaman ─────────────────────────────────────────────
-- Por empresa y nombre; solo Posiciones que aún no tienen N:msg.llamar_grupo
-- (así correrla de nuevo no pisa lo que el Dueño cambie después). Sin disparar
-- la traducción de Posiciones (posiciones_sincronizar): con varias empresas en
-- la base se niega, y estas claves no necesitan traducirse.
select set_config('maven.posiciones_aplicando', 'on', true);
update public.posiciones_borrador p
   set checks = p.checks || jsonb_build_object(
         'N:msg.llamar', x.jefe, 'N:msg.llamar_grupo', x.jefe,
         'N:meet.crear', x.jefe, 'N:meet.invitar_externos', x.jefe),
       updated_at = clock_timestamp()
  from (select b.id,
               (b.acceso_total
                or lower(regexp_replace(translate(b.nombre, 'ñÑáéíóúÁÉÍÓÚ', 'nNaeiouAEIOU'), '[^A-Za-z]', '', 'g'))
                   in ('dueno', 'admin', 'chattersupervisor', 'jefederrhh', 'hhrr')) as jefe
          from public.posiciones_borrador b
         where b.tenant_id = '30869615-f579-4981-8a1f-dbebc61eae2d') x
 where p.id = x.id
   and p.tenant_id = '30869615-f579-4981-8a1f-dbebc61eae2d'
   and not (p.checks ? 'N:msg.llamar_grupo');

-- Kash: el celular nunca cuenta horas, ni por persona.
insert into public.celular_reglas_empresa (tenant_id, cuenta_horas, persona_puede)
select '30869615-f579-4981-8a1f-dbebc61eae2d', false, false
 where exists (select 1 from public.tenants where id = '30869615-f579-4981-8a1f-dbebc61eae2d')
on conflict (tenant_id) do update set persona_puede = false;
