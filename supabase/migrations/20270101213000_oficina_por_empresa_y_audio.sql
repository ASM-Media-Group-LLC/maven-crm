-- El permiso «equipo» de Documentos nunca debe abarcar otras empresas.
-- tenant_members tiene UNIQUE(user_id). Si falta la afiliación, denegar.
create or replace function public.oficina_misma_empresa(p_persona uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.tenant_members a
    join public.tenant_members b on b.tenant_id=a.tenant_id
    join public.profiles p on p.id=a.user_id and p.deleted_at is null
    join public.profiles q on q.id=b.user_id and q.deleted_at is null
    where a.user_id=(select auth.uid()) and b.user_id=p_persona
  )
$$;
revoke all on function public.oficina_misma_empresa(uuid) from public, anon;
grant execute on function public.oficina_misma_empresa(uuid) to authenticated;

-- Las políticas existentes siguen distinguiendo privado, lectura y edición.
create policy oficina_limite_empresa on public.documents as restrictive
  for all to authenticated
  using (public.oficina_misma_empresa(owner_id))
  with check (public.oficina_misma_empresa(owner_id));

create policy oficina_invitado_misma_empresa on public.document_shares as restrictive
  for all to authenticated
  using (public.oficina_misma_empresa(user_id) and exists (
    select 1 from public.documents d where d.id=document_id
  ))
  with check (public.oficina_misma_empresa(user_id) and exists (
    select 1 from public.documents d where d.id=document_id
  ));

-- La app cambia título y acceso. Solo el servidor asigna rutas y versiones.
revoke insert,update on public.documents from public,anon,authenticated;
grant insert(title,visibility,owner_id,updated_by,extension),
      update(title,visibility,folder,deleted_at,updated_by)
  on public.documents to authenticated;

-- Recuperar el aviso técnico ante audio intermitente sostenido (5 de 10
-- minutos, máximo un aviso en dos horas). No modifica el fichaje ni Argos.
do $$
declare j bigint;
begin
  if exists(select 1 from pg_extension where extname='pg_cron') then
    select jobid into j from cron.job
    where jobname='vigia-audio-de-llamada' and not active
      and schedule='*/5 * * * *'
      and btrim(command)='select public.vigilar_audio_de_llamada();';
    if j is not null then
      perform cron.alter_job(j,active:=true);
    end if;
  end if;
end $$;

