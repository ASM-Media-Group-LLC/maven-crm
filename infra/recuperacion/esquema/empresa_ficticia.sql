-- Esta migración exige una empresa única para atribuir correctamente los
-- puestos antiguos. No se crean personas ni se simulan permisos de acceso.
DO $empresa$
BEGIN
  IF EXISTS (SELECT FROM public.tenants) OR EXISTS (SELECT FROM public.tenant_members) THEN
    RAISE EXCEPTION 'Ya existen empresas o miembros. Detener el ensayo';
  END IF;
  INSERT INTO public.tenants(id, slug, name, active)
  VALUES ('00000000-0000-4000-8000-000000000001', 'maven-ensayo-ficticio', 'Empresa ficticia de ensayo', true);
END
$empresa$;
