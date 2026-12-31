-- Los permisos para recibir se conceden por persona y rama de una unidad.
-- Sin altas por defecto. Las asignaciones de KASH se hacen aparte, por id.
create schema if not exists private;
create table if not exists private.drive_recepcion (
  tenant_id uuid not null,
  unidad_id uuid not null references public.drive_unidades(item_id) on delete cascade,
  raiz_id uuid not null references public.drive_items(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key(tenant_id,unidad_id,raiz_id,user_id)
);
alter table private.drive_recepcion enable row level security;
revoke all on private.drive_recepcion from public,anon,authenticated;

create or replace function private.drive_admite_recepcion(actor uuid, empresa uuid, carpeta uuid)
returns boolean language sql stable security definer set search_path=pg_catalog,pg_temp as $$
  select exists (
    select 1 from private.drive_recepcion r
      join public.profiles p on p.id=r.user_id and p.deleted_at is null
      join public.tenant_members m on m.user_id=p.id and m.tenant_id=r.tenant_id
      join public.drive_unidades u on u.item_id=r.unidad_id and u.tenant_id=r.tenant_id and u.edicion_limitada
      join public.drive_shares s on s.item_id=r.unidad_id and s.user_id=p.id and s.rol='editor'
      join public.drive_items base on base.id=u.item_id and base.tenant_id=r.tenant_id and base.trashed_at is null
      join public.drive_items raiz on raiz.id=r.raiz_id and raiz.parent_id=u.item_id and raiz.tenant_id=r.tenant_id
      join public.drive_items destino on destino.id=carpeta and destino.tenant_id=r.tenant_id and destino.unidad_id=u.item_id
     where r.user_id=actor and r.tenant_id=empresa and raiz.unidad_id=u.item_id
       and raiz.tipo='carpeta' and raiz.trashed_at is null and destino.tipo='carpeta' and destino.trashed_at is null
       and public.drive_dentro_de(destino.id,raiz.id)
       and public.puede_dar_links_subida(actor)
  )
$$;
revoke all on function private.drive_admite_recepcion(uuid,uuid,uuid) from public,anon,authenticated;

-- La pareja invitado sin padre distingue la entrega del editor de los
-- invitados creados por una modelo. Nunca se convierte en link personal.
create or replace function public.drive_recepcion_vigente(p_token text)
returns boolean language sql stable security definer set search_path=pg_catalog,pg_temp as $$
  select exists(select 1 from public.drive_upload_links l
    where l.token=p_token and l.activo and l.tipo='invitado'
      and l.padre_token is null and l.creator_id is null
      and (l.vence_at is null or l.vence_at>now())
      and private.drive_admite_recepcion(l.created_by,l.tenant_id,l.item_id))
$$;
revoke all on function public.drive_recepcion_vigente(text) from public,anon,authenticated;
grant execute on function public.drive_recepcion_vigente(text) to service_role;

create or replace function public.drive_cuidar_edicion_limitada()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare
  actor uuid := (select auth.uid());
  anterior uuid;
  siguiente uuid;
begin
  if actor is not null and not public.es_dueno(actor) then
    if tg_table_name = 'drive_items' then
      anterior := old.unidad_id;
      siguiente := new.unidad_id;
      if (new.parent_id is distinct from old.parent_id or new.unidad_id is distinct from old.unidad_id
          or new.trashed_at is distinct from old.trashed_at)
        and exists (select 1 from public.drive_unidades u where u.edicion_limitada
                    and u.item_id in (anterior, siguiente)) then
        raise exception 'Esta unidad permite editar sin retirar ni mover contenido' using errcode='42501';
      end if;
    else
      -- No se relaja la protección de las ACL, papelera o movimientos.
      if tg_table_name = 'drive_upload_links' and tg_op='INSERT' then
        if new.tipo='invitado' and new.padre_token is null and new.creator_id is null
          and new.created_by=actor and new.tenant_id=public.current_tenant_id()
          and private.drive_admite_recepcion(actor,new.tenant_id,new.item_id) then
          return new;
        end if;
      end if;
      if tg_op <> 'INSERT' then anterior := old.item_id; end if;
      if tg_op <> 'DELETE' then siguiente := new.item_id; end if;
      if exists (select 1 from public.drive_items i join public.drive_unidades u on u.item_id=i.unidad_id
                 where i.id in (anterior, siguiente) and u.edicion_limitada) then
        raise exception 'Solo el dueño administra los accesos de esta unidad' using errcode='42501';
      end if;
    end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
revoke all on function public.drive_cuidar_edicion_limitada() from public,anon,authenticated;

create or replace function public.link_subida_de_carpeta(_item_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := (select auth.uid());
  v_tenant uuid;
  v_token text;
  v_creadora uuid;
begin
  if v_uid is null then raise exception 'sin sesión' using errcode = '42501'; end if;
  if not public.puede_dar_links_subida(v_uid) then
    raise exception 'sin permiso para crear links de subida' using errcode = '42501';
  end if;
  if public.drive_mi_rol(_item_id) is null and not public.es_dueno(v_uid) then
    raise exception 'sin acceso a esa carpeta' using errcode = '42501';
  end if;
  select tenant_id into v_tenant from public.drive_items
   where id = _item_id and tipo = 'carpeta' and trashed_at is null;
  if v_tenant is null then raise exception 'la carpeta no existe'; end if;

  -- Antes de consultar una asociación de creadora o reutilizar un link:
  -- ni siquiera un link personal anterior se devuelve a los editores.
  if exists(select 1 from public.drive_items i join public.drive_unidades u on i.unidad_id=u.item_id
            where i.id=_item_id and u.edicion_limitada) then
    if v_tenant is distinct from public.current_tenant_id() then
      raise exception 'sin acceso a esa carpeta' using errcode='42501';
    end if;
    if not coalesce(public.es_dueno(v_uid),false) then
      if not private.drive_admite_recepcion(v_uid,v_tenant,_item_id) then
        raise exception 'Sin permiso para recibir archivos en esta carpeta' using errcode='42501';
      end if;
      perform pg_advisory_xact_lock(hashtextextended('drive:recepcion:'||_item_id::text,0));
      select l.token into v_token from public.drive_upload_links l
       where l.item_id=_item_id and l.tenant_id=v_tenant and l.activo and not l.prueba
         and l.tipo='invitado' and l.padre_token is null and l.creator_id is null
         and public.drive_recepcion_vigente(l.token)
       order by l.created_at desc limit 1;
      if v_token is null then
        insert into public.drive_upload_links(item_id,tenant_id,created_by,tipo)
        values(_item_id,v_tenant,v_uid,'invitado') returning token into v_token;
      end if;
      return v_token;
    end if;
  end if;

  select m.creator_id into v_creadora from public.drive_carpeta_creadora m where m.item_id = _item_id limit 1;
  if v_creadora is not null then return public.drive_link_personal(v_creadora); end if;

  select l.token into v_token
    from public.drive_upload_links l
   where l.item_id = _item_id and l.activo and l.tipo in ('subir', 'personal')
   order by (l.tipo = 'personal') desc,
            (select count(*) from public.drive_aportes a where a.token = l.token) desc,
            l.created_at desc
   limit 1;
  if v_token is not null then return v_token; end if;

  insert into public.drive_upload_links (item_id, tenant_id, created_by, nombre)
  values (_item_id, v_tenant, v_uid, null)
  returning token into v_token;
  return v_token;
end;
$$;

revoke all on function public.link_subida_de_carpeta(uuid) from public,anon;
grant execute on function public.link_subida_de_carpeta(uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.drive_links_de_subida()
 RETURNS TABLE(token text, carpeta_id uuid, carpeta text, padre text, creado_por text, creado_at timestamp with time zone, archivos bigint, bytes bigint, ultimo timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with yo as (select (select auth.uid()) as uid),
  ve_todo as (
    select public.es_admin_o_dueno(yo.uid)
        or exists (select 1 from public.drive_acceso_total_ids() t where t = yo.uid) as v
      from yo
  )
  select l.token, d.id, d.nombre, pd.nombre, p.full_name, l.created_at,
         coalesce(a.archivos, 0)::bigint, coalesce(a.bytes, 0)::bigint, a.ultimo
    from public.drive_upload_links l
    join public.drive_items d on d.id = l.item_id and d.trashed_at is null
    left join public.drive_items pd on pd.id = d.parent_id
    left join public.profiles p on p.id = l.created_by
    left join lateral (
      select count(*) as archivos, sum(x.size) as bytes, max(x.created_at) as ultimo
        from public.drive_aportes x where x.token = l.token
    ) a on true
    cross join yo
    cross join ve_todo
   where l.activo
     and (l.tipo = 'subir' or (l.tipo='invitado' and l.padre_token is null and public.drive_recepcion_vigente(l.token)))
     and yo.uid is not null
     and public.posicion_decision(yo.uid,'N:drive.compartir') is distinct from false
     and public.posicion_decision(yo.uid,'Oficina|Drive') is distinct from false
     and l.tenant_id = public.current_tenant_id()
     and (ve_todo.v or l.created_by = yo.uid)
   order by a.ultimo desc nulls last, d.nombre;
$function$;
