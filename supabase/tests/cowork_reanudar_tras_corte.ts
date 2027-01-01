// Ejecución aislada sin tráfico de Maven, medios ni cuentas de la empresa.
import { PGlite } from "npm:@electric-sql/pglite@0.3";
import { strict as assert } from "node:assert";

const db = new PGlite();
const sql = (q: string) => db.exec(q);
async function consultar(expr: string) {
  const {rows} = await db.query<{ v: unknown }>("select (select " + expr + ") as v");
  return rows[0].v;
}
const migracion = await Deno.readTextFile(new URL(
  "../migrations/20270101041000_cowork_reanudar_tras_corte.sql", import.meta.url,
));
const barrer = "cowork_recoger_inactivas(s,h) from datos";
const volver = "cowork_reanudar_tras_corte(s,u)=r from datos";
const sinVuelta = "cowork_reanudar_tras_corte(s,u) is null from datos";
try {
  await sql(`
    create role anon; create role authenticated; create role service_role;
    create table datos as select gen_random_uuid() s, gen_random_uuid() u, gen_random_uuid() h,
      gen_random_uuid() r, gen_random_uuid() e, gen_random_uuid() otro;
    create table cowork_sessions as select s id,e tenant_id,'active'::text status from datos;
    create table cowork_memberships as select s session_id, u user_id, 'participant'::text role, now()-interval '5 hours' joined_at from datos
       union all select s,h,'host',now()-interval '6 hours' from datos;
    create table tenant_members as select u user_id,e tenant_id from datos;
    create table cowork_sala_fija as select s session_id,u user_id,r room_id,now()-interval '5 hours' updated_at from datos;
    create table cowork_rooms as select s session_id,r id from datos;
    create table turno_marcas as select u user_id,now()-interval '4 hours' inicio,null::timestamptz fin from datos;
    create table cowork_room_assignments as select gen_random_uuid() id,s session_id,u user_id,
      r room_id,true is_active,now()-interval '4 hours' assigned_at from datos;
    create unique index idx_cowork_active_assignment on cowork_room_assignments(session_id,user_id) where is_active;
    create table cowork_tiempo_segmentos as select s session_id,u user_id,r room_id,
      now()-interval '5 minutes' last_seen_at,null::timestamptz ended_at from datos;
    insert into cowork_tiempo_segmentos select otro,u,otro,now(),null from datos;
    grant select, update, insert on all tables in schema public to service_role;
    begin;
    ${migracion}
    ${migracion}
    commit;
  `);
  for (const rol of ["anon", "authenticated"]) {
    for (const fn of ["cowork_recoger_inactivas", "cowork_reanudar_tras_corte"]) {
      assert.equal(await consultar(`has_function_privilege('${rol}','${fn}(uuid,uuid)','execute')`), false);
    }
  }
  await sql("set role service_role");
  assert.equal(await consultar(sinVuelta), true);
  await sql("begin; update cowork_room_assignments set is_active=false");
  assert.equal(await consultar(sinVuelta), true);
  await sql("rollback");
  assert.equal(await consultar("cowork_recoger_inactivas(s,u) from datos"), 0);
  await sql("begin; update cowork_tiempo_segmentos set last_seen_at=now()");
  assert.equal(await consultar(barrer), 0);
  await sql("rollback; begin; update cowork_room_assignments set assigned_at=now()");
  assert.equal(await consultar(barrer), 0);
  await sql("rollback; reset role; revoke select on cowork_tiempo_segmentos from service_role; set role service_role");
  await assert.rejects(() => consultar(barrer), /permission denied/);
  assert.equal(await consultar("is_active from cowork_room_assignments"), true);
  await sql("reset role; grant select on cowork_tiempo_segmentos to service_role; set role service_role");
  assert.equal(await consultar(barrer), 1);
  assert.equal(await consultar(barrer), 0);
  assert.equal(await consultar("ended_at=last_seen_at from cowork_tiempo_segmentos,datos where session_id=s"), true);
  assert.equal(await consultar("ended_at is null from cowork_tiempo_segmentos,datos where session_id=otro"), true);
  for (const cambio of [
    "update cowork_room_assignments set sin_senal_desde=null",
    "update cowork_room_assignments set sin_senal_desde=now()-interval '16 minutes'",
    "update turno_marcas set fin=now()",
    "update turno_marcas set inicio=now()-interval '1 minute'",
    "update cowork_room_assignments set reanudada_at=now()-interval '4 minutes'",
    "update cowork_tiempo_segmentos set room_id=gen_random_uuid()",
    "update cowork_sessions set status='ended'",
    "update cowork_sala_fija set room_id=gen_random_uuid()",
    "update cowork_sala_fija set updated_at=now()+interval '1 minute'",
    "update cowork_memberships set role='host'",
    "update cowork_memberships set joined_at=now()+interval '1 minute'",
    "update tenant_members set tenant_id=gen_random_uuid()",
    "update cowork_rooms set session_id=gen_random_uuid()",
    "update cowork_room_assignments set session_id=gen_random_uuid()",
    "insert into cowork_room_assignments select gen_random_uuid(),otro,u,otro,false,now(),null,null from datos",
    "insert into cowork_room_assignments select gen_random_uuid(),otro,u,otro,true,now()-interval '6 hours',null,null from datos",
  ]) {
    await sql("begin; " + cambio);
    assert.equal(await consultar(sinVuelta), true, cambio);
    await sql("rollback");
  }
  assert.equal(await consultar(volver), true);
  assert.equal(await consultar(sinVuelta), true);
  assert.equal(await consultar(barrer), 0);
  assert.equal(await consultar("count(*)::int from cowork_room_assignments where is_active"), 1);
  assert.equal(await consultar("count(*)::int from cowork_tiempo_segmentos,datos where session_id=s and ended_at is null"), 0);
  console.log("Cowork correcto. Recuperación única de sala fija, permisos, salida, cambios, reloj y fallos de lectura.");
} finally {
  await db.close();
}
