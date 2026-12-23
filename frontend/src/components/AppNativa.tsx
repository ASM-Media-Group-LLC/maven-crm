import { useEffect, useLayoutEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useLanguage } from "@/hooks/useLanguage";
import { traducir } from "@/lib/i18n";
import { hayLlamadaActiva } from "@/lib/llamadaActiva";
import { esAppNativa, puenteNativo, rutaDeAviso, rutaDeLink, rutaPermitidaEnApp } from "@/lib/appNativa";

// Estas vistas viven fuera del proveedor que mantiene Cowork al entrar al chat.
const llamadaEnPaginaPropia = /^\/(?:call|entrar|unirse)\//i;

// LA APP DE IPHONE (lib/appNativa.ts). Fuera de ella no hace nada. Adentro:
//  · un link de Maven (https://app.maven-ai.me/unirse/…, maven://…) que abre la app
//    navega a su ruta sin recargar (no corta llamadas);
//  · tocar un aviso lleva a su conversación, llamada o pantalla.
// El permiso y el registro de avisos viven en usePushSubscription (necesitan sesión).
export function AppNativa() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { t } = useLanguage();
  // BrowserRouter cambia navigate con la ruta. Las escuchas son de la app entera.
  const navegar = useRef(navigate);
  useLayoutEffect(() => { navegar.current = navigate; }, [navigate]);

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
    let vigente = true;
    let recibioDestino = false;
    const ir = (ruta: string | null) => {
      if (!vigente || !ruta) return;
      recibioDestino = true;
      const actual = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (ruta === actual) return;
      // Salir de una de estas vistas, o entrar en otra, desmonta la llamada.
      // La antesala no está conectada. Nunca abrimos otra sala al colgar.
      if (hayLlamadaActiva() && (llamadaEnPaginaPropia.test(actual) || llamadaEnPaginaPropia.test(ruta))) {
        toast.info(traducir("iphone.enlaceEnLlamada"), { id: "enlace-en-llamada" });
        return;
      }
      navegar.current(ruta);
    };

    const escuchas = [
      cap.addListener("App", "appUrlOpen", (d) => ir(rutaDeLink((d as { url?: string } | null)?.url))),
      cap.addListener("PushNotifications", "pushNotificationActionPerformed", (d) => ir(rutaDeAviso(d))),
    ];
    // iOS conserva el último enlace, incluso si abrirLlamada recargó en /call/.
    // Solo se consulta al arrancar y un aviso o enlace posterior tiene prioridad.
    const enInicio = () => ["/", "/index.html", "/login", "/dashboard"].includes(window.location.pathname);
    if (enInicio()) {
      cap.nativePromise("App", "getLaunchUrl")
        .then((r) => {
          if (!recibioDestino && enInicio()) ir(rutaDeLink((r as { url?: string } | null)?.url));
        })
        .catch(() => { /* sin enlace de arranque */ });
    }
    return () => {
      vigente = false;
      for (const e of escuchas) void e.remove();
    };
  }, []);

  return null;
}
