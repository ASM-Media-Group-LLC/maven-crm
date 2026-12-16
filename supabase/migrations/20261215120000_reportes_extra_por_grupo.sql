-- REPORTES DE HORAS CON LA EXTRA DE CADA GRUPO (OK de Alvaro, 15/12/2026).
-- Los reportes calculaban la extra con la regla de la empresa aunque la persona
-- estuviera en un grupo propio. Ahora preguntan lo mismo que la planilla:
-- planilla_extra_reglas_de (grupo de la persona, de su Posición, o la empresa).
-- Sin grupos creados, el reporte da exactamente lo de antes. No cambia ninguna tabla
-- ni quién puede ver qué. Banco: supabase/tests/reportes_de_horas.ts
--
-- Vuelta atrás: volver a correr reporte_horas_de de 20261209130000_reportes_de_horas.sql.

create or replace function public.reporte_horas_de(_tenant uuid, _yo uuid, _desde date, _hasta date,
                                                   _uids uuid[], _mi_monto boolean)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare gestor boolean; r jsonb;
begin
  if _tenant is null or _yo is null
     or not exists (select 1 from public.tenant_members m where m.user_id = _yo and m.tenant_id = _tenant) then
    raise exception 'No tienes acceso a estos reportes' using errcode = '42501';
  end if;
  if _desde is null or _hasta is null or _hasta < _desde or _hasta - _desde > 92 then
    raise exception 'El rango del reporte va de 1 a 93 días' using errcode = '22023';
  end if;
  gestor := public.es_dueno(_yo) or public.tiene_funcion(_yo, 'N:planilla.gestionar')
            or public.tiene_funcion(_yo, 'N:planilla.aprobar');

  with cfg as (
    select coalesce(c.extra_modo, 'no') as extra_modo, coalesce(c.extra_desde_h, 8) as desde_h,
           coalesce(c.extra_factor, 1.5) as factor
      from (select 1) x left join public.planilla_config c on c.tenant_id = _tenant
  ), gente as (
    select p.id as uid, coalesce(nullif(btrim(p.full_name), ''), '—') as nombre, p.avatar_url,
           (gestor or (p.id = _yo and coalesce(_mi_monto, false))) as ve_monto
      from public.tenant_members m
      join public.profiles p on p.id = m.user_id and p.deleted_at is null
     where m.tenant_id = _tenant
       and (_uids is null or p.id = any(_uids))
       and (gestor or p.id = _yo or public.puede_vigilar_a(_yo, p.id))
  ), pag as (                            -- la semana entera, con el sueldo y la regla de cada día
    select h.user_id as uid, h.dia, h.a_pagar_seg as seg, h.estado, h.ajuste_seg, s.tipo, s.monto, s.moneda,
           x.d_factor, x.s_lim, x.s_factor,
           case when s.tipo = 'hora' and x.d_lim is not null then greatest(0, h.a_pagar_seg - x.d_lim) else 0 end as ed
      from public.horas_dia_pagables(_tenant, date_trunc('week', _desde)::date, _hasta) h
      join gente g on g.uid = h.user_id
      left join lateral public.planilla_sueldo_en(_tenant, h.user_id, h.dia) s on true
      cross join lateral public.planilla_extra_reglas_de(_tenant, h.user_id, h.dia) x
  ), pag2 as (                           -- la semana cuenta lo que no fue ya extra del día (igual que la planilla)
    select p.*, sum(p.seg - p.ed) over (partition by p.uid, date_trunc('week', p.dia) order by p.dia)::int as acum from pag p
  ), dias as (
    select w.uid, w.dia, w.seg, w.estado, w.ajuste_seg, w.tipo, w.monto, w.moneda,
           w.ed, w.d_factor, y.ew, w.s_factor, w.ed + y.ew as extra
      from pag2 w
      cross join lateral (select case when w.tipo = 'hora' and w.s_lim is not null
                                      then greatest(0, least(w.seg - w.ed, w.acum - w.s_lim)) else 0 end as ew) y
     where w.dia between _desde and _hasta
       and (w.seg > 0 or w.ajuste_seg <> 0 or w.estado in ('tarde', 'falto'))
  )
  select jsonb_build_object(
    'desde', _desde, 'hasta', _hasta, 'gestor', gestor,
    'extra', (select jsonb_build_object('modo', cfg.extra_modo, 'desde_h', cfg.desde_h, 'factor', cfg.factor) from cfg),
    'personas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'user_id', g.uid, 'nombre', g.nombre, 'avatar_url', g.avatar_url,
               'tipo', case when g.ve_monto then v.tipo end,
               'monto', case when g.ve_monto then v.monto end,
               'moneda', case when g.ve_monto then v.moneda end) order by g.nombre, g.uid)
        from gente g
        left join lateral public.planilla_sueldo_en(_tenant, g.uid, _hasta) v on true), '[]'::jsonb),
    'dias', coalesce((
      select jsonb_agg(jsonb_build_object(
               'user_id', d.uid, 'dia', d.dia, 'seg', d.seg, 'extra_seg', d.extra, 'a_mano_seg', d.ajuste_seg,
               'estado', d.estado, 'entrada', h.entrada, 'salida', h.salida,
               'trabajo_seg', coalesce(h.trabajo_seg, 0), 'pausa_seg', coalesce(h.pausa_seg, 0),
               'descuento_seg', coalesce(h.descuento_seg, 0), 'tarde_min', coalesce(h.tarde_min, 0),
               'tarifa', case when g.ve_monto and d.tipo = 'hora' then d.monto end,
               'moneda', case when g.ve_monto and d.tipo = 'hora' then d.moneda end,
               'valor', case when g.ve_monto and d.tipo = 'hora'
                             then round((d.seg - d.extra) / 3600.0 * d.monto, 2)
                                  + round(d.ed / 3600.0 * d.monto * coalesce(d.d_factor, 1), 2)
                                  + round(d.ew / 3600.0 * d.monto * coalesce(d.s_factor, 1), 2) end)
             order by d.dia, g.nombre, d.uid)
        from dias d
        join gente g on g.uid = d.uid
        left join public.horas_dia h on h.user_id = d.uid and h.dia = d.dia), '[]'::jsonb))
    into r;
  return r;
end
$$;
revoke all on function public.reporte_horas_de(uuid, uuid, date, date, uuid[], boolean) from public, anon, authenticated;
grant execute on function public.reporte_horas_de(uuid, uuid, date, date, uuid[], boolean) to service_role;
