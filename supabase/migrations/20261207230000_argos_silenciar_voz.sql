-- SILENCIAR LA VOZ DE ARGOS (Alvaro, 07/12/2026). Opción nueva de Posición:
-- N:argos.silenciar_voz = «Puede silenciar la voz de Argos por un rato». Solo calla
-- la voz en su computadora: el aviso sigue escrito y en el expediente (eso es del
-- navegador, lib/silencioDeVoz.ts). Aquí solo se agrega la clave al catálogo y a las
-- claves válidas, pegada después de N:argos.apps_ajenas, sobre la definición VIVA.
-- No prende la opción en ninguna Posición (eso lo hace el dueño/RR. HH.).
do $mig$
declare d text;
begin
  d := pg_get_functiondef('public.posiciones_funciones_catalogo'::regproc);
  if position('N:argos.silenciar_voz' in d) = 0 then
    if position('(''N:argos.apps_ajenas'',''Lo que Argos le vigila''),' in d) = 0 then
      raise exception 'posiciones_funciones_catalogo cambió: no se encuentra N:argos.apps_ajenas';
    end if;
    execute replace(d, '(''N:argos.apps_ajenas'',''Lo que Argos le vigila''),',
                       '(''N:argos.apps_ajenas'',''Lo que Argos le vigila''),' || chr(10) || '(''N:argos.silenciar_voz'',''Lo que Argos le vigila''),');
  end if;
  d := pg_get_functiondef('public.posicion_clave_valida'::regproc);
  if position('N:argos.silenciar_voz' in d) = 0 then
    if position('''N:argos.apps_ajenas'',' in d) = 0 then
      raise exception 'posicion_clave_valida cambió: no se encuentra N:argos.apps_ajenas';
    end if;
    execute replace(d, '''N:argos.apps_ajenas'',', '''N:argos.apps_ajenas'',''N:argos.silenciar_voz'',');
  end if;
end
$mig$;
