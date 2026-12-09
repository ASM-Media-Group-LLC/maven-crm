import { assertEquals } from "https://deno.land/std@0.168.0/testing/asserts.ts";
import { quienLlama } from "./quien-llama.ts";

const SESION_BUENA = "sesion-buena-de-una-persona-real";
const env = {
  cronToken: "cron-secreto-de-prueba",
  serviceKey: "llave-de-servicio-de-prueba",
  anonKey: "llave-publica-de-prueba-larga",
  supabaseUrl: "https://ejemplo.invalid",
  fetch: ((_u: string | URL | Request, init?: RequestInit) => {
    const h = new Headers(init?.headers);
    if (h.get("Authorization") === `Bearer ${SESION_BUENA}`) {
      return Promise.resolve(new Response(JSON.stringify({ id: "u-1" }), { status: 200 }));
    }
    return Promise.resolve(new Response("{}", { status: 401 }));
  }) as typeof fetch,
};
const pedido = (h: Record<string, string>) => new Request("https://x.invalid/f", { method: "POST", headers: h });

Deno.test("un Bearer inventado de más de 20 caracteres ya NO pasa", async () => {
  assertEquals((await quienLlama(pedido({ Authorization: "Bearer aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" }), env)).ok, false);
});
Deno.test("la llave pública sola no pasa", async () => {
  assertEquals((await quienLlama(pedido({ Authorization: `Bearer ${env.anonKey}` }), env)).ok, false);
});
Deno.test("sin credencial no pasa", async () => {
  assertEquals((await quienLlama(pedido({}), env)).ok, false);
});
Deno.test("el token de cron pasa, aunque venga con la llave pública", async () => {
  const q = await quienLlama(pedido({ "X-Cron-Token": env.cronToken, Authorization: `Bearer ${env.anonKey}` }), env);
  assertEquals(q, { ok: true, via: "cron", userId: null });
});
Deno.test("un token de cron equivocado no pasa", async () => {
  assertEquals((await quienLlama(pedido({ "X-Cron-Token": "otro" }), env)).ok, false);
});
Deno.test("sin token de cron configurado, uno vacío no pasa", async () => {
  assertEquals((await quienLlama(pedido({ "X-Cron-Token": "" }), { ...env, cronToken: undefined })).ok, false);
});
Deno.test("la llave de servicio pasa", async () => {
  assertEquals((await quienLlama(pedido({ Authorization: `Bearer ${env.serviceKey}` }), env)).via, "servicio");
});
Deno.test("una sesión real pasa y dice de quién es", async () => {
  assertEquals(await quienLlama(pedido({ Authorization: `Bearer ${SESION_BUENA}` }), env), { ok: true, via: "sesion", userId: "u-1" });
});
Deno.test("si Auth falla, no se deja pasar", async () => {
  const roto = { ...env, fetch: (() => Promise.reject(new Error("caído"))) as typeof fetch };
  assertEquals((await quienLlama(pedido({ Authorization: `Bearer ${SESION_BUENA}` }), roto)).ok, false);
});
