// Verificación del paquete real de Backstage Continuidad antes de publicarlo.
// No usa la red ni lee credenciales. Acepta como argumento el directorio de salida.
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

const base = resolve(process.argv[2] ?? "dist");
const leer = archivo => readFileSync(resolve(base, archivo), "utf8");
const entradas = readdirSync(resolve(base, "assets")).filter(n => n.endsWith(".js"));
const fallos = [];
const principal = leer("index.html").match(/assets\/index-[\w-]+\.js/)?.[0];
const inicio = principal ? leer(principal) : "";
const ruta = "https://clfiofmiayxkekzagryc.supabase.co";
if (!inicio.includes(ruta) || !/sb_publishable_[\w-]+/.test(inicio.split(ruta)[1]?.slice(0, 170) ?? "")) fallos.push("Conexión a Maven recuperado");
if (!inicio.includes("/ajustes/buzones-maven")) fallos.push("Administración de buzones");
if (!inicio.includes('scope:"local"')) fallos.push("Cierre por dispositivo");
const modulos = ["CorreoPage", "MavenMail", "LiveKitCallView", "CoworkPage", "Messenger", "MeetPage", "HRMonitorIA", "DrivePage", "DocumentoPage", "CalendarioPage", "AdminUsuarios", "HorariosPage", "HojaDeHoras", "Promolog", "FinanzasDashboard", "ResumenArgos", "LinkDeSubida", "ChatterEvaluator"];
for (const modulo of modulos) {
  const archivos = entradas.filter(n => n.startsWith(modulo + "-"));
  if (!archivos.length) fallos.push(modulo);
  if (modulo === "CorreoPage" && !archivos.some(n => leer("assets/" + n).includes('"maven-mail"'))) fallos.push("Conector de la bandeja");
  if (modulo === "ResumenArgos" && !archivos.some(n => leer("assets/" + n).includes('"argos_actividad_informe"'))) fallos.push("Actividad de Argos");
  if (modulo === "LinkDeSubida" && !archivos.some(n => leer("assets/" + n).includes('"link_subida_de_carpeta"'))) fallos.push("Recepción de Drive");
  if (modulo === "LiveKitCallView" && !archivos.some(n => leer("assets/" + n).includes('"argos_mi_turno"'))) fallos.push("Verificación de turno");
  if (modulo === "LiveKitCallView" && !archivos.some(n => leer("assets/" + n).includes("cowork_uso_sala"))) fallos.push("Continuidad de la sala");
}
if (fallos.length) {
  console.error("No publicar. Falta verificar", fallos.join(", "));
  process.exitCode = 1;
} else {
  console.log("Paquete de Maven recuperado verificado.", modulos.length, "módulos presentes. Falta validar los servicios en ejecución.");
}
