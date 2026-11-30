// node --test vistas.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { argumentosFfmpeg, crearFabricaDeVistas, rutaDeVista } from "./vistas.mjs";

test("la copia va al lado de los datos y cambia si cambia el archivo", () => {
  const a = rutaDeVista("/Volumes/NAS1/maven-drive", "agencia/id", 100);
  const b = rutaDeVista("/Volumes/NAS1/maven-drive", "agencia/id", 101);
  assert.match(a, /^\/Volumes\/NAS1\/maven-drive\/\.vistas\/[0-9a-f]{2}\/[0-9a-f]{64}\.mp4$/);
  assert.notEqual(a, b);
});

test("ffmpeg: 720 en el lado corto, nunca agranda, faststart y por hardware", () => {
  const args = argumentosFfmpeg("/o", "/d.mp4");
  const vf = args[args.indexOf("-vf") + 1];
  assert.match(vf, /min\(720,iw\)/);
  assert.match(vf, /min\(720,ih\)/);
  assert.ok(args.includes("+faststart"));
  assert.equal(args[args.indexOf("-c:v") + 1], "h264_videotoolbox");
  assert.equal(args.at(-1), "/d.mp4");
});

test("la fábrica hace una a la vez, no repite y prueba por software si falla el hardware", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vistas-"));
  const llamadas = [];
  const correr = (_bin, args, _o, cb) => {
    const cod = args[args.indexOf("-c:v") + 1];
    llamadas.push(cod);
    setTimeout(() => {
      if (cod === "h264_videotoolbox") return cb(new Error("no puede"));
      fs.writeFileSync(args.at(-1), "x");
      cb(null);
    }, 5);
  };
  const f = crearFabricaDeVistas({ correr });
  const destino = path.join(dir, "ab", "copia.mp4");
  assert.equal(f.pedir("/origen", destino), true);
  assert.equal(f.pedir("/origen", destino), false);
  await new Promise((r) => setTimeout(r, 60));
  assert.deepEqual(llamadas, ["h264_videotoolbox", "libx264"]);
  assert.ok(fs.existsSync(destino));
  assert.equal(f.pedir("/origen", destino), false);
});

test("una que falla no se reintenta enseguida", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vistas-"));
  let n = 0;
  const f = crearFabricaDeVistas({ correr: (_b, _a, _o, cb) => { n++; setTimeout(() => cb(new Error("x")), 1); } });
  const destino = path.join(dir, "cd", "mala.mp4");
  f.pedir("/o", destino);
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(f.pedir("/o", destino), false);
  assert.equal(n, 2);
});
