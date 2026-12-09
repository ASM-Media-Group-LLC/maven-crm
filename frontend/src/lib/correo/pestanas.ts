// LAS PESTAÑAS DE RECIBIDOS, como las categorías de Gmail (Alvaro, 08/12/2026).
//
// El correo no se mueve de carpeta: cada mensaje de Recibidos lleva una
// `categoria` en la base (null = Principal) y acá se decide qué pestañas se ven.
//   · "principal" — lo de las personas. Siempre primera.
//   · "maven"     — «Avisos de Maven»: lo que Maven manda solo. Para todos.
//   · otro texto  — una pestaña propia, creada por una regla de la persona.
// «Notificaciones» y «Boletines» son las carpetas que el proveedor del correo
// ya separa por su cuenta: su pestaña abre esa carpeta.

export const PRINCIPAL = "principal";
export const AVISOS_MAVEN = "maven";

/** Las carpetas del proveedor que se muestran como pestaña, en orden. */
export const CARPETAS_PESTANA = ["Notification", "Newsletter"] as const;

export interface Pestana {
  /** "principal", "maven", el nombre de una pestaña propia o "carpeta:Notification". */
  clave: string;
  tipo: "principal" | "maven" | "propia" | "carpeta";
  /** Solo en tipo "carpeta": la carpeta que abre. */
  carpeta?: string;
  /** Solo en tipo "propia": el nombre tal como lo escribió la persona. */
  nombre?: string;
  noLeidos: number;
}

export interface ConteoPestana { categoria: string; noLeidos: number; total: number }

const sinTildes = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** Dos nombres de pestaña son el mismo si solo cambian mayúsculas o tildes. */
export function mismaPestana(a: string, b: string): boolean {
  return sinTildes(a) === sinTildes(b);
}

/** El nombre de una pestaña propia, limpio (o null si no sirve o es una reservada). */
export function nombreDePestana(crudo: string): string | null {
  const n = crudo.replace(/\s+/g, " ").trim().slice(0, 40);
  if (!n) return null;
  if (mismaPestana(n, PRINCIPAL) || mismaPestana(n, AVISOS_MAVEN)) return null;
  return n;
}

/**
 * Las pestañas que se dibujan: Principal y Avisos de Maven siempre; después las
 * carpetas del proveedor que existan; al final las propias (las que nombran las
 * reglas de la persona y las que todavía tengan correos), por orden alfabético.
 */
export function pestanasDeRecibidos(
  conteos: ConteoPestana[],
  categoriasDeReglas: Array<string | null | undefined>,
  carpetas: Array<{ folder: string; unread: number }>,
): Pestana[] {
  const noLeidos = (c: string) => conteos.find((x) => x.categoria === c)?.noLeidos ?? 0;
  const out: Pestana[] = [
    { clave: PRINCIPAL, tipo: "principal", noLeidos: noLeidos(PRINCIPAL) },
    { clave: AVISOS_MAVEN, tipo: "maven", noLeidos: noLeidos(AVISOS_MAVEN) },
  ];
  for (const c of CARPETAS_PESTANA) {
    const f = carpetas.find((x) => x.folder === c);
    if (f) out.push({ clave: `carpeta:${c}`, tipo: "carpeta", carpeta: c, noLeidos: f.unread });
  }
  const propias = new Map<string, string>();
  const sumar = (crudo: string | null | undefined) => {
    const n = crudo ? nombreDePestana(crudo) : null;
    if (n && ![...propias.keys()].some((k) => mismaPestana(k, n))) propias.set(n, n);
  };
  categoriasDeReglas.forEach(sumar);
  conteos.filter((c) => c.total > 0).forEach((c) => sumar(c.categoria));
  for (const n of [...propias.keys()].sort((a, b) => a.localeCompare(b, "es"))) {
    out.push({ clave: n, tipo: "propia", nombre: n, noLeidos: noLeidos(n) });
  }
  return out;
}

/** «"Maven CRM" <noreply@x.me>» → «noreply@x.me»: lo que se propone en la regla. */
export function correoDelRemitente(de: string): string {
  const abre = de.lastIndexOf("\u003c");
  const cierra = de.indexOf("\u003e", abre + 1);
  const dentro = abre >= 0 && cierra > abre ? de.slice(abre + 1, cierra) : de;
  const conArroba = dentro.split(/[\s"',;]+/).find((p) => p.includes("@"));
  return (conArroba ?? dentro).trim().toLowerCase();
}

export interface CondicionesDeRegla { de: string; asunto: string; contiene: string }

/** Lo mismo que hace la base (mail_regla_aplica): «contiene», sin mayúsculas. */
export function reglaAplica(r: CondicionesDeRegla, correo: { from: string; subject: string; snippet?: string }): boolean {
  const contiene = (texto: string, busca: string) => !busca.trim() || texto.toLowerCase().includes(busca.trim().toLowerCase());
  return contiene(correo.from, r.de)
    && contiene(correo.subject, r.asunto)
    && contiene(`${correo.subject} ${correo.snippet ?? ""}`, r.contiene);
}
