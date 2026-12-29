// Sin red ni cuentas reales. Simula los servicios externos, pasando por el handler real.
import { strict as assert } from "node:assert";
import { Webhook } from "npm:svix@1.76.1";
import { atender } from "../functions/maven-mail/index.ts";

const [actor, other, box, tenant, received, sent, file] = Array.from({
  length: 7,
}, () => crypto.randomUUID());
const host = "https://maven.example.invalid";
const signing = "whsec_" + btoa(crypto.randomUUID());
const vars = {
  MAVEN_MAIL_DOMAIN: "maven-ai.me",
  MAVEN_MAIL_TENANT: tenant,
  SUPABASE_URL: host,
  SUPABASE_ANON_KEY: "fake",
  SUPABASE_SERVICE_ROLE_KEY: "fake",
  MAVEN_MAIL_SIGNING_SECRET: signing,
  MAVEN_MAIL_RESEND_KEY: "fake",
  MAVEN_MAIL_RECEIVE_KEY: "lectura",
  MAVEN_MAIL_EXTERNAL_TENANT: "",
  MAVEN_MAIL_ALLOW: "tester@example.org",
};
const realFetch = globalThis.fetch;
let inicial = false;
let destinoEsperado = "tester@example.org";
let aliasActual = "demo";
let allowed = true, owner = false, requests = 0, inserted = 0;
const ok = (data: unknown) => Response.json(data);
const incoming = {
  id: received,
  to: ["demo@maven-ai.me"],
  from: "tester@example.org",
  subject: "Hola",
  text: "Respuesta directa",
  attachments: [{ id: file, filename: "prueba.pdf" }],
};
const fake: typeof fetch = async (input, opts) => {
  const req = new Request(input, opts),
    url = new URL(req.url),
    p = url.pathname;
  if (url.origin === "https://api.resend.com") {
    requests++;
    assert.equal(
      req.headers.get("Authorization"),
      req.method === "GET" ? "Bearer lectura" : "Bearer fake",
    );
    if (p === "/emails/receiving/" + received) return ok(incoming);
    assert.equal(p, "/emails");
    assert.equal(req.method, "POST");
    const payload = await req.json();
    assert.equal(payload.from, aliasActual + "@maven-ai.me");
    assert.deepEqual(payload.to, [destinoEsperado]);
    assert.ok(
      payload.html.includes("Hola") && !payload.html.includes("<script"),
    );
    assert.equal(payload.attachments[0].content, "SG9sYQ==");
    assert.ok(req.headers.get("Idempotency-Key"));
    return ok({ id: sent });
  }
  assert.equal(url.origin, host);
  if (p === "/auth/v1/user") {
    return ok({ id: actor, app_metadata: { cambio_inicial: inicial } });
  }
  if (p.endsWith("/rpc/current_tenant_id")) return ok(tenant);
  if (p.endsWith("/rpc/has_permission")) return ok(allowed);
  if (p.endsWith("/tenant_owners")) {
    return ok(owner ? [{ user_id: actor }] : []);
  }
  if (
    p.endsWith("/tenants") || p.endsWith("/profiles") ||
    p.endsWith("/tenant_members")
  ) return ok([{ id: actor, user_id: actor }]);
  if (p.endsWith("/mm_boxes")) {
    assert.equal(url.searchParams.get("tenant_id"), "eq." + tenant);
    if (url.searchParams.has("id")) {
      assert.equal(url.searchParams.get("user_id"), "eq." + actor);
      if (url.searchParams.get("id") !== "eq." + box) return ok([]);
    }
    assert.equal(url.searchParams.get("enabled"), "eq.true");
    return ok([{
      id: box,
      user_id: actor,
      local_part: aliasActual,
      enabled: true,
    }]);
  }
  if (p.endsWith("/mm_messages")) {
    if (req.method === "GET") {
      assert.equal(url.searchParams.get("tenant_id"), "eq." + tenant);
      assert.equal(url.searchParams.get("box_id"), "eq." + box);
      if (
        url.searchParams.has("folder") && url.searchParams.has("search_text")
      ) {
        assert.equal(url.searchParams.get("search_text"), "ilike.%turno%");
        return ok([{ id: file, read_at: null, snippet: "Hola" }]);
      }
      return ok({
        body: "Hola",
        direction: "in",
        read_at: null,
        attachments: [],
      });
    }
    const row = await req.json();
    if (Array.isArray(row)) {
      assert.equal(row.length, 2);
      assert.equal(row[0].bcc, "");
      assert.equal(row[1].bcc, "");
      assert.equal(row[1].direction, "in");
      return ok(null);
    }
    if (req.method === "PATCH" && row.read_at) {
      assert.equal(url.searchParams.get("box_id"), "eq." + box);
      assert.equal(url.searchParams.get("id"), "eq." + file);
      return ok(null);
    }
    if (req.method === "PATCH") {
      assert.equal(row.provider_id, sent);
      return ok(null);
    }
    assert.equal(row.box_id, box);
    assert.equal(row.tenant_id, tenant);
    if (row.direction === "in") {
      assert.equal(row.bcc, undefined);
      assert.equal(row.body, incoming.text);
      assert.equal(row.attachments[0].id, file);
      assert.equal(
        url.searchParams.get("on_conflict"),
        "box_id,direction,event_id",
      );
      inserted++;
      return ok(null);
    }
    return ok({ id: crypto.randomUUID() });
  }
  throw new Error(p);
};
async function call(
  payload: unknown,
  headers: Record<string, string> = { Authorization: "Bearer demo" },
) {
  const r = await atender(
    new Request(host, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    }),
  );
  return { status: r.status, data: await r.json() };
}
const hooks = new Webhook(signing);
async function receive(to: string, valid = true) {
  const payload = {
    type: "email.received",
    data: {
      email_id: received,
      received_for: [to],
      to: ["no-entregar@maven-ai.me"],
    },
  };
  const now = new Date(), id = "test_" + crypto.randomUUID();
  const signature = valid
    ? hooks.sign(id, now, JSON.stringify(payload))
    : "invalid";
  return await call(payload, {
    "svix-id": id,
    "svix-timestamp": String(Math.floor(now.getTime() / 1000)),
    "svix-signature": signature,
  });
}
const previous = new Map(Object.keys(vars).map((k) => [k, Deno.env.get(k)]));
try {
  for (const [key, val] of Object.entries(vars)) Deno.env.set(key, val);
  globalThis.fetch = fake;
  inicial = true;
  assert.equal((await call({ action: "propio" })).status, 403);
  inicial = false;
  assert.equal((await call({ action: "inicio" }, {})).status, 403);
  assert.equal(
    (await call({ action: "alta", alias: "demo", user: other })).status,
    403,
  );
  assert.equal(
    (await call({ action: "estado", box, enabled: false })).status,
    403,
  );
  assert.equal((await call({ action: "propio" })).data.box.id, box);
  assert.equal((await call({ action: "lista", box: other })).status, 403);
  assert.equal(
    (await call({ action: "lista", box, term: "turno" })).data.items[0].unread,
    true,
  );
  assert.equal(
    (await call({ action: "abrir", box, id: file })).data.body,
    "Hola",
  );
  owner = true;
  assert.equal(
    (await call({ action: "abrir", box: other, id: file })).status,
    403,
  );
  allowed = false;
  assert.equal((await call({ action: "inicio" })).status, 403);
  allowed = true;
  const send = {
    action: "enviar",
    event: crypto.randomUUID(),
    box,
    body: "Hola",
    subject: "Prueba",
    from: "otra@maven-ai.me",
    html: "<strong>Hola</strong><script>alert(1)</script>",
    attachments: [{
      filename: "prueba.txt",
      contentBase64: "SG9sYQ==",
      contentType: "text/plain",
    }],
  };
  assert.equal(
    (await call({ ...send, to: "unknown@example.org" })).data.error,
    "restricted",
  );
  assert.equal((await receive("demo@maven-ai.me", false)).status, 403);
  assert.equal((await receive("demo@example.org")).data.ignored, true);
  assert.notEqual(
    (await call({
      ...send,
      to: "tester@example.org",
      bcc: ["otra@example.org"],
    })).status,
    200,
  );
  assert.equal(requests, 0);
  assert.deepEqual((await call({ ...send, to: "tester@example.org" })).data, {
    sent: true,
  });
  assert.deepEqual((await receive("demo@maven-ai.me")).data, {
    received: true,
  });
  assert.equal(requests, 2);
  assert.equal(inserted, 1);
  Deno.env.set("MAVEN_MAIL_EXTERNAL_TENANT", crypto.randomUUID());
  assert.equal(
    (await call({ ...send, to: "other@example.org" })).data.error,
    "restricted",
  );
  Deno.env.set("MAVEN_MAIL_EXTERNAL_TENANT", tenant);
  allowed = false;
  assert.equal((await call({ ...send, to: "other@example.org" })).status, 403);
  allowed = true;
  inicial = true;
  assert.equal((await call({ ...send, to: "other@example.org" })).status, 403);
  inicial = false;
  assert.equal(
    (await call({ ...send, box: other, to: "other@example.org" })).status,
    403,
  );
  assert.equal(requests, 2);
  for (let i = 0; i < 45; i++) {
    aliasActual = "persona." + i;
    destinoEsperado = "destino" + i + "@example.org";
    const r = await call({
      ...send,
      event: crypto.randomUUID(),
      to: destinoEsperado,
    });
    assert.deepEqual(r.data, { sent: true });
  }
  assert.equal(requests, 47);
  const propio = aliasActual + "@maven-ai.me";
  assert.equal(
    (await call({ ...send, to: [propio, propio], cc: [propio], bcc: [propio] }))
      .status,
    200,
  );
  incoming.to = ["alvaro@prueba.maven-ai.me"];
  assert.equal((await receive(incoming.to[0])).status, 200);
  assert.equal(inserted, 2);
  assert.equal((await receive("otra@prueba.maven-ai.me")).data.ignored, true);
  console.log(
    "OK: 45 remitentes simulados. Empresa distinta, buzón ajeno, permiso ausente y clave inicial bloqueados.",
  );
  console.log(
    "OK: sin sesión, rol, lectura cruzada, remitente, lista autorizada, firma, envío y entrada con adjunto simulado.",
  );
} finally {
  globalThis.fetch = realFetch;
  for (const [key, val] of previous) {
    if (val === undefined) Deno.env.delete(key);
    else Deno.env.set(key, val);
  }
}
