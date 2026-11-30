-- Un link de prueba (drive_upload_links.prueba) no le avisa a nadie: es para
-- probar el link sin molestar al equipo (como drive_aporte_de_prueba_sin_aviso).
-- En la prueba del 30/11/2026 le llegaron 2 avisos a quien creó el link de
-- prueba. Aplicada en Kash con OK del dueño.
do $mig$
declare d text;
begin
  d := pg_get_functiondef('public.drive_tanda_avisar(uuid, text, text)'::regprocedure);
  if position('l.prueba' in d) = 0 then
    d := replace(d, '  if not found then return 0; end if;
  select coalesce(nullif(c.artistic_name',
      '  if not found then return 0; end if;
  if exists (select 1 from public.drive_tandas x join public.drive_upload_links l on l.token = x.link_token where x.id = _tanda and l.prueba) then return 0; end if;
  select coalesce(nullif(c.artistic_name');
    if position('l.prueba' in d) = 0 then raise exception 'drive_tanda_avisar cambió'; end if;
    execute d;
  end if;
end
$mig$;
