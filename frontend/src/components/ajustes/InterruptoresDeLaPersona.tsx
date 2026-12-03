import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CargandoAjuste, FalloAjuste, PanelLista, TituloTramo } from "@/components/ajustes/PiezasAjustes";
import { useLanguage } from "@/hooks/useLanguage";
import { formato } from "@/lib/formato";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { traducir, type TranslationKey } from "@/lib/i18n";
import {
  aGuardar, esInterruptoresDePersona, INTERRUPTORES, opcionPermitida, ultimoCambio, valorDe,
  type IdInterruptor, type InterruptoresDePersona, type ValorInterruptor,
} from "@/lib/posiciones/interruptores";

// INTERRUPTORES DE UNA PERSONA (Alvaro, 02/12/2026): la lista corta que se
// puede cambiar solo a ella (llamar, Meet, mensajes masivos, Cowork
// obligatorio, celular). Se guarda al momento; la base revisa quién puede.

const cliente = supabase as unknown as { rpc: (f: string, a: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string; hint?: string } | null }> };

export const claveInterruptores = (persona: string) => ["interruptores-de", persona];

const OPCIONES: ValorInterruptor[] = ["posicion", "si", "no"];

/** El error de la base, en palabras (por su código si lo trae). */
function mensajeDeInterruptor(e: { message?: string; hint?: string } | null | undefined, alternativa: string): string {
  const codigo = e?.hint ?? /^([a-z_]+):/.exec(e?.message ?? "")?.[1];
  const clave = codigo ? (`posiciones.interruptores.error.${codigo}` as TranslationKey) : null;
  const texto = clave ? traducir(clave) : "";
  return texto && texto !== clave ? texto : mensajeAmigable(e, alternativa);
}

export function InterruptoresDeLaPersona({ persona }: { persona: string }) {
  const { t, language } = useLanguage();
  const f = formato(language);
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: claveInterruptores(persona),
    queryFn: async (): Promise<InterruptoresDePersona> => {
      const { data, error } = await cliente.rpc("interruptores_de_persona", { _persona: persona });
      if (error) throw error;
      if (!esInterruptoresDePersona(data)) throw new Error("interruptores");
      return data;
    },
  });
  const guardar = useMutation({
    mutationFn: async ({ id, valor }: { id: IdInterruptor; valor: ValorInterruptor }) => {
      const { error } = await cliente.rpc("persona_interruptor_guardar", { _persona: persona, _interruptor: id, _valor: aGuardar(valor) });
      if (error) throw error;
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: claveInterruptores(persona) }),
        qc.invalidateQueries({ queryKey: ["personas-con-interruptores"] }),
      ]);
      toast.success(t("posiciones.interruptores.guardado"));
    },
    onError: (e: { message?: string; hint?: string }) => toast.error(mensajeDeInterruptor(e, t("posiciones.interruptores.noSeGuardo"))),
  });

  if (q.isLoading) return <CargandoAjuste />;
  if (q.isError || !q.data) {
    return <FalloAjuste texto={t("posiciones.interruptores.noCargo")} boton={t("posiciones.interruptores.reintentar")} onReintentar={() => void q.refetch()} />;
  }
  const d = q.data;
  const nombreOpcion = (v: ValorInterruptor, dePosicion: boolean | undefined) =>
    v === "posicion"
      ? t("posiciones.interruptores.comoPosicionValor", { valor: t(dePosicion ? "posiciones.interruptores.si" : "posiciones.interruptores.no") })
      : t(v === "si" ? "posiciones.interruptores.si" : "posiciones.interruptores.no");

  return (
    <section className="space-y-3" data-interruptores>
      <TituloTramo sub={t("posiciones.interruptores.sub")}>{t("posiciones.interruptores.titulo")}</TituloTramo>
      {!d.puedo && <p className="px-1 text-xs text-muted-foreground">{t("posiciones.interruptores.soloVer")}</p>}
      <PanelLista>
        {INTERRUPTORES.map((it) => {
          const actual = valorDe(d.filas, it);
          const cambio = actual === "posicion" ? null : ultimoCambio(d.filas, it);
          const dePosicion = d.posicion[it.id];
          return (
            <li key={it.id} data-interruptor={it.id} data-valor={actual} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-foreground">{t(it.etiqueta)}</span>
                {cambio && (
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    {t("posiciones.interruptores.cambio", {
                      quien: cambio.por_nombre ?? t("posiciones.interruptores.alguien"),
                      cuando: new Date(cambio.cambiado_at).toLocaleString(f.intl(), { dateStyle: "medium", timeStyle: "short" }),
                    })}
                  </span>
                )}
                {it.id === "celular_cuenta_horas" && (
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    {t(d.celular_prohibido ? "posiciones.interruptores.celularProhibido" : "posiciones.interruptores.celularSoloDueno")}
                  </span>
                )}
              </span>
              <span role="radiogroup" aria-label={t(it.etiqueta)} className="inline-flex shrink-0 overflow-hidden rounded-full border border-border text-xs">
                {OPCIONES.map((v) => {
                  const elegido = actual === v;
                  const permitido = opcionPermitida(it, v, d);
                  return (
                    <button key={v} type="button" role="radio" aria-checked={elegido}
                      disabled={!permitido || guardar.isPending || elegido}
                      onClick={() => guardar.mutate({ id: it.id, valor: v })}
                      className={cn("px-3 py-1.5 transition-colors disabled:cursor-default",
                        elegido ? "bg-foreground text-background" : "text-muted-foreground hover:bg-foreground/[0.05]",
                        !permitido && !elegido && "opacity-50")}>
                      {nombreOpcion(v, dePosicion)}
                    </button>
                  );
                })}
              </span>
            </li>
          );
        })}
      </PanelLista>
    </section>
  );
}

/** Quiénes de la empresa tienen algún interruptor propio (para la marca en Gente).
 *  Solo lo ven el Dueño y RR. HH. (la RLS); a los demás les llega vacío. */
export function usePersonasConInterruptores() {
  return useQuery({
    queryKey: ["personas-con-interruptores"],
    staleTime: 30_000,
    queryFn: async (): Promise<Set<string>> => {
      const { data, error } = await (supabase as unknown as { from: (t: string) => { select: (c: string) => Promise<{ data: { user_id: string }[] | null; error: unknown }> } })
        .from("personas_interruptores").select("user_id");
      if (error) throw error;
      return new Set((data ?? []).map((r) => r.user_id));
    },
  });
}
