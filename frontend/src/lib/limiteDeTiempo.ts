// QUE NADA SE QUEDE DANDO VUELTAS (Alvaro, 02/12/2026: «que los botones no se traben»).
// Con internet malo en el celular, un pedido a la base podía quedarse colgado minutos y
// el botón seguía con la ruedita todo ese tiempo. Ahora las consultas a la base
// (/rest/v1, tablas y RPC) se cortan a los 30 s: el botón se suelta y sale el error
// normal («revisa tu conexión»), y la persona puede volver a intentar.
// No se toca: subidas de archivos (/storage), funciones del servidor (/functions, algunas
// tardan a propósito: IA, correos) ni pedidos que ya traen su propio corte.

export const LIMITE_CONSULTA_MS = 30_000;

export function conLimiteDeTiempo(input: RequestInfo | URL, init?: RequestInit): RequestInit | undefined {
  if (init?.signal) return init;
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (!url.includes("/rest/v1/")) return init;
  if (typeof AbortSignal === "undefined" || typeof AbortSignal.timeout !== "function") return init;
  return { ...init, signal: AbortSignal.timeout(LIMITE_CONSULTA_MS) };
}
