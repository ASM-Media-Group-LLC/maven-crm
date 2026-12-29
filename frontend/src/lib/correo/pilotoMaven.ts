// Solo para el entorno aislado. La interfaz y el editor siguen siendo los de Correo.
// Nunca reenviar una operación no implementada al proveedor anterior.
import type {
  Mailbox,
  MailMessage,
  MailSummary,
  OutgoingMail,
} from "@/hooks/useMailbox";
import { supabase } from "@/integrations/supabase/client";
import { traducir } from "@/lib/i18n";

export const activo = () => import.meta.env.VITE_MAVEN_MAIL === "true";
type Propio = {
  actor: string;
  box: { id: string; local_part: string; user_id: string } | null;
  domain: string;
};
type Item = {
  id: string;
  subject: string;
  peer: string;
  uid: number;
  direction: "in" | "out" | "draft";
  folder: string;
  event_id: string;
  cc?: string;
  bcc?: string;
  recipients?: string | null;
  internet_id?: string | null;
  thread_parent?: string;
  thread_refs?: string[];
  html?: string | null;
  remote_images?: number;
  created_at: string;
  unread: boolean;
  snippet: string;
  status: string;
};
const fallo = () => new Error(traducir("mail.maven.pilotLimit"));
async function pedir<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("maven-mail", {
    body,
  });
  if (error || !data || data.error) {
    // En respuestas HTTP 4xx la función devuelve el motivo en el cuerpo.
    // Mostrar solo mensajes propios, nunca la respuesta del proveedor.
    let codigo: unknown = data?.error;
    if (error?.context instanceof Response) {
      try {
        codigo = (await error.context.clone().json())?.error;
      } catch {
        codigo = undefined;
      }
    }
    switch (codigo) {
      case "restricted":
      case "unknown":
      case "forbidden":
      case "invalid":
      case "duplicate":
      case "provider":
      case "config":
        throw new Error(traducir(`mail.maven.${codigo}`));
      default:
        throw new Error(traducir(body.action === "enviar" ? "mail.maven.sendUnconfirmed" : "mail.maven.error"));
    }
  }
  return data as T;
}
async function propio(expected?: string) {
  const { box, domain, actor } = await pedir<Propio>({ action: "propio" });
  if (
    (expected && actor !== expected) || (box && box.user_id !== actor) ||
    domain !== "maven-ai.me"
  ) throw new Error(traducir("mail.maven.forbidden"));
  return box ? { id: box.id, address: box.local_part + "@" + domain } : null;
}
async function exigirBuzon() {
  const box = await propio();
  if (!box) throw new Error(traducir("mail.maven.none"));
  return box;
}
export async function buzon(expected?: string): Promise<Mailbox | null> {
  const box = await propio(expected);
  return box
    ? {
      email_address: box.address,
      created_at: "",
      last_used_at: null,
      is_active: true,
      has_error: false,
    }
    : null;
}
export async function carpetas() {
  const box = await exigirBuzon();
  return (await pedir<{ folders: { folder: string; unread: number }[] }>({
    action: "carpetas",
    box: box.id,
  })).folders;
}
export async function lista(
  folder: string,
  page: number,
  read?: "unread" | "read",
  tab?: string,
  term = "",
): Promise<{ messages: MailSummary[]; total: number }> {
  const sent = folder === "Enviado";
  if (
    tab && tab !== "principal"
  ) return { messages: [], total: 0 };
  const box = await exigirBuzon();
  const { items, total } = await pedir<{ items: Item[]; total: number }>({
    action: "lista",
    box: box.id,
    sent,
    folder,
    read,
    term,
    offset: page * 50,
  });
  return {
    total,
    messages: items.map((m) => ({
      id: m.id,
      folder,
      origen: "cache",
      uid: m.uid,
      cc: m.cc,
      messageId: m.internet_id || (m.event_id ? "<" + m.event_id + "@maven-ai.me>" : undefined),
      inReplyTo: m.thread_parent || undefined,
      refs: m.thread_refs,
      from: (m.direction ? m.direction !== "in" : sent) ? box.address : m.peer,
      to: m.recipients ?? ((m.direction ? m.direction !== "in" : sent) ? m.peer : box.address),
      subject: m.subject,
      date: m.created_at,
      unread: m.unread,
      snippet: m.status === "pending"
        ? traducir("mail.maven.pending")
        : m.snippet,
    })),
  };
}
export async function leer(id: string, peek: boolean): Promise<MailMessage> {
  const box = await exigirBuzon();
  const m = await pedir<
    Item & {
      direction: string;
      body: string;
      attachments: MailMessage["attachments"];
    }
  >({ action: "abrir", box: box.id, id, peek });
  const sent = m.direction === "out";
  return {
    folder: m.folder || (sent ? "Enviado" : "INBOX"),
    subject: m.subject,
    date: m.created_at,
    from: (m.direction ? m.direction !== "in" : sent) ? box.address : m.peer,
    to: m.recipients ?? ((m.direction ? m.direction !== "in" : sent) ? m.peer : box.address),
    cc: m.cc || "",
    bcc: m.direction === "draft" ? m.bcc : undefined,
    html: m.html ?? null,
    text: m.body,
    remote_images: m.remote_images ?? 0,
    truncated: false,
    attachments: m.attachments,
  };
}
async function adjunto<T>(body: Record<string, unknown>) {
  const file = await pedir<
    {
      filename: string;
      contentType: string;
      downloadUrl?: string;
      contentBase64?: string;
    }
  >(body);
  if (file.downloadUrl) {
    const url = new URL(file.downloadUrl);
    if (url.protocol !== "https:") throw fallo();
    const res = await fetch(url, {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
    });
    if (!res.ok) throw new Error(traducir("mail.maven.error"));
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length > 20 * 1024 * 1024) throw fallo();
    let raw = "";
    for (let i = 0; i < bytes.length; i += 16384) {
      raw += String.fromCharCode(...bytes.subarray(i, i + 16384));
    }
    file.contentBase64 = btoa(raw);
  }
  if (typeof file.contentBase64 !== "string") throw fallo();
  return {
    filename: file.filename,
    contentType: file.contentType,
    contentBase64: file.contentBase64,
  } as T;
}
export async function operacion<T>(body: Record<string, unknown>): Promise<T> {
  if (
    ["bulk", "save_draft", "delete_draft", "download_attachment"].includes(
      String(body.action),
    )
  ) {
    const box = await exigirBuzon();
    const args = { ...body, box: box.id };
    return body.action === "download_attachment"
      ? adjunto<T>(args)
      : pedir<T>(args);
  }
  if (body.action !== "send") throw fallo();
  const mail = body as unknown as OutgoingMail;
  if (
    !mail.to?.length || mail.to.length + (mail.cc?.length ?? 0) + (mail.bcc?.length ?? 0) > 50 ||
    mail.menciones?.length ||
    mail.attachments?.some((a) =>
      !a?.filename || typeof a.contentBase64 !== "string"
    ) ||
    (!mail.text?.trim() && !mail.attachments?.length && !mail.html)
  ) throw fallo();
  const box = await exigirBuzon();
  const result = await pedir<{ sent: boolean }>({
    action: "enviar",
    box: box.id,
    to: mail.to.length === 1 ? mail.to[0] : mail.to,
    cc: mail.cc ?? [],
    bcc: mail.bcc ?? [],
    body: mail.text ?? "",
    subject: mail.subject,
    html: mail.html,
    attachments: mail.attachments,
    in_reply_to: mail.in_reply_to,
    references: mail.references,
    event: crypto.randomUUID(),
  });
  if (!result.sent) throw new Error(traducir("mail.maven.error"));
  return { ok: true, from: box.address, to: mail.to } as T;
}
