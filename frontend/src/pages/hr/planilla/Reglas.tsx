import { useMemo, useState } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { CAMPO_AJUSTE, CAMPO_NUMERO, CargandoAjuste, FalloAjuste, SELECTOR_AJUSTE } from "@/components/ajustes/PiezasAjustes";
import { BOTON_ICONO, VacioArgos } from "@/components/hr/PiezasArgos";
import { PASTILLA } from "@/components/hr/PiezasShift";
import { BOTON, Chip, ElegirPersonas, FILAS, MONEDAS, PANEL, Tramo } from "@/components/hr/PiezasPlanilla";
import { useLanguage } from "@/hooks/useLanguage";
import { useToast } from "@/hooks/use-toast";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { cn } from "@/lib/utils";
import type { TranslationKey } from "@/lib/i18n";
import ReglasMasVista from "./ReglasMas";
import ExtrasGrupo from "./ExtrasGrupo";
import {
  usePonerAjustesPlanilla, usePonerReglas, usePonerSuma, useQuitarSuma, useSueldos, useSumas, type AjustesPlanilla,
} from "@/hooks/usePlanilla";
import { FRECUENCIAS, dinero, etiquetaDia, hoyBogota, leerMonto, type ComoSuma, type CuandoSuma, type ExtraModo, type Frecuencia, type Signo, type SumaPlanilla } from "@/lib/planilla";

// PLANILLA · REGLAS (08/12/2026): cada cuánto se paga, las horas extra, el sueldo fijo
// con faltas, y las sumas y descuentos por persona. Todo nace apagado: cada empresa
// decide. Las reglas las cambia quien aprueba; los bonos y descuentos, quien gestiona.

const RENGLON = "flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 text-sm";

export default function VistaReglas({ ajustes }: { ajustes: AjustesPlanilla }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const ponerAjustes = usePonerAjustesPlanilla();
  const ponerReglas = usePonerReglas();
  const puede = ajustes.puedo_aprobar;
  const [modo, setModo] = useState<ExtraModo>(ajustes.extra_modo);
  const [desde, setDesde] = useState(String(ajustes.extra_desde_h).replace(".", ","));
  const [factor, setFactor] = useState(String(ajustes.extra_factor).replace(".", ","));
  const [descFalta, setDescFalta] = useState(ajustes.fijo_descuenta_falta);
  const [dias, setDias] = useState(String(ajustes.dias_revision));

  const nDesde = leerMonto(desde), nFactor = leerMonto(factor);
  const valido = modo === "no" || (nDesde != null && nDesde > 0 && nDesde <= 168 && nFactor != null && nFactor >= 1 && nFactor <= 5);
  const cambio = modo !== ajustes.extra_modo || descFalta !== ajustes.fijo_descuenta_falta
    || (modo !== "no" && (nDesde !== Number(ajustes.extra_desde_h) || nFactor !== Number(ajustes.extra_factor)));
  const fallo = (e: unknown) => toast({ title: t("hr.planilla.noSePudo"), description: mensajeAmigable(e), variant: "destructive" });
  const guardarReglas = () => ponerReglas.mutate({
    extra_modo: modo, extra_desde_h: modo === "no" ? Number(ajustes.extra_desde_h) : nDesde!, extra_factor: modo === "no" ? Number(ajustes.extra_factor) : nFactor!, fijo_descuenta_falta: descFalta,
  }, { onSuccess: () => toast({ title: t("hr.planilla.reglasGuardadas") }), onError: fallo });
  const guardarCierre = (x: Partial<{ frecuencia: Frecuencia; dias_revision: number; moneda: string }>) => ponerAjustes.mutate({
    frecuencia: x.frecuencia ?? ajustes.frecuencia, dias_revision: x.dias_revision ?? ajustes.dias_revision, moneda: x.moneda ?? ajustes.moneda,
  }, { onSuccess: () => toast({ title: t("hr.planilla.reglasGuardadas") }), onError: fallo });

  return (
    <>
      {!puede && <p className="text-xs text-muted-foreground">{t("hr.planilla.reglasSoloAprueba")}</p>}
      <Tramo titulo={t("hr.planilla.r.cierre")}>
        <div className={cn(PANEL, FILAS)}>
          <label className={RENGLON}>
            <span>{t("hr.planilla.r.cadaCuanto")}<span className="block text-xs text-muted-foreground">{t("hr.planilla.h.cadaCuantoQue")}</span></span>
            <select className={SELECTOR_AJUSTE} value={ajustes.frecuencia} disabled={!puede || ponerAjustes.isPending} onChange={(e) => guardarCierre({ frecuencia: e.target.value as Frecuencia })}>
              {FRECUENCIAS.map((f) => <option key={f} value={f}>{t(`hr.planilla.frec.${f}` as TranslationKey)}</option>)}
            </select>
          </label>
          <label className={RENGLON}>
            <span>{t("hr.planilla.r.diasRevision")}</span>
            <input className={`${CAMPO_NUMERO} w-16`} inputMode="numeric" value={dias} disabled={!puede} onChange={(e) => setDias(e.target.value.replace(/\D/g, "").slice(0, 2))}
              onBlur={() => { const n = Number(dias); if (dias !== "" && n <= 15 && n !== ajustes.dias_revision) guardarCierre({ dias_revision: n }); else setDias(String(ajustes.dias_revision)); }} />
          </label>
          <label className={RENGLON}>
            <span>{t("hr.planilla.h.monedaEmpresa")}<span className="block text-xs text-muted-foreground">{t("hr.planilla.h.monedaEmpresaQue")}</span></span>
            <select className={SELECTOR_AJUSTE} value={ajustes.moneda} disabled={!puede || ponerAjustes.isPending} onChange={(e) => guardarCierre({ moneda: e.target.value })}>
              {(MONEDAS.includes(ajustes.moneda) ? MONEDAS : [ajustes.moneda, ...MONEDAS]).map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <div className={cn(RENGLON, "text-muted-foreground")}><span className="text-foreground">{t("hr.planilla.r.alAprobar")}</span><span className="max-w-md text-right text-xs">{t("hr.planilla.r.alAprobarQue")}</span></div>
        </div>
      </Tramo>

      <Tramo titulo={t("hr.planilla.r.extra")}>
        <div className={cn(PANEL, FILAS)}>
          <label className={RENGLON}>
            <span>{t("hr.planilla.r.extraModo")}</span>
            <select className={SELECTOR_AJUSTE} value={modo} disabled={!puede} onChange={(e) => setModo(e.target.value as ExtraModo)}>
              <option value="no">{t("hr.planilla.r.extraNo")}</option>
              <option value="dia">{t("hr.planilla.r.extraDia")}</option>
              <option value="semana">{t("hr.planilla.r.extraSemana")}</option>
            </select>
          </label>
          {modo !== "no" && (
            <>
              <label className={RENGLON}>
                <span>{t(modo === "dia" ? "hr.planilla.r.pasaDia" : "hr.planilla.r.pasaSemana")}</span>
                <span className="flex items-center gap-2"><input className={`${CAMPO_NUMERO} w-20`} inputMode="decimal" value={desde} disabled={!puede} onChange={(e) => setDesde(e.target.value)} /><span className="text-xs text-muted-foreground">{t("hr.planilla.r.horas")}</span></span>
              </label>
              <label className={RENGLON}>
                <span>{t("hr.planilla.r.sePaga")}</span>
                <span className="flex items-center gap-2"><input className={`${CAMPO_NUMERO} w-20`} inputMode="decimal" value={factor} disabled={!puede} onChange={(e) => setFactor(e.target.value)} /><span className="text-xs text-muted-foreground">{t("hr.planilla.r.veces")}</span></span>
              </label>
            </>
          )}
          <label className={RENGLON}>
            <span>{t("hr.planilla.r.descFalta")}<span className="block text-xs text-muted-foreground">{t("hr.planilla.r.descFaltaQue")}</span></span>
            <Checkbox checked={descFalta} disabled={!puede} onCheckedChange={(c) => setDescFalta(c === true)} aria-label={t("hr.planilla.r.descFalta")} />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <p className="min-w-0 flex-1 text-xs text-muted-foreground">{t("hr.planilla.r.extraNota")}</p>
          {puede && (
            <Button size="sm" className={BOTON} disabled={!cambio || !valido || ponerReglas.isPending} onClick={guardarReglas}>
              {ponerReglas.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : t("common.save")}
            </Button>
          )}
        </div>
      </Tramo>

      <ExtrasGrupo />

      <ReglasMasVista />

      <Sumas ajustes={ajustes} />
    </>
  );
}

function cuantoDe(a: Pick<SumaPlanilla, "como" | "monto">, moneda: string | null, idioma: string) {
  if (a.como === "porcentaje") return `${String(a.monto).replace(".", idioma === "en" ? "." : ",")}%`;
  return moneda ? dinero(Number(a.monto), moneda, idioma) : dinero(Number(a.monto), "", idioma).trim();
}

function Sumas({ ajustes }: { ajustes: AjustesPlanilla }) {
  const { t, language } = useLanguage();
  const { toast } = useToast();
  const lista = useSumas(true);
  const gente = useSueldos(true);
  const quitar = useQuitarSuma();
  const [nuevo, setNuevo] = useState(false);
  const monedaDe = useMemo(() => new Map((gente.data ?? []).map((g) => [g.user_id, g.moneda])), [gente.data]);

  return (
    <Tramo titulo={t("hr.planilla.s.titulo")} derecha={!nuevo && (
      <Button variant="outline" size="sm" className={BOTON} onClick={() => setNuevo(true)}><Plus className="mr-1.5 h-3.5 w-3.5" />{t("hr.planilla.s.nuevo")}</Button>
    )}>
      {nuevo && <FormularioSuma ajustes={ajustes} onCerrar={() => setNuevo(false)} />}
      {lista.isLoading ? <CargandoAjuste /> : lista.isError || !lista.data ? (
        <FalloAjuste texto={t("hr.planilla.s.error")} boton={t("hr.casos.reintentar")} onReintentar={() => void lista.refetch()} />
      ) : lista.data.length === 0 ? <VacioArgos>{t("hr.planilla.s.vacio")}</VacioArgos> : (
        <ul className={cn(PANEL, FILAS)}>
          {lista.data.map((a) => (
            <li key={a.id} className="flex min-h-[56px] flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-sm">
              <span className="min-w-0 flex-1 basis-48">
                <span className="block truncate font-medium">{a.nombre}</span>
                <span className="block truncate text-xs text-muted-foreground">{a.persona}</span>
              </span>
              <Chip tono={a.signo === "suma" ? PASTILLA.trabajo : PASTILLA.sinCamara}>{t(`hr.planilla.s.${a.signo}` as TranslationKey)}</Chip>
              <span className="w-28 text-right font-medium tabular-nums">{cuantoDe(a, monedaDe.get(a.user_id) ?? null, language)}</span>
              <span className="w-56 text-xs text-muted-foreground">
                {a.cuando === "una" ? t("hr.planilla.s.unaEl", { d: etiquetaDia(a.desde, language, true) })
                  : `${t(`hr.planilla.s.c.${a.cuando}` as TranslationKey)} · ${t("hr.planilla.valeDesde", { d: etiquetaDia(a.desde, language, true) })}${a.hasta ? ` · ${t("hr.planilla.s.hasta", { d: etiquetaDia(a.hasta, language, true) })}` : ""}`}
              </span>
              <button type="button" className={BOTON_ICONO} disabled={quitar.isPending} aria-label={t("hr.planilla.s.quitar")} title={t("hr.planilla.s.quitar")}
                onClick={() => quitar.mutate(a.id, { onSuccess: () => toast({ title: t("hr.planilla.s.quitado") }), onError: (e) => toast({ title: t("hr.planilla.noSePudo"), description: mensajeAmigable(e), variant: "destructive" }) })}>
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">{t("hr.planilla.s.nota")}</p>
    </Tramo>
  );
}

function FormularioSuma({ ajustes, onCerrar }: { ajustes: AjustesPlanilla; onCerrar: () => void }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const gente = useSueldos(true);
  const poner = usePonerSuma();
  const [nombre, setNombre] = useState("");
  const [signo, setSigno] = useState<Signo>("suma");
  const [como, setComo] = useState<ComoSuma>("monto");
  const [monto, setMonto] = useState("");
  const [cuando, setCuando] = useState<CuandoSuma>("cada");
  const [desde, setDesde] = useState(hoyBogota());
  const [hasta, setHasta] = useState("");
  const [elegidas, setElegidas] = useState<Set<string>>(new Set());
  const valor = leerMonto(monto);
  const ok = nombre.trim().length > 0 && valor != null && valor > 0 && (como === "monto" || valor <= 100) && !!desde && elegidas.size > 0 && (!hasta || hasta >= desde);
  const guardar = () => {
    if (!ok) return;
    poner.mutate({ uids: [...elegidas], nombre, signo, como, monto: valor!, cuando, desde, hasta: cuando === "una" ? null : hasta || null }, {
      onSuccess: () => { toast({ title: t("hr.planilla.s.guardado", { n: elegidas.size }) }); onCerrar(); },
      onError: (e) => toast({ title: t("hr.planilla.noSePudo"), description: mensajeAmigable(e), variant: "destructive" }),
    });
  };
  const campo = "flex flex-col gap-1 text-xs text-muted-foreground";
  return (
    <div className={cn(PANEL, "flex flex-col gap-3 p-4")}>
      <div>
        <div className="text-sm font-semibold">{t("hr.planilla.s.nuevo")}</div>
        <p className="mt-0.5 text-xs text-muted-foreground">{t("hr.planilla.s.nuevoNota", { m: ajustes.moneda })}</p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className={cn(campo, "min-w-[12rem] flex-1")}>{t("hr.planilla.s.nombre")}
          <input className={CAMPO_AJUSTE} value={nombre} maxLength={80} onChange={(e) => setNombre(e.target.value)} placeholder={t(signo === "suma" ? "hr.planilla.s.ejSuma" : "hr.planilla.s.ejResta")} />
        </label>
        <label className={campo}>{t("hr.planilla.s.queHace")}
          <select className={SELECTOR_AJUSTE} value={signo} onChange={(e) => setSigno(e.target.value as Signo)}>
            <option value="suma">{t("hr.planilla.s.suma")}</option><option value="resta">{t("hr.planilla.s.resta")}</option>
          </select>
        </label>
        <label className={campo}>{t("hr.planilla.s.como")}
          <select className={SELECTOR_AJUSTE} value={como} onChange={(e) => setComo(e.target.value as ComoSuma)}>
            <option value="monto">{t("hr.planilla.s.montoFijo")}</option><option value="porcentaje">{t("hr.planilla.s.porcentaje")}</option>
          </select>
        </label>
        <label className={campo}>{t(como === "monto" ? "hr.planilla.s.cuanto" : "hr.planilla.s.cuantoPct")}
          <input className={cn(CAMPO_AJUSTE, "w-32 tabular-nums")} inputMode="decimal" value={monto} onChange={(e) => setMonto(e.target.value)} placeholder={como === "monto" ? "20,00" : "5"} aria-invalid={monto !== "" && (valor == null || (como === "porcentaje" && valor > 100))} />
        </label>
        <label className={campo}>{t("hr.planilla.s.cuando")}
          <select className={SELECTOR_AJUSTE} value={cuando} onChange={(e) => setCuando(e.target.value as CuandoSuma)}>
            <option value="una">{t("hr.planilla.s.c.una")}</option><option value="cada">{t("hr.planilla.s.c.cada")}</option><option value="primera_mes">{t("hr.planilla.s.c.primera_mes")}</option>
          </select>
        </label>
        <label className={campo}>{t(cuando === "una" ? "hr.planilla.s.fecha" : "hr.planilla.valeDesdeCampo")}
          <input type="date" className={cn(CAMPO_AJUSTE, "w-44")} value={desde} onChange={(e) => setDesde(e.target.value)} />
        </label>
        {cuando !== "una" && (
          <label className={campo}>{t("hr.planilla.s.termina")}
            <input type="date" className={cn(CAMPO_AJUSTE, "w-44")} value={hasta} min={desde} onChange={(e) => setHasta(e.target.value)} />
          </label>
        )}
      </div>
      <div className={campo}>{t("hr.planilla.paraQuien")}
        {gente.isLoading ? <CargandoAjuste /> : (
          <ElegirPersonas elegidas={elegidas} onCambio={setElegidas}
            gente={(gente.data ?? []).map((g) => ({ user_id: g.user_id, nombre: g.nombre, posicion: g.posicion, nota: g.soy_yo ? t("hr.planilla.tu") : g.moneda ?? t("hr.planilla.sinSueldoCorto") }))} />
        )}
      </div>
      <div className="flex gap-2">
        <Button size="sm" className={BOTON} disabled={!ok || poner.isPending} onClick={guardar}>{poner.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : t("common.save")}</Button>
        <Button variant="ghost" size="sm" className={BOTON} onClick={onCerrar}>{t("common.cancel")}</Button>
      </div>
    </div>
  );
}
