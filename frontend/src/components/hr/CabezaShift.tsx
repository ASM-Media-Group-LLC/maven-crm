import { type ReactNode, useContext, useEffect, useRef, useState } from "react";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, ClipboardList, Search, X } from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";
import type { TranslationKey } from "@/lib/i18n";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { sumarDias } from "@/lib/turnoTabla";
import { CASILLA_ELEGIDA, CASILLA_LIBRE } from "@/components/hr/PiezasShift";
import { EnPestanaDeArgos } from "@/components/hr/PiezasArgos";

// LA CABECERA DE SHIFT, COMPACTA (Alvaro, 28/11/2026: «porfa estética», eligió
// «Compacta, 3 líneas»):
//   1 · el título a la izquierda; a la derecha «‹ Hoy · sáb 28 ›», el calendario y
//       la lupa (se abre al tocarla o con «/»).
//   2 · los números en una sola franja delgada, como la de la ficha de la persona; desde
//       el 29/11/2026 son también las vistas (Todos, Activos ahora, Vinieron…).
//   3 · las vistas como pestañas con su número; al lado, los turnos de la empresa en
//       fichas («Todos · AM · PM · Madrugada», 29/11/2026) y, al final, «Filtrar»
//       (que también trae el orden Mejores / Peores).
// 29/11/2026 (Alvaro: «no debería estar como con background negro»): sin panel oscuro;
// la cabecera va sobre la tarjeta, con líneas finas donde hacen falta.
// Solo presentación: los datos y las cuentas siguen en TurnoTabla.

export type Filtro = "todos" | "activos" | "problemas" | "trabajaron" | "noVinieron" | "mejores" | "peores" | "tarde" | "ignoro" | "fueraCamara";


export interface NumerosShift {
  vinieron: number; tocaban: number; tarde: number; noVino: number; ignoraron: number; fueraCamara: number;
  /** Minutos trabajados y minutos de turno. */
  horas: number; horasTurno: number;
  /** Minutos conectado (va en la explicación de «Horas»). */
  conectado?: number;
}

// En el teléfono cada casilla dice su nombre corto (29/11/2026: «Active n…», «No-show…»).
const CORTO: Partial<Record<TranslationKey, TranslationKey>> = {
  "hr.turno.v.todos": "hr.turno.corto.todos", "hr.turno.v.activos": "hr.turno.corto.activos", "hr.turno.v.problemas": "hr.turno.corto.problemas",
  "hr.turno.num2.vinieron": "hr.turno.corto.vinieron", "hr.turno.num2.tarde": "hr.turno.corto.tarde",
  "hr.turno.num2.noVino": "hr.turno.corto.noVino", "hr.turno.num2.ignoraron": "hr.turno.num2.ignoraronCorto", "hr.turno.num2.fueraCamara": "hr.turno.num2.fueraCamaraCorto",
  "hr.turno.num2.horas": "hr.turno.corto.horas",
};

const PUNTO = { ambar: "bg-warning", rojo: "bg-destructive", verde: "bg-success" } as const;

export function CabezaShift({
  dia, hoy, irA, buscar, onBuscar, listo, numeros, filtro, onFiltro, cuenta, turno, opcionesTurno, onTurno, filtroBoton,
}: {
  dia: string;
  hoy: string;
  irA: (d: string) => void;
  buscar: string;
  onBuscar: (s: string) => void;
  /** Hay filas: se muestran los números y las vistas. */
  listo: boolean;
  numeros: NumerosShift;
  filtro: Filtro;
  onFiltro: (k: Filtro) => void;
  /** Cuántos hay en cada vista (null = no se muestra el número). */
  cuenta: (k: Filtro) => number | null;
  turno: string | null;
  opcionesTurno: Array<[string, string]>;
  onTurno: (j: string | null) => void;
  /** El botón «Filtrar» (FiltroShift). */
  filtroBoton: ReactNode;
}) {
  const { t, language } = useLanguage();
  const esHoy = dia === hoy;
  const [calAbierto, setCalAbierto] = useState(false);
  const locale = language === "es" ? "es-CO" : language;
  const fmtDia = (d: string, o: Intl.DateTimeFormatOptions) =>
    new Date(`${d}T12:00:00-05:00`).toLocaleDateString(locale, { timeZone: "America/Bogota", ...o }).replace(/\./g, "");

  // «Hoy · sáb 28», «Ayer · vie 27» o «jue 26» (con el mes si es otro mes).
  const corto = `${fmtDia(dia, { weekday: "short" })} ${fmtDia(dia, { day: "numeric" })}${dia.slice(0, 7) !== hoy.slice(0, 7) ? ` ${fmtDia(dia, { month: "short" })}` : ""}`;
  const etiquetaDia = esHoy ? `${t("hr.turno.hoy")} · ${corto}` : dia === sumarDias(hoy, -1) ? `${t("hr.turno.ayer")} · ${corto}` : corto;

  // EL BUSCADOR (29/11/2026: un campo de verdad, no solo la lupa): «/» lo enfoca;
  // Escape lo vacía y, vacío, lo suelta.
  const caja = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      e.preventDefault();
      caja.current?.focus();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, []);

  // Mejores y Peores son «Trabajaron» con otro orden: esa pestaña queda marcada.
  const orden = filtro === "mejores" || filtro === "peores";
  const pct = numeros.horasTurno ? Math.round((numeros.horas / numeros.horasTurno) * 100) : null;

  const enPestana = useContext(EnPestanaDeArgos);
  const icono = "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition hover:bg-foreground/[0.06] hover:text-foreground max-md:h-auto max-md:min-h-11 max-md:w-auto max-md:min-w-0 max-md:flex-1 max-md:gap-1 max-md:text-foreground";

  // El día (‹ Hoy ›, el calendario): en Argos va en la misma fila que el buscador y
  // los turnos (01/12/2026: una sola fila de controles, sin renglones vacíos).
  const controlesDia = (
        <div className="flex min-w-0 items-center gap-1 max-md:col-start-1 max-md:row-start-2 max-md:gap-0 max-md:rounded-2xl max-md:border max-md:border-border/60 md:shrink-0">
          {/* El día: anterior / siguiente (los días que no han pasado no se pueden elegir). */}
          <div className="flex h-8 shrink-0 items-center rounded-full border border-border/50 max-md:contents">
            <button type="button" onClick={() => irA(sumarDias(dia, -1))} aria-label={t("hr.turno.diaAnterior")} title={t("hr.turno.diaAnterior")}
              className="flex h-8 w-7 items-center justify-center rounded-l-full text-muted-foreground transition hover:text-foreground max-md:h-11 max-md:w-10">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span aria-live="polite" className="min-w-[5.5rem] whitespace-nowrap px-1 text-center text-xs font-medium tabular-nums text-foreground first-letter:uppercase max-md:hidden">
              {etiquetaDia}
            </span>
            <button type="button" disabled={esHoy} onClick={() => { const d = sumarDias(dia, 1); irA(d > hoy ? hoy : d); }}
              aria-label={t("hr.turno.diaSiguiente")} title={t("hr.turno.diaSiguiente")}
              className="flex h-8 w-7 items-center justify-center rounded-r-full text-muted-foreground transition hover:enabled:text-foreground disabled:opacity-30 max-md:order-last max-md:h-11 max-md:w-10">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          {!esHoy && (
            <button type="button" onClick={() => irA(hoy)} title={t("hr.turno.irHoy")}
              className="h-8 shrink-0 rounded-full px-2.5 text-xs font-medium text-primary transition hover:bg-foreground/[0.06] max-md:hidden">
              {t("hr.turno.hoy")}
            </button>
          )}
          <Popover open={calAbierto} onOpenChange={setCalAbierto}>
            <PopoverTrigger asChild>
              <button type="button" aria-label={t("hr.turno.elegirDia")} title={t("hr.turno.elegirDia")} className={icono}>
                <CalendarDays className="h-4 w-4 shrink-0 max-[360px]:hidden" />
                <span aria-live="polite" className="text-xs font-medium leading-tight tabular-nums md:hidden">{etiquetaDia}</span>
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-auto p-0">
              <Calendar
                mode="single"
                selected={new Date(`${dia}T12:00:00`)}
                defaultMonth={new Date(`${dia}T12:00:00`)}
                disabled={(d) => d > new Date(`${hoy}T23:59:59`)}
                onSelect={(d) => {
                  if (!d) return;
                  const s = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
                  irA(s);
                  setCalAbierto(false);
                }}
                initialFocus
              />
              {!esHoy && (
                <button type="button" className="min-h-11 w-full border-t text-sm font-medium md:hidden"
                  onClick={() => { irA(hoy); setCalAbierto(false); }}>{t("hr.turno.irHoy")}</button>
              )}
            </PopoverContent>
          </Popover>
        </div>
  );

  return (
    <div className="flex flex-col">
      {/* LÍNEA 1 · título | el día (‹ Ayer · sáb 28 ›, Hoy y el calendario). En el teléfono, el título solo
          en su renglón y los controles debajo. */}
      {enPestana ? <h2 className="sr-only">{t("hr.turno.control")}</h2> : (
      <div className="flex flex-col gap-2 px-1 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        {/* Dentro de Argos la pestaña ya dice «Turno»: sin título doble (01/12/2026). */}
        {(
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex shrink-0 items-center justify-center text-muted-foreground">
            <ClipboardList className="h-4 w-4" />
          </span>
          <h2 className="truncate font-display text-base font-bold leading-tight tracking-tight">{t("hr.turno.control")}</h2>
        </div>
        )}

        {controlesDia}
      </div>
      )}

      {/* FILA 2 (29/11/2026: «necesitamos más aire»): el buscador a la izquierda y la
          píldora de turnos y filtro a la derecha. En el teléfono, uno debajo del otro. */}
      <div className={`grid grid-cols-[minmax(0,1fr)_minmax(5.25rem,32%)] gap-2 max-md:[&>:first-child]:w-full md:flex md:items-center md:gap-3 md:px-1 ${enPestana ? "" : "mt-4 sm:justify-between sm:gap-4"}`}>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            ref={caja}
            enterKeyHint="search"
            autoComplete="off"
            value={buscar}
            onChange={(e) => onBuscar(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.blur();
              if (e.key === "Escape") { if (buscar) onBuscar(""); else e.currentTarget.blur(); }
            }}
            placeholder={t("hr.turno.buscarPersona")}
            aria-label={t("hr.donde.buscar")}
            className="h-8 w-full rounded-full border border-border/50 bg-transparent pl-8 pr-8 text-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:h-11 max-md:rounded-2xl max-md:pr-10 max-md:text-base"
          />
          {/* Sin la marquita «/» a la vista (Alvaro, 29/11/2026); el atajo sigue. */}
          {buscar && (
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { onBuscar(""); caja.current?.focus(); }} aria-label={t("hr.donde.verTodos")}
              className="absolute right-1 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-foreground/10 max-md:h-11 max-md:w-10">
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
        {/* LOS TURNOS Y EL FILTRO, UNA SOLA PÍLDORA (Alvaro, 29/11/2026):
            [ Todos · AM · PM · Madrugada | Filtrar ]. Los turnos salen de la lista de la
            empresa; la ficha prendida, clara y rellena. */}
        <div className="flex h-8 shrink-0 max-md:contents md:ml-auto items-center gap-0.5 rounded-full bg-foreground/[0.07] p-0.5 dark:bg-black/30" role="group" aria-label={t("hr.turno.turno")}>
          {([[null, t("hr.turno.jornada.todas")], ...opcionesTurno] as Array<[string | null, string]>).map(([j, etq]) => (
            <button key={j ?? "todas"} type="button" onClick={() => onTurno(j)} aria-pressed={turno === j}
              className={`h-7 whitespace-nowrap rounded-full px-3 text-xs font-medium transition max-md:hidden ${turno === j ? "bg-foreground/90 text-background shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
              {etq}
            </button>
          ))}
          <span className="mx-0.5 h-4 w-px shrink-0 bg-border max-md:hidden" aria-hidden />
          {filtroBoton}
          {/* En el teléfono la cantidad de turnos y el largo del nombre son variables. */}
          <label className={`relative flex min-h-11 min-w-0 items-center justify-between gap-1 rounded-2xl bg-foreground/[0.07] px-2 text-sm font-medium focus-within:ring-2 focus-within:ring-ring md:hidden ${enPestana ? "col-start-2 row-start-2" : "col-span-2"}`}>
            <span className="min-w-0 break-words py-1 leading-tight" aria-hidden>
              {opcionesTurno.find(([id]) => id === turno)?.[1] ?? t("hr.turno.jornada.todas")}
            </span>
            <ChevronDown className="h-4 w-4 shrink-0" aria-hidden />
            <select value={turno ?? ""} onChange={(e) => onTurno(e.target.value || null)} aria-label={t("hr.turno.turno")}
              className="absolute inset-0 h-full w-full cursor-pointer text-base opacity-0">
              <option value="">{t("hr.turno.todosTurnos")}</option>
              {opcionesTurno.map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}
            </select>
          </label>
        </div>
        {enPestana && controlesDia}
      </div>

      {listo && (
        <>
          {/* LÍNEA 2 · LOS NÚMEROS SON LAS VISTAS (Alvaro, 29/11/2026: «son números, eso es
              un error» tenerlos aparte): cada casilla elige qué gente se ve abajo; la elegida,
              resaltada con una rayita. Mismas cuentas que las pestañas de antes. «Horas» no
              filtra. En el teléfono, de a tres (son nueve). */}
          <div data-con-tono className="mt-5 grid grid-cols-3 overflow-hidden rounded-2xl border border-border/80 dark:border-border/40 sm:grid-cols-9 max-md:mt-3 max-md:!grid-cols-3 [&>*]:border-border/70 dark:[&>*]:border-border/40 max-md:[&>*:nth-child(n+4)]:border-t max-md:[&>*:not(:nth-child(3n+1))]:border-l md:[&>*:not(:first-child)]:border-l">
            {([
              ["todos", String(cuenta("todos") ?? 0), null, "hr.turno.v.todos", null],
              // «Activos ahora» solo cuenta hoy; otro día lleva a hoy.
              ["activos", cuenta("activos") != null ? String(cuenta("activos")) : "—", null, "hr.turno.v.activos", "verde"],
              // CON PROBLEMAS AHORA (01/12/2026, venía del Dashboard): sin cámara o pantalla, o sin internet. Solo hoy.
              ["problemas", cuenta("problemas") != null ? String(cuenta("problemas")) : "—", null, "hr.turno.v.problemas", cuenta("problemas") ? "ambar" : null],
              // Vinieron = marcaron entrada, sobre quienes tenían turno (29/11/2026).
              ["trabajaron", String(numeros.vinieron), `/${numeros.tocaban}`, "hr.turno.num2.vinieron", null],
              ["tarde", String(numeros.tarde), null, "hr.turno.num2.tarde", numeros.tarde ? "ambar" : null],
              ["noVinieron", String(cuenta("noVinieron") ?? numeros.noVino), null, "hr.turno.num2.noVino", numeros.noVino ? "rojo" : null],
              // FUERA DE CÁMARA (07/12/2026): a cuántos no los vio la cámara hoy; al tocarla, solo ellos.
              ["fueraCamara", String(numeros.fueraCamara), null, "hr.turno.num2.fueraCamara", numeros.fueraCamara ? "rojo" : null],
              ["ignoro", String(numeros.ignoraron), null, "hr.turno.num2.ignoraron", numeros.ignoraron ? "rojo" : null],
              // Números humanos (Alvaro, 27/11/2026: «no me hables por 216 h 01»): el % y horas redondas al lado.
              [null, pct != null ? `${pct}%` : "—",
                numeros.horasTurno ? t("hr.turno.num2.horasDe", { a: Math.round(numeros.horas / 60), b: Math.round(numeros.horasTurno / 60) }) : null,
                "hr.turno.num2.horas", null],
            ] as Array<[Filtro | null, string, string | null, TranslationKey, keyof typeof PUNTO | null]>).map(([k, valor, extra, etq, nivel]) => {
              // Mejores y Peores son «Vinieron» con otro orden: esa casilla queda elegida.
              const elegida = !!k && (filtro === k || (k === "trabajaron" && orden));
              const completaEnMovil = k === "fueraCamara" || k === "ignoro";
              return (
                <button
                  key={etq}
                  type="button"
                  disabled={!k}
                  // La casilla elegida, tocada otra vez, vuelve a «Todos».
                  onClick={() => k && onFiltro(elegida && k !== "todos" ? "todos" : k)}
                  aria-pressed={k ? elegida : undefined}
                  title={!k && numeros.conectado != null ? t("hr.turno.horasConectado", { h: Math.round(numeros.conectado / 60) }) : undefined}
                  className={`relative flex min-w-0 flex-col items-center gap-1 px-2 py-2.5 text-center transition disabled:cursor-default max-md:justify-center max-md:px-1 max-md:py-2 ${elegida ? CASILLA_ELEGIDA : CASILLA_LIBRE}`}
                >
                  <span title={t(etq)} className={`flex max-w-full items-center gap-1.5 text-[11px] font-medium max-md:justify-center max-md:gap-1 max-md:text-xs max-md:leading-tight md:truncate ${elegida ? "text-foreground/80" : "text-muted-foreground"}`}>
                    {nivel && <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${PUNTO[nivel]}`} aria-hidden />}
                    {/* El nombre corto hasta pantallas anchas (8 casillas desde el 01/12/2026), y en el
                        teléfono, si no cabe, en dos renglones. */}
                    <span className={`min-w-0 max-md:[overflow-wrap:anywhere] xl:hidden ${completaEnMovil ? "max-md:hidden" : ""}`}>{t(CORTO[etq] ?? etq)}</span>
                    <span className={completaEnMovil ? "min-w-0 max-md:[overflow-wrap:anywhere] md:hidden xl:inline" : "hidden xl:inline"}>{t(etq)}</span>
                  </span>
                  <span className="flex items-baseline gap-1 whitespace-nowrap font-display tabular-nums leading-none max-md:max-w-full max-md:flex-wrap max-md:justify-center max-md:gap-0.5">
                    <span className="text-lg font-semibold text-foreground">{valor}</span>
                    {/* «27 /47» es una fracción: al lado. Las horas, debajo (29/11/2026). */}
                    {extra && k && <span className="text-xs font-normal text-muted-foreground">{extra}</span>}
                  </span>
                  {/* Segundo renglón reservado en todas: etiquetas y valores en línea (29/11/2026). */}
                  <span className="h-4 whitespace-nowrap text-[11px] leading-4 tabular-nums text-muted-foreground max-md:h-auto max-md:whitespace-normal max-md:empty:hidden">{extra && !k ? extra : ""}</span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
