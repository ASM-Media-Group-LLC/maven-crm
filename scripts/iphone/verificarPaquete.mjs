// LA GUARDA DE APPLE (guía 2.5.19, 16/12/2026): el paquete del iPhone no puede llevar
// ningún módulo de la web que la ficha de la tienda no nombra. Revisa dos cosas del
// paquete ya armado: qué archivos fuente entraron y qué palabras quedaron en el código.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const aqui = dirname(fileURLToPath(import.meta.url));
const www = join(aqui, "../../movil/www");
const fallas = [];

// La app lleva sus pantallas adentro: nunca vuelve a abrir una página de afuera.
const capacitor = JSON.parse(readFileSync(join(aqui, "../../movil/capacitor.config.json"), "utf8"));
if (capacitor.server || capacitor.webDir !== "www") fallas.push("capacitor.config.json: la app abriría una página de afuera");
// Si un archivo de la web cambia de nombre, su reemplazo dejaría de aplicarse en silencio.
for (const par of Object.entries(JSON.parse(readFileSync(join(aqui, "reemplazos.json"), "utf8"))))
  for (const f of par) if (!existsSync(join(aqui, "../../frontend/src", f))) fallas.push(`reemplazos.json: no existe ${f}`);

const ARCHIVO_PROHIBIDO = /^(pages|components|hooks|lib)\/.*(closer|leadgen|creadores|promolog|finanz|scouter|telegram|whatsapp|vigilan|parrilla|personalizad|tickets|agency|planilla|nomina|expediente|monitor(camara|faltas|ia)|facewatch|facenudge|incognito|clari)|^pages\/(hr|contactos|chatter-evaluator|admin|inbox|ventas|portal|plataforma)\//i;
// Piezas sueltas que viven en la carpeta de un módulo pero son del chat o de Cowork.
const PERMITIDOS = new Set([
  "pages/chatter-evaluator/workspace/EmojiBar.tsx",
  "pages/inbox/GifPicker.tsx",
  "pages/inbox/StickerPicker.tsx",
  "pages/admin/coworkVsHubstaff/useCoworkVsHubstaff.ts", // solo la fecha del día
  "components/correo/etiquetas/ColorPersonalizadoDialog.tsx", // un color de etiqueta
]);
const inventario = Object.keys(JSON.parse(readFileSync(join(aqui, ".inventario.json"), "utf8")));
for (const f of inventario) if (ARCHIVO_PROHIBIDO.test(f) && !PERMITIDOS.has(f)) fallas.push(`archivo: ${f}`);

const PALABRAS = /LeadGen|\bClosers\b|"\/(hr|closers|leadgen|creadores|contactos|finanzas|chatters|whatsapp|telegram|tickets|promolog|scouter|vigilancia|plataforma|admin|inbox)[/"?]|Hubstaff|Scouter|Promolog|OnlyFans|Argos|RRHH|\bchatters?\b(?=[ .",])|incógnit[oa] —|Incognito mode/g;
for (const f of readdirSync(join(www, "assets")).filter((n) => n.endsWith(".js"))) {
  const s = readFileSync(join(www, "assets", f), "utf8");
  for (const m of s.matchAll(PALABRAS)) fallas.push(`texto en ${f}: …${s.slice(Math.max(0, m.index - 40), m.index + 50)}…`);
}

if (fallas.length) {
  console.error(`La app de iPhone lleva cosas que no van (${fallas.length}):\n${[...new Set(fallas)].join("\n")}`);
  process.exit(1);
}
console.log(`Paquete del iPhone limpio: ${inventario.length} archivos, sin módulos de la web.`);
