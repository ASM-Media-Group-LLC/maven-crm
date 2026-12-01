import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { format } from "date-fns";
import { Loader2, Scale } from "lucide-react";
import { CARGANDO, CabezaBloque, FalloArgos, FranjaNumeros, MarcoArgos, Pildora, VacioArgos } from "@/components/hr/PiezasArgos";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/hooks/useLanguage";
import { useFormato } from "@/hooks/useFormato";
import { useCasosDelDia, useDiasConCasos, useFuncionesCasos } from "@/hooks/useCasosArgos";
import { CasoTarjeta } from "@/components/hr/CasoTarjeta";
import { ReporteRrhhVista } from "@/components/hr/ReporteRrhh";
import { type CasoArgos, conPendientes, fechaDeDia, hoyBogota, terminado } from "@/lib/casosArgos";
import type { TranslationKey } from "@/lib/i18n";

// Pestaña «Revisión» de Argos (19/11/2026): RR. HH. juzga un caso por persona
// y día. Arriba el día (con cuántos faltan), Casos | Reporte y el filtro.
// El día, la vista y el filtro viven en la URL para volver donde estabas.

type Filtro = "pendientes" | "cometio" | "no_cometio" | "justificado" | "todos";
const FILTROS: Array<{ k: Filtro; etiqueta: TranslationKey }> = [
  { k: "pendientes", etiqueta: "hr.casos.f.pendientes" },
  { k: "cometio", etiqueta: "hr.casos.f.cometio" },
  { k: "no_cometio", etiqueta: "hr.casos.f.noCometio" },
  { k: "justificado", etiqueta: "hr.casos.f.justificado" },
  { k: "todos", etiqueta: "hr.casos.f.todos" },
];

function pasaFiltro(c: CasoArgos, f: Filtro): boolean {
  if (f === "todos") return true;
  if (f === "pendientes") return !c.veredicto;
  return c.veredicto === f;
}

export function Segmentado<T extends string>({ valor, opciones, onCambio }: {
  valor: T; opciones: Array<{ k: T; texto: string }>; onCambio: (k: T) => void;
}) {
  return (
    // La misma píldora de Shift (29/11/2026: «todo como Shift»).
    <Pildora valor={valor} onCambio={onCambio} fichas={opciones.map((o) => ({ k: o.k, etq: o.texto }))} />
  );
}

export function RevisionCasos() {
  const { t } = useLanguage();
  const f = useFormato();
  const [sp, setSp] = useSearchParams();
  const funciones = useFuncionesCasos();
  const dias = useDiasConCasos();
  const hoy = hoyBogota();

  const fijar = (k: string, v: string | null) => setSp((prev) => {
    const n = new URLSearchParams(prev);
    if (v === null) n.delete(k); else n.set(k, v);
    return n;
  }, { replace: true });

  // Día por defecto: el más reciente que ya terminó con pendientes; si no, el más reciente.
  const diaDefecto = useMemo(() => {
    const lista = dias.data ?? [];
    return lista.find((d) => terminado(d.dia, hoy) && conPendientes(d))?.dia ?? lista.find((d) => terminado(d.dia, hoy))?.dia ?? lista[0]?.dia ?? null;
  }, [dias.data, hoy]);
  const dia = sp.get("dia") || diaDefecto;
  const vista = (sp.get("vista") === "reporte" ? "reporte" : "casos") as "casos" | "reporte";
  const filtro = (FILTROS.find((x) => x.k === sp.get("f"))?.k ?? "pendientes") as Filtro;
  const casos = useCasosDelDia(vista === "casos" ? dia : null);

  const etiquetaDia = (d: string) => d === hoy ? t("hr.casos.hoy") : format(fechaDeDia(d), "EEE d MMM", { locale: f.fechas });
  const lista = (casos.data ?? []).filter((c) => pasaFiltro(c, filtro));
  const total = casos.data?.length ?? 0;
  const hechos = (casos.data ?? []).filter((c) => c.veredicto).length;
  const pct = total > 0 ? Math.round((hechos / total) * 100) : 0;
  const mostrarAvance = total !== 0 && !!dia && terminado(dia, hoy);
  const puedeReporte = !!funciones.data && (funciones.data.dueno || funciones.data.reporte || funciones.data.jefe);

  const cuenta = (k: Filtro) => (casos.data ?? []).filter((c) => pasaFiltro(c, k)).length;
  const PUNTO_FILTRO: Partial<Record<Filtro, string>> = { pendientes: "bg-warning", cometio: "bg-destructive", no_cometio: "bg-success", justificado: "bg-warning" };

  if (dias.isError) {
    return <FalloArgos texto={t("hr.casos.errorCargar")} boton={t("hr.casos.reintentar")} onReintentar={() => void dias.refetch()} />;
  }
  if (dias.isLoading) {
    return <div className={CARGANDO}><Loader2 className="h-6 w-6 animate-spin" /></div>;
  }
  if ((dias.data ?? []).length === 0) {
    return (
      <MarcoArgos>
        <CabezaBloque repiteLaPestana icono={<Scale />} titulo={t("hr.monia.tab.revision")} />
        <div className="flex flex-col items-center gap-2 rounded-card border border-dashed border-border/50 p-8 text-center">
          <p className="text-sm font-semibold text-foreground">{t("hr.casos.vacioTitulo")}</p>
          <p className="max-w-md text-sm text-muted-foreground">{t("hr.casos.vacioSub")}</p>
        </div>
      </MarcoArgos>
    );
  }

  return (
    <MarcoArgos>
      <CabezaBloque repiteLaPestana
        icono={<Scale />}
        titulo={t("hr.monia.tab.revision")}
        sub={dia ? <span className="first-letter:uppercase">{format(fechaDeDia(dia), "EEEE d MMMM", { locale: f.fechas })}</span> : null}
        derecha={puedeReporte ? (
          <Segmentado valor={vista} onCambio={(k) => fijar("vista", k === "casos" ? null : k)}
            opciones={[{ k: "casos", texto: t("hr.casos.vistaCasos") }, { k: "reporte", texto: t("hr.casos.vistaReporte") }]} />
        ) : undefined}
      />

      {/* LOS DÍAS, en una franja de casillas finas como los números de Shift: el día
          arriba, pequeño, y debajo cuántos faltan. Se desliza de lado en el teléfono. */}
      <div className="-mx-1 overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div role="group" aria-label={t("hr.monia.tab.revision")} className="inline-flex min-w-full overflow-hidden rounded-card border border-border/80 dark:border-border/40 [&>*:not(:first-child)]:border-l [&>*]:border-border/70 dark:[&>*]:border-border/40">
          {(dias.data ?? []).slice(0, 14).map((d) => {
            const activo = d.dia === dia;
            const sub = !terminado(d.dia, hoy) ? t("hr.casos.nCasosEnCurso", { n: d.total })
              : conPendientes(d) ? t("hr.casos.nPendientes", { n: d.pendientes }) : t("hr.casos.todoRevisado");
            return (
              <button key={d.dia} type="button" onClick={() => fijar("dia", d.dia)} aria-pressed={activo}
                className={`relative flex min-w-[7.5rem] flex-1 shrink-0 flex-col items-center gap-1 px-3 py-2.5 text-center transition ${activo ? "bg-foreground/[0.06] after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full after:bg-primary" : "hover:bg-foreground/[0.03]"}`}>
                <span className={`flex items-center gap-1.5 whitespace-nowrap text-[11px] font-medium first-letter:uppercase ${activo ? "text-foreground/80" : "text-muted-foreground"}`}>
                  {terminado(d.dia, hoy) && conPendientes(d) && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-warning" aria-hidden />}
                  {etiquetaDia(d.dia)}
                </span>
                <span className="whitespace-nowrap text-xs tabular-nums text-foreground/85">{sub}</span>
              </button>
            );
          })}
        </div>
      </div>

      {vista === "reporte" && dia ? <ReporteRrhhVista dia={dia} /> : (
        <>
          {/* LOS NÚMEROS SON LOS FILTROS (como en Shift): cuántos hay en cada veredicto y
              cuánto va revisado. Tocar una casilla filtra; la elegida lleva la rayita. */}
          {casos.data && total > 0 && (
            <FranjaNumeros casillas={[
              ...FILTROS.map((x) => ({
                k: x.k, etq: t(x.etiqueta), valor: String(cuenta(x.k)),
                punto: x.k !== "todos" && cuenta(x.k) > 0 ? PUNTO_FILTRO[x.k] ?? null : null,
                elegida: filtro === x.k,
                onClick: () => fijar("f", x.k === "pendientes" ? null : x.k),
              })),
              ...(mostrarAvance ? [{ k: "avance", etq: t("hr.casos.revisado"), valor: `${pct}%`, sub: t("hr.casos.avance", { a: hechos, b: total }) }] : []),
            ]} />
          )}

          {casos.isError ? (
            <FalloArgos texto={t("hr.casos.errorCargar")} boton={t("hr.casos.reintentar")} onReintentar={() => void casos.refetch()} />
          ) : casos.isLoading ? (
            <div className={CARGANDO}><Loader2 className="h-6 w-6 animate-spin" /></div>
          ) : lista.length === 0 ? (
            <VacioArgos>{filtro === "pendientes" && total > 0 ? t("hr.casos.nadaPendiente") : t("hr.casos.nadaEnFiltro")}</VacioArgos>
          ) : (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {lista.map((c) => <CasoTarjeta key={c.id} caso={c} />)}
            </div>
          )}
        </>
      )}
    </MarcoArgos>
  );
}

/** Solo los casos pendientes de días que ya terminaron (para el cartel). */
export function CasosPendientes() {
  const { t } = useLanguage();
  const f = useFormato();
  const dias = useDiasConCasos();
  const hoy = hoyBogota();
  const pendientesPorDia = (dias.data ?? []).filter((d) => terminado(d.dia, hoy) && conPendientes(d)).sort((a, b) => a.dia.localeCompare(b.dia));
  if (dias.isLoading) return <div className="flex justify-center p-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  if (dias.isError) {
    return (
      <div className="flex flex-col items-center gap-3 p-6 text-center">
        <p className="text-sm text-muted-foreground">{t("hr.casos.errorCargar")}</p>
        <Button variant="outline" size="sm" className="rounded-full" onClick={() => void dias.refetch()}>{t("hr.casos.reintentar")}</Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      {pendientesPorDia.map((d) => (
        <section key={d.dia} className="flex flex-col gap-3">
          <h3 className="text-sm font-semibold capitalize text-foreground">
            {format(fechaDeDia(d.dia), "EEEE d MMMM", { locale: f.fechas })} · <span className="font-normal text-muted-foreground">{t("hr.casos.nPendientes", { n: d.pendientes })}</span>
          </h3>
          <PendientesDelDia dia={d.dia} />
        </section>
      ))}
    </div>
  );
}

function PendientesDelDia({ dia }: { dia: string }) {
  const { t } = useLanguage();
  const q = useCasosDelDia(dia);
  if (q.isLoading) return <div className="flex justify-center p-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  if (q.isError) return <p className="text-sm text-muted-foreground">{t("hr.casos.errorCargar")}</p>;
  const lista = (q.data ?? []).filter((c) => !c.veredicto && c.puede_juzgar);
  return (
    <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
      {lista.map((c) => <CasoTarjeta key={c.id} caso={c} />)}
    </div>
  );
}
