import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Activity, ArrowRight, BarChart3, Clock, DoorOpen, MessageCircle, Timer } from "lucide-react";
import PulsoEquipoVivo, { NumerosDelInicio } from "@/components/centro/PulsoEquipoVivo";
import QuienEstaBajando from "@/components/vigilancia/QuienEstaBajando";
import SaludPlataformaBloque from "@/components/centro/SaludPlataformaBloque";
import EspacioNasLinea from "@/components/centro/EspacioNasLinea";
import { PuntualidadSemana } from "@/components/centro/PuntualidadSemana";
import { SesionEnVivo } from "@/components/centro/SesionEnVivo";
import { useFotosDe } from "@/hooks/useHoyDelEquipo";
import { UserAvatar } from "@/components/UserAvatar";
import { CabezaBloque, FalloArgos, MarcoArgos, VacioArgos } from "@/components/hr/PiezasArgos";
import { PANEL, RENGLONES, TONO_CHIP, humano, sinMovimiento } from "@/components/hr/PiezasPersona";
import { PageHeader } from "@/components/ui/page-header";
import { COLOR_BARRA } from "@/components/hr/PiezasShift";
import { useCoworkSession, type AdminSessionRow } from "@/hooks/useCoworkSession";
import { useEquipoTiempoCowork } from "@/hooks/useEquipoTiempoCowork";
import { usePanelMensajeria } from "@/hooks/usePanelMensajeria";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/hooks/useLanguage";
import { tituloBonito } from "@/lib/tituloBonito";
import { rutaDeCifra } from "@/lib/cifrasDeHoy";

// CENTRO DE OPERACIONES — el tablero por defecto del admin desde el rediseño
// Aurora (10/2026, decisión de Alvaro): lo primero son las LLAMADAS y la
// MENSAJERÍA — quién está conectado, en qué salas, cuánto llevan hoy y cómo
// respira el chat. Ventas NO se borró: sigue entero en ?ver=ventas y en la
// tarjeta discreta del final. Nada de murallas de números: tarjetas compactas
// arriba, el detalle en vivo abajo.
//
// Datos: salas/conectados = adminListSessions (edge cowork-session + LiveKit;
// online null = LiveKit no contestó → se pinta "–", nunca 0). Tiempo de hoy =
// RPC equipo_tiempo_cowork (día contable America/Bogota, igual que el resto
// del reloj). Mensajería = RPC messenger_metricas_del_dia (solo admin).

/** El día contable del reloj de Cowork corre en Bogotá. */
const hoyBogota = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date());


export default function CentroDeOperaciones() {
  const { t } = useLanguage();
  // NÚMEROS HUMANOS (Alvaro, 27/11/2026): «3 h», «2½ h», «23 min»; nunca «2 h 49 m».
  const horasHumanas = (horas: number) => humano(t, horas * 60);
  const segundosHumanos = (seg: number) => (seg < 60 ? t("dashboard.hoy.seg", { s: Math.round(seg) }) : humano(t, seg / 60));
  const quieto = sinMovimiento();
  const [params, setParams] = useSearchParams();
  const hoy = hoyBogota();

  // Sesiones y salas en vivo (el hook se monta sin sesión: solo usamos la
  // acción de admin, que trae conectados reales desde LiveKit).
  const cowork = useCoworkSession(null);
  const sesionesQ = useQuery({
    queryKey: ["centro-sesiones-vivo"],
    refetchInterval: 45_000,
    staleTime: 20_000,
    queryFn: () => cowork.adminListSessions(),
  });
  const sesiones: AdminSessionRow[] = sesionesQ.data ?? [];

  const { porPersona, cargando: tiempoCargando } = useEquipoTiempoCowork(hoy, hoy);
  const mensajeria = usePanelMensajeria();
  // Las caras de quién está adentro de cada sala (Alvaro, 18/11/2026).
  const fotosSalas = useFotosDe([...new Set(sesiones.flatMap((s) => s.rooms.flatMap((r) => (r.adentro ?? []).map((p) => p.id))))]).data ?? {};

  // Totales de la cabecera. online null = LiveKit no contestó: se propaga como
  // desconocido ("–"), jamás como cero.
  const vivo = useMemo(() => {
    if (!sesiones.length) return { conectados: 0 as number | null, salasConGente: 0, sesiones: 0, hub: 0, desconocido: false };
    let conectados = 0, salasConGente = 0, hub = 0, desconocido = false;
    for (const s of sesiones) {
      if (s.online == null) desconocido = true; else conectados += s.online;
      hub += s.hubOnline ?? 0;
      for (const r of s.rooms) if ((r.online ?? 0) > 0) salasConGente++;
    }
    return { conectados: desconocido && conectados === 0 ? null : conectados, salasConGente, sesiones: sesiones.length, hub, desconocido };
  }, [sesiones]);

  const equipoHoy = useMemo(() => {
    const filas = [...porPersona.entries()]
      .map(([userId, tCw]) => ({ userId, horas: tCw.horas }))
      .filter((f) => f.horas > 0)
      .sort((a, b) => b.horas - a.horas);
    return filas;
  }, [porPersona]);
  const top = equipoHoy.slice(0, 8);
  const maxHoras = top[0]?.horas ?? 0;
  const totalHoras = equipoHoy.reduce((acc, f) => acc + f.horas, 0);

  const nombresQ = useQuery({
    enabled: top.length > 0,
    queryKey: ["centro-nombres", top.map((f) => f.userId).join(",")],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, avatar_url")
        .in("id", top.map((f) => f.userId));
      if (error) throw new Error(error.message);
      return new Map((data ?? []).map((p) => [p.id, { nombre: p.full_name, foto: p.avatar_url }]));
    },
  });
  const nombres = nombresQ.data;

  const abrirVentas = () => {
    const siguiente = new URLSearchParams(params);
    siguiente.set("ver", "ventas");
    setParams(siguiente);
  };

  return (
    // flex-1 min-h-0 overflow-y-auto: el scroll propio de la página. El <main>
    // del AppShell es overflow-hidden (cada página pone su scroll), si no, recorta.
    <div className="flex-1 min-h-0 overflow-y-auto p-4 pb-24 md:p-6 space-y-5">
      {/* Teléfono: lo PRIMERO que se ve al abrir Maven es quién está bajando la
          nota ahora (Alvaro, 11/11). En la computadora va arriba del Pulso. */}
      <QuienEstaBajando lugar="arriba" />

      {/* LA CABECERA, COMO LA DE COWORK Y SHIFT (Alvaro, 29/11/2026: «es lo que manda
          para la plataforma en general»). Un solo bloque arriba: el ícono redondo, el
          título y el gris debajo; y los números de hoy en la franja de Shift (antes una
          lista a la derecha). Sin botones de más (18/11/2026: «que quede más espacio»). */}
      <section className="w-full rounded-panel border border-primary/10 bg-gradient-to-br from-primary/10 via-accent/5 to-transparent px-5 py-5 md:px-8 md:py-6">
        <PageHeader
          title={
            <>
              {t("dashboard.board.centro.title")}
              {/* En el teléfono «En vivo» va pegado al título, no solo en su renglón (29/11/2026). */}
              <span role="status" className={`ml-2 inline-flex h-6 translate-y-[-3px] items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 align-middle font-sans text-[11px] font-medium tracking-normal sm:hidden ${TONO_CHIP.verde}`}>
                <span className="relative flex h-1.5 w-1.5" aria-hidden>
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-60 motion-reduce:animate-none" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-success" />
                </span>
                {t("dashboard.pulso.enVivo")}
              </span>
            </>
          }
          subtitle={t("dashboard.centro.subtitulo")}
          icon={<Activity className="h-5 w-5" />}
          iconClassName="h-12 w-12 rounded-full bg-gradient-to-br from-primary/20 to-accent/20 [&_svg]:h-6 [&_svg]:w-6"
          actions={
            // «En vivo» como pastilla de estado (la misma de Argos). En el teléfono, junto al título.
            <span role="status" className={`hidden h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium sm:inline-flex ${TONO_CHIP.verde}`}>
              <span className="relative flex h-1.5 w-1.5" aria-hidden>
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-60 motion-reduce:animate-none" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-success" />
              </span>
              {t("dashboard.pulso.enVivo")}
            </span>
          }
          className="max-sm:gap-y-0"
        />
      </section>

      {/* LOS NÚMEROS EN SU TARJETA, COMO «CONTROL DEL TURNO» DE ARGOS (Alvaro, 30/11/2026:
          «Argos es el mero mero»): la cabecera sola arriba y los números aparte, en la
          misma tarjeta de vidrio que Shift. */}
      <section className="vidrio sube p-4 lg:p-5">
        <div className="v-cont">
        {/* Los números de hoy: los atajos, el Pulso y Cowork/Messenger; cada casilla abre su pantalla. */}
        <NumerosDelInicio
          coworkConectados={sesionesQ.isLoading || sesionesQ.isError ? null : vivo.conectados}
          extra={[
            { icono: Clock, tono: "success", etiqueta: t("dashboard.centro.coworkHoy"),
              valor: tiempoCargando ? "…" : horasHumanas(totalHoras), detalle: t("dashboard.centro.personas", { n: equipoHoy.length }), href: rutaDeCifra("cowork-hoy") },
            { icono: MessageCircle, etiqueta: t("dashboard.centro.mensajesHoy"),
              valor: mensajeria.fallo ? "–" : mensajeria.cargando ? "…" : mensajeria.datos?.mensajesHoy ?? "–",
              detalle: mensajeria.fallo
                ? (<span>{t("dashboard.centro.fallo")}<button type="button" className="underline underline-offset-2 hover:text-foreground" onClick={() => mensajeria.reintentar()}>{t("dashboard.centro.reintentar")}</button></span>)
                : t("dashboard.centro.chatsActivos", { n: mensajeria.datos?.conversacionesActivas ?? 0 }), href: rutaDeCifra("mensajes") },
            { icono: Timer, etiqueta: t("dashboard.centro.respuesta"),
              valor: mensajeria.fallo ? "–" : mensajeria.cargando ? "…"
                : mensajeria.datos?.respuestaPromedioS == null ? t("dashboard.centro.sinMedicion")
                : segundosHumanos(mensajeria.datos.respuestaPromedioS),
              detalle: t("dashboard.centro.corto.respuesta"), href: rutaDeCifra("respuesta") },
          ]}
        />
        </div>
      </section>

      {/* DOS COLUMNAS (Alvaro, 13/11/2026: «una cosa arriba, abajo, cuadro, cuadro,
          cuadro… no se siente estético»). Izquierda, ancha: lo que pasa con la
          gente. Derecha, angosta: las salas en vivo. En el teléfono la derecha va
          primero. */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(320px,380px)] lg:items-start">
        <div className="min-w-0 space-y-5">
          {/* Pulso del equipo en vivo (solo supervisor+): quién la baja. Devuelve null
              para quien no vigila. Sus números van en la cabecera (NumerosDelInicio). */}
          <PulsoEquipoVivo coworkConectados={sesionesQ.isLoading ? null : vivo.conectados} conNumeros={false} conCabecera={false} />

          {/* Puntualidad de la semana (Alvaro, 18/11/2026): reemplaza la gráfica de
              horas totales, que «no tiene ningún sentido». */}
          <PuntualidadSemana />

          {/* Tiempo del equipo hoy: la gente en un panel, con líneas finas y la barra
              que se llena al entrar (como Shift). */}
          <MarcoArgos>
            <CabezaBloque
              icono={<Clock />}
              titulo={t("dashboard.centro.equipoHoy")}
              sub={!tiempoCargando && equipoHoy.length > 0 ? t("dashboard.centro.equipoHoySub", { n: equipoHoy.length, h: horasHumanas(totalHoras) }) : undefined}
            />
            {tiempoCargando ? (
              <div className={`${PANEL} p-3`}>
                <div className="space-y-2">
                  <div className="h-9 animate-pulse rounded-panel bg-muted" />
                  <div className="h-9 animate-pulse rounded-panel bg-muted" />
                </div>
              </div>
            ) : top.length === 0 ? (
              <VacioArgos icono={<Clock />}>{t("dashboard.centro.sinReloj")}</VacioArgos>
            ) : (
              <div className={PANEL}>
                <ul className={RENGLONES}>
                  {top.map((f, i) => {
                    const perfil = nombres?.get(f.userId);
                    return (
                      <li key={f.userId} className="flex items-center gap-3 px-4 py-2.5">
                        <UserAvatar name={perfil?.nombre || "·"} src={perfil?.foto} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{perfil?.nombre ?? "…"}</span>
                          <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-foreground/[0.07]">
                            <span
                              className={`block h-full rounded-full ${COLOR_BARRA.trabajo} ${quieto ? "" : "shift-barra"}`}
                              style={{ width: `${maxHoras > 0 ? Math.max(6, (f.horas / maxHoras) * 100) : 0}%`, ["--retraso" as string]: `${i * 60}ms` }}
                            />
                          </span>
                        </span>
                        <span className="w-14 shrink-0 text-right font-display text-sm font-semibold tabular-nums">{horasHumanas(f.horas)}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </MarcoArgos>

          {/* Ventas, empujado al fondo pero entero: la tarjeta de Cowork (título, el gris
              debajo, línea fina y la acción abajo a la derecha). Toda la tarjeta abre. */}
          <button type="button" onClick={abrirVentas} className="tarjeta-sesion group flex w-full flex-col gap-3 p-5 text-left outline-none">
            <span className="flex items-start gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border/60 bg-foreground/[0.04] text-foreground/75"><BarChart3 className="h-4 w-4" /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-display text-[15px] font-semibold leading-snug">{t("dashboard.centro.ventasTitulo")}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{t("dashboard.centro.ventasDetalle")}</span>
              </span>
            </span>
            <span className="flex items-center justify-end border-t border-border/40 pt-2.5">
              <span className="inline-flex items-center gap-1 text-[13px] font-medium text-primary transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transform-none">
                {t("dashboard.centro.abrirVentas")}<ArrowRight className="h-3.5 w-3.5" />
              </span>
            </span>
          </button>
        </div>
        <aside className="order-first min-w-0 space-y-5 lg:order-none">
          {/* Salas en vivo: cada sesión como una tarjeta de Cowork. */}
          <MarcoArgos>
            <CabezaBloque
              icono={<DoorOpen />}
              punto={(vivo.conectados ?? 0) > 0}
              titulo={t("dashboard.centro.salasEnVivo")}
              sub={!sesionesQ.isLoading && !sesionesQ.isError && sesiones.length > 0
                ? vivo.conectados == null ? t("dashboard.centro.salasSubSinDato") : t("dashboard.centro.salasSub", { n: vivo.conectados, salas: vivo.salasConGente })
                : undefined}
            />
            {sesionesQ.isError ? (
              <FalloArgos texto={t("dashboard.centro.fallo").trim()} boton={t("dashboard.centro.reintentar")} onReintentar={() => void sesionesQ.refetch()} />
            ) : sesionesQ.isLoading ? (
              <div className="grid gap-2">
                <div className="h-24 animate-pulse rounded-card bg-muted" />
                <div className="h-24 animate-pulse rounded-card bg-muted" />
              </div>
            ) : sesiones.length === 0 ? (
              <VacioArgos icono={<DoorOpen />}>{t("dashboard.centro.sinSesiones")}</VacioArgos>
            ) : (
              <div className="flex flex-col gap-3">
                {sesiones.map((s) => (
                  <SesionEnVivo key={s.id} s={s} fotos={fotosSalas} />
                ))}
              </div>
            )}
          </MarcoArgos>
        </aside>
      </div>

      {/* Salud de la plataforma, A LO ANCHO y al final (Alvaro, 13/11/2026). Solo el dueño. */}
      <SaludPlataformaBloque />

      {/* Espacio del NAS, CERRADO (Alvaro, 10/11): una línea con lo justo y
          «Entrar al NAS»; todo el detalle vive en /oficina/espacio-nas. Solo el dueño. */}
      <EspacioNasLinea />
    </div>
  );
}
