import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { configApns, enviarApns, esEndpointApns, payloadApns, tokenDeEndpoint } from "./apns.ts";

Deno.test("solo los endpoints apns: van a Apple", () => {
  assertEquals(esEndpointApns("apns:abc"), true);
  assertEquals(esEndpointApns("https://fcm.googleapis.com/x"), false);
  assertEquals(tokenDeEndpoint("apns:abc123"), "abc123");
});

Deno.test("sin llave de APNs no hay configuración", () => {
  assertEquals(configApns(() => undefined), null);
  assertEquals(configApns((k) => ({ APNS_KEY_ID: "K", APNS_TEAM_ID: "T", APNS_PRIVATE_KEY: "P" } as Record<string, string>)[k])?.bundleId, "me.maven-ai.app");
});

Deno.test("un mensaje del chat lleva título, texto y la ruta de la conversación", () => {
  const p = payloadApns({ type: "chat_message", title: "Ana", body: "Hola", tag: "chat-1", url: "/messenger?c=1&m=2", conversationId: "1", messageId: "2" });
  assertEquals(p.esLlamada, false);
  assertEquals((p.cuerpo.aps as Record<string, unknown>).alert, { title: "Ana", body: "Hola" });
  assertEquals((p.cuerpo.aps as Record<string, unknown>)["thread-id"], "chat-1");
  assertEquals(p.cuerpo.url, "/messenger?c=1&m=2");
});

Deno.test("una llamada suena como urgente y no se apila", () => {
  const p = payloadApns({ type: "incoming_call", callId: "c1", caller: "Luis", callType: "audio" });
  assertEquals(p.esLlamada, true);
  assertEquals(p.collapseId, "call-c1");
  const aps = p.cuerpo.aps as Record<string, unknown>;
  assertEquals(aps["interruption-level"], "time-sensitive");
  assertEquals((aps.alert as Record<string, string>).body, "Incoming call…");
});

async function llavePrueba(): Promise<string> {
  const par = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const der = new Uint8Array(await crypto.subtle.exportKey("pkcs8", par.privateKey));
  return `-----BEGIN PRIVATE KEY-----\n${btoa(String.fromCharCode(...der))}\n-----END PRIVATE KEY-----`;
}

Deno.test("token de sandbox: producción dice BadDeviceToken y se reintenta en sandbox", async () => {
  const c = { keyId: "K1", teamId: "T1", privateKey: await llavePrueba(), bundleId: "me.maven-ai.app" };
  const hosts: string[] = [];
  const falso = ((url: string, init: RequestInit) => {
    hosts.push(new URL(url).host);
    assertEquals((init.headers as Record<string, string>)["apns-topic"], "me.maven-ai.app");
    if (url.includes("sandbox")) return Promise.resolve(new Response("", { status: 200 }));
    return Promise.resolve(new Response(JSON.stringify({ reason: "BadDeviceToken" }), { status: 400 }));
  }) as unknown as typeof fetch;
  assertEquals(await enviarApns(c, "ab", { type: "chat_message", title: "x" }, 60, falso), "enviado");
  assertEquals(hosts, ["api.push.apple.com", "api.sandbox.push.apple.com"]);
});

Deno.test("app desinstalada (410) → se borra el teléfono", async () => {
  const c = { keyId: "K2", teamId: "T1", privateKey: await llavePrueba(), bundleId: "me.maven-ai.app" };
  const falso = (() => Promise.resolve(new Response(JSON.stringify({ reason: "Unregistered" }), { status: 410 }))) as unknown as typeof fetch;
  assertEquals(await enviarApns(c, "ab", { type: "x", title: "y" }, 60, falso), "borrar");
});
