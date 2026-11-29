import { useEffect, useState } from "react";
import { ArrowRight, Lightbulb } from "lucide-react";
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

/** La lista dentro de la campanita. `ir` navega y cierra la campanita. */
export function PendientesEnCampana({ visibles, despues, ir }: {
  visibles: ItemPendiente[];
  despues: (clave: string) => void;
  ir: (ruta: string) => void;
}) {
  const { t } = useLanguage();
  if (visibles.length === 0) return null;
  return (
    <section aria-label={t("hr.pendientes.titulo")} className="border-b p-2">
      <p className="px-1 pb-1.5 text-xs text-muted-foreground">{t("hr.pendientes.titulo")}</p>
      <ul className="grid gap-1.5">
        {visibles.map((it) => (
          <li key={it.clave} className={cn("flex items-start gap-2 rounded-xl px-2.5 py-2", it.tipo === "pendiente" ? "bg-warning/10" : "bg-white/5")}>
            {it.tipo === "pendiente"
              ? <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-warning" aria-hidden />
              : <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-foreground/70" aria-hidden />}
            <div className="min-w-0 flex-1">
              <p className="text-xs leading-snug text-foreground">{t(TEXTO[it.clave], { n: it.n })}</p>
              <div className="mt-1.5 flex items-center gap-3">
                <button type="button" onClick={() => ir(it.ruta)} className="inline-flex h-8 items-center gap-1 rounded-full bg-foreground px-3 text-[11px] font-semibold text-background hover:bg-foreground/90">
                  {t(it.tipo === "pendiente" ? "hr.pendientes.resolver" : "hr.pendientes.verComo")}<ArrowRight className="h-3 w-3" aria-hidden />
                </button>
                {it.tipo === "sugerencia" && (
                  <button type="button" onClick={() => despues(it.clave)} className="h-8 rounded-full px-2 text-[11px] text-foreground/70 hover:bg-white/10 hover:text-foreground">
                    {t("hr.pendientes.ahoraNo")}
                  </button>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
