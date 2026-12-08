import { type ReactNode, useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Activity, ArrowRight, CalendarCheck, CalendarClock, Eye, Headset, Mail, MessageCircle, ShieldAlert, Video } from "lucide-react";
import { UserAvatar } from "@/components/UserAvatar";
import SaludPlataformaBloque from "@/components/centro/SaludPlataformaBloque";
import EspacioNasLinea from "@/components/centro/EspacioNasLinea";
import { tituloBonito } from "@/lib/tituloBonito";
import { useFotosDe } from "@/hooks/useHoyDelEquipo";
import { FalloArgos, FranjaNumeros, VacioArgos, type Casilla } from "@/components/hr/PiezasArgos";
import { PageHeader } from "@/components/ui/page-header";
import { BarraCargando } from "@/components/ui/BarraCargando";
import { Button } from "@/components/ui/button";
import { useCoworkSession, type AdminSessionRow } from "@/hooks/useCoworkSession";
import { useEquipoTiempoCowork } from "@/hooks/useEquipoTiempoCowork";
import { usePanelMensajeria } from "@/hooks/usePanelMensajeria";
import { useLanguage } from "@/hooks/useLanguage";
import { useAuth } from "@/hooks/useAuth";
import { useEsDueno } from "@/hooks/useEsDueno";
import { useRoleTier } from "@/hooks/useRoleTier";
import { useVeArgos } from "@/hooks/useVeArgos";
import { useOrganigrama } from "@/hooks/useOrganigrama";
import { useTurnoTabla } from "@/hooks/useTurnoTabla";
import { useMiTurno } from "@/hooks/useMiTurno";
import { useTurnoPersonas } from "@/hooks/useTurnoPersonas";
import { useMyProfile } from "@/hooks/useUserProfile";
import { useMisPendientes, type Cifra } from "@/hooks/useMisPendientes";
import { useUltimaVezEnCowork } from "@/hooks/useUltimaVezEnCowork";
import { diasSinVenir, horaDeEntrada, partirGente, ultimaVezEnPalabras } from "@/lib/porQueNoVino";
import { supabase } from "@/integrations/supabase/client";
import { rutaDeCifra } from "@/lib/cifrasDeHoy";
import { enHoras } from "@/lib/duracion";
import { esAppNativa } from "@/lib/appNativa";
import { hoyBogota } from "@/lib/diaBogota";
import { horaBogota, TOLERANCIA_TARDE_MIN } from "@/lib/llegadas";
import { conProblemaAhora, noHaVenido, numerosArgosHoy, type FilaTurno } from "@/lib/turnoTabla";
import { enlaceArgos, genteDebajoDe, modoDelTablero, type ModoTablero } from "@/lib/tableroPorPersona";

// EL DASHBOARD, SEGÚN QUIÉN ENTRA (Alvaro, 01/12/2026). Argos es donde vive lo de la
// gente (asistencia, tardanzas, nota, quién baja la nota): aquí ya NO se repite. Solo
// una franja corta de Argos (Activos · Con problemas · No vinieron) contada con las
// MISMAS filas y funciones que Argos · Turno, y cada número abre Argos en esa vista.
//   · Dueño: el negocio de hoy de toda la empresa, la franja de Argos, sus pendientes,
//     las salas en vivo y la salud de la plataforma.
//   · Jefe (admin que no es dueño, o quien tiene gente debajo en el organigrama): lo
//     mismo pero solo de SU gente, sin la salud de la plataforma.
//   · Empleado: su turno de hoy, su nota y avisos de Argos, sus pendientes y su sala.
// Estilo plano: título de sección + contenido, separados por aire. Sin burbujas de ícono.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sinTipar = supabase as unknown as { from: (t: string) => any };

const PUNTO = { verde: "bg-success", ambar: "bg-warning", rojo: "bg-destructive" } as const;

function Seccion({ titulo, derecha, children }: { titulo: string; derecha?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <div className="flex items-center justify-between gap-3 px-0.5">
        <h2 className="font-display text-sm font-semibold tracking-tight sm:text-base">{titulo}</h2>
        {derecha}
      </div>
      {children}
    </section>
  );
}

// ── Al estilo de Argos (Alvaro, 02/12/2026: «Argos es el que me gusta. Dashboard no») ──
// Un panel ejecutivo: UNA franja con los números de hoy (con sus puntos de color), lo que
// pide tu atención en filas con pastilla de color, y la gente que necesita atención ahora
// con su cara, como la lista de Argos. Nada de filas de casillas grises iguales.
const BOTON_CABEZA = "h-8 shrink-0 gap-1.5 rounded-full px-3 text-xs text-muted-foreground hover:text-foreground";
const PANEL_FILAS = "flex flex-col divide-y divide-border/40 overflow-hidden rounded-xl border border-border/50 bg-foreground/[0.02]";
type Tono = "rojo" | "ambar" | "gris" | "verde";
const PILDORA: Record<Tono, string> = {
  rojo: "bg-destructive/15 text-destructive",
  ambar: "bg-warning/15 text-warning",
  gris: "bg-foreground/[0.06] text-muted-foreground",
  verde: "bg-success/15 text-success",
};
function Pastilla({ tono, children }: { tono: Tono; children: ReactNode }) {
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${PILDORA[tono]}`}>{children}</span>;
}

interface Atencion { k: string; icono: ReactNode; titulo: string; sub?: string; n: number; tono: Tono; href: string }
function FilasAtencion({ filas, vacio }: { filas: Atencion[]; vacio: string }) {
  if (filas.length === 0) return <p className="px-0.5 text-sm text-muted-foreground">{vacio}</p>;
  return (
    <ul className={PANEL_FILAS}>
      {filas.map((a) => (
        <li key={a.k}>
          <Link to={a.href} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-foreground/[0.04]">
            <span className="text-muted-foreground [&_svg]:h-4 [&_svg]:w-4">{a.icono}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{a.titulo}</span>
              {a.sub && <span className="block truncate text-xs text-muted-foreground">{a.sub}</span>}
            </span>
            <Pastilla tono={a.tono}>{a.n}</Pastilla>
          </Link>
        </li>
      ))}
    </ul>
  );
}

// Las salas en vivo como filas de Argos (02/12/2026: las tarjetas grandes con degradado
// no se parecían a nada del resto): nombre, salas, las caras de quien está adentro y
// cuántos en línea; las que tienen gente arriba.
function SalasEnFilas({ sesiones, fotos }: { sesiones: AdminSessionRow[]; fotos: Record<string, { foto: string | null; seed: string | null }> }) {
  const { t } = useLanguage();
  const orden = [...sesiones].sort((a, b) => (b.online ?? 0) - (a.online ?? 0) || tituloBonito(a.name).localeCompare(tituloBonito(b.name)));
  return (
    <ul className={PANEL_FILAS}>
      {orden.map((s) => {
        const caras = s.rooms.flatMap((r) => r.adentro ?? []);
        const enLinea = s.online ?? 0;
        return (
          <li key={s.id}>
            <Link to={`/cowork?session=${s.id}&spy=1`} title={t("dashboard.salas.mirarSesion")}
              className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-foreground/[0.04]">
              <Headset className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{tituloBonito(s.name)}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {s.rooms.length === 1 ? t("cowork.page.oneRoom") : t("cowork.page.roomsCount", { n: s.rooms.length })}
                </span>
              </span>
              {caras.length > 0 && (
                <span className="hidden shrink-0 -space-x-2 sm:flex">
                  {caras.slice(0, 5).map((c) => (
                    <UserAvatar key={c.id} name={c.nombre} src={fotos[c.id]?.foto ?? null} seed={fotos[c.id]?.seed ?? null} size="xs" className="ring-2 ring-background" />
                  ))}
                </span>
              )}
              <Pastilla tono={enLinea > 0 ? "verde" : "gris"}>
                {enLinea > 0 ? t("dashboard.ejecutivo.enLinea", { n: enLinea }) : t("dashboard.ejecutivo.vacia")}
              </Pastilla>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

// Números humanos: «30 min», «2 h», nunca «2 h 30 min».
const tiempoRedondo = (min: number) => (min < 60 ? `${Math.max(1, Math.round(min))} min` : `${Math.round(min / 60)} h`);

type UltimaDe = Record<string, number | null> | undefined;

// CADA PERSONA CON SU PORQUÉ (Alvaro, 07/12/2026: «dice didn't come today. ¿Por qué?»):
// a qué hora le tocaba, que no se conectó y cuándo fue su última vez. Con `dias`, la
// lista de quienes llevan días sin venir (lib/porQueNoVino.ts).
function GenteAhora({ filas, fotos, href, ultimaDe, hoy, dias = false, sobran = 0, verMas }: {
  filas: FilaTurno[]; fotos: Record<string, { foto: string | null; seed: string | null }>; href: (f: FilaTurno) => string;
  ultimaDe: UltimaDe; hoy: string; dias?: boolean; sobran?: number; verMas?: string;
}) {
  const { t, language } = useLanguage();
  const idioma = language === "en" ? "en" : "es";
  const motivo = (f: FilaTurno): string => {
    const sabe = !!ultimaDe && f.userId in ultimaDe;
    const ultima = sabe ? ultimaDe![f.userId] : undefined;
    const hora = f.turnoInicio != null ? horaDeEntrada(f.turnoInicio) : null;
    if (dias) {
      const base = ultima == null ? t("dashboard.porque.nunca") : t("dashboard.porque.noVieneDesde", { cuando: ultimaVezEnPalabras(ultima, hoy, idioma) });
      return hora ? `${base} · ${t("dashboard.porque.leToca", { hora })}` : base;
    }
    const partes = [
      hora ? t("dashboard.porque.leTocaba", { hora }) : t("dashboard.ejecutivo.noVino"),
      f.noLlegaMin != null ? t("dashboard.porque.vaTarde", { tiempo: tiempoRedondo(f.noLlegaMin) }) : hora ? t("dashboard.porque.noSeConecto") : null,
      ultima != null ? t("dashboard.porque.ultimaVez", { cuando: ultimaVezEnPalabras(ultima, hoy, idioma) }) : null,
    ];
    return partes.filter(Boolean).join(" · ");
  };
  return (
    <ul className={PANEL_FILAS}>
      {filas.map((f) => {
        const falta = noHaVenido(f);
        const sub = falta ? motivo(f) : t(f.situacion === "sinInternet" ? "hr.filtro.sit.sinInternet" : "hr.filtro.sit.sinCamPant");
        const d = dias ? diasSinVenir(ultimaDe?.[f.userId], hoy) : null;
        return (
          <li key={f.userId}>
            <Link to={href(f)} className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-foreground/[0.04]">
              <UserAvatar name={f.nombre} src={fotos[f.userId]?.foto ?? null} seed={fotos[f.userId]?.seed ?? null} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{f.nombre}</span>
                <span className="block text-xs text-muted-foreground" data-testid="porque">{sub}</span>
              </span>
              {dias
                ? <Pastilla tono="gris">{d == null ? t("dashboard.porque.sinUso") : t("dashboard.porque.dias", { n: d })}</Pastilla>
                : <Pastilla tono={falta ? "rojo" : f.situacion === "sinInternet" ? "gris" : "ambar"}>
                    {falta ? t("dashboard.ejecutivo.pastillaNoLlego") : t("dashboard.ejecutivo.pastillaRevisar")}
                  </Pastilla>}
            </Link>
          </li>
        );
      })}
      {sobran > 0 && verMas && (
        <li>
          <Link to={verMas} className="block px-4 py-2.5 text-xs font-medium text-primary hover:underline">{t("dashboard.porque.yMas", { n: sobran })}</Link>
        </li>
      )}
    </ul>
  );
}

// flex-1 min-h-0 overflow-y-auto: el scroll propio de la página; el main del AppShell no tiene scroll.
const Pagina = ({ children }: { children: ReactNode }) => (
  <div className="estilo-plano flex-1 min-h-0 overflow-y-auto p-4 pb-24 md:p-6">
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 sm:gap-8">{children}</div>
  </div>
);

export default function CentroDeOperaciones() {
  const { user } = useAuth();
  const { esDueno, error: errorDueno } = useEsDueno();
  const { tier, isLoading: tierCargando } = useRoleTier();
  const org = useOrganigrama();
  const miGente = useMemo(() => (org.data && user?.id ? genteDebajoDe(org.data, user.id) : null), [org.data, user?.id]);
  const modo = tierCargando ? null : modoDelTablero({
    // Un fallo al preguntar si es dueño no lo deja colgado: se le trata como no dueño.
    esDueno: esDueno ?? (errorDueno ? false : null),
    esAdmin: tier === "admin",
    tieneGente: org.isError ? false : miGente ? miGente.size > 0 : null,
  });

  if (!modo) return <Pagina><BarraCargando className="mt-2" /></Pagina>;
  if (modo === "empleado") return <TableroEmpleado />;
  return <TableroDeMando modo={modo} miGente={modo === "jefe" ? miGente ?? new Set() : null} />;
}

/* ─────────────────────────── Dueño y jefe ─────────────────────────── */

function TableroDeMando({ modo, miGente }: { modo: Exclude<ModoTablero, "empleado">; miGente: Set<string> | null }) {
  const { t } = useLanguage();
  const [params, setParams] = useSearchParams();
  const dueno = modo === "dueno";
  const hoy = hoyBogota();

  // Lo del negocio de hoy. El jefe: solo las horas de su gente (la mensajería es de toda la empresa).
  const { porPersona, cargando: tiempoCargando, fallo: tiempoFallo } = useEquipoTiempoCowork(hoy, hoy);
  const tiempo = useMemo(() => {
    let min = 0, personas = 0;
    for (const [id, x] of porPersona.entries()) {
      if (miGente && !miGente.has(id)) continue;
      if (x.horas > 0) { personas++; min += x.horas * 60; }
    }
    return { min, personas };
  }, [porPersona, miGente]);
  const mensajeria = usePanelMensajeria();

  // Salas en vivo (solo el dueño: la acción de admin trae a toda la empresa).
  const cowork = useCoworkSession(null);
  const sesionesQ = useQuery({
    enabled: dueno,
    queryKey: ["centro-sesiones-vivo"],
    refetchInterval: 45_000,
    staleTime: 20_000,
    queryFn: () => cowork.adminListSessions(),
  });
  const sesiones: AdminSessionRow[] = useMemo(() => sesionesQ.data ?? [], [sesionesQ.data]);
  const fotosSalas = useFotosDe([...new Set(sesiones.flatMap((s) => s.rooms.flatMap((r) => (r.adentro ?? []).map((p) => p.id))))]).data ?? {};
  const vivo = useMemo(() => {
    let conectados = 0, salas = 0, desconocido = false;
    for (const s of sesiones) {
      if (s.online == null) desconocido = true; else conectados += s.online;
      for (const r of s.rooms) if ((r.online ?? 0) > 0) salas++;
    }
    return { conectados: desconocido && conectados === 0 ? null : conectados, salas };
  }, [sesiones]);

  // LA FRANJA DE ARGOS: las mismas filas que Argos · Turno (useTurnoTabla de hoy, misma caché)
  // y las mismas cuentas (numerosArgosHoy). Solo si esta persona abre Argos.
  const { veArgos } = useVeArgos();
  const turnoQ = useTurnoTabla(hoy, true, veArgos === true);
  const argos = turnoQ.data ? numerosArgosHoy(turnoQ.data.filas, miGente) : null;

  const pend = useMisPendientes({ decide: true, esDueno: dueno });

  const segundos = (seg: number) => (seg < 60 ? t("dashboard.hoy.seg", { s: Math.round(seg) }) : enHoras(seg / 60));
  const negocio: Casilla[] = [
    { k: "cowork", etq: t("dashboard.centro.coworkHoy"), href: rutaDeCifra("cowork-hoy"),
      valor: tiempoFallo ? "–" : tiempoCargando ? "…" : enHoras(tiempo.min),
      sub: tiempoCargando || tiempoFallo ? undefined : t("dashboard.centro.personas", { n: tiempo.personas }) },
  ];
  if (dueno) {
    negocio.push(
      { k: "mensajes", etq: t("dashboard.centro.mensajesHoy"), href: rutaDeCifra("mensajes"),
        valor: mensajeria.fallo ? "–" : mensajeria.cargando ? "…" : String(mensajeria.datos?.mensajesHoy ?? "–"),
        sub: mensajeria.fallo ? t("dashboard.porPersona.noCargo") : t("dashboard.centro.chatsActivos", { n: mensajeria.datos?.conversacionesActivas ?? 0 }) },
      { k: "respuesta", etq: t("dashboard.centro.respuesta"), href: rutaDeCifra("respuesta"),
        valor: mensajeria.fallo ? "–" : mensajeria.cargando ? "…"
          : mensajeria.datos?.respuestaPromedioS == null ? t("dashboard.centro.sinMedicion") : segundos(mensajeria.datos.respuestaPromedioS),
        sub: t("dashboard.centro.corto.respuesta") },
      { k: "salas", etq: t("dashboard.porPersona.enSalas"),
        valor: sesionesQ.isError ? "–" : sesionesQ.isLoading ? "…" : vivo.conectados == null ? "–" : String(vivo.conectados),
        sub: sesionesQ.isLoading || sesionesQ.isError ? undefined : t("dashboard.porPersona.salasConGente", { n: vivo.salas }) },
    );
  }

  const argosCasillas: Casilla[] = [
    { k: "activos", etq: t("hr.turno.v.activos"), valor: argos ? String(argos.activos) : "…", punto: argos?.activos ? PUNTO.verde : null, sub: t("dashboard.porque.todaLaEmpresa"),
      href: enlaceArgos("activos", !dueno) },
    { k: "problemas", etq: t("hr.turno.v.problemas"), valor: argos ? String(argos.problemas) : "…", punto: argos?.problemas ? PUNTO.ambar : null,
      href: enlaceArgos("problemas", !dueno) },
    { k: "noVinieron", etq: t("hr.turno.num2.noVino"), valor: argos ? String(argos.noVinieron) : "…", punto: argos?.noVinieron ? PUNTO.rojo : null, sub: t("dashboard.porque.todaLaEmpresa"),
      href: enlaceArgos("noVinieron", !dueno) },
  ];

  // UNA franja como la de Argos: lo de Argos primero (con sus puntos), después el negocio.
  const hoyCasillas: Casilla[] = [...(veArgos === true && !turnoQ.isError ? argosCasillas : []), ...negocio];

  // Lo que pide tu atención: solo lo que tiene algo (en color), lo urgente primero.
  const atencion: Atencion[] = [];
  const n = (c: Cifra | undefined) => (c && !c.fallo && c.n ? c.n : 0);
  if (n(pend.casos)) atencion.push({ k: "casos", icono: <ShieldAlert />, titulo: t("dashboard.porPersona.casosPorDecidir"), sub: t("dashboard.ejecutivo.casosSub"), n: n(pend.casos), tono: "rojo", href: "/hr/monitor-ia?t=revision" });
  if (n(pend.ausencias)) atencion.push({ k: "ausencias", icono: <CalendarCheck />, titulo: t("dashboard.porPersona.ausenciasPorAprobar"), n: n(pend.ausencias), tono: "ambar", href: "/hr/vacaciones" });
  if (n(pend.flexibles)) atencion.push({ k: "flex", icono: <CalendarClock />, titulo: t("dashboard.porPersona.horariosPorAprobar"), n: n(pend.flexibles), tono: "ambar", href: "/hr/monitor-ia?t=flexibles" });
  if (pend.chatsSinLeer) atencion.push({ k: "chats", icono: <MessageCircle />, titulo: t("dashboard.porPersona.mensajesSinLeer"), n: pend.chatsSinLeer, tono: "gris", href: "/messenger" });
  if (pend.correosSinLeer) atencion.push({ k: "correo", icono: <Mail />, titulo: t("dashboard.porPersona.correosSinLeer"), n: pend.correosSinLeer, tono: "gris", href: "/correo" });
  if (pend.reuniones?.length) atencion.push({ k: "reuniones", icono: <Video />, titulo: t("dashboard.porPersona.reunionesHoy"), sub: pend.reuniones.slice(0, 2).map((r) => `${r.todoElDia ? t("dashboard.porPersona.todoElDia") : horaBogota(r.inicio)} ${r.titulo}`).join(" · "), n: pend.reuniones.length, tono: "gris", href: "/oficina/calendario" });

  // La gente que necesita atención AHORA (como la lista de Argos): primero quien no llegó.
  // Todos los que necesitan atención; se parte en «hoy» y «llevan días sin venir»
  // según su última vez en Cowork, y cada lista dice cuántos no caben.
  const genteTodos = useMemo(() => {
    const filas = turnoQ.data?.filas ?? [];
    return filas
      .filter((f) => (!miGente || miGente.has(f.userId)) && (noHaVenido(f) || conProblemaAhora(f)))
      .sort((a, b) => Number(noHaVenido(b)) - Number(noHaVenido(a)) || a.nombre.localeCompare(b.nombre));
  }, [turnoQ.data, miGente]);
  // Como mucho 40 consultas chicas; el resto se queda con los de hoy.
  const idsFaltan = useMemo(() => genteTodos.filter(noHaVenido).slice(0, 40).map((f) => f.userId), [genteTodos]);
  const ultimaDe = useUltimaVezEnCowork(idsFaltan).data;
  const partida = useMemo(() => partirGente<FilaTurno>(genteTodos, noHaVenido, ultimaDe, hoy), [genteTodos, ultimaDe, hoy]);
  const genteAhora = partida.deHoy.slice(0, 6);
  const genteDias = partida.dias.slice(0, 4);
  const fotosGente = useFotosDe([...genteAhora, ...genteDias].map((f) => f.userId)).data ?? {};

  const abrirVentas = () => {
    const siguiente = new URLSearchParams(params);
    siguiente.set("ver", "ventas");
    setParams(siguiente);
  };

  return (
    <Pagina>
      <div className="hidden sm:block">
        <PageHeader
          title={t("dashboard.board.centro.title")}
          subtitle={dueno ? t("dashboard.porPersona.subDueno") : t("dashboard.porPersona.subJefe")}
          icon={<Activity className="h-5 w-5" />}
          iconClassName="h-auto w-auto rounded-none bg-transparent text-muted-foreground [&_svg]:h-5 [&_svg]:w-5"
          actions={veArgos === true ? (
            <Button asChild variant="ghost" className={BOTON_CABEZA}>
              <Link to={enlaceArgos("todos", !dueno)}><Eye className="h-4 w-4" />{t("dashboard.porPersona.abrirArgos")}</Link>
            </Button>
          ) : undefined}
        />
      </div>
      {/* Teléfono (02/12/2026: «sin cosotas grandes como los títulos»): una línea chica. */}
      <div className="flex items-center justify-between gap-3 sm:hidden">
        <h1 className="flex min-w-0 items-center gap-2 font-display text-base font-semibold tracking-tight">
          <Activity className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="truncate">{t("dashboard.board.centro.title")}</span>
        </h1>
        {veArgos === true && (
          <Link to={enlaceArgos("todos", !dueno)} className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">
            <Eye className="h-3.5 w-3.5" />{t("dashboard.porPersona.abrirArgos")}
          </Link>
        )}
      </div>

      <section className="flex min-w-0 flex-col gap-3">
        {/* Computadora: UNA franja como la de Argos. Teléfono: dos franjas parejas (Argos de
            a 3, el negocio de a 2×2), sin celdas sueltas ni etiquetas cortadas. Mientras
            carga, las casillas dicen «…» (sin una barra que ocupe media pantalla). */}
        <div className="hidden sm:block">
          <FranjaNumeros dosLineas casillas={hoyCasillas} etiqueta={dueno ? t("dashboard.porPersona.negocio") : t("dashboard.porPersona.negocioJefe")} />
        </div>
        <div className="flex flex-col gap-3 sm:hidden">
          {veArgos === true && !turnoQ.isError && <FranjaNumeros casillas={argosCasillas} etiqueta={t("dashboard.porPersona.argos")} />}
          <FranjaNumeros casillas={negocio} etiqueta={dueno ? t("dashboard.porPersona.negocio") : t("dashboard.porPersona.negocioJefe")} />
        </div>
        {turnoQ.isError && <FalloArgos texto={t("dashboard.centro.fallo").trim()} boton={t("dashboard.centro.reintentar")} onReintentar={() => void turnoQ.refetch()} />}
        {!dueno && miGente && miGente.size === 0 && <p className="px-0.5 text-xs text-muted-foreground">{t("dashboard.porPersona.sinGente")}</p>}
      </section>

      <div className="grid min-w-0 gap-8 lg:grid-cols-2">
        <Seccion titulo={t("dashboard.ejecutivo.atencion")}>
          <FilasAtencion filas={atencion} vacio={t("dashboard.ejecutivo.todoAlDia")} />
        </Seccion>
        {veArgos === true && !turnoQ.isError && (
          <Seccion
            titulo={dueno ? t("dashboard.ejecutivo.genteAhora") : t("dashboard.ejecutivo.genteAhoraJefe")}
            derecha={<Link to={enlaceArgos("problemas", !dueno)} className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">{t("dashboard.ejecutivo.verTodos")}<ArrowRight className="h-3.5 w-3.5" /></Link>}
          >
            {turnoQ.isLoading ? <BarraCargando /> : genteAhora.length === 0
              ? <p className="px-0.5 text-sm text-muted-foreground">{t("dashboard.ejecutivo.nadieConProblemas")}</p>
              : <GenteAhora filas={genteAhora} fotos={fotosGente} href={(f) => `/hr/en-vivo/${f.userId}`} ultimaDe={ultimaDe} hoy={hoy}
                  sobran={partida.deHoy.length - genteAhora.length} verMas={enlaceArgos("noVinieron", !dueno)} />}
            {!turnoQ.isLoading && genteDias.length > 0 && (
              <div className="mt-5 flex flex-col gap-2">
                <h3 className="px-0.5 text-xs font-medium text-muted-foreground">{t("dashboard.porque.llevanDias")}</h3>
                <GenteAhora dias filas={genteDias} fotos={fotosGente} href={(f) => `/hr/en-vivo/${f.userId}`} ultimaDe={ultimaDe} hoy={hoy}
                  sobran={partida.dias.length - genteDias.length} verMas={enlaceArgos("noVinieron", !dueno)} />
              </div>
            )}
          </Seccion>
        )}
      </div>

      {dueno && (
        <Seccion titulo={t("dashboard.centro.salasEnVivo")}>
          {sesionesQ.isError ? (
            <FalloArgos texto={t("dashboard.centro.fallo").trim()} boton={t("dashboard.centro.reintentar")} onReintentar={() => void sesionesQ.refetch()} />
          ) : sesionesQ.isLoading ? <BarraCargando /> : sesiones.length === 0 ? (
            <VacioArgos icono={<Headset />}>{t("dashboard.centro.sinSesiones")}</VacioArgos>
          ) : (
            <SalasEnFilas sesiones={sesiones} fotos={fotosSalas} />
          )}
        </Seccion>
      )}

      {dueno && (
        <>
          <SaludPlataformaBloque />
          <EspacioNasLinea />
          {/* Ventas sigue entero en ?ver=ventas. */}
          <button type="button" onClick={abrirVentas} className="group flex items-center justify-between gap-3 border-t border-border/40 pt-4 text-left">
            <span className="min-w-0">
              <span className="block text-sm font-semibold">{t("dashboard.centro.ventasTitulo")}</span>
              <span className="block text-xs text-muted-foreground">{t("dashboard.centro.ventasDetalle")}</span>
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 text-[13px] font-medium text-primary">{t("dashboard.centro.abrirVentas")}<ArrowRight className="h-3.5 w-3.5" /></span>
          </button>
        </>
      )}
    </Pagina>
  );
}

/* ─────────────────────────── Mis pendientes ─────────────────────────── */

function MisPendientes({ pend }: { pend: ReturnType<typeof useMisPendientes> }) {
  const { t, language } = useLanguage();
  // «…» mientras carga, «–» si no se pudo leer (con la explicación al pasar el mouse).
  const num = (c: Cifra) => (c.fallo ? "–" : c.n == null ? "…" : String(c.n));
  const punto = (n: number | null | undefined) => (n ? PUNTO.ambar : null);
  const ayuda = (c: Cifra) => (c.fallo ? t("dashboard.porPersona.noCargo") : undefined);
  const casillas: Casilla[] = [
    { k: "chats", etq: t("dashboard.porPersona.mensajesSinLeer"), valor: String(pend.chatsSinLeer), punto: punto(pend.chatsSinLeer), href: "/messenger" },
  ];
  if (pend.correosSinLeer !== undefined) casillas.push({ k: "correo", etq: t("dashboard.porPersona.correosSinLeer"), valor: String(pend.correosSinLeer), punto: punto(pend.correosSinLeer), href: "/correo" });
  casillas.push({ k: "reuniones", etq: t("dashboard.porPersona.reunionesHoy"), valor: pend.reunionesFallo ? "–" : pend.reuniones ? String(pend.reuniones.length) : "…", href: "/oficina/calendario" });
  const decision = ([
    ["flex", pend.flexibles, "dashboard.porPersona.horariosPorAprobar", "/hr/monitor-ia?t=flexibles"],
    ["ausencias", pend.ausencias, "dashboard.porPersona.ausenciasPorAprobar", "/hr/vacaciones"],
    ["casos", pend.casos, "dashboard.porPersona.casosPorDecidir", "/hr/monitor-ia?t=revision"],
  ] as const);
  for (const [k, c, etq, href] of decision) {
    // Si esa cifra no se pudo leer, la casilla no sale (01/12/2026: un «–» se ve roto).
    if (c && !c.fallo) casillas.push({ k, etq: t(etq), valor: num(c), punto: punto(c.n), href, ayuda: ayuda(c) });
  }

  const locale = language === "es" ? "es-CO" : "en-US";
  const fecha = (d: string) => new Date(`${d}T12:00:00-05:00`).toLocaleDateString(locale, { day: "numeric", month: "short", timeZone: "America/Bogota" });
  const ESTADO: Record<string, string> = {
    pending: t("dashboard.porPersona.estado.pendiente"), approved: t("dashboard.porPersona.estado.aprobada"), rejected: t("dashboard.porPersona.estado.rechazada"),
  };

  return (
    <Seccion titulo={t("dashboard.porPersona.pendientes")}>
      <FranjaNumeros casillas={casillas} etiqueta={t("dashboard.porPersona.pendientes")} />
      {(pend.reuniones?.length ?? 0) > 0 && (
        <ul className="flex flex-col divide-y divide-border/40 px-0.5">
          {(pend.reuniones ?? []).slice(0, 4).map((r) => (
            <li key={r.id} className="flex items-center gap-3 py-2 text-sm">
              <span className="w-20 shrink-0 tabular-nums text-muted-foreground">{r.todoElDia ? t("dashboard.porPersona.todoElDia") : horaBogota(r.inicio)}</span>
              <span className="min-w-0 flex-1 truncate">{r.titulo}</span>
              {r.url && <a href={r.url} target="_blank" rel="noreferrer" className="shrink-0 text-xs font-medium text-primary hover:underline">{t("dashboard.porPersona.entrar")}</a>}
            </li>
          ))}
        </ul>
      )}
      {pend.misSolicitudes !== undefined && (
        <div className="flex flex-col gap-1.5 px-0.5">
          <h3 className="text-xs font-medium text-muted-foreground">{t("dashboard.porPersona.misSolicitudes")}</h3>
          {pend.misSolicitudes.fallo ? <p className="text-sm text-muted-foreground">{t("dashboard.porPersona.noCargo")}</p>
          : pend.misSolicitudes.lista == null ? <BarraCargando /> : pend.misSolicitudes.lista.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("dashboard.porPersona.sinSolicitudes")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border/40">
              {pend.misSolicitudes.lista.map((s) => (
                <li key={s.id} className="flex items-center gap-3 py-2 text-sm">
                  <span className="min-w-0 flex-1 truncate first-letter:uppercase">{s.tipo.replace(/_/g, " ")}</span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">{fecha(s.desde)}{s.hasta && s.hasta !== s.desde ? ` – ${fecha(s.hasta)}` : ""}</span>
                  <span className="w-24 shrink-0 text-right text-xs font-medium">{ESTADO[s.estado] ?? s.estado}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Seccion>
  );
}

/* ─────────────────────────── Empleado ─────────────────────────── */

interface AvisoArgos { id: string; tipo: string; detalle: string | null; abierta_at: string; cerrada_at: string | null }

function TableroEmpleado() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const uid = user?.id ?? null;
  const { data: perfil } = useMyProfile();
  const hoy = hoyBogota();

  const turno = useMiTurno();
  const tiempo = useEquipoTiempoCowork(hoy, hoy);
  const horasMin = uid ? (tiempo.porPersona.get(uid)?.horas ?? 0) * 60 : 0;
  // Mi nota de hoy: la misma de Argos (argos_dia_personas siempre trae la fila propia).
  const { personas } = useTurnoPersonas(hoy, 0, 24, !!uid);
  const yo = personas.find((p) => p.userId === uid);
  const nota = yo && !yo.sinNota ? yo.nota.valor : null;

  // Mis avisos de Argos de hoy.
  const avisosQ = useQuery({
    enabled: !!uid,
    queryKey: ["tablero-mis-avisos-argos", uid, hoy],
    staleTime: 60_000,
    refetchInterval: 120_000,
    queryFn: async (): Promise<AvisoArgos[]> => {
      const { data, error } = await sinTipar.from("argos_alertas")
        .select("id, tipo, detalle, abierta_at, cerrada_at")
        .eq("user_id", uid)
        .gte("abierta_at", `${hoy}T00:00:00-05:00`)
        .order("abierta_at", { ascending: false })
        .limit(5);
      if (error) throw new Error(error.message);
      return (data ?? []) as AvisoArgos[];
    },
  });

  const pend = useMisPendientes({ decide: false, esDueno: false });

  const mt = turno.data;
  const llegadaTarde = mt?.marca_inicio && mt.turno_inicio
    ? Math.round((Date.parse(mt.marca_inicio) - Date.parse(mt.turno_inicio)) / 60_000) : null;
  const tarde = llegadaTarde != null && llegadaTarde > TOLERANCIA_TARDE_MIN;
  const pausaQueda = mt && mt.cupo_seg > 0 ? Math.max(0, mt.cupo_seg - mt.pausa_usada_seg) / 60 : null;
  const miTurno: Casilla[] = [
    { k: "horario", etq: t("dashboard.porPersona.horario"),
      valor: turno.isError ? "–" : turno.isLoading ? "…" : mt?.turno_inicio ? horaBogota(mt.turno_inicio) : t("dashboard.porPersona.sinTurno"),
      sub: mt?.turno_inicio && mt.turno_fin ? t("dashboard.porPersona.hasta", { h: horaBogota(mt.turno_fin) }) : undefined },
    { k: "llegada", etq: t("dashboard.porPersona.llegada"),
      valor: turno.isLoading ? "…" : mt?.marca_inicio ? horaBogota(mt.marca_inicio) : "—",
      punto: tarde ? PUNTO.ambar : null,
      sub: !mt ? undefined : !mt.marca_inicio ? t("dashboard.porPersona.aunNoMarcas")
        : tarde ? t("dashboard.porPersona.tarde", { m: enHoras(llegadaTarde ?? 0) }) : t("dashboard.porPersona.aTiempo") },
    { k: "horas", etq: t("dashboard.porPersona.horasTrabajadas"), valor: tiempo.fallo ? "–" : tiempo.cargando ? "…" : enHoras(horasMin) },
    { k: "pausas", etq: t("dashboard.porPersona.pausasQuedan"), valor: pausaQueda == null ? "—" : enHoras(pausaQueda),
      sub: mt?.en_pausa ? t("dashboard.porPersona.enPausa") : undefined },
  ];
  const avisos = avisosQ.data ?? [];
  const argos: Casilla[] = [
    { k: "nota", etq: t("dashboard.porPersona.miNota"), valor: nota == null ? "—" : String(nota),
      punto: nota == null ? null : nota >= 80 ? PUNTO.verde : nota >= 60 ? PUNTO.ambar : PUNTO.rojo },
    { k: "avisos", etq: t("dashboard.porPersona.avisosArgos"), valor: avisosQ.isError ? "–" : avisosQ.isLoading ? "…" : String(avisos.length),
      punto: avisos.length ? PUNTO.ambar : null },
  ];

  const nombre = perfil?.full_name?.split(" ")[0] ?? "";
  // En la app de iPhone no se marca turno (PR 376) ni se muestra la nota de Argos:
  // el teléfono es para hablar con el equipo, no para medir a nadie.
  const enApp = esAppNativa();
  return (
    <Pagina>
      <PageHeader
        title={nombre ? t("chatters.dash.hello", { name: nombre }) : t("dashboard.title")}
        subtitle={t(enApp ? "dashboard.porPersona.subEmpleadoApp" : "dashboard.porPersona.subEmpleado")}
        actions={
          <Button asChild size="lg" className="h-11 rounded-full px-6 text-sm font-semibold">
            <Link to="/cowork"><Headset className="mr-2 h-4 w-4" />{t("dashboard.porPersona.entrarSala")}</Link>
          </Button>
        }
      />

      {!enApp && (<>
      <Seccion titulo={t("dashboard.porPersona.miTurno")}>
        <FranjaNumeros casillas={miTurno} etiqueta={t("dashboard.porPersona.miTurno")} />
      </Seccion>

      <Seccion titulo={t("dashboard.porPersona.miArgos")}>
        <FranjaNumeros casillas={argos} etiqueta={t("dashboard.porPersona.miArgos")} />
        {avisos.length > 0 && (
          <ul className="flex flex-col divide-y divide-border/40 px-0.5">
            {avisos.map((a) => (
              <li key={a.id} className="flex items-center gap-3 py-2 text-sm">
                <span className="w-20 shrink-0 tabular-nums text-muted-foreground">{horaBogota(a.abierta_at)}</span>
                <span className="min-w-0 flex-1 truncate">{a.detalle || a.tipo.replace(/_/g, " ")}</span>
                {a.cerrada_at && <span className="shrink-0 text-xs text-muted-foreground">{t("dashboard.porPersona.corregido")}</span>}
              </li>
            ))}
          </ul>
        )}
      </Seccion>
      </>)}

      <MisPendientes pend={pend} />
    </Pagina>
  );
}
