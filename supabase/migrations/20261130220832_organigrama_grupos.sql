-- EL ORGANIGRAMA DE GRUPOS (Alvaro, 30/11/2026: «todo tiene que ser como BLU e
-- Infloww»). Visto en las dos apps en su computadora: cada empresa arma GRUPOS
-- anidados (Agencia → GRUPO A+ → A+ a.m. / p.m. / madr…) y cada persona está en
-- UN grupo. «Él y su gente» = las personas de los grupos que cuelgan del suyo.
-- La Posición dice QUÉ puede hacer; el grupo dice DE QUIÉN es jefe.
--
--  · grupos_empresa: los grupos de cada empresa, con su grupo de arriba.
--  · personas_grupo: en qué grupo está cada persona (uno solo).
--  · persona_debajo_de(jefe, persona): ¿la persona está en un grupo que cuelga
--    del grupo del jefe? Se SUMA a la regla de «su equipo» de las Posiciones
--    (posicion_persona_en_alcance): la vieja por equipos sigue valiendo hasta que
--    el dueño termine de armar el organigrama; nadie pierde nada hoy.
--  · Grupos iniciales desde lo que Maven ya sabe (equipos, supervisores y
--    equipos a cargo), igual para cualquier empresa: no hay nada escrito para una.
--  · Lo cambian: el dueño, quien configura la empresa y RR. HH. Nadie se cambia
--    su propio grupo.

-- ─── Tablas ──────────────────────────────────────────────────────────────────
create table if not exists public.grupos_empresa (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  nombre text not null check (char_length(btrim(nombre)) between 1 and 60),
  padre_id uuid references public.grupos_empresa(id) on delete set null,
  orden int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists grupos_empresa_tenant_idx on public.grupos_empresa(tenant_id);
create index if not exists grupos_empresa_padre_idx on public.grupos_empresa(padre_id);
create unique index if not exists grupos_empresa_nombre_unico
  on public.grupos_empresa(tenant_id, coalesce(padre_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(btrim(nombre)));

create table if not exists public.personas_grupo (
  user_id uuid not null references public.profiles(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  grupo_id uuid not null references public.grupos_empresa(id) on delete cascade,
  updated_by uuid,
  updated_at timestamptz not null default now(),
  primary key (user_id, tenant_id)
);
create index if not exists personas_grupo_grupo_idx on public.personas_grupo(grupo_id);

alter table public.grupos_empresa enable row level security;
alter table public.personas_grupo enable row level security;
drop policy if exists grupos_empresa_ver on public.grupos_empresa;
create policy grupos_empresa_ver on public.grupos_empresa for select to authenticated
  using (tenant_id = public.current_tenant_id());
drop policy if exists personas_grupo_ver on public.personas_grupo;
create policy personas_grupo_ver on public.personas_grupo for select to authenticated
  using (tenant_id = public.current_tenant_id());
-- Se escribe solo por las funciones de abajo.
revoke insert, update, delete on public.grupos_empresa from anon, authenticated;
revoke insert, update, delete on public.personas_grupo from anon, authenticated;

-- Un grupo no puede colgar de sí mismo ni de uno de los suyos (sin vueltas).
create or replace function public.grupos_empresa_sin_vueltas()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.padre_id is null then return new; end if;
  if new.padre_id = new.id then raise exception 'Un grupo no puede estar dentro de sí mismo' using errcode = '22023'; end if;
  if not exists (select 1 from public.grupos_empresa g where g.id = new.padre_id and g.tenant_id = new.tenant_id) then
    raise exception 'El grupo de arriba no es de esta empresa' using errcode = '22023';
  end if;
  if exists (
    with recursive arriba(id, padre_id) as (
      select g.id, g.padre_id from public.grupos_empresa g where g.id = new.padre_id
      union all
      select g.id, g.padre_id from public.grupos_empresa g join arriba a on g.id = a.padre_id
    ) select 1 from arriba where id = new.id
  ) then
    raise exception 'Ese grupo ya está dentro de este: quedaría en círculo' using errcode = '22023';
  end if;
  return new;
end $$;
drop trigger if exists grupos_empresa_sin_vueltas on public.grupos_empresa;
create trigger grupos_empresa_sin_vueltas before insert or update of padre_id on public.grupos_empresa
  for each row execute function public.grupos_empresa_sin_vueltas();

-- ─── ¿Está debajo? ───────────────────────────────────────────────────────────
-- Los grupos que cuelgan (a cualquier profundidad) del grupo de _jefe, sin el suyo.
create or replace function public.persona_debajo_de(_jefe uuid, _persona uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(_jefe is not null and _persona is not null and _jefe <> _persona and exists (
    with recursive mio as (
      select pg.grupo_id, pg.tenant_id from public.personas_grupo pg where pg.user_id = _jefe
    ), abajo(id) as (
      select g.id from public.grupos_empresa g join mio m on g.padre_id = m.grupo_id and g.tenant_id = m.tenant_id
      union
      select g.id from public.grupos_empresa g join abajo a on g.padre_id = a.id
    )
    select 1 from public.personas_grupo t join abajo a on a.id = t.grupo_id where t.user_id = _persona
  ), false);
$$;
revoke all on function public.persona_debajo_de(uuid, uuid) from public, anon;
grant execute on function public.persona_debajo_de(uuid, uuid) to authenticated, service_role;

-- La regla de «su equipo» de las Posiciones suma el organigrama.
do $mig$
declare d text; ancla text := 'e.equipo=public.equipo_de(t.id)))';
begin
  d := pg_get_functiondef('public.posicion_persona_en_alcance(uuid,uuid,text)'::regprocedure);
  if position('persona_debajo_de' in d) = 0 then
    if position(ancla in d) = 0 then
      raise exception 'posicion_persona_en_alcance cambió: no se encuentra la regla de equipos a cargo';
    end if;
    execute replace(d, ancla, 'e.equipo=public.equipo_de(t.id))' || chr(10) ||
      '             or public.persona_debajo_de(_caller,t.id))');
  end if;
end
$mig$;

-- ─── Quién lo cambia ─────────────────────────────────────────────────────────
create or replace function public.puedo_editar_organigrama()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(public.puedo_configurar_empresa() or public.es_rh((select auth.uid())), false);
$$;
revoke all on function public.puedo_editar_organigrama() from public, anon;
grant execute on function public.puedo_editar_organigrama() to authenticated;

-- ─── Lo que ve la pantalla ───────────────────────────────────────────────────
create or replace function public.organigrama_de_mi_empresa()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare empresa uuid := public.current_tenant_id();
begin
  if (select auth.uid()) is null or empresa is null then
    raise exception 'Sin empresa' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'puede_editar', public.puedo_editar_organigrama(),
    'yo', (select auth.uid()),
    'grupos', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'nombre', g.nombre, 'padre_id', g.padre_id, 'orden', g.orden)
                 order by g.orden, lower(g.nombre)), '[]')
               from public.grupos_empresa g where g.tenant_id = empresa),
    'personas', (select coalesce(jsonb_agg(jsonb_build_object(
                   'id', p.id, 'nombre', p.full_name, 'avatar_url', p.avatar_url,
                   'grupo_id', pg.grupo_id,
                   'dueno', public.es_dueno(p.id),
                   'posiciones', (select coalesce(jsonb_agg(pb.nombre order by pb.orden, pb.nombre), '[]')
                                  from public.posiciones_borrador_personas a
                                  join public.posiciones_borrador pb on pb.id = a.posicion_id and pb.tenant_id = empresa
                                  where a.user_id = p.id)
                 ) order by p.full_name), '[]')
                 from public.tenant_members m
                 join public.profiles p on p.id = m.user_id and p.deleted_at is null
                 left join public.personas_grupo pg on pg.user_id = p.id and pg.tenant_id = empresa
                 where m.tenant_id = empresa)
  );
end $$;
revoke all on function public.organigrama_de_mi_empresa() from public, anon;
grant execute on function public.organigrama_de_mi_empresa() to authenticated;

create or replace function public.grupo_guardar(_id uuid, _nombre text, _padre uuid)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare empresa uuid := public.current_tenant_id(); nuevo uuid;
begin
  if not public.puedo_editar_organigrama() then
    raise exception 'No puedes cambiar el organigrama' using errcode = '42501';
  end if;
  if _nombre is null or char_length(btrim(_nombre)) not between 1 and 60 then
    raise exception 'El nombre del grupo va de 1 a 60 letras' using errcode = '22023';
  end if;
  if _padre is not null and not exists (select 1 from public.grupos_empresa g where g.id = _padre and g.tenant_id = empresa) then
    raise exception 'El grupo de arriba no es de esta empresa' using errcode = '22023';
  end if;
  if _id is null then
    insert into public.grupos_empresa(tenant_id, nombre, padre_id, orden)
    values (empresa, btrim(_nombre), _padre,
            coalesce((select max(orden) + 1 from public.grupos_empresa where tenant_id = empresa and padre_id is not distinct from _padre), 0))
    returning id into nuevo;
    return nuevo;
  end if;
  update public.grupos_empresa set nombre = btrim(_nombre), padre_id = _padre, updated_at = now()
   where id = _id and tenant_id = empresa;
  if not found then raise exception 'Ese grupo no es de esta empresa' using errcode = '22023'; end if;
  return _id;
end $$;
revoke all on function public.grupo_guardar(uuid, text, uuid) from public, anon;
grant execute on function public.grupo_guardar(uuid, text, uuid) to authenticated;

-- Al borrar un grupo, sus grupos de adentro y su gente suben al de arriba.
create or replace function public.grupo_borrar(_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare empresa uuid := public.current_tenant_id(); arriba uuid;
begin
  if not public.puedo_editar_organigrama() then
    raise exception 'No puedes cambiar el organigrama' using errcode = '42501';
  end if;
  select padre_id into arriba from public.grupos_empresa where id = _id and tenant_id = empresa;
  if not found then raise exception 'Ese grupo no es de esta empresa' using errcode = '22023'; end if;
  update public.grupos_empresa set padre_id = arriba, updated_at = now() where padre_id = _id and tenant_id = empresa;
  if arriba is not null then
    update public.personas_grupo set grupo_id = arriba, updated_by = (select auth.uid()), updated_at = now()
     where grupo_id = _id and tenant_id = empresa;
  end if;
  delete from public.grupos_empresa where id = _id and tenant_id = empresa;
end $$;
revoke all on function public.grupo_borrar(uuid) from public, anon;
grant execute on function public.grupo_borrar(uuid) to authenticated;

-- Poner a una persona en un grupo (o sacarla con _grupo null). Nadie se mueve a
-- sí mismo; al Dueño solo lo mueve el Dueño.
create or replace function public.persona_grupo_guardar(_persona uuid, _grupo uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare empresa uuid := public.current_tenant_id(); yo uuid := (select auth.uid());
begin
  if not public.puedo_editar_organigrama() then
    raise exception 'No puedes cambiar el organigrama' using errcode = '42501';
  end if;
  if _persona = yo and not public.es_dueno(yo) then
    raise exception 'Nadie cambia su propio grupo' using errcode = '42501';
  end if;
  if public.es_dueno(_persona) and not public.es_dueno(yo) then
    raise exception 'Al Dueño solo lo mueve el Dueño' using errcode = '42501';
  end if;
  if not exists (select 1 from public.tenant_members m where m.user_id = _persona and m.tenant_id = empresa) then
    raise exception 'Esa persona no es de esta empresa' using errcode = '22023';
  end if;
  if _grupo is null then
    delete from public.personas_grupo where user_id = _persona and tenant_id = empresa;
    return;
  end if;
  if not exists (select 1 from public.grupos_empresa g where g.id = _grupo and g.tenant_id = empresa) then
    raise exception 'Ese grupo no es de esta empresa' using errcode = '22023';
  end if;
  insert into public.personas_grupo(user_id, tenant_id, grupo_id, updated_by, updated_at)
  values (_persona, empresa, _grupo, yo, now())
  on conflict (user_id, tenant_id) do update set grupo_id = excluded.grupo_id, updated_by = yo, updated_at = now();
end $$;
revoke all on function public.persona_grupo_guardar(uuid, uuid) from public, anon;
grant execute on function public.persona_grupo_guardar(uuid, uuid) to authenticated;

-- ─── Grupos iniciales desde lo que Maven ya sabe ─────────────────────────────
-- Por empresa y por equipo (equipo_de; sin «Otros»): un grupo con el nombre del
-- equipo. Si el equipo tiene supervisores y además gente, la gente va en un
-- grupo de adentro «<equipo> · equipo». Quien tiene equipos a cargo: los grupos
-- de esos equipos cuelgan del grupo de su propio equipo. Solo en empresas que
-- todavía no tienen ningún grupo (no pisa lo que alguien ya armó).
do $sembrar$
declare emp record; eq record; g uuid; sub uuid; c record; propio uuid;
begin
  for emp in select t.id from public.tenants t
             where not exists (select 1 from public.grupos_empresa x where x.tenant_id = t.id) loop
    for eq in
      select public.equipo_de(m.user_id) equipo,
             count(*) filter (where p.nivel = 'supervisor') sup,
             count(*) filter (where coalesce(p.nivel, '') <> 'supervisor') resto
        from public.tenant_members m join public.profiles p on p.id = m.user_id and p.deleted_at is null
       where m.tenant_id = emp.id and public.equipo_de(m.user_id) is not null and public.equipo_de(m.user_id) <> 'Otros'
       group by 1
    loop
      insert into public.grupos_empresa(tenant_id, nombre) values (emp.id, eq.equipo) returning id into g;
      sub := null;
      if eq.sup > 0 and eq.resto > 0 then
        insert into public.grupos_empresa(tenant_id, nombre, padre_id) values (emp.id, eq.equipo || ' · equipo', g) returning id into sub;
      end if;
      insert into public.personas_grupo(user_id, tenant_id, grupo_id)
      select m.user_id, emp.id, case when sub is not null and coalesce(p.nivel, '') <> 'supervisor' then sub else g end
        from public.tenant_members m join public.profiles p on p.id = m.user_id and p.deleted_at is null
       where m.tenant_id = emp.id and public.equipo_de(m.user_id) = eq.equipo
      on conflict do nothing;
    end loop;
    -- Equipos a cargo: el grupo del equipo cuelga del grupo propio del encargado.
    for c in
      select distinct e.user_id, e.equipo from public.equipos_a_cargo e
       where e.tenant_id = emp.id
    loop
      select pg.grupo_id into propio from public.personas_grupo pg where pg.user_id = c.user_id and pg.tenant_id = emp.id;
      if propio is null then continue; end if;
      update public.grupos_empresa x set padre_id = propio
       where x.tenant_id = emp.id and x.padre_id is null and lower(x.nombre) = lower(c.equipo) and x.id <> propio
         and not exists (  -- sin vueltas
           with recursive arriba(id, padre_id) as (
             select gg.id, gg.padre_id from public.grupos_empresa gg where gg.id = propio
             union all select gg.id, gg.padre_id from public.grupos_empresa gg join arriba a on gg.id = a.padre_id
           ) select 1 from arriba where arriba.id = x.id);
    end loop;
  end loop;
end
$sembrar$;
