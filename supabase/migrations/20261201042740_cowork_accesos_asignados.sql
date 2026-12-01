-- ACCESOS DE COWORK ASIGNADOS, COMO BLU E INFLOWW (Alvaro, 30/11/2026, etapa 2).
-- En BLU cada rol tiene «Access all creators» y a cada empleado se le asignan
-- creadoras. En Maven lo que se asigna son las SALAS de Cowork:
--
--  · Cada Cowork (cowork_sessions: CHATTERS KASH, CLOSERS…) tiene su ÁREA
--    (areas_empresa) y sus salas la heredan; una sala suelta puede tener otra.
--  · La Posición: «Todas las salas» (como «Access all creators») y, de base,
--    áreas / Coworks / salas (posicion_cowork_acceso).
--  · La persona: lo extra que le dan o le quitan (persona_cowork_acceso), con
--    fecha de fin opcional. Gana lo de la persona. Nunca se da más de lo que ve
--    quien lo da. Al cambiar de Posición, lo extra se borra (empieza de cero).
--  · cowork_salas_visibles(persona): las salas que ve = lo de sus Posiciones +
--    lo que le dieron − lo que le quitaron, y siempre su propia sala.
-- Esta etapa solo guarda y muestra: que Cowork lo obedezca es la etapa 3.

-- ─── El área de cada Cowork y de cada sala ───────────────────────────────────
alter table public.cowork_sessions add column if not exists area_id uuid references public.areas_empresa(id) on delete set null;
alter table public.cowork_rooms add column if not exists area_id uuid references public.areas_empresa(id) on delete set null;

-- ─── «Todas las salas» y lo de base en la Posición ───────────────────────────
alter table public.posiciones_borrador add column if not exists cowork_todas boolean not null default false;

create table if not exists public.posicion_cowork_acceso (
  posicion_id uuid not null references public.posiciones_borrador(id) on delete cascade,
  tipo text not null check (tipo in ('area', 'cowork', 'sala')),
  ref_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (posicion_id, tipo, ref_id)
);

-- ─── Lo extra de cada persona ────────────────────────────────────────────────
create table if not exists public.persona_cowork_acceso (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  tipo text not null check (tipo in ('area', 'cowork', 'sala')),
  ref_id uuid not null,
  modo text not null check (modo in ('dar', 'quitar')),
  vence_at timestamptz,
  dado_por uuid,
  created_at timestamptz not null default now(),
  unique (user_id, tenant_id, tipo, ref_id)
);
create index if not exists persona_cowork_acceso_user_idx on public.persona_cowork_acceso(user_id, tenant_id);

alter table public.posicion_cowork_acceso enable row level security;
alter table public.persona_cowork_acceso enable row level security;
-- Se leen y escriben solo por las funciones de abajo.
revoke all on public.posicion_cowork_acceso from anon, authenticated;
revoke all on public.persona_cowork_acceso from anon, authenticated;

-- Al cambiar de Posición, lo extra se borra (como BLU: el rol nuevo trae lo suyo).
-- persona_aplicar_accesos solo borra/inserta lo que de verdad cambia, así que
-- guardar sin cambios no dispara esto.
create or replace function public.persona_cowork_reiniciar()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from public.persona_cowork_acceso where user_id = coalesce(new.user_id, old.user_id);
  return null;
end $$;
drop trigger if exists persona_cowork_reiniciar on public.posiciones_borrador_personas;
create trigger persona_cowork_reiniciar after insert or delete on public.posiciones_borrador_personas
  for each row execute function public.persona_cowork_reiniciar();

-- ─── ¿Qué salas ve? ──────────────────────────────────────────────────────────
-- ¿Ve todas? Dueño, o una Posición activa con acceso total o «Todas las salas».
create or replace function public.cowork_ve_todas(_uid uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(public.es_dueno(_uid) or exists (
    select 1 from public.posiciones_borrador_personas a
    join public.posiciones_borrador p on p.id = a.posicion_id
    where a.user_id = _uid and p.activa and (p.acceso_total or p.cowork_todas)
  ), false);
$$;

create or replace function public.cowork_salas_visibles(_uid uuid)
returns setof uuid language sql stable security definer set search_path = public, pg_temp as $$
  with empresa as (
    select m.tenant_id from public.tenant_members m where m.user_id = _uid
  ), salas as (
    select r.id, r.session_id, coalesce(r.area_id, s.area_id) area_id
      from public.cowork_rooms r join public.cowork_sessions s on s.id = r.session_id
     where s.tenant_id in (select tenant_id from empresa) and s.status = 'active'
  ), dar as (
    select a.tipo, a.ref_id from public.posicion_cowork_acceso a
      join public.posiciones_borrador_personas pp on pp.posicion_id = a.posicion_id and pp.user_id = _uid
      join public.posiciones_borrador p on p.id = a.posicion_id and p.activa
    union
    select x.tipo, x.ref_id from public.persona_cowork_acceso x
     where x.user_id = _uid and x.modo = 'dar' and (x.vence_at is null or x.vence_at > now())
  ), quitar as (
    select x.tipo, x.ref_id from public.persona_cowork_acceso x
     where x.user_id = _uid and x.modo = 'quitar' and (x.vence_at is null or x.vence_at > now())
  )
  select s.id from salas s
   where (public.cowork_ve_todas(_uid)
          or exists (select 1 from dar d where (d.tipo = 'sala' and d.ref_id = s.id) or (d.tipo = 'cowork' and d.ref_id = s.session_id) or (d.tipo = 'area' and d.ref_id = s.area_id)))
     and not exists (select 1 from quitar q where (q.tipo = 'sala' and q.ref_id = s.id) or (q.tipo = 'cowork' and q.ref_id = s.session_id) or (q.tipo = 'area' and q.ref_id = s.area_id))
  union
  -- Su propia sala, siempre.
  select ra.room_id from public.cowork_room_assignments ra where ra.user_id = _uid and ra.is_active;
$$;
revoke all on function public.cowork_ve_todas(uuid) from public, anon;
revoke all on function public.cowork_salas_visibles(uuid) from public, anon;
grant execute on function public.cowork_ve_todas(uuid) to authenticated, service_role;
grant execute on function public.cowork_salas_visibles(uuid) to authenticated, service_role;

-- Las salas que cubre un acceso (para el tope de quien lo da).
create or replace function public.cowork_salas_de(_tipo text, _ref uuid, _empresa uuid)
returns setof uuid language sql stable security definer set search_path = public, pg_temp as $$
  select r.id from public.cowork_rooms r join public.cowork_sessions s on s.id = r.session_id
   where s.tenant_id = _empresa and s.status = 'active'
     and ((_tipo = 'sala' and r.id = _ref) or (_tipo = 'cowork' and r.session_id = _ref)
          or (_tipo = 'area' and coalesce(r.area_id, s.area_id) = _ref));
$$;
revoke all on function public.cowork_salas_de(text, uuid, uuid) from public, anon, authenticated;

-- ¿Existe ese área / Cowork / sala en la empresa?
create or replace function public.cowork_ref_valida(_tipo text, _ref uuid, _empresa uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select case _tipo
    when 'area' then exists (select 1 from public.areas_empresa a where a.id = _ref and a.tenant_id = _empresa)
    when 'cowork' then exists (select 1 from public.cowork_sessions s where s.id = _ref and s.tenant_id = _empresa)
    when 'sala' then exists (select 1 from public.cowork_rooms r join public.cowork_sessions s on s.id = r.session_id where r.id = _ref and s.tenant_id = _empresa)
    else false end;
$$;
revoke all on function public.cowork_ref_valida(text, uuid, uuid) from public, anon, authenticated;

-- ─── Quién cambia qué ────────────────────────────────────────────────────────
-- Lo de una persona: el dueño, RR. HH. o quien está por encima en el organigrama.
-- Nadie lo suyo; al dueño nadie.
create or replace function public.puedo_dar_cowork_a(_persona uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select auth.uid()) is not null and (select auth.uid()) <> _persona and not public.es_dueno(_persona)
    and exists (select 1 from public.tenant_members m where m.user_id = _persona and m.tenant_id = public.current_tenant_id())
    and (public.es_dueno((select auth.uid())) or public.es_rh((select auth.uid())) or public.persona_debajo_de((select auth.uid()), _persona)), false);
$$;
revoke all on function public.puedo_dar_cowork_a(uuid) from public, anon;
grant execute on function public.puedo_dar_cowork_a(uuid) to authenticated;

-- ─── Lo que leen las pantallas ───────────────────────────────────────────────
-- Las áreas, los Coworks con sus salas y lo de cada Posición.
create or replace function public.cowork_accesos_datos()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare empresa uuid := public.current_tenant_id(); yo uuid := (select auth.uid());
begin
  if yo is null or empresa is null then raise exception 'Sin empresa' using errcode = '42501'; end if;
  return jsonb_build_object(
    'puede_areas', public.puedo_editar_turnos_empresa(),
    'puede_posiciones', public.es_dueno(yo) or public.posiciones_administra(yo, 'N:pos.permisos'),
    'areas', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'nombre', a.nombre) order by a.orden, a.nombre), '[]')
              from public.areas_empresa a where a.tenant_id = empresa),
    'coworks', (select coalesce(jsonb_agg(jsonb_build_object(
                  'id', s.id, 'nombre', s.name, 'area_id', s.area_id,
                  'salas', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'nombre', r.name, 'area_id', r.area_id) order by r.sort_order), '[]')
                            from public.cowork_rooms r where r.session_id = s.id)
                ) order by s.name), '[]')
                from public.cowork_sessions s where s.tenant_id = empresa and s.status = 'active'),
    'posiciones', (select coalesce(jsonb_agg(jsonb_build_object(
                     'id', p.id, 'nombre', p.nombre, 'todas', p.cowork_todas or p.acceso_total, 'acceso_total', p.acceso_total,
                     'accesos', (select coalesce(jsonb_agg(jsonb_build_object('tipo', a.tipo, 'ref_id', a.ref_id)), '[]')
                                 from public.posicion_cowork_acceso a where a.posicion_id = p.id)
                   ) order by p.orden, p.nombre), '[]')
                   from public.posiciones_borrador p where p.tenant_id = empresa)
  );
end $$;
revoke all on function public.cowork_accesos_datos() from public, anon;
grant execute on function public.cowork_accesos_datos() to authenticated;

-- Lo de una persona: lo de sus Posiciones (en gris), lo extra y las salas que ve.
create or replace function public.persona_cowork_datos(_persona uuid)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare empresa uuid := public.current_tenant_id(); yo uuid := (select auth.uid());
begin
  if yo is null or empresa is null then raise exception 'Sin empresa' using errcode = '42501'; end if;
  if not (_persona = yo or public.puedo_dar_cowork_a(_persona) or public.es_dueno(yo) or public.puede_vigilar(_persona)) then
    raise exception 'No puedes ver los accesos de esta persona' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'puede_editar', public.puedo_dar_cowork_a(_persona),
    'todas', public.cowork_ve_todas(_persona),
    'de_posicion', (select coalesce(jsonb_agg(jsonb_build_object('posicion', p.nombre, 'tipo', a.tipo, 'ref_id', a.ref_id)), '[]')
                    from public.posicion_cowork_acceso a
                    join public.posiciones_borrador p on p.id = a.posicion_id and p.activa
                    join public.posiciones_borrador_personas pp on pp.posicion_id = p.id and pp.user_id = _persona),
    'extras', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'tipo', x.tipo, 'ref_id', x.ref_id, 'modo', x.modo,
                 'vence_at', x.vence_at, 'vencido', x.vence_at is not null and x.vence_at <= now(),
                 'dado_por', (select full_name from public.profiles where id = x.dado_por)) order by x.created_at), '[]')
               from public.persona_cowork_acceso x where x.user_id = _persona and x.tenant_id = empresa),
    'visibles', (select coalesce(jsonb_agg(v), '[]') from public.cowork_salas_visibles(_persona) v)
  );
end $$;
revoke all on function public.persona_cowork_datos(uuid) from public, anon;
grant execute on function public.persona_cowork_datos(uuid) to authenticated;

-- ─── Guardar ─────────────────────────────────────────────────────────────────
create or replace function public.cowork_area_guardar(_tipo text, _id uuid, _area uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare empresa uuid := public.current_tenant_id();
begin
  if not public.puedo_editar_turnos_empresa() then raise exception 'No puedes cambiar las áreas' using errcode = '42501'; end if;
  if _area is not null and not exists (select 1 from public.areas_empresa a where a.id = _area and a.tenant_id = empresa) then
    raise exception 'Esa área no es de esta empresa' using errcode = '22023';
  end if;
  if _tipo = 'cowork' then
    update public.cowork_sessions set area_id = _area where id = _id and tenant_id = empresa;
  elsif _tipo = 'sala' then
    update public.cowork_rooms r set area_id = _area from public.cowork_sessions s
     where r.id = _id and s.id = r.session_id and s.tenant_id = empresa;
  else raise exception 'Tipo inválido' using errcode = '22023'; end if;
  if not found then raise exception 'No es de esta empresa' using errcode = '22023'; end if;
end $$;
revoke all on function public.cowork_area_guardar(text, uuid, uuid) from public, anon;
grant execute on function public.cowork_area_guardar(text, uuid, uuid) to authenticated;

-- Lo de la Posición: «Todas las salas» y la lista de base (se reemplaza entera).
create or replace function public.posicion_cowork_guardar(_posicion uuid, _todas boolean, _accesos jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare empresa uuid := public.current_tenant_id(); yo uuid := (select auth.uid()); x jsonb;
begin
  if not (public.es_dueno(yo) or public.posiciones_administra(yo, 'N:pos.permisos')) then
    raise exception 'No puedes cambiar los permisos de las Posiciones' using errcode = '42501';
  end if;
  if not exists (select 1 from public.posiciones_borrador p where p.id = _posicion and p.tenant_id = empresa) then
    raise exception 'Esa Posición no es de esta empresa' using errcode = '22023';
  end if;
  -- Nadie se da más a sí mismo: la Posición que uno ocupa la cambia alguien de más arriba.
  if not public.es_dueno(yo) and exists (select 1 from public.posiciones_borrador_personas a where a.posicion_id = _posicion and a.user_id = yo) then
    raise exception 'Nadie cambia la Posición que él mismo ocupa' using errcode = '42501';
  end if;
  update public.posiciones_borrador set cowork_todas = coalesce(_todas, false), updated_at = clock_timestamp() where id = _posicion;
  delete from public.posicion_cowork_acceso where posicion_id = _posicion;
  for x in select * from jsonb_array_elements(coalesce(_accesos, '[]'::jsonb)) loop
    if not public.cowork_ref_valida(x->>'tipo', (x->>'ref_id')::uuid, empresa) then
      raise exception 'Hay un acceso que no es de esta empresa' using errcode = '22023';
    end if;
    insert into public.posicion_cowork_acceso(posicion_id, tipo, ref_id) values (_posicion, x->>'tipo', (x->>'ref_id')::uuid)
    on conflict do nothing;
  end loop;
end $$;
revoke all on function public.posicion_cowork_guardar(uuid, boolean, jsonb) from public, anon;
grant execute on function public.posicion_cowork_guardar(uuid, boolean, jsonb) to authenticated;

-- Dar o quitar algo a una persona. Tope: quien da solo da lo que él mismo ve.
create or replace function public.persona_cowork_guardar(_persona uuid, _tipo text, _ref uuid, _modo text, _vence timestamptz)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare empresa uuid := public.current_tenant_id(); yo uuid := (select auth.uid());
begin
  if not public.puedo_dar_cowork_a(_persona) then raise exception 'No puedes cambiar los accesos de esta persona' using errcode = '42501'; end if;
  if _modo not in ('dar', 'quitar') then raise exception 'Modo inválido' using errcode = '22023'; end if;
  if not public.cowork_ref_valida(_tipo, _ref, empresa) then raise exception 'Eso no es de esta empresa' using errcode = '22023'; end if;
  if _vence is not null and _vence <= now() then raise exception 'La fecha de fin ya pasó' using errcode = '22023'; end if;
  if not public.es_dueno(yo) and exists (
    select 1 from public.cowork_salas_de(_tipo, _ref, empresa) s
     where s not in (select v from public.cowork_salas_visibles(yo) v)
  ) then
    raise exception 'Solo puedes dar o quitar salas que tú mismo ves' using errcode = '42501';
  end if;
  insert into public.persona_cowork_acceso(user_id, tenant_id, tipo, ref_id, modo, vence_at, dado_por)
  values (_persona, empresa, _tipo, _ref, _modo, _vence, yo)
  on conflict (user_id, tenant_id, tipo, ref_id) do update
    set modo = excluded.modo, vence_at = excluded.vence_at, dado_por = yo, created_at = now();
end $$;
revoke all on function public.persona_cowork_guardar(uuid, text, uuid, text, timestamptz) from public, anon;
grant execute on function public.persona_cowork_guardar(uuid, text, uuid, text, timestamptz) to authenticated;

create or replace function public.persona_cowork_borrar(_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare quien uuid;
begin
  select user_id into quien from public.persona_cowork_acceso where id = _id and tenant_id = public.current_tenant_id();
  if quien is null then raise exception 'No existe' using errcode = '22023'; end if;
  if not public.puedo_dar_cowork_a(quien) then raise exception 'No puedes cambiar los accesos de esta persona' using errcode = '42501'; end if;
  delete from public.persona_cowork_acceso where id = _id;
end $$;
revoke all on function public.persona_cowork_borrar(uuid) from public, anon;
grant execute on function public.persona_cowork_borrar(uuid) to authenticated;
