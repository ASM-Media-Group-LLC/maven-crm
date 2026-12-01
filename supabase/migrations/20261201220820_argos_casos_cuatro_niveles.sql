-- Argos con 4 niveles (Alvaro, 01/12/2026): 1 Leve · 2 Medio · 3 Alto · 4 Grave.
-- El caso del día sale GRAVE cuando hubo algo Grave (nivel 4), ya no por ser «celular»;
-- y MEDIO cuando hubo algo Alto (nivel 3). Solo cambia el cálculo de la gravedad del caso.
-- Aplicada en Kash con OK del dueño.
do $$
declare d text;
begin
  select pg_get_functiondef('public.argos_casos_armar(date)'::regprocedure) into d;
  if position('bool_or(al.grav >= 4)' in d) = 0 then
    d := replace(d, $q$bool_or(al.tipo in ('celular', 'fuera_de_lugar')) as tipo_grave$q$, $q$bool_or(al.grav >= 4) as tipo_grave$q$);
    d := replace(d, $q$when c.grav >= 2 or$q$, $q$when c.grav >= 3 or$q$);
    execute d;
  end if;
end $$;
