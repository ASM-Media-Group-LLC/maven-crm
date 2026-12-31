-- tenant_members facilita la lectura directa solo de la membresía propia.
-- drive_es_de_mi_agencia comprueba la pertenencia del empleado a la empresa
-- activa sin exponer las filas del directorio. Se mantiene la lectura propia.
alter policy turno_pausas_ver on public.turno_pausas
  using (
    user_id = (select auth.uid())
    or (
      (select public.es_dueno((select auth.uid())))
      and public.drive_es_de_mi_agencia(user_id)
    )
  );
