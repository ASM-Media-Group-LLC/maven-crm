// deno run --no-lock --node-modules-dir=none --allow-read --allow-env supabase/tests/roleplay_resultados.ts
// Tablas originales, personas ficticias y permisos locales. No accede a Maven.
import { PGlite } from "npm:@electric-sql/pglite@0.3";
import { strict as assert } from "node:assert";

const leer = (p: string) => Deno.readTextFile(new URL(p, import.meta.url));
const esquema = await leer("../migrations/20260502011215_chatter_evaluator_schema.sql");
const resultados = await leer("../../scripts/recuperacion/roleplay-resultados-kash.sql");
const kash = "a33442d8-d927-4274-82b0-cd7707312c33";
const db = new PGlite();
const exec = (sql: string) => db.exec(sql);
const n = async (sql: string) => (await db.query<{ n: number }>(sql)).rows[0].n;
const u = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12,"0")}`;
const como = (i: number) => exec(`reset role; set "prueba.uid"='${u(i)}'; set role authenticated;`);
const crear = (id: string, i: number) => exec(`insert into chatter_sessions(id,examiner_user_id,profile_id,chatter_name)
  select '${id}','${u(i)}',id,'Ensayo' from chatter_profiles;`);
const calificar = (id: string, i: number) => exec(`insert into chatter_evaluations(session_id,examiner_user_id,verdict,score_pct)
  values ('${id}','${u(i)}','apto',85);`);
try {
  await exec(`
    create role authenticated; create role anon;
    create schema auth; create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select current_setting('prueba.uid',true)::uuid $$;
    grant usage on schema auth to authenticated;
    create table tenants (id uuid primary key, slug text, active boolean);
    insert into tenants values ('${kash}','kash',true),(gen_random_uuid(),'otra',true);
    create table profiles(id uuid primary key,full_name text,avatar_url text,deleted_at timestamptz);
    create table tenant_members(user_id uuid,tenant_id uuid,primary key(user_id,tenant_id));
    create table user_roles(user_id uuid,tenant_id uuid,role text);
    create table roles_config(id uuid,tenant_id uuid,name text);
    create table role_permissions(role_id uuid,module text,submodule text,can_access boolean,data_scope text);
    create function update_updated_at_column() returns trigger language plpgsql as $$begin return new; end$$;
    create function public.es_dueno(uuid) returns boolean language sql as $$select $1='${u(1)}'$$;
    create function public.posiciones_controlan(uuid) returns boolean language sql as $$select true$$;
    create function public.posicion_alcance(uuid,text) returns text language sql as $$select 'all'::text$$;
    create function public.has_permission(uuid,text,text) returns boolean language sql as $$
      select $3='Evaluator' or ($3='Admin' and $1 in ('${u(1)}','${u(2)}','${u(3)}'))$$;
    create function public.has_chatter_evaluator_access(uuid) returns boolean language sql as $$select true$$;
    create function public.puede_ser_examinador(uuid) returns boolean language sql as $$select true$$;
    ${esquema.slice(esquema.indexOf("CREATE TABLE public.chatter_profiles"),esquema.indexOf("-- REALTIME"))}
    alter table chatter_config add column notify_user_ids uuid[] default '{}';
    alter table chatter_sessions add column created_by uuid;
    create table chatter_examinadores(user_id uuid,tenant_id uuid,permitido boolean,primary key(tenant_id,user_id));
    alter table chatter_examinadores enable row level security;
    create policy chatter_examinadores_write on chatter_examinadores for all to authenticated using(true);
    create table notifications(user_id uuid,type text,title text,message text,reference_id uuid,reference_type text,
      module_origin text,priority text,status text,visibility_scope text,deep_link_url text,
      required_permission_module text,required_permission_submodule text);
    alter table notifications enable row level security;
    create policy crear on notifications for insert to authenticated with check(true);
    grant select on chatter_config to anon;
    grant select,insert,update,delete on all tables in schema public to authenticated;
    insert into chatter_profiles(name,key) values ('Ensayo','ensayo');
    ${[1,2,3,4,5,6,7].map(i => `
      insert into auth.users values ('${u(i)}');
      insert into profiles(id,full_name) values ('${u(i)}','Ficticio ${i}');
      insert into tenant_members select '${u(i)}',id from tenants where slug='${i===7?"otra":"kash"}';
    `).join("\n")}
  `);
  await assert.rejects(exec(resultados), /independiente/);
  await exec("update tenants set active=false where slug='otra'");
  await exec(resultados);
  const idsReglas = () => db.query("select oid::text,polname from pg_policy where polrelid in ('notifications'::regclass,'chatter_sessions'::regclass) and polname in ('resultados_solo_desde_servidor','practica_borrado_autorizado') order by polname");
  const originales = (await idsReglas()).rows;
  assert.equal(originales.length,2);
  await exec(resultados);
  assert.deepEqual((await idsReglas()).rows,originales, "La recuperación debe conservar las políticas existentes");
  await exec(`
    create policy historial on chatter_sessions for select to authenticated using(public.has_chatter_global_scope(auth.uid()));
    create policy notas on chatter_evaluations for select to authenticated using(public.has_chatter_global_scope(auth.uid()));
    insert into chatter_examinadores values ('${u(4)}','${kash}',true,true);
    update profiles set deleted_at=now() where id='${u(6)}';
    update chatter_config set aviso_en_servidor=true,notify_user_ids=array(select id from profiles where id<>'${u(5)}');
    set role anon;
    select fan_name,fan_avatar_url from chatter_config;
  `);
  await assert.rejects(exec("select notify_user_ids from chatter_config"),/permission denied/);
  await como(2);
  await crear("ajena",5);
  await exec("update chatter_config set fan_name='Perfil de prueba'");
  await como(4);
  assert.equal(await n("select count(*)::int n from list_chatter_evaluators()"),1);
  assert.equal(await n("select count(*)::int n from chatter_sessions"),0);
  await assert.rejects(crear("delegada",2),/row-level security/);
  await assert.rejects(calificar("ajena",4),/no corresponde/);
  await assert.rejects(exec("insert into notifications(type) values ('chatter_evaluation')"),/row-level security/);
  await exec("update chatter_config set fan_name='No permitido'");
  assert.equal(await n("select count(*)::int n from chatter_config where fan_name='Perfil de prueba'"),1);
  await crear("propia",4);
  await calificar("propia",4);
  await assert.rejects(calificar("propia",4),/duplicate key/);
  await como(5);
  await calificar("ajena",5);
  await como(4);
  assert.equal(await n("select count(*)::int n from chatter_evaluations"),1);
  await como(3);
  assert.equal(await n("select count(*)::int n from chatter_evaluations"),2);
  await exec("reset role");
  const entregas = async (id: string) => (await db.query<{user_id:string}>(
     "select user_id from notifications where deep_link_url=$1 order by user_id",["/chatter-evaluator/history/"+id])).rows.map(r=>r.user_id);
  assert.deepEqual(await entregas("propia"),[1,2,3,4].map(u));
  assert.deepEqual(await entregas("ajena"),[1,2,3].map(u));
  assert.equal(await n("select count(*)::int n from chatter_sessions where status='ended' and ended_at is not null"),2);
  console.log("Correcto. Permisos, historial, transacción, repetición y destinatarios por práctica.");
} finally { await db.close(); }
