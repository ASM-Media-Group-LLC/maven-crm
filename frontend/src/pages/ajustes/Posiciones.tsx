import { useSearchParams } from "react-router-dom";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import type * as React from "react";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CalendarClock, Check, ChevronDown, ChevronRight, Coffee, Eye, Info, Minus, MoreHorizontal, Plus, Search, ShieldCheck, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CabeceraAjustes, FalloAjuste, ICONO_CABECERA, PANEL, RENGLONES, SELECTOR_AJUSTE, TarjetaAjuste } from "@/components/ajustes/PiezasAjustes";
import { PestanasPersona, TONO_CHIP } from "@/components/hr/PiezasPersona";
import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EditorAccesosPersona } from "@/components/ajustes/EditorAccesosPersona";
import type { AccesosPersonales } from "@/lib/posiciones/personas";
import { useLanguage } from "@/hooks/useLanguage";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { CATALOGO_POSICIONES, type AlcanceDatos, type FilaCatalogo } from "@/lib/posiciones/catalogo";
import { cambiosDePosicion } from "@/lib/posiciones/cambios";
import { useModalidades } from "@/hooks/usePausas";
import { HorarioDelPuesto } from "@/components/horarios/EditorTipoHorario";
import { TurnoDelPuesto } from "@/components/horarios/TurnosEmpresa";
import { CamaraPantallaPorPuesto } from "@/components/ajustes/CamaraPantallaPorPuesto";
import { DriveDelPuesto } from "@/components/ajustes/DriveEspacioPorPuesto";
import { Chip, chipsDe, GentePosicion, Inicial, PESTANAS_FICHA, ResumenPosicion, type PestanaFicha } from "@/components/posiciones/PestanasFicha";
import { Organigrama } from "@/components/posiciones/Organigrama";
import { CoworkDelPuesto } from "@/components/posiciones/AccesosCowork";
import { entrarVerComo } from "@/lib/verComoPersona";
import { usePersonasConInterruptores } from "@/components/ajustes/InterruptoresDeLaPersona";

// Posiciones activas. El editor mantiene un borrador local y muestra el antes y
// después antes de aplicar una revisión atómica, con control de concurrencia.
// Las asignaciones y restricciones personales también se revisan antes de aplicar.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sinTipar = supabase as unknown as { from: (t: string) => any; rpc: (fn: string, args?: Record<string, unknown>) => Promise<{ data: any; error: { message: string } | null }> };

export interface Posicion {
  updated_at: string;
  protegida?: boolean;
  asignable?: boolean;
  id: string; nombre: string; descripcion: string | null; activa: boolean;
  acceso_total: boolean; todas_creadoras: boolean;
  checks: Record<string, boolean>; alcances: Record<string, AlcanceDatos>; orden: number;
  /** La modalidad de pausa que trae el puesto (19/11/2026). */
  modalidad_id?: string | null;
  registra_horas?: boolean | null;
  registra_comida?: boolean | null;
  registra_bano?: boolean | null;
  // La fila entera viene del constructor (to_jsonb): lo de Ajustes → Empresa también.
  pide_camara?: boolean; pide_pantalla?: boolean; solo_navegador?: boolean; debe_cowork?: boolean;
  tipo_horario?: string | null;
}
interface Persona { editable?: boolean; id: string; full_name: string | null; avatar_url: string | null }
interface Marca { updated_at?: string; user_id: string; protegido: boolean; sin_camara: boolean; deshabilitada: boolean }
interface Asignacion { user_id: string; posicion_id: string }

const KEY = ["posiciones-borrador"];
const sinAcentos = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

interface DatosConstructor {
  posiciones: Posicion[]; asignaciones: Asignacion[]; personas: Persona[]; marcas: Marca[];
  revisiones: AccesosPersonales[]; duenos: { user_id: string }[]; dueno: boolean;
  acciones: Record<"agregar" | "editar" | "borrar" | "activar" | "permisos", boolean>;
}
function useDatos() {
  const { user } = useAuth();
  return useQuery({
    queryKey: [...KEY, user?.id], enabled: !!user?.id,
    queryFn: async (): Promise<DatosConstructor> => {
      const { data, error } = await sinTipar.rpc("constructor_posiciones_datos");
      if (error) throw error;
      if (!data || !Array.isArray(data.posiciones) || !data.acciones) throw new Error("No se pudo verificar el constructor");
      return data;
    },
  });
}

/** Check como el de Blu: ✓ completo, «–» cuando la sección o el grupo está
 *  marcado solo en parte. */
function Casilla({ className, checked, ...props }: React.ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      checked={checked}
      className={cn(
        "peer flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border border-muted-foreground/60 transition-colors",
        "data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground",
        "data-[state=indeterminate]:border-primary data-[state=indeterminate]:bg-primary/25 data-[state=indeterminate]:text-primary",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator>
        {checked === "indeterminate" ? <Minus className="h-3 w-3" strokeWidth={3} /> : <Check className="h-3 w-3" strokeWidth={3} />}
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

function Letra({ nombre }: { nombre: string | null }) {
  return (
    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-foreground/10 text-[11px] font-semibold text-foreground">
      {(nombre ?? "?").trim().charAt(0).toUpperCase()}
    </span>
  );
}

export type PestanaConstructor = "posiciones" | "personas" | "organigrama";

export default function Posiciones() {
  const { t } = useLanguage();
  const [params] = useSearchParams();
  // 27/11/2026: con un color de marca oscuro, «text-primary» sobre el fondo oscuro no se
  // leía (pestaña «People», chips de posición). Lo seleccionado va en el color del texto.
  const [pestana, setPestana] = useState<PestanaConstructor>(params.has("persona") ? "personas" : params.has("organigrama") ? "organigrama" : "posiciones");
  const [abierta, setAbierta] = useState<string | null>(null);

  return (
    <Page>
    <div className="mt-2 flex w-full flex-col gap-5 pb-16">
      {!abierta && (
        /* Un solo bloque arriba: la cabecera de Cowork con las pestañas tras la línea
           fina, en la píldora de Shift (29/11/2026). */
        <CabeceraAjustes abajo={
          <PestanasPersona
            items={(["posiciones", "personas", "organigrama"] as const).map((p) => [p, t(`posiciones.tab.${p}`)] as [PestanaConstructor, string])}
            valor={pestana}
            onCambio={(k) => setPestana(k as PestanaConstructor)}
          />
        }>
          <PageHeader
            icon={<ShieldCheck />}
            iconClassName={ICONO_CABECERA}
            title={t("posiciones.titulo")}
            subtitle={t("posiciones.sub")}
          />
        </CabeceraAjustes>
      )}
      <ConstructorPosiciones pestana={pestana} abierta={abierta} onAbrir={setAbierta} />
    </div>
    </Page>
  );
}

/** Lo de adentro (Posiciones, Gente u Organigrama), sin cabecera: lo usan esta
 *  página y «Roles y accesos» (03/12/2026). */
export function ConstructorPosiciones({ pestana, abierta, onAbrir }: {
  pestana: PestanaConstructor; abierta: string | null; onAbrir: (id: string | null) => void;
}) {
  const { t } = useLanguage();
  const datos = useDatos();
  const posAbierta = datos.data?.posiciones.find((p) => p.id === abierta) ?? null;
  if (posAbierta) {
    return (
      <PermisosDe pos={posAbierta} personas={datos.data!.personas} asignaciones={datos.data!.asignaciones} onVolver={() => onAbrir(null)}
        inicial="resumen" datos={datos.data!} />
    );
  }
  return (
    <>
      {datos.data?.dueno && <AvisoBorrador />}
      {datos.isError ? (
        <FalloAjuste texto={t("posiciones.error")} boton={t("posiciones.reintentar")} onReintentar={() => void datos.refetch()} />
      ) : !datos.data ? (
        <div className="h-40 animate-pulse rounded-card bg-muted/40" />
      ) : pestana === "posiciones" ? (
        <ListaPosiciones datos={datos.data} onAbrir={onAbrir} />
      ) : pestana === "personas" ? (
        <ListaPersonas datos={datos.data} />
      ) : (
        <Organigrama />
      )}
    </>
  );
}

// El constructor usa revisiones. Un respaldo anterior al constructor no puede
// restaurar asignaciones y restricciones personales de forma coherente.
function AvisoBorrador() {
  const { t } = useLanguage();
  const estado = useQuery({
    queryKey: ["posiciones-estado"],
    queryFn: async () => {
      const { data, error } = await sinTipar.from("app_flags").select("enabled").eq("key", "posiciones_mandan").maybeSingle();
      if (error) throw error;
      return { mandan: !!data?.enabled };
    },
  });
  if (estado.isPending) return null;
  if (estado.isError) {
    return (
      <FalloAjuste texto={t("posiciones.estado.error")} boton={t("posiciones.reintentar")} onReintentar={() => void estado.refetch()} />
    );
  }
  return (
    <div className={cn("flex items-start gap-2.5 rounded-panel border px-4 py-3 text-sm", estado.data.mandan
      ? "border-success/30 bg-success/10 text-success" : "border-primary/20 bg-primary/5 text-primary")}>
      {estado.data.mandan ? <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" /> : <Info className="mt-0.5 h-4 w-4 shrink-0" />}
      <span>{t(estado.data.mandan ? "posiciones.mandan" : "posiciones.borrador")}</span>
    </div>
  );
}

// ─── Lista de posiciones (Role settings) ────────────────────────────────────

function ListaPosiciones({ datos, onAbrir }: { datos: NonNullable<ReturnType<typeof useDatos>["data"]>; onAbrir: (id: string) => void }) {
  const { t } = useLanguage();
  const qc = useQueryClient();
  const [texto, setTexto] = useState("");
  const [aplicado, setAplicado] = useState("");
  const [estado, setEstado] = useState<"todas" | "activas" | "inactivas">("todas");
  const [dialogo, setDialogo] = useState<{ modo: "nueva" } | { modo: "editar"; pos: Posicion } | null>(null);
  const [borrar, setBorrar] = useState<Posicion | null>(null);
  const [estadoPendiente, setEstadoPendiente] = useState<Posicion | null>(null);

  const genteDe = useMemo(() => {
    const nombres = new Map(datos.personas.map((p) => [p.id, p.full_name ?? "?"]));
    const m = new Map<string, string[]>();
    for (const a of datos.asignaciones) {
      const n = nombres.get(a.user_id); if (!n) continue;
      m.set(a.posicion_id, [...(m.get(a.posicion_id) ?? []), n]);
    }
    return m;
  }, [datos]);

  const filtro = texto || aplicado;
  const visibles = datos.posiciones.filter((p) =>
    (!filtro || p.nombre.toLowerCase().includes(filtro.toLowerCase())) &&
    (estado === "todas" || (estado === "activas" ? p.activa : !p.activa)));

  const cambiarEstado = useMutation({
    mutationFn: async (p: Posicion) => {
      const { error } = await sinTipar.rpc("posicion_guardar", { _id: p.id, _revision: p.updated_at, _cambios: { activa: !p.activa } });
      if (error) throw error;
    },
    onSuccess: () => { setEstadoPendiente(null); void qc.invalidateQueries({ queryKey: KEY }); },
    onError: (e: { message?: string }) => toast.error(mensajeAmigable(e, t("posiciones.errorGuardar"))),
  });
  const quitar = useMutation({
    mutationFn: async (p: Posicion) => {
      const { error } = await sinTipar.rpc("posicion_eliminar", { _id: p.id, _revision: p.updated_at });
      if (error) throw error;
    },
    onSuccess: () => { setBorrar(null); void qc.invalidateQueries({ queryKey: KEY }); },
    onError: (e: { message?: string }) => toast.error(mensajeAmigable(e, t("posiciones.errorGuardar"))),
  });

  return (
    <>
      <section className="tarjeta-ficha flex min-w-0 flex-col gap-4 p-5">
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex min-w-[200px] flex-1 flex-col gap-1.5 text-xs text-muted-foreground">
              {t("posiciones.porPosicion")}
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input id="buscar-posicion" value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => e.key === "Enter" && setAplicado(texto)}
                  placeholder={t("posiciones.buscarPosicion")} className="h-9 rounded-full pl-9" />
              </div>
            </label>
            <label className="flex flex-col gap-1.5 text-xs text-muted-foreground max-sm:flex-1">
              {t("posiciones.porEstado")}
              <select id="estado-posicion" value={estado} onChange={(e) => setEstado(e.target.value as typeof estado)}
                className={`${SELECTOR_AJUSTE} w-full`}>
                <option value="todas">{t("posiciones.estado.todas")}</option>
                <option value="activas">{t("posiciones.estado.activas")}</option>
                <option value="inactivas">{t("posiciones.estado.inactivas")}</option>
              </select>
            </label>
            <Button variant="outline" className="h-9 rounded-full px-4" onClick={() => { setTexto(""); setAplicado(""); setEstado("todas"); }}>{t("posiciones.limpiar")}</Button>
            <Button disabled={!datos.acciones.agregar} className="ml-auto h-9 rounded-full px-5 shadow-md max-sm:ml-0 max-sm:flex-1" onClick={() => setDialogo({ modo: "nueva" })}><Plus className="mr-1.5 h-4 w-4" />{t("posiciones.agregar")}</Button>
          </div>
          <div className="px-1 text-xs text-muted-foreground">{t("posiciones.total", { n: visibles.length })}</div>
          {/* TARJETAS COMO COWORK (30/11/2026): nombre, gente y lo clave de un vistazo.
              Tocar la tarjeta abre su ficha; el interruptor y el ⋯ no la abren. */}
          {visibles.length === 0 ? (
            <p className="px-1 py-8 text-center text-sm text-muted-foreground">{t("posiciones.lista.vacia")}</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {visibles.map((p) => {
                const gente = genteDe.get(p.id) ?? [];
                const abrible = !p.protegida && datos.acciones.permisos;
                return (
                  <div key={p.id} className={cn("group relative flex min-w-0 flex-col gap-3 rounded-card border border-border bg-card p-4 shadow-sm transition-colors dark:border-border/40",
                    abrible && "hover:border-primary/40", !p.activa && "opacity-70")}>
                    {abrible && (
                      <button type="button" className="absolute inset-0 rounded-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        aria-label={t("posiciones.ficha.abrir", { nombre: p.nombre })} onClick={() => onAbrir(p.id)} />
                    )}
                    <div className="flex items-start gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-foreground/[0.06] text-primary">
                        {p.acceso_total ? <ShieldCheck className="h-5 w-5" /> : <Users className="h-5 w-5" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block line-clamp-2 break-words font-display text-[15px] font-semibold leading-snug text-foreground">{p.nombre}</span>
                        <span className="block text-xs text-muted-foreground">
                          {gente.length === 0 ? t("posiciones.ficha.nadie") : gente.length === 1 ? t("posiciones.ficha.unaPersona") : t("posiciones.ficha.personas", { n: gente.length })}
                        </span>
                      </span>
                      <span className="relative z-10 flex shrink-0 items-center gap-1.5">
                        <Switch disabled={p.protegida || !datos.acciones.activar} checked={p.activa} onCheckedChange={() => setEstadoPendiente(p)} aria-label={t("posiciones.col.estado")} />
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button size="icon" variant="ghost" className="h-8 w-8 rounded-full" aria-label={t("posiciones.accionesDe", { nombre: p.nombre })}><MoreHorizontal className="h-4 w-4" /></Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem disabled={!abrible} onClick={() => onAbrir(p.id)}>{t("posiciones.accion.permisos")}</DropdownMenuItem>
                            <DropdownMenuItem disabled={p.protegida || !datos.acciones.editar} onClick={() => setDialogo({ modo: "editar", pos: p })}>{t("posiciones.accion.editar")}</DropdownMenuItem>
                            <DropdownMenuItem disabled={p.protegida || !datos.acciones.borrar || gente.length > 0} className="text-destructive focus:text-destructive" onClick={() => setBorrar(p)}>{t("posiciones.accion.borrar")}</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </span>
                    </div>
                    {p.descripcion && <p className="line-clamp-2 text-xs text-muted-foreground">{p.descripcion}</p>}
                    <div className="flex flex-wrap gap-1.5">
                      {p.protegida && <Chip>{t("posiciones.ficha.chip.protegida")}</Chip>}
                      {chipsDe(p).map((c) => <Chip key={c.k} tono={c.tono}>{t(c.k)}</Chip>)}
                    </div>
                    {gente.length > 0 && (
                      <div className="mt-auto flex items-center pt-1">
                        <span className="flex -space-x-2">
                          {gente.slice(0, 5).map((n) => <Inicial key={n} nombre={n} />)}
                        </span>
                        {gente.length > 5 && <span className="ml-2 text-xs text-muted-foreground">+{gente.length - 5}</span>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
      </section>

      {dialogo && <DialogoPosicion estado={dialogo} posiciones={datos.posiciones.filter(p => p.asignable !== false)} onCreada={id => { if (datos.acciones.permisos) onAbrir(id); }} onCerrar={() => setDialogo(null)} />}

      <AlertDialog open={!!estadoPendiente} onOpenChange={open => { if (!open && !cambiarEstado.isPending) setEstadoPendiente(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("posiciones.estado.revisar", { nombre: estadoPendiente?.nombre ?? "" })}</AlertDialogTitle>
            <AlertDialogDescription>{t("posiciones.estado.impacto", { n: estadoPendiente ? (genteDe.get(estadoPendiente.id)?.length ?? 0) : 0 })}</AlertDialogDescription>
          </AlertDialogHeader>
          <p className="text-sm">{t(estadoPendiente?.activa ? "posiciones.estado.activas" : "posiciones.estado.inactivas")} → {t(estadoPendiente?.activa ? "posiciones.estado.inactivas" : "posiciones.estado.activas")}</p>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cambiarEstado.isPending}>{t("posiciones.dialogo.cancelar")}</AlertDialogCancel>
            <AlertDialogAction disabled={cambiarEstado.isPending} onClick={e => { e.preventDefault(); if (estadoPendiente) cambiarEstado.mutate(estadoPendiente); }}>{t("posiciones.revision.aplicar")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!borrar} onOpenChange={(o) => !o && setBorrar(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("posiciones.borrar.titulo", { nombre: borrar?.nombre ?? "" })}</AlertDialogTitle>
            <AlertDialogDescription>{t("posiciones.borrar.desc", { n: borrar ? (genteDe.get(borrar.id)?.length ?? 0) : 0 })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("posiciones.dialogo.cancelar")}</AlertDialogCancel>
            <AlertDialogAction disabled={quitar.isPending} className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={e => { e.preventDefault(); if (borrar) quitar.mutate(borrar); }}>
              {t("posiciones.accion.borrar")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function DialogoPosicion({ estado, posiciones, onCerrar, onCreada }: {
  estado: { modo: "nueva" } | { modo: "editar"; pos: Posicion }; posiciones: Posicion[]; onCerrar: () => void; onCreada: (id: string) => void;
}) {
  const { t } = useLanguage();
  const qc = useQueryClient();
  const editando = estado.modo === "editar" ? estado.pos : null;
  const [nombre, setNombre] = useState(editando?.nombre ?? "");
  const [desc, setDesc] = useState(editando?.descripcion ?? "");
  const [copiar, setCopiar] = useState("");
  const guardar = useMutation({
    mutationFn: async () => {
      const { data, error } = await sinTipar.rpc("posicion_guardar", {
        _id: editando?.id ?? null, _revision: editando?.updated_at ?? null,
        _cambios: { nombre: nombre.trim(), descripcion: desc.trim() || null },
        _plantilla: editando ? null : copiar || null,
      });
      if (error) throw error;
      return data as Posicion;
    },
    onSuccess: async creada => { await qc.invalidateQueries({ queryKey: KEY }); onCerrar(); if (!editando) onCreada(creada.id); },
    onError: (e: { message?: string }) => toast.error(mensajeAmigable(e, t("posiciones.errorGuardar"))),
  });
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !guardar.isPending) onCerrar(); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>{t(editando ? "posiciones.dialogo.editar" : "posiciones.dialogo.nueva")}</DialogTitle></DialogHeader>
        <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (nombre.trim()) guardar.mutate(); }}>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pos-nombre">{t("posiciones.dialogo.nombre")}</Label>
            <Input id="pos-nombre" value={nombre} maxLength={80} onChange={(e) => setNombre(e.target.value)} autoFocus />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pos-desc">{t("posiciones.dialogo.descripcion")}</Label>
            <Textarea id="pos-desc" value={desc} maxLength={300} rows={2} onChange={(e) => setDesc(e.target.value)} />
          </div>
          {!editando && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="pos-copiar">{t("posiciones.dialogo.copiarDe")}</Label>
              <select id="pos-copiar" value={copiar} onChange={(e) => setCopiar(e.target.value)} className={`${SELECTOR_AJUSTE} h-10`}>
                <option value="">{t("posiciones.dialogo.ninguna")}</option>
                {posiciones.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
              </select>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" className="rounded-full px-4" disabled={guardar.isPending} onClick={onCerrar}>{t("posiciones.dialogo.cancelar")}</Button>
            <Button type="submit" className="rounded-full px-5" disabled={!nombre.trim() || guardar.isPending}>{t("posiciones.dialogo.guardar")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── Permisos de una posición (Set permissions) ─────────────────────────────

/** LA FICHA DE UNA POSICIÓN (30/11/2026): pestañas Resumen · Gente · Horario y
 *  jornada · Monitoreo · Permisos · Drive. Lo de «Aplicar» (permisos, pausa y
 *  jornada) sigue siendo un borrador hasta revisar; lo de las demás pestañas se
 *  guarda al momento, como en Ajustes → Empresa. */
export function PermisosDe({ pos: guardada, personas, asignaciones, onVolver, inicial = "permisos", datos }: {
  pos: Posicion; personas: Persona[]; asignaciones: Asignacion[]; onVolver: () => void;
  inicial?: PestanaFicha; datos?: DatosConstructor;
}) {
  const { t } = useLanguage();
  const qc = useQueryClient();
  const modalidades = useModalidades();
  const [pestana, setPestana] = useState<PestanaFicha>(inicial);
  const [buscarPermiso, setBuscarPermiso] = useState("");
  const [editandoDatos, setEditandoDatos] = useState(false);
  const [accesosDe, setAccesosDe] = useState<Persona | null>(null);
  const conAjustes = usePersonasConInterruptores().data;
  const genteFicha = asignaciones.filter((a) => a.posicion_id === guardada.id)
    .map((a) => personas.find((p) => p.id === a.user_id)).filter(Boolean) as Persona[];
  // Como Blu: los grupos arrancan cerrados y se abren con la flecha.
  const [abiertos, setAbiertos] = useState<Set<string>>(new Set());
  const gente = asignaciones.filter((a) => a.posicion_id === guardada.id).map((a) => personas.find((p) => p.id === a.user_id)?.full_name).filter(Boolean) as string[];

  // El borrador vive en esta pantalla. Nada se escribe hasta confirmar Aplicar.
  const [base, setBase] = useState(guardada);
  const [pos, setPos] = useState(guardada);
  const [revisando, setRevisando] = useState(false);
  const [saliendo, setSaliendo] = useState(false);
  const cambios = cambiosDePosicion(base, pos);
  const pendiente = cambios.length > 0;
  const conflicto = guardada.updated_at !== base.updated_at;
  useEffect(() => {
    if (!pendiente) { setBase(guardada); setPos(guardada); }
  }, [guardada, pendiente]);
  useEffect(() => {
    if (!pendiente) return;
    const avisar = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [pendiente]);
  const guardar = { mutate: (cambio: Partial<Posicion>) => setPos((p) => ({ ...p, ...cambio })) };
  const aplicar = useMutation({
    mutationFn: async () => {
      const { data, error } = await (supabase as unknown as { rpc: (name: string, args: unknown) => Promise<{ data: Posicion; error: { message: string } | null }> }).rpc("posicion_aplicar_revision", {
        _id: base.id, _revision: base.updated_at,
        _cambios: { checks: pos.checks, alcances: pos.alcances, acceso_total: pos.acceso_total, todas_creadoras: pos.todas_creadoras, modalidad_id: pos.modalidad_id ?? null, registra_horas: pos.registra_horas ?? null, registra_comida: pos.registra_comida ?? null, registra_bano: pos.registra_bano ?? null },
      });
      if (error) throw new Error(error.message);
      if (!data?.updated_at) throw new Error("No se pudo comprobar la posición guardada");
      return data;
    },
    onSuccess: (actualizada) => {
      setBase(actualizada); setPos(actualizada); setRevisando(false);
      qc.setQueryData(KEY, (d: NonNullable<ReturnType<typeof useDatos>["data"]> | undefined) => d && ({ ...d, posiciones: d.posiciones.map((p) => p.id === actualizada.id ? actualizada : p) }));
      void qc.invalidateQueries({ queryKey: KEY });
      void qc.invalidateQueries({ queryKey: ["user-permissions"] });
      void qc.invalidateQueries({ queryKey: ["mis-funciones-posicion"] });
      void qc.invalidateQueries({ queryKey: ["mi-jornada-config"] });
      void qc.invalidateQueries({ queryKey: ["mi-turno"] });
      toast.success(t("posiciones.revision.aplicado"));
    },
    onError: (error: Error) => toast.error(mensajeAmigable(error)),
  });
  const volver = () => pendiente ? setSaliendo(true) : onVolver();
  const texto = (value: string | boolean | null) => typeof value === "boolean"
    ? t(value ? "posiciones.revision.permitido" : "posiciones.revision.denegado")
    : value && ["all", "subordinates", "self"].includes(value) ? t(`posiciones.datos.${value}` as Parameters<typeof t>[0])
    : modalidades.data?.modalidades.find((m) => m.id === value)?.nombre ?? value ?? t("posiciones.pausaSinDefinir");

  const marcar = (claves: string[], v: boolean) => {
    const checks = { ...pos.checks };
    for (const k of claves) { if (v) checks[k] = true; else delete checks[k]; }
    guardar.mutate({ checks });
  };
  const on = (k: string) => pos.acceso_total || !!pos.checks[k];
  const estadoDe = (claves: string[]): boolean | "indeterminate" => {
    const n = claves.filter(on).length;
    return n === 0 ? false : n === claves.length ? true : "indeterminate";
  };
  const alternar = (id: string) => setAbiertos((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const bloqueado = pos.acceso_total;
  const q = sinAcentos(buscarPermiso.trim());
  const catalogoVisible = !q ? CATALOGO_POSICIONES : CATALOGO_POSICIONES.map((sec) => ({
    ...sec,
    grupos: sec.grupos.map((g) => ({
      ...g,
      filas: g.filas.filter((f) => [g.etiqueta, f.etiqueta, ...f.funciones.map((x) => x.etiqueta)].some((k) => sinAcentos(t(k)).includes(q))),
    })).filter((g) => g.filas.length > 0),
  })).filter((sec) => sec.grupos.length > 0);

  return (
    <>
      <CabeceraAjustes abajo={
        <PestanasPersona items={PESTANAS_FICHA.map((k) => [k, t(`posiciones.ficha.tab.${k}`)] as [PestanaFicha, string])}
          valor={pestana} onCambio={(k) => setPestana(k as PestanaFicha)} />
      }>
        <PageHeader
          icon={<ShieldCheck />}
          iconClassName={ICONO_CABECERA}
          title={pos.nombre}
          subtitle={<span className="flex flex-wrap items-center gap-1"><Users className="h-4 w-4" />{gente.join(" · ") || "—"}</span>}
          actions={<Button variant="outline" className="h-9 rounded-full px-4" onClick={volver}><ArrowLeft className="mr-1.5 h-4 w-4" />{t("posiciones.volver")}</Button>}
        />
      </CabeceraAjustes>
      {/* La barra de «Aplicar» se queda arriba al bajar: nada se guarda sin pasar por aquí.
          Solo en las pestañas que tienen borrador (o si quedó algo pendiente). */}
      {(pendiente || conflicto || pestana === "permisos" || pestana === "horario") && <>
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-card/95 p-4 shadow-sm backdrop-blur dark:border-border/40">
        <span className="flex min-w-0 items-center gap-2 text-sm" role="status">
          <span className={cn("h-2 w-2 shrink-0 rounded-full", conflicto ? "bg-destructive" : pendiente ? "bg-warning" : "bg-success")} aria-hidden />
          {t(conflicto ? "posiciones.revision.conflicto" : pendiente ? "posiciones.revision.pendientes" : "posiciones.revision.sinCambios", { n: cambios.length })}
        </span>
        <div className="flex gap-2">
          <Button variant="outline" className="h-9 rounded-full px-4" disabled={aplicar.isPending || !pendiente} onClick={() => { setBase(guardada); setPos(guardada); }}>{t("posiciones.revision.descartar")}</Button>
          <Button className="h-9 rounded-full px-5 shadow-md" disabled={!pendiente || conflicto || aplicar.isPending} onClick={() => setRevisando(true)}>{t("posiciones.revision.revisar")}</Button>
        </div>
      </div>
      <p className="flex items-start gap-2 px-1 text-xs text-muted-foreground">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />{t("posiciones.revision.borrador")}
      </p>
      </>}

      {pestana === "resumen" && (
        <ResumenPosicion pos={pos} gente={genteFicha} onIr={setPestana}
          puedeEditar={!!datos?.acciones.editar && !guardada.protegida} onEditar={() => setEditandoDatos(true)} />
      )}

      {pestana === "gente" && (
        <GentePosicion pos={pos} gente={genteFicha}
          otrasDe={(uid) => asignaciones.filter((a) => a.user_id === uid && a.posicion_id !== guardada.id)
            .map((a) => datos?.posiciones.find((x) => x.id === a.posicion_id)?.nombre).filter(Boolean) as string[]}
          deshabilitada={(uid) => !!datos?.marcas.find((m) => m.user_id === uid)?.deshabilitada}
          conAjustes={(uid) => !!conAjustes?.has(uid)}
          quitados={(uid) => datos?.revisiones.find((r) => r.user_id === uid)?.denegadas.length ?? 0}
          onAccesos={datos ? (p) => setAccesosDe(personas.find((x) => x.id === p.id) ?? null) : undefined} />
      )}

      {pestana === "horario" && (
        <>
      {/* La pausa que trae el puesto (19/11/2026): sale de las modalidades de la empresa. */}
      <TarjetaAjuste icono={<Coffee />} titulo={t("posiciones.pausa")} sub={t("posiciones.pausaDesc")}
        derecha={
        <select
          className={SELECTOR_AJUSTE}
          value={pos.modalidad_id ?? ""}
          onChange={(e) => guardar.mutate({ modalidad_id: e.target.value || null })}
          aria-label={t("posiciones.pausa")}
        >
          <option value="">{t("posiciones.pausaSinDefinir")}</option>
          {(modalidades.data?.modalidades ?? []).filter((m) => m.activa || m.id === pos.modalidad_id).map((m) => (
            <option key={m.id} value={m.id}>{m.nombre} · {m.comida_min} + {m.bano_min} min</option>
          ))}
        </select>
        } />

      <TarjetaAjuste icono={<CalendarClock />} titulo={t("posiciones.jornada.titulo")} sub={t("posiciones.jornada.descripcion")}>
        <div className="grid gap-3 sm:grid-cols-3">
          {((pos.registra_horas === false ? ["registra_horas"] : ["registra_horas", "registra_comida", "registra_bano"]) as Array<"registra_horas" | "registra_comida" | "registra_bano">).map((campo) => (
            <label key={campo} className="flex flex-col gap-1.5 text-xs text-muted-foreground">
              <span>{t(`posiciones.jornada.${campo}`)}</span>
              <select className={`${SELECTOR_AJUSTE} w-full`}
                value={pos[campo] == null ? "heredar" : String(pos[campo])}
                onChange={(e) => guardar.mutate({ [campo]: e.target.value === "heredar" ? null : e.target.value === "true" })}>
                <option value="heredar">{t("posiciones.jornada.heredar")}</option>
                <option value="true">{t("posiciones.jornada.si")}</option>
                <option value="false">{t("posiciones.jornada.no")}</option>
              </select>
            </label>
          ))}
        </div>
      </TarjetaAjuste>

          {pos.registra_horas === false ? (
            <p className="flex items-start gap-2 px-1 text-xs text-muted-foreground"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />{t("posiciones.ficha.horario.marca")}</p>
          ) : (
            <>
              {/* TIPO DE HORARIO (28/11/2026): Fijo · Elige entre varios · Full flexible. Se
                  guarda al momento, aparte del «Aplicar» de los permisos. */}
              <HorarioDelPuesto posicion={base.id} abiertoDeEntrada />
              <TarjetaAjuste icono={<CalendarClock />} titulo={t("posiciones.ficha.turno")} sub={t("posiciones.ficha.porGuardar")}>
                <TurnoDelPuesto posicion={base.id} />
              </TarjetaAjuste>
            </>
          )}
        </>
      )}

      {pestana === "monitoreo" && <CamaraPantallaPorPuesto posicion={base.id} />}

      {pestana === "cowork" && <CoworkDelPuesto posicion={base.id} />}
      {pestana === "drive" && <DriveDelPuesto posicion={base.id} />}

      {pestana === "permisos" && (
        <>
      <div className={cn("tarjeta-ficha overflow-hidden", RENGLONES)}>
        {([["acceso_total", "posiciones.accesoTotal", "posiciones.accesoTotalDesc"], ["todas_creadoras", "posiciones.todasCreadoras", "posiciones.todasCreadorasDesc"]] as const).map(([campo, tit, desc]) => (
          <label key={campo} className="flex cursor-pointer items-start gap-3 px-5 py-4">
            <Casilla className="mt-0.5" checked={pos[campo]} onCheckedChange={(v) => guardar.mutate({ [campo]: v === true } as Partial<Posicion>)} />
            <span>
              <span className="block text-sm font-semibold">{t(tit)}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">{t(desc)}</span>
            </span>
          </label>
        ))}
      </div>

      {/* BUSCAR UN PERMISO (30/11/2026): filtra las filas y abre sus grupos. */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input value={buscarPermiso} onChange={(e) => setBuscarPermiso(e.target.value)} placeholder={t("posiciones.ficha.permisos.buscar")}
          aria-label={t("posiciones.ficha.permisos.buscar")} className="h-9 rounded-full pl-9" />
      </div>
      {q && catalogoVisible.length === 0 && (
        <p className="px-1 py-6 text-center text-sm text-muted-foreground">{t("posiciones.ficha.permisos.sinResultados", { q: buscarPermiso })}</p>
      )}
      {catalogoVisible.map((sec) => {
        const clavesSec = sec.grupos.flatMap((g) => g.filas.flatMap((f) => f.funciones.map((x) => x.clave)));
        return (
          <section key={sec.seccion} className="tarjeta-ficha flex min-w-0 flex-col gap-3 p-5">
            <h2 className="px-1 font-display text-[15px] font-semibold">{t(sec.etiqueta)}</h2>
            <div className={cn(PANEL, "overflow-x-auto", bloqueado && "opacity-60")}>
              <Table className="w-full min-w-[720px] text-sm">
                <TableHeader className="text-left text-xs text-muted-foreground">
                  <TableRow>
                    <TableHead className="w-[28%] px-4 py-2.5 font-medium">{t("posiciones.col.menus")}</TableHead>
                    <TableHead className="px-4 py-2.5 font-medium">{t("posiciones.col.funciones")}</TableHead>
                    <TableHead className="w-[200px] px-4 py-2.5 font-medium">{t("posiciones.col.datos")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <TableRow className="border-t border-border">
                    <TableCell className="px-4 py-2.5">
                      <label className="flex items-center gap-2 font-medium">
                        <Casilla disabled={bloqueado} checked={estadoDe(clavesSec)} onCheckedChange={(v) => marcar(clavesSec, v === true)} />{t("posiciones.todo")}
                      </label>
                    </TableCell>
                    <TableCell className="px-4 py-2.5" colSpan={2}>
                      <label className="flex items-center gap-2 text-muted-foreground">
                        <Casilla disabled={bloqueado} checked={estadoDe(clavesSec)} onCheckedChange={(v) => marcar(clavesSec, v === true)} />{t("posiciones.todo")}
                      </label>
                    </TableCell>
                  </TableRow>
                  {sec.grupos.map((g) => {
                    const id = `${sec.seccion}/${g.grupo}`;
                    const clavesG = g.filas.flatMap((f) => f.funciones.map((x) => x.clave));
                    const abierto = abiertos.has(id) || !!q;
                    // Grupo de una sola fila: va directo, sin flecha (como «API keys» en Blu).
                    if (g.filas.length === 1) {
                      const f = g.filas[0];
                      return [<FilaPermiso key={`${id}/${f.fila}`} fila={{ ...f, etiqueta: g.etiqueta }} pos={pos} bloqueado={bloqueado} on={on} estadoDe={estadoDe} marcar={marcar} plano
                        alcance={(a) => guardar.mutate({ alcances: { ...pos.alcances, [f.fila]: a } })} />];
                    }
                    return [
                      <TableRow key={id} className="border-t border-border bg-muted/20">
                        <TableCell className="px-4 py-2.5">
                          <span className="flex items-center gap-2 font-medium">
                            <Casilla disabled={bloqueado} checked={estadoDe(clavesG)} onCheckedChange={(v) => marcar(clavesG, v === true)} aria-label={t(g.etiqueta)} />
                            <button type="button" onClick={() => alternar(id)} className="flex items-center gap-1 hover:text-primary" aria-expanded={abierto}>
                              {abierto ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}{t(g.etiqueta)}
                            </button>
                          </span>
                        </TableCell>
                        <TableCell className="px-4 py-2.5 text-muted-foreground">—</TableCell>
                        <TableCell className="px-4 py-2.5 text-muted-foreground">—</TableCell>
                      </TableRow>,
                      ...(abierto ? g.filas.map((f) => (
                        <FilaPermiso key={`${id}/${f.fila}`} fila={f} pos={pos} bloqueado={bloqueado} on={on} estadoDe={estadoDe} marcar={marcar}
                          alcance={(a) => guardar.mutate({ alcances: { ...pos.alcances, [f.fila]: a } })} />
                      )) : []),
                    ];
                  })}
                </TableBody>
              </Table>
            </div>
          </section>
        );
      })}
        </>
      )}
      {editandoDatos && datos && (
        <DialogoPosicion estado={{ modo: "editar", pos: guardada }} posiciones={datos.posiciones.filter((p) => p.asignable !== false)}
          onCreada={() => {}} onCerrar={() => setEditandoDatos(false)} />
      )}
      {accesosDe && datos && (
        <EditorAccesosPersona key={accesosDe.id} persona={accesosDe} posiciones={datos.posiciones.filter((p) => p.asignable !== false)}
          asignadas={asignaciones.filter((a) => a.user_id === accesosDe.id).map((a) => a.posicion_id)}
          revision={datos.revisiones.find((r) => r.user_id === accesosDe.id)} onCerrar={() => setAccesosDe(null)} />
      )}
      <Dialog open={revisando} onOpenChange={(open) => !aplicar.isPending && setRevisando(open)}>
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("posiciones.revision.titulo", { nombre: pos.nombre })}</DialogTitle>
            <DialogDescription>{t("posiciones.revision.personas", { n: gente.length })}</DialogDescription>
          </DialogHeader>
          <ul className="divide-y divide-border">
            {cambios.map((c) => <li key={c.clave} className="py-3 text-sm">
              <span className="block font-medium">{t(c.etiqueta)}</span>
              <span className="text-muted-foreground">{texto(c.antes)} → {texto(c.despues)}</span>
            </li>)}
          </ul>
          {conflicto && <p role="alert" className="text-sm text-destructive">{t("posiciones.revision.conflicto")}</p>}
          <DialogFooter>
            <Button variant="outline" className="rounded-full px-4" disabled={aplicar.isPending} onClick={() => setRevisando(false)}>{t("posiciones.revision.seguir")}</Button>
            <Button className="rounded-full px-5" disabled={aplicar.isPending || conflicto || !pendiente} onClick={() => aplicar.mutate()}>{t(aplicar.isPending ? "posiciones.revision.aplicando" : "posiciones.revision.aplicar")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <AlertDialog open={saliendo} onOpenChange={setSaliendo}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>{t("posiciones.revision.salir")}</AlertDialogTitle><AlertDialogDescription>{t("posiciones.revision.borrador")}</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>{t("posiciones.revision.seguir")}</AlertDialogCancel><AlertDialogAction onClick={onVolver}>{t("posiciones.revision.descartar")}</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function FilaPermiso({ fila, pos, bloqueado, on, estadoDe, marcar, alcance, plano = false }: {
  fila: FilaCatalogo; pos: Posicion; bloqueado: boolean; plano?: boolean;
  on: (k: string) => boolean; estadoDe: (c: string[]) => boolean | "indeterminate";
  marcar: (c: string[], v: boolean) => void; alcance: (a: AlcanceDatos) => void;
}) {
  const { t } = useLanguage();
  const claves = fila.funciones.map((x) => x.clave);
  const alguna = claves.some(on);
  const actual: AlcanceDatos = pos.acceso_total ? "all" : (pos.alcances[fila.fila] ?? "all");
  return (
    <TableRow className="border-t border-border align-top">
      <TableCell className="px-4 py-3">
        <label className={cn("flex items-center gap-2", plano ? "font-medium" : "pl-6")}>
          <Casilla disabled={bloqueado} checked={estadoDe(claves)} onCheckedChange={(v) => marcar(claves, v === true)} />{t(fila.etiqueta)}
        </label>
      </TableCell>
      <TableCell className="px-4 py-3">
        <div className="flex flex-wrap gap-x-4 gap-y-1.5">
          {fila.funciones.map((fn) => (
            <label key={fn.clave} className={cn("flex items-center gap-1.5", !on(fn.clave) && "text-muted-foreground")}>
              <Casilla disabled={bloqueado} checked={on(fn.clave)} onCheckedChange={(v) => marcar([fn.clave], v === true)} />
              {t(fn.etiqueta)}
              {fn.nueva && <span title={t("posiciones.nuevoAyuda")} className="rounded-control bg-warning/15 px-1.5 text-[10px] font-medium text-warning">{t("posiciones.nuevo")}</span>}
            </label>
          ))}
        </div>
      </TableCell>
      <TableCell className="px-4 py-3">
        {fila.datos === "no" ? (
          <span className="text-xs text-muted-foreground">{t("posiciones.datos.empresa")}</span>
        ) : (
          <div className={cn("flex flex-col gap-1 text-xs", !alguna && "opacity-50")} role="radiogroup" aria-label={t("posiciones.col.datos")}>
            {(["all", "subordinates", "self"] as const).map((a) => (
              <label key={a} className={cn("flex cursor-pointer items-center gap-2", actual === a && alguna ? "text-foreground" : "text-muted-foreground")}>
                <input type="radio" name={`alc-${pos.id}-${fila.fila}`} className="accent-[hsl(var(--primary))]" disabled={bloqueado || !alguna}
                  checked={actual === a} onChange={() => alcance(a)} />
                {t(`posiciones.datos.${a}`)}
              </label>
            ))}
          </div>
        )}
      </TableCell>
    </TableRow>
  );
}

// ─── Personas: quién va en qué posición + checks por persona ────────────────

function ListaPersonas({ datos }: { datos: NonNullable<ReturnType<typeof useDatos>["data"]> }) {
  const { t } = useLanguage();
  const qc = useQueryClient();
  const [buscar, setBuscar] = useState("");
  const marcas = new Map(datos.marcas.map((m) => [m.user_id, m]));
  const nombresPos = new Map(datos.posiciones.map((p) => [p.id, p.nombre]));
  const posDe = (uid: string) => datos.asignaciones.filter((a) => a.user_id === uid).map((a) => a.posicion_id);
  const visibles = datos.personas.filter((p) => !buscar || (p.full_name ?? "").toLowerCase().includes(buscar.toLowerCase()));
  // «Tiene ajustes» (02/12/2026): alguien con interruptores propios.
  const conAjustes = usePersonasConInterruptores().data;

  const [params] = useSearchParams();
  const [editando, setEditando] = useState<Persona | null>(() => datos.personas.find(p => p.id === params.get("persona") && p.editable) ?? null);
  const esDueno = (uid: string) => datos.duenos.some(d => d.user_id === uid);
  const posicionesAsignables = datos.posiciones.filter(p => p.asignable !== false);
  const [marcaPendiente, setMarcaPendiente] = useState<{ persona: Persona; anterior?: Marca; campo: "protegido" | "deshabilitada"; valor: boolean } | null>(null);
  const cambiarMarca = useMutation({
    mutationFn: async () => {
      if (!marcaPendiente) return;
      const { persona, anterior, campo, valor } = marcaPendiente;
      const { error } = await sinTipar.rpc("persona_aplicar_marcas", {
        _user_id: persona.id, _revision: anterior?.updated_at ?? null,
        _protegido: campo === "protegido" ? valor : anterior?.protegido ?? false,
        _deshabilitada: campo === "deshabilitada" ? valor : anterior?.deshabilitada ?? false,
      });
      if (error) throw error;
    },
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: KEY }); setMarcaPendiente(null); toast.success(t("posiciones.revision.aplicado")); },
    onError: (e: { message?: string }) => toast.error(mensajeAmigable(e, t("posiciones.errorGuardar"))),
  });

  return (
    <>
    <section className="tarjeta-ficha flex min-w-0 flex-col gap-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input id="buscar-persona" value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder={t("posiciones.personas.buscar")} className="h-9 rounded-full pl-9" />
          </div>
          <span className="px-1 text-xs text-muted-foreground">{t("posiciones.personas.total", { n: visibles.length })}</span>
        </div>
        <div className={cn(PANEL, RENGLONES, "text-sm")}>
          <div className="hidden grid-cols-[1.1fr_1.4fr_1.5fr] gap-4 px-4 py-2.5 text-xs font-medium text-muted-foreground md:grid">
            <span>{t("posiciones.personas.col.persona")}</span>
            <span>{t("posiciones.personas.col.posiciones")}</span>
            <span>{t("posiciones.personas.col.marcas")}</span>
          </div>
              {visibles.map((p) => {
                const mias = posDe(p.id);
                const m = marcas.get(p.id);
                return (
                  <div key={p.id} className="grid gap-2 px-4 py-3.5 md:grid-cols-[1.1fr_1.4fr_1.5fr] md:gap-4">
                    <div><span className="flex items-center gap-2 font-medium"><Letra nombre={p.full_name} />{p.full_name}
                      {conAjustes?.has(p.id) && <Chip tono="ambar">{t("posiciones.interruptores.tieneAjustes")}</Chip>}</span></div>
                    <div>
                      <button type="button" disabled={!p.editable} onClick={() => setEditando(p)} aria-label={t("posiciones.personas.asignar", { nombre: p.full_name ?? "" })}
                        className="flex max-w-full flex-wrap items-center gap-1 rounded-full border border-dashed border-border px-2.5 py-1 text-left transition-colors hover:border-primary/50 hover:bg-foreground/[0.03] disabled:cursor-default disabled:opacity-70 sm:max-w-[320px]">
                        {mias.length === 0
                          ? <span className="text-xs text-muted-foreground">{t("posiciones.personas.sinPosicion")}</span>
                          : mias.map(pid => <span key={pid} className="rounded-full bg-foreground/10 px-2 py-0.5 text-xs text-foreground">{nombresPos.get(pid)}</span>)}
                        {p.editable && <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />}
                      </button>
                      {esDueno(p.id) ? <p className="mt-1 text-xs text-muted-foreground">{t("posiciones.personas.editor.protegida")}</p> :
                        (datos.dueno ? (
                          // «Ver como esta persona» (solo el dueño, 01/12/2026): su Maven, sin poder tocar.
                          <button type="button" onClick={() => entrarVerComo({ id: p.id, nombre: p.full_name ?? "" })}
                            className="mt-1.5 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
                            <Eye className="h-3.5 w-3.5" aria-hidden />{t("plataforma.verComo.boton")}
                          </button>
                        ) : null)}

                    </div>
                    <div>
                      <div className="flex flex-col gap-1.5 text-xs">
                        {/* La cámara y la pantalla ya no se marcan por persona: las pide el puesto (Ajustes → Empresa, 19/11/2026). */}
                        {([["protegido", "posiciones.personas.protegido"], ["deshabilitada", "posiciones.personas.deshabilitada"]] as const).map(([campo, k]) => (
                          <label key={campo} className={cn("flex cursor-pointer items-center gap-2", !m?.[campo] && "text-muted-foreground")}>
                            <Casilla disabled={!datos.dueno || esDueno(p.id) || cambiarMarca.isPending} checked={!!m?.[campo]} onCheckedChange={(v) => setMarcaPendiente({ persona: p, anterior: m, campo, valor: v === true })} />{t(k)}
                          </label>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
        </div>
    </section>

    <Dialog open={!!marcaPendiente} onOpenChange={open => { if (!open && !cambiarMarca.isPending) setMarcaPendiente(null); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>{t("posiciones.revision.titulo", { nombre: marcaPendiente?.persona.full_name ?? "" })}</DialogTitle><DialogDescription>{t("posiciones.personas.editor.soloPersona")}</DialogDescription></DialogHeader>
        {marcaPendiente && <p className="text-sm">{t(marcaPendiente.campo === "protegido" ? "posiciones.personas.protegido" : "posiciones.personas.deshabilitada")}: {t(marcaPendiente.valor ? "posiciones.no" : "posiciones.si")} → {t(marcaPendiente.valor ? "posiciones.si" : "posiciones.no")}</p>}
        <DialogFooter><Button variant="outline" className="rounded-full px-4" disabled={cambiarMarca.isPending} onClick={() => setMarcaPendiente(null)}>{t("posiciones.dialogo.cancelar")}</Button><Button className="rounded-full px-5" disabled={cambiarMarca.isPending} onClick={() => cambiarMarca.mutate()}>{t("posiciones.revision.aplicar")}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
    {editando && <EditorAccesosPersona key={editando.id} persona={editando} posiciones={posicionesAsignables}
      asignadas={posDe(editando.id)} revision={datos.revisiones.find(r => r.user_id === editando.id)} onCerrar={() => setEditando(null)} />}
    </>
  );
}
