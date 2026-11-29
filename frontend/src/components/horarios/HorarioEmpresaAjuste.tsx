import { useEffect, useState } from "react";
import { Clock, Loader2 } from "lucide-react";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { CAMPO_NUMERO, CargandoAjuste, FalloAjuste, PANEL, RENGLONES, TarjetaAjuste } from "@/components/ajustes/PiezasAjustes";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/hooks/useLanguage";
import { minutosValidos } from "@/hooks/useGraciaEmpresa";
import { useGuardarHorarioEmpresa, useHorarioEmpresa } from "@/hooks/useTiposHorario";

// MARCAR ENTRADA Y TARDANZA (Alvaro, 28/11/2026): lo pone cada empresa.
//   · Minutos antes para marcar entrada (antes, 15 fijo en la base).
//   · Minutos de tolerancia para contar tarde (antes, 5 fijo). Si un rol tiene la
//     suya, sigue mandando la del rol.

const CAMPO = `${CAMPO_NUMERO} w-24`;

export function HorarioEmpresaAjuste() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const q = useHorarioEmpresa();
  const guardar = useGuardarHorarioEmpresa();
  const [antes, setAntes] = useState("");
  const [tol, setTol] = useState("");
  useEffect(() => {
    if (q.data) { setAntes(String(q.data.minutosAntes)); setTol(String(q.data.toleranciaMin)); }
  }, [q.data]);
  const vAntes = minutosValidos(antes, false), vTol = minutosValidos(tol, false);
  const cambiado = !!q.data && (antes.trim() !== String(q.data.minutosAntes) || tol.trim() !== String(q.data.toleranciaMin));
  const valido = typeof vAntes === "number" && typeof vTol === "number";
  return (
    <TarjetaAjuste icono={<Clock />} titulo={t("hr.flex.empresa.titulo")} sub={t("hr.flex.empresa.sub")}
      pie={q.data?.puedeCambiar ? (
        <Button className="h-9 rounded-full px-4" disabled={!cambiado || !valido || guardar.isPending}
          onClick={() => typeof vAntes === "number" && typeof vTol === "number" && guardar.mutate({ minutosAntes: vAntes, toleranciaMin: vTol }, {
            onSuccess: () => toast({ title: t("hr.flex.guardado") }),
            onError: (e) => toast({ title: t("hr.flex.noSeGuardo"), description: mensajeAmigable(e), variant: "destructive" }),
          })}>
          {guardar.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
          {t("hr.flex.guardar")}
        </Button>
      ) : undefined}>
      {q.isLoading ? (
        <CargandoAjuste />
      ) : q.isError || !q.data ? (
        <FalloAjuste texto={t("hr.flex.error")} boton={t("hr.casos.reintentar")} onReintentar={() => void q.refetch()} />
      ) : (
        <div className="flex flex-col gap-2 text-sm">
          <div className={`${PANEL} ${RENGLONES}`}>
            <label className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-foreground">{t("hr.flex.empresa.antes")}</span>
                <span className="block text-xs text-muted-foreground">{t("hr.flex.empresa.antesDesc")}</span>
              </span>
              <input inputMode="numeric" className={CAMPO} value={antes} disabled={!q.data.puedeCambiar}
                onChange={(e) => setAntes(e.target.value)} aria-label={t("hr.flex.empresa.antes")} />
            </label>
            <label className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-foreground">{t("hr.flex.empresa.tolerancia")}</span>
                <span className="block text-xs text-muted-foreground">{t("hr.flex.empresa.toleranciaDesc")}</span>
              </span>
              <input inputMode="numeric" className={CAMPO} value={tol} disabled={!q.data.puedeCambiar}
                onChange={(e) => setTol(e.target.value)} aria-label={t("hr.flex.empresa.tolerancia")} />
            </label>
          </div>
          {!valido && <p className="px-1 text-xs text-destructive">{t("hr.flex.empresa.mal")}</p>}
        </div>
      )}
    </TarjetaAjuste>
  );
}
