// Prueba aislada, sin red. Solo identidades aleatorias en una base efímera.
import { PGlite } from "npm:@electric-sql/pglite@0.3.16";
import { strict as assert } from "node:assert";
import {
  asunto,
  dominioMaven,
  entrega,
  local,
  salida,
} from "../functions/maven-mail/reglas.ts";
import { formato } from "../functions/maven-mail/compatibilidad.ts";
const sql = await Deno.readTextFile(
  new URL(
    "../migrations/20261228160000_correo_propio_maven.sql",
    import.meta.url,
  ),
);
const db = new PGlite();
const [t, t2, a, b, c, x, y, z, event] = Array.from(
  { length: 9 },
  () => crypto.randomUUID(),
);
try {
  await db.exec(`
 create role anon; create role authenticated; create role service_role bypassrls;
 create schema auth; create table auth.users(id uuid primary key);
 create table tenants(id uuid primary key,active boolean default true);
 create table profiles(id uuid primary key,deleted_at timestamptz,permitted boolean default true);
 create table tenant_members(tenant_id uuid,user_id uuid);
 create function public.has_permission(uuid,text,text) returns boolean language sql as
 $$select permitted from public.profiles where id=$1 and $2='Correo'$$;
 insert into tenants(id) values ('${t}'),('${t2}');
 insert into auth.users values ('${a}'),('${b}'),('${c}');
 insert into profiles(id) select id from auth.users;
 insert into tenant_members values ('${t}','${a}'),('${t}','${b}'),('${t2}','${c}');
 grant select on profiles,tenant_members,tenants to service_role;`);
  await db.exec(sql);
  await db.exec(
    await Deno.readTextFile(
      new URL(
        "../migrations/20261229173021_correo_destinatarios_y_respuestas.sql",
        import.meta.url,
      ),
    ),
  );
  await db.exec(`set role service_role;
 insert into mm_boxes(id,tenant_id,domain,local_part,user_id,created_by) values
 ('${x}','${t}','maven-ai.me','demo.a','${a}','${a}'),
 ('${y}','${t}','maven-ai.me','demo.b','${b}','${a}'),
 ('${z}','${t2}','maven-ai.me','demo.c','${c}','${c}')`);
  const permitir = async (user: string) =>
    (await db.query<{ ok: boolean }>("select mm_recovery_permit($1,$2) as ok", [
      user,
      t,
    ])).rows[0].ok;
  assert.equal(await permitir(c), false);
  assert.equal(await permitir(a), true);
  assert.equal(await permitir(a), false);
  const send = (from = x, to = y, actor = a, id: string = event) =>
    db.query("select mm_internal($1,$2,$3,$4,$5,'Prueba','Hola')", [
      t,
      from,
      to,
      actor,
      id,
    ]);
  const meta = formato({
    html: "<strong>Hola</strong><script>alert(1)</script>",
    attachments: [{
      filename: "prueba.txt",
      contentBase64: "SG9sYQ==",
      contentType: "text/plain",
    }],
  });
  assert.ok(meta.html?.includes("Hola") && !meta.html.includes("<script"));
  await db.query(
    "select mm_internal($1,$2,$3,$4,$5,'Prueba','Hola',$6::jsonb)",
    [t, x, y, a, event, JSON.stringify(meta)],
  );
  const [received] = (await db.query<{ uid: number; html: string; f: string }>(
    "select uid,html,files->0->>'contentBase64' as f from mm_messages where box_id=$1",
    [y],
  )).rows;
  assert.equal(received.f, "SG9sYQ==");
  assert.equal(received.html, meta.html);
  const move = (
    folder: string,
    dest: string,
    actor = b,
    uids = [received.uid],
  ) =>
    db.query("select mm_bulk($1,$2,$3,$4,$5,'move',$6,null)", [
      t,
      y,
      actor,
      folder,
      uids,
      dest,
    ]);
  const unread = async () =>
    (await db.query("select folder,unread::int from mm_folders($1,$2,$3)", [
      t,
      y,
      b,
    ])).rows;
  await assert.rejects(move("INBOX", "Archive", a), /invalid/);
  await assert.rejects(
    move("INBOX", "Archive", b, [received.uid, 90001]),
    /missing/,
  );
  assert.deepEqual(await unread(), [{ folder: "INBOX", unread: 1 }]);
  await move("INBOX", "Archive");
  assert.deepEqual(await unread(), [{ folder: "Archive", unread: 1 }]);
  await move("Archive", "INBOX");
  assert.deepEqual(await unread(), [{ folder: "INBOX", unread: 1 }]);
  await send(y, x, b, crypto.randomUUID());
  await assert.rejects(send(), /duplicate key/);
  await assert.rejects(send(x, z, a, crypto.randomUUID()), /no rows/);
  await assert.rejects(send(x, y, b, crypto.randomUUID()), /no rows/);
  await db.exec(
    "reset role;update mm_boxes set enabled=false where local_part='demo.b'",
  );
  await assert.rejects(send(x, y, a, crypto.randomUUID()), /no rows/);
  await db.exec(
    `update mm_boxes set enabled=true; update profiles set permitted=false where id='${b}'`,
  );
  await assert.rejects(send(x, y, a, crypto.randomUUID()), /forbidden/);
  await db.exec(
    `update profiles set permitted=true,deleted_at=now() where id='${b}'`,
  );
  await assert.rejects(send(x, y, a, crypto.randomUUID()), /forbidden/);
  assert.equal((await db.query("select * from mm_messages")).rows.length, 4);
  for (const id of [x, y]) {
    assert.deepEqual(
      (await db.query(
        "select direction from mm_messages where box_id=$1 order by direction",
        [id],
      )).rows,
      [{ direction: "in" }, { direction: "out" }],
    );
  }
  for (const role of ["authenticated", "anon"]) {
    await db.exec("set role " + role);
    for (const table of ["mm_messages", "mm_boxes"]) {
      await assert.rejects(
        db.query("select * from " + table),
        /permission denied/,
      );
    }
    await assert.rejects(send(), /permission denied/);
    await db.exec("reset role");
  }
  const d = dominioMaven("maven-ai.me");
  assert.equal(entrega(["Demo.B@maven-ai.me"], d), "demo.b");
  assert.equal(entrega(["x@backstage.maven-ai.me"], d), null);
  assert.equal(entrega(["x@maven-ai.me", "y@maven-ai.me"], d), null);
  assert.throws(() => dominioMaven("team.maven-ai.me"));
  assert.throws(() => local("a@otro.test"));
  assert.throws(() => asunto("uno\r\nBcc: demo"));
  assert.equal(salida("a@maven-ai.me", d, []), "a");
  assert.throws(() => salida("x@example.org", d, []));
  assert.equal(salida("x@example.org", d, ["x@example.org"]), null);
  console.log(
    "OK: ida y vuelta, 4 copias, duplicados, titular, empresa, pausa, permiso, baja, acceso directo, dominio único y salida restringida.",
  );
} finally {
  await db.close();
}
