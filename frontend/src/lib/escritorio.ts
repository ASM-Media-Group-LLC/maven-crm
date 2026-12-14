import { segundosDeVozEntre } from "@/lib/vozPropia";
// LA APP DE COMPUTADOR (desktop/, Electron).
//
// Cuando Maven corre dentro de la app de Mac o Windows, su preload expone
// `window.mavenEscritorio` y pone la clase `en-escritorio` en <html>. En el
// navegador nada de esto existe y todo lo de acá devuelve null / no hace nada.
// El contrato vive en desktop/src/preload.js: si se cambia allá, se cambia acá.

export type TramoDeApp = {
  app: string;
  titulo: string;
  url: string | null;
  desde: string;
  hasta: string;
  segundos: number;
  inactivos: number;
};

/** `modo` llega desde las apps del 01/12/2026 (lib/modoDeLlamada.ts);
 *  una app vieja solo manda `miniatura` y `anclada`. */
export type EstadoMiniaturaLlamada = { miniatura: boolean; anclada: boolean; modo?: "mini" | "pildora" | "normal" | "completa" };
/** «anclaje» ya no hace nada en las apps nuevas. Las del 01/12/2026 entienden
 *  además mini, adelante (↗), atras (Esc), normal, completa, cerrar y sin-llamada;
 *  una app vieja contesta null a esas. Desde el 02/12/2026 (como Zoom) «atras»
 *  solo deja la pantalla completa y la mini sale al compartir o con «Mini». */
export type AccionMiniaturaLlamada = "estado" | "expandir" | "anclaje" | "adelante" | "atras" | "mini" | "pildora" | "ocultar" | "normal" | "completa" | "cerrar" | "sin-llamada";

export type MavenEscritorio = {
  esApp: true;
  plataforma: "mac" | "windows" | "linux";
  insignia: (n: number) => void;
  llamadaEntrante: (datos: { id: string; nombre: string; detalle?: string; foto?: string | null }) => Promise<"contestar" | "rechazar" | "cerrada">;
  terminarLlamadaEntrante: (id: string) => void;
  flotante: (si?: boolean) => Promise<boolean>;
  /** La ventana de una llamada se trae al frente («Volver a la llamada»). Apps desde el 18/11/2026. */
  mostrarEstaVentana?: () => Promise<boolean>;
  miniaturaLlamada?: (accion: AccionMiniaturaLlamada) => Promise<EstadoMiniaturaLlamada | null>;
  arrastrarMiniaturaLlamada?: (fase: "inicio" | "mover" | "fin") => void;
  alCambiarMiniaturaLlamada?: (cb: (estado: EstadoMiniaturaLlamada) => void) => () => void;
  alCambiarFlotante: (cb: (flotando: boolean) => void) => () => void;
  inactividad: () => Promise<number | null>;
  /** Una foto de cada pantalla (JPEG base64) para los pantallazos sueltos. Apps desde el 09/12/2026. */
  pantallazo?: (ancho?: number) => Promise<{ imagenes?: string[]; error?: "permiso" | "vacio" | "fallo" } | null>;
  alUsoDeApps: (cb: (lote: TramoDeApp[]) => void) => () => void;
  /** Un link maven:// pidió abrir esta ruta (versiones de la app desde el 17/11/2026). */
  alAbrirRuta?: (cb: (ruta: string) => void) => () => void;
  /** La versión nueva de la app, ya bajada (versiones desde el 18/11/2026). */
  actualizacionPendiente?: () => Promise<string | null>;
  alActualizacionLista?: (cb: (version: string) => void) => () => void;
  actualizarAhora?: () => Promise<boolean>;
  /** Memoria de la app y del equipo: { app_mb, equipo_gb, libre_gb }. */
  memoria?: () => Promise<{ app_mb?: number; equipo_gb?: number; libre_gb?: number; cpu_equipo_pct?: number | null; cpu_app_pct?: number } | null>;
  /** true: al compartir, la app elige sola la pantalla completa, sin preguntar (Cowork). Desde el 18/11/2026. */
  pantallaAutomatica?: (si: boolean) => void;
  /** Marco verde de la pantalla compartida: true = ya sale, false = dejó de compartir (app 04/12/2026 en adelante). */
  marcoPantalla?: (si: boolean) => void;
  /** Las veces que la app se cayó o se congeló y se recuperó sola (se leen una vez). Desde el 18/11/2026. */
  ultimoCierre?: () => Promise<unknown[]>;
  /** El correo y la contraseña que la app recuerda en este equipo, cifrados con
   *  el llavero del sistema (desktop/src/acceso.js). `leer` solo contesta en
   *  /login. Versiones de la app desde el 18/11/2026. */
  acceso?: {
    leer: () => Promise<{ correo: string; clave: string } | null>;
    guardar: (correo: string, clave: string) => Promise<boolean>;
  };
  /** Abre una página de Maven en el navegador del equipo, no en la app (versiones desde el 19/11/2026). */
  abrirEnNavegador?: (url: string) => Promise<boolean>;
  /** ¿Alguien ve la ventana? (versiones de la app desde el 18/11/2026). */
  visible?: () => Promise<boolean>;
  alCambiarVisibilidad?: (cb: (visible: boolean) => void) => () => void;
};

/** La app de computador, o null en el navegador (o en una versión vieja de la app sin esa función). */
export function escritorio(): MavenEscritorio | null {
  if (typeof window === "undefined") return null;
  const e = (window as unknown as { mavenEscritorio?: Partial<MavenEscritorio> }).mavenEscritorio;
  return e && e.esApp ? (e as MavenEscritorio) : null;
}

/** Salir de una llamada que vive en su ventana de la app la CIERRA siempre
 *  (como Zoom, 02/12/2026). Fuera de esa ventana (o en el navegador) no hace nada:
 *  la app solo atiende «cerrar» de una ventana de llamada preparada. */
export function cerrarVentanaDeLlamada(): void {
  void escritorio()?.miniaturaLlamada?.("cerrar")?.catch(() => {});
}

/** Pasa los tramos de la app al formato de la tabla argos_uso_apps (descarta lo inválido).
 *  Hablar en la llamada cuenta como actividad: se le restan a lo «inactivo» los
 *  segundos de voz de ese tramo (lib/vozPropia.ts, 19/11/2026). */
export function filasDeUso(lote: TramoDeApp[], plataforma: string | undefined) {
  const recorta = (s: unknown, n: number) => (typeof s === "string" ? s.slice(0, n) : "");
  return lote
    .filter((t) => t && typeof t.app === "string" && t.app.trim() && Number.isFinite(t.segundos) && t.segundos >= 1)
    .map((t) => ({
      app: recorta(t.app, 120).trim(),
      titulo: recorta(t.titulo, 300),
      url: typeof t.url === "string" && /^https?:\/\//.test(t.url) ? t.url.slice(0, 500) : null,
      desde: t.desde,
      hasta: t.hasta,
      segundos: Math.min(3600, Math.round(t.segundos)),
      segundos_inactivo: Math.max(0, Math.min(3600, Math.round(t.inactivos || 0), Math.round(t.segundos))
        - segundosDeVozEntre(t.desde, t.hasta)),
      plataforma: plataforma === "mac" || plataforma === "windows" || plataforma === "linux" ? plataforma : null,
    }));
}
