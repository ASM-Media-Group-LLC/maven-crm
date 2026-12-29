-- Al aplicar una posición, el traductor intentaba actualizar toda la tabla de Argos.
-- El registro de configuración es único (monitor_config_una_fila). Respetar safeupdate.
DO $ajuste$
DECLARE
  original text := pg_get_functiondef('public.posiciones_sincronizar(boolean,boolean)'::regprocedure);
  antes text := $sql$update public.monitor_config set roles_calificados = array_append(roles_calificados, 'Marketing');$sql$;
  despues text := $sql$update public.monitor_config set roles_calificados = array_append(roles_calificados, 'Marketing') where id = 1 and array_position(roles_calificados, 'Marketing') is null;$sql$;
BEGIN
  IF strpos(original, despues) > 0 AND strpos(original, antes) = 0 THEN
    RETURN;
  END IF;
  IF (length(original) - length(replace(original, antes, ''))) <> length(antes) THEN
    RAISE EXCEPTION 'Revisar la sincronización de posiciones antes de aplicar el ajuste';
  END IF;
  EXECUTE replace(original, antes, despues);
END
$ajuste$;
