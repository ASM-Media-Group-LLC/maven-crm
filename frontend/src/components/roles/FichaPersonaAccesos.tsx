import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, ChevronDown, ChevronRight, Eye, Loader2, Search, Undo2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Switch } from "@/components/ui/switch";
import { TONO_CHIP } from "@/components/hr/PiezasPersona";
import { EditorAccesosPersona } from "@/components/ajustes/EditorAccesosPersona";
import { InterruptoresDeLaPersona, claveInterruptores } from "@/components/ajustes/InterruptoresDeLaPersona";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/hooks/useLanguage";
import { supabase } from "@/integrations/supabase/client";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { cn } from "@/lib/utils";
import { entrarVerComo } from "@/lib/verComoPersona";
import type { TranslationKey } from "@/lib/i18n";
import type { AlcanceDatos } from "@/lib/posiciones/catalogo";
import { conCasilla, guardarPermisosPosicion } from "@/lib/posiciones/guardar";
import { INTERRUPTORES, aGuardar, type FilaInterruptor } from "@/lib/posiciones/interruptores";
import { SelectorNivel, ETIQUETA_NIVEL } from "@/components/roles/SelectorNivel";
import { checksConNivel, nivelActual, type Nivel } from "@/lib/roles/niveles";
import { SECCIONES, OPCIONES, normalizar, opcionesDe, type IdSeccion, type Opcion } from "@/lib/roles/guia";

// ENTRAR POR LA PERSONA (Alvaro, 07/12/2026: «que las empresas puedan dar o no
// dar acceso a las personas de forma muy fácil; es el concepto de la plataforma»).
// Se busca a la persona y se ve TODO lo que puede y no puede, por tema, con de
// dónde le viene (su Posición o «solo para ella»), y se prende o apaga ahí mismo.
// Abajo, el historial de cambios con «Deshacer». Las reglas son las de siempre y
// las valida la base: nadie lo suyo, nunca más de lo que uno tiene.

// ── Los datos (los mismos de constructor_posiciones_datos) ──

export interface PosicionFicha {
  id: string; nombre: string; activa: boolean; updated_at: string; protegida?: boolean; asignable?: boolean;
  acceso_total: boolean; todas_creadoras: boolean;
  checks: Record<string, boolean>; alcances: Record<string, AlcanceDatos>;
  modalidad_id?: string | null; registra_horas?: boolean | null; registra_comida?: boolean | null; registra_bano?: boolean | null;
}
export interface DatosFicha {
  posiciones: PosicionFicha[];
  asignaciones: { user_id: string; posicion_id: string }[];
  personas: { id: string; full_name: string | null; editable?: boolean }[];
  acciones: Record<string, boolean>;
  revisiones?: { user_id: string; revision: number; denegadas: string[] }[];
  duenos?: { user_id: string }[];
  dueno?: boolean;
}

const LISTA = "flex flex-col divide-y divide-border/40 dark:divide-border/20";
const CLAVE_DATOS = ["posiciones-borrador"];
const CLAVE_HISTORIAL = ["accesos-historial"];

const iniciales = (n: string | null) => (n ?? "?").split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]!.toUpperCase()).join("");

function Letra({ nombre, grande }: { nombre: string | null; grande?: boolean }) {
  return (
    <span className={cn("flex shrink-0 items-center justify-center rounded-full bg-foreground/10 font-semibold", grande ? "h-16 w-16 text-xl" : "h-9 w-9 text-xs")}>
      {iniciales(nombre)}
    </span>
  );
}

/** El nombre de una casilla, en palabras de la guía. */
export function nombreDeClave(clave: string, t: (k: TranslationKey) => string): string {
  const op = OPCIONES.find((o) => o.fuente.tipo === "check" && o.fuente.clave === clave);
  if (op) return t(op.texto?.t ?? op.etiqueta ?? ("roles.titulo" as TranslationKey));
  return clave.replace(/^N:/, "").replace("|*", "").replace("|", " › ");
}

const interruptorDe = (clave: string) => INTERRUPTORES.find((i) => i.claves.includes(clave));

/** Los ajustes propios de la persona (los interruptores), si quien mira puede verlos. */
function useAjustesPropios(persona: string) {
  return useQuery({
    queryKey: claveInterruptores(persona),
    queryFn: async () => {
      const { data, error } = await (supabase as unknown as { rpc: (f: string, a: Record<string, unknown>) => Promise<{ data: { filas?: FilaInterruptor[] } | null; error: { message: string } | null }> })
        .rpc("interruptores_de_persona", { _persona: persona });
      if (error) throw error;
      return data;
    },
    retry: false,
  });
}

// ── LA LISTA DE GENTE ──

export function PersonasAccesos({ datos, onAbrir }: { datos: DatosFicha; onAbrir: (id: string) => void }) {
  const { t } = useLanguage();
  const [busca, setBusca] = useState("");
  const posDe = useMemo(() => new Map(datos.posiciones.map((p) => [p.id, p])), [datos]);
  const filas = useMemo(() => datos.personas.map((p) => {
    const pos = datos.asignaciones.filter((a) => a.user_id === p.id).map((a) => posDe.get(a.posicion_id)).filter(Boolean) as PosicionFicha[];
    return { ...p, pos };
  }).sort((a, b) => (a.full_name ?? "").localeCompare(b.full_name ?? "")), [datos, posDe]);
  const q = normalizar(busca.trim());
  const vistas = q ? filas.filter((f) => normalizar(`${f.full_name ?? ""} ${f.pos.map((p) => p.nombre).join(" ")}`).includes(q)) : filas;
  const sinPuesto = filas.filter((f) => f.pos.length === 0).length;
  const varios = filas.filter((f) => f.pos.length > 1).length;

  return (
    <div>
      <header className="mb-4 px-2">
        <h2 className="font-display text-xl font-bold leading-tight tracking-tight">{t("roles.fp.gente.titulo")}</h2>
        <p className="mt-1 text-[13px] text-muted-foreground">{t("roles.fp.gente.sub")}</p>
      </header>
      {(sinPuesto > 0 || varios > 0) && (
        <p className="mx-2 mb-3 flex items-start gap-2 text-[13px] text-warning">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{[sinPuesto > 0 && t("roles.fp.orden.sinPuesto", { n: sinPuesto }), varios > 0 && t("roles.fp.orden.varios", { n: varios })].filter(Boolean).join(" · ")}</span>
        </p>
      )}
      <label className="relative mx-2 mb-2 block">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={t("roles.fp.buscar")} aria-label={t("roles.fp.buscar")} autoFocus
          className="h-10 w-full rounded-lg bg-foreground/[0.06] pl-8 pr-3 text-sm placeholder:text-muted-foreground/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/50" />
      </label>
      {vistas.length === 0 && <p className="px-2 py-3 text-sm text-muted-foreground">{t("roles.pp.nadie")}</p>}
      <ul className={LISTA}>
        {vistas.map((f) => (
          <li key={f.id}>
            <button type="button" onClick={() => onAbrir(f.id)} className="flex w-full items-center gap-3 rounded-lg px-2 py-3 text-left transition hover:bg-foreground/[0.03]">
              <Letra nombre={f.full_name} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-medium">{f.full_name ?? "—"}</span>
                <span className={cn("block truncate text-xs", f.pos.length === 1 ? "text-muted-foreground" : "text-warning")}>
                  {f.pos.length === 0 ? t("roles.pp.sinPuesto") : f.pos.map((p) => p.nombre).join(" + ")}
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/40" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ── LA FICHA DE UNA PERSONA ──

type Pedido =
  | { modo: "posicion"; op: Opcion; clave: string; pos: PosicionFicha; valor: boolean }
  | { modo: "persona"; op: Opcion; clave: string; valor: boolean; comoPosicion: boolean }
  | { modo: "nivel"; seccion: IdSeccion; pos: PosicionFicha; nivel: Nivel };

export function FichaPersona({ id, datos, onVolver }: { id: string; datos: DatosFicha; onVolver: () => void }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const qc = useQueryClient();
  const persona = datos.personas.find((p) => p.id === id);
  const ajustes = useAjustesPropios(id);
  const [abierto, setAbierto] = useState<IdSeccion | null>(null);
  const [pedido, setPedido] = useState<Pedido | null>(null);
  const [cambiarPuesto, setCambiarPuesto] = useState(false);

  const misPos = datos.posiciones.filter((p) => p.activa && datos.asignaciones.some((a) => a.user_id === id && a.posicion_id === p.id));
  const esDueno = (datos.duenos ?? []).some((d) => d.user_id === id);
  const soyYo = id === user?.id;
  const propias = ajustes.data?.filas ?? [];
  const nombre = persona?.full_name ?? "—";

  /** ¿La tiene, y de dónde le viene? */
  const estado = (clave: string) => {
    const pos = misPos.filter((p) => p.acceso_total || p.checks?.[clave] === true);
    const porPosicion = pos.length > 0;
    const it = interruptorDe(clave);
    const fila = it ? propias.find((f) => f.clave === clave) : undefined;
    const tiene = fila ? fila.valor : porPosicion;
    return { tiene, porPosicion, propia: !!fila, de: pos.map((p) => p.nombre) };
  };

  const guardar = useMutation({
    mutationFn: async (p: Pedido) => {
      if (p.modo === "posicion") {
        await guardarPermisosPosicion(p.pos, { checks: conCasilla(p.pos.checks ?? {}, p.clave, p.valor) });
        return;
      }
      if (p.modo === "nivel") {
        await guardarPermisosPosicion(p.pos, { checks: checksConNivel(p.pos.checks ?? {}, p.seccion, p.nivel) });
        return;
      }
      const it = interruptorDe(p.clave)!;
      const { error } = await (supabase as unknown as { rpc: (f: string, a: Record<string, unknown>) => Promise<{ error: { message: string } | null }> })
        .rpc("persona_interruptor_guardar", { _persona: id, _interruptor: it.id, _valor: p.comoPosicion ? null : aGuardar(p.valor ? "si" : "no") });
      if (error) throw error;
    },
    onSuccess: async () => {
      setPedido(null);
      await Promise.all([
        qc.invalidateQueries({ queryKey: CLAVE_DATOS }),
        qc.invalidateQueries({ queryKey: claveInterruptores(id) }),
        qc.invalidateQueries({ queryKey: ["personas-con-interruptores"] }),
        qc.invalidateQueries({ queryKey: CLAVE_HISTORIAL }),
        qc.invalidateQueries({ queryKey: ["user-permissions"] }),
        qc.invalidateQueries({ queryKey: ["mis-funciones-posicion"] }),
      ]);
      toast.success(t("roles.op.aplicado"));
    },
    onError: (e) => toast.error(mensajeAmigable(e, t("roles.op.fallo"))),
  });

  /** Tocar el interruptor de una opción: a la persona sola si se puede; si no, a su Posición. */
  const tocar = (op: Opcion, clave: string) => {
    const e = estado(clave);
    const valor = !e.tiene;
    if (interruptorDe(clave)) {
      setPedido({ modo: "persona", op, clave, valor, comoPosicion: valor === e.porPosicion });
      return;
    }
    setPedido({ modo: "posicion", op, clave, pos: misPos[0]!, valor });
  };
  /** Por qué no se puede tocar (o null si se puede). */
  const bloqueo = (clave: string): string | null => {
    if (esDueno) return t("roles.fp.bloq.dueno");
    if (soyYo) return t("settings.exig.motivo.propio");
    if (!persona?.editable && !datos.dueno) return t("roles.op.bloqueada");
    if (interruptorDe(clave)) return null;
    if (misPos.length === 0) return t("roles.fp.bloq.sinPuesto");
    if (misPos.length > 1) return t("roles.fp.bloq.varios");
    const p = misPos[0]!;
    if (p.acceso_total) return t("roles.op.total");
    if (p.protegida || datos.acciones?.permisos === false) return t("roles.op.bloqueada");
    return null;
  };
  /** Por qué no se le puede cambiar el nivel de un tema (es de su Posición). */
  const bloqueoNivel = (): string | null => {
    if (esDueno) return t("roles.fp.bloq.dueno");
    if (soyYo) return t("settings.exig.motivo.propio");
    if (!persona?.editable && !datos.dueno) return t("roles.op.bloqueada");
    if (misPos.length === 0) return t("roles.fp.bloq.sinPuesto");
    if (misPos.length > 1) return t("roles.fp.bloq.varios");
    const p = misPos[0]!;
    if (p.acceso_total) return t("roles.op.total");
    if (p.protegida || datos.acciones?.permisos === false) return t("roles.op.bloqueada");
    return null;
  };
  const genteEn = (pid: string) => datos.asignaciones.filter((a) => a.posicion_id === pid).length;

  if (!persona) return <p className="px-2 text-sm text-muted-foreground">{t("roles.pp.nadie")}</p>;

  const temas = SECCIONES.map((sec) => {
    const ops = opcionesDe(sec.id).filter((o) => o.fuente.tipo === "check");
    const si = ops.filter((o) => estado((o.fuente as { clave: string }).clave).tiene).length;
    return { sec, ops, si };
  }).filter((x) => x.ops.length > 0);
  const total = temas.reduce((n, x) => n + x.si, 0);
  const soloSuyas = propias.length;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-8">
      <button type="button" onClick={onVolver} className="inline-flex w-fit items-center gap-1 px-1 text-xs text-muted-foreground transition hover:text-foreground">
        <ChevronRight className="h-3.5 w-3.5 rotate-180" />{t("roles.fp.gente.titulo")}
      </button>

      <header className="-mt-4 flex flex-col items-center px-2 text-center">
        <Letra nombre={nombre} grande />
        <h2 className="mt-3 font-display text-2xl font-bold leading-tight tracking-tight">{nombre}</h2>
        <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
          {misPos.length === 0
            ? <span className={cn("rounded-full px-2.5 py-0.5 text-xs", TONO_CHIP.ambar)}>{t("roles.pp.sinPuesto")}</span>
            : misPos.map((p) => <span key={p.id} className="rounded-full bg-foreground/10 px-2.5 py-0.5 text-xs">{p.nombre}</span>)}
          {persona.editable && !esDueno && !soyYo && (
            <button type="button" onClick={() => setCambiarPuesto(true)} className="px-1.5 text-xs font-medium text-marca-texto hover:underline">{t("roles.fp.cambiarPuesto")}</button>
          )}
        </div>
        {misPos.length > 1 && <p className="mt-2 max-w-md text-xs text-warning">{t("roles.fp.aviso.varios")}</p>}
        {datos.dueno && !esDueno && !soyYo && (
          // «Ver como esta persona» (solo el dueño, solo mirar; 01/12/2026).
          <button type="button" onClick={() => entrarVerComo({ id, nombre })}
            className="mt-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            <Eye className="h-3.5 w-3.5" aria-hidden />{t("plataforma.verComo.boton")}
          </button>
        )}
        <div className="mt-5 flex gap-10">
          <div><p className="font-display text-3xl font-bold tabular-nums">{total}</p><p className="text-xs text-muted-foreground">{t("roles.fp.puede")}</p></div>
          <div><p className="font-display text-3xl font-bold tabular-nums">{soloSuyas}</p><p className="text-xs text-muted-foreground">{t("roles.fp.soloSuyas")}</p></div>
        </div>
      </header>

      <section>
        <div className="mb-2 px-2">
          <h3 className="font-display text-lg font-semibold tracking-tight">{t("roles.fp.temas")}</h3>
          <p className="mt-1 text-[13px] text-muted-foreground">{t("roles.fp.temas.sub")}</p>
        </div>
        <ul className={LISTA}>
          {temas.map(({ sec, ops, si }) => {
            const abiertoAqui = abierto === sec.id;
            const noNivel = bloqueoNivel();
            return (
              <li key={sec.id}>
                {/* El nivel del tema (Nada · Ver · Hacer · Administrar) y, al abrir, «Avanzado»: cada cosa. */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-2 py-3">
                  <span className={cn("h-6 w-6 shrink-0 rounded-[7px]", sec.color)} aria-hidden />
                  <span className="min-w-0 flex-1 text-[15px] font-medium">{t(sec.etiqueta)}</span>
                  <SelectorNivel seccion={sec.id} etiqueta={t(sec.etiqueta)} desactivado={!!noNivel || guardar.isPending}
                    valor={nivelActual(sec.id, (c) => estado(c).tiene)}
                    onElegir={(n) => setPedido({ modo: "nivel", seccion: sec.id, pos: misPos[0]!, nivel: n })} />
                  <button type="button" onClick={() => setAbierto(abiertoAqui ? null : sec.id)} aria-expanded={abiertoAqui}
                    className="inline-flex shrink-0 items-center justify-end gap-1 rounded-full px-2 py-1 text-xs text-muted-foreground transition hover:bg-foreground/[0.04] hover:text-foreground sm:w-36">
                    <span className="tabular-nums">{t("roles.tema.de", { a: si, b: ops.length })}</span>
                    <span className="hidden sm:inline">· {t("roles.nivel.avanzado")}</span>
                    <ChevronDown className={cn("h-3.5 w-3.5 transition", abiertoAqui && "rotate-180")} />
                  </button>
                </div>
                {abiertoAqui && (
                  <ul className={cn(LISTA, "mb-3 ml-9")}>
                    {ops.map((op) => {
                      const clave = (op.fuente as { clave: string }).clave;
                      const e = estado(clave);
                      const no = bloqueo(clave);
                      const titulo = nombreDeClave(clave, t);
                      return (
                        <li key={op.id} className="flex items-center gap-3 py-2.5 pr-2">
                          <div className="min-w-0 flex-1">
                            <p className={cn("text-sm", !e.tiene && "text-muted-foreground")}>{titulo}</p>
                            <p className="mt-0.5 text-[11px] text-muted-foreground">
                              {e.propia
                                ? <span className={cn("rounded-full px-1.5 py-px", TONO_CHIP.ambar)}>{t("roles.fp.de.persona")}</span>
                                : e.tiene ? t("roles.fp.de.posicion", { pos: e.de.join(", ") }) : t("roles.fp.de.no")}
                              {no && <> · {no}</>}
                            </p>
                          </div>
                          <Switch checked={e.tiene} disabled={!!no || guardar.isPending} onCheckedChange={() => tocar(op, clave)} aria-label={titulo} />
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {!esDueno && (
        <section>
          <div className="mb-2 px-2">
            <h3 className="font-display text-lg font-semibold tracking-tight">{t("roles.fp.propios")}</h3>
            <p className="mt-1 text-[13px] text-muted-foreground">{t("roles.fp.propios.sub")}</p>
          </div>
          <div className="px-2"><InterruptoresDeLaPersona persona={id} /></div>
        </section>
      )}

      <section>
        <div className="mb-2 px-2">
          <h3 className="font-display text-lg font-semibold tracking-tight">{t("roles.h.titulo")}</h3>
          <p className="mt-1 text-[13px] text-muted-foreground">{t("roles.h.sub.persona")}</p>
        </div>
        <HistorialAccesos datos={datos} persona={id} />
      </section>

      <AlertDialog open={!!pedido} onOpenChange={(o) => { if (!o && !guardar.isPending) setPedido(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{pedido && (pedido.modo === "nivel"
              ? t("roles.nivel.confirmar", { tema: t(SECCIONES.find((x) => x.id === pedido.seccion)!.etiqueta), nivel: t(ETIQUETA_NIVEL[pedido.nivel]), pos: pedido.pos.nombre })
              : t(pedido.valor ? "roles.op.confirmar.prender" : "roles.op.confirmar.apagar", { op: nombreDeClave(pedido.clave, t), pos: pedido.modo === "posicion" ? pedido.pos.nombre : nombre }))}</AlertDialogTitle>
            <AlertDialogDescription>
              {pedido?.modo === "posicion" || pedido?.modo === "nivel"
                ? t("roles.fp.conf.posicion", { pos: pedido.pos.nombre, n: genteEn(pedido.pos.id) })
                : pedido?.comoPosicion ? t("roles.fp.conf.vuelve", { nombre }) : t("roles.fp.conf.persona", { nombre })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={guardar.isPending}>{t("roles.op.cancelar")}</AlertDialogCancel>
            <AlertDialogAction disabled={guardar.isPending} onClick={(ev) => { ev.preventDefault(); if (pedido) guardar.mutate(pedido); }}>
              {guardar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : t("roles.op.aplicar")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {cambiarPuesto && (
        <EditorAccesosPersona persona={persona} posiciones={datos.posiciones.filter((p) => p.asignable !== false)}
          asignadas={datos.asignaciones.filter((a) => a.user_id === id).map((a) => a.posicion_id)}
          revision={datos.revisiones?.find((r) => r.user_id === id)} onCerrar={() => { setCambiarPuesto(false); void qc.invalidateQueries({ queryKey: CLAVE_HISTORIAL }); }} />
      )}
    </div>
  );
}

// ── EL HISTORIAL (con Deshacer) ──

interface Cambio {
  id: string;
  cuando: string;
  quien: string;
  texto: string;
  /** Lo que hace «Deshacer», si todavía se puede. */
  deshacer?: () => Promise<void>;
}

type FilaAud = { id: string; user_id: string; actor: string | null; antes: { posiciones?: string[]; revision?: number } | null; despues: { posiciones?: string[]; revision?: number } | null; created_at: string };
type FilaRev = { id: string; posicion_id: string; actor: string | null; antes: Record<string, unknown> | null; despues: Record<string, unknown> | null; created_at: string };
type FilaInt = { user_id: string; clave: string; valor: boolean; cambiado_por: string | null; cambiado_at: string };

const sinTipar = supabase as unknown as {
  from: (t: string) => { select: (c: string) => { order: (c: string, o: { ascending: boolean }) => { limit: (n: number) => Promise<{ data: unknown[] | null; error: { message: string } | null }> } } };
  rpc: (f: string, a: Record<string, unknown>) => Promise<{ error: { message: string } | null }>;
};

async function leer<T>(tabla: string, columnas: string, orden: string): Promise<T[] | null> {
  const { data, error } = await sinTipar.from(tabla).select(columnas).order(orden, { ascending: false }).limit(200);
  return error ? null : (data as T[]);
}

/** Las casillas que cambiaron entre dos fotos de una Posición. */
export function casillasCambiadas(antes: Record<string, unknown> | null, despues: Record<string, unknown> | null) {
  const a = (antes?.checks as Record<string, boolean> | undefined) ?? {};
  const d = (despues?.checks as Record<string, boolean> | undefined) ?? {};
  const sueltas = !despues?.checks; // las fotos viejas guardaban solo la casilla
  const fuente = sueltas ? { a: antes ?? {}, d: despues ?? {} } : { a, d };
  const claves = new Set([...Object.keys(fuente.a), ...Object.keys(fuente.d)]);
  return [...claves].filter((k) => (k.startsWith("N:") || k.includes("|")) && (fuente.a[k] === true) !== (fuente.d[k] === true))
    .map((k) => ({ clave: k, antes: (fuente.a[k] as boolean | null | undefined) ?? null, ahora: fuente.d[k] === true }));
}

export function HistorialAccesos({ datos, persona }: { datos: DatosFicha; persona?: string }) {
  const { t, language } = useLanguage();
  const qc = useQueryClient();
  const nombreDe = useMemo(() => new Map(datos.personas.map((p) => [p.id, p.full_name ?? "—"])), [datos]);
  const posDe = useMemo(() => new Map(datos.posiciones.map((p) => [p.id, p])), [datos]);
  const quien = (id: string | null) => (id && nombreDe.get(id)) || t("roles.h.alguien");

  const q = useQuery({
    queryKey: [...CLAVE_HISTORIAL],
    queryFn: async () => {
      const [aud, rev, ints] = await Promise.all([
        leer<FilaAud>("personas_accesos_auditoria", "id,user_id,actor,antes,despues,created_at", "created_at"),
        leer<FilaRev>("posiciones_revisiones", "id,posicion_id,actor,antes,despues,created_at", "created_at"),
        leer<FilaInt>("personas_interruptores", "user_id,clave,valor,cambiado_por,cambiado_at", "cambiado_at"),
      ]);
      return { aud, rev, ints };
    },
  });
  const [deshaciendo, setDeshaciendo] = useState<Cambio | null>(null);
  const hacer = useMutation({
    mutationFn: async (c: Cambio) => { await c.deshacer!(); },
    onSuccess: async () => {
      setDeshaciendo(null);
      await Promise.all([CLAVE_DATOS, CLAVE_HISTORIAL, ["personas-con-interruptores"], ["user-permissions"]].map((k) => qc.invalidateQueries({ queryKey: k })));
      if (persona) await qc.invalidateQueries({ queryKey: claveInterruptores(persona) });
      toast.success(t("roles.h.deshecho"));
    },
    onError: (e) => toast.error(mensajeAmigable(e, t("roles.op.fallo"))),
  });

  const cambios = useMemo((): Cambio[] => {
    if (!q.data) return [];
    const out: Cambio[] = [];
    const nombresPos = (ids?: string[]) => (ids ?? []).map((x) => posDe.get(x)?.nombre ?? "—").join(" + ") || t("roles.pp.sinPuesto");
    const actuales = (uid: string) => datos.asignaciones.filter((a) => a.user_id === uid).map((a) => a.posicion_id).sort().join(",");

    // 1) Cambios de Posición de una persona. «Deshacer» solo el último de cada persona
    //    y solo si sigue como quedó.
    const vistos = new Set<string>();
    for (const r of q.data.aud ?? []) {
      if (persona && r.user_id !== persona) continue;
      const ultimo = !vistos.has(r.user_id); vistos.add(r.user_id);
      const sigueIgual = [...(r.despues?.posiciones ?? [])].sort().join(",") === actuales(r.user_id);
      const rev = datos.revisiones?.find((x) => x.user_id === r.user_id);
      out.push({
        id: `a${r.id}`, cuando: r.created_at, quien: quien(r.actor),
        texto: t("roles.h.puesto", { persona: nombreDe.get(r.user_id) ?? "—", antes: nombresPos(r.antes?.posiciones), ahora: nombresPos(r.despues?.posiciones) }),
        deshacer: ultimo && sigueIgual && r.antes ? async () => {
          const ids = r.antes!.posiciones ?? [];
          const { error } = await sinTipar.rpc("persona_aplicar_accesos", {
            _user_id: r.user_id, _revision: rev?.revision ?? r.despues?.revision ?? 0, _posiciones: ids, _denegadas: [],
            _versiones: Object.fromEntries(datos.posiciones.filter((p) => ids.includes(p.id) || (r.despues?.posiciones ?? []).includes(p.id)).map((p) => [p.id, p.updated_at])),
          });
          if (error) throw error;
        } : undefined,
      });
    }

    // 2) Casillas prendidas o apagadas en una Posición.
    const misPos = persona ? new Set(datos.asignaciones.filter((a) => a.user_id === persona).map((a) => a.posicion_id)) : null;
    for (const r of q.data.rev ?? []) {
      if (misPos && !misPos.has(r.posicion_id)) continue;
      const pos = posDe.get(r.posicion_id);
      for (const c of casillasCambiadas(r.antes, r.despues).slice(0, 12)) {
        const sigue = pos && (pos.checks?.[c.clave] === true) === c.ahora;
        out.push({
          id: `r${r.id}${c.clave}`, cuando: r.created_at, quien: quien(r.actor),
          texto: t(c.ahora ? "roles.h.prendio" : "roles.h.apago", { op: nombreDeClave(c.clave, t), pos: pos?.nombre ?? "—" }),
          deshacer: sigue && pos && !pos.acceso_total ? async () => { await guardarPermisosPosicion(pos, { checks: conCasilla(pos.checks ?? {}, c.clave, c.antes) }); } : undefined,
        });
      }
    }

    // 3) Ajustes «solo para esta persona» (se guarda el último cambio de cada uno).
    for (const r of q.data.ints ?? []) {
      if (persona && r.user_id !== persona) continue;
      const it = interruptorDe(r.clave);
      if (!it || (it.claves.length > 1 && it.claves[0] !== r.clave)) continue; // mensajes masivos = 2 claves, 1 renglón
      out.push({
        id: `i${r.user_id}${r.clave}`, cuando: r.cambiado_at, quien: quien(r.cambiado_por),
        texto: t(r.valor ? "roles.h.persona.si" : "roles.h.persona.no", { op: t(it.etiqueta), persona: nombreDe.get(r.user_id) ?? "—" }),
        deshacer: async () => {
          const { error } = await sinTipar.rpc("persona_interruptor_guardar", { _persona: r.user_id, _interruptor: it.id, _valor: null });
          if (error) throw error;
        },
      });
    }
    return out.sort((a, b) => b.cuando.localeCompare(a.cuando)).slice(0, persona ? 40 : 120);
  }, [q.data, datos, persona, posDe, nombreDe]); // eslint-disable-line react-hooks/exhaustive-deps

  const fecha = (iso: string) => new Date(iso).toLocaleString(language === "en" ? "en-US" : "es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

  if (q.isLoading) return <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  const nadaQueVer = !q.data || (q.data.aud === null && q.data.rev === null && q.data.ints === null);
  if (nadaQueVer) return <p className="px-2 text-sm text-muted-foreground">{t("roles.h.soloDueno")}</p>;
  if (cambios.length === 0) return <p className="px-2 text-sm text-muted-foreground">{t("roles.h.nada")}</p>;
  return (
    <>
      <ul className={LISTA}>
        {cambios.map((c) => (
          <li key={c.id} className="flex items-start gap-3 px-2 py-3">
            <Check className="mt-1 h-3.5 w-3.5 shrink-0 text-muted-foreground/60" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-sm">{c.texto}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{c.quien} · {fecha(c.cuando)}</p>
            </div>
            {c.deshacer && (
              <button type="button" onClick={() => setDeshaciendo(c)} disabled={hacer.isPending}
                className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-border/60 px-2.5 text-xs font-medium hover:bg-foreground/[0.06] disabled:opacity-50">
                <Undo2 className="h-3 w-3" aria-hidden />{t("roles.h.deshacer")}
              </button>
            )}
          </li>
        ))}
      </ul>
      <AlertDialog open={!!deshaciendo} onOpenChange={(o) => { if (!o && !hacer.isPending) setDeshaciendo(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("roles.h.deshacer.titulo")}</AlertDialogTitle>
            <AlertDialogDescription>{deshaciendo?.texto}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={hacer.isPending}>{t("roles.op.cancelar")}</AlertDialogCancel>
            <AlertDialogAction disabled={hacer.isPending} onClick={(ev) => { ev.preventDefault(); if (deshaciendo) hacer.mutate(deshaciendo); }}>
              {hacer.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : t("roles.h.deshacer")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
