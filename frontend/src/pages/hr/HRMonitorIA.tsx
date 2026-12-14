import { lazy, Suspense, useEffect, useState } from "react";
import { BarraCargando } from "@/components/ui/BarraCargando";
import { Link, useSearchParams } from "react-router-dom";
import { Eye, Loader2, FileSpreadsheet, CalendarClock } from "lucide-react";
import { useHorariosEquipo } from "@/hooks/useHorariosEquipo";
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
import { useCapturasSueltasCada, useGuardarCapturasSueltasCada } from "@/hooks/useCapturasSueltasCada";
import { CADA_MIN_DEFECTO, CADA_MIN_OPCIONES } from "@/lib/pantallazosSueltos";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DondeEstaPanel } from "@/components/hr/DondeEstaPanel";
import { PestanasPersona, TONO_CHIP } from "@/components/hr/PiezasPersona";
import { CabezaBloque, EnPestanaDeArgos, MarcoArgos } from "@/components/hr/PiezasArgos";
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
  const sueltasCada = useCapturasSueltasCada(true);
  const guardarSueltas = useGuardarCapturasSueltasCada();
  const [cadaMin, setCadaMin] = useState(CADA_MIN_DEFECTO);
  useEffect(() => { if (sueltasCada.data) setCadaMin(sueltasCada.data); }, [sueltasCada.data]);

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
        activo,
        intervalo_ia_seg: Math.max(30, Math.min(900, Math.round(intervalo))),
        avisar_supervisor: avisar,
        vigilancia_app: false,
        avisar_captura: avisarCaptura,
        updated_at: new Date().toISOString(),
      }).eq("id", 1);
      if (error) throw error;
      if (cadaMin !== sueltasCada.data) await guardarSueltas.mutateAsync(cadaMin);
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
          <div className="flex items-center justify-between gap-4 px-4 py-3.5">
            <div className="min-w-0">
              <Label htmlFor="monia-sueltas" className="text-sm font-medium">{t("hr.monia.cfg.sueltasCada")}</Label>
              <p className="mt-0.5 text-[11px] text-muted-foreground">{t("hr.monia.cfg.sueltasCadaHint")}</p>
            </div>
            <Select value={String(cadaMin)} onValueChange={(v) => setCadaMin(Number(v))}>
              <SelectTrigger id="monia-sueltas" className="h-8 w-24 shrink-0 rounded-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {CADA_MIN_OPCIONES.map((n) => (
                  <SelectItem key={n} value={String(n)}>{t("hr.monia.cfg.sueltasMin", { n })}</SelectItem>
                ))}
              </SelectContent>
            </Select>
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
  const { canFunction } = usePermissions();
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
  const { config } = useMonitorConfig(true);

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
  const tabPermitida = (k: TabArgos) => k === "ajustes" ? ajustaArgos : k === "turno" ? veExpediente || vePresencia : k === "revision" ? true : k === "flexibles" ? revisaFlexibles : vePresencia;
  const tab: TabArgos = tabPermitida(solicitada) ? solicitada : vePresencia || veExpediente ? "turno" : ajustaArgos ? "ajustes" : "revision";
  const setTab = (k: TabArgos) => setSearchParams((prev) => { const n = new URLSearchParams(prev); n.set("t", k); return n; }, { replace: true });

  // Revisión de RR. HH. (19/11/2026): la ve quien tenga alguna función de la
  // revisión en su puesto (o el dueño).
  const funcionesCasos = useFuncionesCasos();
  const veCasos = veRevision(funcionesCasos.data);

  // Las otras pestañas bajan en ocio una vez abierta la primera (de a una, con
  // un respiro entre cada una), así al tocarlas ya están.
  useEffect(() => {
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
  }, []);

  const monitorOff = config ? !config.activo : false;
  const horariosEq = useHorariosEquipo();

  return (
    <Page className="estilo-plano rojo-amable">
      {/* LA CABECERA COMO LA DE COWORK (Alvaro, 29/11/2026: «es lo que manda para la
          plataforma en general»): una sola tarjeta con el ícono redondo, el título grande
          y el gris debajo, las acciones en píldora y, tras una línea fina, las pestañas en
          la misma píldora de Shift. Un solo bloque arriba, sin cajas dentro de cajas. */}
      <section className="w-full">
        <PageHeader
          title={t("hr.monia.title")}
          subtitle={t("hr.monia.subtitle")}
          icon={<Eye className="h-5 w-5" />}
          compacto
          iconClassName="h-auto w-auto rounded-none bg-transparent text-muted-foreground [&_svg]:h-5 [&_svg]:w-5"
          actions={
            // EN EL TELÉFONO (29/11/2026: eran tres círculos sin nombre): una fila de
            // píldoras chicas con su nombre. Van en un solo bloque para que PageHeader no
            // las esconda detrás de «⋯» (una sola acción).
            <div className="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:flex-nowrap max-sm:gap-1.5 max-sm:overflow-x-auto max-sm:[scrollbar-width:none]">
              {/* Horarios del equipo (19/11/2026): solo si tiene a alguien a cargo. */}
              {(horariosEq.data?.length ?? 0) > 0 && (
                <Button asChild variant="ghost" className="h-8 shrink-0 gap-1.5 rounded-full px-3 text-xs text-muted-foreground hover:text-foreground" title={t("hr.horEq.abrir")}>
                  <Link to="/hr/horarios-equipo"><CalendarClock className="h-4 w-4" />{t("hr.horEq.abrir")}</Link>
                </Button>
              )}
              {vistaCompleta && (
                <Button variant="ghost" className="h-8 shrink-0 gap-1.5 rounded-full px-3 text-xs text-muted-foreground hover:text-foreground" onClick={exportarHoras} disabled={exportar.isPending} title={t("hr.monia.exportarHoras")}>
                  {exportar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
                  <span className="sm:hidden">{t("hr.monia.exportarCorto")}</span>
                  <span className="hidden sm:inline">{t("hr.monia.exportarHoras")}</span>
                </Button>
              )}
              {/* El estado del monitor, como pastilla (verde prendido, ámbar apagado). */}
              <span
                role="status"
                title={monitorOff ? t("hr.monia.apagado") : t("hr.monia.activo")}
                className={`inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[11px] font-medium ${monitorOff ? TONO_CHIP.ambar : TONO_CHIP.verde}`}
              >
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${monitorOff ? "bg-warning" : "bg-success"}`} aria-hidden />
                {monitorOff ? t("hr.monia.apagado") : t("hr.monia.activo")}
              </span>
            </div>
          }
        />

        {/* Las pestañas, tras la línea fina (como «Entrar con el código» en Cowork). */}
        <div className="mt-4">
          <PestanasPersona
            items={([
              ["turno", t("hr.monia.tab.turno")],
              ["donde", t("hr.monia.tab.donde")],
              ["ahora", t("hr.monia.tab.ahora")],
              ["llamadas", t("hr.monia.tab.llamadas")],
              ...(veCasos ? [["revision", t("hr.monia.tab.revision")]] : []),
              ...(revisaFlexibles ? [["flexibles", t("hr.flex.bandeja.tab")]] : []),
              ...(ajustaArgos ? [["ajustes", t("hr.monia.tab.ajustes")]] : []),
            ] as Array<[TabArgos, string]>).filter(([k]) => tabPermitida(k))}
            valor={tab}
            onCambio={setTab}
          />
        </div>
      </section>

      <EnPestanaDeArgos.Provider value={true}>
      {/* TURNO — una fila por persona: llegada, comida, baño, avisos y conexión. */}
      {tab === "turno" && (
        <div className="mt-5">
          <TurnoTabla />
        </div>
      )}

      {/* DÓNDE ESTÁ — cada empleado ahora: en Cowork o fuera, qué tiene en pantalla. */}
      {tab === "donde" && (
        <div className="mt-5">
          <DondeEstaPanel />
        </div>
      )}

      <Suspense fallback={<CargandoPestana />}>
      {/* AHORA — el piso en vivo: tablero de caras con semáforo + muralla de pantallazos. */}
      {tab === "ahora" && (
        <div className="mt-5 flex flex-col gap-5">
          <ConectadosAhoraPanel />
          <PantallazosVivoPanel />
        </div>
      )}


      {/* LLAMADAS — a quién se le corta la llamada hoy, por qué, su internet
          medido de verdad y si la cancelación de ruido le corre (13/11/2026). */}
      {tab === "llamadas" && (
        <div className="mt-5 flex flex-col gap-8">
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
        <div className="mt-5">
          <RevisionCasos />
        </div>
      )}

      {/* REVISAR FLEXIBLES — los días raros de quien no es Fijo (28/11/2026). */}
      {tab === "flexibles" && revisaFlexibles && (
        <div className="mt-5">
          <RevisarFlexibles />
        </div>
      )}

      {/* Ajustes (solo dueño): 4 secciones limpias — Argos general, la voz, qué
          avisa (situaciones) y el contexto. Lo viejo (KPIs de faltas, lista de
          eventos, ranking) se jubiló: esos números viven en Resumen del día y
          Atención ahora (Alvaro, 02/11). */}
      {tab === "ajustes" && ajustaArgos && (
        <div className="mt-5 flex flex-col gap-5">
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
    </Page>
  );
}
