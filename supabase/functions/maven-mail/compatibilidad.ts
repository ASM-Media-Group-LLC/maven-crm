import { sanitizeEmailHtml } from "../_shared/html-sanitize.ts";
import { revisarAdjuntos } from "../_shared/correo-adjuntos.ts";
import { exigir } from "./reglas.ts";

export const carpetas = [
  "INBOX",
  "Enviado",
  "Borrador",
  "Correo no deseado",
  "Papelera",
  "Archive",
  "Snoozed",
];
export function carpeta(f: unknown): string {
  exigir(typeof f === "string" && carpetas.includes(f));
  return f;
}
export function uid(n: unknown): number {
  exigir(
    typeof n === "number" && Number.isSafeInteger(n) && n > 0 &&
      n <= 2147483647,
  );
  return n;
}
export function movimiento(b: Record<string, unknown>) {
  const folder = carpeta(b.folder);
  exigir(Array.isArray(b.uids) && b.uids.length > 0 && b.uids.length <= 500);
  const uids = [...new Set(b.uids.map(uid))];
  const op = b.op;
  const dest = op === "archive"
    ? "Archive"
    : op === "spam"
    ? "Correo no deseado"
    : op === "delete"
    ? (folder === "Papelera" ? "Descartado" : "Papelera")
    : op === "snooze"
    ? "Snoozed"
    : op === "move"
    ? carpeta(b.dest)
    : null;
  exigir(dest || op === "seen" || op === "unseen");
  exigir(dest !== folder && dest !== "Borrador");
  const wake = dest === "Snoozed" ? new Date(String(b.volver_at)) : null;
  if (wake) exigir(wake.getTime() > Date.now());
  return {
    p_folder: folder,
    p_uids: uids,
    p_op: dest ? "move" : String(op),
    p_dest: dest,
    p_wake: wake?.toISOString() ?? null,
  };
}
export function formato(b: Record<string, unknown>) {
  const raw = b.html ?? "";
  exigir(typeof raw === "string" && raw.length <= 500000);
  const limpio = raw ? sanitizeEmailHtml(raw) : null;
  const revision = revisarAdjuntos(b.attachments);
  exigir(revision.ok && revision.adjuntos.length <= 30);
  const files = revision.adjuntos;
  const attachments = files.map((a) => {
    exigir(
      a.filename.length > 0 && a.filename.length <= 255 &&
        !/[\r\n\0]/.test(a.filename) && a.contentType.length <= 180 &&
        !/[\r\n\0]/.test(a.contentType),
    );
    let sizeBytes = 0;
    try {
      sizeBytes = atob(a.contentBase64).length;
    } catch {
      exigir(false);
    }
    return {
      filename: a.filename,
      contentType: a.contentType || "application/octet-stream",
      sizeBytes,
      contentId: a.contentId ?? null,
    };
  });
  const valid = (s: string) => /^<[^<>\s]{1,250}>$/.test(s);
  const thread_parent =
    typeof b.in_reply_to === "string" && valid(b.in_reply_to)
      ? b.in_reply_to
      : null;
  const thread_refs = String(b.references ?? "").split(/\s+/).filter(valid)
    .slice(-50);
  return {
    html: limpio?.html || null,
    remote_images: limpio?.remoteImages ?? 0,
    files,
    attachments,
    thread_parent,
    thread_refs,
  };
}
