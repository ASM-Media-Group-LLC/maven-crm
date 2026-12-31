-- Solo afecta las altas que el servidor haya marcado con cambio_inicial.
-- Una edición del perfil o de los metadatos del usuario no finaliza el alta.
create function public.maven_fin_clave_inicial() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  new.raw_app_meta_data := new.raw_app_meta_data - 'cambio_inicial';
  return new;
end;
$$;
revoke all on function public.maven_fin_clave_inicial() from public,anon,authenticated;
create trigger maven_fin_clave_inicial before update of encrypted_password on auth.users
  for each row when (old.raw_app_meta_data->'cambio_inicial'='true'::jsonb
    and old.encrypted_password is distinct from new.encrypted_password
    and coalesce(new.encrypted_password,'')<>'')
  execute function public.maven_fin_clave_inicial();
