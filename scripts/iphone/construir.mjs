// Arma el paquete que viaja DENTRO de la app de iPhone y lo deja en movil/www.
// publico.json lleva solo valores públicos (los mismos que ya baja cualquier navegador
// al abrir app.maven-ai.me); nunca claves privadas.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = join(aqui, "../..");
const env = { ...process.env, ...JSON.parse(readFileSync(join(aqui, "publico.json"), "utf8")) };
for (const [cmd, args] of [
  ["npx", ["vite", "build", "-c", "vite.iphone.config.ts"]],
  ["node", ["scripts/iphone/verificarPaquete.mjs"]],
]) {
  const r = spawnSync(cmd, args, { cwd: raiz, env, stdio: "inherit" });
  if (r.status !== 0) process.exit(r.status ?? 1);
}
