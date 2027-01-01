// Ensayo aislado de entrega, permisos y cupo. Sin conexiones ni personas reales.
// deno run -A --node-modules-dir=none --no-lock supabase/tests/argos_informes_turnos.ts
import { PGlite } from "npm:@electric-sql/pglite@0.3";
import { strict as assert } from "node:assert";
const db = new PGlite();
const leer = (archivo: string) =>
  Deno.readTextFileSync(new URL(archivo, import.meta.url));
const migrar = async () => {
  await db.exec(
    leer("../migrations/20261231023700_argos_reactivar_informes.sql"),
  );
  await db.exec(
    leer("../migrations/20261231024200_argos_presupuesto_turnos.sql"),
  );
};
const valor = async (sql: string) =>
  (await db.query<{ v: number }>("select (select " + sql + ") as v")).rows[0].v;
try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema cron;
    create function auth.uid() returns uuid language sql as $$select null::uuid$$;
    create table cron.job(jobid bigint,jobname text,schedule text,command text,active boolean);
    insert into cron.job values(1,'argos-resumen-dia','','',false),(2,'argos-tendencia-semana','','',false),(3,'no-tocar','','',false);
    create function cron.alter_job(bigint,schedule text,command text,active boolean) returns void language sql as $$
      update cron.job set schedule=$2,command=$3,active=$4 where jobid=$1
    $$;
    create table monitor_config(id int,activo_por_turno boolean,empresa_por_turno uuid,avisar_captura boolean,argos_tope_dia_usd numeric,argos_precio_chica_usd numeric);
    insert into monitor_config values(1,true,gen_random_uuid(),true,2,.0003);
    create table costos_servicios(id text,precio_unitario_usd numeric);
    create table monitor_capturas(id uuid default gen_random_uuid(),user_id uuid,tipo text,veredicto text,created_at timestamptz,analizado boolean default false);
    create table profiles(id uuid default gen_random_uuid(),n int,deleted_at timestamptz);
    insert into profiles(n) select generate_series(1,5);
    create table tenant_members as select empresa_por_turno tenant_id,p.id user_id from profiles p,monitor_config;
    create table tenant_owners as select * from tenant_members where user_id=(select id from profiles where n=1);
    create table personas_borrador_marcas(user_id uuid,deshabilitada boolean);
    create table grupos_empresa(id int,padre_id int,tenant_id uuid);
    insert into grupos_empresa select 1,null,empresa_por_turno from monitor_config;
    insert into grupos_empresa select 2,1,empresa_por_turno from monitor_config;
    create table personas_grupo as select profiles.id user_id,empresa_por_turno tenant_id,case when n=3 then 2 else 1 end grupo_id from profiles,monitor_config where n in (2,3,4);
    create table posiciones_borrador as select 1 id,true activa,'Chatter' nombre,empresa_por_turno tenant_id from monitor_config;
    create table posiciones_borrador_personas as select id user_id,1 posicion_id from profiles where n in (3,5);
    create function es_dueno(uuid) returns boolean language sql as $$select exists(select 1 from tenant_owners where user_id=$1)$$;
    create function posicion_persona_en_alcance(uuid,uuid,text) returns boolean language sql as $$select $1=(select id from profiles where n=2) and $3='N:argos.expediente'$$;
    create function argos_tendencia_de(uuid[],date) returns jsonb language sql as $$select '{"comparadas":0}'::jsonb$$;
    create table argos_apps_trabajo(campo text,patron text,aprobado boolean,contenedor boolean,nota text,unique(campo,patron));
    create table notifications(user_id uuid,type text,title text);
    create function argos_caso_avisar(uuid,text,text,text,text,uuid,text) returns void language sql as $$insert into notifications values($1,$2,$3)$$;
    insert into monitor_capturas(user_id,tipo,created_at) select id,'pantalla',now() from profiles where n=3;
    insert into monitor_capturas(user_id,tipo,created_at) select id,'pantalla',now()-interval '7 days' from profiles where n=3;
    update tenant_members set tenant_id=gen_random_uuid() where user_id=(select id from profiles where n=5);
    insert into monitor_capturas(user_id,tipo,created_at) select id,'pantalla',now() from profiles where n=5;
  `);
  await migrar();
  await migrar();
  await db.exec(leer("./argos_informes_y_cupo.sql"));
  assert.equal(await valor("count(*)::int from cron.job where active"), 2);
  assert.equal(await valor("argos_entregar_informes('dia')"), 2);
  assert.equal(await valor("argos_entregar_informes('dia')"), 0);
  assert.equal(await valor("argos_entregar_informes('semana')"), 2);
  assert.equal(await valor("argos_entregar_informes('semana')"), 0);
  assert.equal(
    await valor(
      "count(*)::int from notifications n join profiles p on p.id=n.user_id where p.n>2",
    ),
    0,
  );
  assert.equal(
    await valor(
      "count(*)::int from argos_equipo_informe((select id from profiles where n=1),current_date-1,current_date+1,true)",
    ),
    1,
  );
  await db.exec(
    "insert into personas_borrador_marcas select id,true from profiles where n=2",
  );
  assert.equal(
    await valor(
      "count(*)::int from argos_preparar_informes('dia',(now() at time zone 'America/Bogota')::date)",
    ),
    1,
  );

  // Hora fija para probar también si se ejecuta a medianoche o al cambiar de franja.
  await db.exec(
    `create or replace function public.argos_cupo_hasta(_tope numeric, _hora timestamptz)
    returns numeric language sql immutable as $$select 1.0::numeric$$;
    insert into monitor_capturas(user_id,tipo,created_at) select p.id,'pantalla',now() from profiles p,generate_series(1,100) where n=3;`,
  );
  const ids = (await db.query<{ id: string }>(
    "select id from monitor_capturas order by created_at desc limit 100",
  )).rows;
  const reservar = async (id: string, estimado = "0.997") =>
    (await db.query<{ v: string }>(
      "select public.argos_reservar_revision($1,'rapida',$2) v",
      [id, estimado],
    )).rows[0].v;
  const resultados = await Promise.all(ids.map(({ id }) => reservar(id)));
  assert.equal(resultados.filter((x) => x === "ok").length, 10);
  assert.equal(resultados.filter((x) => x === "franja").length, 90);
  assert.equal(await reservar(ids[0].id, "1.9998"), "tope");
  await db.exec("update monitor_capturas set tipo='camara'");
  assert.equal(await reservar(ids[0].id), "fuera");
  await db.exec(
    "update monitor_capturas set tipo='pantalla',created_at=now()-interval '15 minutes'",
  );
  assert.equal(await reservar(ids[0].id), "fuera");
  console.log(
    "OK: horarios, permisos, avisos únicos, separación de empresas y 100 solicitudes de cupo.",
  );
} finally {
  await db.close();
}
