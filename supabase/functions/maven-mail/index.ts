import {
  carpeta,
  carpetas,
  formato,
  movimiento,
  uid,
} from "./compatibilidad.ts";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { Webhook } from "npm:svix@1.76.1";
import { corsFor } from "../_shared/cors.ts";
import {
  asunto,
  destinatariosEntrada,
  destinos,
  direccion,
  dominioMaven,
  encabezados,
  exigir,
  Fallo,
  idInternet,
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
      "Authorization": "Bearer " +
        config(payload ? "MAVEN_MAIL_RESEND_KEY" : "MAVEN_MAIL_RECEIVE_KEY"),
      "Content-Type": "application/json",
      ...(intento ? { "Idempotency-Key": intento } : {}),
    },
    body: payload ? JSON.stringify(payload) : undefined,
  });
  exigir(response.ok, "provider");
  return await response.json();
}
type Adjunto = {
  id: string;
  filename?: string;
  content_type?: string;
  size?: number;
  content_id?: string;
};
type Evento = {
  type: string;
  data: { email_id: string; received_for?: string[]; message_id?: string };
};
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
    // Activación explícita por empresa. Cambiar de empresa no hereda el permiso.
    const externa = Deno.env.get("MAVEN_MAIL_EXTERNAL_TENANT") === tenant;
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
      // El sobre firmado determina la entrega, incluso para copias ocultas.
      // Los encabezados visibles del remitente nunca autorizan otra bandeja.
      exigir(Array.isArray(ev.data.received_for), "provider");
      const destinosFirmados = destinatariosEntrada({
        to: ev.data.received_for,
      }, domain);
      if (!destinosFirmados.length) return json({ ignored: true });
      await activa();
      const id = uuid(ev.data.email_id);
      const mail = await proveedor(
        "emails/receiving/" + id + "?html_format=cid",
      );
      exigir(mail.id === id, "provider");
      const comprobados = Array.isArray(mail.received_for)
        ? new Set(destinatariosEntrada({ to: mail.received_for }, domain))
        : null;
      const aliases = new Set<string>();
      for (const destino of destinosFirmados) {
        if (comprobados) exigir(comprobados.has(destino), "provider");
        try {
          aliases.add(local(destino.split("@")[0]));
        } catch { /* Sin buzón. */ }
      }
      exigir(aliases.size > 0, "provider");
      const headers = new Map(
        Object.entries(mail.headers ?? {}).map((
          [k, v],
        ) => [k.toLowerCase(), v]),
      );
      const original = idInternet(mail.message_id) ??
        idInternet(headers.get("message-id")) ?? idInternet(ev.data.message_id);
      const para = encabezados(mail.to).join(", ");
      const cc = encabezados(mail.cc).join(", ");
      // El lector solo recibe HTML saneado y una alternativa en texto.
      const body = String(
        mail.text || String(mail.html ?? "").replace(/<[^>]*>/g, " "),
      ).replaceAll("\0", "").slice(0, 200000);
      const attachments = (mail.attachments ?? []).map((a: Adjunto) => ({
        id: uuid(a.id),
        contentType: a.content_type || "application/octet-stream",
        sizeBytes: Number(a.size) || 0,
        contentId: a.content_id || null,
        filename: String(a.filename || a.id).slice(0, 200),
      }));
      let copias = 0;
      for (const alias of aliases) {
        const box = datos(
          await boxes().eq("enabled", true).eq("local_part", alias)
            .maybeSingle(),
        );
        if (!box || !await miembro(box.user_id)) continue;
        datos(
          await db.from("mm_messages").upsert({
            recipients: para,
            cc,
            internet_id: original,
            tenant_id: tenant,
            box_id: box.id,
            direction: "in",
            folder: "INBOX",
            ...formato({
              html: String(mail.html ?? "").slice(0, 500000),
              in_reply_to: headers.get("in-reply-to"),
              references: headers.get("references"),
            }),
            event_id: id,
            provider_id: id,
            peer: String(mail.from).slice(0, 320),
            subject: String(mail.subject ?? "").slice(0, 500),
            body,
            attachments,
            status: "received",
          }, {
            onConflict: "box_id,direction,event_id",
            ignoreDuplicates: true,
          }),
        );
        copias++;
      }
      return json(copias ? { received: true } : { ignored: true });
    }
    const auth = req.headers.get("Authorization") ?? "";
    exigir(auth.startsWith("Bearer "), "forbidden");
    const session = createClient(url, config("SUPABASE_ANON_KEY"), {
      global: { headers: { Authorization: auth } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: { user }, error } = await session.auth.getUser(auth.slice(7));
    exigir(!error && user, "forbidden");
    exigir(user.app_metadata?.cambio_inicial !== true, "forbidden");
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
          (externa || !!Deno.env.get("MAVEN_MAIL_ALLOW")),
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
    const scope = { p_tenant: tenant, p_box: box.id, p_actor: actor };
    if (b.action === "carpetas") {
      const rows = datos(await db.rpc("mm_folders", scope)) as {
        folder: string;
        unread: number;
      }[];
      return json({
        folders: carpetas.map((folder) => ({
          folder,
          unread: Number(rows.find((r) => r.folder === folder)?.unread ?? 0),
        })),
      });
    }
    if (b.action === "bulk" || b.action === "delete_draft") {
      const mov = b.action === "bulk" ? movimiento(b) : {
        p_folder: "Borrador",
        p_uids: [uid(b.uid)],
        p_op: "move",
        p_dest: "Descartado",
        p_wake: null,
      };
      const afectados = datos(await db.rpc("mm_bulk", { ...scope, ...mov }));
      return json({
        ok: true,
        afectados,
        ...(mov.p_dest && mov.p_dest !== "Descartado"
          ? {
            destino: {
              folder: mov.p_dest,
              uidvalidity: 1,
              mapa: mov.p_uids.map((n) => [n, n]),
            },
          }
          : {}),
      });
    }
    if (b.action === "save_draft") {
      const destinatarios = (r: unknown) => {
        exigir(Array.isArray(r) && r.length <= 50);
        return r.map(direccion).join(", ");
      };
      const subject = String(b.subject ?? "");
      const body = String(b.text ?? "");
      exigir(
        subject.length <= 200 && !/[\r\n]/.test(subject) &&
          body.length <= 50000,
      );
      const draft = {
        peer: destinatarios(b.to ?? []),
        cc: destinatarios(b.cc ?? []),
        bcc: destinatarios(b.bcc ?? []),
        subject,
        body,
        ...formato(b),
        created_at: new Date().toISOString(),
      };
      const saved = b.uid == null
        ? db.from("mm_messages").insert({
          ...draft,
          tenant_id: tenant,
          box_id: box.id,
          folder: "Borrador",
          direction: "draft",
          event_id: crypto.randomUUID(),
          status: "draft",
          read_at: new Date().toISOString(),
        })
        : db.from("mm_messages").update(draft).eq("tenant_id", tenant).eq(
          "box_id",
          box.id,
        ).eq("folder", "Borrador").eq("direction", "draft").eq(
          "uid",
          uid(b.uid),
        );
      const row = datos(await saved.select("uid").single());
      exigir(row);
      return json({ ok: true, uid: row.uid });
    }
    if (b.action === "download_attachment") {
      const row = datos(
        await messages("attachments,files,provider_id").eq("uid", uid(b.uid))
          .eq("folder", carpeta(b.folder)).single(),
      );
      const i = b.attachment_index;
      exigir(
        row && Number.isSafeInteger(i) && i >= 0 && i < row.attachments.length,
      );
      if (row.files[i]) return json(row.files[i]);
      const part = row.attachments[i];
      const result = await proveedor(
        "emails/receiving/" + uuid(row.provider_id) + "/attachments/" +
          uuid(part.id),
      );
      const link = new URL(result.download_url);
      exigir(
        link.protocol === "https:" && !link.username && !link.password,
        "provider",
      );
      // Solo la URL temporal entregada por el proveedor para este adjunto.
      return json({
        filename: part.filename,
        contentType: part.contentType,
        downloadUrl: link.href,
      });
    }
    if (b.action === "lista") {
      const offset = Number(b.offset ?? 0);
      exigir(Number.isSafeInteger(offset) && offset >= 0);
      const term = b.term ?? "";
      exigir(typeof term === "string" && term.length <= 80);
      let q = messages(
        "id,uid,folder,direction,recipients,internet_id,cc,event_id,thread_parent,thread_refs,peer,subject,status,created_at,snippet,read_at",
      )
        .eq("folder", carpeta(b.folder ?? (b.sent ? "Enviado" : "INBOX")));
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
          unread: !row.read_at,
        })),
      });
    }
    if (b.action === "abrir" || b.action === "adjunto") {
      const msg = datos(
        await db.from("mm_messages").select(
          "body,html,remote_images,recipients,cc,bcc,folder,attachments,provider_id,direction,read_at,peer,subject,created_at",
        ).eq(
          "tenant_id",
          tenant,
        ).eq("box_id", box.id).eq("id", uuid(b.id)).neq("folder", "Descartado")
          .single(),
      );
      exigir(msg, "unavailable");
      if (b.action === "abrir") {
        if (b.peek !== true && !msg.read_at) {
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
          html: msg.html,
          remote_images: msg.remote_images,
          folder: msg.folder,
          cc: msg.cc,
          bcc: msg.direction === "draft" ? msg.bcc : undefined,
          recipients: msg.recipients,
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
    const meta = formato(b);
    exigir(!b.menciones?.length);
    const { to, cc, bcc, all } = destinos(b);
    const subject = asunto(b.subject || "(sin asunto)"),
      body = !b.body?.trim() && (meta.files.length || meta.html)
        ? ""
        : texto(b.body, 50000),
      event = uuid(b.event);
    const permitidos = (Deno.env.get("MAVEN_MAIL_ALLOW") || "").toLowerCase()
      .split(",").map((s) => s.trim());
    const localParts = all.map((d) => salida(d, domain, permitidos, externa))
      .filter((a): a is string => a !== null);
    const fuera = (d: string) => !d.endsWith("@" + domain);
    const externos = to.filter(fuera);
    const copias = cc.filter(fuera);
    const ocultas = bcc.filter(fuera);
    const hayExternos = externos.length + copias.length + ocultas.length > 0;
    // Resend exige Para. No convertir una copia oculta en una dirección visible.
    if (!externos.length && copias.length) externos.push(copias.shift()!);
    exigir(!hayExternos || externos.length > 0, "invalid");
    if (hayExternos) config("MAVEN_MAIL_RESEND_KEY");
    const receptores = [];
    if (localParts.length) {
      const rows = datos(
        await boxes().eq("enabled", true).in("local_part", localParts),
      );
      exigir(rows && rows.length === localParts.length, "unknown");
      for (const row of rows) {
        exigir(
          localParts.includes(row.local_part) && await miembro(row.user_id),
          "unknown",
        );
        receptores.push(row);
      }
    }
    const base = {
      tenant_id: tenant,
      event_id: event,
      subject,
      body,
      ...meta,
      cc: cc.join(", "),
      recipients: to.join(", "),
    };
    const remitente = box.local_part + "@" + domain;
    const out = {
      ...base,
      box_id: box.id,
      direction: "out",
      folder: "Enviado",
      peer: base.recipients,
      bcc: bcc.join(", "),
      read_at: new Date().toISOString(),
      status: hayExternos ? "pending" : "accepted",
    };
    const internas = receptores.map((r) => ({
      ...base,
      box_id: r.id,
      direction: "in",
      folder: "INBOX",
      peer: remitente,
      status: "received",
      bcc: "",
      read_at: null,
    }));
    // Un único insert atómico para todo el grupo interno. Las copias ocultas
    // solo aparecen en la fila privada del remitente.
    if (!hayExternos) {
      datos(await db.from("mm_messages").insert([out, ...internas]));
    } else {
      const pending = datos(
        await db.from("mm_messages").insert(out).select("id").single(),
      );
      exigir(pending, "unavailable");
      const result = await proveedor("emails", {
        from: box.local_part + "@" + domain,
        to: externos,
        ...(copias.length ? { cc: copias } : {}),
        ...(ocultas.length ? { bcc: ocultas } : {}),
        subject,
        text: body || undefined,
        html: meta.html || undefined,
        ...(meta.files.length
          ? {
            attachments: meta.files.map((a) => ({
              filename: a.filename,
              content: a.contentBase64,
              content_type: a.contentType,
              content_id: a.contentId,
            })),
          }
          : {}),
        ...(meta.thread_parent
          ? {
            headers: {
              "In-Reply-To": meta.thread_parent,
              References: meta.thread_refs.join(" ") || meta.thread_parent,
            },
          }
          : {}),
      }, pending.id);
      if (internas.length) datos(await db.from("mm_messages").insert(internas));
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
