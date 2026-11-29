import { type ReactNode, useEffect, useRef, useState } from "react";
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, ClipboardList, Search, X } from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";
import type { TranslationKey } from "@/lib/i18n";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { sumarDias } from "@/lib/turnoTabla";

// LA CABECERA DE SHIFT, COMPACTA (Alvaro, 28/11/2026: «porfa estética», eligió
// «Compacta, 3 líneas»):
//   1 · el título a la izquierda; a la derecha «‹ Hoy · sáb 28 ›», el calendario y
//       la lupa (se abre al tocarla o con «/»).
//   2 · los cinco números en una sola franja delgada, como la de la ficha de la persona.
//   3 · las vistas como pestañas con su número; a la derecha «Turno ▾» (con el orden
//       Mejores / Peores adentro) y el botón de filtrar.
// Solo presentación: los datos y las cuentas siguen en TurnoTabla.

export type Filtro = "todos" | "activos" | "trabajaron" | "noVinieron" | "mejores" | "peores" | "tarde" | "ignoro";

const VISTAS: Array<[Filtro, TranslationKey]> = [
  // Orden y vista de entrada (Alvaro, 27/11/2026): 1 Activos ahora, 2 Trabajaron, 3 Todos.
  ["activos", "hr.turno.v.activos"], ["trabajaron", "hr.turno.v.trabajaron"], ["todos", "hr.turno.v.todos"], ["noVinieron", "hr.turno.v.noVinieron"],
  ["mejores", "hr.turno.v.mejores"], ["peores", "hr.turno.v.peores"],
];
/** Las pestañas (grupos de gente). Mejores y Peores son un orden: van en el menú del turno. */
const PESTANAS = VISTAS.filter(([k]) => k !== "mejores" && k !== "peores");
const ORDENES = VISTAS.filter(([k]) => k === "mejores" || k === "peores");

export interface NumerosShift {
  vinieron: number; tocaban: number; tarde: number; noVino: number; ignoraron: number;
  /** Minutos trabajados y minutos de turno. */
  horas: number; horasTurno: number;
}

const PUNTO = { ambar: "bg-warning", rojo: "bg-destructive" } as const;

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
  const [menuTurno, setMenuTurno] = useState(false);
  const locale = language === "es" ? "es-CO" : language;
  const fmtDia = (d: string, o: Intl.DateTimeFormatOptions) =>
    new Date(`${d}T12:00:00-05:00`).toLocaleDateString(locale, { timeZone: "America/Bogota", ...o }).replace(/\./g, "");

  // «Hoy · sáb 28», «Ayer · vie 27» o «jue 26» (con el mes si es otro mes).
  const corto = `${fmtDia(dia, { weekday: "short" })} ${fmtDia(dia, { day: "numeric" })}${dia.slice(0, 7) !== hoy.slice(0, 7) ? ` ${fmtDia(dia, { month: "short" })}` : ""}`;
  const etiquetaDia = esHoy ? `${t("hr.turno.hoy")} · ${corto}` : dia === sumarDias(hoy, -1) ? `${t("hr.turno.ayer")} · ${corto}` : corto;

  // LA LUPA: se abre al tocarla o con «/»; Escape la cierra si está vacía.
  const [buscando, setBuscando] = useState(false);
  const caja = useRef<HTMLInputElement>(null);
  const abiertaLupa = buscando || buscar.length > 0;
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      e.preventDefault();
      setBuscando(true);
      requestAnimationFrame(() => caja.current?.focus());
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, []);

  const nombreTurno = turno == null ? t("hr.turno.jornada.todas") : opcionesTurno.find(([id]) => id === turno)?.[1] ?? t("hr.turno.jornada.todas");
  const orden = ORDENES.find(([k]) => k === filtro);
  const pct = numeros.horasTurno ? Math.round((numeros.horas / numeros.horasTurno) * 100) : null;

  const icono = "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition hover:bg-foreground/[0.06] hover:text-foreground";

  return (
    <div className="overflow-hidden rounded-3xl border border-border/50 bg-card/25">
      {/* LÍNEA 1 · título | día, calendario y lupa. En el teléfono, el título solo
          en su renglón y los controles debajo. */}
      <div className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border/60 bg-foreground/[0.04] text-foreground/75">
            <ClipboardList className="h-4 w-4" />
          </span>
          <h2 className="truncate font-display text-base font-bold leading-tight tracking-tight">{t("hr.turno.titulo")}</h2>
        </div>

        <div className="flex min-w-0 items-center gap-1 sm:shrink-0">
          {/* El día: anterior / siguiente (los días que no han pasado no se pueden elegir). */}
          <div className="flex h-8 shrink-0 items-center rounded-full border border-border/50 bg-background/40">
            <button type="button" onClick={() => irA(sumarDias(dia, -1))} aria-label={t("hr.turno.diaAnterior")} title={t("hr.turno.diaAnterior")}
              className="flex h-8 w-7 items-center justify-center rounded-l-full text-muted-foreground transition hover:text-foreground">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span aria-live="polite" className="min-w-[5.5rem] whitespace-nowrap px-1 text-center text-xs font-medium tabular-nums text-foreground first-letter:uppercase">
              {etiquetaDia}
            </span>
            <button type="button" disabled={esHoy} onClick={() => { const d = sumarDias(dia, 1); irA(d > hoy ? hoy : d); }}
              aria-label={t("hr.turno.diaSiguiente")} title={t("hr.turno.diaSiguiente")}
              className="flex h-8 w-7 items-center justify-center rounded-r-full text-muted-foreground transition hover:enabled:text-foreground disabled:opacity-30">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          {!esHoy && (
            <button type="button" onClick={() => irA(hoy)} title={t("hr.turno.irHoy")}
              className="h-8 shrink-0 rounded-full px-2.5 text-xs font-medium text-primary transition hover:bg-foreground/[0.06]">
              {t("hr.turno.hoy")}
            </button>
          )}
          <Popover open={calAbierto} onOpenChange={setCalAbierto}>
            <PopoverTrigger asChild>
              <button type="button" aria-label={t("hr.turno.elegirDia")} title={t("hr.turno.elegirDia")} className={icono}>
                <CalendarDays className="h-4 w-4" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-auto p-0">
              <Calendar
                mode="single"
                selected={new Date(`${dia}T12:00:00`)}
                disabled={(d) => d > new Date(`${hoy}T23:59:59`)}
                onSelect={(d) => {
                  if (!d) return;
                  const s = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
                  irA(s);
                  setCalAbierto(false);
                }}
                initialFocus
              />
            </PopoverContent>
          </Popover>

          {/* LA LUPA, que se abre en el buscador. */}
          {abiertaLupa ? (
            <div className="relative min-w-0 flex-1 sm:w-52 sm:flex-none">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                ref={caja}
                autoFocus
                value={buscar}
                onChange={(e) => onBuscar(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Escape") { if (buscar) onBuscar(""); else { setBuscando(false); e.currentTarget.blur(); } } }}
                onBlur={() => { if (!buscar) setBuscando(false); }}
                placeholder={t("hr.turno.buscar")}
                aria-label={t("hr.donde.buscar")}
                className="h-8 w-full rounded-full border border-border/50 bg-background/40 pl-8 pr-8 text-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              {buscar && (
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { onBuscar(""); caja.current?.focus(); }} aria-label={t("hr.donde.verTodos")}
                  className="absolute right-1 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-foreground/10">
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          ) : (
            <button type="button" onClick={() => setBuscando(true)} aria-label={t("hr.turno.abrirBuscar")} title={t("hr.turno.abrirBuscar")}
              className={`${icono} ml-auto sm:ml-0`}>
              <Search className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {listo && (
        <>
          {/* LÍNEA 2 · LOS NÚMEROS DEL DÍA, una franja delgada (como la de la ficha de la
              persona). Cada uno filtra la tabla. En el teléfono, de a tres. */}
          <div className="grid grid-cols-3 border-t border-border/40 sm:grid-cols-5 [&>*]:border-border/40 max-sm:[&>*:nth-child(n+4)]:border-t max-sm:[&>*:not(:nth-child(3n+1))]:border-l sm:[&>*:not(:first-child)]:border-l">
            {([
              ["trabajaron", String(numeros.vinieron), `/${numeros.tocaban}`, "hr.turno.num2.vinieron", null],
              ["tarde", String(numeros.tarde), null, "hr.turno.num2.tarde", numeros.tarde ? "ambar" : null],
              ["noVinieron", String(numeros.noVino), null, "hr.turno.num2.noVino", numeros.noVino ? "rojo" : null],
              ["ignoro", String(numeros.ignoraron), null, "hr.turno.num2.ignoraron", numeros.ignoraron ? "rojo" : null],
              // Números humanos (Alvaro, 27/11/2026: «no me hables por 216 h 01»): el % y horas redondas al lado.
              [null, pct != null ? `${pct}%` : "—",
                numeros.horasTurno ? t("hr.turno.num2.horasDe", { a: Math.round(numeros.horas / 60), b: Math.round(numeros.horasTurno / 60) }) : null,
                "hr.turno.num2.horas", null],
            ] as Array<[Filtro | null, string, string | null, TranslationKey, keyof typeof PUNTO | null]>).map(([k, valor, extra, etq, nivel]) => (
              <button
                key={etq}
                type="button"
                disabled={!k}
                onClick={() => k && onFiltro(filtro === k ? "todos" : k)}
                aria-pressed={k ? filtro === k : undefined}
                className={`flex min-w-0 flex-col items-center gap-1 px-2 py-2.5 text-center transition disabled:cursor-default ${!k ? "max-sm:col-span-2" : ""} ${k && filtro === k ? "bg-primary/10" : "hover:enabled:bg-foreground/[0.04]"}`}
              >
                <span title={t(etq)} className="flex max-w-full items-center gap-1.5 truncate text-[11px] font-medium text-muted-foreground">
                  {nivel && <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${PUNTO[nivel]}`} aria-hidden />}
                  {/* En el teléfono «Ignoraron avisos» no cabe de a tres: «Avisos». */}
                  {k === "ignoro" ? <><span className="sm:hidden">{t("hr.turno.num2.ignoraronCorto")}</span><span className="hidden sm:inline">{t(etq)}</span></> : t(etq)}
                </span>
                <span className="flex items-baseline gap-1 whitespace-nowrap font-display tabular-nums leading-none">
                  <span className="text-lg font-semibold text-foreground">{valor}</span>
                  {extra && <span className="text-xs font-normal text-muted-foreground">{extra}</span>}
                </span>
              </button>
            ))}
          </div>

          {/* LÍNEA 3 · las vistas como pestañas (en el teléfono se deslizan de lado, sin
              barra) y, al final, el turno y el filtro. */}
          <div className="flex items-center gap-2 border-t border-border/40 pl-2 pr-2.5">
            <div className="scrollbar-hide flex min-w-0 flex-1 items-stretch overflow-x-auto max-sm:[mask-image:linear-gradient(to_right,black_80%,transparent)]" role="group" aria-label={t("hr.turno.titulo")}>
              {PESTANAS.map(([k, etq]) => {
                const n = cuenta(k);
                const activa = filtro === k;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => onFiltro(k)}
                    aria-pressed={activa}
                    className={`flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 text-xs font-medium transition ${activa ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}
                  >
                    {t(etq)}
                    {n != null && (
                      <span className={`flex items-center gap-1 tabular-nums ${activa ? "text-foreground/80" : "text-foreground/60"}`}>
                        {k === "activos" && <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden />}
                        {n}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* EL TURNO (antes una fila de botones AM · PM · Madrugada) y el orden. */}
            <Popover open={menuTurno} onOpenChange={setMenuTurno}>
              <PopoverTrigger asChild>
                <button type="button" aria-label={`${t("hr.turno.turno")}: ${nombreTurno}`}
                  className={`flex h-8 shrink-0 items-center gap-1 rounded-full border px-3 text-xs font-medium transition ${turno != null || orden ? "border-border/70 bg-foreground/[0.06] text-foreground" : "border-border/50 bg-background/40 text-muted-foreground hover:text-foreground"}`}>
                  <span className="hidden text-muted-foreground sm:inline">{t("hr.turno.turno")}:</span>
                  <span className="max-w-[7rem] truncate">{nombreTurno}</span>
                  {orden && <span className="text-muted-foreground">· {t(orden[1])}</span>}
                  <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-60 rounded-2xl p-1.5">
                <p className="px-2 pb-1 pt-1.5 text-xs text-muted-foreground">{t("hr.turno.turno")}</p>
                <div role="group" aria-label={t("hr.turno.turno")}>
                  {([[null, t("hr.turno.jornada.todas")], ...opcionesTurno] as Array<[string | null, string]>).map(([j, etq]) => (
                    <button key={j ?? "todas"} type="button" onClick={() => { onTurno(j); setMenuTurno(false); }} aria-pressed={turno === j}
                      className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm text-foreground hover:bg-foreground/[0.05]">
                      <span className="min-w-0 flex-1 truncate">{etq}</span>
                      {turno === j && <Check className="h-3.5 w-3.5 text-primary" />}
                    </button>
                  ))}
                </div>
                <div className="my-1 h-px bg-border/50" />
                <p className="px-2 pb-1 pt-1.5 text-xs text-muted-foreground">{t("hr.turno.ordenar")}</p>
                {([[null, "hr.turno.orden.atencion"], ...ORDENES] as Array<[Filtro | null, TranslationKey]>).map(([k, etq]) => {
                  const marcado = k ? filtro === k : !orden;
                  return (
                    <button key={k ?? "atencion"} type="button" aria-pressed={marcado}
                      onClick={() => { onFiltro(k ?? (orden ? "trabajaron" : filtro)); setMenuTurno(false); }}
                      className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm text-foreground hover:bg-foreground/[0.05]">
                      <span className="min-w-0 flex-1 truncate">{t(etq)}</span>
                      {marcado && <Check className="h-3.5 w-3.5 text-primary" />}
                    </button>
                  );
                })}
              </PopoverContent>
            </Popover>
            {filtroBoton}
          </div>
        </>
      )}
    </div>
  );
}
