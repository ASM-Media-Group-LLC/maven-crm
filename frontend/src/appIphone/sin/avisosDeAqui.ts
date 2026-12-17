import type { Notification } from "@/hooks/useNotifications";

const MODULOS = ["messenger", "comunicación", "comunicacion", "meet", "correo", "calendario"];

/** Solo los avisos de las pantallas que la app de iPhone tiene. */
export function avisoVaAqui(n: Pick<Notification, "module_origin" | "type">): boolean {
  const m = n.module_origin?.toLowerCase() ?? "";
  return MODULOS.includes(m) || (m === "cowork" && n.type.startsWith("cowork_"));
}
