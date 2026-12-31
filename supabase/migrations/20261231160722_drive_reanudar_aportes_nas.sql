-- El cron solo despierta la cola. Un pase aleatorio por ronda, sin llave
-- del proyecto en el historial de pg_cron ni en el código de la web.
create schema if not exists private;
create table if not exists private.drive_pases_nas (
  pase uuid primary key default gen_random_uuid(),
  vence timestamptz not null default now()+interval '90 seconds'
);
alter table private.drive_pases_nas enable row level security;
revoke all on private.drive_pases_nas from public,anon,authenticated;

create or replace function public.drive_consumir_pase_nas(p_pase uuid)
returns boolean language sql volatile security definer set search_path=pg_catalog,pg_temp as $$
  with usado as (
    delete from private.drive_pases_nas where pase=p_pase and vence>now() returning 1
  ) select exists(select 1 from usado)
$$;
revoke all on function public.drive_consumir_pase_nas(uuid) from public,anon,authenticated;
grant execute on function public.drive_consumir_pase_nas(uuid) to service_role;

-- Instalar desde la administración con el identificador del proyecto de destino.
-- No activar automáticamente en otra empresa ni apuntar a un proyecto anterior.
create or replace function private.drive_despertar_nas(proyecto text, comprobar boolean default false)
returns bigint language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare
  ticket uuid;
begin
  if proyecto is null or proyecto !~ '^[a-z0-9]{20}$' then raise exception 'Proyecto inválido'; end if;
  delete from private.drive_pases_nas where vence<=now();
  if not coalesce(comprobar,false) and not exists(select from public.drive_aportes where en_nas=false) then
    return null;
  end if;
  insert into private.drive_pases_nas default values returning pase into ticket;
  return net.http_post(
    url:='https://'||proyecto||'.supabase.co/functions/v1/drive-aporte',
    headers:=jsonb_build_object('Content-Type','application/json'),
    body:=jsonb_build_object('action','reanudar_nas','pase',ticket),
    timeout_milliseconds:=55000);
end $$;
revoke all on function private.drive_despertar_nas(text,boolean) from public,anon,authenticated;

-- Registrar la ficha y el trabajo como una sola operación. Si la respuesta
-- de la primera confirmación se pierde, el reintento no crea otra ficha.
create or replace function public.drive_encolar_aporte(
  p_token text,p_ruta text,p_bytes bigint,p_carpeta uuid,p_raiz uuid,
  p_nombre text,p_mime text,p_quien text,p_tanda uuid
) returns uuid language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
  enlace public.drive_upload_links%rowtype;
  fichero uuid := gen_random_uuid();
begin
  perform pg_advisory_xact_lock(hashtextextended('drive:aporte:'||p_ruta,0));
  select * into enlace from public.drive_upload_links
    where token=p_token and activo and tipo in ('invitado','personal','subir','pedido')
      and (vence_at is null or vence_at>now()) for share;
  if not found or split_part(p_ruta,'/',1) is distinct from p_token or
    (enlace.tipo='invitado' and enlace.padre_token is null and not public.drive_recepcion_vigente(p_token)) or
    not exists(select from public.drive_items i where i.id=p_carpeta and i.tenant_id=enlace.tenant_id
       and i.tipo='carpeta' and public.drive_dentro_de(i.id,enlace.item_id)) or
    not exists(select from public.drive_items i where i.id=p_raiz and i.tenant_id=enlace.tenant_id
       and (i.id=enlace.item_id or enlace.tipo='pedido')) then
    raise exception 'Destino inválido' using errcode='42501';
  end if;
  if exists(select from public.drive_aportes a where a.storage_path=p_ruta) then return null; end if;
  if p_bytes is null or p_bytes<=0 or not exists (
    select 1 from storage.objects o where o.bucket_id='drive-aportes' and o.name=p_ruta
      and (o.metadata->>'size')::bigint=p_bytes
  ) then raise exception 'Archivo incompleto' using errcode='22023'; end if;
  insert into public.drive_items(id,tenant_id,owner_id,parent_id,tipo,nombre,mime,size,storage_key,estado,tanda_id,subido_por_link)
    values(fichero,enlace.tenant_id,enlace.created_by,p_carpeta,'archivo',p_nombre,p_mime,p_bytes,
           enlace.tenant_id::text||'/'||fichero::text,'procesando',p_tanda,p_token);
  insert into public.drive_aportes(token,item_id,tenant_id,nombre_archivo,storage_path,size,quien,nas_item_id,nas_up,nas_parte)
    values(p_token,p_raiz,enlace.tenant_id,p_nombre,p_ruta,p_bytes,p_quien,fichero,gen_random_uuid(),0);
  return fichero;
end $$;
revoke all on function public.drive_encolar_aporte(text,text,bigint,uuid,uuid,text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.drive_encolar_aporte(text,text,bigint,uuid,uuid,text,text,text,uuid) to service_role;
