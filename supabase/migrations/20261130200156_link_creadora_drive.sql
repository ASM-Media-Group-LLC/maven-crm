-- EL LINK DE LA CREADORA, COMO GOOGLE DRIVE (Alvaro, 30/11/2026).
-- Diseño completo en docs/link-creadora-drive.md.
--
-- 1. TANDAS: lo que sube de una vez por el link, con su NOTA («instrucciones
--    para el equipo») y su ESTADO (Subido → El equipo lo vio → En edición →
--    Publicado). Cada archivo sabe de qué tanda y de qué link vino.
-- 2. COMENTARIOS de la tanda: el equipo contesta desde Maven, la creadora
--    desde el link (autor_id null = la creadora o su invitado).
-- 3. FAVORITOS y PAPELERA del link: lo que ella borra va a la papelera de
--    Maven (trashed_at) marcado «desde el link»; lo restaura 30 días.
-- 4. Compartir: el link «ver» o «subir» de una carpeta puede vencer.
-- 5. AVISO en la campanita a quienes manejan a la creadora (manager y
--    specialist vigentes) cuando llega una tanda con nota y cuando ella comenta.
--
-- Todo lo que hace la creadora pasa por la edge drive-aporte (service role,
-- después de comprobar el token); lo del equipo, por RLS con drive_mi_rol.

-- ─── 1. Tandas ──────────────────────────────────────────────────────────────
create table if not exists public.drive_tandas (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  link_token text not null references public.drive_upload_links(token) on delete cascade,
  carpeta_id uuid not null references public.drive_items(id) on delete cascade,
  creator_id uuid,
  quien text check (quien is null or length(quien) <= 120),
  nota text check (nota is null or length(nota) <= 4000),
  estado text not null default 'subido' check (estado in ('subido', 'visto', 'edicion', 'publicado')),
  estado_por uuid,
  estado_at timestamptz,
  avisada_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists drive_tandas_carpeta on public.drive_tandas (carpeta_id, created_at desc);
create index if not exists drive_tandas_creator on public.drive_tandas (creator_id, created_at desc);

alter table public.drive_items
  add column if not exists tanda_id uuid references public.drive_tandas(id) on delete set null,
  add column if not exists subido_por_link text,
  add column if not exists favorito_link boolean not null default false,
  add column if not exists papelera_link boolean not null default false;
create index if not exists drive_items_tanda on public.drive_items (tanda_id) where tanda_id is not null;

alter table public.drive_upload_links
  add column if not exists vence_at timestamptz;

-- ─── 2. Comentarios ─────────────────────────────────────────────────────────
create table if not exists public.drive_tanda_comentarios (
  id uuid primary key default gen_random_uuid(),
  tanda_id uuid not null references public.drive_tandas(id) on delete cascade,
  tenant_id uuid not null,
  autor_id uuid,
  autor_nombre text check (autor_nombre is null or length(autor_nombre) <= 120),
  texto text not null check (length(btrim(texto)) between 1 and 2000),
  visto_por_creadora_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists drive_tanda_comentarios_tanda on public.drive_tanda_comentarios (tanda_id, created_at);

-- ─── RLS: el equipo ve y contesta lo de las carpetas que puede ver ──────────
alter table public.drive_tandas enable row level security;
alter table public.drive_tanda_comentarios enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'drive_tandas' and policyname = 'drive_tandas_ver') then
    create policy drive_tandas_ver on public.drive_tandas for select to authenticated
      using (tenant_id = public.current_tenant_id() and public.drive_mi_rol(carpeta_id) is not null);
  end if;
  if not exists (select 1 from pg_policies where tablename = 'drive_tanda_comentarios' and policyname = 'drive_tanda_comentarios_ver') then
    create policy drive_tanda_comentarios_ver on public.drive_tanda_comentarios for select to authenticated
      using (exists (select 1 from public.drive_tandas t where t.id = tanda_id
                     and t.tenant_id = public.current_tenant_id() and public.drive_mi_rol(t.carpeta_id) is not null));
  end if;
end $$;
revoke insert, update, delete on public.drive_tandas, public.drive_tanda_comentarios from anon, authenticated;
grant select on public.drive_tandas, public.drive_tanda_comentarios to authenticated;

-- El equipo mueve el estado (quien puede ver la carpeta). «visto» se marca
-- solo la primera vez que alguien del equipo la abre (nunca retrocede solo).
create or replace function public.drive_tanda_estado(_tanda uuid, _estado text)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare v_carpeta uuid;
begin
  if auth.uid() is null then raise exception 'Inicia sesión' using errcode = '42501'; end if;
  if _estado not in ('subido', 'visto', 'edicion', 'publicado') then raise exception 'Estado inválido' using errcode = '22023'; end if;
  select carpeta_id into v_carpeta from public.drive_tandas where id = _tanda and tenant_id = public.current_tenant_id();
  if v_carpeta is null or public.drive_mi_rol(v_carpeta) is null then raise exception 'No existe' using errcode = '42501'; end if;
  update public.drive_tandas set estado = _estado, estado_por = auth.uid(), estado_at = now(), updated_at = now() where id = _tanda;
end
$$;

create or replace function public.drive_tanda_vista(_tanda uuid)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare v_carpeta uuid;
begin
  if auth.uid() is null then return; end if;
  select carpeta_id into v_carpeta from public.drive_tandas where id = _tanda and tenant_id = public.current_tenant_id() and estado = 'subido';
  if v_carpeta is null or public.drive_mi_rol(v_carpeta) is null then return; end if;
  update public.drive_tandas set estado = 'visto', estado_por = auth.uid(), estado_at = now(), updated_at = now()
   where id = _tanda and estado = 'subido';
end
$$;

-- El equipo contesta (le llega a la creadora en el link, con su puntito).
create or replace function public.drive_tanda_comentar(_tanda uuid, _texto text)
returns uuid
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare v_carpeta uuid; v_tenant uuid; v_id uuid; v_nombre text;
begin
  if auth.uid() is null then raise exception 'Inicia sesión' using errcode = '42501'; end if;
  if _texto is null or length(btrim(_texto)) not between 1 and 2000 then raise exception 'Escribe un comentario' using errcode = '22023'; end if;
  select carpeta_id, tenant_id into v_carpeta, v_tenant from public.drive_tandas where id = _tanda and tenant_id = public.current_tenant_id();
  if v_carpeta is null or public.drive_mi_rol(v_carpeta) is null then raise exception 'No existe' using errcode = '42501'; end if;
  select coalesce(nullif(btrim(full_name), ''), 'El equipo') into v_nombre from public.profiles where id = auth.uid();
  insert into public.drive_tanda_comentarios (tanda_id, tenant_id, autor_id, autor_nombre, texto)
    values (_tanda, v_tenant, auth.uid(), left(v_nombre, 120), btrim(_texto)) returning id into v_id;
  return v_id;
end
$$;

-- ─── 5. Aviso a quienes manejan a la creadora ───────────────────────────────
-- Lo llama la edge (service role) cuando una tanda tiene nota o la creadora
-- comenta. Va a manager y specialist vigentes; si no hay, a quien creó el link.
create or replace function public.drive_tanda_avisar(_tanda uuid, _tipo text, _texto text)
returns integer
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare t record; v_nombre text; v_n integer := 0; v_uid uuid;
begin
  select dt.*, l.created_by into t from public.drive_tandas dt join public.drive_upload_links l on l.token = dt.link_token where dt.id = _tanda;
  if not found then return 0; end if;
  select coalesce(nullif(c.artistic_name, ''), c.name) into v_nombre from public.creators c where c.id = t.creator_id;
  for v_uid in
    select distinct x from (
      select a.manager_profile_id x from public.creator_assignments a
       where a.creator_id = t.creator_id and (a.effective_to is null or a.effective_to > now()) and a.effective_from <= now()
      union all
      select a.specialist_profile_id from public.creator_assignments a
       where a.creator_id = t.creator_id and (a.effective_to is null or a.effective_to > now()) and a.effective_from <= now()
    ) q where x is not null
  loop
    insert into public.notifications (user_id, type, title, message, module_origin, priority, deep_link_url, visibility_scope, reference_id, reference_type)
      values (v_uid, 'drive_tanda_' || _tipo,
              case when _tipo = 'comentario' then coalesce(v_nombre, 'La creadora') || ' comentó su contenido'
                   else coalesce(v_nombre, 'La creadora') || ' subió contenido con instrucciones' end,
              left(_texto, 400), 'Drive', 'medium', '/oficina/drive?carpeta=' || t.carpeta_id || '&tanda=' || _tanda, 'personal', _tanda, 'drive_tanda');
    v_n := v_n + 1;
  end loop;
  if v_n = 0 and t.created_by is not null then
    insert into public.notifications (user_id, type, title, message, module_origin, priority, deep_link_url, visibility_scope, reference_id, reference_type)
      values (t.created_by, 'drive_tanda_' || _tipo,
              coalesce(v_nombre, 'La creadora') || case when _tipo = 'comentario' then ' comentó su contenido' else ' subió contenido con instrucciones' end,
              left(_texto, 400), 'Drive', 'medium', '/oficina/drive?carpeta=' || t.carpeta_id || '&tanda=' || _tanda, 'personal', _tanda, 'drive_tanda');
    v_n := 1;
  end if;
  return v_n;
end
$$;

revoke all on function public.drive_tanda_avisar(uuid, text, text) from public, anon, authenticated;
revoke all on function public.drive_tanda_estado(uuid, text) from public, anon;
revoke all on function public.drive_tanda_vista(uuid) from public, anon;
revoke all on function public.drive_tanda_comentar(uuid, text) from public, anon;
grant execute on function public.drive_tanda_estado(uuid, text) to authenticated;
grant execute on function public.drive_tanda_vista(uuid) to authenticated;
grant execute on function public.drive_tanda_comentar(uuid, text) to authenticated;

-- ─── Lo que el link mira en TODO su árbol (solo la edge, service role) ──────
-- Las carpetas de adentro de la raíz del link (sin la papelera).
create or replace function public.drive_link_arbol(_raiz uuid)
returns table(id uuid)
language sql
stable security definer
set search_path to 'public'
as $$
  with recursive a as (
    select i.id, 0 as nivel from public.drive_items i where i.id = _raiz and i.tipo = 'carpeta'
    union all
    select h.id, a.nivel + 1 from public.drive_items h join a on h.parent_id = a.id
     where h.tipo = 'carpeta' and h.trashed_at is null and a.nivel < 30
  )
  select a.id from a;
$$;

-- Archivos del árbol según «que»: recientes · favoritos · buscar · papelera.
create or replace function public.drive_link_archivos(_raiz uuid, _que text, _q text default null, _limite integer default 200)
returns table(id uuid, nombre text, tipo text, mime text, size bigint, estado text, created_at timestamptz,
              parent_id uuid, favorito boolean, trashed_at timestamptz, tanda_id uuid, hijos bigint)
language sql
stable security definer
set search_path to 'public'
as $$
  select i.id, i.nombre, i.tipo, i.mime, i.size, i.estado, i.created_at, i.parent_id, i.favorito_link, i.trashed_at, i.tanda_id,
         case when i.tipo = 'carpeta' then (select count(*) from public.drive_items h where h.parent_id = i.id and h.trashed_at is null) end
    from public.drive_items i
   where i.parent_id in (select id from public.drive_link_arbol(_raiz))
     and case _que
           when 'recientes' then i.trashed_at is null and i.tipo = 'archivo'
           when 'favoritos' then i.trashed_at is null and i.favorito_link
           when 'buscar' then i.trashed_at is null and _q is not null and length(_q) >= 2
                              and public.drive_nombre_buscable(i.nombre) like '%' || public.drive_nombre_buscable(_q) || '%'
           when 'papelera' then i.papelera_link and i.trashed_at > now() - interval '30 days'
           else false end
   order by case when _que = 'papelera' then i.trashed_at else i.created_at end desc
   limit least(greatest(coalesce(_limite, 200), 1), 500);
$$;

-- Cuánto ocupa lo suyo (sin la papelera).
create or replace function public.drive_link_espacio(_raiz uuid)
returns table(bytes bigint, archivos bigint)
language sql
stable security definer
set search_path to 'public'
as $$
  select coalesce(sum(i.size), 0)::bigint, count(*)
    from public.drive_items i
   where i.tipo = 'archivo' and i.trashed_at is null
     and i.parent_id in (select id from public.drive_link_arbol(_raiz));
$$;

-- Portada y cuántos tiene cada carpeta (para las tarjetas de carpeta).
create or replace function public.drive_link_portadas(_carpetas uuid[])
returns table(carpeta_id uuid, portada uuid, archivos bigint)
language sql
stable security definer
set search_path to 'public'
as $$
  select c.id,
         (select i.id from public.drive_items i where i.parent_id = c.id and i.tipo = 'archivo' and i.trashed_at is null and i.estado = 'listo'
           and (i.mime like 'image/%' or i.mime like 'video/%') order by i.created_at desc limit 1),
         (select count(*) from public.drive_items i where i.parent_id = c.id and i.trashed_at is null)
    from unnest(_carpetas[1:200]) as c(id);
$$;

revoke all on function public.drive_link_arbol(uuid) from public, anon, authenticated;
revoke all on function public.drive_link_archivos(uuid, text, text, integer) from public, anon, authenticated;
revoke all on function public.drive_link_espacio(uuid) from public, anon, authenticated;
revoke all on function public.drive_link_portadas(uuid[]) from public, anon, authenticated;
