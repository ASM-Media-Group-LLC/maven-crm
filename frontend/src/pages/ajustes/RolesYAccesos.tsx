import { createContext, type ReactNode, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2, Check, History, Lightbulb, ChevronLeft, ChevronRight, Clock, FolderOpen, Loader2, Lock, MessageSquare, Network,
  Phone, Search, ShieldAlert, ShieldCheck, Sparkles, UserRound, Users, Video, Wallet, Workflow, X, ToggleRight } from "lucide-react";
import { toast } from "sonner";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { ICONO_CABECERA } from "@/components/ajustes/PiezasAjustes";
import { Switch } from "@/components/ui/switch";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { TONO_CHIP } from "@/components/hr/PiezasPersona";
import { PorPosicionCampo } from "@/components/roles/PorPosicionCampo";
import { FuncionesEmpresa } from "@/components/roles/FuncionesEmpresa";
import { useFuncionesEmpresa } from "@/hooks/useFuncionesEmpresa";
import { casillaVale } from "@/lib/funcionesEmpresa";
import { FichaPersona, HistorialAccesos, PersonasAccesos, casillasCambiadas } from "@/components/roles/FichaPersonaAccesos";
import { TienenNoTienen } from "@/components/roles/TienenNoTienen";
import { useExigenciasPorPuesto, usePosicionesModoDeTrabajo } from "@/hooks/useExigencias";
import { ConstructorPosiciones, type PestanaConstructor } from "@/pages/ajustes/Posiciones";
import { useMisExigencias } from "@/hooks/useExigencias";
import { InterruptoresDeLaPersona, usePersonasConInterruptores } from "@/components/ajustes/InterruptoresDeLaPersona";
import { useLanguage } from "@/hooks/useLanguage";
import { useAuth } from "@/hooks/useAuth";
import { usePermissions } from "@/hooks/usePermissions";
import { supabase } from "@/integrations/supabase/client";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { guardarPermisosPosicion } from "@/lib/posiciones/guardar";
import { cn } from "@/lib/utils";
import type { TranslationKey } from "@/lib/i18n";
import { ChipCuidado, DibujoFuncion, LineasDeAyuda } from "@/components/roles/AyudaFuncion";
import { GRUPOS_DE, ayudaDe, seSueleDar } from "@/lib/roles/ayuda";
import type { AlcanceDatos } from "@/lib/posiciones/catalogo";
import { COLOR_ESTRUCTURA, COLOR_GENTE, COLOR_MIO, colorSuaveDe, type IdSeccion, type Opcion, OPCIONES, SECCIONES, lugarEnElMenu, normalizar, opcionesDe, palabrasDe, puntaje } from "@/lib/roles/guia";

// ROLES Y ACCESOS COMO LOS AJUSTES DE LA MAC (Alvaro, 03/12/2026). La estructura
// sigue siendo la de BLU/Infloww (Posición + interruptores por persona); esto
// es la puerta para ENCONTRAR cada cosa: buscador por palabras parecidas,
// secciones con su color, cada opción con qué es y un ejemplo. Quien no puede
// cambiar ve lo suyo y lo que no tiene en gris; el Dueño, el Admin y RR. HH.
// lo cambian ahí mismo, por Posición o por persona, con las reglas de siempre
// (las valida la base: nadie lo suyo, nunca más de lo que uno tiene).

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sinTipar = supabase as unknown as { rpc: (fn: string, args?: Record<string, unknown>) => Promise<{ data: any; error: { message: string } | null }> };

interface PosicionGuia {
  id: string; nombre: string; activa: boolean; updated_at: string; protegida?: boolean;
  acceso_total: boolean; todas_creadoras: boolean;
  checks: Record<string, boolean>; alcances: Record<string, AlcanceDatos>;
  modalidad_id?: string | null; registra_horas?: boolean | null; registra_comida?: boolean | null; registra_bano?: boolean | null;
  asignable?: boolean;
}
interface DatosGuia {
  posiciones: PosicionGuia[];
  asignaciones: { user_id: string; posicion_id: string }[];
  personas: { id: string; full_name: string | null; editable?: boolean }[];
  acciones: Record<string, boolean>;
  revisiones?: { user_id: string; revision: number; denegadas: string[] }[];
  duenos?: { user_id: string }[];
  dueno?: boolean;
}

const CLAVE_DATOS = ["posiciones-borrador"];

// Plano (01/12/2026: «sin burbujas ni marcos»): filas con línea fina, sin caja.
const LISTA = "flex flex-col divide-y divide-border/40 dark:divide-border/20";
// Un grupo de renglones dentro de la hoja, como en los Ajustes de la Mac.
const BLOQUE = "flex flex-col divide-y divide-border/40 overflow-hidden rounded-2xl border border-border/40 bg-foreground/[0.035] shadow-sm dark:divide-border/25";
const FILA = "flex w-full items-center gap-3 rounded-lg px-2 py-3.5 text-left transition hover:bg-foreground/[0.03]";


/** Los datos del constructor: solo para quien puede cambiar Posiciones. */
function useDatosGuia(puede: boolean) {
  const { user } = useAuth();
  return useQuery({
    queryKey: [...CLAVE_DATOS, user?.id], enabled: puede && !!user?.id,
    queryFn: async (): Promise<DatosGuia> => {
      const { data, error } = await sinTipar.rpc("constructor_posiciones_datos");
      if (error) throw error;
      if (!data || !Array.isArray(data.posiciones)) throw new Error("sin datos");
      return data;
    },
  });
}

const ICONO: Record<IdSeccion | "mio" | "persona" | "historial" | "funciones" | PestanaConstructor, typeof Phone> = {
  funciones: ToggleRight, mio: UserRound, persona: Users, historial: History, llamadas: Phone, camara: Video, horario: Clock, cowork: Building2, mensajes: MessageSquare,
  oficina: FolderOpen, gente: Users, empresa: ShieldCheck, ventas: Sparkles, operaciones: Workflow, finanzas: Wallet,
  posiciones: ShieldCheck, personas: Users, organigrama: Network,
};
const ESTRUCTURA: Array<{ id: PestanaConstructor; etq: TranslationKey; sub: TranslationKey }> = [
  { id: "posiciones", etq: "roles.s.posiciones", sub: "roles.s.posiciones.sub" },
  { id: "personas", etq: "roles.s.personas", sub: "roles.s.personas.sub" },
  { id: "organigrama", etq: "roles.s.organigrama", sub: "roles.s.organigrama.sub" },
];
const esEstructura = (x: string | null): x is PestanaConstructor => ESTRUCTURA.some((e) => e.id === x);

/** El cuadrito del ícono, con los colores de Argos (COLOR_TEMA en lib/roles/guia). */
function Cuadrito({ id, color, grande, enorme }: { id: keyof typeof ICONO; color: string; grande?: boolean; enorme?: boolean }) {
  const Icono = ICONO[id];
  return (
    <span className={cn("flex shrink-0 items-center justify-center", color,
      enorme ? "h-16 w-16 rounded-[18px] [&>svg]:h-8 [&>svg]:w-8" : grande ? "h-10 w-10 rounded-[11px] [&>svg]:h-5 [&>svg]:w-5" : "h-6 w-6 rounded-[7px] [&>svg]:h-3.5 [&>svg]:w-3.5")}>
      <Icono strokeWidth={2.2} />
    </span>
  );
}

// «persona» = entrar por la persona (07/12/2026); p = la persona abierta.
type Vista = { s: "mio" } | { s: "historial" } | { s: "funciones" } | { s: "persona"; p?: string } | { s: PestanaConstructor; p?: string } | { s: IdSeccion; o?: string };

const VeCtx = createContext<{ ve: (op: Opcion) => boolean; todo: boolean }>({ ve: () => true, todo: true });
const useVe = () => useContext(VeCtx);

export default function RolesYAccesos() {
  const { t } = useLanguage();
  const [params, setParams] = useSearchParams();
  const permisos = usePermissions();
  const puedeCambiar = !permisos.isLoading &&
    (permisos.canAccess("Administración", "Roles") || (permisos.canAccess("Administración", "Usuarios") && permisos.canFunction("N:usr.asignar")));
  const datos = useDatosGuia(puedeCambiar);

  const q = params.get("q") ?? "";
  const s = params.get("s");
  const vista: Vista | null = s === "mio" || s === "historial" || s === "funciones" ? { s } : s === "persona" ? { s, p: params.get("p") ?? undefined } : esEstructura(s) ? { s, p: params.get("p") ?? undefined } : SECCIONES.some((x) => x.id === s) ? { s: s as IdSeccion, o: params.get("o") ?? undefined } : null;

  const ir = (v: Vista | null) => {
    const n = new URLSearchParams();
    if (v) { n.set("s", v.s); if ("o" in v && v.o) n.set("o", v.o); if ("p" in v && v.p) n.set("p", v.p); }
    setParams(n, { replace: false });
  };
  const buscar = (texto: string) => {
    const n = new URLSearchParams(params);
    if (texto) n.set("q", texto); else n.delete("q");
    setParams(n, { replace: true });
  };

  // Quien no puede cambiar nada solo ve lo que SÍ tiene (decisión del dueño 03/12):
  // ni funciones de jefes ni exigencias que a su puesto no le pusieron.
  // Y nadie ve la casilla de una función que la empresa no puso en marcha
  // (cascada Dueño → Admin → RR. HH., 08/12/2026): se enciende en «Funciones de la empresa».
  const loTengo = useLoTengo();
  const cascada = useFuncionesEmpresa().data;
  const ve = (op: Opcion) => (op.fuente.tipo !== "check" || casillaVale(op.fuente.clave, cascada?.apagadas))
    && (puedeCambiar || loTengo(op) === true);

  // En la computadora siempre hay algo a la derecha. Quien da accesos entra por
  // la gente (07/12/2026: «por persona primero»); los demás, por «Mi rol».
  const actual: Vista = vista ?? (puedeCambiar ? { s: "persona" } : { s: "mio" });

  const columna = (
    <Columna q={q} onBuscar={buscar} actual={vista ? actual : null} ir={ir} puedeCambiar={puedeCambiar} conFunciones={!!cascada?.nivel} />
  );

  let derecha: ReactNode;
  if (q.trim()) derecha = <Resultados q={q} datos={puedeCambiar ? datos.data ?? null : null} irVista={(v) => { ir(v); }} ir={(o) => { ir({ s: o.seccion, o: o.id }); }} />;
  else if (actual.s === "mio") derecha = <MiRol ir={ir} />;
  else if (actual.s === "funciones") {
    derecha = !cascada?.nivel ? <MiRol ir={ir} /> : (
      <div>
        <Cabeza id="funciones" color={COLOR_ESTRUCTURA} titulo={t("roles.fe.titulo")} sub={t("roles.fe.sub")} />
        <FuncionesEmpresa onDar={(clave) => {
          const o = OPCIONES.find((x) => x.fuente.tipo === "check" && x.fuente.clave === clave);
          if (o) ir({ s: o.seccion, o: o.id });
        }} />
      </div>
    );
  }
  else if (actual.s === "persona" || actual.s === "historial") {
    const d = datos.data;
    const abierta = actual.s === "persona" && "p" in actual ? actual.p : undefined;
    derecha = !puedeCambiar ? <MiRol ir={ir} />
      : datos.isError ? <p className="px-1 text-xs text-destructive">{t("roles.fallo")}</p>
      : !d ? <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      : actual.s === "historial" ? (
        <div>
          <Cabeza id="historial" color={COLOR_ESTRUCTURA} titulo={t("roles.h.titulo")} sub={t("roles.h.sub")} />
          <HistorialAccesos datos={d} />
        </div>
      )
      : abierta ? <FichaPersona key={abierta} id={abierta} datos={d} onVolver={() => ir({ s: "persona" })} />
      : <PersonasAccesos datos={d} onAbrir={(id) => ir({ s: "persona", p: id })} />;
  }
  else if (esEstructura(actual.s)) {
    const e = ESTRUCTURA.find((x) => x.id === actual.s)!;
    const abierta = "p" in actual ? actual.p ?? null : null;
    derecha = (
      <div className="flex flex-col gap-4">
        {!abierta && <Cabeza id={e.id} color={COLOR_ESTRUCTURA} titulo={t(e.etq)} sub={t(e.sub)} />}
        <ConstructorPosiciones pestana={e.id} abierta={abierta} onAbrir={(id) => ir({ s: e.id, p: id ?? undefined })} />
      </div>
    );
  }
  else {
    const sec = actual as { s: IdSeccion; o?: string };
    const op = sec.o ? OPCIONES.find((o) => o.id === sec.o && o.seccion === sec.s && ve(o)) : undefined;
    derecha = op
      ? <FichaOpcion op={op} datos={puedeCambiar ? datos : null} onVolver={() => ir({ s: sec.s })} irA={(o) => ir({ s: o.seccion, o: o.id })} verHistorial={() => ir({ s: "historial" })} />
      : <SeccionVista id={sec.s} ir={ir} datos={puedeCambiar ? datos.data ?? null : null} />;
  }

  return (
    <VeCtx.Provider value={{ ve, todo: puedeCambiar }}>
    <Page>
      <div className={cn((vista || q.trim()) && "max-lg:hidden")}>
        <PageHeader title={t("roles.titulo")} subtitle={t("roles.sub")} icon={<ShieldCheck />} iconClassName={ICONO_CABECERA} />
      </div>
      <div className="mt-4 flex w-full gap-6 pb-16 lg:items-start">
        {/* Computadora: las dos columnas. Teléfono: la lista o lo abierto, como el iPhone. */}
        <aside className={cn("w-full shrink-0 lg:sticky lg:top-2 lg:block lg:w-72", (vista || q.trim()) && "max-lg:hidden")}>{columna}</aside>
        {/* La hoja (07/12/2026, «se parece al menú»): el contenido va sobre su propia
            superficie, más clara que el menú, como los Ajustes de la Mac. */}
        <section className={cn("min-w-0 max-w-3xl flex-1 lg:rounded-card lg:border lg:border-border/40 lg:bg-foreground/[0.025] lg:px-8 lg:py-7", !vista && !q.trim() && "max-lg:hidden")}>
          {(vista || q.trim()) && !params.get("o") && !params.get("p") && (
            <button type="button" onClick={() => { buscar(""); ir(null); }}
              className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground transition hover:text-foreground lg:hidden">
              <ChevronLeft className="h-4 w-4" />{t("roles.titulo")}
            </button>
          )}
          {derecha}
        </section>
      </div>
    </Page>
    </VeCtx.Provider>
  );
}

// ── LA COLUMNA IZQUIERDA ──

function Columna({ q, onBuscar, actual, ir, puedeCambiar, conFunciones }: {
  q: string; onBuscar: (x: string) => void; actual: Vista | null; ir: (v: Vista) => void; puedeCambiar: boolean; conFunciones: boolean;
}) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { ve } = useVe();
  const nombre = (user?.user_metadata?.full_name as string | undefined) || user?.email || t("roles.s.mio");
  // «/» lleva al buscador desde cualquier parte de la página (si no está escribiendo).
  const campo = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      const en = e.target as HTMLElement | null;
      if (e.key !== "/" || e.metaKey || e.ctrlKey || en?.closest("input, textarea, [contenteditable=true]")) return;
      e.preventDefault(); campo.current?.focus();
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, []);
  const iniciales = nombre.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((x) => x[0]!.toUpperCase()).join("");
  const fila = (id: keyof typeof ICONO, color: string, etq: TranslationKey, v: Vista, n?: number) => {
    const elegida = !q.trim() && actual?.s === v.s;
    return (
      <li key={id}>
        <button type="button" onClick={() => { onBuscar(""); ir(v); }} aria-current={elegida ? "page" : undefined}
          className={cn("flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm transition",
            elegida ? "bg-foreground/[0.08] font-medium text-foreground" : "text-foreground/85 hover:bg-foreground/[0.04]")}>
          <Cuadrito id={id} color={color} />
          <span className="min-w-0 flex-1 truncate">{t(etq)}</span>
          {n != null && <span className="text-xs tabular-nums text-muted-foreground">{n}</span>}
          <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/60 lg:hidden" />
        </button>
      </li>
    );
  };
  return (
    <div className="flex flex-col gap-4">
      <label className="relative block">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input ref={campo} value={q} onChange={(e) => onBuscar(e.target.value)} placeholder={t("roles.buscar.ejemplo")} aria-label={t("roles.buscar.aria")}
          onKeyDown={(e) => {
            // Enter abre el primer resultado; Esc borra lo escrito.
            if (e.key === "Enter") document.querySelector<HTMLButtonElement>("[data-primer-resultado]")?.click();
            else if (e.key === "Escape") onBuscar("");
          }}
          className="h-10 w-full rounded-xl bg-foreground/[0.06] pl-8 pr-8 text-sm placeholder:text-muted-foreground/80 focus:bg-foreground/[0.08] focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/50" />
        {q && (
          <button type="button" onClick={() => onBuscar("")} aria-label={t("roles.volver")}
            className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full bg-foreground/15 text-background">
            <X className="h-3 w-3" />
          </button>
        )}
      </label>
      {/* Como el «Apple ID» de Ajustes: tú, arriba de todo. */}
      <button type="button" onClick={() => { onBuscar(""); ir({ s: "mio" }); }} aria-current={!q.trim() && actual?.s === "mio" ? "page" : undefined}
        className={cn("flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left transition",
          !q.trim() && actual?.s === "mio" ? "bg-foreground/[0.08]" : "hover:bg-foreground/[0.04]")}>
        <span className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-semibold", COLOR_MIO)}>{iniciales}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold leading-tight text-foreground">{nombre}</span>
          <span className="mt-0.5 block truncate text-xs text-muted-foreground">{t("roles.mio.fila")}</span>
        </span>
        <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/60 lg:hidden" />
      </button>
      {puedeCambiar && (
        <Grupo titulo={t("roles.fp.gente.titulo")}>
          {fila("persona", COLOR_GENTE, "roles.fp.gente.fila", { s: "persona" })}
        </Grupo>
      )}
      {conFunciones && (
        <Grupo titulo={t("roles.fe.grupo")}>
          {fila("funciones", COLOR_ESTRUCTURA, "roles.fe.fila", { s: "funciones" })}
        </Grupo>
      )}
      <Grupo titulo={t("roles.grupo.temas")}>
        {SECCIONES.filter((x) => opcionesDe(x.id).some(ve)).map((x) => fila(x.id, x.color, x.etiqueta, { s: x.id }, opcionesDe(x.id).filter(ve).length))}
      </Grupo>
      {puedeCambiar && (
        <Grupo titulo={t("roles.grupo.estructura")}>
          {ESTRUCTURA.map((e) => fila(e.id, COLOR_ESTRUCTURA, e.etq, { s: e.id }))}
          {fila("historial", COLOR_ESTRUCTURA, "roles.h.fila", { s: "historial" })}
        </Grupo>
      )}
    </div>
  );
}

function Grupo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1 px-2 text-xs text-muted-foreground">{titulo}</p>
      <ul className="flex flex-col gap-0.5">{children}</ul>
    </div>
  );
}

// ── LO QUE TENGO YO ──

/** ¿La tengo yo? Las exigencias (cámara, pantalla) no son permisos: null. */
function useLoTengo() {
  const p = usePermissions();
  const mias = useMisExigencias();
  return (op: Opcion): boolean | null => {
    if (op.fuente.tipo === "campo") {
      if (!mias.data) return null;
      return op.fuente.campo === "pide_camara" ? mias.data.camara : op.fuente.campo === "pide_pantalla" ? mias.data.pantalla : null;
    }
    if (p.isLoading) return null;
    const clave = op.fuente.clave;
    if (clave.startsWith("N:")) return p.canFunction(clave, false);
    const [mod, sub] = clave.split("|");
    return sub === "*" ? p.canAccess(mod) : p.canAccess(mod, sub);
  };
}

function Estado({ tengo, exigencia, corto }: { tengo: boolean | null; exigencia?: boolean; corto?: boolean }) {
  const { t } = useLanguage();
  if (tengo === null) return null;
  if (exigencia) {
    return <span className={cn("shrink-0 text-xs", tengo ? "text-warning" : "text-muted-foreground")}>{t(tengo ? "roles.op.teLoPide" : "roles.op.noTeLoPide")}</span>;
  }
  const Icono = tengo ? Check : Lock;
  return (
    <span title={t(tengo ? "roles.op.tuSi" : "roles.op.tuNo")}
      className={cn("inline-flex shrink-0 items-center gap-1.5 text-xs", tengo ? "text-success" : "text-muted-foreground")}>
      <Icono className={cn(tengo ? "h-4 w-4" : "h-3.5 w-3.5")} strokeWidth={tengo ? 2.5 : 2} />
      {!corto && t(tengo ? "roles.op.tuSi" : "roles.op.tuNo")}
    </span>
  );
}

function tituloDe(op: Opcion, t: (k: TranslationKey) => string) {
  return t(op.texto?.t ?? op.etiqueta ?? ("roles.titulo" as TranslationKey));
}

/** ¿Existe ese texto? (las claves que faltan vuelven tal cual). */
const hay = (t: (k: TranslationKey) => string, k?: TranslationKey) => (k && t(k) !== k ? t(k) : null);

/** Quién la tiene, en una etiqueta que se lee de un vistazo. */
type Quienes = { texto: string; tono: "verde" | "neutro" | "apagado"; parte: number };

/** Un renglón de la lista de un tema (07/12/2026, rehecho como los Ajustes de la
 *  Mac): solo el nombre, una frase corta y, a la derecha, quién la tiene. Sin
 *  dibujito (los iconos son del menú) ni etiquetas: lo delicado lleva un escudito. */
function FilaOpcion({ op, onAbrir, quienes, color, primero }: { op: Opcion; onAbrir: () => void; quienes?: Quienes | null; color: string; primero?: boolean }) {
  const { t } = useLanguage();
  const ayuda = ayudaDe(op.fuente);
  const sub = hay(t, op.texto?.c) ?? (op.texto ? t(op.texto.q) : (op.donde ?? []).map((k) => t(k)).join(" › "));
  const cuidado = ayuda?.cuidado && ayuda.cuidado !== "tranquila" ? ayuda.cuidado : null;
  return (
    <li>
      <button type="button" onClick={onAbrir} data-primer-resultado={primero || undefined}
        className={cn("group flex w-full items-center gap-3.5 px-3.5 py-3 text-left transition hover:bg-foreground/[0.05] active:bg-foreground/[0.07]", primero && "bg-foreground/[0.05]")}>
        {/* El dibujito con el color del tema (07/12/2026: «que se sienta como una
            entrada, no como mucho texto»): se ve de un vistazo qué es cada renglón. */}
        <DibujoFuncion icono={ayuda?.icono} className={cn("h-9 w-9 rounded-[10px]", color)} />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-[15px] font-semibold leading-snug text-foreground">
            <span className="truncate">{tituloDe(op, t)}</span>
            {/* La misma pastilla de la ficha (08/12/2026: «esto puede mejorar»): con
                palabras y con fondo, no un texto suelto pegado al nombre. */}
            {cuidado && (
              // Del color del tema («ese amarillo no lo tenemos»); solo «Delicada» va en rojo.
              <ChipCuidado cuidado={cuidado} className={cn("border font-medium",
                cuidado === "delicada" ? "border-destructive/35 bg-destructive/10 text-destructive dark:border-destructive/40 dark:bg-destructive/15 dark:text-foreground/90" : colorSuaveDe(color))} />
            )}
          </p>
          <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground/75">{sub}</p>
        </div>
        {quienes && (
          // Quién la tiene: en palabras y, debajo, una rayita que se llena con los puestos.
          <span title={quienes.texto} className="flex w-28 shrink-0 flex-col items-end gap-1.5">
            <span className={cn("max-w-full truncate text-[13px] leading-none",
              quienes.tono === "verde" ? "font-medium text-success" : quienes.tono === "neutro" ? "text-foreground/85" : "text-muted-foreground")}>
              {quienes.texto}
            </span>
            <span className="h-1 w-16 overflow-hidden rounded-full bg-foreground/10" aria-hidden>
              <span className={cn("block h-full rounded-full", quienes.tono === "verde" ? "bg-success" : "bg-marca")} style={{ width: `${Math.round(quienes.parte * 100)}%` }} />
            </span>
          </span>
        )}
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/30 transition group-hover:translate-x-0.5 group-hover:text-muted-foreground" />
      </button>
    </li>
  );
}

function Cabeza({ id, color, titulo, sub }: { id: keyof typeof ICONO; color: string; titulo: string; sub: string }) {
  return (
    <header className="mb-5 flex items-center gap-3.5 px-1">
      <Cuadrito id={id} color={color} grande />
      <div className="min-w-0">
        <h2 className="font-display text-xl font-bold leading-tight tracking-tight">{titulo}</h2>
        <p className="mt-1 text-[13px] text-muted-foreground">{sub}</p>
      </div>
    </header>
  );
}

function MiRol({ ir }: { ir: (v: Vista) => void }) {
  const { t } = useLanguage();
  const loTengo = useLoTengo();
  const { todo } = useVe();
  const filas = SECCIONES.map((sec) => {
    const ops = opcionesDe(sec.id).filter((o) => o.fuente.tipo === "check");
    return { sec, si: ops.filter((o) => loTengo(o) === true).length, total: ops.length };
  });
  const si = filas.reduce((n, f) => n + f.si, 0);
  const total = filas.reduce((n, f) => n + f.total, 0);
  const visibles = todo ? filas : filas.filter((f) => f.si > 0);
  return (
    <div>
      <Cabeza id="mio" color={COLOR_MIO} titulo={t("roles.s.mio")} sub={t("roles.s.mio.sub")} />
      <div className="mb-6 flex gap-10 px-2">
        <div>
          <p className="text-xs text-muted-foreground">{t("roles.mio.tienes")}</p>
          <p className="mt-0.5 font-display text-3xl font-bold tabular-nums">{si}</p>
        </div>
        {todo && <div>
          <p className="text-xs text-muted-foreground">{t("roles.mio.noTienes")}</p>
          <p className="mt-0.5 font-display text-3xl font-bold tabular-nums text-muted-foreground">{total - si}</p>
        </div>}
      </div>
      <ul className={LISTA}>
        {visibles.map(({ sec, si: n, total: de }) => (
          <li key={sec.id}>
            <button type="button" onClick={() => ir({ s: sec.id })} className={FILA}>
              <Cuadrito id={sec.id} color={sec.color} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{t(sec.etiqueta)}</p>
                {todo && <div className="mt-1.5 h-1 w-full max-w-[14rem] overflow-hidden rounded-full bg-foreground/10">
                  <div className="h-full rounded-full bg-marca" style={{ width: `${de ? Math.round((n / de) * 100) : 0}%` }} />
                </div>}
              </div>
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{todo ? t("roles.tema.de", { a: n, b: de }) : n}</span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/40" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ── UNA SECCIÓN ──

type T = (k: TranslationKey, p?: Record<string, string | number>) => string;

/** La etiqueta: «Todos», «3 de 5 puestos», «Solo Dueño», «Nadie». */
function etiquetaDeQuienes(con: string[], total: number, t: T): Quienes {
  const parte = total ? con.length / total : 0;
  if (con.length === 0) return { texto: t("roles.ay.tienen.nadie"), tono: "apagado", parte };
  if (con.length === total && total > 1) return { texto: t("roles.ay.tienen.todos"), tono: "verde", parte };
  if (con.length === 1) return { texto: t("roles.ay.tienen.solo", { pos: con[0] }), tono: "apagado", parte };
  return { texto: t("roles.ay.tienen.varios", { a: con.length, b: total }), tono: "neutro", parte };
}

function quienesLaTienen(op: Opcion, d: DatosGuia | null, t: T): Quienes | null {
  if (!d || op.fuente.tipo !== "check") return null;
  const clave = op.fuente.clave;
  const activas = d.posiciones.filter((p) => p.activa);
  return etiquetaDeQuienes(activas.filter((p) => p.acceso_total || p.checks?.[clave] === true).map((p) => p.nombre), activas.length, t);
}

/** «Quién la tiene» de cualquier función (la lista de un tema y el buscador). */
function useQuienes(datos: DatosGuia | null): (o: Opcion) => Quienes | null {
  const { t } = useLanguage();
  // Lo que el puesto le pide a su gente (cámara, pantalla…) vive en otra tabla.
  const exig = useExigenciasPorPuesto();
  const modo = usePosicionesModoDeTrabajo();
  return (o) => {
    if (o.fuente.tipo === "check") return quienesLaTienen(o, datos, t);
    const campo = o.fuente.campo;
    const puestos = exig.data?.puestos;
    if (!puestos || !["pide_camara", "pide_pantalla", "debe_cowork", "solo_navegador"].includes(campo)) return null;
    if ((campo === "debe_cowork" || campo === "solo_navegador") && !modo.data) return null;
    const con = puestos.filter((p) => campo === "pide_camara" ? p.pide_camara : campo === "pide_pantalla" ? p.pide_pantalla
      : campo === "debe_cowork" ? modo.data?.[p.id]?.debeCowork !== false : !!modo.data?.[p.id]?.soloNavegador);
    return etiquetaDeQuienes(con.map((p) => p.nombre), puestos.length, t);
  };
}

function SeccionVista({ id, ir, datos }: { id: IdSeccion; ir: (v: Vista) => void; datos: DatosGuia | null }) {
  const { t } = useLanguage();
  const sec = SECCIONES.find((x) => x.id === id)!;
  const { ve } = useVe();
  const ops = opcionesDe(id).filter(ve);
  const quienes = useQuienes(datos);
  const lista = (l: Opcion[]) => (
    <ul className={BLOQUE}>
      {l.map((o) => <FilaOpcion key={o.id} op={o} color={sec.color} onAbrir={() => ir({ s: id, o: o.id })} quienes={quienes(o)} />)}
    </ul>
  );
  // Por grupitos con su subtítulo (07/12/2026) cuando el tema los tiene; lo que
  // no cae en ninguno sale al final, y los temas sin grupitos, como siempre.
  const grupos = GRUPOS_DE[id];
  const grupoDe = (o: Opcion): string | null => ayudaDe(o.fuente)?.grupo ?? null;
  const escritas = ops.filter((o) => o.texto);
  const otras = ops.filter((o) => !o.texto);
  return (
    <div>
      <Cabeza id={id} color={sec.color} titulo={t(sec.etiqueta)} sub={t(sec.sub)} />
      {/* Qué hacer aquí y qué es la columna de la derecha, dicho una vez arriba. */}
      {/* Qué hacer aquí y qué es la columna de la derecha, dicho una vez arriba. */}
      <div className="mb-4 flex items-end justify-between gap-4 px-1 text-xs text-muted-foreground">
        <p>{t("roles.ay.lista.pista")}</p>
        {datos && <p className="shrink-0 pr-12 font-medium text-foreground/70">{t("roles.ay.lista.columna")}</p>}
      </div>
      {grupos ? (
        <div className="flex flex-col gap-6">
          {grupos.map((g) => {
            const suyas = ops.filter((o) => grupoDe(o) === g);
            return suyas.length === 0 ? null : (
              <section key={g} className="flex flex-col gap-1.5">
                <h3 className="flex items-baseline gap-2 px-1 text-[13px] font-semibold text-foreground/80">
                  {t(`roles.ay.g.${g}` as TranslationKey)}
                  <span className="text-xs font-normal tabular-nums text-muted-foreground">{suyas.length}</span>
                </h3>
                {lista(suyas)}
              </section>
            );
          })}
          {ops.some((o) => !grupoDe(o) || !grupos.includes(grupoDe(o)!)) && lista(ops.filter((o) => !grupoDe(o) || !grupos.includes(grupoDe(o)!)))}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {escritas.length > 0 && lista(escritas)}
          {otras.length > 0 && lista(otras)}
        </div>
      )}
    </div>
  );
}

// ── EL BUSCADOR ──

// EL BUSCADOR (08/12/2026, dueño: «que nomás escriba algo y rapidito me lleve… del
// lado derecho empieza a decir todo lo que se tiene, aunque venga de diferentes
// lados»): mientras escribe, a la derecha sale TODO lo que coincide, junto por tema
// (cada tema con su color), con los mismos renglones de la lista y «quién la tiene».
// Enter abre el primero; también salen los temas y las pantallas de Estructura.
function Resultados({ q, ir, irVista, datos }: { q: string; ir: (o: Opcion) => void; irVista: (v: Vista) => void; datos: DatosGuia | null }) {
  const { t } = useLanguage();
  const { ve, todo } = useVe();
  const quienes = useQuienes(datos);
  const palabras = palabrasDe(q);
  const hallados = useMemo(() => OPCIONES.filter(ve)
    .map((o) => {
      const sec = SECCIONES.find((x) => x.id === o.seccion)!;
      const titulo = tituloDe(o, t);
      const sinonimos = o.texto ? t(o.texto.p) : "";
      const resto = [o.texto ? t(o.texto.q) : "", o.texto ? t(o.texto.e) : "", ...(o.donde ?? []).map((k) => t(k)), t(sec.etiqueta)].join(" ");
      return { o, sec, n: puntaje(palabras, { titulo, sinonimos, resto }) };
    })
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    // Solo las que se parecen de verdad: al menos la mitad de lo que saca la mejor.
    .filter((x, _i, l) => x.n >= l[0].n * 0.5)
    .slice(0, 30), [palabras.join(" "), t, ve]); // eslint-disable-line react-hooks/exhaustive-deps

  // Los temas cuyo nombre coincide (para saltar al tema entero).
  const temas = SECCIONES.filter((x) => opcionesDe(x.id).some(ve) && puntaje(palabras, { titulo: t(x.etiqueta), sinonimos: "", resto: "" }) > 0);
  // La gente por nombre (08/12/2026, «personas también»): solo quien da accesos;
  // tocar a alguien abre su ficha de accesos. Coincide por el inicio de cada palabra.
  const gente = useMemo(() => {
    if (!todo || !datos) return [];
    const busca = normalizar(q).split(/\s+/).filter(Boolean);
    if (!busca.length) return [];
    const posDe = new Map(datos.posiciones.map((x) => [x.id, x.nombre]));
    return datos.personas
      .filter((x) => { const partes = normalizar(x.full_name ?? "").split(/\s+/); return busca.every((b) => partes.some((w) => w.startsWith(b))); })
      .map((x) => ({
        id: x.id, nombre: x.full_name ?? "—",
        puesto: datos.asignaciones.filter((a) => a.user_id === x.id).map((a) => posDe.get(a.posicion_id)).filter(Boolean).join(", "),
      }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre)).slice(0, 8);
  }, [q, datos, todo]);
  // Junto por tema, en el orden del mejor resultado de cada uno.
  const grupos: Array<{ sec: (typeof SECCIONES)[number]; ops: Opcion[] }> = [];
  for (const { o, sec } of hallados) {
    const g = grupos.find((x) => x.sec.id === sec.id);
    if (g) g.ops.push(o); else grupos.push({ sec, ops: [o] });
  }

  if (!hallados.length && !temas.length && !gente.length) {
    // Nunca una pared: dice que no hay y deja a la mano todos los temas para entrar.
    return (
      <div>
        <h2 className="px-1 font-display text-xl font-semibold tracking-tight">{t("roles.buscar.titulo", { q: q.trim() })}</h2>
        <p className="mt-1 px-1 text-sm text-muted-foreground">{t("roles.buscar.nada", { q: q.trim() })}</p>
        <h3 className="mb-2 mt-6 px-1 text-[13px] font-medium text-muted-foreground">{t("roles.buscar.mira")}</h3>
        <ul className={BLOQUE}>
          {SECCIONES.filter((x) => opcionesDe(x.id).some(ve)).map((x) => (
            <li key={x.id}>
              <button type="button" onClick={() => irVista({ s: x.id })} className="group flex w-full items-center gap-3.5 px-3.5 py-2.5 text-left transition hover:bg-foreground/[0.05]">
                <Cuadrito id={x.id} color={x.color} grande />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold text-foreground">{t(x.etiqueta)}</p>
                  <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground/75">{t(x.sub)}</p>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/30 transition group-hover:translate-x-0.5 group-hover:text-muted-foreground" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  let primero = true;
  return (
    <div>
      <div className="mb-5 flex items-end justify-between gap-4 px-1">
        <div className="min-w-0">
          <h2 className="truncate font-display text-xl font-semibold tracking-tight">{t("roles.buscar.titulo", { q: q.trim() })}</h2>
          <p className="mt-1 text-xs text-muted-foreground">{t("roles.buscar.resultados", { n: hallados.length + gente.length })}{hallados.length + gente.length > 0 && <> · {t("roles.buscar.enter")}</>}</p>
        </div>
        {todo && datos && hallados.length > 0 && <p className="shrink-0 pr-12 text-xs font-medium text-foreground/70">{t("roles.ay.lista.columna")}</p>}
      </div>
      <div className="flex flex-col gap-6">
        {gente.length > 0 && (
          <section className="animate-in fade-in slide-in-from-bottom-1 duration-200">
            <h3 className="mb-2 flex items-center gap-2 px-1 text-[13px] font-medium text-foreground/85">
              <Cuadrito id="persona" color={COLOR_GENTE} />{t("roles.buscar.personas")}
              <span className="font-normal tabular-nums text-muted-foreground/70">{gente.length}</span>
            </h3>
            <ul className={BLOQUE}>
              {gente.map((g) => {
                const esPrimero = primero; primero = false;
                return (
                  <li key={g.id}>
                    <button type="button" onClick={() => irVista({ s: "persona", p: g.id })} data-primer-resultado={esPrimero || undefined}
                      className={cn("group flex w-full items-center gap-3.5 px-3.5 py-3 text-left transition hover:bg-foreground/[0.05] active:bg-foreground/[0.07]", esPrimero && "bg-foreground/[0.05]")}>
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-foreground/10 text-xs font-semibold text-foreground/85">
                        {g.nombre.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]!.toUpperCase()).join("")}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[15px] font-semibold text-foreground">{g.nombre}</p>
                        <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground/75">{g.puesto || t("roles.buscar.sinPuesto")}</p>
                      </div>
                      <span className="shrink-0 text-xs text-muted-foreground">{t("roles.buscar.verAccesos")}</span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/30 transition group-hover:translate-x-0.5 group-hover:text-muted-foreground" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {temas.length > 0 && (
          <section>
            <h3 className="mb-2 px-1 text-[13px] font-medium text-muted-foreground">{t("roles.buscar.temas")}</h3>
            <ul className={BLOQUE}>
              {temas.map((x) => (
                <li key={x.id}>
                  <button type="button" onClick={() => irVista({ s: x.id })} className="group flex w-full items-center gap-3.5 px-3.5 py-3 text-left transition hover:bg-foreground/[0.05]">
                    <Cuadrito id={x.id} color={x.color} grande />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] font-semibold text-foreground">{t(x.etiqueta)}</p>
                      <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground/75">{t(x.sub)}</p>
                    </div>
                    <span className="text-xs tabular-nums text-muted-foreground">{opcionesDe(x.id).filter(ve).length}</span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/30 transition group-hover:translate-x-0.5 group-hover:text-muted-foreground" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {grupos.map(({ sec, ops }) => (
          <section key={sec.id} className="animate-in fade-in slide-in-from-bottom-1 duration-200">
            <h3 className="mb-2 flex items-center gap-2 px-1 text-[13px] font-medium text-foreground/85">
              <Cuadrito id={sec.id} color={sec.color} />{t(sec.etiqueta)}
              <span className="font-normal tabular-nums text-muted-foreground/70">{ops.length}</span>
            </h3>
            <ul className={BLOQUE}>
              {ops.map((o) => {
                const esPrimero = primero; primero = false;
                return <FilaOpcion key={o.id} op={o} color={sec.color} primero={esPrimero} onAbrir={() => ir(o)} quienes={todo ? quienes(o) : null} />;
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

// ── UNA OPCIÓN ──

function Bloque({ titulo, sub, children }: { titulo: string; sub?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="px-2">
        <h3 className="font-display text-lg font-semibold tracking-tight">{titulo}</h3>
        {sub && <p className="mt-1 text-[13px] text-muted-foreground">{sub}</p>}
      </div>
      {children}
    </div>
  );
}

function FichaOpcion({ op, datos, onVolver, irA, verHistorial }: {
  op: Opcion; datos: ReturnType<typeof useDatosGuia> | null; onVolver: () => void;
  irA: (o: Opcion) => void; verHistorial: () => void;
}) {
  const { t } = useLanguage();
  const sec = SECCIONES.find((x) => x.id === op.seccion)!;
  const tengo = useLoTengo()(op);
  const titulo = tituloDe(op, t);
  const donde = (op.donde ?? []).map((k) => t(k)).join(" › ");
  const clave = op.fuente.tipo === "check" ? op.fuente.clave : null;
  const ayuda = ayudaDe(op.fuente);
  // «Dónde se ve»: el suyo escrito o, si es un lugar del menú, el camino hasta ahí.
  const lugar = clave ? lugarEnElMenu(clave) : null;
  const dondeSeVe = hay(t, op.texto?.d) ?? (lugar ? t("roles.ay.donde.menu", { lugar: lugar.map((k) => t(k)).join(" → ") }) : null);
  const junto = (ayuda?.junto ?? []).flatMap((k) => {
    const otra = OPCIONES.find((o) => o.fuente.tipo === "check" && o.fuente.clave === k);
    return otra ? [{ clave: k, titulo: tituloDe(otra, t), ir: () => irA(otra) }] : [];
  });
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-8">
      <button type="button" onClick={onVolver} className="inline-flex w-fit items-center gap-1 px-1 text-xs lg:hidden text-muted-foreground transition hover:text-foreground">
        <ChevronLeft className="h-3.5 w-3.5" />{t(sec.etiqueta)}
      </button>

      {/* Compacta (07/12/2026): el ícono al lado del nombre, para que lo que importa
          —a quién dársela y quién la tiene— se vea sin bajar. */}
      <header className="flex flex-col gap-3 px-2">
        <div className="flex items-center gap-3.5">
          <Cuadrito id={sec.id} color={sec.color} grande />
          <div className="min-w-0">
            <h2 className="font-display text-2xl font-bold leading-tight tracking-tight">{titulo}</h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
              <Estado tengo={tengo} exigencia={op.fuente.tipo === "campo"} />
              {donde && <span className="text-xs text-muted-foreground">{donde}</span>}
            </div>
          </div>
        </div>
        <p className="text-[15px] leading-relaxed text-muted-foreground">
          {op.texto ? t(op.texto.q) : t("roles.op.sinEjemplo", { donde })}
        </p>
        {tengo === false && op.fuente.tipo === "check" && <p className="text-xs text-muted-foreground/80">{t("roles.op.pideselo")}</p>}
      </header>

      {op.texto && (
        <div className="mx-2 -mt-2 rounded-2xl bg-foreground/[0.04] px-5 py-4">
          <p className="flex items-center gap-1.5 text-[13px] font-semibold text-marca-texto"><Lightbulb className="h-4 w-4" />{t("roles.op.ejemplo")}</p>
          <p className="mt-2 text-[15px] leading-relaxed text-foreground/85">{t(op.texto.e)}</p>
        </div>
      )}

      {(ayuda?.suelen || dondeSeVe || junto.length > 0) && <div className="-mt-3"><LineasDeAyuda ayuda={ayuda ?? {}} donde={dondeSeVe} junto={junto} color={sec.color} /></div>}

      {datos && clave && <PorPosicion clave={clave} titulo={titulo} q={datos} junto={junto} verHistorial={verHistorial} color={sec.color} />}
      {datos && op.fuente.tipo === "campo" && (op.fuente.campo.startsWith("registra_")
        ? <PorPosicionJornada campo={op.fuente.campo as CampoJornada} titulo={titulo} q={datos} />
        : <PorPosicionCampo campo={op.fuente.campo} titulo={titulo} color={sec.color} />)}
      {datos && clave && <SoloEstasPersonas clave={clave} d={datos.data ?? null} />}
      {datos && op.fuente.tipo === "check" && (op.porPersona ? <PorPersona op={op} d={datos.data ?? null} /> : (
        <p className="px-1 text-xs text-muted-foreground">{t("roles.op.soloPosicion")}</p>
      ))}
    </div>
  );
}

type FilaExcepcion = { user_id: string; clave: string; valor: boolean; cambiado_por: string | null; cambiado_at: string };
type FilaRevision = { posicion_id: string; actor: string | null; antes: Record<string, unknown> | null; despues: Record<string, unknown> | null; created_at: string };
const leerTabla = supabase as unknown as {
  from: (t: string) => { select: (c: string) => { order: (c: string, o: { ascending: boolean }) => { limit: (n: number) => Promise<{ data: unknown[] | null; error: unknown }> } } };
};

/** Lo que ya está guardado de esta función: excepciones por persona y cambios de puestos. */
function useRastroDeLaFuncion() {
  return useQuery({
    queryKey: ["roles-rastro-funcion"], staleTime: 30_000,
    queryFn: async () => {
      const [ex, rev] = await Promise.all([
        leerTabla.from("personas_interruptores").select("user_id,clave,valor,cambiado_por,cambiado_at").order("cambiado_at", { ascending: false }).limit(500),
        leerTabla.from("posiciones_revisiones").select("posicion_id,actor,antes,despues,created_at").order("created_at", { ascending: false }).limit(200),
      ]);
      return { excepciones: (ex.data ?? []) as FilaExcepcion[], revisiones: (rev.data ?? []) as FilaRevision[] };
    },
  });
}

const nombresCortos = (lista: string[], t: (k: TranslationKey, p?: Record<string, string | number>) => string) =>
  lista.length <= 4 ? lista.join(", ") : `${lista.slice(0, 4).join(", ")} ${t("roles.ay.yMas", { n: lista.length - 4 })}`;

/** «Solo estas personas» (07/12/2026): quien la tiene o no por un ajuste propio. */
function SoloEstasPersonas({ clave, d }: { clave: string; d: DatosGuia | null }) {
  const { t } = useLanguage();
  const rastro = useRastroDeLaFuncion();
  const suyas = (rastro.data?.excepciones ?? []).filter((e) => e.clave === clave);
  const nombre = (id: string) => d?.personas.find((p) => p.id === id)?.full_name ?? "—";
  return (
    <Bloque titulo={t("roles.ay.solo.titulo")} sub={t("roles.ay.solo.sub")}>
      {suyas.length === 0 ? <p className="px-2 text-sm text-muted-foreground/80">{t("roles.ay.solo.nadie")}</p> : (
        <ul className={cn(LISTA, "px-2")}>
          {suyas.map((e) => (
            <li key={e.user_id} className="flex items-center gap-3 py-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-foreground/10 text-xs font-semibold">
                {nombre(e.user_id).split(" ").slice(0, 2).map((x) => x[0]).join("")}
              </span>
              <span className="min-w-0 flex-1 truncate text-[15px]">{nombre(e.user_id)}</span>
              <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px]", e.valor ? TONO_CHIP.verde : TONO_CHIP.ambar)}>
                {t(e.valor ? "roles.ay.solo.si" : "roles.ay.solo.no")}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Bloque>
  );
}

function PorPosicion({ clave, titulo, q, junto, verHistorial, color }: {
  color?: string; clave: string; titulo: string; q: ReturnType<typeof useDatosGuia>;
  junto: Array<{ clave: string; titulo: string }>; verHistorial: () => void;
}) {
  const { t, language } = useLanguage();
  const { user } = useAuth();
  const qc = useQueryClient();
  const rastro = useRastroDeLaFuncion();
  const ayuda = ayudaDe(clave);
  const [pide, setPide] = useState<{ lista: PosicionGuia[]; valor: boolean } | null>(null);
  const aplicar = useMutation({
    // Uno por uno: cada puesto deja su propia línea en el historial y se deshace aparte.
    mutationFn: async ({ lista, valor }: { lista: PosicionGuia[]; valor: boolean }) => {
      for (const pos of lista) await guardarPermisosPosicion(pos, { checks: { ...pos.checks, [clave]: valor } });
    },
    onSuccess: () => { setPide(null); toast.success(t("roles.op.aplicado")); },
    // También si falla a medias: que la pantalla muestre lo que sí quedó guardado.
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: CLAVE_DATOS });
      void qc.invalidateQueries({ queryKey: ["user-permissions"] });
      void qc.invalidateQueries({ queryKey: ["mis-funciones-posicion"] });
      void qc.invalidateQueries({ queryKey: ["roles-rastro-funcion"] });
    },
    onError: (e) => toast.error(mensajeAmigable(e, t("roles.op.fallo"))),
  });

  if (q.isLoading) return <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  if (q.isError || !q.data) return <p className="px-1 text-xs text-destructive">{t("roles.fallo")}</p>;
  const d = q.data;
  const activas = d.posiciones.filter((p) => p.activa);
  const gente = (id: string) => d.asignaciones.filter((a) => a.posicion_id === id).length;
  const nombresDe = (id: string) => d.asignaciones.filter((a) => a.posicion_id === id)
    .map((a) => d.personas.find((p) => p.id === a.user_id)?.full_name ?? "").filter(Boolean);
  const puede = d.acciones?.permisos !== false;
  // La propia nunca (la cambia alguien de más arriba).
  const mias = new Set(d.asignaciones.filter((a) => a.user_id === user?.id).map((a) => a.posicion_id));
  // El último cambio de esta función en algún puesto.
  const ultimo = (rastro.data?.revisiones ?? []).flatMap((r) => {
    const c = casillasCambiadas(r.antes, r.despues).find((x) => x.clave === clave);
    return c ? [{ r, ahora: c.ahora }] : [];
  })[0];
  const quien = (id: string | null) => (id && d.personas.find((p) => p.id === id)?.full_name) || t("roles.h.alguien");
  const cuando = (iso: string) => new Date(iso).toLocaleString(language === "en" ? "en" : "es", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  const faltan = pide?.valor ? junto.filter((j) => pide.lista.some((pos) => !pos.acceso_total && pos.checks?.[j.clave] !== true)) : [];
  const bloqueoDe = (p: PosicionGuia) => mias.has(p.id) ? t("settings.exig.motivo.propio") : p.acceso_total ? t("roles.op.total") : p.protegida || !puede ? t("roles.op.bloqueada") : null;
  // Los puestos a los que se les suele dar y todavía no la tienen (07/12/2026).
  const pendientes = activas.filter((p) => seSueleDar(ayuda, p) && !bloqueoDe(p) && p.checks?.[clave] !== true);
  const cuantos = (n: number) => n === 0 ? t("roles.ay.nadie") : n === 1 ? t("roles.ay.persona1") : t("roles.ay.personas", { n });
  return (
    <Bloque titulo={t("roles.op.porPosicion")} sub={t("roles.op.porPosicion.sub")}>
      <TienenNoTienen ocupado={aplicar.isPending} color={color}
        puestos={activas.map((p) => ({
          id: p.id, nombre: p.nombre, personas: gente(p.id), valor: p.acceso_total || p.checks?.[clave] === true,
          recomendado: seSueleDar(ayuda, p),
          bloqueo: bloqueoDe(p),
        }))}
        onTocar={(x) => { const pos = activas.find((p) => p.id === x.id); if (pos) setPide({ lista: [pos], valor: !x.valor }); }} />
      {pendientes.length >= 2 && (
        <button type="button" disabled={aplicar.isPending} onClick={() => setPide({ lista: pendientes, valor: true })}
          className="mx-2 mt-1 inline-flex w-fit items-center gap-1.5 rounded-full bg-marca/15 px-3.5 py-2 text-sm font-medium text-marca-texto transition hover:bg-marca/25 disabled:opacity-60">
          <Sparkles className="h-4 w-4" />{t("roles.ay.darRecomendados", { n: pendientes.length })}
        </button>
      )}
      {ultimo && (
        <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 px-2 text-xs text-muted-foreground">
          <History className="h-3.5 w-3.5" />
          {t("roles.ay.ultimo", {
            quien: quien(ultimo.r.actor), que: t(ultimo.ahora ? "roles.ay.ultimo.dio" : "roles.ay.ultimo.quito"),
            pos: d.posiciones.find((p) => p.id === ultimo.r.posicion_id)?.nombre ?? "—", cuando: cuando(ultimo.r.created_at),
          })}
          <button type="button" onClick={verHistorial} className="text-marca-texto hover:underline">{t("roles.ay.ultimo.deshacer")}</button>
        </p>
      )}
      <AlertDialog open={!!pide} onOpenChange={(o) => { if (!o && !aplicar.isPending) setPide(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{pide && (pide.lista.length > 1 ? t("roles.ay.confirmar.varios", { op: titulo, n: pide.lista.length })
              : t(pide.valor ? "roles.op.confirmar.prender" : "roles.op.confirmar.apagar", { op: titulo, pos: pide.lista[0].nombre }))}</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="flex flex-col gap-3 text-sm text-muted-foreground">
                {pide && pide.lista.length > 1 && (
                  <ul className="flex flex-col gap-1">
                    {pide.lista.map((pos) => (
                      <li key={pos.id} className="flex items-baseline justify-between gap-3">
                        <span className="font-medium text-foreground">{pos.nombre}</span>
                        <span className="text-xs">{cuantos(gente(pos.id))}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {pide && pide.lista.length === 1 && (() => {
                  const nombres = nombresDe(pide.lista[0].id);
                  const n = gente(pide.lista[0].id);
                  if (n === 0) return <p>{t("roles.ay.confirmar.nadie")}</p>;
                  const quienes = nombres.length ? nombresCortos(nombres, t) : t(n === 1 ? "roles.ay.persona1" : "roles.ay.personas", { n });
                  return <p>{t(pide.valor ? "roles.ay.confirmar.dar" : "roles.ay.confirmar.quitar", { quienes })}</p>;
                })()}
                {pide?.valor && ayuda?.cuidado === "delicada" && (
                  <p className={cn("flex items-start gap-2 rounded-lg px-3 py-2 text-[13px]", TONO_CHIP.rojo)}>
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                    {t("roles.ay.aviso.delicada", { que: t("roles.ay.cuidado.delicada.sub") })}
                  </p>
                )}
                {faltan.map((j) => (
                  <p key={j.clave} className={cn("flex items-start gap-2 rounded-lg px-3 py-2 text-[13px]", TONO_CHIP.ambar)}>
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                    {t("roles.ay.aviso.falta", { otra: j.titulo })}
                  </p>
                ))}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={aplicar.isPending}>{t("roles.op.cancelar")}</AlertDialogCancel>
            <AlertDialogAction disabled={aplicar.isPending} onClick={(e) => { e.preventDefault(); if (pide) aplicar.mutate(pide); }}>
              {aplicar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : t("roles.op.aplicar")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Bloque>
  );
}

/** Por persona: la gente con su puesto y si ya la tiene; se toca a alguien
 *  y abajo salen sus ajustes propios. Se busca por nombre o por puesto. */
function PorPersona({ op, d }: { op: Opcion; d: DatosGuia | null }) {
  const { t } = useLanguage();
  const conAjustes = usePersonasConInterruptores();
  const [persona, setPersona] = useState("");
  const [busca, setBusca] = useState("");
  const [todos, setTodos] = useState(false);
  const clave = op.fuente.tipo === "check" ? op.fuente.clave : "";
  const filas = useMemo(() => {
    const posDe = new Map((d?.posiciones ?? []).map((p) => [p.id, p]));
    return [...(d?.personas ?? [])].map((x) => {
      const pos = (d?.asignaciones ?? []).filter((a) => a.user_id === x.id).map((a) => posDe.get(a.posicion_id)).filter(Boolean) as PosicionGuia[];
      return { id: x.id, nombre: x.full_name ?? "—", puesto: pos.map((p) => p.nombre).join(", "), tiene: pos.some((p) => p.acceso_total || p.checks?.[clave] === true) };
    }).sort((a, b) => a.nombre.localeCompare(b.nombre));
  }, [d, clave]);
  const propio = (id: string) => !!conAjustes.data?.has(id);
  const q = normalizar(busca.trim());
  const halladas = q ? filas.filter((f) => normalizar(`${f.nombre} ${f.puesto}`).includes(q))
    : [...filas.filter((f) => propio(f.id)), ...filas.filter((f) => !propio(f.id))];
  const vistas = q || todos ? halladas : halladas.slice(0, 6);
  return (
    <Bloque titulo={t("roles.op.porPersona")} sub={t("roles.op.porPersona.sub")}>
      <div className="flex flex-col gap-1 px-2 pt-2">
        <label className="relative mb-2 block">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={t("roles.pp.buscar")} aria-label={t("roles.pp.buscar")}
            className="h-9 w-full rounded-lg bg-foreground/[0.06] pl-8 pr-3 text-sm placeholder:text-muted-foreground/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/50" />
        </label>
        {vistas.length === 0 && <p className="py-2 text-sm text-muted-foreground">{t("roles.pp.nadie")}</p>}
        <ul className={LISTA}>
          {vistas.map((f) => (
            <li key={f.id}>
              <button type="button" onClick={() => setPersona(persona === f.id ? "" : f.id)} aria-expanded={persona === f.id}
                className={cn("flex w-full items-center gap-3 rounded-lg px-1 py-2.5 text-left transition hover:bg-foreground/[0.03]", persona === f.id && "bg-foreground/[0.04]")}>
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-foreground/10 text-xs font-semibold">
                  {f.nombre.split(" ").slice(0, 2).map((x) => x[0]).join("")}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px]">{f.nombre}</span>
                  <span className="block truncate text-xs text-muted-foreground">{f.puesto || t("roles.pp.sinPuesto")}</span>
                </span>
                {propio(f.id) && <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px]", TONO_CHIP.ambar)}>{t("roles.op.porPersona.conAjuste")}</span>}
                <span className={cn("inline-flex shrink-0 items-center gap-1 text-xs", f.tiene ? "text-success" : "text-muted-foreground")}>
                  {f.tiene ? <Check className="h-3.5 w-3.5" strokeWidth={2.5} /> : null}{t(f.tiene ? "roles.pp.tiene" : "roles.pp.noTiene")}
                </span>
              </button>
              {persona === f.id && <div className="pb-4 pl-11 pt-1"><InterruptoresDeLaPersona persona={f.id} /></div>}
            </li>
          ))}
        </ul>
        {!q && !todos && halladas.length > 6 && (
          <button type="button" onClick={() => setTodos(true)} className="mt-1 w-fit px-1 text-sm text-marca-texto hover:underline">
            {t("roles.pp.verTodos", { n: halladas.length })}
          </button>
        )}
      </div>
    </Bloque>
  );
}

type CampoJornada = "registra_horas" | "registra_comida" | "registra_bano";

/** Marca entrada/comida/baño: «Como la empresa» (vacío), Sí o No, como en la
 *  ficha de la Posición. Se guarda con la misma revisión atómica. */
function PorPosicionJornada({ campo, titulo, q }: { campo: CampoJornada; titulo: string; q: ReturnType<typeof useDatosGuia> }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const qc = useQueryClient();
  const aplicar = useMutation({
    mutationFn: async ({ pos, valor }: { pos: PosicionGuia; valor: boolean | null }) => {
      await guardarPermisosPosicion(pos, { [campo]: valor });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: CLAVE_DATOS });
      void qc.invalidateQueries({ queryKey: ["mi-jornada-config"] });
      void qc.invalidateQueries({ queryKey: ["mi-turno"] });
      toast.success(t("roles.op.aplicado"));
    },
    onError: (e) => toast.error(mensajeAmigable(e, t("roles.op.fallo"))),
  });
  if (q.isLoading) return <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  if (q.isError || !q.data) return <p className="px-1 text-xs text-destructive">{t("roles.fallo")}</p>;
  const d = q.data;
  const mias = new Set(d.asignaciones.filter((a) => a.user_id === user?.id).map((a) => a.posicion_id));
  const gente = (id: string) => d.asignaciones.filter((a) => a.posicion_id === id).length;
  return (
    <Bloque titulo={t("roles.jor.titulo")} sub={t("roles.jor.sub")}>
      <ul className={cn(BLOQUE, "mx-2")}>
        {d.posiciones.filter((p) => p.activa).map((p) => {
          const valor = p[campo] ?? null;
          const propia = mias.has(p.id);
          const fija = !!p.protegida || d.acciones?.permisos === false || propia || aplicar.isPending;
          // Tres botones a la vista en vez de un desplegable (07/12/2026).
          const opciones: Array<{ v: boolean | null; etq: TranslationKey }> = [
            { v: null, etq: "roles.jor.empresa" }, { v: true, etq: "roles.jor.si" }, { v: false, etq: "roles.jor.no" },
          ];
          return (
            <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-medium">{p.nombre}</p>
                <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                  {gente(p.id) === 1 ? t("roles.op.persona") : t("roles.op.personas", { n: gente(p.id) })}
                  {propia && <><Lock className="h-3 w-3" />{t("settings.exig.motivo.propio")}</>}
                </p>
              </div>
              <div role="radiogroup" aria-label={`${titulo} · ${p.nombre}`} className={cn("inline-flex shrink-0 rounded-full bg-foreground/[0.07] p-0.5", fija && "opacity-60")}>
                {opciones.map((o) => {
                  const activo = valor === o.v;
                  return (
                    <button key={String(o.v)} type="button" role="radio" aria-checked={activo} disabled={fija || activo}
                      onClick={() => aplicar.mutate({ pos: p, valor: o.v })}
                      className={cn("rounded-full px-3 py-1 text-xs transition disabled:cursor-default",
                        activo ? (o.v === true ? "bg-success/20 font-semibold text-success" : "bg-background font-semibold text-foreground shadow-sm") : "text-muted-foreground hover:text-foreground")}>
                      {t(o.etq)}
                    </button>
                  );
                })}
              </div>
            </li>
          );
        })}
      </ul>
    </Bloque>
  );
}
