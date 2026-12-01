import { useState } from "react";
import { BarraCargando } from "@/components/ui/BarraCargando";
import { CalendarClock, Check, Clock, Loader2, X } from "lucide-react";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { humano, PANEL, RENGLONES } from "@/components/hr/PiezasPersona";
import { PASTILLA } from "@/components/hr/PiezasShift";
import { CARGANDO, CabezaBloque, FalloArgos, FranjaNumeros, MarcoArgos, Pildora, VacioArgos } from "@/components/hr/PiezasArgos";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/UserAvatar";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/hooks/useLanguage";
import type { TranslationKey } from "@/lib/i18n";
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
    onError: (e) => toast({ title: t("hr.flex.noSeGuardo"), description: mensajeAmigable(e), variant: "destructive" }),
  });
  const detalle = [
    x.opcion ? x.opcion : null,
    x.entro ? t("hr.flex.entro", { h: horaBogota(x.entro) }) : null,
    x.salio ? t("hr.flex.salio", { h: horaBogota(x.salio) }) : null,
    x.horasMin != null ? t("hr.flex.marcadas", { d: humano(t, x.horasMin) }) : null,
  ].filter(Boolean).join(" · ");
  return (
    <li className="flex flex-col gap-3 px-4 py-4">
      <div className="flex min-w-0 items-start gap-3">
        <UserAvatar name={x.nombre} src={x.avatarUrl ?? undefined} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-sm font-semibold text-foreground">{x.nombre}</span>
            <span className="text-xs text-muted-foreground first-letter:uppercase">{dia}</span>
            {/* La pastilla del ámbar de la leyenda (algo raro, no grave). */}
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${PASTILLA.sinCamara}`}>
              {t(RARO[x.tipo])}{x.minutos > 0 ? ` · ${humano(t, x.minutos)}` : ""}
            </span>
          </p>
          {detalle && <p className="truncate text-[11px] text-muted-foreground">{detalle}</p>}
          {x.estado !== "pendiente" && x.decididoPor && (
            <p className="text-[11px] text-muted-foreground">
              {t(DECIDIDO[x.estado], { n: x.decididoPor })}{x.motivo ? ` · ${x.motivo}` : ""}
            </p>
          )}
          {x.estado === "pendiente" && x.minutosDecididos != null && (
            <p className="text-[11px] text-muted-foreground">{t("hr.flex.crecio", { d: humano(t, x.minutosDecididos) })}</p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:pl-11">
        <input className="h-9 min-w-0 flex-1 basis-48 rounded-full border border-border/50 bg-transparent px-4 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          value={motivo} maxLength={500} onChange={(e) => setMotivo(e.target.value)}
          placeholder={t("hr.flex.motivo")} aria-label={t("hr.flex.motivo")} />
        <Button size="sm" variant="outline" className="h-9 rounded-full" disabled={decidir.isPending} onClick={() => enviar("bien")}>
          <Check className="mr-1 h-4 w-4" />{t("hr.flex.bien")}
        </Button>
        <Button size="sm" variant="outline" className="h-9 rounded-full" disabled={decidir.isPending} onClick={() => enviar("tarde")}>
          <Clock className="mr-1 h-4 w-4" />{t("hr.flex.tarde")}
        </Button>
        <Button size="sm" variant="outline" className="h-9 rounded-full text-destructive hover:text-destructive" disabled={decidir.isPending} onClick={() => enviar("rechazado")}>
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
  const filas = q.data ?? [];
  const pendientes = filas.filter((x) => x.estado === "pendiente");
  const minutosPend = pendientes.reduce((n, x) => n + (x.horasMin ?? 0), 0);
  return (
    <MarcoArgos>
      <CabezaBloque repiteLaPestana
        icono={<CalendarClock />}
        titulo={t("hr.flex.bandeja.titulo")}
        sub={t("hr.flex.bandeja.sub")}
        derecha={<>
          <Pildora
            valor={rango === 7 ? "7" : "14"}
            onCambio={(k) => setRango(k === "7" ? 7 : 14)}
            fichas={[{ k: "7", etq: t("hr.flex.bandeja.semana") }, { k: "14", etq: t("hr.flex.bandeja.mes") }]}
          />
          <Pildora
            valor={todos ? "si" : null}
            onCambio={() => setTodos((x) => !x)}
            fichas={[{ k: "si", etq: t("hr.flex.bandeja.decididos") }]}
          />
        </>}
      />
      {q.isLoading ? (
        <BarraCargando />
      ) : q.isError ? (
        <FalloArgos texto={t("hr.flex.bandeja.error")} boton={t("hr.casos.reintentar")} onReintentar={() => void q.refetch()} />
      ) : !filas.length ? (
        <VacioArgos icono={<CalendarClock />}>{t("hr.flex.bandeja.vacia")}</VacioArgos>
      ) : (
        <>
          {/* Los números, en la franja de Shift: cuántos días faltan por decidir, de cuánta
              gente y cuántas horas marcadas esperan (en horas humanas). */}
          <FranjaNumeros casillas={[
            { k: "pend", etq: t("hr.flex.num.porDecidir"), valor: String(pendientes.length), punto: pendientes.length ? "bg-warning" : null },
            { k: "gente", etq: t("hr.flex.num.personas"), valor: String(new Set(pendientes.map((x) => x.userId)).size) },
            { k: "horas", etq: t("hr.flex.num.horas"), valor: humano(t, minutosPend) },
          ]} />
          <ul className={`${PANEL} ${RENGLONES}`}>
            {filas.map((x) => <Fila key={`${x.userId}-${x.dia}-${x.tipo}`} x={x} />)}
          </ul>
        </>
      )}
    </MarcoArgos>
  );
}
