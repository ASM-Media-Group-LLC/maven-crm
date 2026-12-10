import { Fragment, useMemo, useState } from "react";
import { Archive, ArchiveRestore, Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CAMPO_AJUSTE, CAMPO_NUMERO, CargandoAjuste, FalloAjuste, SELECTOR_AJUSTE } from "@/components/ajustes/PiezasAjustes";
import { VacioArgos } from "@/components/hr/PiezasArgos";
import { AvanceFila, PASTILLA } from "@/components/hr/PiezasShift";
import { BOTON, Chip, ElegirPersonas, Fila, FILAS, PANEL, Tramo } from "@/components/hr/PiezasPlanilla";
import { useLanguage } from "@/hooks/useLanguage";
import { useToast } from "@/hooks/use-toast";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { cn } from "@/lib/utils";
import type { TranslationKey } from "@/lib/i18n";
import { useArchivarExtra, useExtras, usePonerExtra, useSueldos } from "@/hooks/usePlanilla";
import { etiquetaDia, leerMonto, lunesSiguiente, numeroCorto, type EstadoExtra, type ExtrasLista, type ReglaExtra, type TipoExtra } from "@/lib/planilla";

// PLANILLA · pieza 7 (09/12/2026), copiado de Hubstaff (Overtime policies): reglas de
// horas extra con nombre, por día o por semana, cada una con su gente (Posiciones y
// personas). Quien no está en ninguna sigue con la regla de la empresa de arriba.

const TONO: Record<EstadoExtra, string> = { activa: PASTILLA.trabajo, programada: PASTILLA.aviso, archivada: PASTILLA.neutro };
const FILTROS: Array<EstadoExtra | "todas"> = ["activa", "programada", "archivada", "todas"];
const CAMPO = "flex flex-col gap-1 text-xs text-muted-foreground";

/** «Después de 44 h por semana → ×2». */
export function resumenRegla(r: Pick<ReglaExtra, "tipo" | "desde_h" | "factor">, t: (k: TranslationKey, v?: Record<string, string | number>) => string, idioma: string) {
  return t(r.tipo === "dia" ? "hr.planilla.x.resumenDia" : "hr.planilla.x.resumenSemana", { h: numeroCorto(r.desde_h, idioma), f: numeroCorto(r.factor, idioma) });
}

export default function ExtrasGrupo() {
  const { t, language } = useLanguage();
  const lista = useExtras(true);
  const [filtro, setFiltro] = useState<EstadoExtra | "todas">("activa");
  const [abierta, setAbierta] = useState<string | null>(null);
  const [nueva, setNueva] = useState(false);
  if (lista.isLoading) return <Tramo titulo={t("hr.planilla.x.titulo")}><CargandoAjuste /></Tramo>;
  if (lista.isError || !lista.data) {
    return <Tramo titulo={t("hr.planilla.x.titulo")}><FalloAjuste texto={t("hr.planilla.x.error")} boton={t("hr.casos.reintentar")} onReintentar={() => void lista.refetch()} /></Tramo>;
  }
  const d = lista.data;
  const cuenta = (e: EstadoExtra | "todas") => (e === "todas" ? d.reglas.length : d.reglas.filter((r) => r.estado === e).length);
  const filas = filtro === "todas" ? d.reglas : d.reglas.filter((r) => r.estado === filtro);
  return (
    <Tramo titulo={t("hr.planilla.x.titulo")} derecha={d.puedo_cambiar && !nueva ? (
      <Button variant="outline" size="sm" className={BOTON} onClick={() => { setNueva(true); setAbierta(null); }}><Plus className="mr-1.5 h-3.5 w-3.5" />{t("hr.planilla.x.nueva")}</Button>
    ) : null}>
      <p className="text-xs text-muted-foreground">{t("hr.planilla.x.que")}</p>
      {nueva ? <FormularioExtra d={d} onCerrar={() => setNueva(false)} /> : null}
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label={t("hr.planilla.x.titulo")}>
        {FILTROS.map((f) => (
          <button key={f} type="button" role="tab" aria-selected={filtro === f}
            className={cn("h-7 rounded-full px-3 text-xs transition-colors", filtro === f ? "bg-foreground/10 font-semibold text-foreground" : "text-muted-foreground hover:bg-foreground/[0.05]")}
            onClick={() => setFiltro(f)}>
            {t(`hr.planilla.x.f.${f}` as TranslationKey)} · {cuenta(f)}
          </button>
        ))}
      </div>
      {filas.length === 0 ? <VacioArgos>{t(d.reglas.length === 0 ? "hr.planilla.x.vacio" : "hr.planilla.x.vacioFiltro")}</VacioArgos> : (
        <div className={cn(PANEL, FILAS)}>
          {filas.map((r) => (
            <Fragment key={r.id}>
              <Fila sinCara nombre={r.nombre} abierta={abierta === r.id} onClick={() => { setAbierta(abierta === r.id ? null : r.id); setNueva(false); }}
                sub={resumenRegla(r, t, language)}
                medio={
                  <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    <span>{r.alcanza === 1 ? t("hr.planilla.h.unaPersona") : t("hr.planilla.personas", { n: r.alcanza })}</span>
                    {r.posiciones.map((p) => <Chip key={p.id}>{p.nombre}</Chip>)}
                  </span>
                }
                derecha={<AvanceFila arriba={t(`hr.planilla.x.e.${r.estado}` as TranslationKey)} tono={TONO[r.estado]}
                  abajo={r.estado === "archivada" && r.archivada_at ? etiquetaDia(r.archivada_at.slice(0, 10), language) : t("hr.planilla.x.desde", { d: etiquetaDia(r.empieza, language) })} />} />
              {abierta === r.id ? (
                <div className="bg-foreground/[0.02] px-4 py-3">
                  {d.puedo_cambiar && r.estado !== "archivada"
                    ? <FormularioExtra d={d} regla={r} onCerrar={() => setAbierta(null)} />
                    : <DetalleExtra r={r} puede={d.puedo_cambiar} />}
                </div>
              ) : null}
            </Fragment>
          ))}
        </div>
      )}
    </Tramo>
  );
}

/** Solo para leer (o una regla archivada, que se puede sacar del archivo). */
function DetalleExtra({ r, puede }: { r: ReglaExtra; puede: boolean }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const archivar = useArchivarExtra();
  const nombres = [...r.posiciones.map((p) => p.nombre), ...r.personas.map((p) => p.nombre)];
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <span className="min-w-0 flex-1 text-muted-foreground">{nombres.length ? nombres.join(", ") : t("hr.planilla.x.sinGente")}</span>
      {puede && r.estado === "archivada" ? (
        <Button variant="outline" size="sm" className={BOTON} disabled={archivar.isPending}
          onClick={() => archivar.mutate({ id: r.id, archivar: false }, {
            onSuccess: () => toast({ title: t("hr.planilla.x.restaurada", { n: r.nombre }) }),
            onError: (e) => toast({ title: t("hr.planilla.noSePudo"), description: mensajeAmigable(e), variant: "destructive" }),
          })}>
          <ArchiveRestore className="mr-1.5 h-3.5 w-3.5" />{t("hr.planilla.x.restaurar")}
        </Button>
      ) : null}
    </div>
  );
}

function FormularioExtra({ d, regla, onCerrar }: { d: ExtrasLista; regla?: ReglaExtra; onCerrar: () => void }) {
  const { t, language } = useLanguage();
  const { toast } = useToast();
  const gente = useSueldos(true);
  const poner = usePonerExtra();
  const archivar = useArchivarExtra();
  const [nombre, setNombre] = useState(regla?.nombre ?? "");
  const [tipo, setTipo] = useState<TipoExtra>(regla?.tipo ?? "semana");
  const [desde, setDesde] = useState(regla ? numeroCorto(regla.desde_h, language) : "44");
  const [factor, setFactor] = useState(regla ? numeroCorto(regla.factor, language) : "1,5");
  const [empieza, setEmpieza] = useState(regla?.empieza ?? (d.hoy ? lunesSiguiente(d.hoy) : ""));
  const [posiciones, setPosiciones] = useState<Set<string>>(new Set(regla?.posiciones.map((p) => p.id) ?? []));
  const [personas, setPersonas] = useState<Set<string>>(new Set(regla?.personas.map((p) => p.user_id) ?? []));
  const h = leerMonto(desde), f = leerMonto(factor);
  const tope = tipo === "dia" ? 24 : 168;
  const ok = nombre.trim().length > 0 && h != null && h > 0 && h < tope && f != null && f > 0 && f <= 5 && !!empieza;
  // Quién ya está en otra regla del mismo tipo: se avisa antes de guardar.
  const ocupadas = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of d.reglas) {
      if (r.id === regla?.id || r.tipo !== tipo || r.estado === "archivada") continue;
      for (const p of r.personas) m.set(p.user_id, r.nombre);
      for (const p of r.posiciones) m.set(p.id, r.nombre);
    }
    return m;
  }, [d.reglas, regla?.id, tipo]);
  const fallo = (e: unknown) => toast({ title: t("hr.planilla.noSePudo"), description: mensajeAmigable(e), variant: "destructive" });
  const guardar = () => {
    if (!ok) return;
    poner.mutate({ id: regla?.id ?? null, nombre, tipo, desde_h: h!, factor: f!, empieza, posiciones: [...posiciones], personas: [...personas] }, {
      onSuccess: () => { toast({ title: t("hr.planilla.x.guardada", { n: nombre.trim() }) }); onCerrar(); },
      onError: fallo,
    });
  };
  const alternarPos = (id: string) => { const n = new Set(posiciones); if (n.has(id)) n.delete(id); else n.add(id); setPosiciones(n); };
  const vista = ok ? resumenRegla({ tipo, desde_h: h!, factor: f! }, t, language) : null;
  return (
    <div className={cn(regla ? "" : cn(PANEL, "p-4"), "flex flex-col gap-3")}>
      {regla ? null : <div className="text-sm font-semibold">{t("hr.planilla.x.nueva")}</div>}
      <div className="flex flex-wrap items-end gap-3">
        <label className={cn(CAMPO, "min-w-[12rem] flex-1")}>{t("hr.planilla.x.nombre")}
          <input className={CAMPO_AJUSTE} value={nombre} maxLength={60} onChange={(e) => setNombre(e.target.value)} placeholder={t("hr.planilla.x.nombreEj")} />
        </label>
        <label className={CAMPO}>{t("hr.planilla.x.tipo")}
          <select className={SELECTOR_AJUSTE} value={tipo} onChange={(e) => setTipo(e.target.value as TipoExtra)}>
            <option value="semana">{t("hr.planilla.x.porSemana")}</option>
            <option value="dia">{t("hr.planilla.x.porDia")}</option>
          </select>
        </label>
        <label className={CAMPO}>{t(tipo === "dia" ? "hr.planilla.r.pasaDia" : "hr.planilla.r.pasaSemana")}
          <span className="flex items-center gap-2"><input className={`${CAMPO_NUMERO} w-20`} inputMode="decimal" value={desde} onChange={(e) => setDesde(e.target.value)} aria-invalid={desde !== "" && (h == null || h <= 0 || h >= tope)} /><span>{t("hr.planilla.r.horas")}</span></span>
        </label>
        <label className={CAMPO}>{t("hr.planilla.r.sePaga")}
          <span className="flex items-center gap-2"><input className={`${CAMPO_NUMERO} w-20`} inputMode="decimal" value={factor} onChange={(e) => setFactor(e.target.value)} aria-invalid={factor !== "" && (f == null || f <= 0 || f > 5)} /><span>{t("hr.planilla.r.veces")}</span></span>
        </label>
        <label className={CAMPO}>{t("hr.planilla.x.empieza")}
          <input type="date" className={cn(CAMPO_AJUSTE, "w-44")} value={empieza} onChange={(e) => setEmpieza(e.target.value)} />
        </label>
      </div>
      {vista ? <p className="text-xs text-muted-foreground">{vista}{tipo === "semana" ? ` · ${t("hr.planilla.x.semanaQue")}` : ""}</p> : null}
      <div className={CAMPO}>{t("hr.planilla.x.posiciones")}
        {d.posiciones.length === 0 ? <span>{t("hr.planilla.x.sinPosiciones")}</span> : (
          <div className="flex flex-wrap gap-1.5">
            {d.posiciones.map((p) => {
              const en = ocupadas.get(p.id), si = posiciones.has(p.id);
              return (
                <button key={p.id} type="button" aria-pressed={si} disabled={!!en && !si} title={en ? t("hr.planilla.x.yaEn", { r: en }) : undefined}
                  className={cn("h-7 rounded-full border px-3 text-xs transition-colors disabled:opacity-50",
                    si ? "border-transparent bg-foreground/10 font-semibold text-foreground" : "border-border/60 text-muted-foreground hover:bg-foreground/[0.05]")}
                  onClick={() => alternarPos(p.id)}>
                  {p.nombre} · {p.personas}{en && !si ? ` · ${t("hr.planilla.x.yaEn", { r: en })}` : ""}
                </button>
              );
            })}
          </div>
        )}
      </div>
      <div className={CAMPO}>{t("hr.planilla.x.personas")}
        {gente.isLoading ? <CargandoAjuste /> : (
          <ElegirPersonas elegidas={personas} onCambio={setPersonas}
            gente={(gente.data ?? []).map((g) => {
              const en = ocupadas.get(g.user_id);
              return { user_id: g.user_id, nombre: g.nombre, posicion: g.posicion, nota: en ? t("hr.planilla.x.yaEn", { r: en }) : undefined, bloqueada: !!en && !personas.has(g.user_id) };
            })} />
        )}
        <span>{t("hr.planilla.x.personaManda")}</span>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" className={BOTON} disabled={!ok || poner.isPending} onClick={guardar}>
          {poner.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : t("common.save")}
        </Button>
        <Button variant="ghost" size="sm" className={BOTON} onClick={onCerrar}>{t("common.cancel")}</Button>
        {regla ? (
          <Button variant="ghost" size="sm" className={cn(BOTON, "ml-auto")} disabled={archivar.isPending}
            onClick={() => archivar.mutate({ id: regla.id, archivar: true }, { onSuccess: () => { toast({ title: t("hr.planilla.x.archivada", { n: regla.nombre }) }); onCerrar(); }, onError: fallo })}>
            <Archive className="mr-1.5 h-3.5 w-3.5" />{t("hr.planilla.x.archivar")}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
