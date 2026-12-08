// Banco de pruebas: la cabecera compacta de Argos → Shift (28/11/2026, «porfa estética»).
// /harness.html?ver=shift[&dia=2026-11-27][&tema=claro]
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AvanceFila, COLOR_FRANJA, colorDeParte, GrupoShift, LEYENDA_FRANJA, LeyendaColores, PASTILLA } from "@/components/hr/PiezasShift";
import { useLanguage } from "@/hooks/useLanguage";
import { CabezaShift, type Filtro } from "@/components/hr/CabezaShift";
import { FiltroShift, SIN_FILTROS, type FiltrosShift } from "@/components/hr/FiltroShift";
import { hoyEnBogota } from "@/hooks/useHoyDelEquipo";

const GRUPOS: Array<{ nombre: string; horas: string; n: number; activos: number; horasPct: number; a: number; b: number; filas: Array<[string, string, number, string, number]> }> = [
  { nombre: "AM", horas: "8:00 AM – 4:00 PM", n: 22, activos: 5, horasPct: 51, a: 90, b: 176, filas: [
    ["Alexandra Giraldo", "AM · 8:00 AM – 4:00 PM", 0.94, "8", 8], ["Breyner Garzon", "AM · 8:00 AM – 4:00 PM", 0.28, "3", 10], ["Daniel Ospina", "8:00 AM – 4:00 PM", 0.62, "5", 8],
  ] },
  { nombre: "PM", horas: "4:00 PM – 12:00 AM", n: 9, activos: 6, horasPct: 43, a: 31, b: 72, filas: [
    ["Thianny Mosquera", "PM · 4:00 PM – 12:00 AM", 0.88, "7", 8], ["Gian Estarita", "PM · 4:00 PM – 12:00 AM", 0.66, "5", 8],
  ] },
];

const ESTADOS: Array<{ nombre: string; sub: string; chip?: string; parte?: number; tono: string; arriba: string; abajo?: string; sinMarcar?: boolean; revisar?: boolean; gris?: boolean; m?: [number, number, number] }> = [
  { nombre: "Alexandra Giraldo", sub: "8:00 AM – 4:00 PM", chip: "AM", parte: 0.94, tono: "", arriba: "94%", abajo: "8 of 8 h", m: [97, 99, 88] },
  { nombre: "Vanessa Giraldo Castañeda", sub: "4:00 PM – 12:00 AM", chip: "PM", tono: PASTILLA.neutro, arriba: "Connected", abajo: "2 h", sinMarcar: true, revisar: true, m: [82, 64, 71] },
  { nombre: "Breyner Garzon", sub: "8:00 AM – 4:00 PM", chip: "AM", parte: 0.28, tono: "", arriba: "28%", abajo: "3 of 10 h", m: [55, 91, 40] },
  { nombre: "Valentina Restrepo Arango", sub: "10:00 AM – 6:00 PM", tono: PASTILLA.neutro, arriba: "Starts", abajo: "10:00 AM" },
  { nombre: "Daniel Ospina", sub: "8:00 AM – 4:00 PM", tono: PASTILLA.aviso, arriba: "No-show", abajo: "due 8:00 AM" },
  { nombre: "Monica Duque", sub: "Day off marked", tono: PASTILLA.neutro, arriba: "Day off" },
  { nombre: "Alvaro René", sub: "Doesn't clock in", parte: 0.62, tono: "", arriba: "62%", abajo: "5 of 8 h", gris: true, m: [100, 100, 93] },
];

const CUENTAS: Partial<Record<Filtro, number>> = { activos: 6, trabajaron: 6, todos: 12, noVinieron: 6 };

export default function BancoShift({ diaInicial }: { diaInicial: string | null }) {
  const hoy = hoyEnBogota();
  const [dia, setDia] = useState(diaInicial ?? hoy);
  const [buscar, setBuscar] = useState("");
  const { t } = useLanguage();
  const [filtro, setFiltro] = useState<Filtro>("activos");
  // ?metrica=pantalla|camara|atencion arranca con esa calidad elegida (para las fotos).
  const [metrica, setMetrica] = useState<0 | 1 | 2 | null>(() => {
    const m = new URLSearchParams(window.location.search).get("metrica");
    return m === "pantalla" ? 0 : m === "camara" ? 1 : m === "atencion" ? 2 : null;
  });
  const corto = ["hr.turno.g.corto.pantalla", "hr.turno.g.corto.camara", "hr.turno.g.corto.atencion"] as const;
  const ayudaFila = ["hr.turno.g.filaPantalla", "hr.turno.g.filaCamara", "hr.turno.g.filaAtencion"] as const;
  const filas = metrica == null ? ESTADOS : [...ESTADOS].sort((a, b) => (a.m ? a.m[metrica] : 999) - (b.m ? b.m[metrica] : 999));
  const elegir = (i: 0 | 1 | 2) => ({ elegida: metrica === i, onClick: () => setMetrica((m) => (m === i ? null : i)) });
  const [turno, setTurno] = useState<string | null>("pm");
  const [filtros, setFiltros] = useState<FiltrosShift>({ ...SIN_FILTROS, posiciones: ["chat"] });
  return (
    <TooltipProvider>
    <div className="min-h-screen bg-background p-3 text-foreground sm:p-6">
      <section className="vidrio sube p-4 lg:p-5">
        <div className="v-cont flex flex-col gap-4">
          <CabezaShift
            dia={dia} hoy={hoy} irA={setDia} buscar={buscar} onBuscar={setBuscar} listo
            numeros={{ vinieron: 6, tocaban: 12, tarde: 0, noVino: 6, ignoraron: 0, fueraCamara: 2, horas: 41 * 60, horasTurno: 96 * 60 }}
            filtro={filtro} onFiltro={(k) => { setFiltro(k); setMetrica(null); }} cuenta={(k) => CUENTAS[k] ?? null}
            turno={turno} opcionesTurno={[["am", "AM"], ["pm", "PM"], ["madrugada", "Madrugada"]]} onTurno={setTurno}
            filtroBoton={<FiltroShift pegado valor={filtros} onCambio={setFiltros} esHoy={dia === hoy}
              situacionesN={{ trabajando: 4, comida: 1, bano: 0, sinCamPant: 1, sinInternet: 0, desconectado: 0, yaSalio: 0 }}
              areas={[{ id: "chat", nombre: "Chat", n: 10 }, { id: "rrhh", nombre: "RR. HH.", n: 2 }]}
              posiciones={[{ id: "chat", nombre: "Chatter", n: 9 }, { id: "sup", nombre: "Supervisor", n: 3 }]}
              tiposN={{ fijo: 3, opciones: 9 }}
              orden={filtro === "mejores" || filtro === "peores" ? filtro : "atencion"}
              onOrden={(o) => setFiltro(o === "atencion" ? "trabajaron" : o)} />}
          />
          {/* Debajo, las piezas reales de la tabla (tarjeta de grupo, leyenda y el avance de
              cada fila) con filas de mentira. */}
          <div className="mt-3">
            <GrupoShift titulo={<span className="text-xs text-muted-foreground">Shift quality</span>}
              cifras={[
                { etq: "hr.turno.g.pantalla", valor: 100, ayuda: "Of connected time.", ...elegir(0) },
                { etq: "hr.turno.g.camara", valor: 99, ayuda: "Of connected time.", ...elegir(1) },
                { etq: "hr.turno.g.atencion", valor: 76, alerta: true, ayuda: "Of screens reviewed.", ...elegir(2) },
              ]}
              leyenda={
                <div className="flex justify-end pt-3">
                  <LeyendaColores items={LEYENDA_FRANJA.map((x) => ({ color: x.color, etq: t(x.etq), raya: x.raya }))} />
                </div>
              }
            >
              <div className="flex flex-col divide-y divide-border dark:divide-border/30">
                {filas.map((e) => (
                  <div key={e.nombre} className={`grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2 px-4 py-3.5 sm:gap-x-4 hover:bg-foreground/[0.03] md:grid-cols-[minmax(11rem,15rem)_1fr_auto] ${e.gris ? "opacity-55" : ""}`}>
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/20 text-xs font-bold">{e.nombre.slice(0, 2)}</span>
                      <div className="min-w-0 flex-1 overflow-hidden">
                        <p className="flex min-w-0 items-center gap-1.5 max-sm:block max-sm:leading-snug max-sm:[&>span[role=img]]:ml-1.5 max-sm:[&>span[role=img]]:inline-block max-sm:[&>span[role=img]]:align-middle">
                          <span className="min-w-0 text-sm font-semibold max-sm:inline max-sm:break-words sm:truncate">{e.nombre}</span>
                          {e.sinMarcar && <span role="img" title="Connected, not clocked in" className="h-2 w-2 shrink-0 rounded-full bg-warning" />}
                          {e.revisar && <span role="img" title="1 to review" className="h-2 w-2 shrink-0 rounded-full border-2 border-warning" />}
                        </p>
                        <div className="max-sm:hidden"><p className="flex min-w-0 items-center gap-1.5 overflow-hidden text-[11px] text-muted-foreground max-sm:flex-wrap max-sm:gap-y-0.5">
                          {e.chip && <span className="shrink-0 rounded-full border border-border/50 bg-foreground/[0.04] px-1.5 text-[10px] font-medium leading-4 text-foreground/75">{e.chip}</span>}
                          {e.sinMarcar && <span className="min-w-0 shrink truncate text-warning max-sm:whitespace-normal">Connected, not clocked in ·</span>}
                          <span className="min-w-0 truncate max-sm:whitespace-normal">{e.sub}</span>
                        </p></div>
                      </div>
                    </div>
                    {/* Las mismas clases de la barra real (COLOR_FRANJA) y la rayita del aviso. */}
                    <div className="col-span-2 row-start-2 -mt-1 min-w-0 sm:hidden"><p className="flex min-w-0 items-center gap-1.5 overflow-hidden text-[11px] text-muted-foreground max-sm:flex-wrap max-sm:gap-y-0.5">
                          {e.chip && <span className="shrink-0 rounded-full border border-border/50 bg-foreground/[0.04] px-1.5 text-[10px] font-medium leading-4 text-foreground/75">{e.chip}</span>}
                          {e.sinMarcar && <span className="min-w-0 shrink truncate text-warning max-sm:whitespace-normal">Connected, not clocked in ·</span>}
                          <span className="min-w-0 truncate max-sm:whitespace-normal">{e.sub}</span>
                        </p></div>
                    <div className="shift-barra relative col-span-2 row-start-3 sm:row-start-2 flex h-2 rounded-full bg-foreground/[0.06] md:col-span-1 md:row-start-auto">
                      {e.parte != null && <span className="flex h-2 w-full overflow-hidden rounded-full">
                        <span className={COLOR_FRANJA.trabajo} style={{ width: `${e.parte * 40}%` }} /><span className={COLOR_FRANJA.bano} style={{ width: "3%" }} />
                        <span className={COLOR_FRANJA.sin_camara} style={{ width: "5%" }} /><span className={COLOR_FRANJA.trabajo} style={{ width: `${e.parte * 20}%` }} />
                        <span className={COLOR_FRANJA.comida} style={{ width: "6%" }} /><span className={COLOR_FRANJA.pausa} style={{ width: "3%" }} />
                        <span className={COLOR_FRANJA.corte} style={{ width: "4%" }} /><span className={COLOR_FRANJA.trabajo} style={{ width: `${e.parte * 20}%` }} />
                      </span>}
                      {e.parte != null && e.parte < 0.9 && <span className="absolute -inset-y-0.5 w-1 rounded-full bg-destructive" style={{ left: "43%" }} />}
                    </div>
                    <div className="flex items-center justify-end gap-3">
                      {metrica != null && e.m
                        ? <AvanceFila tono={colorDeParte(e.m[metrica] / 100)} arriba={`${t(corto[metrica])} ${e.m[metrica]}%`} abajo={t("hr.turno.g.deHoras", { h: 6 })} ayuda={t(ayudaFila[metrica])} />
                        : <AvanceFila tono={e.parte != null ? colorDeParte(e.parte) : e.tono} arriba={e.arriba} abajo={e.abajo} />}
                      <ChevronRight className="hidden h-4 w-4 text-muted-foreground md:block" />
                    </div>
                  </div>
                ))}
              </div>
            </GrupoShift>
          </div>
        </div>
      </section>
    </div>
    </TooltipProvider>
  );
}
