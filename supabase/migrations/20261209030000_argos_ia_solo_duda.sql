-- ARGOS: LA IA SOLO MIRA EL NAVEGADOR Y LAS APPS RARAS (Alvaro, 08/12/2026).
--
-- Medido el 08/12: de cada 10 pantallazos que pagaba la IA chica, 7 eran de la
-- app de Blu y 2 de la app de Maven, y casi siempre contestaba «sí, es trabajo»
-- (6 fuera de lugar entre ~5.000). El tope de USD 1,50 se acababa a media tarde
-- y el resto del día quedaba sin revisar. La presencia (cámara, teclado/ratón,
-- Cowork) ya se mide gratis; la IA solo aporta en el navegador y en apps que no
-- conocemos.
--
-- 1) La app de Blu y la app de Maven dejan de ser «contenedor»: se aprueban
--    gratis por el nombre de la APP. Los patrones por TÍTULO («%Maven%»,
--    «%BLU%») siguen como contenedor: en un navegador una pestaña puede llamarse
--    así sin ser la app (p. ej. un video «Blue…»), y eso sí lo mira la IA.
-- 2) El tope pasa a dos escalones: a USD 1 Argos AVISA y sigue; a USD 2 FRENA
--    (seguro por si algo se dispara). Con el freno puesto, lo gratis (pantalla
--    igual, lista aprobada) se sigue marcando: eso ya lo hacía argos-mirar.

update public.argos_apps_trabajo
   set contenedor = false
 where campo = 'app' and patron in ('Maven', 'Blu App') and contenedor;

-- La app de Blu en Windows se presenta con este nombre (título «Blu App»).
insert into public.argos_apps_trabajo (campo, patron, nota, aprobado, contenedor)
select 'app', 'Desktop management app built by Exoplanet', 'App de Blu', true, false
 where not exists (
   select 1 from public.argos_apps_trabajo
    where campo = 'app' and patron = 'Desktop management app built by Exoplanet');

alter table public.monitor_config
  add column if not exists argos_aviso_dia_usd numeric default 1.00;
comment on column public.monitor_config.argos_aviso_dia_usd is
  'Gasto de IA del día (USD) desde el que Argos AVISA pero sigue revisando. El freno es argos_tope_dia_usd.';

update public.monitor_config
   set argos_tope_dia_usd = 2.00, argos_aviso_dia_usd = 1.00
 where id = 1;

-- A QUIÉN LE LLEGA LA ALERTA ALTA (Alvaro, 08/12/2026). Medido ese día: cada
-- alerta de un chatter le llegaba a los 4 jefes de su equipo a la vez, en turno
-- o no; y 7 personas sin jefe directo (Marketing, editores, RR. HH.) no le
-- llegaban a nadie más que a ellas mismas.
--
-- CADA EMPRESA DECIDE (no todas tienen jefes por equipo ni turnos): dos ajustes
-- en argos_contexto, que edita su admin en Ajustes de Argos.
--   · aviso_solo_jefes_en_turno: la alerta va solo a los jefes con el turno
--     marcado ahora; si ninguno está en turno, a todos (que no se pierda).
--     Apagado (lo normal en una empresa nueva): a todos los jefes, como siempre.
--   · aviso_sin_jefe: a quién va cuando la persona no tiene jefe directo:
--     'rrhh', 'admins' o 'nadie'.
alter table public.argos_contexto
  add column if not exists aviso_solo_jefes_en_turno boolean not null default false,
  add column if not exists aviso_sin_jefe text not null default 'rrhh'
    check (aviso_sin_jefe in ('rrhh', 'admins', 'nadie'));
comment on column public.argos_contexto.aviso_solo_jefes_en_turno is
  'Alerta Alta de Argos solo a los jefes directos con turno marcado (si ninguno, a todos). Lo decide cada empresa.';
comment on column public.argos_contexto.aviso_sin_jefe is
  'A quién va la alerta Alta de Argos de alguien sin jefe directo: rrhh, admins o nadie. Lo decide cada empresa.';

-- La empresa que hoy tiene jefes por equipo (Kash) lo pidió prendido.
update public.argos_contexto c
   set aviso_solo_jefes_en_turno = true
 where exists (
   select 1 from public.equipos_a_cargo e
     join public.tenant_members m on m.user_id = e.user_id
    where m.tenant_id = c.tenant_id);

create or replace function public.jefes_que_avisar(_target uuid)
returns table(user_id uuid)
language sql
stable security definer
set search_path to 'public'
as $function$
  with e as (
         select m.tenant_id,
                coalesce(c.aviso_solo_jefes_en_turno, false) as solo_turno,
                coalesce(c.aviso_sin_jefe, 'rrhh') as sin_jefe
           from public.tenant_members m
           left join public.argos_contexto c on c.tenant_id = m.tenant_id
          where m.user_id = _target
          limit 1),
       j as (select d.user_id from public.jefes_directos(_target) d),
       t as (select j.user_id from j, e where e.solo_turno and public.en_turno(j.user_id))
  select t.user_id from t
  union
  select j.user_id from j where not exists (select 1 from t)
  union
  select h.user_id from public.equipo_rrhh() h, e
   where e.sin_jefe = 'rrhh' and not exists (select 1 from j)
     and h.tenant_id = e.tenant_id and h.user_id <> _target
  union
  select ur.user_id from public.user_roles ur
    join public.tenant_members m on m.user_id = ur.user_id, e
   where e.sin_jefe = 'admins' and not exists (select 1 from j)
     and lower(ur.role) = 'admin' and m.tenant_id = e.tenant_id and ur.user_id <> _target;
$function$;

revoke all on function public.jefes_que_avisar(uuid) from public, anon, authenticated;
grant execute on function public.jefes_que_avisar(uuid) to service_role;
