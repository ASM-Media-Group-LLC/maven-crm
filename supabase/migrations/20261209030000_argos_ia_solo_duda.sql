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
