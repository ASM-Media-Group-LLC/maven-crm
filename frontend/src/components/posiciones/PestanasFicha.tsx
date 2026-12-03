import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, ChevronRight, Eye, Globe, Layers, Pencil, ShieldCheck, UserCog, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PanelLista, SELECTOR_AJUSTE, TarjetaAjuste } from "@/components/ajustes/PiezasAjustes";
import { TONO_CHIP } from "@/components/hr/PiezasPersona";
import { AreaDelPuesto } from "@/components/horarios/AreasEmpresa";
import { useLanguage } from "@/hooks/useLanguage";
import type { TranslationKey } from "@/lib/i18n";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

// LA FICHA DE CADA POSICIÓN (Alvaro, 30/11/2026): Resumen · Gente · Horario y
// jornada · Monitoreo · Permisos · Drive. Aquí van las piezas que no existían:
// el resumen en palabras, la gente de la posición y el nivel de mando.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as unknown as { rpc: (fn: string, args?: Record<string, unknown>) => Promise<{ data: any; error: { message: string } | null }> };

export type PestanaFicha = "resumen" | "gente" | "horario" | "monitoreo" | "permisos" | "cowork" | "drive";
export const PESTANAS_FICHA: PestanaFicha[] = ["resumen", "gente", "horario", "monitoreo", "permisos", "cowork", "drive"];

/** Lo que la ficha necesita de una posición (la fila entera de posiciones_borrador). */
export interface PosicionFicha {
  id: string; nombre: string; descripcion: string | null; activa: boolean;
  acceso_total: boolean; checks: Record<string, boolean>;
  registra_horas?: boolean | null;
  pide_camara?: boolean; pide_pantalla?: boolean; solo_navegador?: boolean; debe_cowork?: boolean;
  tipo_horario?: string | null; protegida?: boolean;
}

export interface PersonaFicha { id: string; full_name: string | null; editable?: boolean }

/** Las pastillas de una posición: las mismas en la tarjeta de la lista y en el
 *  resumen. Cada una dice a qué pestaña lleva. */
export function chipsDe(p: PosicionFicha): Array<{ k: TranslationKey; tono: keyof typeof TONO_CHIP; pestana: PestanaFicha }> {
  const r: Array<{ k: TranslationKey; tono: keyof typeof TONO_CHIP; pestana: PestanaFicha }> = [];
  if (!p.activa) r.push({ k: "posiciones.ficha.chip.inactiva", tono: "ambar", pestana: "resumen" });
  if (p.acceso_total) r.push({ k: "posiciones.ficha.chip.admin", tono: "neutro", pestana: "permisos" });
  if (p.checks?.["N:rrhh.es"]) r.push({ k: "posiciones.ficha.chip.rrhh", tono: "neutro", pestana: "permisos" });
  if (p.pide_camara !== undefined || p.pide_pantalla !== undefined) {
    r.push(p.pide_camara || p.pide_pantalla
      ? { k: "posiciones.ficha.chip.argos", tono: "verde", pestana: "monitoreo" }
      : { k: "posiciones.ficha.chip.sinArgos", tono: "neutro", pestana: "monitoreo" });
  }
  if (p.registra_horas === false) r.push({ k: "posiciones.ficha.chip.noMarca", tono: "neutro", pestana: "horario" });
  if (p.tipo_horario === "opciones") r.push({ k: "posiciones.ficha.chip.opciones", tono: "neutro", pestana: "horario" });
  if (p.tipo_horario === "libre") r.push({ k: "posiciones.ficha.chip.libre", tono: "neutro", pestana: "horario" });
  if (p.solo_navegador) r.push({ k: "posiciones.ficha.chip.navegador", tono: "neutro", pestana: "monitoreo" });
  if (p.debe_cowork === false) r.push({ k: "posiciones.ficha.chip.sinCowork", tono: "neutro", pestana: "monitoreo" });
  return r;
}

export function Chip({ children, tono = "neutro", onClick }: { children: ReactNode; tono?: keyof typeof TONO_CHIP; onClick?: () => void }) {
  const clase = cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs", TONO_CHIP[tono]);
  return onClick
    ? <button type="button" onClick={onClick} className={cn(clase, "transition-opacity hover:opacity-80")}>{children}</button>
    : <span className={clase}>{children}</span>;
}

export function Inicial({ nombre, className }: { nombre: string | null; className?: string }) {
  return (
    <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-foreground/10 text-xs font-semibold text-foreground ring-2 ring-card", className)}>
      {(nombre ?? "?").trim().charAt(0).toUpperCase()}
    </span>
  );
}

// ─── Resumen ────────────────────────────────────────────────────────────────

function Renglon({ icono, children, onVer }: { icono: ReactNode; children: ReactNode; onVer?: () => void }) {
  const { t } = useLanguage();
  return (
    <li className="flex items-center gap-3 px-4 py-3 text-sm">
      <span className="shrink-0 text-muted-foreground [&_svg]:h-4 [&_svg]:w-4">{icono}</span>
      <span className="min-w-0 flex-1 text-foreground">{children}</span>
      {onVer && (
        <button type="button" onClick={onVer} className="flex shrink-0 items-center gap-0.5 text-xs font-medium text-muted-foreground hover:text-foreground">
          {t("posiciones.ficha.resumen.ver")}<ChevronRight className="h-3.5 w-3.5" />
        </button>
      )}
    </li>
  );
}

export function ResumenPosicion({ pos, gente, onIr, onEditar, puedeEditar }: {
  pos: PosicionFicha; gente: PersonaFicha[]; onIr: (p: PestanaFicha) => void; onEditar?: () => void; puedeEditar: boolean;
}) {
  const { t } = useLanguage();
  const argos = pos.pide_camara || pos.pide_pantalla;
  const cosas = [pos.pide_camara && t("posiciones.ficha.resumen.camara"), pos.pide_pantalla && t("posiciones.ficha.resumen.pantalla")]
    .filter(Boolean).join(t("posiciones.ficha.resumen.y"));
  const prendidos = Object.values(pos.checks ?? {}).filter(Boolean).length;
  const tipo = (pos.tipo_horario ?? "fijo") as "fijo" | "opciones" | "libre";
  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-[1.4fr_1fr]">
      <TarjetaAjuste icono={<Eye />} titulo={t("posiciones.ficha.resumen.titulo")}
        derecha={puedeEditar && onEditar ? (
          <Button size="sm" variant="outline" className="h-9 rounded-full px-4" onClick={onEditar}><Pencil className="mr-1.5 h-3.5 w-3.5" />{t("posiciones.ficha.datos.editar")}</Button>
        ) : undefined}
        sub={pos.descripcion || undefined}>
        <div className="flex flex-wrap gap-1.5">
          {chipsDe(pos).map((c) => <Chip key={c.k} tono={c.tono} onClick={() => onIr(c.pestana)}>{t(c.k)}</Chip>)}
        </div>
        <PanelLista>
          <Renglon icono={<Users />} onVer={() => onIr("gente")}>
            {gente.length === 0 ? t("posiciones.ficha.nadie") : gente.length === 1 ? t("posiciones.ficha.unaPersona") : t("posiciones.ficha.personas", { n: gente.length })}
          </Renglon>
          <Renglon icono={<CalendarClock />} onVer={() => onIr("horario")}>
            {t(pos.registra_horas === false ? "posiciones.ficha.resumen.marcaNo" : pos.registra_horas ? "posiciones.ficha.resumen.marcaSi" : "posiciones.ficha.resumen.marcaHereda")}
            {pos.registra_horas !== false && <> {t(`posiciones.ficha.resumen.tipo.${tipo}`)}</>}
          </Renglon>
          {(pos.pide_camara !== undefined || pos.pide_pantalla !== undefined) && (
            <Renglon icono={<Eye />} onVer={() => onIr("monitoreo")}>
              {argos ? t("posiciones.ficha.resumen.argosSi", { cosas }) : t("posiciones.ficha.resumen.argosNo")}
              {pos.debe_cowork !== undefined && <> {t(pos.debe_cowork ? "posiciones.ficha.resumen.cowork" : "posiciones.ficha.resumen.sinCowork")}</>}
              {pos.solo_navegador && <> {t("posiciones.ficha.resumen.navegador")}</>}
            </Renglon>
          )}
          <Renglon icono={<ShieldCheck />} onVer={() => onIr("permisos")}>
            {pos.acceso_total ? t("posiciones.ficha.resumen.total") : t("posiciones.ficha.resumen.permisos", { n: prendidos })}
            {pos.checks?.["N:rrhh.es"] && <> {t("posiciones.ficha.resumen.rrhh")}</>}
          </Renglon>
        </PanelLista>
      </TarjetaAjuste>
      <div className="flex min-w-0 flex-col gap-4">
        <NivelDeMando posicion={pos.id} />
        <TarjetaAjuste icono={<Layers />} titulo={t("posiciones.ficha.area")}>
          <AreaDelPuesto posicion={pos.id} />
        </TarjetaAjuste>
      </div>
    </div>
  );
}

type Nivel = "admin" | "gerencia" | "supervisor" | "miembro" | "ninguno";

function NivelDeMando({ posicion }: { posicion: string }) {
  const { t } = useLanguage();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["posiciones-niveles"],
    queryFn: async () => {
      const { data, error } = await db.rpc("posiciones_niveles");
      if (error) throw error;
      return (data ?? []) as Array<{ posicion_id: string; nivel: Nivel; puede_cambiar: boolean }>;
    },
  });
  const guardar = useMutation({
    mutationFn: async (nivel: Nivel) => {
      const { error } = await db.rpc("posicion_nivel_guardar", { _posicion: posicion, _nivel: nivel });
      if (error) throw error;
    },
    onSuccess: () => { toast.success(t("posiciones.ficha.nivel.guardado")); void qc.invalidateQueries({ queryKey: ["posiciones-niveles"] }); },
    onError: (e: { message?: string }) => toast.error(mensajeAmigable(e, t("posiciones.ficha.nivel.error"))),
  });
  const fila = q.data?.find((x) => x.posicion_id === posicion);
  if (!fila) return null;
  return (
    <TarjetaAjuste icono={<UserCog />} titulo={t("posiciones.ficha.nivel.titulo")} sub={t("posiciones.ficha.nivel.sub")}>
      {fila.puede_cambiar ? (
        <select className={`${SELECTOR_AJUSTE} w-full`} value={fila.nivel} disabled={guardar.isPending}
          aria-label={t("posiciones.ficha.nivel.titulo")} onChange={(e) => guardar.mutate(e.target.value as Nivel)}>
          {(["gerencia", "supervisor", "miembro"] as const).map((n) => <option key={n} value={n}>{t(`posiciones.ficha.nivel.${n}`)}</option>)}
        </select>
      ) : (
        <p className="text-sm font-medium text-foreground">{t(`posiciones.ficha.nivel.${fila.nivel}`)}</p>
      )}
    </TarjetaAjuste>
  );
}

// ─── Gente ──────────────────────────────────────────────────────────────────

export function GentePosicion({ pos, gente, otrasDe, deshabilitada, quitados, onAccesos, conAjustes }: {
  pos: PosicionFicha; gente: PersonaFicha[];
  otrasDe: (uid: string) => string[]; deshabilitada: (uid: string) => boolean; quitados: (uid: string) => number;
  /** Tiene interruptores propios (02/12/2026). */
  conAjustes?: (uid: string) => boolean;
  onAccesos?: (p: PersonaFicha) => void;
}) {
  const { t } = useLanguage();
  const hayVarias = gente.some((p) => otrasDe(p.id).length > 0);
  return (
    <TarjetaAjuste icono={<Users />} titulo={pos.nombre} sub={t("posiciones.ficha.gente.sub")}>
      {gente.length === 0 ? (
        <p className="px-1 text-sm text-muted-foreground">{t("posiciones.ficha.nadie")} · {t("posiciones.ficha.gente.agregar")}</p>
      ) : (
        <PanelLista>
          {gente.map((p) => {
            const otras = otrasDe(p.id);
            const n = quitados(p.id);
            return (
              <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <Inicial nombre={p.full_name} className="ring-0" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-foreground">{p.full_name}</span>
                  <span className="mt-0.5 flex flex-wrap gap-1.5 text-xs text-muted-foreground">
                    {otras.length > 0 && <span>{t("posiciones.ficha.gente.tambien", { pos: otras.join(" · ") })}</span>}
                    {deshabilitada(p.id) && <Chip tono="ambar">{t("posiciones.ficha.gente.deshabilitada")}</Chip>}
                    {conAjustes?.(p.id) && <Chip tono="ambar">{t("posiciones.interruptores.tieneAjustes")}</Chip>}
                    {n > 0 && <span>{t("posiciones.ficha.gente.ajustada", { n })}</span>}
                  </span>
                </span>
                <span className="flex shrink-0 gap-2">
                  {onAccesos && p.editable && (
                    <Button size="sm" variant="outline" className="h-8 rounded-full px-3 text-xs" onClick={() => onAccesos(p)}>{t("posiciones.ficha.gente.accesos")}</Button>
                  )}
                  <Button asChild size="sm" variant="ghost" className="h-8 rounded-full px-3 text-xs">
                    <Link to={`/hr/expediente/${p.id}`}>{t("posiciones.ficha.gente.pagina")}</Link>
                  </Button>
                </span>
              </li>
            );
          })}
        </PanelLista>
      )}
      {hayVarias && (
        <p className="flex items-start gap-2 px-1 text-xs text-muted-foreground"><Globe className="mt-0.5 h-3.5 w-3.5 shrink-0" />{t("posiciones.ficha.gente.regla")}</p>
      )}
    </TarjetaAjuste>
  );
}
