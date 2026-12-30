// Las filas conservan las rutas para poder reintentar tras una caída de cualquiera de los dos almacenes.
export const ARGOS_NS = "a6905000-0000-4000-8000-000000000001";
export type Captura = { id: string; user_id: string; path: string | null; nas_path: string | null; en_nas: boolean };
export const rutaNas = (f: Pick<Captura, "user_id" | "id">) => `${ARGOS_NS}/${f.user_id}/${f.id}`;
export function rutaPropia(f: Pick<Captura, "user_id" | "path">) {
  return !!f.path && f.path.startsWith(f.user_id + "/") && !f.path.includes("..") && !f.path.includes("\\");
}

export async function confirmarCopia(bytes: Uint8Array, ruta: string, resp: Response,
  verificar: (s: string) => Promise<Record<string, unknown> | null>,
  leer: () => Promise<Uint8Array | null>) {
  if (!bytes.length) return false;
  if (resp.status === 409) {
    // Ya existe: una colisión de nombre no demuestra que sea la misma imagen.
    const copia = await leer();
    return copia?.length === bytes.length && bytes.every((b, i) => b === copia[i]);
  }
  if (!resp.ok) return false;
  const { recibo } = await resp.json() as { recibo?: string };
  const rec = recibo && await verificar(recibo);
  if (!rec || rec.op !== "recibo" || rec.k !== ruta || rec.size !== bytes.length) return false;
  const hash = await crypto.subtle.digest("SHA-256", new Uint8Array(bytes));
  return rec.sha256 === Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
}

export async function depurar(f: Captura, borrarBuzon: (ruta: string) => Promise<boolean>,
  borrarNas: (ruta: string) => Promise<boolean>) {
  if (f.nas_path !== null && f.nas_path !== rutaNas(f)) return false;
  if (f.path && !rutaPropia(f)) return false;
  if (!f.nas_path && !f.path) return false;
  // Ambas operaciones son idempotentes. También limpia residuos de la versión anterior.
  if (f.path && !await borrarBuzon(f.path)) return false;
  if (f.nas_path && !await borrarNas(f.nas_path)) return false;
  return true;
}
