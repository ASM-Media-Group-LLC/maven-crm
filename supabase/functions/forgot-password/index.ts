import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { corsFor } from "../_shared/cors.ts";
function direccion(value: unknown) {
  if (
    typeof value !== "string" || value.length > 254 ||
    !/^[^@\s<>,;]+@[^@\s<>,;]+\.[^@\s<>,;]+$/.test(value.trim())
  ) throw new Error();
  return value.trim().toLowerCase();
}

// El formulario nunca recibe la dirección alterna ni decide el destino.
// Auth confirma la identidad. La función SQL valida empresa y limita solicitudes.
export async function recuperar(req: Request) {
  const headers = { ...corsFor(req), "Cache-Control": "no-store" };
  const neutral = () => Response.json({ ok: true }, { headers });
  const caido = () => Response.json({ ok: false }, { headers, status: 503 });
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") {
    return new Response(null, { status: 405, headers });
  }
  let email: string;
  try {
    email = direccion((await req.json()).email);
  } catch {
    return neutral();
  }
  const url = Deno.env.get("SUPABASE_URL");
  const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const key = Deno.env.get("MAVEN_MAIL_RESEND_KEY");
  const tenant = Deno.env.get("MAVEN_MAIL_TENANT");
  if (!url || !secret || !key || !tenant) return caido();
  const client = createClient(url, secret, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  try {
    // Las cuentas corporativas se buscan por su propio buzón. Las de dueño
    // pueden usar como inicio de sesión su dirección externa verificada.
    const interno = email.endsWith("@maven-ai.me");
    const ids = interno
      ? await client.from("mm_boxes").select("user_id").eq("tenant_id", tenant)
        .eq("enabled", true).eq("domain", "maven-ai.me").eq(
          "local_part",
          email.split("@")[0],
        )
      : await client.from("tenant_owners").select("user_id").eq(
        "tenant_id",
        tenant,
      );
    if (ids.error) return caido();
    let usuario;
    for (const id of ids.data) {
      const { data: { user } } = await client.auth.admin.getUserById(
        id.user_id,
      );
      if (user && user.email?.toLowerCase() === email) {
        usuario = user;
        break;
      }
    }
    if (
      !usuario || !usuario.email_confirmed_at ||
      usuario.app_metadata?.cambio_inicial ||
      (usuario.banned_until && Date.parse(usuario.banned_until) > Date.now())
    ) return neutral();
    // Solo valores verificados del servidor. Los datos editables por el usuario
    // o un campo cargado por un administrador no prueban el control del correo.
    const destino = interno
      ? usuario.app_metadata?.verified_recovery_email
      : email;
    if (!destino) return neutral();
    const para = direccion(destino);
    if (/@(?:[^@]+\.)?maven-ai\.me$/.test(para)) return neutral();
    const r = await client.rpc("mm_recovery_permit", {
      actor: usuario.id,
      p_tenant: tenant,
    });
    if (r.error || r.data !== true) return neutral();
    const redirectTo = "https://app.maven-ai.me/reset-password";
    const { data, error } = await client.auth.admin.generateLink({
      type: "recovery",
      email,
      options: { redirectTo },
    });
    if (
      error || data.user?.id !== usuario.id ||
      data.user?.email?.toLowerCase() !== email
    ) throw new Error();
    const link = new URL(data.properties.action_link);
    if (
      link.origin !== new URL(url).origin ||
      link.searchParams.get("type") !== "recovery" ||
      link.searchParams.get("redirect_to") !== redirectTo
    ) throw new Error();
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: "Maven <noreply@maven-ai.me>",
        to: [para],
        subject: "Recupera tu contraseña de Maven",
        text:
          "Para cambiar tu contraseña, abre este enlace de un solo uso. Si no lo solicitaste, ignora el mensaje. No compartas este enlace.\n\n" +
          link.href,
      }),
    });
    if (!res.ok) throw new Error();
  } catch {
    // Mismo resultado público para no revelar cuentas. Sin direcciones ni enlaces en registros.
    console.error("No se pudo completar la recuperación de Maven.");
  }
  return neutral();
}
if (import.meta.main) Deno.serve(recuperar);
