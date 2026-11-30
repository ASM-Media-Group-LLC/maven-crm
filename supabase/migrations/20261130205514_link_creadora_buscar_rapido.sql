-- Buscar en el link de la creadora se pasaba del tiempo (prueba de punta a punta
-- del 30/11/2026): el planificador recorría todo drive_items con el LIKE antes de
-- quedarse con su árbol. Ahora primero sus carpetas, después sus archivos, y
-- recién ahí el filtro. Aplicada en Kash con OK del dueño.
create or replace function public.drive_link_archivos(_raiz uuid, _que text, _q text default null, _limite integer default 200)
returns table(id uuid, nombre text, tipo text, mime text, size bigint, estado text, created_at timestamptz,
              parent_id uuid, favorito boolean, trashed_at timestamptz, tanda_id uuid, hijos bigint)
language sql
stable security definer
set search_path to 'public'
as $$
  with carpetas as materialized (select a.id from public.drive_link_arbol(_raiz) a),
  suyos as materialized (
    select i.* from public.drive_items i where i.parent_id in (select c.id from carpetas c)
  )
  select i.id, i.nombre, i.tipo, i.mime, i.size, i.estado, i.created_at, i.parent_id, i.favorito_link, i.trashed_at, i.tanda_id,
         case when i.tipo = 'carpeta' then (select count(*) from public.drive_items h where h.parent_id = i.id and h.trashed_at is null) end
    from suyos i
   where case _que
           when 'recientes' then i.trashed_at is null and i.tipo = 'archivo'
           when 'favoritos' then i.trashed_at is null and i.favorito_link
           when 'buscar' then i.trashed_at is null and _q is not null and length(_q) >= 2
                              and public.drive_nombre_buscable(i.nombre) like '%' || public.drive_nombre_buscable(_q) || '%'
           when 'papelera' then i.papelera_link and i.trashed_at > now() - interval '30 days'
           else false end
   order by case when _que = 'papelera' then i.trashed_at else i.created_at end desc
   limit least(greatest(coalesce(_limite, 200), 1), 500);
$$;
revoke all on function public.drive_link_archivos(uuid, text, text, integer) from public, anon, authenticated;
