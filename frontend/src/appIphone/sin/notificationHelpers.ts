import { conEtiqueta } from "@/lib/etiquetaTraducida";
import { AtSign, Bell, Calendar, Mail, MessageSquare, Video, type LucideIcon } from "lucide-react";

export function resolveDeepLink(tipo: string | null, id: string | null, link: string | null): string {
  if (link) return link;
  return tipo === "conversation" && id ? `/messenger?c=${id}` : "/dashboard";
}
const ICONOS: Record<string, LucideIcon> = { messenger: MessageSquare, meet: Video, cowork: Video, correo: Mail, calendario: Calendar };
export const getModuleIcon = (m: string | null): LucideIcon => ICONOS[m?.toLowerCase() ?? ""] ?? Bell;
export const getTypeIcon = (t: string): LucideIcon => (t === "chat_mention" ? AtSign : t === "chat_message" ? MessageSquare : Bell);
export const MODULE_OPTIONS = [conEtiqueta({ value: "messenger" }, "int.notif.module.messenger")];
export const MODULE_PERMISSION_MAP: Record<string, string | null> = { messenger: null };
export const PRIORITY_OPTIONS = [
  conEtiqueta({ value: "high" }, "int.level.high"),
  conEtiqueta({ value: "medium" }, "int.level.medium"),
  conEtiqueta({ value: "low" }, "int.level.low"),
] as const;
export const STATUS_OPTIONS = [
  conEtiqueta({ value: "new" }, "common.newF"),
  conEtiqueta({ value: "read" }, "int.notif.status.read"),
  conEtiqueta({ value: "archived" }, "int.notif.status.archived"),
] as const;
