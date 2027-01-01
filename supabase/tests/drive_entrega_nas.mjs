// node --test supabase/tests/drive_entrega_nas.mjs
// Ejecuta el mismo receptor y el trabajador con el servidor del NAS sobre
// discos temporales. Las respuestas de la base y de Storage se simulan.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { runInNewContext } from "node:vm";
import { build } from "esbuild";
import { crearServidor } from "../../infra/nas-drive/server.mjs";
import { firmar } from "../../infra/nas-drive/firma.mjs";

async function cargar(slug, admin, envio, env = {}) {
  const dir = dirname(fileURLToPath(new URL("../functions/" + slug + "/index.ts", import.meta.url)));
  const fuente = await readFile(join(dir, "index.ts"), "utf8");
  const compilado = await build({
    stdin: { contents: fuente + (slug === "drive-aporte-nas" ? "\nexport { procesar };" : ""),
      loader: "ts", resolveDir: dir }, format: "cjs", platform: "node",
    bundle: true, external: ["jsr:*"], write: false,
  });
  let recibir;
  const module = { exports: {} };
  runInNewContext(compilado.outputFiles[0].text, {
    module, require: () => ({ createClient: () => admin }),
    Deno: { env: { get: k => env[k] }, serve: f => { recibir = f; } },
    crypto, fetch: envio, console, TextEncoder, TextDecoder, Request, Response,
    AbortSignal, Headers, btoa, atob, Uint8Array,
  });
  return { recibir, procesar: module.exports.procesar };
}

test("el enlace de recepción no revela el contenido ni se convierte en uno personal", async () => {
  const token = randomUUID();
  let vigente = true;
  const admin = {
    rpc: async (nombre) => {
      assert.equal(nombre, "drive_recepcion_vigente");
      return { data: vigente };
    },
    from: tabla => ({
      select() { return this; }, eq() { return this; }, update() { return this; },
      then(fn) { return Promise.resolve().then(fn); },
      maybeSingle: async () => ({ data: tabla === "drive_upload_links"
        ? { token, tipo: "invitado", activo: true, item_id: randomUUID() }
        : { nombre: "carpeta" } }),
    }),
    storage: { from: () => ({ createSignedUploadUrl: async path => ({ data: { path } }) }) },
  };
  const { recibir } = await cargar("drive-aporte", admin, () => assert.fail("sin peticiones externas"));
  const pedir = action => recibir(new Request("http://localhost", { method: "POST", body: JSON.stringify({ token, action }) }));
  const info = await (await pedir("info")).json();
  assert.deepEqual(info.permisos, { subir: true, ver: false, compartir: false, organizar: false });
  assert.equal(info.carpeta_id, null);
  assert.equal((await pedir("iniciar")).status, 200);
  for (const accion of ["listar", "abrir", "bajar_carpeta", "crear_link", "borrar", "mover", "comentar"]) {
    assert.equal((await pedir(accion)).status, 403, accion);
  }
  vigente = false;
  assert.equal((await pedir("iniciar")).status, 403);
});

test("video cortado y base no disponible tras el recibo: reanuda, conserva bytes y confirma una vez", async t => {
  const dir = await mkdtemp(join(tmpdir(), "maven-entrega-"));
  const secreto = randomUUID();
  const srv = crearServidor({ secreto, raices: [join(dir, "a"), join(dir, "b")], origenes: [] });
  await new Promise(resolve => srv.listen(0, "127.0.0.1", resolve));
  t.after(async () => { srv.close(); await rm(dir, { recursive: true, force: true }); });
  const nas = "http://127.0.0.1:" + srv.address().port;
  const parte = 32 * 1024 ** 2;
  const bytes = Buffer.concat([Buffer.alloc(parte, 7), Buffer.from("fin de video")]);
  const a = { id: randomUUID(), token: randomUUID(), item_id: randomUUID(), tenant_id: randomUUID(),
    nas_item_id: randomUUID(), nas_up: randomUUID(), nas_parte: 0, size: bytes.length,
    storage_path: "prueba", nombre_archivo: "sintetico.mov", en_nas: false };
  let fallarFicha = true, retiradas = 0, cortes = 0;
  const rangos = [];
  const admin = {
    storage: { from: () => ({
      createSignedUrl: async () => ({ data: { signedUrl: "local:objeto" } }),
      remove: async () => { assert.ok(a.en_nas); retiradas++; },
    }) },
    from: tabla => ({
      update(patch) { this.patch = patch; return this; }, eq() { return this; }, select() { return this; },
      single() { return fallarFicha ? { error: true } : { data: { id: a.nas_item_id } }; },
      maybeSingle() { Object.assign(a, this.patch); return { data: { id: a.id } }; },
      then(resolve) { if (tabla === "drive_aportes") Object.assign(a, this.patch); resolve({}); },
    }),
  };
  const envio = async (url, opciones) => {
    if (url === "local:objeto") {
      const [inicio, fin] = opciones.headers.Range.slice(6).split("-").map(Number);
      rangos.push(inicio);
      if (inicio === parte && cortes++ === 0) throw new Error("corte simulado");
      return new Response(bytes.subarray(inicio, fin + 1), { status: 206 });
    }
    assert.ok(url.startsWith(nas + "/o?"));
    return fetch(url, opciones);
  };
  const { procesar } = await cargar("drive-aporte-nas", admin, envio, { DRIVE_NAS_URL: nas, DRIVE_SECRETO: secreto });
  const avisos = [], errores = [];
  const ronda = () => procesar(admin, { ...a }, errores, avisos, 16);
  await ronda();
  assert.match(errores.pop(), /corte simulado/);
  assert.equal(a.nas_parte, 1);
  assert.equal(retiradas, 0);
  await ronda();
  assert.match(errores.pop(), /ficha pendiente/);
  assert.equal(a.nas_parte, 2);
  assert.equal(retiradas, 0);
  assert.equal(avisos.length, 0);
  fallarFicha = false;
  await ronda();
  assert.deepEqual(errores, []);
  assert.equal(retiradas, 1);
  assert.equal(avisos.length, 1);
  assert.deepEqual(rangos, [0, parte, parte]);
  const permiso = firmar(secreto, { op: "get", k: a.tenant_id + "/" + a.nas_item_id, e: Math.floor(Date.now()/1000) + 30 });
  const recibido = await fetch(nas + "/o?t=" + permiso);
  assert.equal(recibido.status, 200);
  assert.ok(bytes.equals(Buffer.from(await recibido.arrayBuffer())));
});
