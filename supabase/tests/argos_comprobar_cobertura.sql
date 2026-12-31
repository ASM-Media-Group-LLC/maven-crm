-- Diagnóstico agregado para el administrador del proyecto Maven recuperado.
-- Solo lectura. El reloj y el inicio del día usan Bogotá. Consultar también la
-- última señal, pues cero alertas puede significar que nadie está en turno.
with dia as (
  select date_trunc('day',now() at time zone 'America/Bogota') at time zone 'America/Bogota' inicio
), fotos as materialized (
  select user_id,created_at,juzgada_por,analizado,nas_path
  from public.monitor_capturas,dia where tipo='pantalla' and created_at>=dia.inicio
), personas_pausa as (
  select user_id from public.cowork_breaks b,dia where b.started_at<now() and coalesce(b.ended_at,now())>dia.inicio
  union
  select user_id from public.turno_pausas p,dia where p.inicio<now() and coalesce(p.fin,now())>dia.inicio
), pausas as (
  select p.user_id,t.* from personas_pausa p cross join dia
  cross join lateral public.pausas_tramos(p.user_id,dia.inicio,now()) t
), anteriores as (
  select distinct user_id from public.argos_alertas a,dia
  where tipo='sin_senal' and detalle like 'Cowork · Sin capturas%'
    and abierta_at>=dia.inicio-interval '24 hours' and abierta_at<dia.inicio
)
select 'Hora de Bogotá' indicador,to_char(now() at time zone 'America/Bogota','HH24:MI:SS') valor
union all select 'Control del turno',format('activo %s, aviso de captura %s, filtros %s',
  activo_por_turno,avisar_captura,argos_filtros_activos) from public.monitor_config where id=1
union all select 'Pantallas de hoy',format('%s de %s personas, última %s',count(*),count(distinct user_id),
  coalesce(to_char(max(created_at) at time zone 'America/Bogota','HH24:MI:SS'),'sin capturas')) from fotos
union all select 'Revisiones',format('%s revisadas, %s con IA',count(*) filter(where analizado),
  count(*) filter(where analizado and juzgada_por in ('argos','argos_azar','ia_chica'))) from fotos
union all select 'Archivo',format('%s con ruta NAS, %s pendientes de más de 5 min',count(nas_path),
  count(*) filter(where nas_path is null and created_at<now()-interval '5 minutes')) from fotos
union all select 'Sin cobertura durante el turno',count(*)::text from public.argos_cobertura_pendiente()
union all select 'Personas con alerta técnica ayer',format('%s, hoy con entrada %s, con captura %s',count(*),
  count(*) filter(where exists(select from public.turno_marcas m,dia where m.user_id=a.user_id and m.inicio>=dia.inicio)),
  count(*) filter(where exists(select from fotos f where f.user_id=a.user_id))) from anteriores a
union all select 'Pausas de sala y jornada',format('%s de baño, %s de comida o descanso, %s con captura',
  count(*) filter(where grupo='bano'),count(*) filter(where grupo='comida'),
  count(*) filter(where exists(select from fotos f where f.user_id=p.user_id
    and f.created_at>=p.inicio and f.created_at<p.fin))) from pausas p
union all select 'Avisos de cámara y pantalla',format('%s episodios, %s reportados',count(*),count(escalado_at))
  from public.argos_nudges,dia where avisado_at>=dia.inicio
union all select 'Evidencia en las últimas 36 h',format('%s distintas, %s turnos con 3 o más',
  coalesce(sum(n),0),count(*) filter(where n>=3))
  from (select count(*) n from public.argos_evidencias_turno() group by persona,turno) e
union all select 'Presupuesto diario USD',format('estimado %s, aviso %s, tope %s',
  public.argos_gasto_hoy()->>'usd',argos_aviso_dia_usd,public.argos_tope_vigente())
  from public.monitor_config where id=1
union all select 'Tareas de Argos en la última hora',format('%s iniciadas, %s fallidas',count(*),
  count(*) filter(where r.status='failed')) from cron.job_run_details r join cron.job j using(jobid)
  where r.start_time>now()-interval '1 hour' and j.jobname ilike '%argos%';
