// Prueba con datos inventados en memoria. Nunca notifica ni abre una sesión real.
import { PGlite } from "npm:@electric-sql/pglite@0.3";
import { strict as assert } from "node:assert";
const db = new PGlite();
const sql = (s: string) => db.exec(s);
const valor = async (s: string) => (await db.query<{v:number}>(s)).rows[0].v;
const migrar = async (ruta: string) => await sql(await Deno.readTextFile(new URL("../migrations/"+ruta+".sql",import.meta.url)));
try {
  await sql(`
    create role anon; create role authenticated; create role service_role;
    create schema cron; create schema auth;
    create function cron.schedule(text,text,text) returns int language sql as $$select 1$$;
    create table cfg as select gen_random_uuid() u,gen_random_uuid() t;
    create table monitor_config as select 1 id,true activo_por_turno,true avisar_captura,t empresa_por_turno from cfg;
    create table tenant_members as select u user_id,t tenant_id from cfg;
    create table profiles as select u id,null::timestamptz deleted_at from cfg;
    create table cowork_sessions as select 1 id,t tenant_id,'active' status from cfg;
    create table cowork_rooms as select 1 id,1 session_id;
    create table cowork_sala_fija as select 1 session_id,1 room_id,u user_id from cfg;
    create table cowork_memberships as select 1 session_id,u user_id from cfg;
    create table cowork_tiempo_segmentos as select 1 session_id,u user_id,now()-interval '20 min' started_at,
      null::timestamptz ended_at,now() last_seen_at,'activo' estado from cfg;
    create table turno_terminos as select 1 version,u user_id from cfg;
    create function turno_terminos_version() returns int language sql as $$select 1$$;
    create function exige_pantalla(uuid) returns boolean language sql as $$select true$$;
    create function turno_en_curso(uuid,timestamptz) returns table(inicio timestamptz,fin timestamptz)
      language sql as $$select $2-interval '4 hours',$2+interval '4 hours'$$;
    create table horario_confirmado as select u user_id from cfg;
    create table turno_marcas as select u user_id,now()-interval '1 hour' inicio,null::timestamptz fin from cfg;
    create table turno_pausas(user_id uuid,fin timestamptz);
    create table cowork_breaks(user_id uuid,ended_at timestamptz);
    create table llamada_maven_latido(user_id uuid,last_seen_at timestamptz);
    create table personas_borrador_marcas(user_id uuid,deshabilitada bool);
    create table posiciones_borrador as select 1 id,'Chatter' nombre,true activa,t tenant_id from cfg;
    create table posiciones_borrador_personas as select 1 posicion_id,u user_id from cfg;
    create table monitor_capturas(user_id uuid,tipo text,created_at timestamptz);
    create table argos_alertas(tenant_id uuid,user_id uuid,tipo text,gravedad int,detalle text,
      abierta_at timestamptz,cerrada_at timestamptz,actualizada_at timestamptz);
    create unique index vigia_unica on argos_alertas(user_id,tipo) where cerrada_at is null;
  `);
  await migrar("20261231043635_argos_vigia_por_turno");
  const revisar=()=>valor("select argos_vigia_turnos() v");
  const vivas=()=>valor("select count(*)::int v from argos_alertas where cerrada_at is null");
  assert.equal(await revisar(),1);
  assert.equal(await revisar(),0);
  assert.equal(await vivas(),1);
  await sql("insert into monitor_capturas select u,'pantalla',now() from cfg");
  await revisar();
  assert.equal(await vivas(),0);
  await sql("truncate monitor_capturas");
  for(const cambio of [
    "update monitor_config set activo_por_turno=false",
    "update posiciones_borrador set nombre='Marketing'",
    "update posiciones_borrador set tenant_id=gen_random_uuid()",
    "truncate horario_confirmado","truncate cowork_sala_fija","truncate turno_terminos",
    "update turno_marcas set fin=now()", "update cowork_tiempo_segmentos set last_seen_at=now()-interval '3 min'",
    "update cowork_tiempo_segmentos set started_at=now()-interval '8 min'",
    "insert into turno_pausas select u,null::timestamptz from cfg",
    "insert into cowork_breaks select u,now()-interval '1 min' from cfg",
    "insert into llamada_maven_latido select u,now() from cfg",
  ]){
    await sql("begin;"+cambio);
    assert.equal(await revisar(),0,cambio);
    await sql("rollback");
  }
  assert.equal(await revisar(),1);
  console.log("Cobertura, aislamiento, aviso único, exclusiones y recuperación correctos.");
} finally { await db.close(); }
