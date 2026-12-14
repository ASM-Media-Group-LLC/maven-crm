// PANTALLAZOS SUELTOS, COMO HUBSTAFF (Alvaro, 09/12/2026).
//
// Para quien su Posición tiene «Pantallazos sin Cowork»:
//   · En la app de computador: un pantallazo al azar en cada bloque del turno
//     (1, 3, 5 o 10 minutos: lo elige la empresa). Nunca fuera del turno, en pausa, en un momento privado ni dentro
//     de Cowork (ahí ya mira la sala). Se guarda igual que los de Cowork
//     (buzón monitor-capturas + monitor_capturas) con origen 'escritorio'.
//   · En el navegador de un computador: Maven le pide instalar la app (decidido
//     por botón: «Pedir la app»). En el celular no se pide nada.
// Va montado en AppShell, así corre en toda la app.
import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CircleHelp, Download, ExternalLink, MonitorDown, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/hooks/useLanguage";
import type { TranslationKey } from "@/lib/i18n";
import { useMiTurno } from "@/hooks/useMiTurno";
import { escritorio } from "@/lib/escritorio";
import { esNavegadorDeComputador } from "@/lib/coworkSoloApp";
import { enlaceDeApp } from "@/lib/abrirEnApp";
import { RUTA_DESCARGAR_CON_GUIA, RUTA_GUIA_APP } from "@/lib/guiaApp";
import { estaEnTurno } from "@/lib/turnoActivo";
import { estaEnPausa } from "@/lib/coworkPausa";
import { estaEnMomentoPrivado } from "@/lib/momentoPrivado";
import { lienzoAJpegBase64 } from "@/lib/jpegSinTrabas";
import { bloqueMs, inicioDeBloque, medidasJuntas, proximoPantallazo } from "@/lib/pantallazosSueltos";
import { useCapturasSueltasCada } from "@/hooks/useCapturasSueltasCada";

const BUCKET = "monitor-capturas";
const CLAVE_CERRADO = "maven.pantallazosSueltos.avisoCerrado";
const sinTipar = supabase as unknown as {
  from: (t: string) => { insert: (f: Record<string, unknown>) => Promise<{ error: unknown }> };
  rpc: (f: string) => Promise<{ data: unknown; error: { message: string } | null }>;
};
const fechaBogota = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date());

function base64AJpeg(b64: string): Blob {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: "image/jpeg" });
}

function cargarImagen(b64: string): Promise<HTMLImageElement | null> {
  return new Promise((resolver) => {
    const img = new Image();
    img.onload = () => resolver(img);
    img.onerror = () => resolver(null);
    img.src = `data:image/jpeg;base64,${b64}`;
  });
}

/** Una pantalla se sube tal cual; varias se juntan una al lado de otra. */
async function juntar(imagenes: string[]): Promise<string | null> {
  if (imagenes.length === 1) return imagenes[0];
  const imgs = (await Promise.all(imagenes.map(cargarImagen))).filter((i): i is HTMLImageElement => !!i);
  const m = medidasJuntas(imgs.map((i) => ({ w: i.naturalWidth, h: i.naturalHeight })));
  if (!m.ancho) return null;
  const lienzo = document.createElement("canvas");
  lienzo.width = m.ancho;
  lienzo.height = m.alto;
  const ctx = lienzo.getContext("2d");
  if (!ctx) return null;
  let x = 0;
  for (const i of imgs) {
    const w = Math.round(i.naturalWidth * m.escala);
    ctx.drawImage(i, x, 0, w, Math.round(i.naturalHeight * m.escala));
    x += w;
  }
  return lienzoAJpegBase64(lienzo, 0.8);
}

/** ¿Su Posición tiene pantallazos sueltos? Una consulta por pestaña. */
function useMisCapturasSueltas(activo: boolean) {
  return useQuery({
    queryKey: ["mis-capturas-sueltas"],
    enabled: activo,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await sinTipar.rpc("mis_capturas_sueltas");
      if (error) throw new Error(error.message);
      return data === true;
    },
  });
}

type Falta = "app" | "actualizar" | "permiso" | null;

export function PantallazosSueltos() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { pathname } = useLocation();
  const turno = useMiTurno();
  const app = escritorio();
  const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
  const tactil = typeof navigator !== "undefined" && (navigator.maxTouchPoints ?? 0) > 1;
  const enComputador = !!app || esNavegadorDeComputador({ ua, tactil, enApp: false });
  const q = useMisCapturasSueltas(!!user?.id && enComputador);
  const activo = q.data === true && !!user?.id;
  const cada = useCapturasSueltasCada(activo);
  const bloque = cada.data ? bloqueMs(cada.data) : null;
  const [falta, setFalta] = useState<Falta>(null);

  // Lo que cambia sin re-armar el reloj, en refs.
  const estadoRef = useRef({ enPausa: false, enCowork: false });
  estadoRef.current = {
    enPausa: !!turno.data?.en_pausa,
    enCowork: pathname === "/cowork" || pathname.startsWith("/cowork/"),
  };

  useEffect(() => {
    if (!activo || !user?.id) { setFalta(null); return; }
    if (!app) { setFalta("app"); return; }
    if (typeof app.pantallazo !== "function") { setFalta("actualizar"); return; }
    setFalta(null);
    if (!bloque) return; // todavía no se sabe cada cuánto
    const uid = user.id;
    let vivo = true;
    let tomadoEn: number | null = null;
    let reloj: ReturnType<typeof setTimeout> | null = null;

    const tomar = async () => {
      const e = estadoRef.current;
      if (!estaEnTurno() || e.enPausa || e.enCowork || estaEnPausa() || estaEnMomentoPrivado()) return;
      const r = await app.pantallazo!(1600).catch(() => null);
      if (!vivo || !r) return;
      if (r.error === "permiso") { setFalta("permiso"); return; }
      setFalta(null);
      if (!r.imagenes?.length) return;
      const b64 = await juntar(r.imagenes);
      if (!b64 || !vivo) return;
      const path = `${uid}/${fechaBogota()}/pantalla/${Date.now()}.jpg`;
      const sub = await supabase.storage.from(BUCKET).upload(path, base64AJpeg(b64), { contentType: "image/jpeg", upsert: false });
      if (sub.error) return;
      await sinTipar.from("monitor_capturas").insert({
        user_id: uid, tipo: "pantalla", path, room_nombre: null, analizado: false, en_nas: false, origen: "escritorio",
      });
    };

    const programar = () => {
      if (!vivo) return;
      const ahora = Date.now();
      const cuando = proximoPantallazo(ahora, tomadoEn, Math.random, bloque);
      reloj = setTimeout(() => {
        tomadoEn = inicioDeBloque(cuando, bloque);
        void tomar().finally(programar);
      }, Math.max(1000, cuando - ahora));
    };
    programar();
    return () => { vivo = false; if (reloj) clearTimeout(reloj); };
  }, [activo, app, user?.id, bloque]);

  return falta ? <AvisoPantallazos falta={falta} t={t} /> : null;
}

function AvisoPantallazos({ falta, t }: { falta: Exclude<Falta, null>; t: ReturnType<typeof useLanguage>["t"] }) {
  const hoy = new Date().toDateString();
  const [cerrado, setCerrado] = useState(() => {
    try { return localStorage.getItem(CLAVE_CERRADO) === `${hoy}|${falta}`; } catch { return false; }
  });
  if (cerrado) return null;
  const cerrar = () => {
    try { localStorage.setItem(CLAVE_CERRADO, `${hoy}|${falta}`); } catch { /* vuelve al recargar */ }
    setCerrado(true);
  };
  const ruta = typeof window !== "undefined" ? `${window.location.pathname}${window.location.search}` : "/";
  return (
    <div role="status" className="vidrio fixed bottom-4 left-1/2 z-[150] flex w-[min(640px,calc(100vw-32px))] -translate-x-1/2 flex-wrap items-center gap-3 rounded-2xl border border-border/60 px-4 py-3 shadow-2xl">
      <MonitorDown className="h-5 w-5 shrink-0 text-primary" />
      <p className="min-w-0 flex-1 text-sm text-foreground">{t(`cowork.sueltos.${falta}` as TranslationKey)}</p>
      <div className="flex flex-wrap gap-2">
        {falta === "app" && (
          <>
            <Button asChild size="sm"><a href={RUTA_DESCARGAR_CON_GUIA}><Download className="mr-1.5 h-3.5 w-3.5" />{t("cowork.soloApp.descargar")}</a></Button>
            <Button asChild size="sm" variant="outline"><a href={enlaceDeApp(ruta)}><ExternalLink className="mr-1.5 h-3.5 w-3.5" />{t("cowork.soloApp.abrir")}</a></Button>
          </>
        )}
        <Button asChild size="sm" variant="ghost"><Link to={RUTA_GUIA_APP}><CircleHelp className="mr-1.5 h-3.5 w-3.5" />{t("cowork.soloApp.comoSeInstala")}</Link></Button>
      </div>
      <button type="button" onClick={cerrar} aria-label={t("cowork.soloApp.cerrar")} className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
