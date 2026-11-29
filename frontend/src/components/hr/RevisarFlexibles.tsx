import { useState } from "react";
import { Check, Clock, Loader2, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/UserAvatar";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/hooks/useLanguage";
import type { TranslationKey } from "@/lib/i18n";
import { formatoMinutos } from "@/lib/gracia";
import { horaBogota } from "@/lib/llegadas";
import { sumarDias } from "@/lib/turnoTabla";
import { hoyEnBogota } from "@/hooks/useHoyDelEquipo";
import type { EstadoRevision, TipoRaro } from "@/lib/tipoHorario";
import { type DiaRaro, useDecidirRevision, useRevisarFlexibles } from "@/hooks/useTiposHorario";

// REVISAR FLEXIBLES (Alvaro, 28/11/2026): en Argos, solo los días raros de quien
// no es Fijo — pasó su máximo semanal o su tope diario, horas fuera de sus
// horarios, 2.º horario el mismo día, muy tarde, mucho tiempo sin pantalla o un
// cierre por olvido. Botones Bien · Tarde · Rechazar horas (motivo opcional); a
// la persona le llega el aviso en Maven. Lo que no se decide no se paga.
// Hasta 14 días hacia atrás (la base no lee más).

const RARO: Record<TipoRaro, TranslationKey> = {
  max_semana: "hr.flex.raro.max_semana", max_dia: "hr.flex.raro.max_dia",
  fuera_de_horario: "hr.flex.raro.fuera_de_horario", segundo_horario: "hr.flex.raro.segundo_horario",
  tarde: "hr.flex.raro.tarde", sin_pantalla: "hr.flex.raro.sin_pantalla", olvido: "hr.flex.raro.olvido",
};
const DECIDIDO: Record<Exclude<EstadoRevision, "pendiente">, TranslationKey> = {
  bien: "hr.flex.decidido.bien", tarde: "hr.flex.decidido.tarde", rechazado: "hr.flex.decidido.rechazado",
};
type Rango = 7 | 14;

function Fila({ x }: { x: DiaRaro }) {
  const { t, language } = useLanguage();
  const { toast } = useToast();
  const decidir = useDecidirRevision();
  const [motivo, setMotivo] = useState("");
  const locale = language === "es" ? "es-CO" : language;
  const dia = new Date(`${x.dia}T12:00:00-05:00`).toLocaleDateString(locale, { timeZone: "America/Bogota", weekday: "short", day: "numeric", month: "short" });
  const enviar = (estado: Exclude<EstadoRevision, "pendiente">) => decidir.mutate({ uid: x.userId, dia: x.dia, tipo: x.tipo, estado, motivo }, {
    onSuccess: () => { toast({ title: t("hr.flex.listo") }); setMotivo(""); },
    onError: (e) => toast({ title: t("hr.flex.noSeGuardo"), description: (e as Error).message, variant: "destructive" }),
  });
  const detalle = [
    x.opcion ? x.opcion : null,
    x.entro ? t("hr.flex.entro", { h: horaBogota(x.entro) }) : null,
    x.salio ? t("hr.flex.salio", { h: horaBogota(x.salio) }) : null,
    x.horasMin != null ? t("hr.flex.marcadas", { d: formatoMinutos(x.horasMin) }) : null,
  ].filter(Boolean).join(" · ");
  return (
    <li className="flex flex-col gap-3 px-4 py-3.5">
      <div className="flex min-w-0 items-start gap-3">
        <UserAvatar name={x.nombre} src={x.avatarUrl ?? undefined} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-sm font-semibold text-foreground">{x.nombre}</span>
            <span className="text-xs text-muted-foreground">{dia}</span>
            <span className="rounded-full bg-warning/15 px-2 py-0.5 text-[11px] font-medium text-foreground/90">
              {t(RARO[x.tipo])}{x.minutos > 0 ? ` · ${formatoMinutos(x.minutos)}` : ""}
            </span>
          </p>
          {detalle && <p className="truncate text-[11px] text-muted-foreground">{detalle}</p>}
          {x.estado !== "pendiente" && x.decididoPor && (
            <p className="text-[11px] text-muted-foreground">
              {t(DECIDIDO[x.estado], { n: x.decididoPor })}{x.motivo ? ` · ${x.motivo}` : ""}
            </p>
          )}
          {x.estado === "pendiente" && x.minutosDecididos != null && (
            <p className="text-[11px] text-muted-foreground">{t("hr.flex.crecio", { d: formatoMinutos(x.minutosDecididos) })}</p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:pl-11">
        <input className="h-9 min-w-0 flex-1 rounded-lg border border-input bg-background/50 px-3 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary/50"
          value={motivo} maxLength={500} onChange={(e) => setMotivo(e.target.value)}
          placeholder={t("hr.flex.motivo")} aria-label={t("hr.flex.motivo")} />
        <Button size="sm" variant="outline" className="h-9 rounded-lg" disabled={decidir.isPending} onClick={() => enviar("bien")}>
          <Check className="mr-1 h-4 w-4" />{t("hr.flex.bien")}
        </Button>
        <Button size="sm" variant="outline" className="h-9 rounded-lg" disabled={decidir.isPending} onClick={() => enviar("tarde")}>
          <Clock className="mr-1 h-4 w-4" />{t("hr.flex.tarde")}
        </Button>
        <Button size="sm" variant="outline" className="h-9 rounded-lg text-destructive hover:text-destructive" disabled={decidir.isPending} onClick={() => enviar("rechazado")}>
          {decidir.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <X className="mr-1 h-4 w-4" />}{t("hr.flex.rechazar")}
        </Button>
      </div>
    </li>
  );
}

export function RevisarFlexibles() {
  const { t } = useLanguage();
  const hoy = hoyEnBogota();
  const [rango, setRango] = useState<Rango>(7);
  const [todos, setTodos] = useState(false);
  const desde = sumarDias(hoy, -(rango - 1));
  const q = useRevisarFlexibles(desde, hoy, todos);
  return (
    <section className="vidrio overflow-hidden p-0">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border/50 px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-foreground">{t("hr.flex.bandeja.titulo")}</h2>
          <p className="text-xs text-muted-foreground">{t("hr.flex.bandeja.sub")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {([7, 14] as Rango[]).map((r) => (
            <button key={r} type="button" aria-pressed={rango === r} onClick={() => setRango(r)}
              className={`h-8 rounded-lg px-2.5 text-xs font-medium ${rango === r ? "bg-primary/20 text-foreground ring-1 ring-primary/40" : "bg-foreground/[0.04] text-muted-foreground hover:text-foreground"}`}>
              {t(r === 7 ? "hr.flex.bandeja.semana" : "hr.flex.bandeja.mes")}
            </button>
          ))}
          <button type="button" aria-pressed={todos} onClick={() => setTodos((x) => !x)}
            className={`h-8 rounded-lg px-2.5 text-xs font-medium ${todos ? "bg-primary/20 text-foreground ring-1 ring-primary/40" : "bg-foreground/[0.04] text-muted-foreground hover:text-foreground"}`}>
            {t("hr.flex.bandeja.decididos")}
          </button>
        </div>
      </header>
      {q.isLoading ? (
        <div className="flex justify-center p-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      ) : q.isError ? (
        <div className="flex items-center justify-between gap-3 px-4 py-4 text-sm text-muted-foreground">
          {t("hr.flex.bandeja.error")}
          <Button variant="outline" size="sm" className="rounded-lg" onClick={() => void q.refetch()}><RefreshCw className="mr-1.5 h-3.5 w-3.5" />{t("hr.casos.reintentar")}</Button>
        </div>
      ) : !q.data?.length ? (
        <p className="px-4 py-6 text-sm text-muted-foreground">{t("hr.flex.bandeja.vacia")}</p>
      ) : (
        <ul className="divide-y divide-border/40">
          {q.data.map((x) => <Fila key={`${x.userId}-${x.dia}-${x.tipo}`} x={x} />)}
        </ul>
      )}
    </section>
  );
}
