-- SHIFT: LO PAGADO Y QUIÉN REGISTRA HORAS, DE VARIAS PERSONAS EN UN DÍA (29/11/2026).
-- Alvaro: «vino» = marcó entrada; las horas de Shift = las pagadas (las mismas de la
-- pestaña Pago: argos_gracia_calculo, con el ajuste de los tipos de horario); quien no
-- registra horas (jornada_config_de) sale en gris y fuera de las cuentas.
-- Solo lectura. Cada persona, solo si quien mira puede vigilarla (o es ella misma).
-- NO APLICADA: espera el OK del dueño. Sin ella, Shift se ve como antes (horas trabajadas).
create or replace function public.argos_turno_pagos(_ids uuid[], _dia date)
returns table (user_id uuid, registra_horas boolean, a_pagar_seg integer, conectado_seg integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := (select auth.uid());
begin
  if v_yo is null or _ids is null then return; end if;
  return query
    select u.id,
           coalesce(j.registra_horas, false),
           c.a_pagar_seg,
           c.conectado_seg
      from unnest(_ids[1:500]) as u(id)
      left join lateral public.jornada_config_de(u.id) j on true
      left join lateral public.argos_gracia_calculo(u.id, _dia, now()) c on coalesce(j.registra_horas, false)
     where u.id = v_yo or public.puede_vigilar_a(v_yo, u.id);
end;
$$;
revoke all on function public.argos_turno_pagos(uuid[], date) from public, anon;
grant execute on function public.argos_turno_pagos(uuid[], date) to authenticated;
