import { toast } from "sonner";
import { BarraCargando } from "@/components/ui/BarraCargando";
import { minutosEnHorasEnTexto } from "@/lib/duracion";
import { exportarExpediente } from "@/lib/posiciones/exportarExpediente";
import { usePermissions } from "@/hooks/usePermissions";
import { formatUI } from "@/lib/formatoHora";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as TeclaReact, type ReactNode } from "react";
import { enHoras } from "@/lib/duracion";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { ArrowLeft, ChevronLeft, ChevronRight, ChevronDown, AlertTriangle, ScreenShare, ScreenShareOff, CameraOff, ImageIcon, Loader2, Gauge, CalendarDays, Sparkles, ShieldCheck, Check, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/hooks/useLanguage";
import { UserAvatar } from "@/components/UserAvatar";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { PageHeader } from "@/components/ui/page-header";
import { Page } from "@/components/ui/page";
import { useQuery } from "@tanstack/react-query";
import { cargarHorarios, horarioDe } from "@/lib/horarioEmpleado";
import { COLOR_BARRA } from "@/components/hr/PiezasShift";
import { CasillaNumero, FRANJA_NUMEROS, PANEL, PestanasPersona, RENGLONES, humano } from "@/components/hr/PiezasPersona";
import { useExpedienteEmpleado, type DiaExpediente, type CapturaDia } from "@/hooks/useExpedienteEmpleado";
import { usePerdonarCaptura, usePuedePerdonar } from "@/hooks/usePerdonarCaptura";
import { urlCaptura, urlsDeNas, urlsDelBuzon } from "@/hooks/useMonitorEventos";
import { LABEL_FALTA, type FaltaTipo } from "@/lib/monitorFaltas";
import type { BandaNota } from "@/lib/notaEmpleado";
import type { TranslationKey } from "@/lib/i18n";
import { supabase } from "@/integrations/supabase/client";
import { correoTardanzaHTML } from "@/lib/correoTardanzaHtml";
import { a12, rango12 } from "@/lib/horaBogota";
import { ClipsDelDia } from "@/components/hr/ClipsDelDia";
import { AvisosDeArgos } from "@/components/hr/AvisosDeArgos";
import { EscucharVoz } from "@/components/hr/EscucharVoz";
import { agruparFrases } from "@/lib/vozArgos";
import { TarjetaArgos } from "@/components/hr/TarjetaArgos";
import { GraciaDelDia } from "@/components/hr/GraciaDelDia";
import { PorAprobarDelDia } from "@/components/hr/PorAprobarDelDia";
import { AppsDelDia } from "@/components/hr/AppsDelDia";
import { EquipoDelDia } from "@/components/hr/EquipoDelDia";
// En vivo trae livekit-client (pesado): baja solo cuando se muestra (03/12/2026).
const AhoraEnVivoPerezoso = lazy(() => import("@/components/hr/AhoraEnVivo").then((m) => ({ default: m.AhoraEnVivo })));
type PropsEnVivo = { userId: string; capturas: CapturaDia[]; junto?: boolean };
const AhoraEnVivo = (p: PropsEnVivo) => <Suspense fallback={null}><AhoraEnVivoPerezoso {...p} /></Suspense>;
import { LoQuePaso, ResumenDelTurno, useHubDelDia, type Evento } from "@/components/hr/TurnoTabla";
import { claveDeCausaDeEvento } from "@/lib/historialHub";
import { useFotosDeCamaraDelTurno } from "@/hooks/useFotosDeCamaraDelTurno";
import { capturasDelRato, FotosDeCamara, PruebaDelMomento } from "@/components/hr/PruebaDelMomento";
import { useTurnoTabla } from "@/hooks/useTurnoTabla";
import { useTurnoPersonas } from "@/hooks/useTurnoPersonas";
import { numerosDeLaFila } from "@/lib/turnoTabla";
import { CronologiaDelDia } from "@/components/hr/CronologiaDelDia";
import { Mail } from "lucide-react";

// Expediente del empleado, estilo Hubstaff: se abre en HOY, con su nota y sus
// horas arriba, y la TIRA de pantallazos del día —cada pantalla con su cámara
// pegada en la esquina— agrupada por hora. Para otros días, flechas ‹ ayer / hoy ›
// y un calendario opcional. Todo por t().

const TONO: Record<BandaNota, { bg: string; tx: string; bar: string; chip: string }> = {
  bien: { bg: "bg-success/15 border-success/30", tx: "text-success", bar: "bg-success", chip: "bg-success/10 text-success" },
  ojo: { bg: "bg-warning/15 border-warning/30", tx: "text-warning", bar: "bg-warning", chip: "bg-warning/10 text-warning" },
  mal: { bg: "bg-destructive/15 border-destructive/30", tx: "text-destructive", bar: "bg-destructive", chip: "bg-destructive/10 text-destructive" },
};

type Tr = (k: TranslationKey, v?: Record<string, string | number>) => string;

function sumarDias(ymd: string, delta: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

// Dónde firmar cada captura: si ya está en el NAS (enNas), por su nasPath; si no,
// por su path del buzón.
const claveFoto = (c: CapturaDia | null): string | null => (c ? (c.enNas ? c.nasPath : c.path) : null);

// Abrir una captura del buzón por su path (las faltas de monitor_eventos nunca van al NAS).
const abrirPath = async (path: string) => { const u = await urlCaptura(path); if (u) window.open(u, "_blank", "noopener"); };

// Un MOMENTO del día: una pantalla con su cámara pegada (o, si no hay pantalla,
// la cámara sola). Se emparejan por cercanía en el tiempo (≤ 90 s).
interface Momento { id: string; createdAt: string; pantalla: CapturaDia | null; camara: CapturaDia | null; fueraDeLugar: boolean | null; veredicto: string | null; capId: string; perdonado: boolean; }

function construirMomentos(capturas: CapturaDia[]): Momento[] {
  const desc = (a: CapturaDia, b: CapturaDia) => (a.createdAt < b.createdAt ? 1 : -1);
  const pantallas = capturas.filter((c) => c.tipo === "pantalla").sort(desc);
  const camaras = capturas.filter((c) => c.tipo === "camara").sort(desc);
  const usadas = new Set<string>();
  const momentos: Momento[] = [];
  for (const p of pantallas) {
    let best: CapturaDia | null = null;
    let bestD = Infinity;
    for (const cam of camaras) {
      if (usadas.has(cam.id)) continue;
      const d = Math.abs(Date.parse(cam.createdAt) - Date.parse(p.createdAt));
      if (d < bestD) { bestD = d; best = cam; }
    }
    if (best && bestD <= 90_000) usadas.add(best.id); else best = null;
    momentos.push({ id: p.id, createdAt: p.createdAt, pantalla: p, camara: best, fueraDeLugar: p.fueraDeLugar, veredicto: p.veredicto, capId: p.id, perdonado: p.perdonado });
  }
  for (const cam of camaras) {
    if (usadas.has(cam.id)) continue;
    momentos.push({ id: cam.id, createdAt: cam.createdAt, pantalla: null, camara: cam, fueraDeLugar: cam.fueraDeLugar, veredicto: cam.veredicto, capId: cam.id, perdonado: cam.perdonado });
  }
  return momentos.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}


// La TIRA de pantallazos del día (modelo Hubstaff): agrupada por hora, cada
// momento con su pantalla grande y su cámara pegada en la esquina. Firma las URLs
// de lo visible y se re-firma al cambiar de día (caducan a 2 min).
type FiltroCaptura = "todos" | "fuera" | "camara" | "pantalla";
interface HoraDelDia { ms: number; total: number; fuera: number; casillas: Array<{ desde: number; momentos: Momento[]; rep: Momento | null; fuera: number }> }
const sinCamaraMom = (m: Momento): boolean => !m.camara || m.camara.caraVisible === false;
function pasaFiltro(m: Momento, f: FiltroCaptura): boolean {
  if (f === "fuera") return m.fueraDeLugar === true;
  if (f === "camara") return sinCamaraMom(m);
  if (f === "pantalla") return !m.pantalla;
  return true;
}

/** Avisa una vez cuando la hora entra en pantalla (para cargar sus fotos). */
function HoraQueSeVe({ ms, alVerse, children }: { ms: number; alVerse: (ms: number) => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") { alVerse(ms); return; }
    const obs = new IntersectionObserver((entradas) => {
      if (entradas.some((e) => e.isIntersecting)) { alVerse(ms); obs.disconnect(); }
    }, { rootMargin: "600px 0px" });
    obs.observe(el);
    return () => obs.disconnect();
  }, [ms, alVerse]);
  return <div ref={ref}>{children}</div>;
}

function TiraDelDia({ capturas, t }: { capturas: CapturaDia[]; t: Tr }) {
  const momentos = useMemo(() => construirMomentos(capturas), [capturas]);
  const [filtro, setFiltro] = useState<FiltroCaptura>("todos");
  const conteos = useMemo(() => ({
    fuera: momentos.filter((m) => m.fueraDeLugar === true).length,
    camara: momentos.filter(sinCamaraMom).length,
    pantalla: momentos.filter((m) => !m.pantalla).length,
  }), [momentos]);
  const filtrados = useMemo(() => momentos.filter((m) => pasaFiltro(m, filtro)), [momentos, filtro]);
  // TODAS LAS HORAS (Alvaro, 18/11/2026: «necesito ver todas las horas»): una
  // fila por hora, de la más nueva a la más vieja (19/11: plegable, con su resumen
  // y 6 miniaturas; al abrirla, TODAS sus fotos); en rojo si hubo algo fuera de
  // lugar; tocar una abre el visor ahí y se recorre el día entero con las flechas.
  // Las horas sin fotos en medio también salen (juntas en una línea).
  const visibles = filtrados;
  const horas = useMemo(() => {
    if (filtrados.length === 0) return [] as HoraDelDia[];
    const porHora = new Map<number, Momento[]>();
    for (const m of filtrados) {
      const d = new Date(m.createdAt);
      d.setMinutes(0, 0, 0);
      const k = d.getTime();
      const l = porHora.get(k);
      if (l) l.push(m); else porHora.set(k, [m]);
    }
    const claves = [...porHora.keys()];
    const max = Math.max(...claves), min = Math.min(...claves);
    const out: HoraDelDia[] = [];
    for (let k = max; k >= min; k -= 3_600_000) {
      const delaHora = porHora.get(k) ?? [];
      const casillas = Array.from({ length: 6 }, (_, i) => {
        const asc = delaHora
          .filter((m) => Math.floor(new Date(m.createdAt).getMinutes() / 10) === i)
          .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
        return {
          desde: k + i * 600_000,
          momentos: asc,
          rep: asc.find((m) => m.pantalla) ?? asc[0] ?? null,
          fuera: asc.filter((m) => m.fueraDeLugar === true && !m.perdonado).length,
        };
      });
      out.push({ ms: k, casillas, total: delaHora.length, fuera: casillas.reduce((a, c) => a + c.fuera, 0) });
    }
    return out;
  }, [filtrados]);
  // Las horas vacías seguidas se juntan en una sola línea («3 PM – 1 AM · sin capturas»).
  const filasHoras = useMemo(() => {
    const filas: Array<{ tipo: "hora"; h: HoraDelDia } | { tipo: "hueco"; desde: number; hasta: number; n: number }> = [];
    for (const h of horas) {
      const ult = filas[filas.length - 1];
      if (h.total === 0 && ult?.tipo === "hueco") { ult.desde = h.ms; ult.n++; }
      else if (h.total === 0) filas.push({ tipo: "hueco", desde: h.ms, hasta: h.ms, n: 1 });
      else filas.push({ tipo: "hora", h });
    }
    return filas;
  }, [horas]);
  const ahoraMs = Date.now();
  const [urls, setUrls] = useState<Record<string, string>>({});

  // Si una miniatura del buzón falla (p. ej. la firma venció tras una sesión
  // larga), se RE-FIRMA sola una vez — así nunca queda el ícono de imagen rota.
  // Las del NAS se firman por argos-foto, no acá. Alvaro, 04/11.
  const refirmados = useRef<Set<string>>(new Set());
  const reFirmar = async (c: CapturaDia | null) => {
    if (!c || c.enNas || refirmados.current.has(c.path)) return;
    refirmados.current.add(c.path);
    const u = await urlCaptura(c.path);
    if (u) setUrls((prev) => ({ ...prev, [c.path]: u }));
  };

  // Se firma solo lo que se ve: la foto de cada casilla y el momento abierto en
  // el visor (con el anterior y el siguiente). Lo ya firmado no se repite.
  const [visorIdx, setVisorIdx] = useState<number | null>(null);
  // TODAS las fotos de cada hora (Alvaro, 18/11/2026: «quiero ver todas»): se
  // firman las de las horas que ya entraron en pantalla (y el visor), no el día
  // entero de golpe.
  const [horasVistas, setHorasVistas] = useState<Set<number>>(new Set());
  const marcarHoraVista = useCallback((ms: number) => {
    setHorasVistas((prev) => (prev.has(ms) ? prev : new Set(prev).add(ms)));
  }, []);
  // HORAS PLEGABLES (Alvaro, 19/11/2026: «no en este orden… por hora, algo bien
  // bonito, bien friendly»): cada hora es una fila con su resumen y 6 miniaturas
  // (una cada 10 min); al tocarla se abren TODAS sus fotos. Se firma solo eso.
  const [abiertas, setAbiertas] = useState<Set<number>>(new Set());
  const alternarHora = (ms: number) => setAbiertas((prev) => {
    const n = new Set(prev);
    if (n.has(ms)) n.delete(ms); else n.add(ms);
    return n;
  });
  const aFirmar = useMemo(() => {
    const lista: Momento[] = [];
    for (const h of horas) {
      if (abiertas.has(h.ms)) lista.push(...h.casillas.flatMap((c) => c.momentos));
      else if (horasVistas.has(h.ms)) for (const c of h.casillas) if (c.rep) lista.push(c.rep);
    }
    if (visorIdx !== null) for (const i of [visorIdx - 1, visorIdx, visorIdx + 1]) if (visibles[i]) lista.push(visibles[i]);
    return lista;
  }, [horas, horasVistas, abiertas, visorIdx, visibles]);
  useEffect(() => {
    let vivo = true;
    void (async () => {
      // Las del buzón se firman con Supabase; las que ya están en el NAS, por la
      // edge argos-foto (un solo viaje). El mapa se indexa por clave (path o nasPath).
      const buzon = new Set<string>();
      const nas = new Set<string>();
      for (const m of aFirmar) {
        for (const c of [m.pantalla, m.camara]) {
          if (!c) continue;
          const k = claveFoto(c);
          if (!k || urls[k]) continue;
          if (c.enNas && c.nasPath) nas.add(c.nasPath);
          else if (!c.enNas) buzon.add(c.path);
        }
      }
      if (nas.size === 0 && buzon.size === 0) return;
      const [nasUrls, buzonUrls] = await Promise.all([urlsDeNas([...nas]), urlsDelBuzon([...buzon])]);
      if (vivo) setUrls((prev) => ({ ...prev, ...nasUrls, ...buzonUrls }));
    })();
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aFirmar]);

  // Visor pop-up: índice del momento abierto dentro de `visibles`. Flechas del
  // teclado pasan entre momentos; Esc cierra. (visibles va de más nuevo a más viejo.)
  const puedePerdonar = usePuedePerdonar();
  const perdonar = usePerdonarCaptura();
  useEffect(() => {
    if (visorIdx === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setVisorIdx((i) => (i === null ? i : Math.max(0, i - 1)));
      else if (e.key === "ArrowLeft") setVisorIdx((i) => (i === null ? i : Math.min(visibles.length - 1, i + 1)));
      else if (e.key === "Escape") setVisorIdx(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visorIdx, visibles.length]);

  if (momentos.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-12 text-center text-muted-foreground">
        <ScreenShare className="h-7 w-7 opacity-40" />
        <p className="text-sm">{t("hr.exp.sinCapturas")}</p>
      </div>
    );
  }

  const chips: Array<{ k: FiltroCaptura; lbl: string; n?: number }> = [
    { k: "todos", lbl: t("hr.exp.filtroTodos") },
    { k: "fuera", lbl: t("hr.exp.filtroFuera"), n: conteos.fuera },
    { k: "camara", lbl: t("hr.exp.filtroCamara"), n: conteos.camara },
    { k: "pantalla", lbl: t("hr.exp.filtroPantalla"), n: conteos.pantalla },
  ];

  return (
    <div className="flex flex-col gap-5">
      {/* Filtros: ver solo fuera de lugar, sin cámara o sin pantalla. */}
      <div className="flex flex-wrap items-center gap-2">
        {chips.map((c) => (
          <button
            key={c.k}
            type="button"
            onClick={() => setFiltro(c.k)}
            className={`inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition ${filtro === c.k ? "bg-foreground/90 text-background shadow-sm" : "bg-foreground/[0.06] text-muted-foreground hover:text-foreground dark:bg-black/30"}`}
          >
            {c.lbl}
            {c.n != null && c.n > 0 && <span className="tabular-nums opacity-70">{c.n}</span>}
          </button>
        ))}
      </div>

      {filtrados.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">{t("hr.exp.filtroVacio")}</p>
      ) : (
        <div className="flex flex-col gap-2">
          {filasHoras.map((f) => f.tipo === "hueco" ? (
            <div key={`hueco-${f.hasta}`} className="flex items-center gap-2 rounded-xl border border-dashed border-border/60 px-3 py-1.5 text-xs text-muted-foreground dark:border-border/30">
              <span className="font-semibold text-foreground/70">
                {f.n === 1 ? format(new Date(f.desde), "h a", { locale: es }) : `${format(new Date(f.hasta), "h a", { locale: es })} – ${format(new Date(f.desde), "h a", { locale: es })}`}
              </span>
              <span>· {t("hr.exp.horas.sinFotos")}{f.n > 1 ? ` · ${f.n} h` : ""}</span>
            </div>
          ) : (() => {
            const h = f.h;
            const todas = h.casillas.flatMap((c) => c.momentos);
            const sinCam = todas.filter((m) => !m.camara).length;
            const sinPant = todas.filter((m) => !m.pantalla).length;
            const abierta = abiertas.has(h.ms);
            const miniatura = (m: Momento, chica: boolean) => {
              const hora = a12(format(new Date(m.createdAt), "HH:mm"));
              const urlP = m.pantalla ? urls[claveFoto(m.pantalla)!] : undefined;
              const urlC = !m.pantalla && m.camara ? urls[claveFoto(m.camara)!] : undefined;
              const mala = m.fueraDeLugar === true && !m.perdonado;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={(e) => { e.stopPropagation(); setVisorIdx(visibles.indexOf(m)); }}
                  title={`${hora}${m.veredicto ? ` · ${m.veredicto}` : ""}`}
                  className={`group relative aspect-[16/10] overflow-hidden rounded-control bg-muted/40 transition ${mala ? "ring-2 ring-destructive/70" : "ring-1 ring-border/30 hover:ring-primary/50"}`}
                >
                  {urlP || urlC ? (
                    <img src={(urlP ?? urlC)!} alt={hora} loading="lazy" onError={() => reFirmar(m.pantalla ?? m.camara)} className="h-full w-full object-cover" />
                  ) : m.pantalla || m.camara ? (
                    <div className="h-full w-full animate-pulse bg-foreground/[0.06]" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-muted-foreground"><ScreenShareOff className="h-3.5 w-3.5 opacity-60" /></div>
                  )}
                  <span className={`absolute bottom-0.5 left-0.5 rounded bg-black/65 px-1 font-semibold tabular-nums text-white ${chica ? "text-[8px]" : "text-[9px]"}`}>{hora}</span>
                  {mala && (
                    <span className="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded bg-destructive text-destructive-foreground" title={t("hr.exp.fueraDeLugar")}>
                      <AlertTriangle className="h-2.5 w-2.5" />
                    </span>
                  )}
                </button>
              );
            };
            return (
              <HoraQueSeVe key={h.ms} ms={h.ms} alVerse={marcarHoraVista}>
                <div className={`overflow-hidden rounded-xl border transition-colors ${abierta ? "border-border bg-muted/50 dark:border-border/40 dark:bg-black/25" : "border-border bg-muted/40 hover:bg-muted/60 dark:border-border/30 dark:bg-black/20 dark:hover:bg-black/25"}`}>
                  {/* Cabecera: la hora, su resumen y abrir/cerrar. */}
                  <button type="button" onClick={() => alternarHora(h.ms)} aria-expanded={abierta}
                    className="flex w-full items-center gap-3 px-3 py-2.5 text-left">
                    <span className="w-14 shrink-0 font-display text-base font-semibold leading-none text-foreground">{format(new Date(h.ms), "h a", { locale: es })}</span>
                    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                      <span className="tabular-nums">{t("hr.exp.fotosN", { n: h.total })}</span>
                      {h.fuera > 0 && (
                        <span className="inline-flex items-center gap-1 font-medium text-foreground/90">
                          <span className="h-1.5 w-1.5 rounded-full bg-destructive" aria-hidden />{t("hr.exp.fueraN", { n: h.fuera })}
                        </span>
                      )}
                      {sinCam > 0 && <span className="inline-flex items-center gap-1"><CameraOff className="h-3 w-3" />{t("hr.exp.horas.sinCamMin", { n: sinCam })}</span>}
                      {sinPant > 0 && <span className="inline-flex items-center gap-1"><ScreenShareOff className="h-3 w-3" />{t("hr.exp.horas.sinPantMin", { n: sinPant })}</span>}
                    </span>
                    <span className="hidden shrink-0 text-[11px] font-medium text-primary sm:inline">{abierta ? t("hr.exp.horas.ocultar") : t("hr.exp.horas.verTodas", { n: h.total })}</span>
                    <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${abierta ? "rotate-180" : ""}`} />
                  </button>
                  {abierta ? (
                    // Abierta: TODAS las fotos de la hora, en orden.
                    <div className="grid grid-cols-4 gap-1.5 px-3 pb-3 sm:grid-cols-6 lg:grid-cols-10">
                      {todas.map((m) => miniatura(m, true))}
                    </div>
                  ) : (
                    // Cerrada: 6 miniaturas, una cada 10 minutos.
                    <div className="grid grid-cols-3 gap-1.5 px-3 pb-3 sm:grid-cols-6">
                      {h.casillas.map((c, i) => c.rep ? (
                        <div key={i} className="min-w-0">{miniatura(c.rep, false)}</div>
                      ) : (
                        <div key={i} className="flex aspect-[16/10] items-center justify-center rounded-control border border-dashed border-border/30 text-[9px] tabular-nums text-muted-foreground/60">
                          {a12(format(new Date(c.desde), "HH:mm"))}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </HoraQueSeVe>
            );
          })())}
        </div>
      )}

      {/* ── Pop-up: pantalla (1) grande + cámara (2) flotante, con su minuto exacto ── */}
      {visorIdx !== null && visibles[visorIdx] && (() => {
        const m = visibles[visorIdx];
        const urlP = m.pantalla ? urls[claveFoto(m.pantalla)!] : undefined;
        const urlC = m.camara ? urls[claveFoto(m.camara)!] : undefined;
        const hp = m.pantalla ? formatUI(new Date(m.pantalla.createdAt), "HH:mm:ss") : null;
        const hc = m.camara ? formatUI(new Date(m.camara.createdAt), "HH:mm:ss") : null;
        return (
          <Dialog open onOpenChange={(o) => { if (!o) setVisorIdx(null); }}>
            <DialogContent className="max-w-5xl bg-none from-transparent p-2 pt-14 sm:p-3 sm:pt-14">
              <DialogTitle className="sr-only">{t("hr.exp.pantallazosDia")}</DialogTitle>
              <div className="flex flex-col gap-2.5">
                <div className="relative overflow-hidden rounded-xl border border-border/50 bg-black">
                  <div className="relative mx-auto aspect-[16/10] max-h-[68vh] w-full max-w-[calc(68vh*16/10)]">
                    {m.pantalla ? (
                      urlP ? <img src={urlP} alt="" className="h-full w-full object-contain" /> : <div className="flex h-full w-full items-center justify-center text-muted-foreground"><Loader2 className="h-6 w-6 animate-spin" /></div>
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-muted-foreground"><ScreenShareOff className="h-9 w-9 opacity-60" /><span className="text-xs font-semibold">{t("hr.exp.sinPantalla")}</span></div>
                    )}
                    {/* 1 Pantalla + su hora */}
                    <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-2 rounded-lg bg-black/60 px-2.5 py-1.5 text-xs font-semibold text-white backdrop-blur-sm">
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-[11px] text-primary-foreground">1</span>
                      {t("hr.exp.pantalla")}{hp && <span className="font-normal tabular-nums opacity-75">· {hp}</span>}
                    </span>
                    {m.fueraDeLugar && (
                      <span className="absolute left-2.5 top-11 inline-flex items-center gap-1 rounded-lg bg-destructive px-2 py-1 text-[11px] font-semibold text-destructive-foreground">
                        <AlertTriangle className="h-3 w-3" />{t("hr.exp.fueraDeLugar")}
                      </span>
                    )}
                    {/* 2 Cámara, flotante */}
                    <div className="absolute bottom-2.5 right-2.5 w-[32%] max-w-[230px] overflow-hidden rounded-lg border-2 border-white/80 shadow-xl">
                      <div className="relative aspect-[4/3] bg-black">
                        {m.camara ? (
                          urlC ? <img src={urlC} alt="" className="h-full w-full object-cover" /> : <div className="flex h-full w-full items-center justify-center text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /></div>
                        ) : (
                          <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-destructive"><CameraOff className="h-5 w-5" /><span className="text-[9px] font-semibold">{t("hr.exp.camaraApagada")}</span></div>
                        )}
                        <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
                          <span className="flex h-4 w-4 items-center justify-center rounded-full bg-primary text-[9px] text-primary-foreground">2</span>{t("hr.exp.camara")}{hc && <span className="font-normal tabular-nums opacity-75">· {hc}</span>}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
                {/* Veredicto de la IA */}
                {m.veredicto && (
                  <div className={`flex items-start gap-2 rounded-lg border border-border/40 bg-card/40 px-3 py-2 text-sm ${m.fueraDeLugar && !m.perdonado ? "text-destructive" : "text-muted-foreground"}`}>
                    <Sparkles className="mt-0.5 h-4 w-4 shrink-0 opacity-70" /><span>{m.veredicto}</span>
                  </div>
                )}
                {/* Perdonar la falta (solo dueño + admins): no baja la nota. Ej.: un
                    PR que SÍ puede ver redes de sus creadoras. */}
                {m.fueraDeLugar && (
                  m.perdonado ? (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-success">
                      <span className="flex items-center gap-2"><Check className="h-4 w-4 shrink-0" />{t("hr.exp.perdonada")}</span>
                      {puedePerdonar && (
                        <button type="button" disabled={perdonar.isPending}
                          onClick={() => perdonar.mutate({ id: m.capId, perdonar: false })}
                          className="text-xs font-medium text-muted-foreground underline-offset-2 hover:underline disabled:opacity-50">
                          {t("hr.exp.perdonarQuitar")}
                        </button>
                      )}
                    </div>
                  ) : puedePerdonar ? (
                    <button type="button" disabled={perdonar.isPending}
                      onClick={() => perdonar.mutate({ id: m.capId, perdonar: true })}
                      className="flex items-center justify-center gap-2 rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-sm font-semibold text-primary transition hover:bg-primary/15 disabled:opacity-50">
                      {perdonar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                      {t("hr.exp.perdonar")}
                    </button>
                  ) : null
                )}
                {/* Navegación entre momentos */}
                <div className="flex items-center justify-between">
                  <button type="button" onClick={() => setVisorIdx((i) => (i === null ? i : Math.min(visibles.length - 1, i + 1)))} disabled={visorIdx >= visibles.length - 1} className="flex h-9 items-center gap-1.5 rounded-lg border border-border/50 bg-card/40 px-3 text-sm font-medium text-muted-foreground transition hover:text-foreground disabled:opacity-40">
                    <ChevronLeft className="h-4 w-4" />{t("hr.exp.masViejo")}
                  </button>
                  <span className="text-xs tabular-nums text-muted-foreground">{a12(format(new Date(m.createdAt), "HH:mm"))} · {visibles.length - visorIdx}/{visibles.length}</span>
                  <button type="button" onClick={() => setVisorIdx((i) => (i === null ? i : Math.max(0, i - 1)))} disabled={visorIdx <= 0} className="flex h-9 items-center gap-1.5 rounded-lg border border-border/50 bg-card/40 px-3 text-sm font-medium text-muted-foreground transition hover:text-foreground disabled:opacity-40">
                    {t("hr.exp.masNuevo")}<ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        );
      })()}
    </div>
  );
}

// Etiqueta y color de cada factor de la nota, para el desglose.
const FACTOR_LBL: Record<string, TranslationKey> = {
  pantalla: "hr.resumen.pantalla", camara: "hr.resumen.camara", atencion: "hr.resumen.atencion", horas: "hr.panel.factorHoras",
  // Nota v3 (18/11/2026)
  llamados: "hr.nota.llamados", puntualidad: "hr.nota.puntualidad", puesto: "hr.nota.puesto",
};

// El CONTENIDO del desglose «Cómo se arma la nota» (Alvaro, 04/11). Responde
// «69, ¿basado en qué?» — cada factor (pantalla/cámara/atención/horas) con su %
// REAL, cuántos puntos aporta y sobre qué prueba se midió. Se usa en el HOVER
// (al poner el cursor sobre un número) y en el pop-up de clic, para que la nota
// nunca sea una cifra a ciegas. La evidencia (pantallazos con su cámara y el
// juicio de la IA) está abajo en la misma página.
// ASISTENCIA del día (Alvaro, 05/11): horario asignado + entró/salió reales +
// diferencia (tarde/temprano). No toca la nota (son sanciones aparte). Si no hay
// horario asignado o no se registró ingreso, se dice así, no se inventa.
function AsistenciaDia({ horario, dia, userId, nombre, t }: {
  horario: { entrada: string | null; salida: string | null };
  dia: DiaExpediente;
  userId: string | undefined;
  nombre: string;
  t: Tr;
}) {
  const hhmm = (iso: string | null | undefined): string | null => {
    if (!iso) return null;
    try {
      return new Date(iso).toLocaleTimeString("es-CO", { timeZone: "America/Bogota", hour: "2-digit", minute: "2-digit", hour12: false });
    } catch { return null; }
  };
  // LAS TRES CASILLAS EN UNA FRANJA, COMO LOS NÚMEROS DE ARRIBA (29/11/2026): neutras,
  // la hora en blanco; lo malo solo con un puntito y la diferencia en gris.
  const { t: tr } = useLanguage();
  const entradaReal = hhmm(dia.entroAt);
  const salidaReal = hhmm(dia.salioAt);
  const minDif = (hAsig: string | null, hReal: string | null): number | null => {
    if (!hAsig || !hReal) return null;
    const [ha, ma] = hAsig.split(":").map(Number);
    const [hr, mr] = hReal.split(":").map(Number);
    if (Number.isNaN(ha) || Number.isNaN(hr)) return null;
    return (hr * 60 + mr) - (ha * 60 + ma);
  };
  const difEntrada = minDif(horario.entrada, entradaReal);  // + = tarde, − = antes
  const difSalida = minDif(horario.salida, salidaReal);     // − = temprano, + = de más

  // ¿Sigue EN SALA ahora? (hoy + última captura fresca). Si es así no mostramos
  // "Salió": lo que se calculaba como salida puede ser un break o el último latido
  // de alguien que sigue trabajando (Alvaro, 09/11).
  const hoyBog = new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
  const ultimaCap = dia.capturas.reduce((mx, c) => (c.createdAt > mx ? c.createdAt : mx), "");
  const enSalaAhora = dia.fecha === hoyBog && !!ultimaCap && Date.now() - Date.parse(ultimaCap) < 5 * 60_000;

  const diasTardes = difEntrada != null && difEntrada > 5; // tolerancia fija 5 min aquí
  const dioSalidaTemprano = !enSalaAhora && difSalida != null && difSalida < -5;

  return (
    <div className="mt-1">
      <p className="mb-2.5 flex items-center gap-2 px-1 text-xs font-medium text-muted-foreground">
        <Gauge className="h-3.5 w-3.5" />{t("hr.exp.asistencia")}
      </p>
      <div className="grid grid-cols-1 overflow-hidden rounded-2xl border border-border/80 dark:border-border/40 sm:grid-cols-3 [&>*]:border-border/70 dark:[&>*]:border-border/40 max-sm:[&>*:not(:first-child)]:border-t sm:[&>*:not(:first-child)]:border-l">
        <div className="flex min-w-0 flex-col items-center gap-1 px-3 py-3 text-center">
          <CasillaNumero etq={t("hr.exp.asigHorario")} valor={horario.entrada && horario.salida ? rango12(horario.entrada, horario.salida) : "—"} sub={horario.entrada && horario.salida ? "" : t("hr.exp.sinHorarioAsignado")} />
        </div>
        <div className="flex min-w-0 flex-col items-center gap-1 px-3 py-3 text-center">
          <CasillaNumero etq={t("hr.exp.entroHora")} valor={a12(entradaReal) ?? "—"} punto={diasTardes ? "bg-warning" : null}
            sub={diasTardes && difEntrada != null ? tr("hr.persona.sub.tarde", { d: humano(tr, difEntrada) }) : ""} />
        </div>
        <div className="flex min-w-0 flex-col items-center gap-1 px-3 py-3 text-center">
          {enSalaAhora
            ? <CasillaNumero etq={t("hr.exp.salioHora")} valor={t("hr.exp.enSala")} punto="bg-success" sub="" />
            : <CasillaNumero etq={t("hr.exp.salioHora")} valor={a12(salidaReal) ?? "—"} punto={dioSalidaTemprano ? "bg-warning" : null}
                sub={dioSalidaTemprano && difSalida != null ? tr("hr.persona.sub.antes", { d: humano(tr, -difSalida) }) : ""} />}
        </div>
      </div>
      {(diasTardes || dioSalidaTemprano) && (
        <p className="mt-2 text-[11px] text-muted-foreground">{t("hr.exp.asistenciaNota")}</p>
      )}

      {/* PRUEBA de la tardanza (Alvaro, 08/11): foto del momento que entró + hora
          exacta + a quién/cuándo llegó el correo + ver el correo. Nada de adivinar. */}
      {diasTardes && (
        <PruebaTardanza
          userId={userId}
          fecha={dia.fecha}
          nombre={nombre}
          entroAt={dia.entroAt ?? null}
          horarioEntrada={horario.entrada}
          entradaReal={entradaReal}
          tardeMin={difEntrada ?? 0}
          capturas={dia.capturas}
          t={t}
        />
      )}
    </div>
  );
}

// Busca la captura de CÁMARA más cercana a la hora de entrada (±15 min).
function fotoDeEntrada(capturas: CapturaDia[], entroAt: string | null): CapturaDia | null {
  if (!entroAt) return null;
  const t0 = Date.parse(entroAt);
  if (Number.isNaN(t0)) return null;
  let best: CapturaDia | null = null;
  let bestD = 15 * 60 * 1000;
  for (const c of capturas) {
    if (c.tipo !== "camara") continue;
    const d = Math.abs(Date.parse(c.createdAt) - t0);
    if (d < bestD) { bestD = d; best = c; }
  }
  return best;
}

function PruebaTardanza({ userId, fecha, nombre, entroAt, horarioEntrada, entradaReal, tardeMin, capturas, t }: {
  userId: string | undefined;
  fecha: string;
  nombre: string;
  entroAt: string | null;
  horarioEntrada: string | null;
  entradaReal: string | null;
  tardeMin: number;
  capturas: CapturaDia[];
  t: Tr;
}) {
  const foto = useMemo(() => fotoDeEntrada(capturas, entroAt), [capturas, entroAt]);
  const [urlFoto, setUrlFoto] = useState<string | null>(null);
  const [verGrande, setVerGrande] = useState(false);
  const [verCorreo, setVerCorreo] = useState(false);
  const [correo, setCorreo] = useState<{ a: string[] | null; enviadoAt: string | null; rol: string | null } | null>(null);

  const hhmm = (iso: string | null): string | null => {
    if (!iso) return null;
    try { return new Date(iso).toLocaleTimeString("es-CO", { timeZone: "America/Bogota", hour: "2-digit", minute: "2-digit", hour12: false }); } catch { return null; }
  };

  // Firma la foto de entrada (caduca ~2 min; se re-firma al abrir en grande).
  useEffect(() => {
    let vivo = true;
    void (async () => {
      const path = foto ? (foto.enNas ? foto.nasPath : foto.path) : null;
      if (!path) { setUrlFoto(null); return; }
      const u = await urlCaptura(path);
      if (vivo) setUrlFoto(u ?? null);
    })();
    return () => { vivo = false; };
  }, [foto]);

  // ¿Se mandó el correo de constancia? A quién y cuándo (tardanzas_registro).
  useEffect(() => {
    let vivo = true;
    void (async () => {
      if (!userId) return;
      const { data } = await (supabase as unknown as { from: (t: string) => { select: (c: string) => { eq: (k: string, v: string) => { eq: (k: string, v: string) => { maybeSingle: () => Promise<{ data: { correo_a: string[] | null; correo_enviado_at: string | null; turno_nombre: string | null } | null }> } } } } })
        .from("tardanzas_registro").select("correo_a, correo_enviado_at, turno_nombre").eq("user_id", userId).eq("dia", fecha).maybeSingle();
      if (vivo) setCorreo(data ? { a: data.correo_a, enviadoAt: data.correo_enviado_at, rol: data.turno_nombre } : null);
    })();
    return () => { vivo = false; };
  }, [userId, fecha]);

  const correoHoraTxt = a12(hhmm(correo?.enviadoAt ?? null));

  return (
    <div className={`mt-4 p-4 ${PANEL}`}>
      <p className="mb-3 flex items-center gap-2 text-xs font-medium text-foreground/90">
        <span className="h-1.5 w-1.5 rounded-full bg-warning" aria-hidden />{t("hr.exp.prueba.titulo")}
        <span className="font-normal text-muted-foreground">· {t("hr.exp.prueba.entroTarde", { min: tardeMin })}</span>
      </p>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-stretch">
        {/* Foto del momento de entrada */}
        <div className="shrink-0">
          {urlFoto ? (
            <button type="button" onClick={() => setVerGrande(true)} className="group relative block h-28 w-40 overflow-hidden rounded-xl border border-border/50">
              <img src={urlFoto} alt="" className="h-full w-full object-cover transition group-hover:brightness-110" />
              <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-2 py-1 text-left text-[10px] font-semibold text-white tabular-nums">
                {t("hr.exp.prueba.fotoEntrada", { hora: a12(hhmm(foto?.createdAt ?? null) ?? entradaReal) ?? "—" })}
              </span>
            </button>
          ) : (
            <div className="flex h-28 w-40 flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border/50 bg-card/20 text-center text-muted-foreground">
              <CameraOff className="h-5 w-5 opacity-50" />
              <span className="px-2 text-[10px]">{t("hr.exp.prueba.sinFoto")}</span>
            </div>
          )}
        </div>

        {/* Info del correo + botón */}
        <div className="flex min-w-0 flex-1 flex-col justify-between gap-2 rounded-xl border border-border/70 bg-background/50 p-3 dark:border-border/40 dark:bg-white/[0.03]">
          <div className="flex items-start gap-2">
            <Mail className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0">
              <p className={`text-sm font-medium ${correo?.enviadoAt ? "text-foreground" : "text-muted-foreground"}`}>
                {correo?.enviadoAt
                  ? t("hr.exp.prueba.correoSi", { n: correo.a?.length ?? 0, hora: correoHoraTxt ?? "—" })
                  : t("hr.exp.prueba.correoNo")}
              </p>
              {correo?.a && correo.a.length > 0 && (
                <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{correo.a.join(" · ")}</p>
              )}
            </div>
          </div>
          <Button variant="outline" size="sm" className="self-start rounded-control" onClick={() => setVerCorreo(true)}>
            <Mail className="mr-1.5 h-3.5 w-3.5" />{correo?.enviadoAt ? t("hr.exp.prueba.verCorreo") : t("hr.exp.prueba.verCorreoPreview")}
          </Button>
        </div>
      </div>

      {/* Foto grande */}
      <Dialog open={verGrande} onOpenChange={setVerGrande}>
        <DialogContent className="max-w-2xl p-2">
          <DialogTitle className="sr-only">{t("hr.exp.prueba.titulo")}</DialogTitle>
          {urlFoto && <img src={urlFoto} alt="" className="max-h-[80vh] w-full rounded-lg object-contain" />}
        </DialogContent>
      </Dialog>

      {/* El correo exacto que se mandó */}
      <Dialog open={verCorreo} onOpenChange={setVerCorreo}>
        <DialogContent className="max-w-2xl overflow-hidden p-0">
          <DialogTitle className="border-b border-border/40 p-4">{correo?.enviadoAt ? t("hr.exp.prueba.correoTitulo") : t("hr.exp.prueba.verCorreoPreview")}</DialogTitle>
          {correo?.a && correo.a.length > 0 && (
            <p className="px-4 pt-3 text-[11px] text-muted-foreground">
              <span className="font-semibold">{t("hr.exp.prueba.destinatarios")}</span> {correo.a.join(" · ")}
            </p>
          )}
          <iframe
            title="email"
            srcDoc={correoTardanzaHTML({
              nombre,
              rol: correo?.rol ?? null,
              horario: horarioEntrada ?? "—",
              entro: a12(entradaReal) ?? "—",
              tardeMin,
              esPrueba: !correo?.enviadoAt,
            })}
            className="w-full border-0"
            style={{ height: "min(70vh, 640px)", background: "#eef1f6" }}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}

// El desglose en MINUTOS de un factor (Alvaro 08/11): de dónde sale el %.
// Pantalla = compartió vs no; Cámara = con cámara vs sin / fuera de cuadro.
function desgloseDeFactor(
  clave: string,
  dia: DiaExpediente,
  atencion: { pct: number; ok: number; n: number } | null,
  t: Tr,
): { lbl: string; valor: string; color: string }[] {
  const min = (s: number | undefined) => enHoras((Number(s) || 0) / 60);
  const act = dia.segActivo ?? 0, sp = dia.segSinPantalla ?? 0, sc = dia.segSinCamara ?? 0, fc = dia.segFueraCamara ?? 0;
  if (clave === "pantalla") {
    return [
      { lbl: t("hr.exp.desg.compartio"), valor: min(act + sc + fc), color: "hsl(var(--primary))" },
      { lbl: t("hr.exp.desg.sinPantalla"), valor: min(sp), color: "hsl(var(--muted-foreground))" },
    ];
  }
  if (clave === "camara") {
    return [
      { lbl: t("hr.exp.desg.conCamara"), valor: min(act + sp), color: "hsl(var(--primary))" },
      { lbl: t("hr.exp.desg.sinCamara"), valor: min(sc), color: "hsl(var(--muted-foreground))" },
      ...(fc > 0 ? [{ lbl: t("hr.exp.desg.fueraCuadro"), valor: min(fc), color: "hsl(var(--warning))" }] : []),
    ];
  }
  if (clave === "atencion" && atencion && atencion.n > 0) {
    return [{ lbl: t("hr.exp.desg.pantallazosBien"), valor: `${atencion.ok} / ${atencion.n}`, color: "hsl(var(--primary))" }];
  }
  return [];
}

function DesgloseNotaContenido({ dia, atencion, t, compacto }: {
  dia: DiaExpediente;
  atencion: { pct: number; ok: number; n: number } | null;
  t: Tr;
  /** inline bajo la nota (siempre visible): sin el número grande repetido ni la
   *  lista de faltas (que ya está abajo en la página). */
  compacto?: boolean;
}) {
  const nota = dia.nota;
  const [factorAbierto, setFactorAbierto] = useState<string | null>(null);
  const bandaTono = nota.banda ? TONO[nota.banda] : null;
  const pantallaFactor = nota.factores.find((f) => f.clave === "pantalla");
  const reglaDura = pantallaFactor?.sub != null && pantallaFactor.sub < 5;
  // Momentos de cámara que SE PUDIERON MEDIR hoy (cara_visible no nulo): la prueba
  // detrás del % de cámara.
  const momCamMedida = new Set(
    dia.capturas.filter((c) => c.tipo === "camara" && c.caraVisible != null).map((c) => Math.floor(Date.parse(c.createdAt) / 120000)),
  ).size;

  // Línea de prueba bajo cada factor: sobre qué se midió de verdad.
  const prueba = (clave: string): string | null => {
    if (clave === "camara") return momCamMedida > 0 ? t("hr.exp.pruebaCamara", { n: momCamMedida }) : t("hr.exp.pruebaCamaraNadie");
    if (clave === "atencion") return atencion ? t("hr.exp.pruebaAtencion", { ok: atencion.ok, n: atencion.n }) : t("hr.exp.pruebaAtencionSin");
    if (clave === "llamados") return t("hr.nota.pruebaLlamados", { n: dia.llamadosArgos ?? 0, e: dia.escaladosArgos ?? 0 });
    if (clave === "puntualidad") return dia.tardeMinNota ? t("hr.nota.pruebaTarde", { n: dia.tardeMinNota }) : t("hr.nota.pruebaATiempo");
    if (clave === "puesto") return t("hr.nota.pruebaPuesto", { n: dia.minFueraPuesto ?? 0 });
    return null;
  };

  if (nota.valor == null) {
    return <p className="py-4 text-center text-sm text-muted-foreground">{t("hr.exp.desgloseSinNota")}</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      {/* La nota grande + su banda (no en la versión inline: el tile ya la muestra) */}
      {!compacto && (
        <div className={`flex items-center gap-3 rounded-2xl border p-3 ${bandaTono?.bg ?? "border-border/40 bg-card/40"}`}>
          <span className={`font-display text-3xl font-bold tabular-nums ${bandaTono?.tx ?? ""}`}>{nota.valor}</span>
          <span className="text-xs text-muted-foreground">{t("hr.exp.desgloseSub", { valor: nota.valor })}</span>
        </div>
      )}

      {/* Los factores: % real, barra, aporte en puntos y la prueba. EXPANDIBLES
          (Alvaro 08/11): al tocar uno se abre el desglose en MINUTOS reales —
          cuánto compartió pantalla y cuánto no, cuánto con cámara y cuánto no —
          para ver de dónde sale el %. */}
      <div className="flex flex-col gap-2.5">
        {nota.factores.map((f) => {
          const pr = prueba(f.clave);
          const filas = desgloseDeFactor(f.clave, dia, atencion, t);
          const abierto = factorAbierto === f.clave;
          const puedeAbrir = filas.length > 0;
          return (
            <div key={f.clave} className="overflow-hidden rounded-xl border border-border bg-background/50 dark:border-border/30 dark:bg-black/20">
              <button type="button" disabled={!puedeAbrir}
                onClick={() => setFactorAbierto(abierto ? null : f.clave)}
                className={`w-full space-y-1 px-3 py-2 text-left ${puedeAbrir ? "transition hover:bg-foreground/[0.03]" : ""}`}>
                <div className="flex items-baseline gap-2">
                  <span className="text-sm font-medium">{t(FACTOR_LBL[f.clave] ?? "hr.resumen.pantalla")}</span>
                  {puedeAbrir && <ChevronDown className={`h-3.5 w-3.5 text-muted-foreground/60 transition ${abierto ? "rotate-180" : ""}`} />}
                  <span className="ml-auto text-sm font-semibold tabular-nums">
                    {f.sub == null ? <span className="text-xs font-normal text-muted-foreground">{t("hr.exp.factorSinDato")}</span> : `${Math.round(f.sub)}%`}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-foreground/[0.06]">
                  {/* Los colores de la barra de Shift: verde desde 90 %, ámbar 60–89, rojo menos. */}
                  <div className={`shift-barra h-full rounded-full ${f.sub == null ? "bg-transparent" : f.sub >= 90 ? COLOR_BARRA.trabajo : f.sub >= 60 ? COLOR_BARRA.sinCamara : COLOR_BARRA.aviso}`} style={{ width: `${f.sub == null ? 0 : Math.round(f.sub)}%` }} />
                </div>
                {pr && <p className="text-[11px] text-muted-foreground">{pr}</p>}
              </button>
              {abierto && (
                <div className="border-t border-border px-3 py-2 dark:border-border/30">
                  <div className="flex flex-col gap-1">
                    {filas.map((r) => (
                      <div key={r.lbl} className="flex items-baseline gap-2 text-[12px]">
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: r.color }} />
                        <span className="text-muted-foreground">{r.lbl}</span>
                        <span className="ml-auto font-semibold tabular-nums">{r.valor}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {reglaDura && (
        <div className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-[11px] text-destructive">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{t("hr.exp.reglaDura")}
        </div>
      )}

      {/* Qué pasó hoy + nota de la prueba: solo en el pop-up completo. En la
          versión inline las faltas ya están listadas abajo en la página. */}
      {!compacto && (
        <>
          <div className="border-t border-border/40 pt-3">
            <p className="mb-1.5 text-xs font-semibold text-muted-foreground">{t("hr.exp.desgloseFaltas")}</p>
            {dia.faltas.length === 0 ? (
              <p className="text-[11px] text-muted-foreground">{t("hr.exp.desgloseSinFaltas")}</p>
            ) : (
              <div className="flex flex-col gap-1">
                {dia.faltas.slice(0, 8).map((f) => {
                  const lbl = LABEL_FALTA[f.tipo as FaltaTipo];
                  return (
                    <div key={f.id} className="flex items-center gap-2 text-[11px]">
                      <AlertTriangle className="h-3 w-3 shrink-0 text-destructive/70" />
                      <span className="min-w-0 flex-1 truncate">{lbl ? t(lbl) : f.tipo}</span>
                      <span className="shrink-0 tabular-nums text-muted-foreground">{formatUI(new Date(f.createdAt), "HH:mm")}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <p className="text-[11px] italic text-muted-foreground">{t("hr.exp.desglosePrueba")}</p>
        </>
      )}
    </div>
  );
}

const PUNTO_BANDA: Record<string, string> = { bien: "bg-success", ojo: "bg-warning", mal: "bg-destructive" };

export default function HRExpediente() {
  const { canFunction } = usePermissions();
  const { t } = useLanguage();
  return canFunction("N:argos.expediente", true) ? <ExpedientePermitido /> : <Page><p>{t("posiciones.funcionNoPermitida")}</p></Page>;
}

function ExpedientePermitido() {
  const { userId } = useParams<{ userId: string }>();
  const { t, language } = useLanguage();
  const [exportando, setExportando] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  // Volver SIEMPRE a Argos (a la pestaña de donde saliste): si vinimos de un
  // panel de Argos, trae su URL en el state (volverA) y la usa; si no, al monitor.
  const volverA = (location.state as { volverA?: string } | null)?.volverA ?? "/hr/monitor-ia";
  const hoyStr = useMemo(() => new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" }), []);
  // Se abre en HOY, o en el día que traiga el link (?dia=AAAA-MM-DD, nunca futuro).
  // El día elegido manda; el mes sale de él (para cargar y para el calendario).
  const [diaSel, setDiaSel] = useState<string>(() => diaDelLink(location.search, hoyStr));
  const [verCalendario, setVerCalendario] = useState(false);
  const [verDesglose, setVerDesglose] = useState(false);
  // PESTAÑAS (Alvaro, 27/11/2026: «más seccionado, como pestañitas, no un scroll
  // infinito»): arriba queda fijo el resumen del día; debajo, una sección a la vez.
  type Pestana = "resumen" | "paso" | "dia" | "pago" | "avisos" | "apps";
  const [pestana, setPestana] = useState<Pestana>("resumen");
  const anio = Number(diaSel.slice(0, 4));
  const mes = Number(diaSel.slice(5, 7));
  const { canFunction } = usePermissions();
  const { expediente, cargando, error, hoy } = useExpedienteEmpleado(userId ?? null, anio, mes);

  const esHoy = diaSel === hoy;
  const puedeAvanzar = diaSel < hoy;
  const moverDia = (delta: number) => {
    const s = sumarDias(diaSel, delta);
    if (s <= hoy) { setDiaSel(s); setVerCalendario(false); }
  };

  const dia = useMemo<DiaExpediente>(() => {
    const d = expediente?.dias.get(diaSel);
    if (d) return d;
    return { fecha: diaSel, horas: 0, faltas: [], minutosPausaDeMas: 0, capturas: [], nota: { valor: null, banda: null, factores: [] } };
  }, [diaSel, expediente]);

  const conVivo = !!userId && canFunction("N:argos.presencia", true) && !cargando && !error && esHoy;
  // LO QUE PASÓ EN SU TURNO (Alvaro, 27/11/2026: «no hace correlación»): la misma
  // raya y la misma lista que en Shift, para que lo de aquí cuadre con lo de allá.
  // Usa la misma consulta que Shift (si vienes de ahí, ya está cargada).
  const turno = useTurnoTabla(diaSel, esHoy, !!userId);
  const filaTurno = turno.data?.filas.find((f) => f.userId === userId && f.llegada != null) ?? null;
  // SU HORARIO DE ESE DÍA (29/11/2026, Isabel el sáb 28: arriba «No tiene horario ese
  // día» y en Shift 9:00 AM – 7:00 PM): el de su fila de Shift (que ya sabe el tipo de
  // horario y el que eligió); si no sale en Shift, el de ESE día (no el de hoy).
  const filaDelDia = turno.data?.filas.find((f) => f.userId === userId) ?? null;
  // Las fotos de cámara de ese turno, para la prueba de cada renglón de «Lo que pasó»
  // (08/12/2026). Aparte del mes: son pocas y no dependen de que el mes termine de cargar.
  const iniFotos = filaTurno ? Math.min(filaTurno.turnoInicio ?? Infinity, ...filaTurno.franja.map((x) => x.inicio)) : Infinity;
  const finFotos = filaTurno ? Math.max(filaTurno.turnoFin ?? -Infinity, ...filaTurno.franja.map((x) => x.fin)) : -Infinity;
  const hayRangoFotos = Number.isFinite(iniFotos) && Number.isFinite(finFotos);
  const fotosCam = useFotosDeCamaraDelTurno(userId,
    // Redondeado a 10 min: en un turno en vivo el final se mueve y no hay que volver a pedir cada vez.
    hayRangoFotos ? Math.floor(iniFotos / 600_000) * 600_000 - 300_000 : null,
    hayRangoFotos ? Math.ceil(finFotos / 600_000) * 600_000 + 300_000 : null, pestana === "paso");
  // EL NOMBRE Y LA FOTO NO ESPERAN AL MES (Alvaro, 29/11/2026: arriba «No name» y un
  // ícono mientras el resumen ya tenía sus datos): primero el expediente; si aún no
  // llega, su fila de Shift (nombre y foto); si tampoco, su perfil.
  const fotoShift = userId ? turno.fotos[userId] : undefined;
  const perfil = useQuery({
    enabled: !!userId && !expediente?.nombre && !filaDelDia?.nombre,
    queryKey: ["perfil-ficha", userId],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("full_name, avatar_url, avatar_seed").eq("id", userId!).maybeSingle();
      if (error) throw error;
      return data as { full_name: string | null; avatar_url: string | null; avatar_seed: string | null } | null;
    },
  });
  const nombre = expediente?.nombre || filaDelDia?.nombre || perfil.data?.full_name?.trim() || t("hr.noName");
  const foto = expediente
    ? { src: expediente.avatarUrl, seed: expediente.avatarSeed }
    : fotoShift ? { src: fotoShift.foto ?? null, seed: fotoShift.seed ?? null }
      : perfil.data ? { src: perfil.data.avatar_url, seed: perfil.data.avatar_seed } : null;
  const hayPersona = !!expediente || !!filaDelDia || !!perfil.data;
  const horarioDelDia = useQuery({
    enabled: !!userId && !filaDelDia,
    queryKey: ["horario-del-dia", userId, diaSel],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const h = horarioDe(await cargarHorarios([userId!], diaSel), userId!);
      return { entrada: h.entrada?.slice(0, 5) ?? null, salida: h.salida?.slice(0, 5) ?? null };
    },
  });
  const horario = useMemo<{ entrada: string | null; salida: string | null }>(
    () => (filaDelDia ? { entrada: filaDelDia.entrada, salida: filaDelDia.salida } : horarioDelDia.data ?? expediente?.horario ?? { entrada: null, salida: null }),
    [filaDelDia, horarioDelDia.data, expediente?.horario],
  );
  // Lo del Hub (supervisores) también en «Lo que pasó» (27/11/2026).
  const hubDia = useHubDelDia(diaSel);
  const hubDeEl = useMemo(() => (hubDia.data?.eventos ?? []).filter((e) => e.userId === userId), [hubDia.data, userId]);

  // % DE ATENCIÓN DEL DÍA (estilo Hubstaff): de los pantallazos que la IA ya
  // juzgó este día, qué porción estaba en lo suyo. Sin juzgados → "—" (no 0).
  const atencion = useMemo(() => {
    const juzgadas = dia.capturas.filter((x) => x.tipo === "pantalla" && x.veredicto != null);
    if (juzgadas.length === 0) return null;
    // Las PERDONADAS cuentan como en lo suyo (no bajan la nota).
    const ok = juzgadas.filter((x) => x.fueraDeLugar !== true || x.perdonado).length;
    return { pct: Math.round((ok / juzgadas.length) * 100), ok, n: juzgadas.length };
  }, [dia]);
  const permitidoMin = expediente?.permitidoMin ?? 40;
  // La misma cuenta que el vigía (argos_sin_pantalla_seg): con la cámara apagada el
  // reloj ya no ve la pantalla, así que también cuenta (13/11/2026).
  const sinPantallaMin = Math.round(((dia.segSinPantalla ?? 0) + (dia.segSinCamara ?? 0) + (dia.segPausa ?? 0) + (dia.segSinConexion ?? 0)) / 60 + (dia.minFueraCowork ?? 0));
  // HOY, LOS NÚMEROS DE ARRIBA = LOS DEL RESUMEN (Alvaro, 29/11/2026): con su fila de
  // Shift (hoy, o si el mes todavía no llega), lo conectado, sin pantalla y lo que se
  // pasó salen de ahí; la revisión de Argos, de la misma cuenta de Shift. «—» solo
  // cuando de verdad no hay dato.
  const vivo = filaTurno && (esHoy || !expediente) ? numerosDeLaFila(filaTurno) : null;
  const horasMin = vivo ? vivo.conectadoMin : expediente ? Math.round(dia.horas * 60) : null;
  const sinPantallaVer = vivo ? vivo.sinPantallaMin : expediente ? sinPantallaMin : null;
  const pausasDeMas = vivo ? vivo.pausasDeMasMin : expediente ? dia.minutosPausaDeMas : null;
  const personasDia = useTurnoPersonas(diaSel, 0, 24, !!userId && !expediente);
  const atencionVer = useMemo(() => {
    if (expediente || atencion) return atencion;
    const p = personasDia.personas.find((x) => x.userId === userId);
    if (!p || p.atencionPct == null || !p.atencionN) return null;
    const pct = Math.round(p.atencionPct);
    return { pct, n: p.atencionN, ok: Math.round((p.atencionN * pct) / 100) };
  }, [expediente, atencion, personasDia.personas, userId]);
  const diaTexto = esHoy ? t("hr.exp.hoy") : format(new Date(diaSel + "T12:00:00"), "EEEE d 'de' MMMM", { locale: es });

  // Celdas del mes para el calendario opcional (lunes primero).
  const celdas = useMemo(() => {
    const primero = new Date(anio, mes - 1, 1).getDay();
    const offset = (primero + 6) % 7;
    const dias = new Date(anio, mes, 0).getDate();
    const out: (string | null)[] = [];
    for (let i = 0; i < offset; i++) out.push(null);
    for (let d = 1; d <= dias; d++) out.push(`${anio}-${String(mes).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
    return out;
  }, [anio, mes]);
  const mesTexto = useMemo(() => new Date(anio, mes - 1, 1).toLocaleDateString("es-CO", { month: "long", year: "numeric" }), [anio, mes]);

  return (
    <Page>
      <Button
        variant="ghost"
        size="sm"
        className="mb-1 gap-1.5 self-start text-muted-foreground hover:text-foreground"
        onClick={() => navigate(volverA)}
      >
        <ArrowLeft className="h-4 w-4" />
        {t("hr.exp.volverArgos")}
      </Button>

      {/* LA CABECERA, COMO LA DE SHIFT (Alvaro, 29/11/2026: «estética por todos lados»):
          un solo bloque, sin cajas dentro de cajas. Arriba quién es y el día; debajo (hoy,
          con el en vivo encima) UNA franja de números, cada casilla abre su explicación. */}
      {/* LA CABECERA COMO LA DE COWORK (Alvaro, 29/11/2026: «es lo que manda para la
          plataforma en general»): una tarjeta grande con la foto redonda, el nombre grande y
          el gris debajo, la acción a la derecha en píldora y, tras una línea fina, el día. */}
      <section className="mt-2 w-full">
          {/* El nombre con el encabezado canónico (PageHeader, contrato de diseño), dentro
              de la tarjeta grande como la de Cowork: foto redonda, nombre y el gris debajo. */}
          <PageHeader
            className="mb-0"
            icon={hayPersona ? <UserAvatar name={nombre} src={foto?.src ?? undefined} seed={foto?.seed ?? undefined} size="lg" /> : <Gauge className="h-5 w-5" />}
            title={nombre}
            subtitle={[t("hr.exp.title"), horario.entrada && horario.salida
              ? [filaDelDia?.opcionNombre, rango12(horario.entrada, horario.salida)].filter(Boolean).join(" · ")
              : t("hr.exp.c.sinHorario")].join(" · ")}
            actions={<>{canFunction("N:argos.pdf", false) && (
              <Button variant="outline" className="w-full gap-2 rounded-full md:w-auto" disabled={!expediente || cargando || !!error || exportando} onClick={async () => {
                if (!expediente || !canFunction("N:argos.pdf", false)) return;
                setExportando(true);
                try { await exportarExpediente(expediente, `${anio}-${String(mes).padStart(2, "0")}`, language); }
                catch { toast.error(t("posiciones.errorGuardar")); }
                finally { setExportando(false); }
              }}>
                {exportando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}{t("posiciones.c.descargar_reporte")}
              </Button>
            )}</>}
          />
          {/* Tras la línea fina, el día (como «Entrar con el código de tu sala»). */}
          <div className="mt-5 flex flex-col items-center gap-2 border-t border-border/40 pt-4 md:flex-row md:justify-between">
            <span className="text-xs text-muted-foreground">{t("hr.exp.sub")}</span>
            {/* El día: ‹ Hoy · sáb 28 ›, «Hoy» si es otro día y el calendario (con la nota de cada día). */}
            <div className="flex min-w-0 items-center gap-1 sm:shrink-0">
              <div className="flex h-8 shrink-0 items-center rounded-full border border-border/50">
                <button type="button" onClick={() => moverDia(-1)} aria-label={t("hr.exp.diaAnterior")} title={t("hr.exp.diaAnterior")}
                  className="flex h-8 w-7 items-center justify-center rounded-l-full text-muted-foreground transition hover:text-foreground">
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span aria-live="polite" className="min-w-[6rem] whitespace-nowrap px-1 text-center text-xs font-medium tabular-nums text-foreground first-letter:uppercase">{diaTexto}</span>
                <button type="button" onClick={() => moverDia(1)} disabled={!puedeAvanzar} aria-label={t("hr.exp.diaSiguiente")} title={t("hr.exp.diaSiguiente")}
                  className="flex h-8 w-7 items-center justify-center rounded-r-full text-muted-foreground transition hover:enabled:text-foreground disabled:opacity-30">
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
              {!esHoy && (
                <button type="button" onClick={() => { setDiaSel(hoy); setVerCalendario(false); }}
                  className="h-8 shrink-0 rounded-full px-2.5 text-xs font-medium text-primary transition hover:bg-foreground/[0.06]">
                  {t("hr.turno.hoy")}
                </button>
              )}
              <Popover open={verCalendario} onOpenChange={setVerCalendario}>
                <PopoverTrigger asChild>
                  <button type="button" aria-label={t("hr.exp.calendario")} title={t("hr.exp.calendario")}
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition hover:bg-foreground/[0.06] ${verCalendario ? "text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
                    <CalendarDays className="h-4 w-4" />
                  </button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-72 rounded-2xl p-3">
                  <p className="mb-2 text-center text-xs capitalize text-muted-foreground">{mesTexto}</p>
                  {/* 7 columnas = los 7 días de la semana; cada día con su nota. */}
                  <div className="mb-1 grid grid-cols-7 gap-1 text-center text-[10px] font-medium text-muted-foreground sm:grid-cols-7">
                    {["L", "M", "M", "J", "V", "S", "D"].map((d, i) => <div key={i}>{d}</div>)}
                  </div>
                  <div className="grid grid-cols-7 gap-1 sm:grid-cols-7">
                    {celdas.map((f, i) => {
                      if (!f) return <div key={i} />;
                      const d = expediente?.dias.get(f);
                      const cc = d?.nota.banda ? TONO[d.nota.banda] : null;
                      const futuro = f > hoy;
                      const sel = f === diaSel;
                      return (
                        <button key={i} type="button" disabled={futuro} onClick={() => { setDiaSel(f); setVerCalendario(false); }}
                          className={`flex aspect-square flex-col items-center justify-center rounded-lg border text-xs transition disabled:opacity-30
                            ${cc ? cc.bg : "border-border/50 bg-foreground/[0.02] dark:border-border/30"} ${sel ? "ring-2 ring-primary" : "hover:border-foreground/30"}`}>
                          <span className={`tabular-nums ${f === hoy ? "font-bold text-primary" : "text-foreground/80"}`}>{Number(f.slice(8))}</span>
                          {d?.nota.valor != null && <span className={`text-[10px] font-bold tabular-nums ${cc?.tx}`}>{d.nota.valor}</span>}
                        </button>
                      );
                    })}
                  </div>
                </PopoverContent>
              </Popover>
            </div>
          </div>
      </section>

          {/* PRIMERO EL EN VIVO, DESPUÉS LOS NÚMEROS (Alvaro, 27/11/2026). */}
          <div className="mt-5 flex flex-col gap-5">
          {conVivo && userId && <div className="order-1 min-w-0"><AhoraEnVivo userId={userId} capturas={dia.capturas} junto /></div>}
          {(() => {
            const debia = horario.entrada?.slice(0, 5) ?? null;
            const salida = horario.salida?.slice(0, 5) ?? null;
            // La llegada DEL TURNO (la de Shift) cuando la hay: el primer ingreso del día
            // calendario agarra la cola del turno de ayer en quien sale a medianoche
            // (Alvaro, 27/11/2026: Daniel «Arrived 12:00 AM» con turno de 4 PM).
            const entroIso = filaTurno?.llegada != null ? new Date(filaTurno.llegada).toISOString() : dia.entroAt;
            const entro = entroIso ? new Date(entroIso).toLocaleTimeString("es-CO", { timeZone: "America/Bogota", hour: "2-digit", minute: "2-digit", hour12: false }) : null;
            const aMin = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
            // Tarde: la misma cuenta de Shift (con la tolerancia de su horario) cuando hay
            // fila de Shift; si no, más de 5 min sobre la hora de entrada.
            const tardeCalc = debia && entro ? aMin(entro) - aMin(debia) : null;
            const tarde = filaDelDia ? filaDelDia.tardeMin : tardeCalc != null && tardeCalc > 5 ? tardeCalc : null;
            const durTurno = debia && salida ? ((aMin(salida) - aMin(debia) + 1440) % 1440 || 1440) : null;
            const fuera = atencionVer ? atencionVer.n - atencionVer.ok : 0;
            const mins = (m: number | null) => (m == null ? "—" : humano(t, m));
            const casillas: Array<{ k: string; etq: string; corto: string; v: string; unidad?: string; sub: string; punto: string | null }> = [
              { k: "nota", etq: t("hr.exp.nota"), corto: t("hr.exp.nota"), v: dia.nota.valor != null ? String(dia.nota.valor) : "—", unidad: "/ 100",
                sub: !expediente ? "" : dia.nota.banda ? t(dia.nota.banda === "bien" ? "hr.exp.banda.bien" : dia.nota.banda === "ojo" ? "hr.exp.banda.ojo" : "hr.exp.banda.mal") : t("hr.persona.sub.sinNota"),
                punto: dia.nota.banda && dia.nota.banda !== "bien" ? (PUNTO_BANDA[dia.nota.banda] ?? null) : null },
              { k: "entro", etq: t("hr.exp.c.entro"), corto: t("hr.persona.c.entro"), v: a12(entro) ?? "—",
                sub: !debia ? t("hr.persona.sub.sinHorario") : !entro ? t("hr.persona.sub.debia", { h: a12(debia) ?? debia }) : tarde != null ? t("hr.persona.sub.tarde", { d: humano(t, tarde) }) : t("hr.persona.sub.aTiempo"),
                punto: tarde != null ? "bg-warning" : debia && !entro && !esHoy ? "bg-destructive" : null },
              { k: "horas", etq: t("hr.exp.c.horas"), corto: t("hr.exp.corto.horas"), v: mins(horasMin),
                sub: horasMin == null ? "" : durTurno ? t("hr.persona.sub.deTurno", { b: humano(t, durTurno) }) : t("hr.persona.sub.enCowork"), punto: null },
              { k: "foco", etq: t("hr.persona.c.revision"), corto: t("hr.persona.c.revision"), v: atencionVer ? `${atencionVer.pct}%` : "—",
                sub: !atencionVer ? (cargando ? "" : t("hr.persona.sub.sinRevisar")) : fuera > 0 ? t("hr.persona.sub.fuera", { n: fuera }) : t("hr.persona.sub.revisadas", { n: atencionVer.n }),
                punto: atencionVer == null ? null : atencionVer.pct < 60 || fuera > 0 ? "bg-destructive" : atencionVer.pct < 80 ? "bg-warning" : null },
              { k: "sinPantalla", etq: t("hr.exp.c.sinPantalla"), corto: t("hr.exp.corto.sinPantalla"), v: mins(sinPantallaVer), sub: sinPantallaVer == null ? "" : t("hr.persona.sub.permitido", { n: humano(t, permitidoMin) }),
                punto: sinPantallaVer == null ? null : sinPantallaVer > permitidoMin ? "bg-destructive" : sinPantallaVer > permitidoMin * 0.8 ? "bg-warning" : null },
              { k: "faltas", etq: t("hr.exp.c.faltas"), corto: t("hr.exp.corto.faltas"), v: expediente ? String(dia.faltas.length) : "—", sub: expediente ? t("hr.persona.sub.enCamara") : "", punto: expediente && dia.faltas.length > 0 ? "bg-warning" : null },
              { k: "pausas", etq: t("hr.exp.c.pausas"), corto: t("hr.exp.corto.pausas"), v: mins(pausasDeMas), sub: pausasDeMas == null ? "" : t("hr.persona.sub.comidaBano"), punto: pausasDeMas ? "bg-warning" : null },
            ];
            // «Faltas» lleva a la lista de esas faltas (27/11/2026).
            const irAFaltas = () => {
              setPestana("dia");
              setTimeout(() => document.getElementById("faltas-del-dia")?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
            };
            // Lo que explica cada casilla al tocarla (Alvaro, 28/11/2026: «descríbeme
            // bien la situación, si no, eso se mira horrible»).
            const Fila = ({ a, b, tono }: { a: string; b: string; tono?: string }) => (
              <div className="flex items-baseline justify-between gap-4 py-1.5 text-sm">
                <span className="text-muted-foreground">{a}</span>
                <span className={`font-medium tabular-nums ${tono ?? "text-foreground"}`}>{b}</span>
              </div>
            );
            const Nota = ({ children }: { children: ReactNode }) => <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{children}</p>;
            const detalleDe = (k: string): ReactNode => {
              if (k === "nota") return <DesgloseNotaContenido dia={dia} atencion={atencion} t={t} compacto />;
              if (k === "entro") return !debia ? <Nota>{t("hr.exp.pop.sinHorario")}</Nota> : (
                <div className="divide-y divide-border/40">
                  <Fila a={t("hr.exp.pop.debia")} b={a12(debia) ?? debia} />
                  <Fila a={t("hr.exp.pop.llego")} b={a12(entro) ?? t("hr.exp.pop.noLlego")} />
                  {entro && <Fila a={t("hr.exp.pop.diferencia")} b={tarde != null ? t("hr.exp.pop.tarde", { d: humano(t, tarde) }) : t("hr.exp.pop.aTiempo")} tono={tarde != null ? "text-warning" : "text-success"} />}
                </div>
              );
              if (k === "horas") return (
                <>
                  <div className="divide-y divide-border/40">
                    <Fila a={t("hr.exp.pop.conectado")} b={mins(horasMin)} />
                    {debia && salida && <Fila a={t("hr.exp.pop.turno")} b={`${a12(debia)} – ${a12(salida)}`} />}
                    {durTurno && <Fila a={t("hr.exp.pop.duracion")} b={humano(t, durTurno)} />}
                    {durTurno && horasMin != null && <Fila a={t("hr.exp.pop.lleva")} b={`${Math.min(100, Math.round((horasMin * 100) / durTurno))}%`} />}
                  </div>
                  <Nota>{t("hr.exp.pop.horasExpl")}</Nota>
                </>
              );
              if (k === "foco") return !atencionVer ? <Nota>{t("hr.exp.pop.focoNada")}</Nota> : (
                <>
                  <div className="divide-y divide-border/40">
                    <Fila a={t("hr.exp.pop.revisadas")} b={String(atencionVer.n)} />
                    <Fila a={t("hr.exp.pop.enLoSuyo")} b={String(atencionVer.ok)} tono="text-success" />
                    <Fila a={t("hr.exp.pop.fuera")} b={String(fuera)} tono={fuera > 0 ? "text-destructive" : undefined} />
                  </div>
                  <Nota>{t("hr.exp.pop.focoExpl")}</Nota>
                </>
              );
              if (k === "sinPantalla") {
                // De qué hora a qué hora (Alvaro, 28/11/2026: «decir exactamente de qué
                // hora a qué hora no compartió la pantalla»): los tramos de su turno.
                const tipos = ["sin_pantalla", "sin_camara", "corte", "pausa"] as const;
                const piezas = (filaTurno?.franja ?? [])
                  .filter((x) => (tipos as readonly string[]).includes(x.tipo))
                  .map((x) => ({ tipo: x.tipo as string, inicio: x.inicio, fin: x.fin }))
                  .sort((a, b) => a.inicio - b.inicio);
                const tramos: typeof piezas = [];
                for (const x of piezas) {
                  const prev = tramos[tramos.length - 1];
                  if (prev && prev.tipo === x.tipo && x.inicio - prev.fin < 60_000) { prev.fin = Math.max(prev.fin, x.fin); continue; }
                  tramos.push({ ...x });
                }
                const hora = (ms: number) => a12(new Date(ms).toLocaleTimeString("en-GB", { timeZone: "America/Bogota", hour: "2-digit", minute: "2-digit", hour12: false })) ?? "";
                const dura = (ms: number) => { const sg = Math.max(1, Math.round(ms / 1000)); return sg < 60 ? t("hr.exp.pop.seg", { n: sg }) : humano(t, Math.round(sg / 60)); };
                return (
                  <>
                    <div className="divide-y divide-border/40">
                      <Fila a={t("hr.exp.pop.permitido")} b={humano(t, permitidoMin)} />
                      {sinPantallaVer == null ? null : sinPantallaVer <= permitidoMin
                        ? <Fila a={t("hr.exp.pop.leQueda")} b={humano(t, permitidoMin - sinPantallaVer)} tono="text-success" />
                        : <Fila a={t("hr.exp.pop.sePaso")} b={humano(t, sinPantallaVer - permitidoMin)} tono="text-destructive" />}
                    </div>
                    <p className="mb-1.5 mt-4 text-xs font-medium text-muted-foreground">{t("hr.exp.pop.tramos")}</p>
                    {tramos.length === 0 ? <p className="text-xs text-muted-foreground">{t("hr.exp.pop.sinTramos")}</p> : (
                      <ul className="max-h-56 space-y-1 overflow-y-auto pr-1">
                        {tramos.map((x) => (
                          <li key={`${x.tipo}-${x.inicio}`} className="flex items-baseline gap-3 rounded-lg bg-foreground/[0.03] px-2.5 py-1.5 text-sm">
                            <span className="shrink-0 tabular-nums text-foreground">{x.fin - x.inicio >= 60_000 ? `${hora(x.inicio)} – ${hora(x.fin)}` : hora(x.inicio)}</span>
                            <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{t(`hr.exp.pop.tipo.${x.tipo}` as TranslationKey)}</span>
                            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{dura(x.fin - x.inicio)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    <Nota>{t("hr.exp.pop.sinPantallaExpl")}</Nota>
                  </>
                );
              }
              if (k === "faltas") {
                if (dia.faltas.length === 0) return <Nota>{t("hr.exp.pop.sinFaltas")}</Nota>;
                const por = new Map<string, number>();
                for (const f of dia.faltas) { const l = LABEL_FALTA[f.tipo as FaltaTipo]; const n = l ? t(l) : f.tipo; por.set(n, (por.get(n) ?? 0) + 1); }
                return (
                  <>
                    <p className="mb-1 text-xs text-muted-foreground">{t("hr.exp.pop.faltasExpl")}</p>
                    <div className="divide-y divide-border/40">
                      {[...por.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([n, c]) => <Fila key={n} a={n} b={`× ${c}`} />)}
                    </div>
                    <button type="button" onClick={irAFaltas}
                      className="mt-3 inline-flex w-full items-center justify-center gap-1 rounded-full border border-border/60 px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-foreground/[0.06]">
                      {t("hr.exp.verFaltas")} <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </>
                );
              }
              if (k === "pausas") return (
                <>
                  <Fila a={t("hr.exp.pop.deMas")} b={mins(pausasDeMas)} tono={pausasDeMas ? "text-destructive" : "text-success"} />
                  <Nota>{t(pausasDeMas ? "hr.exp.pop.pausasMal" : "hr.exp.pop.pausasBien")}</Nota>
                </>
              );
              return null;
            };
            // La franja se vuelve a dibujar (y sus números suben) solo al cambiar de persona o de día.
            return (
              <div key={`${userId}-${diaSel}`} className={`order-2 ${FRANJA_NUMEROS}`}>
                {casillas.map((x) => (
                  <Popover key={x.k}>
                    <PopoverTrigger asChild>
                      <button type="button"
                        className={`flex min-w-0 flex-col items-center gap-1 px-2 py-2.5 text-center transition hover:bg-foreground/[0.03] focus-visible:bg-foreground/[0.05] focus-visible:outline-none data-[state=open]:bg-foreground/[0.06] ${x.k === "nota" ? "col-span-3 sm:col-span-1" : ""}`}>
                        <CasillaNumero etq={x.corto} valor={x.v} unidad={x.unidad} sub={x.sub} punto={x.punto} />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent align="start" sideOffset={8} className="w-80 max-w-[calc(100vw-2rem)] rounded-2xl p-0">
                      <div className="border-b border-border/50 px-5 pb-4 pt-4">
                        <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                          {x.punto && <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${x.punto}`} aria-hidden />}{x.etq}
                        </p>
                        <p className="mt-1.5 font-display text-3xl font-semibold tabular-nums leading-none">
                          {x.v}{x.unidad && <span className="ml-1 text-sm font-normal text-muted-foreground">{x.unidad}</span>}
                        </p>
                        <p className="mt-1.5 text-xs text-muted-foreground">{x.sub}</p>
                      </div>
                      <div className="px-5 py-4">{detalleDe(x.k)}</div>
                    </PopoverContent>
                  </Popover>
                ))}
              </div>
            );
          })()}
          </div>

      {/* UNA SOLA FILA DE PESTAÑAS (Alvaro, 29/11/2026: había dos que empezaban con
          «Resumen»): Resumen (el del turno y, debajo, Argos) · Lo que pasó · Por hora ·
          Pago · Avisos · Apps. En el teléfono se deslizan de lado. */}
      <div className="mt-5">
        <PestanasPersona<Pestana>
          valor={pestana}
          onCambio={setPestana}
          items={[
            ["resumen", t("hr.exp.tab.resumen")], ["paso", t("hr.persona.tab.paso")], ["dia", t("hr.exp.tab.dia")],
            ["pago", t("hr.exp.tab.pago")], ["avisos", t("hr.exp.tab.avisos")], ["apps", t("hr.exp.tab.apps")],
          ]}
        />
      </div>

      {pestana === "resumen" && (
        <>
      {filaTurno && (
        <div className="mt-4">
          <ResumenDelTurno f={filaTurno} t={t} calculadoAt={turno.data?.calculadoAt ?? Date.now()}
            hub={hubDia.data?.resumen.find((r) => r.userId === userId)} alTocar={() => setPestana("paso")} />
        </div>
      )}
      {/* MIENTRAS CARGA EL TURNO (Alvaro, 08/12/2026: «viendo el gráfico para que cargue»): el
          hueco del tablero ya está, latiendo; antes la página saltaba cuando por fin llegaba. */}
      {!filaTurno && turno.isLoading && (
        <div data-testid="tablero-cargando" aria-busy="true" className="mt-4 grid gap-x-6 gap-y-5 rounded-xl border border-border bg-muted/40 px-5 py-5 dark:border-border/30 dark:bg-black/20 lg:grid-cols-[13rem_1fr]">
          <div className="mx-auto h-[132px] w-[132px] animate-pulse rounded-full border-[10px] border-foreground/[0.06]" />
          <div className="grid content-center gap-x-3 gap-y-4 sm:grid-cols-2">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex animate-pulse items-center gap-3">
                <div className="h-11 w-11 shrink-0 rounded-full bg-foreground/[0.06]" />
                <div className="flex flex-1 flex-col gap-2"><div className="h-3 w-24 rounded bg-foreground/[0.06]" /><div className="h-3 w-36 rounded bg-foreground/[0.06]" /></div>
              </div>
            ))}
          </div>
        </div>
      )}
      {/* Argos como MANAGER del día (Alvaro, 09/11): juzga el día con criterio. */}
      <TarjetaArgos nombre={nombre} dia={dia} horario={horario} />

        </>
      )}
      {pestana === "paso" && (
        // LO QUE PASÓ EN SU TURNO (la franja y cada cosa, que se abre con su prueba).
        <div className={`mt-4 ${PANEL}`}>
          {filaTurno ? (
            <LoQuePaso f={filaTurno} t={t} ahora={turno.data?.calculadoAt ?? Date.now()} hub={hubDeEl} sinTitulo
              detalle={(ev) => <DetalleEvento ev={ev} capturas={dia.capturas} t={t} />}
              fotos={(desde, hasta) => <FotosDeCamara capturas={fotosCam.data ?? dia.capturas} cargando={fotosCam.isLoading} desde={desde} hasta={hasta} />} />
          ) : (
            <p className="px-4 py-10 text-center text-sm text-muted-foreground">{turno.isLoading ? t("hr.persona.cargandoTurno") : t("hr.persona.sinTurno")}</p>
          )}
        </div>
      )}
      {pestana === "pago" && (
        <>
      {/* Minutos de gracia del turno (Alvaro, 16/11): cuánto se pagó, cuánto se
          descontó, y RR. HH. puede devolver minutos. */}
      {userId && <GraciaDelDia userId={userId} fecha={dia.fecha} />}
      {/* Horario flexible: lo de ese día que espera decisión (28/11/2026). */}
      {userId && <PorAprobarDelDia userId={userId} fecha={dia.fecha} />}

      {/* Asistencia + el desglose técnico, ya COLAPSADO: el perfil abre limpio y
          el detalle (pantalla/cámara/atención) se abre solo si se quiere. */}
      <section className="tarjeta-ficha mt-4 p-4 lg:p-5">
        <div>
          {expediente && <AsistenciaDia horario={horario} dia={dia} userId={userId} nombre={nombre} t={t} />}

          <button
            type="button"
            onClick={() => setVerDesglose((v) => !v)}
            className={`mt-4 flex w-full items-center justify-between px-4 py-2.5 text-xs font-medium text-muted-foreground transition hover:bg-foreground/[0.03] hover:text-foreground ${PANEL}`}
          >
            <span className="flex items-center gap-2"><Gauge className="h-3.5 w-3.5" />{verDesglose ? t("hr.exp.ocultarDesglose") : t("hr.exp.verDesglose")}</span>
            <ChevronDown className={`h-4 w-4 transition-transform ${verDesglose ? "rotate-180" : ""}`} />
          </button>
          {verDesglose && (
            <div className={`mt-2 p-3.5 ${PANEL}`}>
              <DesgloseNotaContenido dia={dia} atencion={atencion} t={t} compacto />
            </div>
          )}
        </div>
      </section>

        </>
      )}
      {pestana === "avisos" && (
        <>
      {/* Videos de Argos del día (si los hubo). Se esconde solo si no hay. */}
      {userId && canFunction("N:argos.video", true) && <ClipsDelDia userId={userId} fecha={dia.fecha} />}

      {/* Qué le dijo Argos ese día: cronología de nudges (Alvaro, 09/11). */}
      {userId && <AvisosDeArgos userId={userId} fecha={dia.fecha} />}

        </>
      )}


      {/* SU DÍA, HORA POR HORA (Alvaro, 27/11/2026: «fotos por hora» y «lo que hizo» se
          pisaban): sus horas con fotos y, debajo, la línea del día y los días anteriores. */}
      {pestana === "dia" && (
        <>
      {/* TODAS SUS HORAS, justo debajo del en vivo (Alvaro, 13/11 y 18/11/2026:
          «no puedo ver los pantallazos de todo el día», «necesito ver todas las
          horas», «todas las fotos de la hora»): una fila por hora con todas sus fotos. */}
      <section id="expediente-todo-el-dia" className="tarjeta-ficha mt-4 scroll-mt-4 p-4 lg:p-5">
        <div>
          <p className="mb-3 flex items-center gap-1.5 px-1 text-xs font-medium text-muted-foreground">
            <ScreenShare className="h-3.5 w-3.5" />{t("hr.exp.todoElDia")}
          </p>
          {error ? (
            <div className="flex flex-col items-center gap-2 py-12 text-center text-muted-foreground"><AlertTriangle className="h-7 w-7 text-destructive/70" /><p className="text-sm">{t("hr.exp.error")}</p></div>
          ) : cargando ? (
            <BarraCargando className="py-16" />
          ) : (
            <TiraDelDia capturas={dia.capturas} t={t} />
          )}

          {/* Faltas del día, si hay */}
          {/* TODAS, no 20 (Alvaro, 27/11/2026: «Faults 25… que se vea cuáles fueron»). */}
          {dia.faltas.length > 0 && (
            <div id="faltas-del-dia" className="mt-5 scroll-mt-4 border-t border-border/40 pt-4">
              <p className="mb-2 px-1 text-xs font-medium text-muted-foreground">{t("hr.exp.faltas")} · {dia.faltas.length} · {t("hr.persona.sub.enCamara")}</p>
              <div className={`${PANEL} ${RENGLONES}`}>
                {dia.faltas.map((f) => {
                  const lbl = LABEL_FALTA[f.tipo as FaltaTipo];
                  return (
                    <div key={f.id} className="flex items-center gap-2.5 px-3 py-2 transition hover:bg-foreground/[0.03]">
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-warning" aria-hidden />
                      <span className="min-w-0 flex-1 truncate text-xs">{lbl ? t(lbl) : f.tipo}{f.detalle ? ` · ${minutosEnHorasEnTexto(f.detalle)}` : ""}</span>
                      {f.capturaPath && (
                        <button type="button" onClick={() => abrirPath(f.capturaPath!)} className="shrink-0 text-muted-foreground hover:text-primary" title={t("hr.exp.abrir")}><ImageIcon className="h-3.5 w-3.5" /></button>
                      )}
                      <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">{formatUI(new Date(f.createdAt), "HH:mm")}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* QUÉ HIZO, EN ORDEN (Alvaro, 18/11/2026, propuesta 3 «Cronología»): el
          día como un chat, lo más nuevo arriba, lo malo con su prueba y los días
          anteriores debajo. No quita nada: lo de siempre sigue abajo. */}
      {userId && !cargando && !error && (
        <CronologiaDelDia
          userId={userId}
          dia={dia}
          horarioEntrada={expediente?.horario.entrada ?? null}
          diasMes={expediente ? [...expediente.dias.values()] : []}
          esHoy={esHoy}
          onElegirDia={(f) => { setDiaSel(f); setVerCalendario(false); window.scrollTo({ top: 0, behavior: "smooth" }); }}
          onVerMasDias={() => { setVerCalendario(true); window.scrollTo({ top: 0, behavior: "smooth" }); }}
          onVerFotos={() => document.getElementById("expediente-todo-el-dia")?.scrollIntoView({ behavior: "smooth", block: "start" })}
        />
      )}

        </>
      )}

      {pestana === "apps" && (
        <>
      {/* Apps y páginas de la app de computador (Alvaro, 17/11/2026). */}
      {userId && <AppsDelDia userId={userId} fecha={dia.fecha} />}
      {userId && <EquipoDelDia userId={userId} fecha={dia.fecha} />}

        </>
      )}

    </Page>
  );
}

/** El día que pide el link (`?dia=AAAA-MM-DD`), si es válido y no es futuro; si no, hoy. */
/** Lo que se abre en cada línea de «Lo que pasó en su turno» (27/11/2026). */
const PIDE: Record<string, TranslationKey> = {
  camara_apagada: "hr.paso.pide.camara_apagada", sin_pantalla: "hr.paso.pide.sin_pantalla", fuera_cuadro: "hr.paso.pide.fuera_cuadro",
};
function DetalleEvento({ ev, capturas, t }: { ev: Evento; capturas: CapturaDia[]; t: Tr }) {
  const a = ev.aviso;
  const frases = a?.frases ?? [];
  const hastaPrueba = ev.aviso?.cerradoAt ?? ev.fin;
  const hayFotos = capturasDelRato(capturas, ev.inicio, hastaPrueba).length > 0;
  const hayOtro = (ev.tipo === "aviso" && !!a?.tipo) || (!!ev.hub && !!claveDeCausaDeEvento(ev.hub));
  return (
    <div className="flex flex-col gap-3 text-sm">
      {ev.tipo === "aviso" && a?.tipo && (
        <div className="flex flex-col gap-1.5">
          <p className="text-xs text-muted-foreground">
            {frases.length > 1 ? t("hr.paso.llamados", { n: frases.length }) : t("hr.paso.dijo")}
          </p>
          {frases.length ? (
            // Sin repetir y con su voz (07/12/2026): «Ya le avisé…» ×12 en vez de doce líneas.
            <ul className="flex flex-col gap-1.5">
              {agruparFrases(frases).map((x) => (
                <li key={x.frase} className="flex items-start justify-between gap-3">
                  <span className="text-foreground">«{x.frase}»{x.veces > 1 && <span className="ml-1.5 text-xs text-muted-foreground">×{x.veces}</span>}</span>
                  <EscucharVoz texto={x.frase} />
                </li>
              ))}
            </ul>
          ) : PIDE[a.tipo] ? (
            <p className="text-muted-foreground">{t("hr.paso.dijoAntes", { p: t(PIDE[a.tipo]) })}</p>
          ) : null}
          {a.escalado && <p className="text-xs text-warning">{t("hr.paso.escalado")}</p>}
        </div>
      )}
      {ev.hub && claveDeCausaDeEvento(ev.hub) && (
        <p className="text-muted-foreground">{t(claveDeCausaDeEvento(ev.hub)!)}</p>
      )}
      {/* Sin pantallazos de ese rato no se pone el título «Prueba» con un «no hay» debajo
          (08/12/2026); solo se dice si es lo único que habría en la cajita. */}
      {(hayFotos || !hayOtro) && (
        <div className="flex flex-col gap-1.5">
          {hayFotos && <p className="text-xs text-muted-foreground">{t("hr.paso.prueba")}</p>}
          <PruebaDelMomento capturas={capturas} desde={ev.inicio} hasta={hastaPrueba} />
        </div>
      )}
    </div>
  );
}

function diaDelLink(search: string, hoy: string): string {
  const pedido = new URLSearchParams(search).get("dia");
  if (pedido && /^\d{4}-\d{2}-\d{2}$/.test(pedido) && pedido <= hoy) return pedido;
  return hoy;
}
