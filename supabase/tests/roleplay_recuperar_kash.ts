// deno run --no-lock --node-modules-dir=none --allow-read --allow-env supabase/tests/roleplay_recuperar_kash.ts
// Base efímera sin credenciales. Usa las tablas de la migración original de Roleplay.
import { PGlite } from "npm:@electric-sql/pglite@0.3";
import { strict as assert } from "node:assert";

const leer = (p: string) => Deno.readTextFile(new URL(p, import.meta.url));
const original = await leer("../migrations/20260502011215_chatter_evaluator_schema.sql");
const cierre = await leer("../migrations/20260513080000_chatter_session_auto_end.sql");
const restaurar = await leer("../../scripts/recuperacion/roleplay-kash.sql");
const criterios = await leer("../../frontend/src/hooks/useChatterEvaluator.ts");
const kash = "a33442d8-d927-4274-82b0-cd7707312c33";
const tabla = (nombre: string) => {
  const ini = original.indexOf("CREATE TABLE public." + nombre + " (");
  assert.ok(ini >= 0);
  return original.slice(ini, original.indexOf("\n);", ini) + 3);
};
const db = new PGlite();
const exec = (sql: string) => db.exec(sql);
const numero = async (consulta: string) => (await db.query<{n: number}>(consulta)).rows[0].n;
try {
  await exec(`
    create schema auth;
    create table auth.users(id uuid primary key default gen_random_uuid());
    create table public.tenants(id uuid primary key, slug text, active boolean);
    create schema cron;
    create table cron.job(jobname text unique, command text);
    create function cron.schedule(n text,f text,c text) returns void language sql
      as $$insert into cron.job values(n,c)$$;
    ${tabla("chatter_config")}
    ${tabla("chatter_criteria_defaults")}
    ${tabla("chatter_profiles")}
    ${tabla("chatter_sessions")}
    ${tabla("chatter_messages")}
    ${cierre.slice(cierre.indexOf("CREATE OR REPLACE FUNCTION"), cierre.indexOf("GRANT EXECUTE"))}
    insert into tenants values('${kash}', 'kash', true), (gen_random_uuid(), 'otra', true);
  `);
  await assert.rejects(exec(restaurar), /base independiente/);
  assert.equal(await numero("select count(*)::int n from chatter_profiles"), 0);
  await exec("update tenants set active=false where slug='otra'");
  await exec(restaurar);
  await exec("update chatter_criteria_defaults set weight=3 where position=1");
  await exec(restaurar);
  assert.equal(await numero("select count(*)::int n from chatter_config"), 1);
  assert.equal(await numero("select count(*)::int n from cron.job"), 1);
  assert.equal(await numero("select count(*)::int n from chatter_profiles where key like 'practica-%' and name like '%ficticia%'"), 3);
  assert.equal(await numero("select weight::int n from chatter_criteria_defaults where position=1"), 3);
  const originales = criterios.split("export const ORIGINAL_CRITERIA")[1].split("];")[0];
  const etiquetas = [...originales.matchAll(/\{ label: "([^"]+)"/g)].map(m => m[1]);
  assert.equal(etiquetas.length, 10);
  const persistidas = await db.query<{label: string}>("select label from chatter_criteria_defaults order by position");
  assert.deepEqual(persistidas.rows.map(r => r.label), etiquetas);
  await exec(`
    insert into auth.users default values;
    insert into chatter_sessions(id, examiner_user_id, profile_id, chatter_name, status, started_at)
      select p.key, u.id, p.id, 'Ensayo local', 'active',
        case when p.key='practica-inicio' then now()-interval '61 min' else now() end
        from chatter_profiles p cross join auth.users u;
    insert into chatter_messages(session_id,role,content)
      values ('practica-inicio','chatter','Hola'),('practica-inicio','fan','Buenos días');
  `);
  assert.equal(await numero("select end_expired_chatter_sessions() n"), 1);
  assert.equal(await numero("select end_expired_chatter_sessions() n"), 0);
  assert.equal(await numero("select count(*)::int n from chatter_sessions where status='active'"), 2);
  assert.equal(await numero("select count(*)::int n from chatter_messages where session_id='practica-inicio'"), 2);
  console.log("Roleplay correcto. Aislamiento, perfiles, criterios, mensajes, cierre e historial.");
} finally {
  await db.close();
}
