import { type ReactNode, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { Download, Globe, Loader2, MonitorSmartphone, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/hooks/useLanguage";
import { escritorio } from "@/lib/escritorio";
import { enlaceDeApp, guardarPreferencia, leerPreferencia, type Preferencia } from "@/lib/abrirEnApp";
import { RUTA_DESCARGAR_CON_GUIA } from "@/lib/guiaApp";
import { supabase } from "@/integrations/supabase/client";

// LA ENTRADA A UNA REUNIÓN, COMO ZOOM (Alvaro, 30/11/2026: «a veces me manda
// para la app, otras para el navegador»). Antes de entrar por un link de
// reunión (/unirse, /entrar) en el navegador de un computador, una página clara:
// «Abrir en la app de Maven» o «Entrar desde el navegador», con «Recordar mi
// elección». Dentro de la app, en el teléfono o con la elección recordada de
// navegador, se entra directo. Si eligió la app y no se abre, se ofrece
// descargarla o seguir en el navegador.
//
// 02/12/2026 (Alvaro): quien llega de afuera casi nunca tiene la app. Lo grande
// es «Entrar desde el navegador»; «Abrir en la app de Maven» queda chico debajo.
// Y «Recordar mi elección» arranca DESMARCADO para quien no tiene sesión de
// Maven (un invitado en una computadora prestada no deja nada guardado); con
// sesión, marcado como antes.
//
// 14/12/2026 (Alvaro: «me mandan un link por WhatsApp y no me ofrece la app,
// me manda al navegador; debería tener yo la opción»). Su Chrome tenía guardado
// «navegador» de una vez anterior y desde entonces entraba callado, sin
// preguntar y sin forma de cambiarlo. Ahora:
//  · un link de reunión SIEMPRE pregunta; lo único que se recuerda es «abrir
//    siempre en la app» (y ahí mismo queda «¿No se abrió? Entrar desde el
//    navegador»). Elegir el navegador ya no deja nada guardado;
//  · un «navegador» guardado de antes ya no cuenta;
//  · con sesión de Maven (alguien del equipo) el botón grande es la app; sin
//    sesión (invitado de afuera) sigue siendo el navegador.

export function ofreceEntrada(p: { ua: string; enApp: boolean; tactil: boolean }): boolean {
  if (p.enApp || p.tactil) return false;
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(p.ua)) return false;
  return /Macintosh|Windows/i.test(p.ua);
}

/** Qué hacer al llegar por un link de reunión. Un «navegador» recordado de antes ya no salta la pregunta. */
export function modoDeEntrada(p: { ofrece: boolean; pref: Preferencia }): "navegador" | "abriendo" | "elegir" {
  if (!p.ofrece) return "navegador";
  return p.pref === "siempre" ? "abriendo" : "elegir";
}

export function EntradaComoZoom({ children }: { children: ReactNode }) {
  const { t } = useLanguage();
  const { pathname, search, hash } = useLocation();
  const ruta = `${pathname}${search}${hash}`;
  const [modo, setModo] = useState<"decidir" | "elegir" | "abriendo" | "navegador">("decidir");
  const [recordar, setRecordar] = useState(false);
  const [conSesion, setConSesion] = useState(false);
  useEffect(() => {
    let vivo = true;
    void supabase.auth.getSession()
      .then(({ data }) => { if (vivo && data?.session) { setRecordar(true); setConSesion(true); } })
      .catch(() => { /* sin sesión: queda desmarcado */ });
    return () => { vivo = false; };
  }, []);

  useEffect(() => {
    const ua = navigator.userAgent || "";
    const tactil = /Macintosh/i.test(ua) && (navigator.maxTouchPoints ?? 0) > 1;
    const m = modoDeEntrada({ ofrece: ofreceEntrada({ ua, enApp: !!escritorio(), tactil }), pref: leerPreferencia() });
    if (m === "abriendo") window.location.href = enlaceDeApp(ruta);
    setModo(m);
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
  // Entrar por el navegador no deja nada guardado: la próxima vez se vuelve a preguntar.
  const enNavegador = () => setModo("navegador");
  const grande = "h-12 w-full gap-2 rounded-full text-base";
  const chico = "h-10 w-full gap-2 rounded-full text-sm text-muted-foreground";
  const botonNavegador = (
    <Button key="navegador" variant={conSesion ? "ghost" : "default"} className={conSesion ? chico : grande} onClick={enNavegador} data-testid="entrada-navegador">
      <Globe className={conSesion ? "h-4 w-4" : "h-5 w-5"} />{t("meet.entrada.navegador")}
    </Button>
  );
  const botonApp = (
    <Button key="app" variant={conSesion ? "default" : "ghost"} className={conSesion ? grande : chico} onClick={abrirApp} data-testid="entrada-app">
      <MonitorSmartphone className={conSesion ? "h-5 w-5" : "h-4 w-4"} />{t("meet.entrada.app")}
    </Button>
  );

  return (
    <Marco>
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-marca/15 text-marca-texto">
        <Video className="h-7 w-7" />
      </span>
      <h1 className="text-center font-display text-xl font-bold tracking-tight">{t("meet.entrada.titulo")}</h1>
      {modo === "abriendo" ? (
        <>
          <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />{t("meet.entrada.abriendo")}</p>
          <div className="mt-2 flex w-full flex-col gap-2">
            <Button variant="outline" className="h-11 w-full gap-2 rounded-full" onClick={enNavegador}>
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
            {conSesion ? [botonApp, botonNavegador] : [botonNavegador, botonApp]}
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
