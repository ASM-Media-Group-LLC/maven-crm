import { useEffect, useState } from "react";
import { CalendarClock, Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/hooks/useLanguage";
import type { TranslationKey } from "@/lib/i18n";
import { a12 } from "@/lib/horaBogota";
import { horasValidas, opcionesValidas, TIPOS_HORARIO, type OpcionHorario, type TipoHorario } from "@/lib/tipoHorario";
import {
  type GuardarTipo, type TipoDePersona,
  useGuardarHorarioPersona, useGuardarHorarioPosicion, usePosicionHorario,
} from "@/hooks/useTiposHorario";

// EL TIPO DE HORARIO (Alvaro, 28/11/2026): Fijo (como hoy) · Elige entre varios ·
// Full flexible. Se pone en la Posición; la persona puede tener otro y manda. El
// mismo editor sirve a los dos: en la persona, «Como su Posición» es lo de siempre.

type Tr = (k: TranslationKey, p?: Record<string, string | number>) => string;
const DIAS: Array<[number, TranslationKey]> = [
  [1, "hr.horEq.dia.1"], [2, "hr.horEq.dia.2"], [3, "hr.horEq.dia.3"], [4, "hr.horEq.dia.4"],
  [5, "hr.horEq.dia.5"], [6, "hr.horEq.dia.6"], [0, "hr.horEq.dia.0"],
];
const TIPO_TXT: Record<TipoHorario, TranslationKey> = {
  fijo: "hr.flex.tipo.fijo", opciones: "hr.flex.tipo.opciones", libre: "hr.flex.tipo.libre",
};
const TIPO_DESC: Record<TipoHorario, TranslationKey> = {
  fijo: "hr.flex.desc.fijo", opciones: "hr.flex.desc.opciones", libre: "hr.flex.desc.libre",
};
const CAMPO = "h-9 rounded-lg border border-input bg-background/50 px-2 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary/50";

export function nombreTipo(t: Tr, tipo: TipoHorario): string {
  return t(TIPO_TXT[tipo]);
}

/** Resumen corto: «Elige entre varios · AM 8:00 AM–4:00 PM, PM …». */
export function resumenTipo(t: Tr, tipo: TipoHorario, opciones: OpcionHorario[]): string {
  if (tipo !== "opciones" || !opciones.length) return nombreTipo(t, tipo);
  return `${nombreTipo(t, tipo)} · ${opciones.map((o) => `${o.nombre} ${a12(o.entrada) ?? o.entrada}–${a12(o.salida) ?? o.salida}`).join(", ")}`;
}

function ListaOpciones({ t, opciones, onCambio, deshabilitado }: {
  t: Tr; opciones: OpcionHorario[]; onCambio: (o: OpcionHorario[]) => void; deshabilitado: boolean;
}) {
  const cambiar = (i: number, x: Partial<OpcionHorario>) => onCambio(opciones.map((o, j) => (j === i ? { ...o, ...x } : o)));
  return (
    <div className="flex flex-col gap-2">
      {opciones.length === 0 && <p className="text-xs text-muted-foreground">{t("hr.flex.opciones.vacia")}</p>}
      {opciones.map((o, i) => (
        <div key={i} className="flex flex-col gap-2 rounded-xl border border-border/50 bg-background/40 p-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <input className={`${CAMPO} min-w-0 flex-1`} value={o.nombre} maxLength={40} disabled={deshabilitado}
              placeholder={t("hr.flex.opciones.nombre")} aria-label={t("hr.flex.opciones.nombre")}
              onChange={(e) => cambiar(i, { nombre: e.target.value })} />
            <input type="time" className={`${CAMPO} w-[7.25rem] tabular-nums`} value={o.entrada} disabled={deshabilitado}
              aria-label={t("hr.horEq.entra")} onChange={(e) => e.target.value && cambiar(i, { entrada: e.target.value })} />
            <span className="text-xs text-muted-foreground">–</span>
            <input type="time" className={`${CAMPO} w-[7.25rem] tabular-nums`} value={o.salida} disabled={deshabilitado}
              aria-label={t("hr.horEq.sale")} onChange={(e) => e.target.value && cambiar(i, { salida: e.target.value })} />
            <Button size="sm" variant="ghost" className="h-9 rounded-lg px-2 text-muted-foreground hover:text-destructive"
              disabled={deshabilitado} aria-label={t("hr.flex.opciones.quitar")}
              onClick={() => onCambio(opciones.filter((_, j) => j !== i))}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("hr.horEq.diasLbl")}>
            {DIAS.map(([d, k]) => {
              const on = o.dias.includes(d);
              return (
                <button key={d} type="button" aria-pressed={on} disabled={deshabilitado}
                  onClick={() => cambiar(i, { dias: on ? o.dias.filter((x) => x !== d) : [...o.dias, d].sort() })}
                  className={`h-7 min-w-[2.4rem] rounded-lg px-2 text-xs font-semibold transition-colors ${on ? "bg-primary/20 text-foreground ring-1 ring-primary/40" : "bg-foreground/[0.05] text-muted-foreground"}`}>
                  {t(k)}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {opciones.length < 10 && (
        <Button size="sm" variant="outline" className="self-start rounded-lg" disabled={deshabilitado}
          onClick={() => onCambio([...opciones, { nombre: "", entrada: "08:00", salida: "16:00", dias: [1, 2, 3, 4, 5] }])}>
          <Plus className="mr-1 h-4 w-4" />{t("hr.flex.opciones.agregar")}
        </Button>
      )}
    </div>
  );
}

/** El valor que edita el formulario. tipo null = como su Posición (solo persona). */
interface Valor {
  tipo: TipoHorario | null;
  maxSemana: number | null; maxDia: number | null; muyTarde: number | null;
  /** null = (persona) usar los de su Posición. */
  opciones: OpcionHorario[] | null;
}

function Formulario({ t, inicial, esPersona, deshabilitado, guardando, onGuardar, heredado }: {
  t: Tr; inicial: Valor; esPersona: boolean; deshabilitado: boolean; guardando: boolean;
  onGuardar: (v: GuardarTipo) => void;
  /** Lo que tendría como su Posición (para el texto «Como su Posición: …»). */
  heredado?: { tipo: TipoHorario; opciones: OpcionHorario[] };
}) {
  const [tipo, setTipo] = useState<TipoHorario | null>(inicial.tipo);
  const [opciones, setOpciones] = useState<OpcionHorario[] | null>(inicial.opciones);
  const txt = (n: number | null) => (n == null ? "" : String(n));
  const [sem, setSem] = useState(txt(inicial.maxSemana));
  const [dia, setDia] = useState(txt(inicial.maxDia));
  const [muy, setMuy] = useState(txt(inicial.muyTarde));
  useEffect(() => {
    setTipo(inicial.tipo); setOpciones(inicial.opciones);
    setSem(txt(inicial.maxSemana)); setDia(txt(inicial.maxDia)); setMuy(txt(inicial.muyTarde));
  }, [inicial]);

  const minimo = esPersona ? 0 : 1;
  const vSem = horasValidas(sem, minimo, 168), vDia = horasValidas(dia, minimo, 24), vMuy = horasValidas(muy, minimo, 24);
  const malHoras = vSem === "mal" || vDia === "mal" || vMuy === "mal";
  const malOpciones = opciones != null && !opcionesValidas(opciones);
  const efectivo = tipo ?? heredado?.tipo ?? "fijo";
  const mostrarOpciones = efectivo === "opciones";

  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="text-xs text-muted-foreground">{t("hr.flex.titulo")}</span>
        <select className={`${CAMPO} h-10`} value={tipo ?? "heredar"} disabled={deshabilitado}
          onChange={(e) => setTipo(e.target.value === "heredar" ? null : (e.target.value as TipoHorario))}>
          {esPersona && <option value="heredar">{t("hr.flex.tipo.heredar", { t: nombreTipo(t, heredado?.tipo ?? "fijo") })}</option>}
          {TIPOS_HORARIO.map((x) => <option key={x} value={x}>{nombreTipo(t, x)}</option>)}
        </select>
        <span className="text-xs text-muted-foreground">{t(TIPO_DESC[efectivo])}</span>
      </label>

      {mostrarOpciones && (
        <div className="flex flex-col gap-2">
          <span className="text-xs text-muted-foreground">{t("hr.flex.opciones.titulo")}</span>
          {esPersona && (
            <div className="flex flex-wrap gap-1.5">
              <button type="button" disabled={deshabilitado} aria-pressed={opciones == null}
                onClick={() => setOpciones(null)}
                className={`h-8 rounded-lg px-2.5 text-xs font-medium ${opciones == null ? "bg-primary/20 text-foreground ring-1 ring-primary/40" : "bg-foreground/[0.04] text-muted-foreground"}`}>
                {t("hr.flex.opciones.dePosicion")}
              </button>
              <button type="button" disabled={deshabilitado} aria-pressed={opciones != null}
                onClick={() => setOpciones(opciones ?? (heredado?.opciones ?? []).map((o) => ({ ...o, id: undefined })))}
                className={`h-8 rounded-lg px-2.5 text-xs font-medium ${opciones != null ? "bg-primary/20 text-foreground ring-1 ring-primary/40" : "bg-foreground/[0.04] text-muted-foreground"}`}>
                {t("hr.flex.opciones.propias")}
              </button>
            </div>
          )}
          {opciones == null
            ? <p className="text-xs text-muted-foreground">{heredado?.opciones.length ? resumenTipo(t, "opciones", heredado.opciones) : t("hr.flex.opciones.vacia")}</p>
            : <ListaOpciones t={t} opciones={opciones} onCambio={setOpciones} deshabilitado={deshabilitado} />}
        </div>
      )}

      {efectivo !== "fijo" && (
        <div className="grid gap-3 sm:grid-cols-3">
          {([
            ["hr.flex.maxSemana", sem, setSem, vSem],
            ["hr.flex.maxDia", dia, setDia, vDia],
            ...(efectivo === "opciones" ? [["hr.flex.muyTarde", muy, setMuy, vMuy] as const] : []),
          ] as const).map(([k, v, set, val]) => (
            <label key={k} className="flex flex-col gap-1.5 text-sm">
              <span className="text-xs text-muted-foreground">{t(k)}</span>
              <input inputMode="numeric" className={`${CAMPO} tabular-nums ${val === "mal" ? "border-destructive" : ""}`}
                value={v} disabled={deshabilitado} onChange={(e) => set(e.target.value)}
                placeholder={t(esPersona ? "hr.flex.vacioPosicion" : "hr.flex.vacioSinTope")} />
            </label>
          ))}
        </div>
      )}
      {efectivo !== "fijo" && <p className="text-xs text-muted-foreground">{t(esPersona ? "hr.flex.ayudaPersona" : "hr.flex.ayudaPuesto")}</p>}
      {malHoras && <p className="text-xs text-destructive">{t("hr.flex.malHoras")}</p>}
      {malOpciones && <p className="text-xs text-destructive">{t("hr.flex.malOpciones")}</p>}

      {!deshabilitado && (
        <Button size="sm" className="self-start rounded-lg" disabled={guardando || malHoras || malOpciones}
          onClick={() => onGuardar({
            tipo,
            maxSemana: vSem === "mal" ? null : vSem,
            maxDia: vDia === "mal" ? null : vDia,
            muyTarde: efectivo === "opciones" && vMuy !== "mal" ? vMuy : null,
            opciones: efectivo === "opciones" ? opciones : (esPersona ? null : []),
          })}>
          {guardando && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
          {t("hr.flex.guardar")}
        </Button>
      )}
    </div>
  );
}

/** En Ajustes → Posiciones, dentro del editor del puesto. Se guarda al momento.
 *  Cerrado no lee nada: abrir el editor de permisos no hace peticiones de más. */
export function HorarioDelPuesto({ posicion }: { posicion: string }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const [abierto, setAbierto] = useState(false);
  const q = usePosicionHorario(abierto ? posicion : null);
  const guardar = useGuardarHorarioPosicion();
  const d = q.data;
  const [inicial, setInicial] = useState<Valor | null>(null);
  useEffect(() => {
    if (d) setInicial({ tipo: d.tipo, maxSemana: d.horasMaxSemana, maxDia: d.horasMaxDia, muyTarde: d.horasMuyTarde, opciones: d.opciones });
  }, [d]);
  return (
    <section className="rounded-panel border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-semibold"><CalendarClock className="h-4 w-4 text-muted-foreground" />{t("hr.flex.titulo")}</h2>
          <p className="mt-1 text-xs text-muted-foreground">{t("hr.flex.subPuesto")}</p>
        </div>
        <Button size="sm" variant="outline" className="shrink-0 rounded-lg" aria-expanded={abierto} onClick={() => setAbierto((x) => !x)}>
          {t(abierto ? "hr.flex.cerrar" : "hr.flex.cambiar")}
        </Button>
      </div>
      {abierto && <div className="mt-3">
        {q.isLoading ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
          : q.isError || !inicial ? (
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              {t("hr.flex.error")}
              <Button size="sm" variant="outline" className="rounded-lg" onClick={() => void q.refetch()}>{t("hr.casos.reintentar")}</Button>
            </div>
          ) : (
            <Formulario t={t} inicial={inicial} esPersona={false} deshabilitado={!d?.puede} guardando={guardar.isPending}
              onGuardar={(v) => guardar.mutate({ ...v, posicion }, {
                onSuccess: () => toast({ title: t("hr.flex.guardado") }),
                onError: (e) => toast({ title: t("hr.flex.noSeGuardo"), description: (e as Error).message, variant: "destructive" }),
              })} />
          )}
        {d && !d.puede && <p className="mt-2 text-xs text-muted-foreground">{t("hr.flex.sinPermiso")}</p>}
      </div>}
    </section>
  );
}

/** En Horarios del equipo, en la fila de cada persona: cerrado muestra el resumen. */
export function HorarioDePersona({ uid, tipo }: { uid: string; tipo: TipoDePersona | undefined }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const guardar = useGuardarHorarioPersona();
  const [abierto, setAbierto] = useState(false);
  const [inicial, setInicial] = useState<Valor | null>(null);
  useEffect(() => {
    if (tipo) setInicial({
      tipo: tipo.tipoPropio, maxSemana: tipo.maxSemanaPropio, maxDia: tipo.maxDiaPropio, muyTarde: tipo.muyTardePropio,
      opciones: tipo.opcionesPropias ? tipo.opciones : null,
    });
  }, [tipo]);
  if (!tipo || !inicial) return null;
  // Lo que tendría sin lo propio (para «Como su Posición»).
  const heredado = { tipo: tipo.tipoPosicion, opciones: tipo.opcionesPropias ? [] : tipo.opciones };
  return (
    <div data-tipo-horario-fila className="flex flex-col gap-2 text-xs text-muted-foreground">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-foreground">{t("hr.flex.titulo")}</span>
        <span>{resumenTipo(t, tipo.tipo, tipo.opciones)}{tipo.origen === "persona" ? ` · ${t("hr.flex.propio")}` : ""}</span>
        <button type="button" onClick={() => setAbierto((x) => !x)} className="font-medium text-primary hover:underline">
          {t(abierto ? "hr.flex.cerrar" : "hr.flex.cambiar")}
        </button>
      </div>
      {abierto && (
        <div className="rounded-xl border border-border/50 bg-background/30 p-3">
          <Formulario t={t} inicial={inicial} esPersona deshabilitado={false} guardando={guardar.isPending} heredado={heredado}
            onGuardar={(v) => guardar.mutate({ ...v, uid }, {
              onSuccess: () => { toast({ title: t("hr.flex.guardado") }); setAbierto(false); },
              onError: (e) => toast({ title: t("hr.flex.noSeGuardo"), description: (e as Error).message, variant: "destructive" }),
            })} />
        </div>
      )}
    </div>
  );
}
