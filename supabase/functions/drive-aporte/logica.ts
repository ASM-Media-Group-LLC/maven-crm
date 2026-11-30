// Lo que decide la carpeta de la creadora por link (Alvaro, 10/11/2026), sin
// red ni base: qué deja hacer cada tipo de link, cómo se llama la carpeta del
// día y en qué orden se muestra lo de adentro. La edge (index.ts) lo usa; el
// banco (logica.test.ts) lo prueba.

/** La subcarpeta donde el equipo le deja cosas a la creadora. */
export const NOMBRE_DEL_EQUIPO = "Del equipo";

export type TipoDeLink = "subir" | "personal" | "invitado" | "ver" | "pedido";

export interface Permisos {
  /** Puede subir archivos (a la carpeta del día). */
  subir: boolean;
  /** Puede ver, abrir y bajar lo de la carpeta. */
  ver: boolean;
  /** Puede sacar links para otros (invitado / ver) y cerrarlos. */
  compartir: boolean;
  /** Puede organizar lo suyo (30/11/2026): carpetas nuevas, renombrar, mover,
   *  favoritos, papelera. Solo la creadora: un invitado o un «ver» nunca borra. */
  organizar: boolean;
}

/** Lo que deja cada link. Un tipo desconocido no deja nada. */
export function permisosDe(tipo: string | null | undefined): Permisos {
  switch (tipo) {
    case "personal": return { subir: true, ver: true, compartir: true, organizar: true };
    case "subir":
    case "invitado": return { subir: true, ver: false, compartir: false, organizar: false };
    case "ver": return { subir: false, ver: true, compartir: false, organizar: false };
    // El link de UN pedido de personalizado (Backstage, 18/11/2026): la modelo
    // sube a la carpeta del pedido y ve lo que ya subió ahí. Nada más.
    case "pedido": return { subir: true, ver: true, compartir: false, organizar: false };
    default: return { subir: false, ver: false, compartir: false, organizar: false };
  }
}

/** Con qué tipo trabaja de verdad un link. Los links viejos de «solo subir»
 *  que apuntan JUSTO a la carpeta de una creadora abren su Drive completo
 *  (Alvaro, 11/11/2026: «convertir los links viejos», así no hay que mandarles
 *  uno nuevo). Un link viejo a otra carpeta (una subcarpeta, una de otra
 *  agencia) sigue solo para subir: ese lo pueden tener terceros. */
export function tipoEfectivo(tipo: string, esCarpetaDeCreadora: boolean): string {
  return tipo === "subir" && esCarpetaDeCreadora ? "personal" : tipo;
}

/** Los únicos links que la creadora puede sacar desde su página. */
export function esTipoParaCompartir(tipo: unknown): tipo is "invitado" | "ver" {
  return tipo === "invitado" || tipo === "ver";
}

/** «2026-11-10»: la carpeta del día, con la fecha de Colombia (la del equipo).
 *  Así se ordena sola y todo lo de una tanda cae junto. */
export function nombreDelDia(ahora: Date = new Date()): string {
  return ahora.toLocaleDateString("sv-SE", { timeZone: "America/Bogota" });
}

const ES_DIA = /^\d{4}-\d{2}-\d{2}$/;

export interface Hijo {
  id: string;
  nombre: string;
  tipo: string;
  mime: string | null;
  size: number | null;
  estado: string;
  created_at: string;
  hijos: number | null;
}

export interface HijoParaMostrar extends Hijo {
  /** Es la carpeta «Del equipo» (va arriba y se resalta). */
  del_equipo: boolean;
}

/** Arriba «Del equipo»; después los días, el más nuevo primero; después las
 *  otras carpetas (lo que venía de antes) por nombre; y al final los archivos,
 *  lo último que entró primero. */
export function ordenarHijos(hijos: Hijo[]): HijoParaMostrar[] {
  const rango = (h: Hijo) => {
    if (h.tipo !== "carpeta") return 3;
    if (h.nombre.trim().toLowerCase() === NOMBRE_DEL_EQUIPO.toLowerCase()) return 0;
    return ES_DIA.test(h.nombre.trim()) ? 1 : 2;
  };
  return [...hijos]
    .sort((a, b) => {
      const ra = rango(a);
      const rb = rango(b);
      if (ra !== rb) return ra - rb;
      if (ra === 1) return b.nombre.localeCompare(a.nombre);
      if (ra === 2) return a.nombre.localeCompare(b.nombre, "es", { numeric: true, sensitivity: "base" });
      return b.created_at.localeCompare(a.created_at);
    })
    .map((h) => ({ ...h, size: h.size == null ? null : Number(h.size), hijos: h.hijos == null ? null : Number(h.hijos), del_equipo: rango(h) === 0 }));
}

/** El nombre que la creadora le pone a un link para otro (p. ej. «Fotógrafo
 *  Juan»): corto y sin espacios de sobra. */
export function nombreDeLink(n: unknown): string | null {
  const s = typeof n === "string" ? n.replace(/\s+/g, " ").trim().slice(0, 80) : "";
  return s || null;
}

// ── La caja negra de cada subida (Alvaro, 11/11/2026) ─────────────────────
// La página de la modelo manda cómo va cada intento: subiendo, en pausa, listo
// o falló. Se guarda en drive_aportar_intentos y, si se traba 15 min o falla,
// el cron vigilar_subidas_trabadas le avisa a quien creó el link.
export const ESTADOS_DE_INTENTO = ["subiendo", "pausado", "ok", "fallo"] as const;
export type EstadoDeIntento = typeof ESTADOS_DE_INTENTO[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const entero = (v: unknown, min: number, max: number): number | null =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : null;

/** La fila de la caja negra a partir de lo que mandó el navegador, o null si
 *  no sirve (sin id de intento válido o con un estado desconocido). No incluye
 *  `iniciado_at` ni `avisado_at`: esos los pone la base y no se pisan. */
export function filaDeBitacora(body: Record<string, unknown>, token: string, userAgent: string, ahoraISO: string): Record<string, unknown> | null {
  const id = String(body.intento ?? "");
  if (!UUID.test(id)) return null;
  const estado = String(body.estado ?? "") as EstadoDeIntento;
  if (!ESTADOS_DE_INTENTO.includes(estado)) return null;
  const terminado = estado === "ok" || estado === "fallo";
  return {
    id,
    token,
    nombre_archivo: String(body.nombre_archivo ?? "archivo").slice(0, 300),
    size_bytes: entero(body.size_bytes, 0, Number.MAX_SAFE_INTEGER),
    estado,
    pct: entero(body.pct, 0, 100) ?? 0,
    bytes_subidos: entero(body.bytes_subidos, 0, Number.MAX_SAFE_INTEGER) ?? 0,
    kbps: entero(body.kbps, 0, 10_000_000),
    pausas: entero(body.pausas, 0, 100_000) ?? 0,
    reintentos: entero(body.reintentos, 0, 100_000) ?? 0,
    mensaje: body.mensaje === undefined || body.mensaje === null ? null : String(body.mensaje).slice(0, 500),
    user_agent: userAgent.slice(0, 300),
    actualizado_at: ahoraISO,
    terminado_at: terminado ? ahoraISO : null,
  };
}

// ── Como Google Drive (30/11/2026, docs/link-creadora-drive.md) ───────────

export const esUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

/** Un nombre de carpeta o archivo que la creadora escribe: sin barras ni
 *  caracteres de control, sin espacios de sobra, 1 a 120 letras. null si no sirve. */
export function nombreValido(n: unknown): string | null {
  if (typeof n !== "string") return null;
  const s = n.replace(/[\u0000-\u001f\u007f/\\]/g, "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (!s || s === "." || s === "..") return null;
  return s;
}

/** La nota de una tanda (instrucciones para el equipo): hasta 4000 letras;
 *  vacía = sin nota (null). */
export function textoDeNota(n: unknown): string | null {
  if (typeof n !== "string") return null;
  const s = n.replace(/\r\n/g, "\n").trim().slice(0, 4000);
  return s || null;
}

/** Un comentario: 1 a 2000 letras. null si no sirve. */
export function textoDeComentario(n: unknown): string | null {
  if (typeof n !== "string") return null;
  const s = n.replace(/\r\n/g, "\n").trim().slice(0, 2000);
  return s || null;
}

/** Cuándo vence un link compartido: una fecha futura (máx. 1 año) o null = no vence. */
export function venceDeLink(v: unknown, ahora: Date = new Date()): string | null {
  if (typeof v !== "string" || !v) return null;
  const f = new Date(v);
  if (Number.isNaN(f.getTime()) || f.getTime() <= ahora.getTime()) return null;
  const tope = ahora.getTime() + 366 * 24 * 3600 * 1000;
  return new Date(Math.min(f.getTime(), tope)).toISOString();
}

/** ¿El link ya venció? */
export function vencido(venceAt: string | null | undefined, ahora: Date = new Date()): boolean {
  return !!venceAt && new Date(venceAt).getTime() <= ahora.getTime();
}

/** Los ids que manda la página para elegir varios: uuids, sin repetir, máx. 500. */
export function idsDe(v: unknown): string[] {
  return Array.isArray(v) ? [...new Set(v.filter(esUuid))].slice(0, 500) : [];
}

/** Lo que dice cada estado de una tanda, en el orden en que avanza. */
export const ESTADOS_TANDA = ["subido", "visto", "edicion", "publicado"] as const;
