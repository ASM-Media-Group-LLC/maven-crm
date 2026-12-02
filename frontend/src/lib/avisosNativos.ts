// Avisos de la app de iPhone (APNs). Reemplaza al Web Push dentro de la app nativa:
// ahí no hay service worker ni PushManager. El flujo:
//   permiso de iOS → register() → iOS entrega el token → la edge web-push lo guarda
//   en push_subscriptions con endpoint "apns:<token>" → la misma edge que manda los
//   Web Push manda a APNs cuando el endpoint empieza con "apns:".
// Tocar un aviso lo maneja components/AppNativa.tsx (navega a su `url`).
import { supabase } from "@/integrations/supabase/client";
import { puenteNativo, suscripcionNativa } from "@/lib/appNativa";
import { callWebPush } from "@/lib/pushDispositivo";

export type PermisoNativo = "granted" | "denied" | "prompt";

let endpointActual: string | null = null;

export async function permisoNativo(): Promise<PermisoNativo | null> {
  const cap = puenteNativo();
  if (!cap?.nativePromise) return null;
  try {
    const r = (await cap.nativePromise("PushNotifications", "checkPermissions")) as { receive?: string } | null;
    if (r?.receive === "granted") return "granted";
    if (r?.receive === "denied") return "denied";
    return "prompt";
  } catch {
    return null;
  }
}

function pedirToken(): Promise<string | null> {
  const cap = puenteNativo();
  if (!cap?.nativePromise || !cap.addListener) return Promise.resolve(null);
  return new Promise((resolve) => {
    let listo = false;
    const terminar = (t: string | null) => {
      if (listo) return;
      listo = true;
      void ok.remove();
      void mal.remove();
      resolve(t);
    };
    const ok = cap.addListener!("PushNotifications", "registration", (d) => terminar((d as { value?: string } | null)?.value ?? null));
    const mal = cap.addListener!("PushNotifications", "registrationError", () => terminar(null));
    cap.nativePromise!("PushNotifications", "register").catch(() => terminar(null));
    window.setTimeout(() => terminar(null), 20_000);
  });
}

/** Pide el permiso (solo si `pedir` y nunca se decidió), registra el teléfono y lo
 *  guarda en el servidor. Devuelve el permiso final y si quedó guardado. */
export async function registrarAvisosNativos(pedir: boolean): Promise<{ permiso: PermisoNativo | null; preguntado: boolean; guardado: boolean }> {
  const cap = puenteNativo();
  let permiso = await permisoNativo();
  let preguntado = false;
  if (cap?.nativePromise && permiso === "prompt" && pedir) {
    try {
      const r = (await cap.nativePromise("PushNotifications", "requestPermissions")) as { receive?: string } | null;
      permiso = r?.receive === "granted" ? "granted" : "denied";
      preguntado = true;
    } catch {
      permiso = "denied";
    }
  }
  if (permiso !== "granted") return { permiso, preguntado, guardado: false };
  const token = await pedirToken();
  const sub = token ? suscripcionNativa(token) : null;
  if (!sub) return { permiso, preguntado, guardado: false };
  await callWebPush("subscribe_nativo", { endpoint: sub.endpoint });
  endpointActual = sub.endpoint;
  return { permiso, preguntado, guardado: true };
}

/** Deja de mandar avisos a este teléfono (al apagarlos en Ajustes o al salir). */
export async function olvidarAvisosNativos(): Promise<void> {
  if (!endpointActual) return;
  const endpoint = endpointActual;
  endpointActual = null;
  try {
    await callWebPush("unsubscribe", { endpoint });
  } catch {
    /* sin red: al entrar otra persona en este teléfono, la edge lo reasigna */
  }
}

/** Primera vez que la persona acepta los avisos de iOS: eso ya es su «sí» a los
 *  avisos de mensajes (push_enabled), sin pedirle otro botón en Ajustes. */
export async function encenderAvisosDeMensajes(userId: string): Promise<void> {
  await supabase
    .from("notification_settings")
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .upsert({ user_id: userId, push_enabled: true } as any, { onConflict: "user_id" });
}
