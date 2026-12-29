import { strict as assert } from "node:assert";
import { recuperar } from "../functions/forgot-password/index.ts";
const tenant = crypto.randomUUID(),
  id = crypto.randomUUID(),
  url = "https://prueba.invalid";
Deno.env.set("SUPABASE_URL", url);
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "prueba");
Deno.env.set("MAVEN_MAIL_RESEND_KEY", "prueba");
Deno.env.set("MAVEN_MAIL_TENANT", tenant);
let email = "dueno@example.org",
  confirmado: string | undefined,
  permit = true,
  enviados = 0;
globalThis.fetch = async (input, init) => {
  const req = new Request(input, init), u = new URL(req.url);
  const ok = (v: unknown) => Response.json(v);
  const user = {
    email,
    id,
    email_confirmed_at: "2026-01-01",
    app_metadata: { verified_recovery_email: confirmado },
    user_metadata: { verified_recovery_email: "intruso@example.org" },
  };
  if (u.origin === url) {
    if (u.pathname.startsWith("/rest/v1/rpc/")) return ok(permit);
    if (u.pathname.startsWith("/rest/v1/")) return ok([{ user_id: id }]);
    if (u.pathname.includes("generate_link")) {
      return ok({
        ...user,
        action_link: url +
          "/auth/v1/verify?type=recovery&redirect_to=https://app.maven-ai.me/reset-password",
        email_otp: "test",
        hashed_token: "test",
        redirect_to: "https://app.maven-ai.me/reset-password",
        verification_type: "recovery",
      });
    }
    return ok(user);
  }
  assert.equal(u.href, "https://api.resend.com/emails");
  assert.deepEqual((await req.json()).to, [confirmado ?? email]);
  enviados++;
  return ok({});
};
async function request() {
  const r = await recuperar(
    new Request(url, {
      method: "POST",
      body: JSON.stringify({ email, destino: "intruso@example.org" }),
    }),
  );
  assert.deepEqual(await r.json(), { ok: true });
}
await request();
assert.equal(enviados, 1);
email = "equipo@maven-ai.me";
await request();
assert.equal(enviados, 1);
confirmado = "equipo@example.org";
permit = false;
await request();
assert.equal(enviados, 1);
permit = true;
await request();
assert.equal(enviados, 2);
console.log(
  "OK dueño, alternativa protegida, destinatario inyectado ignorado y límite de recuperación.",
);
