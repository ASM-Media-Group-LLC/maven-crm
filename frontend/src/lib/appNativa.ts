// LA APP DE IPHONE (movil/, Capacitor — 01/12/2026). Es una cáscara nativa que abre
// app.maven-ai.me tal cual, igual que la de computador (desktop/). Lo nativo que
// suma —avisos por APNs, links que abren la app— llega a la página por el puente
// que la cáscara inyecta en `window.Capacitor`. No se instala @capacitor/core en la
// web: se usan directo `nativePromise` y `addListener` del puente, así la página
// no depende de la versión de la cáscara.
//
// Todo lo puro (detectar, convertir links en rutas, armar la suscripción) se prueba
// en test/appNativa/appNativa.test.ts.

export const ORIGEN_MAVEN = "https://app.maven-ai.me";
/** Así se guarda el teléfono en push_subscriptions.endpoint (ver edge web-push). */
export const PREFIJO_APNS = "apns:";

type Escucha = { remove: () => Promise<void> | void };
export type PuenteNativo = {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  nativePromise?: (plugin: string, metodo: string, opciones?: Record<string, unknown>) => Promise<unknown>;
  addListener?: (plugin: string, evento: string, cb: (datos: unknown) => void) => Escucha;
};

type ConPuente = { Capacitor?: PuenteNativo };

export function puenteNativo(win: unknown = typeof window !== "undefined" ? window : undefined): PuenteNativo | null {
  const cap = (win as ConPuente | undefined)?.Capacitor;
  try {
    return cap?.isNativePlatform?.() ? cap : null;
  } catch {
    return null;
  }
}

/** ¿Maven corre dentro de la app de iPhone? */
export function esAppNativa(win?: unknown): boolean {
  return puenteNativo(win) !== null;
}

/** Un link que abrió la app → la ruta de Maven a la que hay que ir, o null si no es de Maven.
 *  Acepta https://app.maven-ai.me/… (links universales), maven://abrir?ruta=/… (el mismo
 *  formato que la app de computador) y maven://unirse/abc (atajo: el resto es la ruta). */
export function rutaDeLink(link: string | null | undefined): string | null {
  if (!link) return null;
  let u: URL;
  try {
    u = new URL(link);
  } catch {
    return null;
  }
  let destino: URL;
  if (u.protocol === "maven:") {
    const pedida = u.searchParams.get("ruta");
    const ruta = pedida ?? `/${u.host}${u.pathname}`.replace(/\/+$/, "");
    try {
      destino = new URL(ruta || "/", ORIGEN_MAVEN);
    } catch {
      return null;
    }
    if (!pedida) destino.hash = u.hash;
  } else if (u.protocol === "https:" && u.host === "app.maven-ai.me") {
    destino = u;
  } else {
    return null;
  }
  if (destino.origin !== ORIGEN_MAVEN) return null;
  return `${destino.pathname}${destino.search}${destino.hash}` || "/";
}

/** Lo que la edge web-push recibe para guardar este teléfono. */
export function suscripcionNativa(token: string): { endpoint: string } | null {
  const limpio = token.trim();
  if (!/^[0-9a-fA-F]{32,200}$/.test(limpio)) return null;
  return { endpoint: `${PREFIJO_APNS}${limpio.toLowerCase()}` };
}

/** La ruta que trae un aviso tocado (payload APNs: { url } junto a `aps`). */
export function rutaDeAviso(datos: unknown): string | null {
  const n = (datos as { notification?: { data?: Record<string, unknown> } } | null)?.notification;
  const url = n?.data?.url;
  if (typeof url !== "string" || !url) return null;
  if (url.startsWith("/")) return url.startsWith("//") ? null : url;
  return rutaDeLink(url);
}

// ── Qué se ve en la app de iPhone (Alvaro, 01/12/2026) ──────────────────────
// Solo lo de todos los días: Messenger, llamadas, Meet, Cowork, turno, calendario,
// correo, el tablero de inicio, notificaciones y ajustes de la cuenta. El resto (NAS,
// Drive, subir contenido, áreas internas) sigue en la computadora: un link a eso
// avisa «Available on desktop» y vuelve al inicio.

/** Rutas que abre la app (prefijos exactos: "/messenger" cubre "/messenger/reportes"). */
export const RUTAS_DE_LA_APP = [
  "/login", "/forgot-password", "/reset-password", "/crear-contrasena", "/privacidad", "/privacy",
  "/dashboard", "/hoy", "/messenger", "/call", "/meet", "/unirse", "/entrar", "/cowork",
  "/oficina/calendario", "/correo", "/notificaciones", "/settings", "/ajustes/notificaciones", "/conexion",
] as const;

/** Módulos de permisos que el menú de la app muestra (el resto se esconde). */
export const MODULOS_DE_LA_APP: Record<string, true | string[]> = {
  Dashboard: true,
  Messenger: true,
  Meet: true,
  Cowork: true,
  Correo: true,
  Oficina: ["Calendario"],
};

export function rutaPermitidaEnApp(pathname: string): boolean {
  return RUTAS_DE_LA_APP.some((r) => pathname === r || pathname.startsWith(`${r}/`));
}

export function moduloEnApp(modulo: string, submodulo?: string): boolean {
  const m = MODULOS_DE_LA_APP[modulo];
  if (!m) return false;
  if (m === true) return true;
  // Sin submódulo = la sección entera (su encabezado); cada ítem se filtra por el suyo.
  return !submodulo || m.includes(submodulo);
}
