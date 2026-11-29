// Errores en palabras de persona (28/11/2026). Los avisos mostraban el error
// técnico tal cual: «JWT expired», «new row violates row-level security policy»,
// «Failed to fetch», «turno_entrar: …». Aquí se traduce lo conocido a una frase
// simple; lo desconocido técnico queda en «Algo salió mal» y el error crudo va a
// la consola para quien lo investigue.
//
// Lo que NO se toca: los mensajes que ya escribimos para la persona (un `Error`
// con texto armado por `t()`, o el texto de nuestras funciones SQL que lanzan
// `raise exception 'nombre_funcion: texto para la persona'`, código P0001): a
// esos solo se les quita el prefijo `nombre_funcion: `.
import { traducir } from "@/lib/i18n";

type ErrorConCodigo = { message?: unknown; code?: unknown; status?: unknown; name?: unknown; error_description?: unknown };

function partes(error: unknown): { mensaje: string; codigo: string; nombre: string } {
  if (typeof error === "string") return { mensaje: error, codigo: "", nombre: "" };
  if (error && typeof error === "object") {
    const e = error as ErrorConCodigo;
    const mensaje = typeof e.message === "string" ? e.message
      : typeof e.error_description === "string" ? e.error_description : "";
    const codigo = typeof e.code === "string" ? e.code : typeof e.code === "number" ? String(e.code) : "";
    const nombre = typeof e.name === "string" ? e.name : "";
    return { mensaje, codigo, nombre };
  }
  return { mensaje: "", codigo: "", nombre: "" };
}

const SESION = /jwt expired|invalid jwt|jwt.*(malformed|invalid)|refresh[_ ]token|auth session missing|not authenticated|session.*(expired|not found)|PGRST30[123]/i;
const PERMISO = /row[- ]level security|permission denied|insufficient[_ ]privilege|not authori[sz]ed|forbidden/i;
const CONEXION = /failed to fetch|networkerror|network request failed|load failed|err_internet_disconnected|err_network|fetch failed|net::/i;
const TARDO = /timed? ?out|timeout|statement timeout|canceling statement|aborterror|signal is aborted/i;
const DUPLICADO = /duplicate key|already exists|unique constraint/i;

// Rasgos de un texto técnico (inglés de programador o de Postgres).
const TECNICO = /\b(violates|constraint|column|relation|function|syntax|null value|invalid input|json|undefined|unexpected token|is not a function|cannot read|status code|non-2xx|edge function|pgrst|uuid|schema|xhr|query|rpc|payload|bad request|internal server error)\b/i;
// `nombre_funcion: texto` (nuestro prefijo en las funciones SQL).
const PREFIJO_FUNCION = /^[a-z][a-z0-9_]*:\s+/;

/** ¿El texto parece escrito para una persona (y no un error técnico)? */
function esParaPersonas(mensaje: string): boolean {
  return mensaje.trim().length > 0 && !TECNICO.test(mensaje);
}

/**
 * El mensaje amigable para mostrar en un aviso. `alternativa` reemplaza el
 * «Algo salió mal» genérico cuando la pantalla tiene uno mejor («No se pudo
 * guardar el documento»).
 */
export function mensajeAmigable(error: unknown, alternativa?: string): string {
  const { mensaje, codigo, nombre } = partes(error);
  const generico = alternativa ?? traducir("common.errorAmigable.generico");
  const registrar = () => console.error("[error]", error);

  if (SESION.test(mensaje) || codigo === "PGRST301" || codigo === "PGRST303" || codigo === "refresh_token_not_found" || codigo === "session_not_found") {
    registrar();
    return traducir("common.errorAmigable.sesion");
  }
  if (CONEXION.test(mensaje) || (typeof navigator !== "undefined" && navigator.onLine === false)) {
    registrar();
    return traducir("common.errorAmigable.conexion");
  }
  if (TARDO.test(mensaje) || TARDO.test(nombre) || codigo === "57014") {
    registrar();
    return traducir("common.errorAmigable.tardo");
  }
  if (codigo === "23505" || DUPLICADO.test(mensaje)) {
    registrar();
    return traducir("common.errorAmigable.duplicado");
  }

  // Nuestras funciones SQL: el texto ya es para la persona; sin el prefijo.
  const sinPrefijo = mensaje.replace(PREFIJO_FUNCION, "");
  const esNuestroSql = codigo === "P0001" || (sinPrefijo !== mensaje && esParaPersonas(sinPrefijo));
  if (esNuestroSql && esParaPersonas(sinPrefijo)) {
    // «forbidden: …» / 42501 con texto nuestro: igual es un «no tienes permiso».
    if (/^forbidden:/i.test(mensaje)) {
      registrar();
      return traducir("common.errorAmigable.permiso");
    }
    return sinPrefijo.charAt(0).toUpperCase() + sinPrefijo.slice(1);
  }

  if (codigo === "42501" || PERMISO.test(mensaje)) {
    registrar();
    return traducir("common.errorAmigable.permiso");
  }

  // Un error de Postgres/PostgREST sin traducción conocida: técnico.
  if (/^(\d{2}[0-9A-Z]{3}|PGRST\d+)$/.test(codigo)) {
    registrar();
    return generico;
  }
  // Un Error nuestro escrito para personas (p.ej. con t()): se respeta.
  if (esParaPersonas(mensaje) && nombre !== "TypeError" && nombre !== "ReferenceError" && nombre !== "SyntaxError") {
    return mensaje;
  }
  registrar();
  return generico;
}
