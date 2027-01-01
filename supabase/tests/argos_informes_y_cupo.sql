-- Comprobaciones de solo lectura para el proyecto de Maven por turno.
-- No generan llamadas a Gemini ni notificaciones a los usuarios.
do $test$
declare
  base timestamptz := '2026-12-30 00:00:00-05';
  i integer;
  limite numeric;
  personas integer;
begin
  for i in 0..143 loop
    limite := public.argos_cupo_hasta(2,base+i*interval '10 min');
    if limite is distinct from trunc(2.0*(i+1)/144,8)
       or limite is distinct from public.argos_cupo_hasta(2,base+i*interval '10 min'+interval '599 sec')
       or limite>2 then raise exception 'Cupo inválido en la franja %',i; end if;
  end loop;
  if public.argos_cupo_hasta(2,base+interval '24 hours')<>public.argos_cupo_hasta(2,base) then
    raise exception 'No reinició en Bogotá'; end if;
  if has_function_privilege('authenticated','public.argos_reservar_revision(uuid,text,numeric)','execute')
     or has_function_privilege('anon','public.argos_preparar_informes(text,date)','execute')
     or has_function_privilege('authenticated','public.argos_entregar_informes(text)','execute')
     or not has_function_privilege('service_role','public.argos_reservar_revision(uuid,text,numeric)','execute')
     then raise exception 'Revisar permisos del servicio'; end if;
  if exists(select 1 from public.argos_equipo_informe(null,current_date-1,current_date+1,false))
     then raise exception 'Informe sin sesión'; end if;
  if (select count(*) from cron.job where active and (
      (jobname='argos-resumen-dia' and schedule='55 4 * * *' and command=$d$select public.argos_entregar_informes('dia');$d$)
      or (jobname='argos-tendencia-semana' and schedule='0 12 * * 1' and command=$s$select public.argos_entregar_informes('semana');$s$)))<>2
    then raise exception 'Falta programación de informes'; end if;
  select count(*)-count(distinct destino) into personas from public.argos_preparar_informes('dia',(now() at time zone 'America/Bogota')::date);
  if personas<>0 then raise exception 'Destinatario repetido'; end if;
end $test$;
