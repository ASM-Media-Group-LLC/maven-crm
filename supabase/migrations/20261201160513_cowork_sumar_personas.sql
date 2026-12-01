-- «SUMAR PERSONAS A OTROS COWORKS» (Alvaro, 01/12/2026). Video de Breyner: desde el
-- Cowork «Entrenamiento» quiso traer a un chatter con «Agregar y aprobar acceso» y
-- Maven dijo «Tu Cowork es "CHATTERS KASH". Entra por ahí» (regla de un solo Cowork
-- por persona, 13/11/2026). Decisión: una FUNCIÓN más de la Posición, como en BLU e
-- Infloww — una casilla en la tabla (Cowork → Salas) y el «para quién» lo pone la
-- columna de datos de siempre (Todo · Su equipo · Solo lo suyo). Con la casilla, quien
-- agrega a una persona de su alcance la suma al Cowork sin sacarla del suyo (queda en
-- los dos). Sin la casilla, todo sigue como hoy. Nada escrito para una empresa.

-- ─── La clave nueva en los catálogos de la base ──────────────────────────────
do $mig$
declare d text;
begin
  d := pg_get_functiondef('public.posiciones_funciones_catalogo'::regproc);
  if position('N:cowork.sumar' in d) = 0 then
    if position('(''N:cowork.verpantallas'',''Salas''),' in d) = 0 then
      raise exception 'posiciones_funciones_catalogo cambió: no se encuentra N:cowork.verpantallas';
    end if;
    execute replace(d, '(''N:cowork.verpantallas'',''Salas''),',
                       '(''N:cowork.verpantallas'',''Salas''),' || chr(10) || '(''N:cowork.sumar'',''Salas''),');
  end if;
  d := pg_get_functiondef('public.posicion_clave_valida'::regproc);
  if position('N:cowork.sumar' in d) = 0 then
    if position('''N:cowork.verpantallas'',' in d) = 0 then
      raise exception 'posicion_clave_valida cambió: no se encuentra N:cowork.verpantallas';
    end if;
    execute replace(d, '''N:cowork.verpantallas'',', '''N:cowork.verpantallas'',''N:cowork.sumar'',');
  end if;
end
$mig$;

-- ─── Al aprobar el acceso, si quien lo hace tiene la función y la persona está en
-- su alcance, la regla de «un solo Cowork» la deja pasar (solo en esa operación).
do $mig$
declare d text;
  ancla_resolver text := 'insert into public.cowork_memberships(session_id,user_id,role) values(_session,_user,''participant'')';
  ancla_regla text := 'if tg_op = ''INSERT'' and new.role <> ''host'' and public.debe_estar_en_cowork(new.user_id) then';
begin
  d := pg_get_functiondef('public.cowork_resolver_acceso(uuid,uuid,uuid,boolean)'::regprocedure);
  if position('maven.cowork_sumando' in d) = 0 then
    if position(ancla_resolver in d) = 0 then
      raise exception 'cowork_resolver_acceso cambió: no se encuentra el alta de la membresía';
    end if;
    execute replace(d, ancla_resolver,
      'if public.tiene_funcion(uid,''N:cowork.sumar'') and public.posicion_persona_en_alcance(uid,_user,''N:cowork.sumar'') then' || chr(10) ||
      '     perform set_config(''maven.cowork_sumando'', _user::text, true);' || chr(10) ||
      '   end if;' || chr(10) || '   ' || ancla_resolver);
  end if;
  d := pg_get_functiondef('public.cowork_solo_anfitriones_designados()'::regprocedure);
  if position('maven.cowork_sumando' in d) = 0 then
    if position(ancla_regla in d) = 0 then
      raise exception 'cowork_solo_anfitriones_designados cambió: no se encuentra la regla de un solo Cowork';
    end if;
    execute replace(d, ancla_regla,
      'if tg_op = ''INSERT'' and new.role <> ''host'' and public.debe_estar_en_cowork(new.user_id)' || chr(10) ||
      '     and coalesce(current_setting(''maven.cowork_sumando'', true), '''') <> new.user_id::text then');
  end if;
end
$mig$;
