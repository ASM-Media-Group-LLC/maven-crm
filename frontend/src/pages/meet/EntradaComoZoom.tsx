import { type ReactNode, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { Download, Globe, Loader2, MonitorSmartphone, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/hooks/useLanguage";
import { escritorio } from "@/lib/escritorio";
import { enlaceDeApp, guardarPreferencia, leerPreferencia } from "@/lib/abrirEnApp";
import { RUTA_DESCARGAR_CON_GUIA } from "@/lib/guiaApp";

// LA ENTRADA A UNA REUNIÓN, COMO ZOOM (Alvaro, 30/11/2026: «a veces me manda
// para la app, otras para el navegador»). Antes de entrar por un link de
// reunión (/unirse, /entrar) en el navegador de un computador, una página clara:
// «Abrir en la app de Maven» o «Entrar desde el navegador», con «Recordar mi
// elección». Dentro de la app, en el teléfono o con la elección recordada de
// navegador, se entra directo. Si eligió la app y no se abre, se ofrece
// descargarla o seguir en el navegador.

export function ofreceEntrada(p: { ua: string; enApp: boolean; tactil: boolean }): boolean {
  if (p.enApp || p.tactil) return false;
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(p.ua)) return false;
  return /Macintosh|Windows/i.test(p.ua);
}

export function EntradaComoZoom({ children }: { children: ReactNode }) {
  const { t } = useLanguage();
  const { pathname, search, hash } = useLocation();
  const ruta = `${pathname}${search}${hash}`;
  const [modo, setModo] = useState<"decidir" | "elegir" | "abriendo" | "navegador">("decidir");
  const [recordar, setRecordar] = useState(true);

  useEffect(() => {
    const ua = navigator.userAgent || "";
    const tactil = /Macintosh/i.test(ua) && (navigator.maxTouchPoints ?? 0) > 1;
    if (!ofreceEntrada({ ua, enApp: !!escritorio(), tactil })) { setModo("navegador"); return; }
    const pref = leerPreferencia();
    if (pref === "nunca") { setModo("navegador"); return; }
    if (pref === "siempre") { window.location.href = enlaceDeApp(ruta); setModo("abriendo"); return; }
    setModo("elegir");
  }, [ruta]);

  if (modo === "navegador") return <>{children}</>;
  if (modo === "decidir") {
    return <Marco><Loader2 className="h-6 w-6 animate-spin text-primary/60" /></Marco>;
  }

  const abrirApp = () => {
    if (recordar) guardarPreferencia("siempre");
    window.location.href = enlaceDeApp(ruta);
    setModo("abriendo");
  };
  const enNavegador = () => {
    if (recordar) guardarPreferencia("nunca");
    setModo("navegador");
  };

  return (
    <Marco>
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-primary/25 to-accent/20 text-primary">
        <Video className="h-7 w-7" />
      </span>
      <h1 className="text-center font-display text-xl font-bold tracking-tight">{t("meet.entrada.titulo")}</h1>
      {modo === "abriendo" ? (
        <>
          <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />{t("meet.entrada.abriendo")}</p>
          <div className="mt-2 flex w-full flex-col gap-2">
            <Button variant="outline" className="h-11 w-full gap-2 rounded-full" onClick={() => { guardarPreferencia("nunca"); setModo("navegador"); }}>
              <Globe className="h-4 w-4" />{t("meet.entrada.noSeAbrio")}
            </Button>
            <a href={RUTA_DESCARGAR_CON_GUIA} className="flex h-10 items-center justify-center gap-2 text-sm font-medium text-primary hover:underline">
              <Download className="h-4 w-4" />{t("meet.entrada.descargar")}
            </a>
          </div>
        </>
      ) : (
        <>
          <p className="text-center text-sm text-muted-foreground">{t("meet.entrada.sub")}</p>
          <div className="mt-2 flex w-full flex-col gap-2">
            <Button className="h-12 w-full gap-2 rounded-full text-base" onClick={abrirApp}>
              <MonitorSmartphone className="h-5 w-5" />{t("meet.entrada.app")}
            </Button>
            <Button variant="outline" className="h-11 w-full gap-2 rounded-full" onClick={enNavegador}>
              <Globe className="h-4 w-4" />{t("meet.entrada.navegador")}
            </Button>
          </div>
          <label className="mt-1 flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
            <input type="checkbox" checked={recordar} onChange={(e) => setRecordar(e.target.checked)} className="accent-[hsl(var(--primary))]" />
            {t("meet.entrada.recordar")}
          </label>
          <a href={RUTA_DESCARGAR_CON_GUIA} className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">{t("meet.entrada.noTengo")}</a>
        </>
      )}
    </Marco>
  );
}

function Marco({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-background p-4">
      <div className="vidrio flex w-full max-w-sm flex-col items-center gap-3 rounded-card px-6 py-8 md:px-10 md:py-10">{children}</div>
    </div>
  );
}
