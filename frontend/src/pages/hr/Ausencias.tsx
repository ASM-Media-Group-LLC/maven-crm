import { useState } from "react";
import { CalendarOff, Check, Loader2, Plus, X } from "lucide-react";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { CAMPO_AJUSTE, CargandoAjuste, FalloAjuste, SELECTOR_AJUSTE } from "@/components/ajustes/PiezasAjustes";
import { BOTON_ICONO, FranjaNumeros, Pildora, VacioArgos, type Casilla } from "@/components/hr/PiezasArgos";
import { PASTILLA } from "@/components/hr/PiezasShift";
import { BOTON, Chip, FILAS, PANEL, Tramo } from "@/components/hr/PiezasPlanilla";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/hooks/useLanguage";
import { useToast } from "@/hooks/use-toast";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { cn } from "@/lib/utils";
import type { TranslationKey } from "@/lib/i18n";
import {
  useAjustesAusencias, useAusencias, useCancelarAusencia, useDecidirAusencia, usePedirAusencia, usePonerTipoAusencia, useSaldoAusencias,
  type AjustesAusencias, type Ausencia, type EstadoAusencia, type TipoAusencia,
} from "@/hooks/useAusencias";
import { useBandejaHojas } from "@/hooks/useHojaDeHoras";
import { etiquetaDia, hoyBogota, leerMonto, periodoDe } from "@/lib/planilla";

// AUSENCIAS (Alvaro, 09/12/2026; copiado de Hubstaff · Time off). Cada persona pide
// la suya y ve su saldo del año. Quien gestiona (el Dueño, quien tiene «Planilla» en
// su Posición o el jefe de la persona) decide las de su equipo y puede ponerlas
// directo. Una ausencia aprobada de día completo quita el turno de ese día: Argos
// no marca «No vino». La pagada entra a la planilla; la no pagada descuenta al fijo.

type Vista = "mias" | "equipo" | "tipos";
const TONO: Record<EstadoAusencia, string> = { pendiente: PASTILLA.sinCamara, aprobada: PASTILLA.trabajo, negada: PASTILLA.aviso, cancelada: PASTILLA.neutro };
const RENGLON = "flex min-h-[56px] flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-sm";

export default function Ausencias() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const ajustes = useAjustesAusencias();
  const [vista, setVista] = useState<Vista>("mias");
  const ano = Number(hoyBogota().slice(0, 4));
  return (
    <Page>
      <PageHeader icon={<CalendarOff className="h-5 w-5" />} title={t("hr.aus.titulo")} subtitle={t("hr.aus.sub")} />
      {ajustes.isLoading ? <CargandoAjuste /> : ajustes.isError || !ajustes.data || !user ? (
        <FalloAjuste texto={t("hr.aus.error")} boton={t("hr.casos.reintentar")} onReintentar={() => void ajustes.refetch()} />
      ) : (
        <div className="mt-2 flex flex-col gap-4">
          {ajustes.data.tengo_equipo ? (
            <Pildora<Vista> etiqueta={t("hr.aus.titulo")} valor={vista} onCambio={setVista}
              fichas={[{ k: "mias", etq: t("hr.aus.v.mias") }, { k: "equipo", etq: t("hr.aus.v.equipo") },
                ...(ajustes.data.puedo_gestionar ? [{ k: "tipos" as Vista, etq: t("hr.aus.v.tipos") }] : [])]} />
          ) : null}
          {vista === "mias" ? <Mias uid={user.id} ano={ano} ajustes={ajustes.data} /> : null}
          {vista === "equipo" ? <Equipo ano={ano} ajustes={ajustes.data} /> : null}
          {vista === "tipos" ? <Tipos ajustes={ajustes.data} /> : null}
        </div>
      )}
    </Page>
  );
}

function useAvisos() {
  const { t } = useLanguage();
  const { toast } = useToast();
  return {
    bien: (k: TranslationKey) => toast({ title: t(k) }),
    mal: (e: unknown) => toast({ title: t("hr.planilla.noSePudo"), description: mensajeAmigable(e), variant: "destructive" }),
  };
}
function diasTexto(n: number, t: (k: TranslationKey, v?: Record<string, string | number>) => string) {
  return n === 1 ? t("hr.aus.unDia") : t("hr.aus.nDias", { n });
}
function cuandoTexto(a: Pick<Ausencia, "desde" | "hasta">, idioma: string) {
  return a.desde === a.hasta ? etiquetaDia(a.desde, idioma, true) : `${etiquetaDia(a.desde, idioma)} – ${etiquetaDia(a.hasta, idioma, true)}`;
}

// ── Las mías ───────────────────────────────────────────────────────────────
function Mias({ uid, ano, ajustes }: { uid: string; ano: number; ajustes: AjustesAusencias }) {
  const { t } = useLanguage();
  const saldo = useSaldoAusencias(uid, ano);
  const lista = useAusencias(`${ano}-01-01`, `${ano + 1}-12-31`);
  const [nueva, setNueva] = useState(false);
  const conCupo = (saldo.data ?? []).filter((s) => s.dias_ano != null || s.usados + s.pendientes > 0).slice(0, 4);
  const casillas: Casilla[] = conCupo.map((s) => ({
    k: s.tipo_id, etq: s.nombre,
    valor: s.dias_ano != null ? diasTexto(Math.max(0, Number(s.dias_ano) - s.usados), t) : diasTexto(s.usados, t),
    sub: s.dias_ano != null ? t("hr.aus.quedanDe", { n: Number(s.dias_ano) }) : t("hr.aus.usadosAno"),
  }));
  const mias = (lista.data ?? []).filter((a) => a.es_mia);
  return (
    <>
      {casillas.length > 0 ? <FranjaNumeros casillas={casillas} etiqueta={t("hr.aus.saldo")} dosLineas /> : null}
      <Tramo titulo={t("hr.aus.v.mias")} derecha={nueva ? null : (
        <Button size="sm" className={BOTON} onClick={() => setNueva(true)}><Plus className="mr-1.5 h-3.5 w-3.5" />{t("hr.aus.pedir")}</Button>
      )}>
        {nueva ? <Formulario ajustes={ajustes} paraMi onCerrar={() => setNueva(false)} /> : null}
        {lista.isLoading ? <CargandoAjuste /> : lista.isError ? (
          <FalloAjuste texto={t("hr.aus.error")} boton={t("hr.casos.reintentar")} onReintentar={() => void lista.refetch()} />
        ) : mias.length === 0 ? <VacioArgos>{t("hr.aus.sinMias")}</VacioArgos> : (
          <ul className={cn(PANEL, FILAS)}>{mias.map((a) => <FilaAusencia key={a.id} a={a} />)}</ul>
        )}
        <p className="text-xs text-muted-foreground">{t("hr.aus.nota")}</p>
      </Tramo>
    </>
  );
}

// ── Mi equipo ───────────────────────────────────────────────────────────────
function Equipo({ ano, ajustes }: { ano: number; ajustes: AjustesAusencias }) {
  const { t } = useLanguage();
  const lista = useAusencias(`${ano}-01-01`, `${ano + 1}-12-31`);
  const [nueva, setNueva] = useState(false);
  const delEquipo = (lista.data ?? []).filter((a) => a.puedo_decidir && !a.es_mia);
  const porDecidir = delEquipo.filter((a) => a.estado === "pendiente");
  const resto = delEquipo.filter((a) => a.estado !== "pendiente");
  return (
    <>
      <Tramo titulo={t("hr.aus.porDecidir")} derecha={nueva ? null : (
        <Button variant="outline" size="sm" className={BOTON} onClick={() => setNueva(true)}><Plus className="mr-1.5 h-3.5 w-3.5" />{t("hr.aus.poner")}</Button>
      )}>
        {nueva ? <Formulario ajustes={ajustes} onCerrar={() => setNueva(false)} /> : null}
        {lista.isLoading ? <CargandoAjuste /> : porDecidir.length === 0 ? <VacioArgos>{t("hr.aus.nadaPorDecidir")}</VacioArgos> : (
          <ul className={cn(PANEL, FILAS)}>{porDecidir.map((a) => <FilaAusencia key={a.id} a={a} conNombre />)}</ul>
        )}
      </Tramo>
      {resto.length > 0 ? (
        <Tramo titulo={t("hr.aus.delAno", { a: ano })}>
          <ul className={cn(PANEL, FILAS)}>{resto.map((a) => <FilaAusencia key={a.id} a={a} conNombre />)}</ul>
        </Tramo>
      ) : null}
    </>
  );
}

function FilaAusencia({ a, conNombre }: { a: Ausencia; conNombre?: boolean }) {
  const { t, language } = useLanguage();
  const aviso = useAvisos();
  const decidir = useDecidirAusencia();
  const cancelar = useCancelarAusencia();
  const ocupado = decidir.isPending || cancelar.isPending;
  const vigente = a.estado === "pendiente" || a.estado === "aprobada";
  const puedoCancelar = vigente && (a.puedo_decidir || (a.es_mia && a.estado === "pendiente"));
  return (
    <li className={RENGLON}>
      <span className="min-w-0 flex-1 basis-56">
        <span className="block truncate font-medium">{conNombre ? a.nombre : a.tipo}</span>
        <span className="block truncate text-xs text-muted-foreground">
          {conNombre ? `${a.tipo} · ` : ""}{cuandoTexto(a, language)} · {a.completo ? diasTexto(a.dias, t) : t("hr.aus.horasPorDia", { h: String(a.horas_dia).replace(".", ","), d: diasTexto(a.dias, t) })}
          {a.nota ? ` · ${a.nota}` : ""}
        </span>
      </span>
      <Chip tono={a.pagada ? PASTILLA.neutro : PASTILLA.sinCamara}>{t(a.pagada ? "hr.aus.pagada" : "hr.aus.noPagada")}</Chip>
      <Chip tono={TONO[a.estado]}>{t(`hr.aus.e.${a.estado}` as TranslationKey)}</Chip>
      <span className="flex w-52 items-center justify-end gap-1.5">
        {a.estado === "pendiente" && a.puedo_decidir && !a.es_mia ? (
          <>
            <Button size="sm" className={BOTON} disabled={ocupado} onClick={() => decidir.mutate({ id: a.id, aprobar: true }, { onSuccess: () => aviso.bien("hr.aus.aprobadaOk"), onError: aviso.mal })}>
              {decidir.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <><Check className="mr-1 h-3.5 w-3.5" />{t("hr.aus.aprobar")}</>}
            </Button>
            <Button variant="outline" size="sm" className={BOTON} disabled={ocupado} onClick={() => decidir.mutate({ id: a.id, aprobar: false }, { onSuccess: () => aviso.bien("hr.aus.negadaOk"), onError: aviso.mal })}>{t("hr.aus.negar")}</Button>
          </>
        ) : puedoCancelar ? (
          <button type="button" className={BOTON_ICONO} disabled={ocupado} aria-label={t("hr.aus.cancelar")} title={t("hr.aus.cancelar")}
            onClick={() => cancelar.mutate(a.id, { onSuccess: () => aviso.bien("hr.aus.canceladaOk"), onError: aviso.mal })}><X className="h-4 w-4" /></button>
        ) : null}
      </span>
    </li>
  );
}

function Formulario({ ajustes, paraMi, onCerrar }: { ajustes: AjustesAusencias; paraMi?: boolean; onCerrar: () => void }) {
  const { t } = useLanguage();
  const aviso = useAvisos();
  const pedir = usePedirAusencia();
  const hoy = hoyBogota();
  const equipo = useBandejaHojas(paraMi ? null : periodoDe(hoy, "quincenal"));
  const tipos = ajustes.tipos.filter((x) => x.activo);
  const [quien, setQuien] = useState("");
  const [tipo, setTipo] = useState(tipos[0]?.id ?? "");
  const [desde, setDesde] = useState(hoy);
  const [hasta, setHasta] = useState(hoy);
  const [completo, setCompleto] = useState(true);
  const [horas, setHoras] = useState("4");
  const [nota, setNota] = useState("");
  const h = leerMonto(horas);
  const horasBien = completo || (h != null && h > 0 && h <= 24);
  const fechasBien = desde !== "" && hasta !== "" && desde.localeCompare(hasta) <= 0;
  const ok = tipo !== "" && fechasBien && horasBien && (paraMi || quien !== "");
  const guardar = () => pedir.mutate({ uid: paraMi ? null : quien, tipo, desde, hasta, completo, horas_dia: completo ? 8 : h!, nota }, {
    onSuccess: () => { aviso.bien(paraMi ? "hr.aus.pedidaOk" : "hr.aus.puestaOk"); onCerrar(); }, onError: aviso.mal,
  });
  const campo = "flex flex-col gap-1 text-xs text-muted-foreground";
  return (
    <div className={cn(PANEL, "flex flex-col gap-3 p-4")}>
      <div className="flex flex-wrap items-end gap-3">
        {paraMi ? null : (
          <label className={campo}>{t("hr.aus.persona")}
            <select className={SELECTOR_AJUSTE} value={quien} onChange={(e) => setQuien(e.target.value)}>
              <option value="">{t("hr.planilla.m.eligePersona")}</option>
              {(equipo.data ?? []).map((g) => <option key={g.user_id} value={g.user_id}>{g.nombre}</option>)}
            </select>
          </label>
        )}
        <label className={campo}>{t("hr.aus.tipo")}
          <select className={SELECTOR_AJUSTE} value={tipo} onChange={(e) => setTipo(e.target.value)}>
            {tipos.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
          </select>
        </label>
        <label className={campo}>{t("hr.aus.desde")}
          <input type="date" className={cn(CAMPO_AJUSTE, "w-44")} value={desde} onChange={(e) => { setDesde(e.target.value); if (e.target.value.localeCompare(hasta) > 0) setHasta(e.target.value); }} />
        </label>
        <label className={campo}>{t("hr.aus.hasta")}
          <input type="date" className={cn(CAMPO_AJUSTE, "w-44")} value={hasta} min={desde} onChange={(e) => setHasta(e.target.value)} />
        </label>
        {completo ? null : (
          <label className={campo}>{t("hr.aus.horasDia")}
            <input className={cn(CAMPO_AJUSTE, "w-24 tabular-nums")} inputMode="decimal" value={horas} aria-invalid={!horasBien} onChange={(e) => setHoras(e.target.value)} />
          </label>
        )}
      </div>
      <label className="flex items-center gap-2 text-sm"><Checkbox checked={completo} onCheckedChange={(c) => setCompleto(c === true)} />{t("hr.aus.diaCompleto")}</label>
      <label className={campo}>{t("hr.aus.notaCampo")}
        <input className={CAMPO_AJUSTE} value={nota} maxLength={500} onChange={(e) => setNota(e.target.value)} />
      </label>
      <div className="flex gap-2">
        <Button size="sm" className={BOTON} disabled={!ok || pedir.isPending} onClick={guardar}>{pedir.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : t(paraMi ? "hr.aus.enviar" : "common.save")}</Button>
        <Button variant="ghost" size="sm" className={BOTON} onClick={onCerrar}>{t("common.cancel")}</Button>
      </div>
    </div>
  );
}

// ── Tipos de ausencia (de la empresa) ───────────────────────────────────────────
function Tipos({ ajustes }: { ajustes: AjustesAusencias }) {
  const { t } = useLanguage();
  const aviso = useAvisos();
  const poner = usePonerTipoAusencia();
  const [nombre, setNombre] = useState("");
  const [pagada, setPagada] = useState(true);
  const [dias, setDias] = useState("");
  const n = dias.trim() === "" ? null : leerMonto(dias);
  const diasBien = dias.trim() === "" || (n != null && n > 0 && n <= 366);
  const cambiar = (x: TipoAusencia, c: Partial<TipoAusencia>) => poner.mutate(
    { id: x.id, nombre: x.nombre, pagada: c.pagada ?? x.pagada, dias_ano: x.dias_ano, activo: c.activo ?? x.activo },
    { onSuccess: () => aviso.bien("hr.planilla.reglasGuardadas"), onError: aviso.mal });
  return (
    <Tramo titulo={t("hr.aus.v.tipos")}>
      <ul className={cn(PANEL, FILAS)}>
        {ajustes.tipos.map((x) => (
          <li key={x.id} className={RENGLON}>
            <span className={cn("min-w-0 flex-1 truncate font-medium", x.activo ? "" : "text-muted-foreground line-through")}>{x.nombre}</span>
            <span className="w-40 text-xs text-muted-foreground">{x.dias_ano != null ? t("hr.aus.diasAno", { n: Number(x.dias_ano) }) : t("hr.aus.sinTope")}</span>
            <label className="flex items-center gap-2 text-xs"><Checkbox checked={x.pagada} disabled={poner.isPending} onCheckedChange={(c) => cambiar(x, { pagada: c === true })} />{t("hr.aus.pagada")}</label>
            <label className="flex items-center gap-2 text-xs"><Checkbox checked={x.activo} disabled={poner.isPending} onCheckedChange={(c) => cambiar(x, { activo: c === true })} />{t("hr.aus.enUso")}</label>
          </li>
        ))}
        <li className={RENGLON}>
          <input className={cn(CAMPO_AJUSTE, "min-w-[12rem] flex-1")} value={nombre} maxLength={60} placeholder={t("hr.aus.tipoNuevo")} aria-label={t("hr.aus.tipoNuevo")} onChange={(e) => setNombre(e.target.value)} />
          <input className={cn(CAMPO_AJUSTE, "w-28 tabular-nums")} inputMode="decimal" value={dias} placeholder={t("hr.aus.diasAnoCampo")} aria-label={t("hr.aus.diasAnoCampo")} aria-invalid={!diasBien} onChange={(e) => setDias(e.target.value)} />
          <label className="flex items-center gap-2 text-xs"><Checkbox checked={pagada} onCheckedChange={(c) => setPagada(c === true)} />{t("hr.aus.pagada")}</label>
          <Button variant="outline" size="sm" className={BOTON} disabled={nombre.trim().length < 2 || !diasBien || poner.isPending}
            onClick={() => poner.mutate({ id: null, nombre, pagada, dias_ano: n, activo: true }, { onSuccess: () => { aviso.bien("hr.planilla.reglasGuardadas"); setNombre(""); setDias(""); }, onError: aviso.mal })}>
            <Plus className="mr-1.5 h-3.5 w-3.5" />{t("common.add")}
          </Button>
        </li>
      </ul>
      <p className="text-xs text-muted-foreground">{t("hr.aus.tiposNota")}</p>
    </Tramo>
  );
}
