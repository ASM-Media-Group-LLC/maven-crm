import { useState } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { CAMPO_AJUSTE, CAMPO_NUMERO, CargandoAjuste, FalloAjuste, SELECTOR_AJUSTE } from "@/components/ajustes/PiezasAjustes";
import { BOTON_ICONO, VacioArgos } from "@/components/hr/PiezasArgos";
import { PASTILLA } from "@/components/hr/PiezasShift";
import { BOTON, Chip, FILAS, PANEL, Tramo } from "@/components/hr/PiezasPlanilla";
import { useLanguage } from "@/hooks/useLanguage";
import { useToast } from "@/hooks/use-toast";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { cn } from "@/lib/utils";
import {
  usePonerFeriado, usePonerReglasMas, usePonerTope, useQuitarFeriado, useReglasMas, useSueldos, useTopesPasados,
  type LimiteAccion, type ReglasMas, type Tope,
} from "@/hooks/usePlanilla";
import { etiquetaDia, horasHumanas, hoyBogota, leerMonto } from "@/lib/planilla";

// PLANILLA · REGLAS, pieza 3 (09/12/2026): hora doble, feriado trabajado, tope de
// horas (empresa y persona) y feriados. Copiado de Hubstaff (Overtime policies,
// Limits, Holidays). Todo nace apagado. Las reglas de pago las cambia quien
// aprueba; los topes y los feriados, quien gestiona la planilla.

const RENGLON = "flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 text-sm";
const texto = (n: number | null | undefined) => (n == null ? "" : String(n).replace(".", ","));
/** Vacío = sin valor; si hay algo escrito tiene que ser un número dentro del rango. */
function leerHoras(s: string, max: number): { ok: boolean; n: number | null } {
  if (s.trim() === "") return { ok: true, n: null };
  const n = leerMonto(s);
  return { ok: n != null && n > 0 && n <= max, n: n ?? null };
}
function haceDias(hoy: string, n: number): string {
  const d = new Date(`${hoy}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

export default function ReglasMasVista() {
  const { t } = useLanguage();
  const q = useReglasMas(true);
  if (q.isLoading) return <CargandoAjuste />;
  if (q.isError) return <FalloAjuste texto={t("hr.planilla.m.error")} boton={t("hr.casos.reintentar")} onReintentar={() => void q.refetch()} />;
  if (!q.data) return null;
  return (
    <>
      <Pago r={q.data} />
      <Topes r={q.data} />
      <Feriados r={q.data} />
    </>
  );
}

function useAvisos() {
  const { t } = useLanguage();
  const { toast } = useToast();
  return {
    bien: () => toast({ title: t("hr.planilla.reglasGuardadas") }),
    mal: (e: unknown) => toast({ title: t("hr.planilla.noSePudo"), description: mensajeAmigable(e), variant: "destructive" }),
  };
}

function Pago({ r }: { r: ReglasMas }) {
  const { t } = useLanguage();
  const aviso = useAvisos();
  const poner = usePonerReglasMas();
  const puede = r.puedo_reglas;
  const [desde, setDesde] = useState(texto(r.doble_desde_h));
  const [factor, setFactor] = useState(texto(r.doble_factor));
  const [feriado, setFeriado] = useState(texto(r.feriado_factor));
  const d = leerHoras(desde, 24), nF = leerMonto(factor), nH = leerMonto(feriado);
  const enRango = (n: number | null) => n != null && n >= 1 && n <= 5;
  const valido = d.ok && enRango(nF) && enRango(nH);
  const cambio = d.n !== (r.doble_desde_h == null ? null : Number(r.doble_desde_h)) || nF !== Number(r.doble_factor) || nH !== Number(r.feriado_factor);
  const guardar = () => poner.mutate({ doble_desde_h: d.n, doble_factor: nF!, feriado_factor: nH!, limite_accion: r.limite_accion }, { onSuccess: aviso.bien, onError: aviso.mal });
  return (
    <Tramo titulo={t("hr.planilla.m.doble")}>
      <div className={cn(PANEL, FILAS)}>
        <label className={RENGLON}>
          <span>{t("hr.planilla.m.dobleDesde")}<span className="block text-xs text-muted-foreground">{t("hr.planilla.m.dobleDesdeQue")}</span></span>
          <span className="flex items-center gap-2"><input className={`${CAMPO_NUMERO} w-20`} inputMode="decimal" value={desde} disabled={!puede} aria-invalid={!d.ok} onChange={(e) => setDesde(e.target.value)} /><span className="text-xs text-muted-foreground">{t("hr.planilla.m.horas")}</span></span>
        </label>
        <label className={RENGLON}>
          <span>{t("hr.planilla.m.dobleFactor")}</span>
          <span className="flex items-center gap-2"><input className={`${CAMPO_NUMERO} w-20`} inputMode="decimal" value={factor} disabled={!puede} aria-invalid={!enRango(nF)} onChange={(e) => setFactor(e.target.value)} /><span className="text-xs text-muted-foreground">{t("hr.planilla.m.veces")}</span></span>
        </label>
        <label className={RENGLON}>
          <span>{t("hr.planilla.m.feriadoFactor")}</span>
          <span className="flex items-center gap-2"><input className={`${CAMPO_NUMERO} w-20`} inputMode="decimal" value={feriado} disabled={!puede} aria-invalid={!enRango(nH)} onChange={(e) => setFeriado(e.target.value)} /><span className="text-xs text-muted-foreground">{t("hr.planilla.m.veces")}</span></span>
        </label>
      </div>
      {puede ? (
        <div className="flex justify-end">
          <Button size="sm" className={BOTON} disabled={!cambio || !valido || poner.isPending} onClick={guardar}>
            {poner.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : t("common.save")}
          </Button>
        </div>
      ) : null}
    </Tramo>
  );
}

function CamposTope({ semana, dia, onSemana, onDia }: { semana: string; dia: string; onSemana: (s: string) => void; onDia: (s: string) => void }) {
  const { t } = useLanguage();
  return (
    <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <input className={`${CAMPO_NUMERO} w-16`} inputMode="decimal" value={semana} aria-label={t("hr.planilla.m.porSemana")} aria-invalid={!leerHoras(semana, 168).ok} onChange={(e) => onSemana(e.target.value)} />
      <span>{t("hr.planilla.m.porSemana")}</span>
      <input className={`${CAMPO_NUMERO} w-16`} inputMode="decimal" value={dia} aria-label={t("hr.planilla.m.porDia")} aria-invalid={!leerHoras(dia, 24).ok} onChange={(e) => onDia(e.target.value)} />
      <span>{t("hr.planilla.m.porDia")}</span>
    </span>
  );
}

function Topes({ r }: { r: ReglasMas }) {
  const { t, language } = useLanguage();
  const aviso = useAvisos();
  const ponerTope = usePonerTope();
  const ponerReglas = usePonerReglasMas();
  const gente = useSueldos(true);
  const hoy = hoyBogota();
  const pasados = useTopesPasados(haceDias(hoy, 30), hoy, true);
  const [semana, setSemana] = useState(texto(r.limite_empresa?.semana_h));
  const [dia, setDia] = useState(texto(r.limite_empresa?.dia_h));
  const [quien, setQuien] = useState("");
  const [pSemana, setPSemana] = useState("");
  const [pDia, setPDia] = useState("");
  const s = leerHoras(semana, 168), d = leerHoras(dia, 24), ps = leerHoras(pSemana, 168), pd = leerHoras(pDia, 24);
  const num = (n: number | null | undefined) => (n == null ? null : Number(n));
  const cambio = s.n !== num(r.limite_empresa?.semana_h) || d.n !== num(r.limite_empresa?.dia_h);
  const horas = (n: number | null) => (n == null ? t("hr.planilla.m.sinTope") : horasHumanas(Math.round(Number(n) * 3600)));
  const guardar = (uid: string | null, x: Tope, despues?: () => void) => ponerTope.mutate({ uid, semana_h: x.semana_h, dia_h: x.dia_h }, { onSuccess: () => { aviso.bien(); despues?.(); }, onError: aviso.mal });
  const conTope = new Set(r.limites.map((l) => l.user_id));
  return (
    <Tramo titulo={t("hr.planilla.m.topes")}>
      <div className={cn(PANEL, FILAS)}>
        <div className={RENGLON}>
          <span>{t("hr.planilla.m.topeEmpresa")}</span>
          <span className="flex flex-wrap items-center gap-3">
            <CamposTope semana={semana} dia={dia} onSemana={setSemana} onDia={setDia} />
            <Button size="sm" variant="outline" className={BOTON} disabled={!cambio || !s.ok || !d.ok || ponerTope.isPending} onClick={() => guardar(null, { semana_h: s.n, dia_h: d.n })}>{t("common.save")}</Button>
          </span>
        </div>
        <label className={RENGLON}>
          <span>{t("hr.planilla.m.alPasar")}</span>
          <select className={SELECTOR_AJUSTE} value={r.limite_accion} disabled={!r.puedo_reglas || ponerReglas.isPending}
            onChange={(e) => ponerReglas.mutate({ doble_desde_h: num(r.doble_desde_h), doble_factor: Number(r.doble_factor), feriado_factor: Number(r.feriado_factor), limite_accion: e.target.value as LimiteAccion }, { onSuccess: aviso.bien, onError: aviso.mal })}>
            <option value="avisar">{t("hr.planilla.m.avisar")}</option>
            <option value="no_pagar">{t("hr.planilla.m.noPagar")}</option>
          </select>
        </label>
        {r.limites.map((l) => (
          <div key={l.user_id} className={RENGLON}>
            <span className="min-w-0 truncate font-medium">{l.nombre}</span>
            <span className="flex items-center gap-3 text-xs text-muted-foreground">
              {t("hr.planilla.m.topeDe", { s: horas(num(l.semana_h)), d: horas(num(l.dia_h)) })}
              <button type="button" className={BOTON_ICONO} disabled={ponerTope.isPending} aria-label={t("hr.planilla.m.quitarTope")} title={t("hr.planilla.m.quitarTope")} onClick={() => guardar(l.user_id, { semana_h: null, dia_h: null })}>
                <Trash2 className="h-4 w-4" />
              </button>
            </span>
          </div>
        ))}
        <div className={RENGLON}>
          <span className="flex flex-wrap items-center gap-2">
            <span>{t("hr.planilla.m.topePersona")}</span>
            <select className={SELECTOR_AJUSTE} value={quien} aria-label={t("hr.planilla.m.eligePersona")} onChange={(e) => setQuien(e.target.value)}>
              <option value="">{t("hr.planilla.m.eligePersona")}</option>
              {(gente.data ?? []).filter((g) => !conTope.has(g.user_id)).map((g) => <option key={g.user_id} value={g.user_id}>{g.nombre}</option>)}
            </select>
          </span>
          <span className="flex flex-wrap items-center gap-3">
            <CamposTope semana={pSemana} dia={pDia} onSemana={setPSemana} onDia={setPDia} />
            <Button size="sm" variant="outline" className={BOTON} disabled={quien === "" || !ps.ok || !pd.ok || (ps.n == null && pd.n == null) || ponerTope.isPending}
              onClick={() => guardar(quien, { semana_h: ps.n, dia_h: pd.n }, () => { setQuien(""); setPSemana(""); setPDia(""); })}>
              <Plus className="mr-1.5 h-3.5 w-3.5" />{t("common.add")}
            </Button>
          </span>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">{t("hr.planilla.m.topeNota")}</p>
      {r.limite_empresa || r.limites.length > 0 ? (
        <>
          <div className="pt-2 text-xs font-medium text-muted-foreground">{t("hr.planilla.m.pasaron")}</div>
          {pasados.isLoading ? <CargandoAjuste /> : (pasados.data ?? []).length === 0 ? <VacioArgos>{t("hr.planilla.m.nadiePaso")}</VacioArgos> : (
            <ul className={cn(PANEL, FILAS)}>
              {(pasados.data ?? []).map((p) => (
                <li key={`${p.user_id}-${p.que}-${p.dia}`} className={RENGLON}>
                  <span className="min-w-0 flex-1 truncate font-medium">{p.nombre}</span>
                  <span className="text-xs text-muted-foreground">{p.que === "semana" ? t("hr.planilla.m.pasoSemana", { d: etiquetaDia(p.dia, language) }) : etiquetaDia(p.dia, language)}</span>
                  <Chip tono={PASTILLA.sinCamara}>{t("hr.planilla.m.pasoCuanto", { h: horasHumanas(p.horas_seg), l: horasHumanas(p.limite_seg) })}</Chip>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}
    </Tramo>
  );
}

function Feriados({ r }: { r: ReglasMas }) {
  const { t, language } = useLanguage();
  const aviso = useAvisos();
  const poner = usePonerFeriado();
  const quitar = useQuitarFeriado();
  const [nuevo, setNuevo] = useState(false);
  const [dia, setDia] = useState("");
  const [nombre, setNombre] = useState("");
  const [cadaAno, setCadaAno] = useState(true);
  const [pagado, setPagado] = useState(true);
  const [horas, setHoras] = useState("8");
  const h = leerMonto(horas);
  const ok = dia !== "" && nombre.trim().length >= 2 && (!pagado || (h != null && h > 0 && h <= 24));
  const guardar = () => poner.mutate({ dia, nombre, cada_ano: cadaAno, pagado, horas: pagado ? h! : 0 }, {
    onSuccess: () => { aviso.bien(); setNuevo(false); setDia(""); setNombre(""); }, onError: aviso.mal,
  });
  const campo = "flex flex-col gap-1 text-xs text-muted-foreground";
  return (
    <Tramo titulo={t("hr.planilla.m.feriados")} derecha={nuevo ? null : (
      <Button variant="outline" size="sm" className={BOTON} onClick={() => setNuevo(true)}><Plus className="mr-1.5 h-3.5 w-3.5" />{t("hr.planilla.m.feriadoNuevo")}</Button>
    )}>
      {nuevo ? (
        <div className={cn(PANEL, "flex flex-col gap-3 p-4")}>
          <div className="flex flex-wrap items-end gap-3">
            <label className={campo}>{t("hr.planilla.m.fecha")}
              <input type="date" className={cn(CAMPO_AJUSTE, "w-44")} value={dia} onChange={(e) => setDia(e.target.value)} />
            </label>
            <label className={cn(campo, "min-w-[12rem] flex-1")}>{t("hr.planilla.m.feriadoNombre")}
              <input className={CAMPO_AJUSTE} value={nombre} maxLength={60} placeholder={t("hr.planilla.m.feriadoEj")} onChange={(e) => setNombre(e.target.value)} />
            </label>
            {pagado ? (
              <label className={campo}>{t("hr.planilla.m.horasPagadas")}
                <input className={cn(CAMPO_AJUSTE, "w-24 tabular-nums")} inputMode="decimal" value={horas} onChange={(e) => setHoras(e.target.value)} />
              </label>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-5 text-sm">
            <label className="flex items-center gap-2"><Checkbox checked={cadaAno} onCheckedChange={(c) => setCadaAno(c === true)} />{t("hr.planilla.m.cadaAno")}</label>
            <label className="flex items-center gap-2"><Checkbox checked={pagado} onCheckedChange={(c) => setPagado(c === true)} />{t("hr.planilla.m.pagado")}</label>
          </div>
          <div className="flex gap-2">
            <Button size="sm" className={BOTON} disabled={!ok || poner.isPending} onClick={guardar}>{poner.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : t("common.save")}</Button>
            <Button variant="ghost" size="sm" className={BOTON} onClick={() => setNuevo(false)}>{t("common.cancel")}</Button>
          </div>
        </div>
      ) : null}
      {r.feriados.length === 0 ? <VacioArgos>{t("hr.planilla.m.sinFeriados")}</VacioArgos> : (
        <ul className={cn(PANEL, FILAS)}>
          {r.feriados.map((f) => (
            <li key={f.id} className="flex min-h-[52px] flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-sm">
              <span className="w-28 tabular-nums text-muted-foreground">{etiquetaDia(f.dia, language, !f.cada_ano)}</span>
              <span className="min-w-0 flex-1 truncate font-medium">{f.nombre}</span>
              {f.cada_ano ? <Chip tono={PASTILLA.neutro}>{t("hr.planilla.m.cadaAno")}</Chip> : null}
              <span className="w-36 text-right text-xs text-muted-foreground">{f.pagado && Number(f.horas) > 0 ? t("hr.planilla.m.pagadoH", { h: horasHumanas(Math.round(Number(f.horas) * 3600)) }) : t("hr.planilla.m.noPagado")}</span>
              <button type="button" className={BOTON_ICONO} disabled={quitar.isPending} aria-label={t("hr.planilla.m.quitarFeriado")} title={t("hr.planilla.m.quitarFeriado")}
                onClick={() => quitar.mutate(f.id, { onSuccess: aviso.bien, onError: aviso.mal })}>
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">{t("hr.planilla.m.feriadoNota")}</p>
    </Tramo>
  );
}
