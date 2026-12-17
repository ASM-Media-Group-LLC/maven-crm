import { useMemo, useState, type ReactNode } from "react";
import { ChevronRight, Search } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { UserAvatar } from "@/components/UserAvatar";
import { CAMPO_AJUSTE } from "@/components/ajustes/PiezasAjustes";
import { PASTILLA } from "@/components/hr/PiezasShift";
import { useLanguage } from "@/hooks/useLanguage";
import { cn } from "@/lib/utils";
import type { TranslationKey } from "@/lib/i18n";
import { dinero, horasHumanas, type LineaPlanilla, type ParteLinea } from "@/lib/planilla";

// Las piezas que comparten las pantallas de la Planilla (08/12/2026): el panel, la fila
// de persona que se abre, el desglose «parte por parte» y el selector de personas.
// Solo presentación, con las mismas clases de Argos/Shift.

export const PANEL = "overflow-hidden rounded-card border border-border/80 dark:border-border/40";
export const FILAS = "flex flex-col divide-y divide-border dark:divide-border/30";
export const BOTON = "h-8 rounded-full px-3 text-xs";
export const MONEDAS = ["USD", "COP", "MXN", "EUR", "PEN", "CLP", "ARS"];

type T = (k: TranslationKey, v?: Record<string, string | number>) => string;

export function Chip({ children, tono = PASTILLA.neutro }: { children: ReactNode; tono?: string }) {
  return <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold", tono)}>{children}</span>;
}

export function Tramo({ titulo, derecha, children }: { titulo: string; derecha?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-medium text-muted-foreground">{titulo}</h2>
        {derecha}
      </div>
      {children}
    </section>
  );
}

/** Una fila que se abre: cara (o sin cara), nombre y línea chica; lo del medio; lo de la derecha. */
export function Fila({ nombre, avatar, sinCara, sub, medio, derecha, abierta, onClick }: {
  nombre: string; avatar?: string | null; sinCara?: boolean; sub: ReactNode; medio?: ReactNode; derecha?: ReactNode; abierta?: boolean; onClick?: () => void;
}) {
  const dentro = (
    <>
      <span className="flex w-48 min-w-0 shrink-0 items-center gap-3 xl:w-64">
        {!sinCara && <UserAvatar name={nombre} src={avatar ?? undefined} size="md" />}
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium">{nombre}</span>
          <span className="block truncate text-xs text-muted-foreground">{sub}</span>
        </span>
      </span>
      <span className="min-w-0 flex-1">{medio}</span>
      {derecha}
      {onClick && <ChevronRight className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", abierta && "rotate-90")} />}
    </>
  );
  const clase = "flex min-h-[64px] w-full items-center gap-4 px-4 py-2.5 text-left";
  return onClick
    ? <button type="button" onClick={onClick} aria-expanded={!!abierta} className={cn(clase, "transition-colors hover:bg-foreground/[0.025]")}>{dentro}</button>
    : <div className={clase}>{dentro}</div>;
}

export function PagoCorto({ l }: { l: { tipo: string | null; monto: number | null; moneda: string | null } }) {
  const { t, language } = useLanguage();
  if (!l.tipo || l.monto == null || !l.moneda) return <>{t("hr.planilla.sinSueldo")}</>;
  return <>{l.tipo === "hora" ? t("hr.planilla.porHora", { m: dinero(Number(l.monto), l.moneda, language) }) : t("hr.planilla.fijo", { m: dinero(Number(l.monto), l.moneda, language) })}</>;
}

/** Cómo se dice una parte del total («46 h × $4,50 USD», «Bono de puntualidad»…). */
export function textoDeParte(p: ParteLinea, moneda: string, t: T, idioma: string): string {
  const m = dinero(Number(p.tarifa ?? 0), moneda, idioma);
  switch (p.que) {
    case "horas": return t("hr.planilla.parteHoras", { h: horasHumanas(p.seg ?? 0), m });
    case "extra": {
      const x = t("hr.planilla.parteExtra", { h: horasHumanas(p.seg ?? 0), m, f: String(p.factor ?? 1).replace(".", idioma === "en" ? "." : ",") });
      return p.nombre ? `${p.nombre} · ${x}` : x;
    }
    case "doble": return t("hr.planilla.parteDoble", { h: horasHumanas(p.seg ?? 0), m, f: String(p.factor ?? 2).replace(".", idioma === "en" ? "." : ",") });
    case "feriado_trabajado": return t("hr.planilla.parteFeriadoTrabajado", { h: horasHumanas(p.seg ?? 0), m, f: String(p.factor ?? 1).replace(".", idioma === "en" ? "." : ",") });
    case "feriado": return t("hr.planilla.parteFeriado", { n: p.nombre ?? "", h: horasHumanas(p.seg ?? 0), m });
    case "sobre_limite": return t("hr.planilla.parteSobreTope", { h: horasHumanas(p.seg ?? 0) });
    case "ausencia": return t("hr.planilla.parteAusencia", { n: p.nombre ?? "", d: (p.dias ?? 0) === 1 ? t("hr.aus.unDia") : t("hr.aus.nDias", { n: p.dias ?? 0 }), h: horasHumanas(p.seg ?? 0), m });
    case "ausencia_no_pagada": return t("hr.planilla.parteAusenciaNoPagada", { d: (p.dias ?? 0) === 1 ? t("hr.aus.unDia") : t("hr.aus.nDias", { n: p.dias ?? 0 }) });
    case "fijo": return t("hr.planilla.parteFijo");
    case "falta_fijo": return t((p.dias ?? 0) === 1 ? "hr.planilla.parteFalta" : "hr.planilla.parteFaltas", { n: p.dias ?? 0 });
    case "ajuste": return p.pct != null ? `${p.nombre ?? ""} · ${String(p.pct).replace(".", idioma === "en" ? "." : ",")}%` : (p.nombre ?? "");
    default: return t("hr.planilla.parteMinimo");
  }
}
/** Con signo: «+$20,00 USD» / «−$14,35 USD» para lo que suma o resta; lo ganado, sin signo. */
export function valorDeParte(p: ParteLinea, moneda: string, idioma: string): string {
  const v = Number(p.valor);
  const base = dinero(Math.abs(v), moneda, idioma);
  if (p.que === "horas" || p.que === "extra" || p.que === "doble" || p.que === "feriado_trabajado" || p.que === "feriado" || p.que === "sobre_limite" || p.que === "ausencia" || p.que === "fijo") return base;
  return v < 0 ? `−${base}` : `+${base}`;
}

/** En escritorio, la burbuja de Mensajes (56 px, abajo a la derecha) tapaba «Guardar» si
 *  quedaba en la última fila: este hueco deja subirlo. En el teléfono ya lo pone Page. */
export const HuecoBurbuja = () => <div aria-hidden className="h-16 max-sm:hidden" />;

/** El desglose de una línea: cada parte y, abajo, el total (que es su suma). */
export function PartesDeLinea({ l, vacio }: { l: LineaPlanilla; vacio?: ReactNode }) {
  const { t, language } = useLanguage();
  const moneda = l.moneda ?? "";
  return (
    <div className="max-w-md text-sm">
      {l.partes.length === 0 && <p className="text-muted-foreground">{vacio ?? t("hr.planilla.sinHoras")}</p>}
      {l.partes.map((p, i) => (
        <div key={i} className="flex justify-between gap-6 py-1">
          <span className="text-muted-foreground">{textoDeParte(p, moneda, t, language)}</span>
          <span className="tabular-nums">{valorDeParte(p, moneda, language)}</span>
        </div>
      ))}
      {l.total != null && l.moneda && (
        <div className="mt-1 flex justify-between gap-6 border-t border-border/60 pt-2 font-semibold dark:border-border/30">
          <span>{t("hr.planilla.totalFila")}</span><span className="tabular-nums">{dinero(Number(l.total), l.moneda, language)}</span>
        </div>
      )}
    </div>
  );
}

/** Elegir una o varias personas de la empresa (buscador + casillas). */
export function ElegirPersonas({ gente, elegidas, onCambio }: {
  gente: Array<{ user_id: string; nombre: string; posicion?: string | null; nota?: string | null; bloqueada?: boolean }>;
  elegidas: Set<string>; onCambio: (s: Set<string>) => void;
}) {
  const { t } = useLanguage();
  const [busca, setBusca] = useState("");
  const filas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return q ? gente.filter((g) => `${g.nombre} ${g.posicion ?? ""}`.toLowerCase().includes(q)) : gente;
  }, [gente, busca]);
  const alternar = (id: string) => { const n = new Set(elegidas); if (n.has(id)) n.delete(id); else n.add(id); onCambio(n); };
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input className={cn(CAMPO_AJUSTE, "w-full pl-9")} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={t("hr.planilla.buscarPersona")} aria-label={t("hr.planilla.buscarPersona")} />
        </div>
        <span className="text-xs text-muted-foreground">{t("hr.planilla.elegidas", { n: elegidas.size })}</span>
      </div>
      <ul className="max-h-56 overflow-y-auto rounded-card border border-border/50">
        {filas.map((g) => (
          <li key={g.user_id}>
            <label className={cn("flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-foreground/[0.025]", g.bloqueada && "cursor-default opacity-50")}>
              <Checkbox checked={elegidas.has(g.user_id)} disabled={g.bloqueada} onCheckedChange={() => alternar(g.user_id)} aria-label={g.nombre} />
              <span className="min-w-0 flex-1 truncate">{g.nombre}</span>
              <span className="truncate text-xs text-muted-foreground">{g.nota ?? g.posicion ?? ""}</span>
            </label>
          </li>
        ))}
        {filas.length === 0 && <li className="px-3 py-4 text-center text-sm text-muted-foreground">{t("hr.planilla.nadieBusca")}</li>}
      </ul>
    </div>
  );
}
