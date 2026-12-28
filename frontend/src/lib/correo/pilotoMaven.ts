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
    throw new Error(traducir("mail.maven.error"));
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
  const { total } = await lista("INBOX", 0, "unread");
  return [
    "INBOX",
    "Enviado",
    "Borrador",
    "Correo no deseado",
    "Papelera",
    "Archive",
  ].map((folder) => ({ folder, unread: folder === "INBOX" ? total : 0 }));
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
    (!sent && folder !== "INBOX") || (tab && tab !== "principal") ||
    (sent && read === "unread")
  ) return { messages: [], total: 0 };
  const box = await exigirBuzon();
  const { items, total } = await pedir<{ items: Item[]; total: number }>({
    action: "lista",
    box: box.id,
    sent,
    read: sent ? undefined : read,
    term,
    offset: page * 50,
  });
  return {
    total,
    messages: items.map((m) => ({
      id: m.id,
      folder,
      origen: "cache",
      inReplyTo: undefined,
      refs: undefined,
      from: sent ? box.address : m.peer,
      to: sent ? m.peer : box.address,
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
      attachments: { filename: string }[];
    }
  >({ action: "abrir", box: box.id, id, peek });
  const sent = m.direction === "out";
  return {
    folder: sent ? "Enviado" : "INBOX",
    subject: m.subject,
    date: m.created_at,
    from: sent ? box.address : m.peer,
    to: sent ? m.peer : box.address,
    cc: "",
    html: null,
    text: m.body,
    remote_images: 0,
    truncated: false,
    attachments: m.attachments.map((a) => ({
      filename: a.filename,
      sizeBytes: 0,
      contentType: "application/octet-stream",
      contentId: null,
    })),
  };
}
export async function operacion<T>(body: Record<string, unknown>): Promise<T> {
  if (body.action !== "send") throw fallo();
  const mail = body as unknown as OutgoingMail;
  if (
    mail.to?.length !== 1 || mail.cc?.length || mail.bcc?.length ||
    mail.attachments?.length || mail.menciones?.length || !mail.text?.trim()
  ) throw fallo();
  const box = await exigirBuzon();
  const result = await pedir<{ sent: boolean }>({
    action: "enviar",
    box: box.id,
    to: mail.to[0],
    body: mail.text,
    subject: mail.subject,
    event: crypto.randomUUID(),
  });
  if (!result.sent) throw new Error(traducir("mail.maven.error"));
  return { ok: true, from: box.address, to: mail.to } as T;
}
