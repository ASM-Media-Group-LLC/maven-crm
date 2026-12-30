DO $control$
BEGIN
 IF EXISTS (SELECT FROM auth.users) OR EXISTS (SELECT FROM public.profiles)
    OR (SELECT count(*) FROM public.tenants) <> 1
    OR NOT EXISTS (SELECT FROM public.tenants WHERE id='00000000-0000-4000-8000-000000000001'
                   AND slug='maven-ensayo-ficticio' AND name='Empresa ficticia de ensayo')
    OR EXISTS (SELECT FROM public.tenant_members) OR EXISTS (SELECT FROM storage.objects)
    OR EXISTS (SELECT FROM public.chat_messages) OR EXISTS (SELECT FROM maven_ensayo.job)
    OR (SELECT count(*) FROM pg_tables WHERE schemaname='public') < 400
    OR (SELECT count(*) FROM storage.buckets) < 23 THEN
    RAISE EXCEPTION 'No se verificó la estructura vacía';
 END IF;
 IF to_regclass('cron.job') IS NOT NULL THEN
   IF EXISTS (SELECT FROM cron.job) THEN RAISE EXCEPTION 'Hay tareas programadas'; END IF;
 END IF;
END
$control$;
SELECT json_build_object(
  'estructura', 'ensayo aislado',
  'compatibilidad_parcial', to_regclass('maven_ensayo.parcial') IS NOT NULL,
  'migraciones_ensayadas', 143,
  'tablas_publicas', (SELECT count(*) FROM pg_tables WHERE schemaname='public'),
  'funciones_publicas', (SELECT count(*) FROM pg_proc WHERE pronamespace = 'public'::regnamespace),
  'politicas_publicas', (SELECT count(*) FROM pg_policies WHERE schemaname='public'),
  'depositos_vacios', (SELECT count(*) FROM storage.buckets),
  'empresas_ficticias', 1, 'cuentas_recuperadas', 0, 'datos_recuperados', false, 'tareas_activas', 0
);
