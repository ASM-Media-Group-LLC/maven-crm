import { useEffect, useState } from "react";
import { Maximize2, Minimize2 } from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";
import { escritorio, type EstadoMiniaturaLlamada } from "@/lib/escritorio";

// ↗ PANTALLA COMPLETA (Alvaro, 01/12/2026: «salta, entra y sale»). Un paso:
// normal → completa, y el mismo botón (o Esc) vuelve a la normal.
// En la app se la pide a la VENTANA (desktop/src/ventanaDeLlamada.js), nunca la
// de la página: esa era la que rebotaba. En el navegador, la de la página.
export default function BotonPantallaCompleta({ estadoMiniatura }: { estadoMiniatura: EstadoMiniaturaLlamada | null }) {
  const { t } = useLanguage();
  const [completaWeb, setCompletaWeb] = useState(false);
  useEffect(() => {
    const alCambiar = () => setCompletaWeb(!!document.fullscreenElement);
    alCambiar();
    document.addEventListener("fullscreenchange", alCambiar);
    return () => document.removeEventListener("fullscreenchange", alCambiar);
  }, []);
  const enLaApp = !!estadoMiniatura?.modo;
  const completa = enLaApp ? estadoMiniatura?.modo === "completa" : completaWeb;
  const alternar = () => {
    if (enLaApp) {
      void escritorio()?.miniaturaLlamada?.(completa ? "normal" : "completa")?.catch(() => {});
      return;
    }
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void document.documentElement.requestFullscreen?.().catch(() => {});
  };
  // 02/12/2026: en el navegador que no deja pantalla completa (Safari del
  // iPhone, un iframe) el botón no hacía nada: no se dibuja.
  if (!enLaApp && !pantallaCompletaDisponible()) return null;
  const texto = t(completa ? "messenger.enLlamada.pantallaCompleta.salir" : "messenger.enLlamada.pantallaCompleta.entrar");
  return (
    <button
      type="button"
      onClick={alternar}
      className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border/60 text-foreground hover:bg-primary/10"
      title={texto}
      aria-label={texto}
      data-testid="boton-pantalla-completa"
    >
      {completa ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
    </button>
  );
}

/** ¿El navegador deja poner la página en pantalla completa? */
export function pantallaCompletaDisponible(doc: Pick<Document, "fullscreenEnabled"> | null = typeof document === "undefined" ? null : document): boolean {
  return !!doc && doc.fullscreenEnabled === true;
}
