import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useLanguage } from "@/hooks/useLanguage";
import { esAppNativa, puenteNativo, rutaDeAviso, rutaDeLink, rutaPermitidaEnApp } from "@/lib/appNativa";

// LA APP DE IPHONE (lib/appNativa.ts). Fuera de ella no hace nada. Adentro:
//  · un link de Maven (https://app.maven-ai.me/unirse/…, maven://…) que abre la app
//    navega a su ruta sin recargar (no corta llamadas);
//  · tocar un aviso lleva a su conversación, llamada o pantalla.
// El permiso y el registro de avisos viven en usePushSubscription (necesitan sesión).
export function AppNativa() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { t } = useLanguage();

  // Lo que no está en la app (NAS, Drive, áreas internas…) se usa en la computadora:
  // aviso corto y de vuelta al inicio (Alvaro, 01/12/2026).
  useEffect(() => {
    if (!esAppNativa() || rutaPermitidaEnApp(pathname)) return;
    const esPortada = pathname === "/" || /^\/[a-z]{2}\/?$/.test(pathname);
    if (!esPortada) toast.info(t("pwa.app.soloEnComputadora"), { id: "solo-en-computadora" });
    navigate("/dashboard", { replace: true });
  }, [pathname, navigate, t]);

  useEffect(() => {
    const cap = puenteNativo();
    if (!cap?.addListener || !cap.nativePromise) return;
    const ir = (ruta: string | null) => {
      if (!ruta) return;
      const actual = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (ruta !== actual) navigate(ruta);
    };

    // La app se abrió EN FRÍO desde un link: la página arrancó en /login y hay que ir al link.
    cap.nativePromise("App", "getLaunchUrl")
      .then((r) => ir(rutaDeLink((r as { url?: string } | null)?.url)))
      .catch(() => { /* sin link de arranque */ });

    const escuchas = [
      cap.addListener("App", "appUrlOpen", (d) => ir(rutaDeLink((d as { url?: string } | null)?.url))),
      cap.addListener("PushNotifications", "pushNotificationActionPerformed", (d) => ir(rutaDeAviso(d))),
    ];
    return () => {
      for (const e of escuchas) void e.remove();
    };
  }, [navigate]);

  return null;
}
