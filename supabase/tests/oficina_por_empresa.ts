// Aislado. Permisos de documentos y enlaces compartidos con dos empresas.
import { PGlite } from "npm:@electric-sql/pglite@0.3";
import { strict as assert } from "node:assert";
const db = new PGlite();
const sql = (q: string) => db.exec(q);
const me = "00000000-0000-4000-8000-000000000001";
const peer = "00000000-0000-4000-8000-000000000002";
const other = "00000000-0000-4000-8000-000000000003";
try {
  await sql(`
    create role authenticated;
    create role anon;
    create role service_role;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$select '${me}'::uuid$$;
    create table tenant_members(user_id uuid unique,tenant_id int);
    insert into tenant_members values ('${me}',1), ('${peer}',1), ('${other}',2);
    create table profiles(id uuid,deleted_at timestamptz);
    insert into profiles select user_id, null from tenant_members;
    create table documents(id uuid default gen_random_uuid(), owner_id uuid, title text, visibility text, updated_by uuid,
      storage_key text, folder text, deleted_at timestamptz, extension text);
    create table document_versions(document_id uuid,version integer,storage_key text,size_bytes bigint,saved_by uuid);
    create table document_shares(document_id uuid,user_id uuid,puede_editar boolean);
    insert into documents(owner_id,visibility) values ('${me}','privado'),('${peer}','equipo'),('${other}','equipo');
    update documents set id=owner_id;
    alter table documents enable row level security;
    alter table document_shares enable row level security;
    grant all on documents,document_shares to authenticated;

    create policy anterior on documents to authenticated using(true) with check(true);
    create policy anterior on document_shares to authenticated using(true) with check(true);
  `);
  await sql(await Deno.readTextFile(new URL(
    "../migrations/20270101213000_oficina_por_empresa_y_audio.sql", import.meta.url,
  )));
  const ids = async () => (await db.query("select id from documents order by id")).rows;
  await sql("set role authenticated");
  assert.deepEqual(await ids(), [{id:me},{id:peer}]);
  await sql(`update documents set title='Nuevo' where id='${me}';
    insert into documents(owner_id,title,extension) values ('${me}','Hoja','xlsx');
    insert into document_shares(document_id,user_id) values ('${me}','${peer}')`);
  await assert.rejects(sql(`insert into document_shares(document_id,user_id) values ('${me}','${other}')`),/row-level security/);
  await assert.rejects(sql(`insert into document_shares(document_id,user_id) values ('${other}','${me}')`),/row-level security/);
  await assert.rejects(sql("update documents set storage_key='otra'"),/permission denied/);
  await assert.rejects(sql("insert into documents(storage_key) values ('otra')"),/permission denied/);
  await sql(`reset role; update profiles set deleted_at=now() where id='${me}'; set role authenticated;`);
  assert.deepEqual(await ids(), []);
  await sql(`reset role;
    alter table documents add column version integer default 1, add column size_bytes bigint;
    update profiles set deleted_at=null;
    update documents set storage_key='original',extension='xlsx' where id='${me}';`);
  await sql(await Deno.readTextFile(new URL(
    "../migrations/20270101213500_oficina_publicar_version.sql", import.meta.url,
  )));
  const publicar = (actor:string) => sql(`select oficina_publicar_version('${me}','${actor}',1,'documentos/${me}/v2-${peer}.xlsx',24)`);
  await sql("set role authenticated");
  await assert.rejects(publicar(me), /permission denied/);
  await sql("reset role;set role service_role");
  await assert.rejects(publicar(peer), /Permiso/);
  await assert.rejects(publicar(other), /Permiso/);
  await publicar(me);
  await assert.rejects(publicar(me), /Versión/);
  await sql("reset role");
  assert.deepEqual((await db.query("select storage_key,version from document_versions")).rows, [{storage_key:"original",version:1}]);
  console.log("OK · edición, misma empresa, destino de invitaciones, rutas protegidas y baja.");
} finally {
  await db.close();
}
