// Banco de pruebas: la cabecera compacta de Argos → Shift (28/11/2026, «porfa estética»).
// /harness.html?ver=shift[&dia=2026-11-27][&tema=claro]
import { useState } from "react";
import { CabezaShift, type Filtro } from "@/components/hr/CabezaShift";
import { FiltroShift, SIN_FILTROS, type FiltrosShift } from "@/components/hr/FiltroShift";
import { hoyEnBogota } from "@/hooks/useHoyDelEquipo";

const CUENTAS: Partial<Record<Filtro, number>> = { activos: 6, trabajaron: 6, todos: 12, noVinieron: 6 };

export default function BancoShift({ diaInicial }: { diaInicial: string | null }) {
  const hoy = hoyEnBogota();
  const [dia, setDia] = useState(diaInicial ?? hoy);
  const [buscar, setBuscar] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("activos");
  const [turno, setTurno] = useState<string | null>("pm");
  const [filtros, setFiltros] = useState<FiltrosShift>({ ...SIN_FILTROS, posiciones: ["chat"] });
  return (
    <div className="min-h-screen bg-background p-3 text-foreground sm:p-6">
      <section className="vidrio sube p-4 lg:p-5">
        <div className="v-cont flex flex-col gap-4">
          <CabezaShift
            dia={dia} hoy={hoy} irA={setDia} buscar={buscar} onBuscar={setBuscar} listo
            numeros={{ vinieron: 6, tocaban: 12, tarde: 0, noVino: 6, ignoraron: 0, horas: 41 * 60, horasTurno: 96 * 60 }}
            filtro={filtro} onFiltro={setFiltro} cuenta={(k) => CUENTAS[k] ?? null}
            turno={turno} opcionesTurno={[["am", "AM"], ["pm", "PM"], ["madrugada", "Madrugada"]]} onTurno={setTurno}
            filtroBoton={<FiltroShift valor={filtros} onCambio={setFiltros} esHoy={dia === hoy}
              situacionesN={{ trabajando: 4, comida: 1, bano: 0, sinCamPant: 1, sinInternet: 0, desconectado: 0, yaSalio: 0 }}
              areas={[]} posiciones={[{ id: "chat", nombre: "Chatter", n: 9 }, { id: "sup", nombre: "Supervisor", n: 3 }]} />}
          />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[10px] text-muted-foreground/70 md:px-3">
            {[["bg-success", "Working"], ["bg-primary", "Lunch"], ["bg-violet-500", "Restroom"], ["bg-warning", "No camera"], ["bg-destructive", "No internet"]].map(([c, n]) => (
              <span key={n} className="flex items-center gap-1"><span className={`inline-block h-1.5 w-2.5 rounded-sm opacity-80 ${c}`} />{n}</span>
            ))}
          </div>
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="h-14 rounded-2xl bg-foreground/[0.03]" />
          ))}
        </div>
      </section>
    </div>
  );
}
