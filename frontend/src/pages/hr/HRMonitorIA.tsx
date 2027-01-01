import { lazy, Suspense, useEffect, useState } from "react";
import { BarraCargando } from "@/components/ui/BarraCargando";
import { Link, useSearchParams } from "react-router-dom";
import { BarChart3, Eye, Loader2, FileSpreadsheet, CalendarClock, ChevronDown, Check, Users, Monitor, RefreshCw } from "lucide-react";
import { useHorariosEquipo } from "@/hooks/useHorariosEquipo";
import { useIsMobile } from "@/hooks/use-mobile";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger, SheetClose } from "@/components/ui/sheet";
import { useLanguage } from "@/hooks/useLanguage";
import { usePermissions } from "@/hooks/usePermissions";
import { useUserRole } from "@/hooks/useUserRole";
import { useEsRh } from "@/hooks/useEsRh";
import { useExportarHorasAHoja } from "@/hooks/useOnlyOffice";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { useMonitorConfig } from "@/hooks/useMonitorConfig";
import { DondeEstaPanel } from "@/components/hr/DondeEstaPanel";
import { PestanasPersona, TONO_CHIP } from "@/components/hr/PiezasPersona";
import { CabezaBloque, EnPestanaDeArgos, MarcoArgos, FalloArgos } from "@/components/hr/PiezasArgos";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { TurnoTabla } from "@/components/hr/TurnoTabla";
import { useFuncionesCasos } from "@/hooks/useCasosArgos";
import { veRevision } from "@/lib/casosArgos";
import { useEsDueno } from "@/hooks/useEsDueno";
import type { TranslationKey } from "@/lib/i18n";
import { estaEnLlamadaDeMaven } from "@/lib/llamadaEnMaven";

// PANTALLAS AL INSTANTE (19/11/2026): Argos abre en «Dónde está» y es lo único
// que se dibuja al entrar. Las demás pestañas (con gráficos y tableros pesados)
// bajan recién al tocarlas, y en ocio después de abrir, así el primer pantallazo
// no espera código que no se ve. El contenido de cada pestaña no cambia.
const cargarPestanas = {
  ahora: () => Promise.all([import("@/components/hr/ConectadosAhoraPanel"), import("@/components/hr/PantallazosVivoPanel")]),
  llamadas: () => Promise.all([import("@/components/hr/EstadoPanel"), import("@/components/hr/TableroCalidadLlamadas"), import("@/components/hr/LlamadasPanel")]),
  revision: () => import("@/components/hr/RevisionCasos"),
  flexibles: () => import("@/components/hr/RevisarFlexibles"),
  ajustes: () => Promise.all([import("@/pages/hr/ArgosAjustes"), import("@/components/hr/ContextoEmpresaPanel")]),
};
const ConectadosAhoraPanel = lazy(() => import("@/components/hr/ConectadosAhoraPanel").then((m) => ({ default: m.ConectadosAhoraPanel })));
const PantallazosVivoPanel = lazy(() => import("@/components/hr/PantallazosVivoPanel").then((m) => ({ default: m.PantallazosVivoPanel })));
const EstadoPanel = lazy(() => import("@/components/hr/EstadoPanel").then((m) => ({ default: m.EstadoPanel })));
const TableroCalidadLlamadas = lazy(() => import("@/components/hr/TableroCalidadLlamadas").then((m) => ({ default: m.TableroCalidadLlamadas })));
const LlamadasPanel = lazy(() => import("@/components/hr/LlamadasPanel").then((m) => ({ default: m.LlamadasPanel })));
const RevisionCasos = lazy(() => import("@/components/hr/RevisionCasos").then((m) => ({ default: m.RevisionCasos })));
const RevisarFlexibles = lazy(() => import("@/components/hr/RevisarFlexibles").then((m) => ({ default: m.RevisarFlexibles })));
const ArgosAjustesContenido = lazy(() => import("@/pages/hr/ArgosAjustes").then((m) => ({ default: m.ArgosAjustesContenido })));
const ContextoEmpresaPanel = lazy(() => import("@/components/hr/ContextoEmpresaPanel").then((m) => ({ default: m.ContextoEmpresaPanel })));

/** Mientras baja una pestaña: la misma ruedita de carga de la app. */
const CargandoPestana = () => <BarraCargando className="mt-10" />;

// Panel de RRHH del monitor de cámara de Cowork. Muestra en vivo las faltas que
// registra el monitor (cámara apagada/tapada, se fue, cara incompleta, celular,
// distraído), con la captura cuando la IA la guardó, y desde acá RRHH actúa:
// marca falta, descarta (falsa alarma), anota o prepara un borrador de correo.
// Arriba, el "rondín": cuándo pasó el robot por última vez y cuántos hay en sala.
// A la derecha, el ranking de faltas confirmadas por persona. El admin prende/
// apaga el monitor y ajusta cada cuánto mira la IA. Todo el texto va por t().

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sinTipar = supabase as unknown as { from: (t: string) => any };

type Tr = (k: TranslationKey, vars?: Record<string, string | number>) => string;


function PanelAjustes({ t }: { t: Tr }) {
  const { toast } = useToast();
  const { config } = useMonitorConfig(true);
  const [activo, setActivo] = useState(true);
  const [intervalo, setIntervalo] = useState(120);
  const [avisar, setAvisar] = useState(true);
  const [avisarCaptura, setAvisarCaptura] = useState(true);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!config) return;
    setActivo(config.activo);
    setIntervalo(config.intervaloIaSeg);
    setAvisar(config.avisarSupervisor);
    setAvisarCaptura(config.avisarCaptura);
  }, [config]);

  const guardar = async () => {
    setGuardando(true);
    try {
      const { error } = await sinTipar.from("monitor_config").update({
        ...(config?.porTurno ? { activo_por_turno: activo } : { activo }),
        intervalo_ia_seg: Math.max(30, Math.min(900, Math.round(intervalo))),
        avisar_supervisor: avisar,
        vigilancia_app: false,
        avisar_captura: avisarCaptura,
        updated_at: new Date().toISOString(),
      }).eq("id", 1);
      if (error) throw error;
      toast({ title: t("hr.monia.guardado") });
    } catch (err) {
      toast({ title: t("hr.monia.errorGuardar"), description: mensajeAmigable(err), variant: "destructive" });
    } finally {
      setGuardando(false);
    }
  };

  return (
    <MarcoArgos>
      <CabezaBloque icono={<Eye />} titulo={t("hr.monia.cfg.titulo")} sub={t("hr.monia.cfg.sub")} />
      {/* Cada ajuste en su renglón, en el panel de adentro (como la gente en Shift). */}
      <div className="overflow-hidden rounded-panel border border-border bg-muted/40 dark:border-border/30 dark:bg-black/20">
        <div className="flex flex-col divide-y divide-border dark:divide-border/30">
          <div className="flex items-center justify-between gap-4 px-4 py-3.5">
            <Label htmlFor="monia-activo" className="cursor-pointer text-sm font-medium">{t("hr.monia.cfg.activo")}</Label>
            <Switch checked={activo} onCheckedChange={setActivo} id="monia-activo" />
          </div>
          <div className="flex items-center justify-between gap-4 px-4 py-3.5">
            <div className="min-w-0">
              <Label htmlFor="monia-aviso-cap" className="cursor-pointer text-sm font-medium">{t("hr.monia.cfg.avisarCaptura")}</Label>
              <p className="mt-0.5 text-[11px] text-muted-foreground">{t("hr.monia.cfg.avisarCapturaHint")}</p>
            </div>
            <Switch checked={avisarCaptura} onCheckedChange={setAvisarCaptura} id="monia-aviso-cap" />
          </div>
          <div className="flex items-center justify-between gap-4 px-4 py-3.5">
            <Label htmlFor="monia-int" className="text-sm font-medium">{t("hr.monia.cfg.intervalo")}</Label>
            <Input
              id="monia-int"
              type="number"
              min={30}
              max={900}
              value={intervalo}
              onChange={(ev) => setIntervalo(Number(ev.target.value))}
              className="h-8 w-24 shrink-0 rounded-full text-center tabular-nums"
            />
          </div>
        </div>
      </div>
      <div className="flex justify-end">
        <Button onClick={guardar} disabled={guardando} className="h-9 gap-2 rounded-full px-5">
          {guardando && <Loader2 className="h-4 w-4 animate-spin" />}
          {t("hr.monia.guardar")}
        </Button>
      </div>
    </MarcoArgos>
  );
}

// ── Modal: nota libre sobre un evento ──
export default function HRMonitorIA() {
  const { t } = useLanguage();
  const { isAdmin } = useUserRole();
  const { esDueno } = useEsDueno();
  const { esRh } = useEsRh();
  // HR (Andrea) ve la vista COMPLETA igual que un admin (el historial por turno),
  // aunque su nivel sea agente. La RLS ya filtra que no vea a los admins.
  const { canFunction, hayError: errorPermisos, isLoading: cargandoPermisos, reintentar: recargarPermisos } = usePermissions();
  const { toast } = useToast();
  const vePresencia = canFunction("N:argos.presencia", true);
  const veExpediente = canFunction("N:argos.expediente", true);
  const ajustaArgos = canFunction("N:argos.ajustes", isAdmin);
  // REVISAR FLEXIBLES (28/11/2026): quien decide sobre horarios flexibles (o el dueño).
  const revisaFlexibles = canFunction("N:horarios.flexibles", esDueno === true) || esDueno === true;
  const vistaCompleta = canFunction("N:argos.expediente", isAdmin || esRh === true);
  // Exportar las horas del MES (del 1 a hoy) a una hoja, de un clic (Alvaro 08/11).
  const exportar = useExportarHorasAHoja();
  const exportarHoras = () => {
    const hoy = new Date();
    const yyyyMmDd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const desde = yyyyMmDd(new Date(hoy.getFullYear(), hoy.getMonth(), 1));
    const hasta = yyyyMmDd(hoy);
    exportar.mutate({ desde, hasta }, {
      onSuccess: ({ id }) => window.open(`/hoja/${id}`, "_blank"),
      onError: (e) => toast({ title: t("hr.monia.exportError"), description: mensajeAmigable(e), variant: "destructive" }),
    });
  };
  const { config, error: errorMonitor, reintentar } = useMonitorConfig(true);
  const movil = useIsMobile();

  // Argos en 3 PESTAÑAS (Alvaro, 08/11): antes eran 5 y se pisaban.
  //   · Ahora  = el piso en vivo: tablero de caras con semáforo + muralla de pantallazos.
  //   · El día = resumen del día (números + tendencia) + historial por turno.
  //   · Ajustes.
  // La pestaña vive en la URL (?t=…) para volver DONDE ESTABAS al entrar a un
  // perfil y pulsar atrás. Mapeamos los nombres viejos (panel/equipo/envivo/
  // historial) a los nuevos para no romper links guardados.
  //   · Llamadas (13/11/2026) = a quién se le corta la llamada hoy y por qué.
  //   · Historial del Hub (19/11/2026) = qué quitaron los supervisores, cuándo y por qué.
  //   · Turno (25/11/2026) = la tabla del turno: una fila por persona con llegada,
  //     comida, baño, avisos y conexión. Es la que abre Argos.
  // «Workday» (dia) se quitó el 27/11/2026 (Alvaro: «después de tener Shift, ¿la
  // necesitamos?»): sus % de pantalla, cámara y foco por turno viven ahora en cada
  // grupo de Shift. Los enlaces viejos a esa pestaña abren Shift.
  // «Hub history» (hub) también se quitó el 27/11/2026: lo del Hub de cada supervisor
  // vive en su detalle de Shift y en «Lo que pasó». Sus enlaces abren Shift.
  type TabArgos = "turno" | "donde" | "ahora" | "llamadas" | "revision" | "flexibles" | "ajustes";
  const [searchParams, setSearchParams] = useSearchParams();
  const VIEJO_A_NUEVO: Record<string, TabArgos> = {
    turno: "turno", donde: "donde", ahora: "ahora", dia: "turno", llamadas: "llamadas", hub: "turno", revision: "revision", flexibles: "flexibles", ajustes: "ajustes",
    equipo: "ahora", envivo: "ahora", panel: "turno", historial: "turno", resumen: "turno", atencion: "ahora",
  };
  const tabURL = searchParams.get("t");
  // Al entrar a Argos se cae en «Dónde está» (Alvaro, 10/11: «necesito saber
  // dónde está el empleado en todo momento»); antes era «El día» (08/11).
  // Desde el 25/11/2026 abre en «Turno» (Alvaro: «echar el chequeo de los empleados»).
  const solicitada: TabArgos = (tabURL && VIEJO_A_NUEVO[tabURL]) || "turno";
  const funcionesCasos = useFuncionesCasos();
  const veCasos = veRevision(funcionesCasos.data);
  const secciones: Array<[TabArgos, string]> = [];
  if (veExpediente || vePresencia) secciones.push(["turno", t("hr.monia.tab.turno")]);
  if (vePresencia) secciones.push(
    ["donde", t("hr.monia.tab.donde")], ["ahora", t("hr.monia.tab.ahora")], ["llamadas", t("hr.monia.tab.llamadas")],
  );
  if (veCasos) secciones.push(["revision", t("hr.monia.tab.revision")]);
  if (revisaFlexibles) secciones.push(["flexibles", t("hr.flex.bandeja.tab")]);
  if (ajustaArgos) secciones.push(["ajustes", t("hr.monia.tab.ajustes")]);
  // Una URL antigua o una función retirada no debe dejar el monitor en blanco.
  const tab = secciones.some(([k]) => k === solicitada) ? solicitada : secciones[0]?.[0];
  const setTab = (k: TabArgos) => setSearchParams((prev) => {
    const n = new URLSearchParams(prev);
    n.set("t", k);
    return n;
  }, { replace: true });
  const pantallas = searchParams.get("vista") === "pantallas";
  const setPantallas = (mostrar: boolean) => setSearchParams((prev) => {
    const n = new URLSearchParams(prev);
    if (mostrar) n.set("vista", "pantallas"); else n.delete("vista");
    return n;
  }, { replace: true });

  // Las otras pestañas bajan en ocio una vez abierta la primera (de a una, con
  // un respiro entre cada una), así al tocarlas ya están.
  useEffect(() => {
    // En el teléfono solo descargamos la vista elegida, también con datos móviles.
    if (movil) return;
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    const pendientes = Object.values(cargarPestanas);
    let cancelado = false;
    let t: number | undefined;
    const siguiente = () => {
      const cargar = pendientes.shift();
      // En llamada no se baja nada (cada KB es para el video): la pestaña bajará al tocarla.
      if (cancelado || !cargar || estaEnLlamadaDeMaven()) return;
      cargar().catch(() => { /* bajará al tocar la pestaña */ }).finally(() => { t = window.setTimeout(siguiente, 800); });
    };
    const id = typeof w.requestIdleCallback === "function" ? w.requestIdleCallback(siguiente, { timeout: 4_000 }) : undefined;
    if (id === undefined) t = window.setTimeout(siguiente, 1_500);
    return () => { cancelado = true; if (id !== undefined) w.cancelIdleCallback?.(id); window.clearTimeout(t); };
  }, [movil]);

  const estado = errorMonitor ? t("hr.monia.noConfirmado") : !config ? t("common.loading")
    : config.activo ? t("hr.monia.activo") : t("hr.monia.apagado");
  const indicador = (
    <span role="status" className={`inline-flex min-h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium ${
      errorMonitor || !config ? TONO_CHIP.neutro : config.activo ? TONO_CHIP.verde : TONO_CHIP.ambar
    }`}>
      <span aria-hidden className={`h-1.5 w-1.5 shrink-0 rounded-full ${errorMonitor || !config ? "bg-muted-foreground" : config.activo ? "bg-success" : "bg-warning"}`} />
      {estado}
    </span>
  );
  const horariosEq = useHorariosEquipo();

  const horarios = (horariosEq.data?.length ?? 0) > 0;
  const informe = veExpediente && !errorPermisos && !cargandoPermisos && (
    <Button asChild variant="outline" className="h-9 gap-1.5 rounded-full px-3 text-sm">
      <Link to="/argos/resumen"><BarChart3 className="h-4 w-4" />{t("hr.informe.abrir")}</Link>
    </Button>
  );
  const acciones = (
    <>
      {horarios && (
        <Button asChild variant="ghost" className="h-8 gap-1.5 rounded-full px-3 text-xs text-muted-foreground hover:text-foreground max-md:h-12 max-md:w-full max-md:justify-start max-md:text-sm">
          <Link to="/hr/horarios-equipo"><CalendarClock className="h-4 w-4" />{t("hr.horEq.abrir")}</Link>
        </Button>
      )}
      {vistaCompleta && (
        <Button variant="ghost" className="h-8 gap-1.5 rounded-full px-3 text-xs text-muted-foreground hover:text-foreground max-md:h-12 max-md:w-full max-md:justify-start max-md:text-sm" onClick={exportarHoras} disabled={exportar.isPending}>
          {exportar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
          {t("hr.monia.exportarHoras")}
        </Button>
      )}
    </>
  );
  const principales = secciones.filter(([k]) => k === "turno" || k === "donde" || k === "ahora");
  const otras = secciones.filter(([k]) => !principales.some(([id]) => id === k));
  const secundaria = otras.find(([k]) => k === tab);
  const mostrarMas = otras.length > 0 || horarios || vistaCompleta;

  return (
    <Page className="estilo-plano rojo-amable">
      <div className="max-sm:-mx-1 max-sm:-mt-1 sm:max-md:-mx-3 sm:max-md:-mt-3">
      <section className="w-full">
        {movil ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h1 className="flex items-center gap-2 font-display text-xl font-semibold tracking-tight">
                <Eye aria-hidden className="h-5 w-5 text-muted-foreground" />Argos
              </h1>
              {informe}
              {indicador}
            </div>
            <nav aria-label={t("hr.movil.secciones")} className="mt-3 flex items-stretch gap-0.5 rounded-2xl bg-foreground/[0.07] p-0.5 dark:bg-black/30">
              {principales.map(([k, nombre]) => (
                <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}
                  className="min-h-11 min-w-0 flex-1 rounded-[14px] px-1 py-1 text-xs font-medium leading-tight text-muted-foreground [overflow-wrap:anywhere] aria-pressed:bg-foreground/90 aria-pressed:text-background">
                  {nombre}
                </button>
              ))}
              {mostrarMas && (
                <Sheet>
                  <SheetTrigger asChild>
                    <button type="button" aria-pressed={!!secundaria}
                      className="inline-flex min-h-11 min-w-0 items-center justify-center gap-0.5 rounded-[14px] px-2 text-xs font-medium text-muted-foreground aria-pressed:bg-foreground/90 aria-pressed:text-background">
                      {t("hr.movil.mas")}<ChevronDown aria-hidden className="h-3.5 w-3.5" />
                    </button>
                  </SheetTrigger>
                  <SheetContent side="bottom" aria-describedby={undefined} className="max-h-[85dvh] overflow-y-auto rounded-t-3xl p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] [&>button:last-child]:right-2 [&>button:last-child]:top-1 [&>button:last-child]:p-3">
                    <SheetHeader><SheetTitle>{t("hr.movil.secciones")}</SheetTitle></SheetHeader>
                    <div className="mt-3">
                      {otras.map(([k, nombre]) => (
                        <SheetClose key={k} asChild>
                          <button type="button" onClick={() => setTab(k)} aria-pressed={tab === k}
                            className="flex min-h-12 w-full items-center justify-between gap-2 rounded-xl px-3 text-left text-sm font-medium aria-pressed:bg-muted">
                            {nombre}{tab === k && <Check className="h-4 w-4" aria-hidden />}
                          </button>
                        </SheetClose>
                      ))}
                    </div>
                    {(horarios || vistaCompleta) && <div className="mt-2 border-t pt-2">{acciones}</div>}
                  </SheetContent>
                </Sheet>
              )}
            </nav>
            {secundaria && <h2 className="mt-3 px-1 text-base font-semibold">{secundaria[1]}</h2>}
          </>
        ) : (
          <>
            <PageHeader title={t("hr.monia.title")} subtitle={t("hr.monia.subtitle")}
              icon={<Eye className="h-5 w-5" />} compacto
              iconClassName="h-auto w-auto rounded-none bg-transparent text-muted-foreground [&_svg]:h-5 [&_svg]:w-5"
              actions={<div className="flex flex-wrap items-center gap-2">{informe}{acciones}{indicador}</div>} />
            {tab && <div className="mt-4"><PestanasPersona items={secciones} valor={tab} onCambio={setTab} /></div>}
          </>
        )}
        {errorMonitor && <Button type="button" variant="ghost" className="mt-1 min-h-11 gap-2" onClick={() => void reintentar()}>
          <RefreshCw className="h-4 w-4" />{t("common.retry")}
        </Button>}
        {errorPermisos ? <FalloArgos texto={t("hr.monia.errorPermisos")} boton={t("common.retry")} onReintentar={recargarPermisos} /> :
          funcionesCasos.isError && (!tab || solicitada === "revision") &&
          <FalloArgos texto={t("hr.monia.errorPermisos")} boton={t("common.retry")} onReintentar={() => void funcionesCasos.refetch()} />}
        {!tab && !funcionesCasos.isError && !errorPermisos && (
          funcionesCasos.isLoading || cargandoPermisos ? <CargandoPestana /> :
            <p className="mt-4 text-sm text-muted-foreground">{t("common.noPermission")}</p>
        )}
      </section>

      <EnPestanaDeArgos.Provider value={true}>
      {/* TURNO — una fila por persona: llegada, comida, baño, avisos y conexión. */}
      {tab === "turno" && (
        <div className="mt-5 max-md:mt-3 max-md:gap-3">
          <TurnoTabla />
        </div>
      )}

      {/* DÓNDE ESTÁ — cada empleado ahora: en Cowork o fuera, qué tiene en pantalla. */}
      {tab === "donde" && (
        <div className="mt-5 max-md:mt-3 max-md:gap-3">
          <DondeEstaPanel />
        </div>
      )}

      <Suspense fallback={<CargandoPestana />}>
      {/* AHORA — el piso en vivo: tablero de caras con semáforo + muralla de pantallazos. */}
      {tab === "ahora" && (
        <div className="mt-5 max-md:mt-3 max-md:gap-3 flex flex-col gap-5">
          {movil && (
            <div className="flex gap-2" role="group" aria-label={t("hr.monia.tab.ahora")}>
              {([false, true] as const).map((ver) => {
                const Icono = ver ? Monitor : Users;
                return (
                  <button key={String(ver)} type="button" aria-pressed={pantallas === ver} onClick={() => setPantallas(ver)}
                    className="flex min-h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl border border-border/60 px-2 text-sm font-medium text-muted-foreground aria-pressed:bg-foreground/10 aria-pressed:text-foreground">
                    <Icono className="h-4 w-4 shrink-0" aria-hidden />
                    {t(ver ? "hr.movil.pantallas" : "hr.movil.personas")}
                  </button>
                );
              })}
            </div>
          )}
          {(!movil || !pantallas) && <ConectadosAhoraPanel />}
          {(!movil || pantallas) && <PantallazosVivoPanel />}
        </div>
      )}


      {/* LLAMADAS — a quién se le corta la llamada hoy, por qué, su internet
          medido de verdad y si la cancelación de ruido le corre (13/11/2026). */}
      {tab === "llamadas" && (
        <div className="mt-5 max-md:mt-3 max-md:gap-3 flex flex-col gap-8">
          {/* ESTADO (18/11/2026): todo lo que Argos reporta hoy, uno por uno. */}
          <EstadoPanel />
          {/* ¿Las llamadas mejoran? Solo el dueño (18/11/2026). */}
          {esDueno === true && <TableroCalidadLlamadas />}
          <LlamadasPanel />
        </div>
      )}


      {/* REVISIÓN DE RR. HH. — un caso por persona y día: cometió, no cometió o
          justificado, con su frase; y el reporte limpio (19/11/2026). */}
      {tab === "revision" && veCasos && (
        <div className="mt-5 max-md:mt-3 max-md:gap-3">
          <RevisionCasos />
        </div>
      )}

      {/* REVISAR FLEXIBLES — los días raros de quien no es Fijo (28/11/2026). */}
      {tab === "flexibles" && revisaFlexibles && (
        <div className="mt-5 max-md:mt-3 max-md:gap-3">
          <RevisarFlexibles />
        </div>
      )}

      {/* Ajustes (solo dueño): 4 secciones limpias — Argos general, la voz, qué
          avisa (situaciones) y el contexto. Lo viejo (KPIs de faltas, lista de
          eventos, ranking) se jubiló: esos números viven en Resumen del día y
          Atención ahora (Alvaro, 02/11). */}
      {tab === "ajustes" && ajustaArgos && (
        <div className="mt-5 max-md:mt-3 max-md:gap-3 flex flex-col gap-5">
          {/* El Centro de control de Argos: voz (Javi), las 15 situaciones y la
              mezcla. Reemplaza el panel viejo del selector de voz para que haya
              un solo lugar, sin confusión con Mario ni la robótica de Jhon. */}
          <ArgosAjustesContenido enPestana />
          {/* Argos general (prender/apagar el monitor) */}
          <PanelAjustes t={t} />
          {/* El contexto de la empresa */}
          <ContextoEmpresaPanel />
        </div>
      )}
      </Suspense>
      </EnPestanaDeArgos.Provider>
      </div>
    </Page>
  );
}
