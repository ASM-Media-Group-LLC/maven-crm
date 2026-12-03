// LLAMAR ES UN ACCESO (Alvaro, 02/12/2026): «no todos pueden llamar; todos
// pueden recibir». Lo que inicia una llamada o crea un Meet lo revisa el
// servidor con la Posición (y el interruptor de la persona), no solo la
// pantalla. La regla vive en la base (puede_iniciar_llamada, tiene_funcion);
// aquí solo se pregunta.

export const FUNCION_LLAMAR = "N:msg.llamar";
export const FUNCION_LLAMAR_GRUPO = "N:msg.llamar_grupo";
export const FUNCION_CREAR_MEET = "N:meet.crear";

/** Códigos que la pantalla traduce (lib/permisoDeLlamar.ts). */
export const CODIGO_LLAMAR = "llamar_sin_permiso";
export const CODIGO_LLAMAR_GRUPO = "llamar_grupo_sin_permiso";
export const CODIGO_CREAR_MEET = "meet_crear_sin_permiso";

/** Una llamada «viva» se busca en las últimas 12 horas (igual que el navegador). */
export const VIVA_HORAS = 12;

/** La conversación de una sala `call-<uuid>`; null si no tiene esa forma. */
export function conversacionDeSala(sala: string): string | null {
  const m = /^call-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(sala);
  return m ? m[1] : null;
}

/** ¿Tiene esta función (Posición o interruptor de la persona)? Un fallo NO es
 *  un «no»: se lanza y la edge contesta con error, sin concluir nada. */
// deno-lint-ignore no-explicit-any
export async function tieneFuncion(admin: any, uid: string, clave: string): Promise<boolean> {
  const { data, error } = await admin.rpc("tiene_funcion", { _uid: uid, _clave: clave });
  if (error) throw new Error(`No se pudo revisar tu permiso: ${error.message}`);
  return data === true;
}

export type Revision = { ok: true } | { ok: false; status: number; codigo: string | null; error: string };

/** Entrar a una sala de llamada del Messenger: si ya hay una llamada viva en
 *  esa sala, entrar es contestar (siempre se puede). Si no hay, entrar es
 *  INICIAR una llamada y hace falta la opción de la Posición. */
// deno-lint-ignore no-explicit-any
export async function revisarInicioDeLlamada(admin: any, uid: string, sala: string): Promise<Revision> {
  const desde = new Date(Date.now() - VIVA_HORAS * 3600_000).toISOString();
  const { data: vivas, error } = await admin.from("calls").select("id")
    .eq("room_id", sala).in("call_status", ["ringing", "accepted"]).gte("created_at", desde).limit(1);
  if (error) return { ok: false, status: 500, codigo: null, error: "No se pudo revisar la llamada" };
  if ((vivas ?? []).length > 0) return { ok: true };
  const { data: codigo, error: e } = await admin.rpc("puede_iniciar_llamada", {
    _uid: uid, _conversacion: conversacionDeSala(sala), _receptor: null,
  });
  if (e) return { ok: false, status: 500, codigo: null, error: "No se pudo revisar tu permiso" };
  if (typeof codigo === "string" && codigo) {
    return { ok: false, status: 403, codigo, error: "Tu Posición no permite iniciar llamadas" };
  }
  return { ok: true };
}
