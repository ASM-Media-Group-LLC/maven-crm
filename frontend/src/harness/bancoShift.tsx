// Banco de pruebas: la cabecera compacta de Argos → Shift (28/11/2026, «porfa estética»).
// /harness.html?ver=shift[&dia=2026-11-27][&tema=claro]
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AvanceFila, COLOR_BARRA, GrupoShift, LeyendaColores } from "@/components/hr/PiezasShift";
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

const CUENTAS: Partial<Record<Filtro, number>> = { activos: 6, trabajaron: 6, todos: 12, noVinieron: 6 };

export default function BancoShift({ diaInicial }: { diaInicial: string | null }) {
  const hoy = hoyEnBogota();
  const [dia, setDia] = useState(diaInicial ?? hoy);
  const [buscar, setBuscar] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("activos");
  const [turno, setTurno] = useState<string | null>("pm");
  const [filtros, setFiltros] = useState<FiltrosShift>({ ...SIN_FILTROS, posiciones: ["chat"] });
  return (
    <TooltipProvider>
    <div className="min-h-screen bg-background p-3 text-foreground sm:p-6">
      <section className="vidrio sube p-4 lg:p-5">
        <div className="v-cont flex flex-col gap-4">
          <CabezaShift
            dia={dia} hoy={hoy} irA={setDia} buscar={buscar} onBuscar={setBuscar} listo
            numeros={{ vinieron: 6, tocaban: 12, tarde: 0, noVino: 6, ignoraron: 0, horas: 41 * 60, horasTurno: 96 * 60 }}
            filtro={filtro} onFiltro={setFiltro} cuenta={(k) => CUENTAS[k] ?? null}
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
          {GRUPOS.map((g, gi) => (
            <div key={g.nombre} className={gi === 0 ? "mt-3" : "mt-6"}>
              <GrupoShift nombre={g.nombre} horas={g.horas}
                resumen={<><span>{g.n} on shift</span><span>·</span><span className="h-1.5 w-1.5 rounded-full bg-success" /><span>{g.activos} active now</span></>}
                cifras={[
                  { etq: "hr.turno.num2.horas", valor: g.horasPct, extra: `${g.a} of ${g.b} h`, alerta: g.horasPct < 80, ayuda: "Hours worked by the group out of the shift hours." },
                  { etq: "hr.turno.g.pantalla", valor: 100, ayuda: "Of connected time." },
                  { etq: "hr.turno.g.camara", valor: 99, ayuda: "Of connected time." },
                  { etq: "hr.turno.g.atencion", valor: 76, alerta: true, ayuda: "Of screens reviewed." },
                ]}
                leyenda={gi === 0 ? (
                  <div className="px-2 pt-3 md:grid md:grid-cols-[minmax(11rem,15rem)_1fr_8.25rem] md:gap-x-4 md:px-4">
                    <div className="md:col-span-2 md:col-start-1">
                      <LeyendaColores items={[
                        { color: COLOR_BARRA.trabajo, etq: "Working" }, { color: "bg-primary", etq: "Lunch" }, { color: "bg-violet-500", etq: "Restroom" },
                        { color: COLOR_BARRA.sinCamara, etq: "No camera or screen" }, { color: COLOR_BARRA.corte, etq: "No internet" }, { color: COLOR_BARRA.aviso, etq: "Argos warning", raya: true },
                      ]} />
                    </div>
                  </div>
                ) : null}
              >
              <div className="flex flex-col divide-y divide-border dark:divide-border/30">
                {g.filas.map(([nombre, sub, parte, a, b]) => (
                  <div key={nombre} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 px-4 py-3.5 hover:bg-foreground/[0.03] md:grid-cols-[minmax(11rem,15rem)_1fr_auto]">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/20 text-xs font-bold">{nombre.slice(0, 2)}</span>
                      <div className="min-w-0"><p className="truncate text-sm font-semibold">{nombre}</p><p className="truncate text-[11px] text-muted-foreground">{sub}</p></div>
                    </div>
                    <div className="shift-barra col-span-2 row-start-2 flex h-2.5 overflow-hidden rounded-full bg-foreground/[0.06] md:col-span-1 md:row-start-auto">
                      <span className="bg-success dark:bg-success/55" style={{ width: `${parte * 70}%` }} /><span className="bg-[hsl(var(--chart-1))] dark:bg-[hsl(var(--chart-1)/0.65)]" style={{ width: "6%" }} /><span className={COLOR_BARRA.corte} style={{ width: "4%" }} /><span className="bg-success dark:bg-success/55" style={{ width: `${parte * 20}%` }} />
                    </div>
                    <div className="flex items-center justify-end gap-3">
                      <AvanceFila parte={parte} arriba={`${Math.round(parte * 100)}%`} abajo={`${a} of ${b} h`} />
                      <ChevronRight className="hidden h-4 w-4 text-muted-foreground md:block" />
                    </div>
                  </div>
                ))}
              </div>
              </GrupoShift>
            </div>
          ))}
        </div>
      </section>
    </div>
    </TooltipProvider>
  );
}
