-- Las concesiones por defecto pueden incluir escritura aunque luego se conceda SELECT.
-- Los reportes internos usan funciones SECURITY DEFINER y el servicio de producción.
-- El panel individual solo consulta la meta de la propia persona.
alter table public.corte_objetivos enable row level security;
alter table public.corte_notas_excluidos enable row level security;
alter table public.hubstaff_reporte_exentos enable row level security;

revoke all privileges on table public.corte_objetivos, public.corte_notas_excluidos,
  public.hubstaff_reporte_exentos from public, anon, authenticated;
grant select on public.corte_objetivos to authenticated;
create policy solo_mi_objetivo on public.corte_objetivos
  for select to authenticated using (profile_id = (select auth.uid()));

-- Detener la migración si otro rol heredado sigue permitiendo cambios.
do $proteccion$
declare
  tabla regclass;
begin
  foreach tabla in array array['public.corte_objetivos'::regclass,
    'public.corte_notas_excluidos'::regclass, 'public.hubstaff_reporte_exentos'::regclass]
  loop
    if has_table_privilege('authenticated', tabla, 'INSERT, UPDATE, DELETE, TRUNCATE')
       or has_table_privilege('anon', tabla, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
       or not has_table_privilege('service_role', tabla, 'SELECT') then
      raise exception 'Permisos inesperados en %', tabla;
    end if;
  end loop;
end
$proteccion$;
