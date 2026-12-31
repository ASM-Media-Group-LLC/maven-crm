// Prueba con datos inventados en memoria. Nunca notifica ni abre una sesión real.
import { PGlite } from "npm:@electric-sql/pglite@0.3";
import { strict as assert } from "node:assert";
const db = new PGlite();
const sql = (s: string) => db.exec(s);
const valor = async (s: string) => (await db.query<{v:number}>(s)).rows[0].v;
const migrar = async (ruta: string) => await sql(await Deno.readTextFile(new URL("../migrations/"+ruta+".sql",import.meta.url)));
try {
  await sql(`
    set timezone='America/Bogota';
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
      language sql as $$select date_trunc('day',$2),date_trunc('day',$2)+interval '1 day'$$;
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
  await sql(`
    alter table cfg add column jefe uuid default gen_random_uuid();
    insert into tenant_members select jefe,t from cfg;
    create table tenants as select t id,'Kash Agency'::text as name from cfg;
    create table equipos_a_cargo as select jefe user_id from cfg;
    create table argos_contexto(tenant_id uuid primary key,descripcion text,es_trabajo text,fuera_de_lugar text,aviso_solo_jefes_en_turno boolean);
    create table argos_situaciones(tipo text primary key,umbral_min int,mensaje text,orden int);
    create table argos_voz(id int primary key);
    alter table profiles add column full_name text default 'Prueba';
    alter table monitor_config add column argos_umbral_huella int default 24;
    alter table turno_pausas add column inicio timestamptz;
    alter table cowork_breaks add column started_at timestamptz;
    alter table monitor_capturas add column id uuid default gen_random_uuid(), add column path text,
      add column en_nas boolean, add column nas_path text, add column veredicto text default 'señal',
      add column juzgada_por text default 'argos', add column analizado boolean default true,
      add column fuera_de_lugar boolean default true, add column perdonado boolean default false, add column huella text;
    create table argos_nudges(id uuid primary key default gen_random_uuid(), user_id uuid,tipo text,
      frases text[],avisado_at timestamptz default now(), cerrado_at timestamptz,escalado_at timestamptz);
    create table argos_reportes(user_id uuid,tipo text,created_at timestamptz default now());
    create table notifications(user_id uuid,type text,title text,message text,reference_id uuid,reference_type text,
      module_origin text, priority text,status text,visibility_scope text,deep_link_url text);
    create table argos_casos(user_id uuid,dia date,resumen jsonb,gravedad int,foto_path text,veredicto text,
      updated_at timestamptz default now(),unique(user_id,dia));
    create function auth.uid() returns uuid language sql as $$select u from cfg$$;
    create function current_tenant_id() returns uuid language sql as $$select t from cfg$$;
    create function es_admin_o_dueno(uuid) returns boolean language sql as $$select false$$;
    create function es_dueno(uuid) returns boolean language sql as $$select false$$;
    create function argos_usa_turnos() returns boolean language sql as $$select true$$;
    create function argos_mi_turno() returns boolean language sql as $$select activo_por_turno from monitor_config$$;
    create function exige_camara(uuid) returns boolean language sql as $$select true$$;
    create function destinatarios_de_aviso(uuid) returns table(user_id uuid) language sql as
      $$select jefe from cfg union all select jefe from cfg union all select gen_random_uuid()$$;
    create function argos_puede_ver_foto(uuid,uuid) returns boolean language sql as $$select true$$;
    create function puede_vigilar_a(uuid,uuid) returns boolean language sql as $$select true$$;
    create function tiene_funcion(uuid,text) returns boolean language sql as $$select true$$;
    create function argos_equipo_informe(uuid,date,date,boolean) returns table(user_id uuid)
      language sql as $$select u from cfg$$;
  `);
  const migracion="20261231044200_argos_restaurar_reglas";
  await migrar(migracion);
  await sql("update argos_contexto set descripcion='propia'");
  await migrar(migracion);
  assert.equal(await valor("select count(*)::int v from argos_contexto where descripcion='propia'"),1);
  assert.equal(await valor("select count(*)::int v from argos_situaciones"),4);
  const cantidad=()=>valor("select count(*)::int v from notifications");
  const aviso=()=>sql("select argos_reportarme('sin_pantalla')");
  const abrir=()=>sql("insert into argos_nudges(user_id,tipo,frases) select u,'sin_pantalla',array['uno','dos'] from cfg");
  const sumar=()=>sql("update argos_nudges set frases=array_append(frases,'mensaje') where cerrado_at is null");
  await abrir();
  await aviso();
  assert.equal(await cantidad(),0);
  await sumar();
  assert.equal(await cantidad(),1);
  await aviso();
  await sumar();
  await aviso();
  assert.equal(await cantidad(),1);
  await sql("update argos_nudges set cerrado_at=now()");
  await abrir();
  await sumar();
  assert.equal(await cantidad(),1);
  await sql("insert into llamada_maven_latido select u,now() from cfg");
  await aviso();
  assert.equal(await cantidad(),1);
  await sql("truncate llamada_maven_latido");
  await aviso();
  assert.equal(await cantidad(),2);
  assert.equal(await valor("select count(*)::int v from argos_reportes"),2);

  const revisar=()=>valor("select argos_revision_turnos() v");
  const distintas=()=>valor("select count(*)::int v from argos_evidencias_turno()");
  await sql(`
    update turno_marcas set inicio=now()-interval '36 hours';
    insert into monitor_capturas(user_id,tipo,created_at,path,huella,juzgada_por)
      select u,'pantalla',now(),u::text||'/dia/pantalla/'||n,h,j from cfg cross join
        (values (1,repeat('0',64),'argos'),(2,repeat('0',64),'argos'),(3,repeat('f',64),'argos'),
          (4,repeat('a',64),'ia_chica'), (5,repeat('0',58)||'ffffff','argos'),
          (6,null,'argos'),(7,repeat('a',64),'filtro_igual')) datos(n,h,j);
    insert into monitor_capturas(user_id,tipo,created_at,path,huella)
      select u,'pantalla',now()-interval '1 day',u::text||'/otra/pantalla/8',repeat('b',64) from cfg;
  `);
  assert.equal(await distintas(),3); // 2 de hoy y una de otro turno
  assert.equal(await revisar(),0);
  await sql("update monitor_capturas set juzgada_por='argos' where juzgada_por='ia_chica'");
  await sql("insert into turno_pausas select u,null,now()-interval '60 seconds' from cfg");
  assert.equal(await revisar(),0);
  await sql("truncate turno_pausas; update monitor_config set activo_por_turno=false");
  assert.equal(await revisar(),0);
  await sql("update monitor_config set activo_por_turno=true");
  assert.equal(await revisar(),1);
  assert.equal(await revisar(),0);
  assert.equal(await valor("select (resumen->>'fotos_malas')::int v from argos_casos"),3);
  await sql("update argos_casos set veredicto='justificado';update monitor_capturas set huella=repeat('a',64) where huella is null");
  assert.equal(await revisar(),0);
  await sql("update argos_casos set veredicto=null, dia=(now() at time zone 'America/Bogota')::date-1");
  assert.equal(await valor("select pendientes v from argos_casos_bloqueo()"),0);
  await sql("update argos_casos set dia=(now() at time zone 'America/Bogota')::date-1,resumen='{}'");
  assert.equal(await valor("select pendientes v from argos_casos_bloqueo()"),1);
  assert.equal(await valor("select count(*)::int v from argos_actividad_informe(current_date) where jsonb_array_length(senales)=6"),1);
  await sql("update monitor_capturas set juzgada_por='ia_chica' where path like '%/4'");
  assert.equal(await valor("select count(*)::int v from argos_actividad_informe(current_date) where jsonb_array_length(senales)=5"),1);
  // Con la nueva versión, ni siquiera una entrada que quedó abierta ayer
  // autoriza el turno actual. No se inventa una salida ni se toca la nómina.
  await sql(`
    create function minutos_antes_de(uuid) returns int language sql as $$select 15$$;
    update argos_nudges set cerrado_at=now();
    update turno_marcas set inicio=date_trunc('day',now())-interval '16 minutes';
    create or replace function turno_en_curso(uuid,timestamptz) returns table(inicio timestamptz,fin timestamptz)
      language sql as $$select date_trunc('day',$2),date_trunc('day',$2)+interval '1 day'$$;
  `);
  const nueva = "20261231143234_argos_cobertura_y_avisos_confirmados";
  await migrar(nueva);
  await migrar(nueva);
  const permitido=()=>valor("select argos_mi_turno()::int v");
  assert.equal(await permitido(),0);
  assert.equal(await distintas(),0);
  await abrir();
  assert.equal(await valor("select count(*)::int v from argos_nudges where cerrado_at is null"),0);
  await sql("update turno_marcas set inicio=date_trunc('day',now())-interval '15 minutes'");
  assert.equal(await permitido(),1);
  assert.equal(await distintas(),3);
  await sql("insert into cowork_breaks select u,null,now() from cfg");
  assert.equal(await permitido(),0);
  await sql("truncate cowork_breaks; insert into llamada_maven_latido select u,now() from cfg");
  assert.equal(await permitido(),0);
  await sql("truncate llamada_maven_latido; update posiciones_borrador set nombre='HHRR'");
  assert.equal(await permitido(),0);
  await abrir();
  assert.equal(await valor("select count(*)::int v from argos_nudges where cerrado_at is null"),0);
  await sql("update posiciones_borrador set nombre='Chatter Supervisor'");
  assert.equal(await permitido(),1);
  await abrir();
  await sumar();
  await aviso();
  assert.equal(await cantidad(),2);
  assert.equal(await valor("select count(*)::int v from argos_nudges where cerrado_at is null and escalado_at is not null"),0);
  await sql("insert into profiles(id) select jefe from cfg; insert into personas_borrador_marcas select jefe,true from cfg");
  await aviso();
  assert.equal(await cantidad(),2);
  await sql("truncate personas_borrador_marcas");
  await aviso();
  await aviso();
  assert.equal(await cantidad(),3);
  assert.equal(await valor("select count(*)::int v from argos_reportes"),3);
  assert.equal(await valor("select count(*)::int v from turno_marcas where fin is null"),1);
  console.log("OK · entrada vigente, pausas, llamadas, puesto y confirmación de entrega sin duplicados.");
  await sql("update posiciones_borrador set tenant_id=gen_random_uuid()");
  assert.equal(await distintas(),0);
  console.log("OK · dos órdenes de aviso, reintentos, destinatarios, turnos, similitud, pausas y revisión sin bloqueo.");
} finally {
  await db.close();
}
