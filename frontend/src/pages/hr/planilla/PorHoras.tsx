import { useMemo, useState } from "react";
import { Check, Loader2, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { CAMPO_AJUSTE, CargandoAjuste, FalloAjuste, SELECTOR_AJUSTE } from "@/components/ajustes/PiezasAjustes";
import { BOTON_ICONO, VacioArgos } from "@/components/hr/PiezasArgos";
import { AvanceFila, PASTILLA } from "@/components/hr/PiezasShift";
import { BOTON, Chip, Fila, FILAS, PANEL, Tramo } from "@/components/hr/PiezasPlanilla";
import { useLanguage } from "@/hooks/useLanguage";
import { useToast } from "@/hooks/use-toast";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { cn } from "@/lib/utils";
import type { TranslationKey } from "@/lib/i18n";
import {
  useFrecuencias, useHorasPorPagar, usePagarHoras, usePagarLinea, usePonerFrecuencia, useQuitarPagoHoras, type AjustesPlanilla,
} from "@/hooks/usePlanilla";
import {
  FRECUENCIAS, dinero, etiquetaDia, hoyBogota, horasHumanas, pagablesPorHoras, periodoAnterior, periodoDe,
  type Estado, type Frecuencia, type GrupoFrecuencia, type LineaHoras, type LineaPlanilla, type PagoPorHoras, type Periodo,
} from "@/lib/planilla";

// PLANILLA · pieza 6 (09/12/2026), copiado de Hubstaff: a cada persona se le puede pagar
// con otra frecuencia que la de la empresa; se puede pagar por horas a quien se elija,
// en las fechas que se elijan; y dentro de un período se marca pagado persona por persona.
// Maven NO mueve dinero: solo deja anotado.

const CAMPO = "flex flex-col gap-1 text-xs text-muted-foreground";

/** En «Período»: de qué grupo se ve la planilla. Solo sale si hay más de un grupo. */
export function ElegirGrupo({ grupos, valor, onCambio }: { grupos: GrupoFrecuencia[]; valor: Frecuencia; onCambio: (f: Frecuencia) => void }) {
  const { t } = useLanguage();
  if (grupos.length < 2) return null;
  return (
    <select className={SELECTOR_AJUSTE} value={valor} aria-label={t("hr.planilla.h.grupo")} title={t("hr.planilla.h.grupo")} onChange={(e) => onCambio(e.target.value as Frecuencia)}>
      {grupos.map((g) => (
        <option key={g.frecuencia} value={g.frecuencia}>
          {t(`hr.planilla.frec.${g.frecuencia}` as TranslationKey)} · {g.personas === 1 ? t("hr.planilla.h.unaPersona") : t("hr.planilla.personas", { n: g.personas })}
        </option>
      ))}
    </select>
  );
}

/** En «Sueldos», al abrir a una persona: cada cuánto se le paga a ELLA. */
export function CadaCuantoPersona({ uid, nombre }: { uid: string; nombre: string }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const lista = useFrecuencias(true);
  const poner = usePonerFrecuencia();
  if (!lista.data) return null;
  const propia = lista.data.personas.find((p) => p.user_id === uid)?.frecuencia ?? null;
  const cambiar = (v: string) => poner.mutate({ uid, frecuencia: v === "" ? null : (v as Frecuencia) }, {
    onSuccess: () => toast({ title: t("hr.planilla.h.frecGuardada", { n: nombre }) }),
    onError: (e) => toast({ title: t("hr.planilla.noSePudo"), description: mensajeAmigable(e), variant: "destructive" }),
  });
  return (
    <label className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span>{t("hr.planilla.h.cadaCuantoPersona")}</span>
      <select className={SELECTOR_AJUSTE} value={propia ?? ""} disabled={!lista.data.puedo_cambiar || poner.isPending} onChange={(e) => cambiar(e.target.value)}>
        <option value="">{t("hr.planilla.h.comoEmpresa", { f: t(`hr.planilla.frec.${lista.data.empresa}` as TranslationKey) })}</option>
        {FRECUENCIAS.filter((f) => f !== lista.data.empresa).map((f) => <option key={f} value={f}>{t(`hr.planilla.frec.${f}` as TranslationKey)}</option>)}
      </select>
      {propia ? <Chip>{t("hr.planilla.h.excepcion")}</Chip> : null}
    </label>
  );
}

/** En «Período», al abrir a una persona de un período congelado o pagado: su pago. */
export function PagadoPersona({ periodo, l, estado, puede }: { periodo: Periodo; l: LineaPlanilla; estado: Estado; puede: boolean }) {
  const { t, language } = useLanguage();
  const { toast } = useToast();
  const pagar = usePagarLinea();
  const [abierto, setAbierto] = useState(false);
  const [fecha, setFecha] = useState(hoyBogota());
  const [nota, setNota] = useState("");
  if (estado !== "congelada" && estado !== "pagada") return null;
  if (l.total == null) return null;
  const fallo = (e: unknown) => toast({ title: t("hr.planilla.noSePudo"), description: mensajeAmigable(e), variant: "destructive" });
  if (l.pagada_at) {
    return (
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <Chip tono={PASTILLA.trabajo}><Check className="mr-1 inline h-3 w-3" />{t("hr.planilla.h.pagado")}</Chip>
        <span className="text-xs text-muted-foreground">
          {l.pagada_fecha ? t("hr.planilla.pagadaEl", { d: etiquetaDia(l.pagada_fecha, language) }) : ""}{l.pagada_nota ? ` · ${l.pagada_nota}` : ""}
        </span>
        {puede ? (
          <Button variant="ghost" size="sm" className={BOTON} disabled={pagar.isPending}
            onClick={() => pagar.mutate({ periodo, uid: l.user_id, pagada: false }, { onSuccess: () => toast({ title: t("hr.planilla.h.pagoQuitado", { n: l.nombre }) }), onError: fallo })}>
            <Undo2 className="mr-1.5 h-3.5 w-3.5" />{t("hr.planilla.h.quitarPagado")}
          </Button>
        ) : null}
      </div>
    );
  }
  if (!puede) return <div className="mt-3"><Chip tono={PASTILLA.sinCamara}>{t("hr.planilla.h.porPagar")}</Chip></div>;
  if (!abierto) {
    return <Button variant="outline" size="sm" className={cn(BOTON, "mt-3")} onClick={() => setAbierto(true)}><Check className="mr-1.5 h-3.5 w-3.5" />{t("hr.planilla.h.marcarPagado")}</Button>;
  }
  return (
    <div className="mt-3 flex flex-wrap items-end gap-3">
      <label className={CAMPO}>{t("hr.planilla.fechaPago")}
        <input type="date" className={cn(CAMPO_AJUSTE, "w-44")} value={fecha} onChange={(e) => setFecha(e.target.value)} />
      </label>
      <label className={cn(CAMPO, "min-w-[12rem] flex-1")}>{t("hr.planilla.notaPago")}
        <input className={CAMPO_AJUSTE} value={nota} maxLength={200} onChange={(e) => setNota(e.target.value)} placeholder={t("hr.planilla.notaPagoEj")} />
      </label>
      <Button size="sm" className={BOTON} disabled={!fecha || pagar.isPending}
        onClick={() => pagar.mutate({ periodo, uid: l.user_id, pagada: true, fecha, nota }, { onSuccess: () => { setAbierto(false); toast({ title: t("hr.planilla.h.pagoMarcado", { n: l.nombre }) }); }, onError: fallo })}>
        {pagar.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : t("hr.planilla.h.marcarPagado")}
      </Button>
      <Button variant="ghost" size="sm" className={BOTON} onClick={() => setAbierto(false)}>{t("common.cancel")}</Button>
    </div>
  );
}

function motivoDe(l: LineaHoras): TranslationKey | null {
  if (l.choque === "pago_horas") return "hr.planilla.h.yaPorHoras";
  if (l.choque === "planilla") return "hr.planilla.h.yaEnPlanilla";
  if (l.falta) return `hr.planilla.f.${l.falta}` as TranslationKey;
  return null;
}

/** En «Pagos»: pagar por horas a quien se elija, en las fechas que se elijan. */
export function PagarPorHoras({ ajustes, pagos }: { ajustes: AjustesPlanilla; pagos: PagoPorHoras[] }) {
  const { t, language } = useLanguage();
  const { toast } = useToast();
  // Por defecto: la semana pasada, de lunes a domingo.
  const [rango, setRango] = useState<Periodo>(() => periodoAnterior(periodoDe(hoyBogota(), "semanal"), "semanal"));
  const [elegidas, setElegidas] = useState<Set<string>>(new Set());
  const [fecha, setFecha] = useState(hoyBogota());
  const [nota, setNota] = useState("");
  const valido = !!rango.desde && !!rango.hasta && rango.hasta.localeCompare(rango.desde) >= 0;
  const horas = useHorasPorPagar(valido ? rango : null);
  const pagar = usePagarHoras();
  const quitar = useQuitarPagoHoras();
  const lineas = useMemo(() => horas.data?.lineas ?? [], [horas.data]);
  const pagables = useMemo(() => pagablesPorHoras(lineas), [lineas]);
  const marcadas = pagables.filter((l) => elegidas.has(l.user_id));
  const porMoneda = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of marcadas) m.set(l.moneda ?? "", (m.get(l.moneda ?? "") ?? 0) + Number(l.total));
    return [...m.entries()].map(([moneda, total]) => dinero(total, moneda, language)).join(" · ");
  }, [marcadas, language]);
  const fallo = (e: unknown) => toast({ title: t("hr.planilla.noSePudo"), description: mensajeAmigable(e), variant: "destructive" });
  const cambiarRango = (x: Partial<Periodo>) => { setRango({ ...rango, ...x }); setElegidas(new Set()); };
  const alternar = (uid: string) => { const s = new Set(elegidas); if (s.has(uid)) s.delete(uid); else s.add(uid); setElegidas(s); };
  const todas = pagables.length > 0 && marcadas.length === pagables.length;
  const guardar = () => pagar.mutate({ uids: marcadas.map((l) => l.user_id), periodo: rango, fecha, nota }, {
    onSuccess: (n) => { setElegidas(new Set()); setNota(""); toast({ title: t("hr.planilla.h.pagadas", { n }) }); },
    onError: fallo,
  });
  const puedePagar = ajustes.puedo_aprobar && horas.data?.terminado === true;

  return (
    <Tramo titulo={t("hr.planilla.h.titulo")}>
      <p className="text-xs text-muted-foreground">{t("hr.planilla.h.que")}</p>
      <div className="flex flex-wrap items-end gap-3">
        <label className={CAMPO}>{t("hr.planilla.h.desde")}
          <input type="date" className={cn(CAMPO_AJUSTE, "w-44")} value={rango.desde} max={rango.hasta} onChange={(e) => cambiarRango({ desde: e.target.value })} />
        </label>
        <label className={CAMPO}>{t("hr.planilla.h.hasta")}
          <input type="date" className={cn(CAMPO_AJUSTE, "w-44")} value={rango.hasta} min={rango.desde} onChange={(e) => cambiarRango({ hasta: e.target.value })} />
        </label>
        {pagables.length > 0 ? (
          <Button variant="ghost" size="sm" className={BOTON} onClick={() => setElegidas(todas ? new Set() : new Set(pagables.map((l) => l.user_id)))}>
            {t(todas ? "hr.planilla.h.ninguna" : "hr.planilla.h.todas")}
          </Button>
        ) : null}
      </div>
      {!valido ? <VacioArgos>{t("hr.planilla.h.rangoMal")}</VacioArgos>
        : horas.isLoading ? <CargandoAjuste />
        : horas.isError ? <FalloAjuste texto={mensajeAmigable(horas.error)} boton={t("hr.casos.reintentar")} onReintentar={() => void horas.refetch()} />
        : lineas.length === 0 ? <VacioArgos>{t("hr.planilla.h.nadie")}</VacioArgos> : (
          <div className={cn(PANEL, FILAS)}>
            {lineas.map((l) => {
              const motivo = motivoDe(l);
              const libre = motivo == null && Number(l.total) > 0;
              return (
                <label key={l.user_id} className={cn("flex min-h-[52px] items-center gap-3 px-4 py-2.5 text-sm", libre ? "cursor-pointer" : "opacity-70")}>
                  <Checkbox checked={elegidas.has(l.user_id)} disabled={!libre} onCheckedChange={() => alternar(l.user_id)} aria-label={l.nombre} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{l.nombre}</span>
                    <span className="block truncate text-xs tabular-nums text-muted-foreground">
                      {horasHumanas(l.horas_seg)}{l.monto != null && l.moneda ? ` · ${t("hr.planilla.porHora", { m: dinero(Number(l.monto), l.moneda, language) })}` : ""}
                    </span>
                  </span>
                  {motivo ? <Chip tono={PASTILLA.sinCamara}>{t(motivo)}</Chip> : null}
                  <span className="w-36 shrink-0 text-right font-semibold tabular-nums">{l.moneda ? dinero(Number(l.total), l.moneda, language) : "—"}</span>
                </label>
              );
            })}
          </div>
        )}
      {valido && horas.data && !horas.data.terminado ? <p className="text-xs text-muted-foreground">{t("hr.planilla.h.noTermina")}</p> : null}
      {marcadas.length > 0 ? (
        puedePagar ? (
          <div className={cn(PANEL, "flex flex-wrap items-end gap-3 p-4")}>
            <div className="min-w-[10rem]">
              <div className="text-sm font-semibold tabular-nums">{porMoneda}</div>
              <div className="text-xs text-muted-foreground">{marcadas.length === 1 ? t("hr.planilla.h.unaPersona") : t("hr.planilla.personas", { n: marcadas.length })}</div>
            </div>
            <label className={CAMPO}>{t("hr.planilla.fechaPago")}
              <input type="date" className={cn(CAMPO_AJUSTE, "w-44")} value={fecha} onChange={(e) => setFecha(e.target.value)} />
            </label>
            <label className={cn(CAMPO, "min-w-[12rem] flex-1")}>{t("hr.planilla.notaPago")}
              <input className={CAMPO_AJUSTE} value={nota} maxLength={200} onChange={(e) => setNota(e.target.value)} placeholder={t("hr.planilla.notaPagoEj")} />
            </label>
            <Button size="sm" className={BOTON} disabled={!fecha || pagar.isPending} onClick={guardar}>
              {pagar.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : t("hr.planilla.h.anotar")}
            </Button>
          </div>
        ) : <p className="text-xs text-muted-foreground">{t(ajustes.puedo_aprobar ? "hr.planilla.h.noTermina" : "hr.planilla.h.soloAprueba")}</p>
      ) : null}

      {pagos.length > 0 ? (
        <div className={cn(PANEL, FILAS)}>
          {pagos.map((p) => (
            <Fila key={p.id} sinCara nombre={p.persona ?? "—"}
              sub={[t("hr.planilla.h.pagoPorHoras"), `${etiquetaDia(p.desde, language)} – ${etiquetaDia(p.hasta, language)}`, horasHumanas(p.horas_seg), p.nota, p.por ? t("hr.planilla.p.loAnoto", { q: p.por }) : null].filter(Boolean).join(" · ")}
              medio={<span className="text-sm font-semibold tabular-nums">{dinero(Number(p.total), p.moneda, language)}</span>}
              derecha={
                <span className="flex items-center gap-2">
                  <AvanceFila arriba={t("hr.planilla.p.anotado")} abajo={etiquetaDia(p.fecha, language)} tono={PASTILLA.trabajo} />
                  {ajustes.puedo_aprobar ? (
                    <button type="button" className={BOTON_ICONO} aria-label={t("hr.planilla.h.quitarPago")} title={t("hr.planilla.h.quitarPago")} disabled={quitar.isPending}
                      onClick={(e) => { e.stopPropagation(); quitar.mutate(p.id, { onSuccess: () => toast({ title: t("hr.planilla.h.pagoBorrado") }), onError: fallo }); }}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  ) : null}
                </span>
              } />
          ))}
        </div>
      ) : null}
      <p className="text-xs text-muted-foreground">{t("hr.planilla.h.nota")}</p>
    </Tramo>
  );
}
