import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { Webhook } from "npm:svix@1.76.1";
import { corsFor } from "../_shared/cors.ts";
import {
  asunto,
  direccion,
  dominioMaven,
  entrega,
  exigir,
  Fallo,
  local,
  salida,
  texto,
  uuid,
} from "./reglas.ts";

function config(key: string) {
  const value = Deno.env.get(key);
  exigir(value, "config");
  return value;
}
function datos<T>(q: { data: T; error: { code?: string } | null }) {
  if (q.error) {
    throw new Fallo(q.error.code === "23505" ? "duplicate" : "unavailable");
  }
  return q.data;
}
async function proveedor(
  path: string,
  payload?: Record<string, unknown>,
  intento?: string,
) {
  const response = await fetch("https://api.resend.com/" + path, {
    signal: AbortSignal.timeout(12000),
    method: payload ? "POST" : "GET",
    headers: {
      "Authorization": "Bearer " + config("MAVEN_MAIL_RESEND_KEY"),
      "Content-Type": "application/json",
      ...(intento ? { "Idempotency-Key": intento } : {}),
    },
    body: payload ? JSON.stringify(payload) : undefined,
  });
  exigir(response.ok, "provider");
  return await response.json();
}
type Adjunto = { id: string; filename?: string };
type Evento = { type: string; data: { email_id: string; to: string[] } };
function firmado(req: Request, body: string): Evento {
  const wh = new Webhook(config("MAVEN_MAIL_SIGNING_SECRET"));
  try {
    return wh.verify(body, Object.fromEntries(req.headers)) as Evento;
  } catch {
    throw new Fallo("forbidden");
  }
}
export async function atender(req: Request) {
  const headers = {
    ...corsFor(req),
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
  };
  const json = (value: unknown, status = 200) =>
    new Response(JSON.stringify(value), { status, headers });
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return json({}, 405);
  const entrada = req.headers.has("svix-signature");
  try {
    const domain = dominioMaven(config("MAVEN_MAIL_DOMAIN"));
    const tenant = uuid(config("MAVEN_MAIL_TENANT"));
    const url = config("SUPABASE_URL");
    const db = createClient(url, config("SUPABASE_SERVICE_ROLE_KEY"), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const boxes = () =>
      db.from("mm_boxes").select("id,local_part,user_id,enabled").eq(
        "tenant_id",
        tenant,
      ).eq("domain", domain);
    async function miembro(user: string) {
      const [member, profile, permiso] = await Promise.all([
        db.from("tenant_members").select("user_id").eq("tenant_id", tenant).eq(
          "user_id",
          user,
        ).maybeSingle(),
        db.from("profiles").select("id").eq("id", user).is("deleted_at", null)
          .maybeSingle(),
        db.rpc("has_permission", {
          _user_id: user,
          _module: "Correo",
          _submodule: null,
        }),
      ]);
      return !!datos(member) && !!datos(profile) && datos(permiso) === true;
    }
    async function activa() {
      exigir(
        datos(
          await db.from("tenants").select("id").eq("id", tenant).eq(
            "active",
            true,
          ).maybeSingle(),
        ),
        "forbidden",
      );
    }
    if (entrada) {
      const ev = firmado(req, await req.text());
      if (ev.type !== "email.received") return json({ ignored: true });
      const alias = entrega(ev.data.to, domain);
      if (!alias) return json({ ignored: true });
      await activa();
      const box = datos(
        await boxes().eq("enabled", true).eq("local_part", alias).maybeSingle(),
      );
      if (!box || !await miembro(box.user_id)) return json({ ignored: true });
      const id = uuid(ev.data.email_id);
      const mail = await proveedor(
        "emails/receiving/" + id + "?html_format=cid",
      );
      exigir(mail.id === id && entrega(mail.to, domain) === alias, "provider");
      // El texto se muestra escapado en React. Nunca se monta HTML recibido.
      const body = String(
        mail.text || String(mail.html ?? "").replace(/<[^>]*>/g, " "),
      ).replaceAll("\0", "").slice(0, 200000);
      const attachments = (mail.attachments ?? []).map((a: Adjunto) => ({
        id: uuid(a.id),
        filename: String(a.filename || a.id).slice(0, 200),
      }));
      datos(
        await db.from("mm_messages").upsert({
          tenant_id: tenant,
          box_id: box.id,
          direction: "in",
          event_id: id,
          provider_id: id,
          peer: String(mail.from).slice(0, 320),
          subject: String(mail.subject ?? "").slice(0, 500),
          body,
          attachments,
          status: "received",
        }, { onConflict: "box_id,direction,event_id", ignoreDuplicates: true }),
      );
      return json({ received: true });
    }
    const auth = req.headers.get("Authorization") ?? "";
    exigir(auth.startsWith("Bearer "), "forbidden");
    const session = createClient(url, config("SUPABASE_ANON_KEY"), {
      global: { headers: { Authorization: auth } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: { user }, error } = await session.auth.getUser(auth.slice(7));
    exigir(!error && user, "forbidden");
    const actor = user.id;
    exigir(
      datos(await session.rpc("current_tenant_id")) === tenant &&
        await miembro(actor),
      "forbidden",
    );
    await activa();
    const b = await req.json();
    if (b.action === "propio") {
      const mine = datos(
        await boxes().eq("user_id", actor).eq("enabled", true).limit(2),
      );
      exigir((mine?.length ?? 0) <= 1, "config");
      return json({ box: mine?.[0] ?? null, domain, actor });
    }
    if (["inicio", "alta", "estado"].includes(b.action)) {
      const owner = !!datos(
        await db.from("tenant_owners").select("user_id").eq("tenant_id", tenant)
          .eq("user_id", actor).maybeSingle(),
      );
      if (b.action === "alta") {
        exigir(owner, "forbidden");
        const target = uuid(b.user);
        exigir(await miembro(target), "permission");
        datos(
          await db.from("mm_boxes").insert({
            tenant_id: tenant,
            user_id: target,
            created_by: actor,
            local_part: local(b.alias),
            domain,
          }),
        );
      } else if (b.action === "estado") {
        exigir(owner && typeof b.enabled === "boolean", "forbidden");
        datos(
          await db.from("mm_boxes").update({ enabled: b.enabled }).eq(
            "tenant_id",
            tenant,
          ).eq("domain", domain).eq("id", uuid(b.box)).select("id").single(),
        );
      }
      const list = datos(
        await (owner
          ? boxes()
          : boxes().eq("user_id", actor).eq("enabled", true)).order(
            "local_part",
          ),
      );
      let people: { id: string; full_name: string }[] = [];
      if (owner) {
        const members = datos(
          await db.from("tenant_members").select("user_id").eq(
            "tenant_id",
            tenant,
          ),
        );
        people = datos(
          await db.from("profiles").select("id,full_name").in(
            "id",
            (members ?? []).map((m) => m.user_id),
          ).is("deleted_at", null).order("full_name"),
        ) ?? [];
      }
      return json({
        domain,
        owner,
        actor,
        people,
        boxes: list,
        external: !!Deno.env.get("MAVEN_MAIL_RESEND_KEY") &&
          !!Deno.env.get("MAVEN_MAIL_ALLOW"),
      });
    }
    const box = datos(
      await boxes().eq("id", uuid(b.box)).eq("user_id", actor).eq(
        "enabled",
        true,
      ).maybeSingle(),
    );
    exigir(box, "forbidden");
    const messages = <T extends string>(fields: T) =>
      db.from("mm_messages").select(fields, { count: "exact" }).eq(
        "tenant_id",
        tenant,
      ).eq(
        "box_id",
        box.id,
      );
    if (b.action === "lista") {
      const offset = Number(b.offset ?? 0);
      exigir(Number.isSafeInteger(offset) && offset >= 0);
      const term = b.term ?? "";
      exigir(typeof term === "string" && term.length <= 80);
      let q = messages("id,peer,subject,status,created_at,snippet,read_at")
        .eq("direction", b.sent ? "out" : "in");
      if (b.read === "unread") q = q.is("read_at", null);
      if (b.read === "read") q = q.not("read_at", "is", null);
      if (term) {
        exigir(!term.includes("*"));
        q = q.ilike("search_text", "%" + term.replace(/[\\%_]/g, "\\$&") + "%");
      }
      const result = await q.order("created_at", { ascending: false }).order(
        "id",
        {
          ascending: false,
        },
      ).range(offset, offset + 49);
      const rows = datos(result);
      return json({
        total: result.count ?? rows?.length ?? 0,
        items: (rows ?? []).map((row) => ({
          ...row,
          unread: !b.sent && !row.read_at,
        })),
      });
    }
    if (b.action === "abrir" || b.action === "adjunto") {
      const msg = datos(
        await db.from("mm_messages").select(
          "body,attachments,provider_id,direction,read_at,peer,subject,created_at",
        ).eq(
          "tenant_id",
          tenant,
        ).eq("box_id", box.id).eq("id", uuid(b.id)).single(),
      );
      exigir(msg, "unavailable");
      if (b.action === "abrir") {
        if (b.peek !== true && msg.direction === "in" && !msg.read_at) {
          datos(
            await db.from("mm_messages").update({
              read_at: new Date().toISOString(),
            })
              .eq("tenant_id", tenant).eq("box_id", box.id).eq("id", uuid(b.id))
              .is("read_at", null),
          );
        }
        return json({
          body: msg.body,
          attachments: msg.attachments,
          peer: msg.peer,
          subject: msg.subject,
          created_at: msg.created_at,
          direction: msg.direction,
        });
      }
      const file = uuid(b.file);
      exigir(msg.attachments.some((a: Adjunto) => a.id === file), "forbidden");
      const info = await proveedor(
        "emails/receiving/" + uuid(msg.provider_id) + "/attachments/" + file,
      );
      exigir(new URL(info.download_url).protocol === "https:", "provider");
      return json({ url: info.download_url });
    }
    exigir(b.action === "enviar");
    const to = direccion(b.to),
      subject = asunto(b.subject),
      body = texto(b.body, 50000),
      event = uuid(b.event);
    const dest = salida(
      to,
      domain,
      (Deno.env.get("MAVEN_MAIL_ALLOW") || "").toLowerCase().split(",").map(
        (s) => s.trim(),
      ),
    );
    if (dest) {
      const other = datos(
        await boxes().eq("local_part", dest).eq("enabled", true).maybeSingle(),
      );
      exigir(other && await miembro(other.user_id), "unknown");
      datos(
        await db.rpc("mm_internal", {
          p_tenant: tenant,
          p_sender: box.id,
          p_receiver: other.id,
          p_actor: actor,
          p_event: event,
          p_subject: subject,
          p_body: body,
        }),
      );
    } else {
      config("MAVEN_MAIL_RESEND_KEY");
      const pending = datos(
        await db.from("mm_messages").insert({
          tenant_id: tenant,
          box_id: box.id,
          direction: "out",
          event_id: event,
          peer: to,
          subject,
          body,
          status: "pending",
        }).select("id").single(),
      );
      exigir(pending, "unavailable");
      const result = await proveedor("emails", {
        from: box.local_part + "@" + domain,
        to: [to],
        subject,
        text: body,
      }, pending.id);
      datos(
        await db.from("mm_messages").update({
          status: "accepted",
          provider_id: uuid(result.id),
        }).eq("id", pending.id).eq("tenant_id", tenant),
      );
    }
    return json({ sent: true });
  } catch (e) {
    const error = e instanceof Fallo ? e.message : "unavailable";
    return json({ error }, error === "forbidden" ? 403 : entrada ? 503 : 400);
  }
}
if (import.meta.main) Deno.serve(atender);
