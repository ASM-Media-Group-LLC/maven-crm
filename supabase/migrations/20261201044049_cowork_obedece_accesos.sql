-- COWORK OBEDECE LOS ACCESOS (Alvaro, 01/12/2026, etapa 3 «como BLU»).
-- Con el interruptor de la empresa PRENDIDO, Cowork deja ver, entrar y supervisar
-- solo las salas de cowork_salas_visibles (etapa 2): lo de sus Posiciones + lo
-- extra − lo quitado, y siempre su propia sala. APAGADO (lo de hoy) todo sigue
-- exactamente igual: las funciones viejas se renombran a *_antes y se llaman tal
-- cual. Se prende desde Ajustes → Empresa cuando las áreas y las Posiciones ya
-- estén armadas (Alvaro eligió «empiezan limitados»: sin acceso, solo su sala).

-- ─── El interruptor, por empresa ─────────────────────────────────────────────
create table if not exists public.cowork_accesos_empresa (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  activo boolean not null default false,
  cambiado_por uuid,
  cambiado_at timestamptz not null default now()
);
alter table public.cowork_accesos_empresa enable row level security;
revoke all on public.cowork_accesos_empresa from anon, authenticated;

create or replace function public.cowork_accesos_mandan(_uid uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(exists (
    select 1 from public.cowork_accesos_empresa c
    join public.tenant_members m on m.tenant_id = c.tenant_id and m.user_id = _uid
    where c.activo
  ), false);
$$;
revoke all on function public.cowork_accesos_mandan(uuid) from public, anon;
grant execute on function public.cowork_accesos_mandan(uuid) to authenticated, service_role;

create or replace function public.cowork_accesos_estado()
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'activo', coalesce((select activo from public.cowork_accesos_empresa where tenant_id = public.current_tenant_id()), false),
    'puede', public.puedo_configurar_empresa());
$$;
revoke all on function public.cowork_accesos_estado() from public, anon;
grant execute on function public.cowork_accesos_estado() to authenticated;

create or replace function public.cowork_accesos_activar(_activo boolean)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.puedo_configurar_empresa() then
    raise exception 'Solo quien configura la empresa lo prende o lo apaga' using errcode = '42501';
  end if;
  insert into public.cowork_accesos_empresa(tenant_id, activo, cambiado_por, cambiado_at)
  values (public.current_tenant_id(), coalesce(_activo, false), (select auth.uid()), now())
  on conflict (tenant_id) do update set activo = excluded.activo, cambiado_por = excluded.cambiado_por, cambiado_at = now();
end $$;
revoke all on function public.cowork_accesos_activar(boolean) from public, anon;
grant execute on function public.cowork_accesos_activar(boolean) to authenticated;

-- ─── Las dos decisiones de Cowork, envueltas ─────────────────────────────────
do $renombrar$
begin
  if to_regprocedure('public.cowork_posicion_ver_sala_antes(uuid,text)') is null then
    alter function public.cowork_posicion_ver_sala(uuid, text) rename to cowork_posicion_ver_sala_antes;
  end if;
  if to_regprocedure('public.cowork_puede_supervisar_antes(uuid,uuid)') is null then
    alter function public.cowork_puede_supervisar(uuid, uuid) rename to cowork_puede_supervisar_antes;
  end if;
end
$renombrar$;
revoke all on function public.cowork_posicion_ver_sala_antes(uuid, text) from public, anon, authenticated;
revoke all on function public.cowork_puede_supervisar_antes(uuid, uuid) from public, anon, authenticated;
grant execute on function public.cowork_posicion_ver_sala_antes(uuid, text) to service_role;
grant execute on function public.cowork_puede_supervisar_antes(uuid, uuid) to service_role;

-- Supervisar (cámaras y pantallas) una sala: con el interruptor, solo las que ve.
create or replace function public.cowork_posicion_ver_sala(_session uuid, _room text)
returns boolean language plpgsql stable security definer set search_path = public, pg_temp as $$
declare actor uuid := (select auth.uid());
begin
  if not public.cowork_accesos_mandan(actor) then
    return public.cowork_posicion_ver_sala_antes(_session, _room);
  end if;
  if not exists (select 1 from public.cowork_sessions s where s.id = _session and s.tenant_id = public.current_tenant_id()) then
    return false;
  end if;
  if public.es_dueno(actor) then return true; end if;
  if not public.tiene_funcion(actor, 'Cowork|*') or not public.tiene_funcion(actor, 'N:cowork.verpantallas') then return false; end if;
  -- El Hub de los supervisores sigue con su regla de siempre.
  if _room = 'hub' then return coalesce(public.cowork_posicion_ver_sala_antes(_session, _room), true); end if;
  if _room is null or _room !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
  return exists (select 1 from public.cowork_rooms r where r.id = _room::uuid and r.session_id = _session)
     and _room::uuid in (select v from public.cowork_salas_visibles(actor) v);
end $$;
revoke all on function public.cowork_posicion_ver_sala(uuid, text) from public, anon;
grant execute on function public.cowork_posicion_ver_sala(uuid, text) to authenticated;

-- Entrar a un Cowork como supervisor: con el interruptor, si ve al menos una sala
-- de ese Cowork (además de la suya) y su Posición puede abrir salas.
create or replace function public.cowork_puede_supervisar(_user_id uuid, _session_id uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select case when not public.cowork_accesos_mandan(_user_id) then public.cowork_puede_supervisar_antes(_user_id, _session_id)
  else exists (select 1 from public.cowork_sessions s join public.tenant_members m on m.tenant_id = s.tenant_id and m.user_id = _user_id
               where s.id = _session_id)
   and (public.es_dueno(_user_id) or (
        public.tiene_funcion(_user_id, 'N:cowork.abrir') and public.tiene_funcion(_user_id, 'Cowork|*')
        and exists (select 1 from public.cowork_rooms r where r.session_id = _session_id
                    and r.id in (select v from public.cowork_salas_visibles(_user_id) v)
                    and r.id not in (select a.room_id from public.cowork_room_assignments a where a.user_id = _user_id and a.is_active))))
  end;
$$;
revoke all on function public.cowork_puede_supervisar(uuid, uuid) from public, anon;
grant execute on function public.cowork_puede_supervisar(uuid, uuid) to authenticated, service_role;

-- Entrar a una sala (join_room): con el interruptor, solo una que ve. null = no manda.
create or replace function public.cowork_puede_entrar_sala(_session uuid, _room uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select case when not public.cowork_accesos_mandan((select auth.uid())) then null
  else public.es_dueno((select auth.uid()))
    or (exists (select 1 from public.cowork_rooms r where r.id = _room and r.session_id = _session)
        and _room in (select v from public.cowork_salas_visibles((select auth.uid())) v)) end;
$$;
revoke all on function public.cowork_puede_entrar_sala(uuid, uuid) from public, anon;
grant execute on function public.cowork_puede_entrar_sala(uuid, uuid) to authenticated;

-- Para la pantalla: ¿manda el interruptor? y qué salas de ese Cowork ve.
create or replace function public.cowork_mis_salas(_session uuid)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'mandan', public.cowork_accesos_mandan((select auth.uid())),
    'todas', public.cowork_ve_todas((select auth.uid())),
    'salas', (select coalesce(jsonb_agg(r.id), '[]') from public.cowork_rooms r
              where r.session_id = _session and r.id in (select v from public.cowork_salas_visibles((select auth.uid())) v)));
$$;
revoke all on function public.cowork_mis_salas(uuid) from public, anon;
grant execute on function public.cowork_mis_salas(uuid) to authenticated;
