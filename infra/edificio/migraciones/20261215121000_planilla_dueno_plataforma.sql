-- LA PLANILLA PARA EL DUEÑO DE LA PLATAFORMA (OK de Alvaro, 15/12/2026).
-- SOLO para el edificio maven-agencias. planilla_puedo pide es_dueno(uid)
-- (tenant_owners); el dueño de la plataforma no es miembro de ninguna agencia, así
-- que no pasaba ni con una agencia en foco. Se suma es_dueno_de_plataforma(), solo
-- sobre la agencia que tiene en foco (current_tenant_id()). es_dueno() NO se toca.
-- No entran los demás admins de la plataforma ni el admin del cliente: no se pidió.
--
-- Ojo: si una migración de Kash vuelve a definir planilla_puedo, hay que correr esta otra vez.
-- Vuelta atrás: correr planilla_puedo de supabase/migrations/20261208225529_funciones_en_cascada.sql.
do $$ begin
  if exists (select 1 from public.tenants where id = '30869615-f579-4981-8a1f-dbebc61eae2d') then
    raise exception 'planilla_dueno_plataforma: esta base tiene el tenant de Kash; es SOLO para el edificio maven-agencias';
  end if;
end $$;

create or replace function public.planilla_puedo(_que text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select auth.uid()) is not null and public.current_tenant_id() is not null
    and _que in ('gestionar', 'aprobar')
    and (public.es_dueno((select auth.uid()))
         or public.es_dueno_de_plataforma()
         or (public.funcion_en_marcha('planilla')
             and (public.tiene_funcion((select auth.uid()), 'N:planilla.' || _que)
                  -- quien aprueba también ve
                  or (_que = 'gestionar' and public.tiene_funcion((select auth.uid()), 'N:planilla.aprobar'))))), false);
$$;
