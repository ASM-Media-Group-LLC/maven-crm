import { Smartphone } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { CargandoAjuste, FalloAjuste, PanelLista, TarjetaAjuste, TituloTramo } from "@/components/ajustes/PiezasAjustes";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/hooks/useLanguage";

// HORAS DESDE EL CELULAR (Alvaro, 02/12/2026: «no puede cobrar por ser conectado en
// el teléfono, es prohibido»). Por defecto el celular no marca turno ni cuenta
// horas; la empresa puede permitirlo a todos o solo a ciertas Posiciones (personal
// de campo, ventas en la calle). La base lo hace cumplir.

type RpcDb = { rpc: (f: string, a?: unknown) => Promise<{ data: unknown; error: { message: string } | null }> };
const db = supabase as unknown as RpcDb;
interface Datos { cuenta_horas: boolean; posiciones: { id: string; nombre: string; cuenta_horas: boolean | null }[] }

export function CelularHoras({ editable }: { editable: boolean }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const qc = useQueryClient();
  const q = useQuery<Datos>({
    queryKey: ["celular-reglas"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("celular_reglas_de_mi_empresa");
      if (error) throw new Error(error.message);
      return data as Datos;
    },
  });
  const ok = () => { toast({ title: t("hr.celular.guardado") }); void qc.invalidateQueries({ queryKey: ["celular-reglas"] }); };
  const mal = (e: unknown) => toast({ title: t("hr.pausas.noSeGuardo"), description: mensajeAmigable(e), variant: "destructive" });
  const empresa = useMutation({
    mutationFn: async (v: boolean) => { const { error } = await db.rpc("celular_reglas_guardar", { _cuenta_horas: v }); if (error) throw new Error(error.message); },
    onSuccess: ok, onError: mal,
  });
  const posicion = useMutation({
    mutationFn: async (p: { id: string; v: boolean | null }) => { const { error } = await db.rpc("celular_posicion_guardar", { _posicion: p.id, _cuenta_horas: p.v }); if (error) throw new Error(error.message); },
    onSuccess: ok, onError: mal,
  });

  return (
    <TarjetaAjuste icono={<Smartphone />} titulo={t("hr.celular.titulo")} sub={t("hr.celular.sub")}>
      {q.isLoading ? <CargandoAjuste /> : q.isError || !q.data ? (
        <FalloAjuste texto={t("hr.celular.error")} boton={t("hr.casos.reintentar")} onReintentar={() => void q.refetch()} />
      ) : (
        <>
          <PanelLista>
            <li className="flex items-start justify-between gap-4 px-4 py-3 text-sm">
              <span className="min-w-0">
                <span className="block font-medium">{t("hr.celular.empresa")}</span>
                <span className="block text-xs text-muted-foreground">{t("hr.celular.empresaAyuda")}</span>
              </span>
              <Switch checked={q.data.cuenta_horas} disabled={!editable || empresa.isPending}
                onCheckedChange={(v) => empresa.mutate(v)} aria-label={t("hr.celular.empresa")} />
            </li>
          </PanelLista>
          {q.data.posiciones.length > 0 && (
            <>
              <TituloTramo sub={t("hr.celular.porPosicionSub")}>{t("hr.celular.porPosicion")}</TituloTramo>
              <PanelLista>
                {q.data.posiciones.map((p) => {
                  const efectivo = p.cuenta_horas ?? q.data!.cuenta_horas;
                  return (
                    <li key={p.id} className="flex items-center justify-between gap-4 px-4 py-2.5 text-sm">
                      <span className="min-w-0 truncate">{p.nombre}
                        {p.cuenta_horas == null && <span className="ml-2 text-xs text-muted-foreground">{t("hr.celular.comoEmpresa")}</span>}
                      </span>
                      <Switch checked={efectivo} disabled={!editable || posicion.isPending}
                        onCheckedChange={(v) => posicion.mutate({ id: p.id, v: v === q.data!.cuenta_horas ? null : v })}
                        aria-label={p.nombre} />
                    </li>
                  );
                })}
              </PanelLista>
            </>
          )}
        </>
      )}
    </TarjetaAjuste>
  );
}
