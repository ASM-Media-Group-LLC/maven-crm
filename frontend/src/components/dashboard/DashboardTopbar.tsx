import { useEffect, useState } from "react";
import { MedidorEquipo } from "@/components/MedidorEquipo";
import { Search } from "lucide-react";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/hooks/useLanguage";
import NotificationBell from "@/components/notifications/NotificationBell";
import MessagesBell from "@/components/messenger/MessagesBell";
import { BOTON_TOPBAR } from "./topbarStyles";
import GlobalSearchCommand from "./GlobalSearchCommand";
import SelectorDeIdioma from "./SelectorDeIdioma";
import { escritorio } from "@/lib/escritorio";
import { versionDeLaApp } from "@/lib/novedadesApp";

// Topbar — search + timezone + language + notifications. El timezone
// vive a la izquierda del globe icon; afecta cómo todos los pages
// formatean fechas (ver useTimezone.ts).
/** En la app de computador, en lugar del buscador: «Maven» y la versión
 *  instalada (Alvaro, 18/11/2026: «no me dice en qué punto vamos»). */
export function TituloDeLaApp({ version }: { version: string | null }) {
  const { t } = useLanguage();
  return (
    <div className="flex min-w-0 flex-1 items-center justify-center gap-2">
      <span className="text-base font-semibold tracking-tight text-foreground">Maven</span>
      {version && (
        <span
          className="rounded-full border border-border/60 px-2 py-0.5 font-mono text-[10px] text-muted-foreground"
          title={t("topbar.versionDeLaApp", { version })}
        >
          v{version}
        </span>
      )}
    </div>
  );
}

/** El buscador de toda la plataforma (⌘K) se abre también desde la lupa del
 *  menú izquierdo: la barra de arriba ya no está en computador. */
export const EVENTO_ABRIR_BUSCADOR = "maven:abrir-buscador";
export function abrirBuscador() {
  window.dispatchEvent(new Event(EVENTO_ABRIR_BUSCADOR));
}

// SIN BARRA DE ARRIBA EN COMPUTADOR (Alvaro, 18/11/2026: «esta mierda volátela…
// no quita espacio»). En computador la barra se fue: el idioma, los mensajes y
// la campana viven abajo del menú izquierdo, junto a tu foto, y el buscador se
// abre con ⌘K o con la lupa del menú. En el TELÉFONO la barra sigue: ahí es
// donde se abre el menú. En la app de computador queda solo una franja fina
// arriba para arrastrar la ventana (y para que los botones del sistema no
// tapen nada), con «Maven» y la versión.
const DashboardTopbar = () => {
  const { t } = useLanguage();
  const [searchOpen, setSearchOpen] = useState(false);
  useEffect(() => {
    const abrir = () => setSearchOpen(true);
    window.addEventListener(EVENTO_ABRIR_BUSCADOR, abrir);
    return () => window.removeEventListener(EVENTO_ABRIR_BUSCADOR, abrir);
  }, []);
  // En la app de computador (Alvaro, 18/11/2026): arriba dice «Maven» con la
  // versión, en vez del buscador (sigue con ⌘K). El logo del riel se quita (CSS).
  const enLaApp = !!escritorio();
  const version = enLaApp ? versionDeLaApp(navigator.userAgent) : null;

  return (
    <>
      {/* box-content + pt-safe: en la PWA instalada de iPhone el padding del notch se
          suma POR FUERA del h-14 (el contenido sigue midiendo 56px). Ojo si algún
          día se le agrega un ancho fijo: también sumaría el padding lateral. */}
      {/* shrink-0: una pantalla con `h-full`/`h-screen` de raíz sumaba más alto que
          la columna y la barra, como ítem flex, se encogía hasta su contenido
          (perdía ~12 px: se "comía" las campanas). Con shrink-0 la barra mide
          siempre sus 56 px y es la pantalla la que se acomoda. */}
      {/* TELÉFONO, UNA SOLA PIEZA (01/12/2026): la barra va pegada arriba, de lado a
          lado, con una línea fina (antes flotaba como otra tarjeta). Con un chat
          abierto se esconde, como WhatsApp: manda la flecha del chat. */}
      <header className="barra-arrastrable z-30 box-content flex h-14 shrink-0 items-center gap-2 border-b border-border/50 bg-background/80 px-3 pt-safe backdrop-blur-xl dark:border-white/[0.06] sm:gap-4 sm:px-4 md:hidden [[data-chat-abierto]_&]:hidden">
        <SidebarTrigger />

        {/* min-w-0 + truncate: sin esto el texto del buscador (que no parte) fija
            el ancho mínimo de la fila y a 390 px empuja la campana fuera de la
            pantalla. Los iconos de la derecha van shrink-0 y el buscador cede. */}
        {enLaApp ? (
          <TituloDeLaApp version={version} />
        ) : (
        <div className="flex min-w-0 flex-1 justify-center">
          <Button
            variant="outline"
            onClick={() => setSearchOpen(true)}
            className="relative min-w-0 w-full max-w-md justify-start overflow-hidden text-muted-foreground font-normal h-9"
          >
            <Search className="mr-2 h-4 w-4 shrink-0" />
            <span className="min-w-0 flex-1 truncate text-left">{t("topbar.search")}</span>
            <kbd className="pointer-events-none hidden h-5 select-none items-center gap-1 rounded border bg-muted px-1.5 font-mono text-[10px] font-medium opacity-100 sm:flex">
              <span className="text-xs">⌘</span>K
            </kbd>
          </Button>
        </div>
        )}

        <div className="flex shrink-0 items-center gap-1">
          <MedidorEquipo />
          <SelectorDeIdioma />

          {/* Mensajes (la nube) — a la izquierda de la campana, como Facebook */}
          <MessagesBell />

          {/* Notifications */}
          <NotificationBell />
        </div>
      </header>

      {/* App de computador: la franja para mover la ventana. */}
      {enLaApp && (
        // SIN TEXTO (Alvaro, 01/12/2026: «Maven y v2… se mira horrible… todo el header
        // tiene que sentirse parte del mismo diseño»): una franja invisible, del mismo
        // tono, solo para mover la ventana. La versión está al pasar el mouse por el logo.
        // `panel-unido`: el mismo fondo que el contenido de abajo (si no, asomaba el
        // fondo oscuro de la ventana y la franja se veía de otro tono).
        <div className="barra-arrastrable panel-unido hidden h-7 shrink-0 md:block" aria-hidden title={version ? t("topbar.versionDeLaApp", { version }) : undefined} />
      )}

      <GlobalSearchCommand open={searchOpen} onOpenChange={setSearchOpen} />
    </>
  );
};

export default DashboardTopbar;
