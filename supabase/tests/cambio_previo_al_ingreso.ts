// Base efímera, sin cuentas, credenciales ni mensajes reales.
import { PGlite } from "npm:@electric-sql/pglite@0.3.16";
import { strict as assert } from "node:assert";

const db = new PGlite();
try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users (id int primary key, encrypted_password text,
      raw_app_meta_data jsonb, last_sign_in_at timestamptz);
    insert into auth.users values (1,'a','{"cambio_inicial":true,"otro":1}',null),
      (2,'b','{"otro":2}',null);
  `);
  for (
    const file of [
      "20261228231800_clave_inicial_maven.sql",
      "20261229045000_preservar_cambio_antes_de_ingresar.sql",
    ]
  ) {
    await db.exec(
      await Deno.readTextFile(
        new URL("../migrations/" + file, import.meta.url),
      ),
    );
  }
  const estado = async () =>
    (await db.query(
      "select raw_app_meta_data as meta from auth.users order by id",
    )).rows.map((r) => r.meta);
  const antes = [{ cambio_inicial: true, otro: 1 }, { otro: 2 }];
  await db.exec("update auth.users set encrypted_password='c'");
  assert.deepEqual(await estado(), antes);
  await db.exec("update auth.users set encrypted_password='d' where id=1");
  assert.deepEqual(await estado(), antes);
  await db.exec("update auth.users set last_sign_in_at=now() where id=1");
  assert.deepEqual(await estado(), antes);
  await db.exec(
    "update auth.users set encrypted_password=encrypted_password where id=1",
  );
  assert.deepEqual(await estado(), antes);
  await db.exec("update auth.users set encrypted_password='e' where id=1");
  assert.deepEqual(await estado(), [{ otro: 1 }, { otro: 2 }]);
  console.log(
    "OK: 5 comprobaciones de temporal, primer ingreso, cambio y cuentas sin marca.",
  );
} finally {
  await db.close();
}
