-- El archivo nuevo ya está guardado con una clave exclusiva. Confirmar el cambio
-- y el historial juntos, solo si el permiso y la versión siguen vigentes.
create or replace function public.oficina_publicar_version(
  p_documento uuid, p_editor uuid, p_version integer, p_archivo text, p_bytes bigint
) returns void language plpgsql security definer set search_path = '' as $$
declare
  d public.documents%rowtype;
begin
  select * into d from public.documents where id=p_documento for update;
  if not found or d.deleted_at is not null or d.version is distinct from p_version
    or d.storage_key is null or p_archivo is null or p_bytes is null or p_bytes<=0
    or p_archivo !~ ('^documentos/'||d.id::text||'/v'||(d.version+1)::text||'-[a-f0-9-]{36}[.]'||d.extension||'$')
    then raise exception 'Versión no vigente o archivo inválido'; end if;
  if not exists (
    select 1 from public.tenant_members a
    join public.tenant_members b on b.tenant_id=a.tenant_id
    join public.profiles p on p.id=a.user_id and p.deleted_at is null
    join public.profiles q on q.id=b.user_id and q.deleted_at is null
    where a.user_id=p_editor and b.user_id=d.owner_id
  ) or not (
    d.owner_id=p_editor or d.visibility='equipo' or exists(
      select 1 from public.document_shares where document_id=d.id and user_id=p_editor and puede_editar
    )
  ) then raise exception 'Permiso de edición no vigente'; end if;
  insert into public.document_versions(document_id,version,storage_key,size_bytes,saved_by)
    values(d.id,d.version,d.storage_key,d.size_bytes,p_editor);
  update public.documents set storage_key=p_archivo, size_bytes=p_bytes,
    version=d.version+1, updated_by=p_editor where id=d.id;
end $$;
revoke all on function public.oficina_publicar_version(uuid,uuid,integer,text,bigint) from public,anon,authenticated;
grant execute on function public.oficina_publicar_version(uuid,uuid,integer,text,bigint) to service_role;

