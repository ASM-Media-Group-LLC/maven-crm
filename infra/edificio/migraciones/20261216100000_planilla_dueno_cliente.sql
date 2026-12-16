-- LA PLANILLA PARA EL DUEÑO DE CADA EMPRESA CLIENTE (OK de Alvaro, 16/12/2026).
-- SOLO para el edificio maven-agencias. El Dueño de un cliente vive en
-- organizacion_admins con principal = true (uno por cliente), no en tenant_owners, así
-- que planilla_puedo no lo dejaba pasar. Se suma, solo si la agencia de su sesión
-- (current_tenant_id()) es de SU cliente. Los demás admins del cliente no entran por
-- aquí. es_dueno() NO se toca. Incluye lo de 20261215121000 (dueño de la plataforma).
--
-- Ojo: si una migración de Kash vuelve a definir planilla_puedo, hay que correr esta otra vez.
-- Vuelta atrás: correr 20261215121000_planilla_dueno_plataforma.sql.
do $$ begin
  if exists (select 1 from public.tenants where id = '30869615-f579-4981-8a1f-dbebc61eae2d') then
    raise exception 'planilla_dueno_cliente: esta base tiene el tenant de Kash; es SOLO para el edificio maven-agencias';
  end if;
end $$;

create or replace function public.planilla_puedo(_que text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select auth.uid()) is not null and public.current_tenant_id() is not null
    and _que in ('gestionar', 'aprobar')
    and (public.es_dueno((select auth.uid()))
         or public.es_dueno_de_plataforma()
         or exists (select 1 from public.tenants t
                      join public.organizacion_admins a on a.organizacion_id = t.organizacion_id
                     where t.id = public.current_tenant_id() and a.user_id = (select auth.uid()) and a.principal)
         or (public.funcion_en_marcha('planilla')
             and (public.tiene_funcion((select auth.uid()), 'N:planilla.' || _que)
                  -- quien aprueba también ve
                  or (_que = 'gestionar' and public.tiene_funcion((select auth.uid()), 'N:planilla.aprobar'))))), false);
$$;
