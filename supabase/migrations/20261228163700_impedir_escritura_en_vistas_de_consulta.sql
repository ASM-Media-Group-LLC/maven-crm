-- El directorio y los informes conservan la lectura y el enmascaramiento existentes.
-- Nadie debe usar las vistas del propietario para modificar las tablas de origen.
do $bloqueo$
declare
  vista text;
  destino regclass;
begin
  foreach vista in array array[
    'employees_directory', 'v_agencies', 'v_closers_contacts', 'v_creator_prospects',
    'v_creators', 'v_directorio_correo', 'v_dominio_legacy_resumen',
    'v_promolog_eligible_creators', 'v_scouter_leads', 'v_wa_contacts',
    'whatsapp_commitments_overdue', 'whatsapp_costs_by_group_month'
  ] loop
    destino := to_regclass(format('public.%I', vista));
    if destino is null then continue; end if;
    if not exists (select 1 from pg_class where oid = destino and relkind = 'v') then
      raise exception 'El objeto % no es una vista', destino;
    end if;
    execute format('revoke all privileges on public.%I from public, anon', vista);
    execute format('revoke insert, update, delete on public.%I from authenticated', vista);
    if has_table_privilege('authenticated', destino, 'INSERT, UPDATE, DELETE')
       or has_table_privilege('anon', destino, 'SELECT, INSERT, UPDATE, DELETE') then
      raise exception 'Quedan permisos inesperados en %', destino;
    end if;
  end loop;
end
$bloqueo$;
