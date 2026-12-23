import type { ReactNode } from "react";
import { Check, SlidersHorizontal, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import { useLanguage } from "@/hooks/useLanguage";
import type { TranslationKey } from "@/lib/i18n";
import { SITUACIONES, type Situacion } from "@/lib/turnoTabla";
import type { TipoHorario } from "@/lib/tipoHorario";

// EL FILTRO DE SHIFT (Alvaro, 28/11/2026, preguntas y respuestas): un botón
// «Filtrar» que abre una lista: situación de ahora (solo hoy), área y posición.
// Se pueden marcar varias; dentro de un grupo suma (Chatter O Supervisor), entre
// grupos se cruza (Chat Y en comida). Quien tiene dos posiciones sale en las dos.
// 29/11/2026 (Alvaro: «mejoró»): el orden (Mejores / Peores) vive aquí, todo son
// fichas que se aplican al tocarlas, sin botón «Aplicar», y en el teléfono se abre
// desde abajo. El número del botón cuenta los filtros puestos (y el orden, si no es
// el de siempre).

export interface FiltrosShift { situaciones: Situacion[]; areas: string[]; posiciones: string[]; tipos?: TipoHorario[] }
export const SIN_FILTROS: FiltrosShift = { situaciones: [], areas: [], posiciones: [], tipos: [] };
export const cuantosFiltros = (f: FiltrosShift) => f.situaciones.length + f.areas.length + f.posiciones.length + (f.tipos?.length ?? 0);

export interface OpcionFiltro { id: string; nombre: string; n: number }
/** El orden de la lista: el de siempre (lo que hay que mirar primero), mejores o peores. */
export type OrdenShift = "atencion" | "mejores" | "peores";

export const ETIQUETA_SIT: Record<Situacion, TranslationKey> = {
  trabajando: "hr.filtro.sit.trabajando",
  comida: "hr.filtro.sit.comida",
  bano: "hr.filtro.sit.bano",
  sinCamPant: "hr.filtro.sit.sinCamPant",
  sinInternet: "hr.filtro.sit.sinInternet",
  desconectado: "hr.filtro.sit.desconectado",
  yaSalio: "hr.filtro.sit.yaSalio",
};
export const PUNTO_SIT: Record<Situacion, string> = {
  trabajando: "bg-success",
  comida: "bg-primary",
  bano: "bg-violet-500",
  sinCamPant: "bg-warning",
  sinInternet: "bg-destructive",
  desconectado: "bg-muted-foreground/50",
  yaSalio: "bg-muted-foreground/30",
};
const ORDENES: Array<[OrdenShift, TranslationKey]> = [
  ["atencion", "hr.turno.orden.atencion"], ["mejores", "hr.turno.v.mejores"], ["peores", "hr.turno.v.peores"],
];
const TIPOS: Array<[TipoHorario, TranslationKey]> = [
  ["fijo", "hr.flex.tipo.fijo"], ["opciones", "hr.flex.tipo.opciones"], ["libre", "hr.flex.tipo.libre"],
];

function alternar<T>(xs: T[], x: T): T[] {
  return xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x];
}

function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 px-4 py-3">
      <p className="text-xs text-muted-foreground">{titulo}</p>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

/** Una ficha que se prende y se apaga. */
function Ficha({ activa, onClick, children, n, rol = "checkbox" }: { activa: boolean; onClick: () => void; children: ReactNode; n?: number; rol?: "checkbox" | "radio" }) {
  return (
    <button type="button" role={rol} aria-checked={activa} onClick={onClick}
      className={`flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition max-md:h-auto max-md:min-h-11 max-md:max-w-full max-md:py-1 max-md:text-sm max-md:[overflow-wrap:anywhere] ${activa ? "border-primary/50 bg-primary/15 text-foreground" : "border-border/50 text-muted-foreground hover:border-border hover:text-foreground"}`}>
      {activa && rol === "radio" && <Check className="h-3 w-3 text-primary" />}
      {children}
      {n != null && <span className={`tabular-nums ${activa ? "text-foreground/70" : "text-muted-foreground/70"}`}>{n}</span>}
    </button>
  );
}

export function FiltroShift({
  valor, onCambio, esHoy, situacionesN, areas, posiciones, tiposN, orden = "atencion", onOrden, pegado = false,
}: {
  valor: FiltrosShift;
  onCambio: (f: FiltrosShift) => void;
  esHoy: boolean;
  situacionesN: Record<Situacion, number>;
  areas: OpcionFiltro[];
  posiciones: OpcionFiltro[];
  /** Cuántos hay de cada tipo de horario (sin esto, no sale la sección). */
  tiposN?: Partial<Record<TipoHorario, number>>;
  orden?: OrdenShift;
  onOrden?: (o: OrdenShift) => void;
  /** Pegado a la píldora de los turnos (29/11/2026): sin borde propio. */
  pegado?: boolean;
}) {
  const { t } = useLanguage();
  const movil = useIsMobile();
  const tipos = valor.tipos ?? [];
  const n = cuantosFiltros(valor) + (orden !== "atencion" ? 1 : 0);
  const conTipos = !!tiposN && TIPOS.filter(([k]) => (tiposN[k] ?? 0) > 0).length > 1;

  const boton = (
    <button type="button"
      // En el teléfono queda junto a la búsqueda y siempre muestra su nombre.
      className={pegado
        ? `flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition max-md:h-auto max-md:min-h-11 max-md:min-w-0 max-md:flex-wrap max-md:justify-center max-md:gap-1 max-md:rounded-2xl max-md:bg-foreground/[0.07] max-md:px-1 max-md:[overflow-wrap:anywhere] md:px-3 ${n ? "text-foreground" : "text-muted-foreground hover:text-foreground"}`
        : `flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition sm:px-3 ${n ? "border-primary/40 bg-primary/10 text-foreground" : "border-border/50 text-muted-foreground hover:text-foreground"}`}
      aria-label={t("hr.filtro.boton")} title={t("hr.filtro.boton")}>
      <SlidersHorizontal className={n && pegado ? "h-3.5 w-3.5 max-md:hidden" : "h-3.5 w-3.5"} />
      <span className={pegado ? "min-w-0" : "hidden sm:inline"}>{t("hr.filtro.boton")}</span>
      {n > 0 && <span className="rounded-full bg-primary px-1.5 text-[10px] tabular-nums text-primary-foreground">{n}</span>}
    </button>
  );

  const cuerpo = (
    <div className="flex flex-col divide-y divide-border/40 max-md:min-h-0 max-md:overflow-y-auto max-md:overscroll-contain">
      {onOrden && (
        <Seccion titulo={t("hr.filtro.ordenar")}>
          {ORDENES.map(([k, etq]) => (
            <Ficha key={k} rol="radio" activa={orden === k} onClick={() => onOrden(k)}>{t(etq)}</Ficha>
          ))}
        </Seccion>
      )}
      {esHoy && (
        <Seccion titulo={t("hr.filtro.situacionAhora")}>
          {SITUACIONES.map((s) => (
            <Ficha key={s} activa={valor.situaciones.includes(s)} n={situacionesN[s]}
              onClick={() => onCambio({ ...valor, situaciones: alternar(valor.situaciones, s) })}>
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${PUNTO_SIT[s]}`} aria-hidden />
              {t(ETIQUETA_SIT[s])}
            </Ficha>
          ))}
        </Seccion>
      )}
      <Seccion titulo={t("hr.filtro.area")}>
        {areas.length === 0 && <p className="text-xs text-muted-foreground/80">{t("hr.filtro.sinAreas")}</p>}
        {areas.map((a) => (
          <Ficha key={a.id} activa={valor.areas.includes(a.id)} n={a.n}
            onClick={() => onCambio({ ...valor, areas: alternar(valor.areas, a.id) })}>{a.nombre}</Ficha>
        ))}
      </Seccion>
      <Seccion titulo={t("hr.filtro.posicion")}>
        {posiciones.length === 0 && <p className="text-xs text-muted-foreground/80">{t("hr.filtro.sinPosiciones")}</p>}
        {posiciones.map((p) => (
          <Ficha key={p.id} activa={valor.posiciones.includes(p.id)} n={p.n}
            onClick={() => onCambio({ ...valor, posiciones: alternar(valor.posiciones, p.id) })}>{p.nombre}</Ficha>
        ))}
      </Seccion>
      {conTipos && (
        <Seccion titulo={t("hr.filtro.tipoHorario")}>
          {TIPOS.filter(([k]) => (tiposN?.[k] ?? 0) > 0).map(([k, etq]) => (
            <Ficha key={k} activa={tipos.includes(k)} n={tiposN?.[k]}
              onClick={() => onCambio({ ...valor, tipos: alternar(tipos, k) })}>{t(etq)}</Ficha>
          ))}
        </Seccion>
      )}
      {/* Pie: cuántos hay puestos y «Quitar filtros». Todo se aplica al tocarlo. */}
      <div className="flex items-center justify-between px-4 py-2.5 max-md:sticky max-md:bottom-0 max-md:gap-2 max-md:bg-card max-md:py-1">
        <span className="text-xs text-muted-foreground">{n ? t("hr.filtro.activos", { n }) : t("hr.filtro.ninguno")}</span>
        <button type="button" disabled={!n}
          onClick={() => { onCambio(SIN_FILTROS); onOrden?.("atencion"); }}
          className="flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium text-primary transition hover:bg-primary/10 disabled:pointer-events-none disabled:opacity-40 max-md:min-h-11 max-md:text-sm">
          <X className="h-3 w-3" />{t("hr.filtro.limpiar")}
        </button>
      </div>
    </div>
  );

  // En el teléfono, una hoja que sube desde abajo.
  if (movil) {
    return (
      <Sheet>
        <SheetTrigger asChild>{boton}</SheetTrigger>
        <SheetContent side="bottom" className="flex max-h-[85dvh] flex-col gap-0 rounded-t-3xl p-0 pb-[env(safe-area-inset-bottom)] [&>button]:right-1 [&>button]:top-1 [&>button]:grid [&>button]:h-11 [&>button]:w-11 [&>button]:place-items-center">
          <SheetTitle className="shrink-0 border-b pl-4 pr-12 py-3.5 text-base font-semibold">{t("hr.filtro.titulo")}</SheetTitle>
          {cuerpo}
        </SheetContent>
      </Sheet>
    );
  }
  return (
    <Popover>
      <PopoverTrigger asChild>{boton}</PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} className="max-h-[75vh] w-[22rem] overflow-y-auto rounded-2xl p-0">
        <p className="px-4 pb-0 pt-3.5 text-sm font-semibold text-foreground">{t("hr.filtro.titulo")}</p>
        {cuerpo}
      </PopoverContent>
    </Popover>
  );
}
