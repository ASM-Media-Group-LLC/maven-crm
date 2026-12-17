import type { Notification } from "@/hooks/useNotifications";

/** ¿Este aviso se muestra aquí? En la web, todos. La app de iPhone usa su propia
 *  versión (appIphone/sin/avisosDeAqui.ts): solo los de sus pantallas. */
export function avisoVaAqui(_n: Pick<Notification, "module_origin" | "type">): boolean {
  return true;
}
