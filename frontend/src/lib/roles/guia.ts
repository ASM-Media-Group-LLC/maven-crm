// LA GUÍA DE ROLES Y ACCESOS (Alvaro, 03/12/2026: «como cuando uno se va a la
// parte de settings de Apple… que te explique qué es cada función con ejemplos»).
//
// La estructura NO cambia (Posición como BLU/Infloww, interruptores por persona):
// esto es solo la manera de ENCONTRAR cada cosa. Cada opción sale de:
//   · una casilla del catálogo de Posiciones (`check`), o
//   · algo que la Posición le pide a su gente (`campo`: cámara, pantalla…).
// Las casillas que todavía no tienen su explicación escrita igual aparecen, con
// su nombre del catálogo y su lugar, así nada queda fuera del buscador.
import type { TranslationKey } from "@/lib/i18n";
import { CATALOGO_POSICIONES } from "@/lib/posiciones/catalogo";
import { CLAVES_CON_INTERRUPTOR } from "@/lib/posiciones/interruptores";

export type IdSeccion =
  | "llamadas" | "camara" | "horario" | "cowork" | "mensajes" | "oficina"
  | "gente" | "empresa" | "ventas" | "operaciones" | "finanzas";

export interface Seccion {
  id: IdSeccion;
  etiqueta: TranslationKey;
  sub: TranslationKey;
  /** Color del cuadrito del ícono, como en los Ajustes de la Mac. */
  color: string;
}

export const SECCIONES: Seccion[] = [
  { id: "llamadas", etiqueta: "roles.s.llamadas", sub: "roles.s.llamadas.sub", color: "bg-emerald-500" },
  { id: "camara", etiqueta: "roles.s.camara", sub: "roles.s.camara.sub", color: "bg-rose-500" },
  { id: "horario", etiqueta: "roles.s.horario", sub: "roles.s.horario.sub", color: "bg-amber-500" },
  { id: "cowork", etiqueta: "roles.s.cowork", sub: "roles.s.cowork.sub", color: "bg-sky-500" },
  { id: "mensajes", etiqueta: "roles.s.mensajes", sub: "roles.s.mensajes.sub", color: "bg-blue-600" },
  { id: "oficina", etiqueta: "roles.s.oficina", sub: "roles.s.oficina.sub", color: "bg-indigo-500" },
  { id: "gente", etiqueta: "roles.s.gente", sub: "roles.s.gente.sub", color: "bg-violet-500" },
  { id: "empresa", etiqueta: "roles.s.empresa", sub: "roles.s.empresa.sub", color: "bg-slate-500" },
  { id: "ventas", etiqueta: "roles.s.ventas", sub: "roles.s.ventas.sub", color: "bg-pink-500" },
  { id: "operaciones", etiqueta: "roles.s.operaciones", sub: "roles.s.operaciones.sub", color: "bg-orange-500" },
  { id: "finanzas", etiqueta: "roles.s.finanzas", sub: "roles.s.finanzas.sub", color: "bg-teal-600" },
];

/** El color del cuadrito de «Posiciones y gente» y el de «Mi rol». */
export const COLOR_ESTRUCTURA = "bg-zinc-600";
export const COLOR_MIO = "bg-marca text-black";

/** Lo que la Posición le pide a su gente (no es un permiso: es una exigencia). */
export type IdCampo = "pide_camara" | "pide_pantalla" | "gracia" | "solo_navegador";

export type Fuente = { tipo: "check"; clave: string } | { tipo: "campo"; campo: IdCampo };

export interface Opcion {
  id: string;
  seccion: IdSeccion;
  fuente: Fuente;
  /** Las explicaciones escritas a mano (t, q = qué es, e = ejemplo, p = palabras). */
  texto?: { t: TranslationKey; q: TranslationKey; e: TranslationKey; p: TranslationKey };
  /** Si no tiene texto propio: la etiqueta del catálogo y dónde está. */
  etiqueta?: TranslationKey;
  donde?: TranslationKey[];
  /** Se puede cambiar a una sola persona (interruptor). */
  porPersona: boolean;
}

const escrito = (base: string) => ({
  t: `roles.o.${base}.t` as TranslationKey, q: `roles.o.${base}.q` as TranslationKey,
  e: `roles.o.${base}.e` as TranslationKey, p: `roles.o.${base}.p` as TranslationKey,
});

/** Las opciones con su explicación escrita, en el orden en que se leen. */
const ESCRITAS: Array<{ base: string; seccion: IdSeccion; fuente: Fuente }> = [
  // Llamadas y reuniones
  { base: "llamar", seccion: "llamadas", fuente: { tipo: "check", clave: "N:msg.llamar" } },
  { base: "llamarGrupo", seccion: "llamadas", fuente: { tipo: "check", clave: "N:msg.llamar_grupo" } },
  { base: "crearMeet", seccion: "llamadas", fuente: { tipo: "check", clave: "N:meet.crear" } },
  { base: "externos", seccion: "llamadas", fuente: { tipo: "check", clave: "N:meet.invitar_externos" } },
  { base: "meetEntrar", seccion: "llamadas", fuente: { tipo: "check", clave: "Meet|*" } },
  { base: "meetTerminar", seccion: "llamadas", fuente: { tipo: "check", clave: "Meet|Terminar reunión" } },
  { base: "meetExterna", seccion: "llamadas", fuente: { tipo: "check", clave: "Meet|Crear reunión" } },
  // Cámara y Argos
  { base: "pideCamara", seccion: "camara", fuente: { tipo: "campo", campo: "pide_camara" } },
  { base: "pidePantalla", seccion: "camara", fuente: { tipo: "campo", campo: "pide_pantalla" } },
  { base: "gracia", seccion: "camara", fuente: { tipo: "campo", campo: "gracia" } },
  { base: "navegador", seccion: "camara", fuente: { tipo: "campo", campo: "solo_navegador" } },
  { base: "presencia", seccion: "camara", fuente: { tipo: "check", clave: "N:argos.presencia" } },
  { base: "avisar", seccion: "camara", fuente: { tipo: "check", clave: "N:argos.avisar" } },
  { base: "video", seccion: "camara", fuente: { tipo: "check", clave: "N:argos.video" } },
  { base: "expediente", seccion: "camara", fuente: { tipo: "check", clave: "N:argos.expediente" } },
  { base: "perdonar", seccion: "camara", fuente: { tipo: "check", clave: "N:argos.perdonar" } },
  { base: "pdf", seccion: "camara", fuente: { tipo: "check", clave: "N:argos.pdf" } },
  { base: "apps", seccion: "camara", fuente: { tipo: "check", clave: "N:argos.apps_ajenas" } },
  { base: "decidirCamara", seccion: "camara", fuente: { tipo: "check", clave: "N:camara_pantalla.decidir" } },
  { base: "juzgar", seccion: "camara", fuente: { tipo: "check", clave: "N:argos.casos.juzgar" } },
  { base: "obligado", seccion: "camara", fuente: { tipo: "check", clave: "N:argos.casos.obligado" } },
  { base: "corregir", seccion: "camara", fuente: { tipo: "check", clave: "N:argos.casos.corregir" } },
  { base: "reporte", seccion: "camara", fuente: { tipo: "check", clave: "N:argos.casos.reporte" } },
  { base: "jefeAviso", seccion: "camara", fuente: { tipo: "check", clave: "N:argos.casos.jefe" } },
  { base: "argosAjustes", seccion: "camara", fuente: { tipo: "check", clave: "N:argos.ajustes" } },
];

/** En qué sección cae cada menú del catálogo (lo que no tiene texto escrito). */
const SECCION_DE_GRUPO: Record<string, IdSeccion> = {
  Inicio: "empresa", Argos: "camara", Cowork: "cowork", Messenger: "mensajes", Correo: "mensajes",
  Meet: "llamadas", Grabaciones: "oficina", Oficina: "oficina", Contactos: "gente", "Administración": "empresa",
  Creadores: "ventas", Ingresos: "ventas", Closers: "ventas", LeadGen: "ventas", Canales: "ventas",
  Chatters: "operaciones", "Agency QA": "operaciones", Personalizados: "operaciones", Contenido: "operaciones",
  Tickets: "operaciones", "Panel de control": "operaciones", Scouter: "operaciones",
  Finanzas: "finanzas", "RR. HH.": "gente",
};
/** Filas que van mejor en otra sección que la de su menú. */
const SECCION_DE_FILA: Record<string, IdSeccion> = {
  "Horarios y pausas": "horario", Usuarios: "gente", Posiciones: "empresa", Tiempo: "horario",
};

function armar(): Opcion[] {
  const conInterruptor = new Set(CLAVES_CON_INTERRUPTOR);
  const lista: Opcion[] = ESCRITAS.map(({ base, seccion, fuente }) => ({
    id: base, seccion, fuente, texto: escrito(base),
    porPersona: fuente.tipo === "check" && conInterruptor.has(fuente.clave),
  }));
  const yaEstan = new Set(lista.flatMap((o) => (o.fuente.tipo === "check" ? [o.fuente.clave] : [])));
  for (const s of CATALOGO_POSICIONES) {
    for (const g of s.grupos) {
      for (const f of g.filas) {
        const seccion = SECCION_DE_FILA[f.fila] ?? SECCION_DE_GRUPO[g.grupo] ?? "empresa";
        for (const fn of f.funciones) {
          if (yaEstan.has(fn.clave)) continue;
          yaEstan.add(fn.clave);
          lista.push({
            id: fn.clave, seccion, fuente: { tipo: "check", clave: fn.clave },
            etiqueta: fn.etiqueta, donde: [g.etiqueta, f.etiqueta],
            porPersona: conInterruptor.has(fn.clave),
          });
        }
      }
    }
  }
  return lista;
}

export const OPCIONES: Opcion[] = armar();

export const opcionesDe = (seccion: IdSeccion) => OPCIONES.filter((o) => o.seccion === seccion);

// ── EL BUSCADOR: palabras y sinónimos, sin IA ──

/** Sin acentos, en minúscula y sin signos. */
export const normalizar = (x: string) =>
  x.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9ñ ]+/g, " ");

const VACIAS = new Set([
  "a", "al", "el", "la", "los", "las", "lo", "de", "del", "en", "y", "o", "que", "se", "un", "una", "por", "para",
  "con", "su", "sus", "mi", "me", "es", "the", "of", "to", "and", "an", "in", "is", "for", "how", "como", "cuando",
  "donde", "quien", "quién", "puede", "pueden",
]);

/** Las palabras que cuentan de lo que escribió la persona. «no» sí cuenta: «no cuenta». */
export function palabrasDe(q: string): string[] {
  return normalizar(q).split(/\s+/).filter((w) => w && !VACIAS.has(w));
}

/** Parecidas: la palabra empieza igual (plural, «apagada» ~ «apagar»). */
const parecida = (a: string, b: string) => {
  if (a === b) return true;
  const n = Math.min(a.length, b.length);
  if (n < 4) return false;
  const raiz = Math.max(4, n - 2);
  return a.slice(0, raiz) === b.slice(0, raiz);
};

/** Cuánto se parece una opción a lo buscado. 0 = nada. El título pesa más que
 *  el ejemplo; cada palabra buscada que aparece suma. */
export function puntaje(palabras: string[], campos: { titulo: string; sinonimos: string; resto: string }): number {
  if (!palabras.length) return 0;
  const t = palabrasDe(campos.titulo);
  const s = palabrasDe(campos.sinonimos);
  const r = palabrasDe(campos.resto);
  let total = 0;
  let encontradas = 0;
  for (const w of palabras) {
    let mejor = 0;
    if (t.some((x) => parecida(w, x))) mejor = 3;
    else if (s.some((x) => parecida(w, x))) mejor = 2;
    else if (r.some((x) => parecida(w, x))) mejor = 1;
    if (mejor) encontradas += 1;
    total += mejor;
  }
  // Con varias palabras, pide que al menos la mitad aparezca (no basta un «tiempo» suelto).
  if (palabras.length > 1 && encontradas < Math.ceil(palabras.length / 2)) return 0;
  return total + encontradas * 2;
}
