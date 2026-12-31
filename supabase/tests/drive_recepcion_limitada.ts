// Base efímera: sin cuentas del equipo, sin tráfico, sin entregas ni avisos reales.
import { PGlite } from "npm:@electric-sql/pglite@0.3";
import { strict as assert } from "node:assert";
const db = new PGlite();
const sql = (q: string) => db.exec(q);
const first = async (q:string) => (await db.query<{v:unknown}>(q)).rows[0].v;
const migracion = (file:string) => Deno.readTextFile(new URL("../migrations/"+file+".sql", import.meta.url));
try {
  await sql(`
    create role anon;create role authenticated;create role service_role;
    create schema auth;create schema net;create schema storage;
    create table storage.objects(bucket_id text,name text,metadata jsonb);
    create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds int)
      returns bigint language sql as $$select 42::bigint$$;
    create table cfg as select gen_random_uuid() as usuario, gen_random_uuid() as empresa,
      gen_random_uuid() unidad, gen_random_uuid() raiz, gen_random_uuid() carpeta, gen_random_uuid() otra,
      gen_random_uuid() segundo;
    create function auth.uid() returns uuid language sql as $$select usuario from cfg$$;
    create function current_tenant_id() returns uuid language sql as $$select empresa from cfg$$;
    create function es_dueno(uuid) returns bool language sql as $$select false$$;
    create function es_admin_o_dueno(uuid) returns bool language sql as $$select false$$;
    create function posicion_decision(uuid,text) returns bool language sql as $$select true$$;
    create function puede_dar_links_subida(uuid) returns bool language sql as $$select true$$;
    create function drive_acceso_total_ids() returns setof uuid language sql as $$select null::uuid where false$$;
    create function drive_mi_rol(uuid) returns text language sql as $$select 'editor'::text$$;
    create table profiles(id uuid primary key,full_name text,deleted_at timestamptz);
    create table tenant_members(user_id uuid,tenant_id uuid);
    create table drive_unidades(item_id uuid primary key,tenant_id uuid);
    create table drive_items(id uuid primary key,unidad_id uuid,parent_id uuid,tenant_id uuid,tipo text,
      trashed_at timestamptz,nombre text,owner_id uuid,mime text,size bigint,storage_key text,estado text,
      tanda_id uuid,subido_por_link text);
    create table drive_shares(item_id uuid,user_id uuid,rol text);
    create table drive_compartido_agencia(item_id uuid);
    create table creadora_carpetas(item_id uuid);
    create table drive_carpeta_creadora(item_id uuid,creator_id uuid);
    create table drive_upload_links(item_id uuid,tenant_id uuid,created_by uuid,nombre text,
      tipo text default 'subir',activo bool default true,token text default gen_random_uuid()::text,
      prueba bool default false,padre_token text,creator_id uuid,vence_at timestamptz,created_at timestamptz default now());
    create table drive_aportes(token text,item_id uuid,tenant_id uuid,nombre_archivo text,
      storage_path text,size bigint,quien text,nas_item_id uuid,nas_up text,nas_parte int,
      en_nas bool default false,created_at timestamptz);
    insert into profiles(id) select usuario from cfg union all select segundo from cfg;
    insert into tenant_members select id, empresa from profiles,cfg;
    insert into drive_shares select unidad,id,'editor' from profiles,cfg;
    insert into drive_unidades select unidad,empresa from cfg;
    insert into drive_items(id,unidad_id,parent_id,tenant_id,tipo)
      select unidad,unidad,null::uuid,empresa,'carpeta' from cfg union all
      select raiz,unidad,unidad,empresa,'carpeta' from cfg union all
      select carpeta,unidad,raiz,empresa,'carpeta' from cfg union all
      select otra,unidad,unidad,empresa,'carpeta' from cfg;
    insert into drive_carpeta_creadora select carpeta,gen_random_uuid() from cfg;
    insert into drive_upload_links(item_id,tenant_id,created_by,tipo) select carpeta,empresa,usuario,'personal' from cfg;
  `);
  const antes=await migracion("20261111000000_carpeta_de_la_creadora");
  const dentro=antes.slice(antes.indexOf("create or replace function public.drive_dentro_de(")).split("$$;")[0];
  await sql(dentro+"$$;");
  await sql(await migracion("20261230234010_drive_unidades_edicion_limitada"));
  await sql("update drive_unidades set edicion_limitada=true");
  await sql(await migracion("20261231160720_drive_solo_recibir_en_unidades_limitadas"));
  await sql(await migracion("20261231160722_drive_reanudar_aportes_nas"));
  const link="select link_subida_de_carpeta(carpeta) v from cfg";
  const denegado=(q:string)=>assert.rejects(()=>sql(q),{code:"42501"});
  await denegado(link);
  await sql("insert into private.drive_recepcion select empresa,unidad,raiz,id from profiles,cfg");
  const token=await first(link);
  assert.ok(token);
  assert.equal(await first("select tipo v from drive_upload_links where tipo!='personal'"),"invitado");
  await sql("update cfg set usuario=segundo,segundo=usuario");
  assert.equal(await first(link),token);
  assert.equal(await first("select count(*)::int v from drive_upload_links where tipo='invitado'"),1);
  await denegado("select link_subida_de_carpeta(otra) from cfg");
  await denegado("select link_subida_de_carpeta(unidad) from cfg");
  await denegado("insert into drive_shares select carpeta,usuario,'lector' from cfg");
  await denegado("update drive_items set trashed_at=now()");
  await denegado("update drive_items set parent_id=null");
  await denegado("insert into drive_upload_links(item_id,tenant_id,created_by,tipo) select carpeta,empresa,usuario,'ver' from cfg");
  await denegado("update drive_upload_links set item_id=(select otra from cfg)");
  await sql("update cfg set empresa=gen_random_uuid()");
  await denegado(link);
  await sql("update cfg set empresa=(select tenant_id from drive_unidades)");
  assert.equal(await first("select private.drive_despertar_nas('aaaaaaaaaaaaaaaaaaaa') v"),null);
  const confirmar="select drive_encolar_aporte(token,token||'/prueba',3,carpeta,carpeta,'prueba','text/plain',null,null) v from cfg,drive_upload_links where tipo='invitado'";
  await sql("insert into storage.objects select 'drive-aportes',token||'/prueba','{\"size\":2}'::jsonb from drive_upload_links where tipo='invitado'");
  await assert.rejects(()=>first(confirmar),{code:"22023"});
  await sql("update storage.objects set metadata='{\"size\":3}'::jsonb");
  assert.ok(await first(confirmar));
  assert.equal(await first(confirmar),null);
  assert.equal(await first("select count(*)::int v from drive_items where tipo='archivo'"),1);
  assert.equal(await first("select count(*)::int v from drive_aportes"),1);
  assert.equal(await first("select private.drive_despertar_nas('aaaaaaaaaaaaaaaaaaaa')::int v"),42);
  const pase=await first("select pase v from private.drive_pases_nas");
  const usar="select drive_consumir_pase_nas('"+pase+"') v";
  assert.equal(await first(usar),true);
  assert.equal(await first(usar),false);
  await sql("update drive_shares set rol='lector' where false; delete from private.drive_recepcion");
  assert.equal(await first("select drive_recepcion_vigente(token) v from drive_upload_links where tipo='invitado'"),false);
  await denegado(link);
  console.log("OK: autorización, dos editores, enlace único, carpeta con personal, aislamiento, restricciones, reanudación, tamaño y revocación");
} finally { await db.close(); }
