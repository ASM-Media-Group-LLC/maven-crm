with esquemas as (
 select oid,nspname from pg_namespace
 where nspname not in ('auth','storage','vault','cron','extensions','realtime','net','graphql','graphql_public','pgbouncer','pgsodium','pgsodium_masks','supabase_functions','information_schema','pg_catalog','pg_toast','pgmq','pgmq_public')
   and nspname not like 'pg_%'
), rels as (
 select r.oid,n.nspname as esquema,r.relname as nombre,r.relkind as tipo,r.relrowsecurity as rls,r.relforcerowsecurity as forzar_rls
 from pg_class r join esquemas n on r.relnamespace=n.oid
 where r.relkind in ('r','p','v','m','S')
), defs as (
 select 'relaciones' as clase,coalesce(json_agg(r),'[]'::json) as elementos from rels r
 union all select 'columnas',json_agg(json_build_array(r.oid,a.attnum,a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,pg_get_expr(d.adbin,d.adrelid)))
 from rels r join pg_attribute a on r.oid=a.attrelid left join pg_attrdef d on d.adrelid=r.oid and d.adnum=a.attnum
 where a.attnum>0 and not a.attisdropped
 union all select 'restricciones',json_agg(json_build_array(k.conrelid,k.conname,pg_get_constraintdef(k.oid))) from pg_constraint k join rels r on r.oid=k.conrelid
 union all select 'indices',json_agg(x) from pg_indexes x join esquemas e on e.nspname=x.schemaname
 union all select 'politicas',json_agg(x) from pg_policies x where x.schemaname in (select nspname from esquemas) or x.schemaname='storage'
 union all select 'funciones',json_agg(pg_get_functiondef(p.oid)) from pg_proc p join esquemas n on n.oid=p.pronamespace where p.prokind in ('f','p')
 union all select 'vistas',json_agg(json_build_array(r.oid,pg_get_viewdef(r.oid))) from rels r where r.tipo in ('v','m')
 union all select 'disparadores',json_agg(pg_get_triggerdef(t.oid)) from pg_trigger t join pg_class c on c.oid=t.tgrelid where not t.tgisinternal and (c.oid in (select oid from rels) or c.relnamespace in ('auth'::regnamespace,'storage'::regnamespace))
 union all select 'enumeraciones',json_agg(json_build_array(n.nspname,t.typname,v.enumlabel,v.enumsortorder)) from pg_enum v join pg_type t on t.oid=v.enumtypid join esquemas n on n.oid=t.typnamespace
 union all select 'secuencias',json_agg(x) from pg_sequences x join esquemas n on n.nspname=x.schemaname
 union all select 'permisos_de_tabla',json_agg(x) from information_schema.table_privileges x where table_schema in (select nspname from esquemas)
 union all select 'permisos_de_rutina',json_agg(x) from information_schema.routine_privileges x where routine_schema in (select nspname from esquemas)
 union all select 'extensiones',json_agg(json_build_array(extname,extversion,extnamespace::regnamespace)) from pg_extension
)
select json_object_agg(clase,coalesce(elementos,'[]'::json)) from defs
