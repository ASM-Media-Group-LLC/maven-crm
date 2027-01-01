-- Un original recuperado sin autor comprobable queda bajo custodia privada.
-- La propiedad para administrar el acceso no demuestra autoría.
alter table public.documents add column if not exists recuperado_sin_autor boolean not null default false;

-- Solo se activa la cola nueva si la instalación tiene el secreto de servicio
-- y no hay grabaciones antiguas que entren en el ciclo de vencimiento.
do $$
declare j bigint; definicion text;
begin
  if exists(select 1 from pg_extension where extname='pg_cron') and
     exists(select 1 from pg_namespace where nspname='vault') then
    if not exists(select 1 from vault.secrets where name='maven_grabaciones_drive_token')
      or exists(select 1 from public.grabaciones_al_drive) then return; end if;
    select jobid into j from cron.job where jobname='grabaciones-al-drive'
      and btrim(command)='select public.grabaciones_al_drive_tick();'
      and not active and schedule='*/2 * * * *';
    if j is not null then
      -- Conservar el destino local ya revisado. No copiar URLs entre empresas.
      select pg_get_functiondef('public.grabaciones_al_drive_tick()'::regprocedure) into definicion;
      if position('https://clfiofmiayxkekzagryc.supabase.co/functions/v1/grabaciones-al-drive' in definicion)=0
        then raise exception 'Verificar el destino de las grabaciones antes de activar el traslado'; end if;
      execute replace(definicion,'cron_internal_token','maven_grabaciones_drive_token');
      perform cron.alter_job(j,active:=true);
    end if;
  end if;
end $$;
