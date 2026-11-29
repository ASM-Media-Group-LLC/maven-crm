import { useEffect, useState } from "react";
import { AlertTriangle, ChevronDown, Lightbulb } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/hooks/useLanguage";
import type { TranslationKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { VUELVE_MS, itemsVisibles, type ItemPendiente, leerOcultos, ocultarSugerencia } from "@/lib/pendientesDeGestion";

// PENDIENTES Y SUGERENCIAS (Alvaro, 27/11/2026): lo que falta para quien cuadra
// a los empleados (horarios sin confirmar, personas sin Posición) y funciones
// que la empresa no está usando (hora de comida, turnos). Quién ve cada cosa lo
// dice la base según su Posición.
//
// 28/11/2026 (Alvaro, foto de Argos → Shift: «esto muchas veces hace conflicto,
// en el teléfono se me queda mal»): ya no flota sobre la página. Vive DENTRO de
// la campanita de avisos: suma al número rojo y se lista arriba de los avisos.

type RpcDb = { rpc: (f: string) => Promise<{ data: unknown; error: unknown }> };

const TEXTO: Record<ItemPendiente["clave"], TranslationKey> = {
  horarios: "hr.pendientes.horarios",
  sin_posicion: "hr.pendientes.sinPosicion",
  comida_sin_hora: "hr.pendientes.comidaSinHora",
  turnos_sin_crear: "hr.pendientes.turnosSinCrear",
  turnos_sin_usar: "hr.pendientes.turnosSinUsar",
};

/** Los pendientes que esta persona debe ver (vacío si no le toca nada). */
export function usePendientesDeGestion() {
  const { user } = useAuth();
  const [items, setItems] = useState<ItemPendiente[]>([]);
  const [ocultos, setOcultos] = useState(() => leerOcultos(new Date()));

  useEffect(() => {
    if (!user) return;
    let vivo = true;
    const leerTodo = async () => {
      try {
        const { data, error } = await (supabase as unknown as RpcDb).rpc("pendientes_de_gestion");
        if (vivo && !error && Array.isArray(data)) setItems(data as ItemPendiente[]);
      } catch { /* sin dato no se muestra nada: nunca un pendiente inventado */ }
    };
    void leerTodo();
    const id = window.setInterval(() => { void leerTodo(); setOcultos(leerOcultos(new Date())); }, VUELVE_MS);
    return () => { vivo = false; window.clearInterval(id); };
  }, [user]);

  // En la campanita no hay «cerrar por 5 min»: solo «Ahora no» en las sugerencias.
  const visibles = itemsVisibles(items, { ...ocultos, hoy: false });
  const despues = (clave: string) => { ocultarSugerencia(clave, new Date()); setOcultos(leerOcultos(new Date())); };
  return { visibles, despues };
}

/** La lista dentro de la campanita. `ir` navega y cierra la campanita.
 *
 *  29/11/2026 (Alvaro, foto de la campana: «la estética está mal»): eran bloques
 *  grises grandes con píldoras blancas que se comían el panel. Ahora es un tramo
 *  plegable «Pendientes del equipo · 2» con filas finas: el ícono con su color, el
 *  texto en pocas líneas y las acciones como píldoras pequeñas a la derecha. */
export function PendientesEnCampana({ visibles, despues, ir }: {
  visibles: ItemPendiente[];
  despues: (clave: string) => void;
  ir: (ruta: string) => void;
}) {
  const { t } = useLanguage();
  const [abierto, setAbierto] = useState(() => {
    try { return window.localStorage.getItem(CLAVE_PLEGADO) !== "1"; } catch { return true; }
  });
  if (visibles.length === 0) return null;
  const alternar = () => {
    const nuevo = !abierto;
    setAbierto(nuevo);
    try { window.localStorage.setItem(CLAVE_PLEGADO, nuevo ? "0" : "1"); } catch { /* sin storage */ }
  };
  const hayPendiente = visibles.some((it) => it.tipo === "pendiente");
  return (
    <section aria-label={t("hr.pendientes.titulo")} className="border-b border-border/70 dark:border-white/[0.07]">
      <button type="button" onClick={alternar} aria-expanded={abierto}
        className="flex w-full items-center gap-2 px-4 py-2 text-left text-xs font-medium text-muted-foreground transition-colors hover:text-foreground [@media(hover:none)]:min-h-[44px]">
        <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", hayPendiente ? "bg-warning" : "bg-primary/70")} aria-hidden />
        <span className="truncate">{t("hr.pendientes.titulo")}</span>
        <span className="tabular-nums opacity-70">· {visibles.length}</span>
        <ChevronDown className={cn("ml-auto h-3.5 w-3.5 shrink-0 transition-transform", abierto ? "" : "-rotate-90")} aria-hidden />
      </button>
      {abierto && (
        <ul className="flex flex-col pb-1.5">
          {visibles.map((it) => (
            <li key={it.clave} className="flex items-center gap-2.5 px-3 py-1.5">
              <span aria-hidden className={cn("ml-2 flex h-7 w-7 shrink-0 items-center justify-center rounded-full",
                it.tipo === "pendiente" ? "bg-warning/[0.14] text-warning" : "bg-primary/[0.12] text-primary")}>
                {it.tipo === "pendiente" ? <AlertTriangle className="h-3.5 w-3.5" /> : <Lightbulb className="h-3.5 w-3.5" />}
              </span>
              <p className="min-w-0 flex-1 text-xs leading-snug text-foreground/85">{t(TEXTO[it.clave], { n: it.n })}</p>
              <div className="flex shrink-0 flex-col items-stretch gap-1">
                <button type="button" onClick={() => ir(it.ruta)} className={PILDORA_ACCION}>
                  {t(it.tipo === "pendiente" ? "hr.pendientes.resolver" : "hr.pendientes.verComo")}
                </button>
                {it.tipo === "sugerencia" && (
                  <button type="button" onClick={() => despues(it.clave)} className={PILDORA_SUAVE}>
                    {t("hr.pendientes.ahoraNo")}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// Plegado o abierto: se recuerda en este navegador (solo comodidad).
const CLAVE_PLEGADO = "maven.campana.pendientesPlegados";

/** Las acciones: píldoras pequeñas; en táctil, del alto del dedo. */
const PILDORA_BASE = "inline-flex h-7 items-center justify-center whitespace-nowrap rounded-full px-3 text-[11px] font-medium transition-colors [@media(hover:none)]:h-9";
const PILDORA_ACCION = `${PILDORA_BASE} bg-foreground/[0.08] text-foreground hover:bg-foreground/[0.13]`;
const PILDORA_SUAVE = `${PILDORA_BASE} text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground`;
