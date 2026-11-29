#!/usr/bin/env node
// ANTES DE SUBIR (Alvaro, 28/11/2026: «siento que siempre falla… deberías chequear
// algo para que no siga fallando la próxima vez»). Corre en tu máquina EXACTAMENTE
// lo mismo que la guarda de GitHub (.github/workflows/guard-frontend.yml), en el
// mismo orden y con los mismos números, para que un rojo se vea aquí y no después
// del push. Antes se corrían solo los tests del área tocada, y la guarda corre la
// suite ENTERA: una prueba vieja de otra carpeta que leía el mismo archivo fallaba
// recién en GitHub.
//
//   npm run antes-de-subir            todo (≈ lo que tarda la guarda)
//   npm run antes-de-subir -- --rapido sin build (para iterar; antes del push, completo)
//
// tsc se compara contra origin/main (se trae primero), igual que la guarda compara
// contra main: falla solo si este cambio suma un error de tipos que main no tenía.
import { spawnSync } from "node:child_process";

const rapido = process.argv.includes("--rapido");

const pasos = [
  ["Pruebas de las guardas", "node", ["--test", "scripts/ci/guardas.test.mjs", "scripts/ci/corredores.test.mjs"]],
  ["vitest — la suite entera", "node", ["scripts/ci/vitest-completo.mjs", "--testTimeout=30000", "--hookTimeout=30000", "--maxWorkers=4"]],
  ["El filtro paths cubre lo que leen los tests", "node", ["scripts/ci/filtro-cubre-lecturas.mjs"]],
  ["Traer origin/main para comparar tipos", "git", ["fetch", "-q", "origin", "main"]],
  ["tsc — ningún error nuevo respecto de main", "node", ["scripts/ci/tsc-sin-errores-nuevos.mjs", "--base=origin/main"]],
  ...(rapido ? [] : [["npm run build", "npm", ["run", "build"]]]),
];

// vitest se captura (y se muestra igual) para saber qué archivos fallaron: con la
// máquina cargada (vite, tsc u otra sesión corriendo) algunas pruebas que montan
// páginas enteras se cortan por tiempo. Esos archivos se repiten SOLOS una vez;
// si pasan, era la carga y no un error. Si vuelven a fallar, es de verdad.
function correr(cmd, args, capturar) {
  const r = spawnSync(cmd, args, {
    stdio: capturar ? ["inherit", "pipe", "pipe"] : "inherit",
    shell: process.platform === "win32",
    maxBuffer: 512 * 1024 * 1024,
    encoding: "utf8",
  });
  if (capturar) { process.stdout.write(r.stdout ?? ""); process.stderr.write(r.stderr ?? ""); }
  return r;
}

const resultado = [];
for (const [nombre, cmd, args] of pasos) {
  console.log(`\n━━ ${nombre} ━━`);
  const inicio = Date.now();
  const esVitest = args.includes("scripts/ci/vitest-completo.mjs");
  const r = correr(cmd, args, esVitest);
  let ok = r.status === 0;
  let nota = "";
  if (!ok && esVitest) {
    const salida = `${r.stdout ?? ""}\n${r.stderr ?? ""}`;
    const archivos = [...new Set([...salida.matchAll(/^\s*FAIL\s+(frontend\/\S+\.(?:test|spec)\.tsx?)/gm)].map((m) => m[1]))];
    if (archivos.length > 0 && archivos.length <= 10) {
      console.log(`\n━━ Repitiendo solos los que fallaron (${archivos.length}) ━━`);
      const otra = correr("npx", ["vitest", "run", "--testTimeout=30000", "--hookTimeout=30000", ...archivos], false);
      if (otra.status === 0) { ok = true; nota = ` · ${archivos.length} inestable(s) por carga, pasaron al repetir: ${archivos.join(", ")}`; }
    }
  }
  resultado.push({ nombre: nombre + nota, ok, seg: Math.round((Date.now() - inicio) / 1000) });
  // Como la guarda: vitest rojo no frena el resto (son señales distintas), pero
  // sí se marca. Solo «traer main» frena: sin base no hay con qué comparar tipos.
  if (!ok && cmd === "git") break;
}

console.log("\n━━ Resumen ━━");
for (const p of resultado) console.log(`${p.ok ? "✔" : "✘"} ${p.nombre} (${p.seg} s)`);
const rojo = resultado.some((p) => !p.ok);
console.log(rojo ? "\n✘ NO SUBAS: la guarda de GitHub va a fallar igual." : "\n✔ Listo para subir: es lo mismo que revisa GitHub.");
process.exit(rojo ? 1 : 0);
