import { useEffect, useState } from "react";
import { Clock, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/hooks/useLanguage";
import { minutosValidos } from "@/hooks/useGraciaEmpresa";
import { useGuardarHorarioEmpresa, useHorarioEmpresa } from "@/hooks/useTiposHorario";

// MARCAR ENTRADA Y TARDANZA (Alvaro, 28/11/2026): lo pone cada empresa.
//   · Minutos antes para marcar entrada (antes, 15 fijo en la base).
//   · Minutos de tolerancia para contar tarde (antes, 5 fijo). Si un rol tiene la
//     suya, sigue mandando la del rol.

const CAMPO = "h-9 w-24 rounded-lg border border-input bg-background/50 px-3 text-sm tabular-nums text-foreground focus:outline-none focus:ring-1 focus:ring-primary/50";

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
    <section className="vidrio overflow-hidden p-0">
      <header className="flex items-start gap-3 border-b border-border/50 px-4 py-3">
        <Clock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-foreground">{t("hr.flex.empresa.titulo")}</h2>
          <p className="text-xs text-muted-foreground">{t("hr.flex.empresa.sub")}</p>
        </div>
      </header>
      {q.isLoading ? (
        <div className="flex justify-center p-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      ) : q.isError || !q.data ? (
        <div className="flex items-center justify-between gap-3 px-4 py-4 text-sm text-muted-foreground">
          {t("hr.flex.error")}
          <Button variant="outline" size="sm" className="rounded-lg" onClick={() => void q.refetch()}><RefreshCw className="mr-1.5 h-3.5 w-3.5" />{t("hr.casos.reintentar")}</Button>
        </div>
      ) : (
        <div className="flex flex-col gap-3 px-4 py-4 text-sm">
          <label className="flex flex-wrap items-center justify-between gap-3">
            <span className="min-w-0">
              <span className="block font-medium text-foreground">{t("hr.flex.empresa.antes")}</span>
              <span className="block text-xs text-muted-foreground">{t("hr.flex.empresa.antesDesc")}</span>
            </span>
            <input inputMode="numeric" className={CAMPO} value={antes} disabled={!q.data.puedeCambiar}
              onChange={(e) => setAntes(e.target.value)} aria-label={t("hr.flex.empresa.antes")} />
          </label>
          <label className="flex flex-wrap items-center justify-between gap-3">
            <span className="min-w-0">
              <span className="block font-medium text-foreground">{t("hr.flex.empresa.tolerancia")}</span>
              <span className="block text-xs text-muted-foreground">{t("hr.flex.empresa.toleranciaDesc")}</span>
            </span>
            <input inputMode="numeric" className={CAMPO} value={tol} disabled={!q.data.puedeCambiar}
              onChange={(e) => setTol(e.target.value)} aria-label={t("hr.flex.empresa.tolerancia")} />
          </label>
          {!valido && <p className="text-xs text-destructive">{t("hr.flex.empresa.mal")}</p>}
          {q.data.puedeCambiar && (
            <Button size="sm" className="self-end rounded-lg" disabled={!cambiado || !valido || guardar.isPending}
              onClick={() => typeof vAntes === "number" && typeof vTol === "number" && guardar.mutate({ minutosAntes: vAntes, toleranciaMin: vTol }, {
                onSuccess: () => toast({ title: t("hr.flex.guardado") }),
                onError: (e) => toast({ title: t("hr.flex.noSeGuardo"), description: (e as Error).message, variant: "destructive" }),
              })}>
              {guardar.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              {t("hr.flex.guardar")}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
