-- Un reemplazo de la temporal por RR. HH. previo al primer ingreso
-- no equivale a que su titular ya haya elegido su contraseña.
create or replace function public.maven_fin_clave_inicial() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if old.last_sign_in_at is not null then
    new.raw_app_meta_data := new.raw_app_meta_data - 'cambio_inicial';
  else
    new.raw_app_meta_data := coalesce(new.raw_app_meta_data, '{}'::jsonb)
      || '{"cambio_inicial":true}'::jsonb;
  end if;
  return new;
end;
$$;
revoke all on function public.maven_fin_clave_inicial() from public,anon,authenticated;
