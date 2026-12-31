// deno run -A --node-modules-dir=none --no-lock supabase/tests/argos_tope_vigente.ts
import { PGlite } from "npm:@electric-sql/pglite@0.3";
import { strict as assert } from "node:assert";

const db = new PGlite();
const sql = (texto: string) => db.exec(texto);
const valor = async (exp: string) =>
  (await db.query<{ v: string }>("select " + exp + "::text as v")).rows[0].v;
const migrar = async (nombre: string) => await sql(await Deno.readTextFile(
  new URL("../migrations/" + nombre + ".sql", import.meta.url),
));
try {
  await sql(`
    create role anon; create role authenticated; create role service_role;
    create table monitor_config(id int,activo_por_turno boolean,empresa_por_turno uuid,
      avisar_captura boolean,argos_tope_dia_usd numeric,argos_precio_chica_usd numeric,argos_aviso_dia_usd numeric);
    insert into monitor_config values(1,true,gen_random_uuid(),true,2,.0003,1);
    create table costos_servicios(id text,precio_unitario_usd numeric);
    create table monitor_capturas(id uuid,tipo text,veredicto text,created_at timestamptz);
    insert into monitor_capturas values(gen_random_uuid(),'pantalla',null,now());
  `);
  await migrar("20261231024200_argos_presupuesto_turnos");
  for (let i = 0; i < 2; i++) await migrar("20261231043338_argos_filtros_y_episodios");
  const tope = async () => Number(await valor("argos_tope_vigente()"));
  const reservar = (gasto: number) => valor("argos_reservar_revision((select id from monitor_capturas),'rapida'," + gasto + ")");
  assert.equal(await tope(), 2);
  // El día de prueba no depende de la hora del equipo. Una reserva rechazada
  // igualmente inicializa el contador diario con el gasto que ya se conoce.
  assert.equal(Number(await valor("argos_cupo_hasta(2,'2026-12-31 00:01-05')")),0.01388888);
  assert.equal(Number(await valor("argos_cupo_hasta(2,'2026-12-30 23:59-05')")),2);
  await sql("begin");
  assert.equal(await reservar(1.9998), "tope");
  assert.equal(Number(await valor("(select reservado from argos_cupo_diario)")),1.9998);
  await sql("rollback");
  await assert.rejects(sql("insert into argos_ampliacion_pantallas(empresa,hasta) select empresa_por_turno,now()+interval '25 hours' from monitor_config"));
  await sql("insert into argos_ampliacion_pantallas(empresa,hasta) select empresa_por_turno,now()+interval '24 hours' from monitor_config");
  assert.equal(await tope(), 4);
  assert.equal(await reservar(0), "ok");
  assert.equal(await reservar(3.9998), "tope");
  await sql("update argos_ampliacion_pantallas set cierre=now()");
  assert.equal(await tope(), 2);
  assert.equal(await reservar(2), "tope");
  await sql("update argos_ampliacion_pantallas set inicio=now()-interval '24 hours',hasta=now(),cierre=null");
  assert.equal(await tope(), 2);
  assert.equal(await valor("has_function_privilege('authenticated','argos_tope_vigente()','execute')"), "false");
  assert.equal(await valor("has_table_privilege('authenticated','argos_ampliacion_pantallas','update')"), "false");
  console.log("Correcto. Tope, vigencia, reserva, vencimiento, cierre y permisos.");
} finally {
  await db.close();
}
