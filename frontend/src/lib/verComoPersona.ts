// «VER COMO ESTA PERSONA», COMO BLU (Alvaro, 01/12/2026). Solo el dueño. Mientras
// está activo:
//  · el menú, los permisos, el alcance y las salas de Cowork son los de esa persona
//    (useFuncionesPosicion, usePermissions, useCoworkSession);
//  · cada pedido a la base lleva la cabecera «x-maven-ver-como» y la base lo corre
//    en SOLO LECTURA (migración 20261201…_ver_como_persona): nada se guarda;
//  · las funciones del servidor no se llaman (devuelven «solo lectura»).
// Vive en sessionStorage: es de esta pestaña y se va al cerrarla.

export interface VerComoPersona { id: string; nombre: string }

const CLAVE = "maven.ver-como-persona";
export const CABECERA_VER_COMO = "x-maven-ver-como";

function leer(): VerComoPersona | null {
  try {
    const x = JSON.parse(sessionStorage.getItem(CLAVE) ?? "null") as VerComoPersona | null;
    return x && typeof x.id === "string" && typeof x.nombre === "string" ? x : null;
  } catch {
    return null;
  }
}

let actual: VerComoPersona | null = typeof window !== "undefined" ? leer() : null;

export function verComoActual(): VerComoPersona | null {
  return actual;
}

/** Entra al modo y recarga: así ninguna pantalla queda con datos ni permisos viejos. */
export function entrarVerComo(p: VerComoPersona, ir = "/dashboard"): void {
  sessionStorage.setItem(CLAVE, JSON.stringify(p));
  actual = p;
  window.location.assign(ir);
}

export function salirVerComo(ir = "/ajustes/posiciones"): void {
  sessionStorage.removeItem(CLAVE);
  actual = null;
  window.location.assign(ir);
}

/** El fetch del cliente de la base, con el modo «Ver como»: marca cada pedido a la
 *  API como de solo lectura y no deja llamar a las funciones del servidor ni subir
 *  archivos. */
export function conVerComo(base: typeof fetch): typeof fetch {
  return (input, init) => {
    const vc = actual;
    if (!vc) return base(input, init);
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const metodo = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    if (url.includes("/functions/v1/") || (url.includes("/storage/v1/") && metodo !== "GET" && metodo !== "HEAD")) {
      return Promise.resolve(new Response(JSON.stringify({ error: "Modo «Ver como»: solo lectura" }), {
        status: 403, headers: { "Content-Type": "application/json" },
      }));
    }
    if (url.includes("/rest/v1/")) {
      const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
      headers.set(CABECERA_VER_COMO, vc.id);
      return base(input, { ...init, headers });
    }
    return base(input, init);
  };
}
