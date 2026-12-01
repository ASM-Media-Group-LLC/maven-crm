import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Layers, Loader2, Minus, Plus, Video, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/hooks/useLanguage";
import { cn } from "@/lib/utils";
import { CAMPO_AJUSTE, FalloAjuste } from "@/components/ajustes/PiezasAjustes";
import {
  deValor, nombreAcceso, opcionesAcceso, useAreaDeCowork, useBorrarExtraCowork, useCoworkDePersona, useDarCowork,
  useDatosCowork, useGuardarCoworkPuesto, type Acceso, type DatosCw,
} from "@/hooks/useCoworkAccesos";

// LAS SALAS DE COWORK QUE VE CADA UNO, COMO BLU E INFLOWW (Alvaro, 30/11/2026).
// En BLU el rol tiene «Access all creators» y a cada empleado se le asignan
// creadoras. Aquí: la Posición tiene «Todas las salas» y su base (áreas, Coworks o
// salas); a la persona se le da o se le quita algo extra, con fecha de fin si se
// quiere. Las áreas de cada Cowork se ponen en Ajustes → Empresa.

const ETIQUETA_TIPO = { area: "posiciones.cw.tipo.area", cowork: "posiciones.cw.tipo.cowork", sala: "posiciones.cw.tipo.sala" } as const;

function Selector({ datos, onElegir, excluir }: { datos: DatosCw | undefined; onElegir: (a: Acceso) => void; excluir: Set<string> }) {
  const { t } = useLanguage();
  const ops = opcionesAcceso(datos).filter((o) => !excluir.has(o.valor));
  return (
    <select className={cn(CAMPO_AJUSTE, "w-full max-w-sm px-2")} value="" aria-label={t("posiciones.cw.agregar")}
      onChange={(e) => { const a = deValor(e.target.value); if (a) onElegir(a); }}>
      <option value="">{t("posiciones.cw.agregar")}</option>
      {(["area", "cowork", "sala"] as const).map((g) => {
        const lista = ops.filter((o) => o.grupo === g);
        return lista.length ? (
          <optgroup key={g} label={t(ETIQUETA_TIPO[g])}>
            {lista.map((o) => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
          </optgroup>
        ) : null;
      })}
    </select>
  );
}

function Pastilla({ texto, tipo, tono = "neutro", onQuitar, extra }: {
  texto: string; tipo: Acceso["tipo"]; tono?: "neutro" | "dar" | "quitar" | "gris"; onQuitar?: () => void; extra?: string;
}) {
  const { t } = useLanguage();
  return (
    <span className={cn("inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs",
      tono === "dar" && "border-success/40 bg-success/10 text-foreground",
      tono === "quitar" && "border-destructive/40 bg-destructive/10 text-foreground line-through decoration-destructive/60",
      tono === "gris" && "border-border/60 bg-muted/40 text-muted-foreground",
      tono === "neutro" && "border-border bg-foreground/[0.04] text-foreground")}>
      <span className="shrink-0 text-[10px] uppercase tracking-wide text-muted-foreground">{t(ETIQUETA_TIPO[tipo])}</span>
      <span className="truncate">{texto}</span>
      {extra ? <span className="shrink-0 text-muted-foreground">· {extra}</span> : null}
      {onQuitar ? <button type="button" onClick={onQuitar} className="shrink-0 text-muted-foreground hover:text-foreground" aria-label={t("posiciones.cw.quitarDeLista", { x: texto })}><X className="h-3 w-3" /></button> : null}
    </span>
  );
}

/* ── En la ficha de la Posición ─────────────────────────────────────────── */

export function CoworkDelPuesto({ posicion }: { posicion: string }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const q = useDatosCowork();
  const guardar = useGuardarCoworkPuesto();
  const pos = q.data?.posiciones.find((p) => p.id === posicion);
  const [todas, setTodas] = useState(false);
  const [accesos, setAccesos] = useState<Acceso[]>([]);
  useEffect(() => { if (pos) { setTodas(pos.todas); setAccesos(pos.accesos); } }, [pos]);
  if (q.isError) return <FalloAjuste texto={t("posiciones.cw.error")} boton={t("posiciones.reintentar")} onReintentar={() => void q.refetch()} />;
  if (!q.data || !pos) return <div className="h-40 animate-pulse rounded-card bg-muted/40" />;
  const editable = q.data.puede_posiciones && !pos.acceso_total;
  const cambio = todas !== pos.todas || JSON.stringify(accesos) !== JSON.stringify(pos.accesos);
  const clave = (a: Acceso) => `${a.tipo}:${a.ref_id}`;
  return (
    <section className="vidrio flex flex-col gap-4 p-4">
      <header className="flex items-start gap-3">
        <Video className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
        <div>
          <h3 className="text-sm font-semibold text-foreground">{t("posiciones.cw.titulo")}</h3>
          <p className="text-xs text-muted-foreground">{t("posiciones.cw.subPuesto")}</p>
        </div>
      </header>
      <label className="flex items-center justify-between gap-4 rounded-control border border-border p-3">
        <span>
          <span className="block text-sm font-medium text-foreground">{t("posiciones.cw.todas")}</span>
          <span className="block text-xs text-muted-foreground">{t(pos.acceso_total ? "posiciones.cw.todasPorTotal" : "posiciones.cw.todasAyuda")}</span>
        </span>
        <Switch checked={todas || pos.acceso_total} disabled={!editable} onCheckedChange={setTodas} aria-label={t("posiciones.cw.todas")} />
      </label>
      {!(todas || pos.acceso_total) && (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-muted-foreground">{t("posiciones.cw.baseAyuda")}</p>
          <div className="flex flex-wrap gap-1.5">
            {accesos.length === 0 && <span className="text-xs text-muted-foreground">{t("posiciones.cw.soloSuSala")}</span>}
            {accesos.map((a) => <Pastilla key={clave(a)} tipo={a.tipo} texto={nombreAcceso(q.data, a)}
              onQuitar={editable ? () => setAccesos(accesos.filter((x) => clave(x) !== clave(a))) : undefined} />)}
          </div>
          {editable && <Selector datos={q.data} excluir={new Set(accesos.map(clave))} onElegir={(a) => setAccesos([...accesos, a])} />}
          {q.data.areas.length === 0 && <p className="text-[11px] text-muted-foreground">{t("posiciones.cw.sinAreas")}</p>}
        </div>
      )}
      {editable && (
        <div className="flex justify-end">
          <Button size="sm" className="rounded-full" disabled={!cambio || guardar.isPending}
            onClick={() => guardar.mutate({ posicion, todas, accesos }, {
              onSuccess: () => toast({ title: t("posiciones.cw.guardado") }),
              onError: (e) => toast({ title: t("posiciones.cw.noSeGuardo"), description: (e as Error).message, variant: "destructive" }),
            })}>
            {guardar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : t("posiciones.cw.guardar")}
          </Button>
        </div>
      )}
    </section>
  );
}

/* ── En el editor de la persona ─────────────────────────────────────────── */

export function CoworkDeLaPersona({ persona }: { persona: string }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const d = useDatosCowork();
  const q = useCoworkDePersona(persona);
  const dar = useDarCowork();
  const borrar = useBorrarExtraCowork();
  const [modo, setModo] = useState<"dar" | "quitar">("dar");
  const [vence, setVence] = useState("");
  const fallo = (e: unknown) => toast({ title: t("posiciones.cw.noSeGuardo"), description: (e as Error).message, variant: "destructive" });
  const clave = (a: Acceso) => `${a.tipo}:${a.ref_id}`;
  const ya = useMemo(() => new Set((q.data?.extras ?? []).map(clave)), [q.data]);
  if (q.isError || d.isError) return <FalloAjuste texto={t("posiciones.cw.error")} boton={t("posiciones.reintentar")} onReintentar={() => { void q.refetch(); void d.refetch(); }} />;
  if (!q.data || !d.data) return <div className="h-24 animate-pulse rounded-card bg-muted/40" />;
  const p = q.data;
  return (
    <section className="space-y-3 rounded-control border border-border p-3" data-cowork-persona>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold"><Video className="h-4 w-4 text-muted-foreground" />{t("posiciones.cw.titulo")}</h3>
          <p className="text-xs text-muted-foreground">{t("posiciones.cw.subPersona")}</p>
        </div>
        <span className="shrink-0 rounded-full bg-foreground/[0.06] px-2.5 py-1 text-xs text-foreground">
          {p.todas ? t("posiciones.cw.veTodas") : t("posiciones.cw.veN", { n: p.visibles.length })}
        </span>
      </div>
      <div className="space-y-1.5">
        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{t("posiciones.cw.dePosicion")}</p>
        <div className="flex flex-wrap gap-1.5">
          {p.todas && <Pastilla tipo="cowork" tono="gris" texto={t("posiciones.cw.todas")} />}
          {!p.todas && p.de_posicion.length === 0 && <span className="text-xs text-muted-foreground">{t("posiciones.cw.soloSuSala")}</span>}
          {p.de_posicion.map((a, i) => <Pastilla key={i} tipo={a.tipo} tono="gris" texto={nombreAcceso(d.data, a)} extra={a.posicion} />)}
        </div>
      </div>
      <div className="space-y-1.5">
        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{t("posiciones.cw.extra")}</p>
        <div className="flex flex-wrap gap-1.5">
          {p.extras.length === 0 && <span className="text-xs text-muted-foreground">{t("posiciones.cw.sinExtra")}</span>}
          {p.extras.map((x) => (
            <Pastilla key={x.id} tipo={x.tipo} tono={x.vencido ? "gris" : x.modo} texto={nombreAcceso(d.data, x)}
              extra={[x.vence_at ? t(x.vencido ? "posiciones.cw.vencio" : "posiciones.cw.hasta", { f: new Date(x.vence_at).toLocaleDateString() }) : "", x.dado_por ?? ""].filter(Boolean).join(" · ")}
              onQuitar={p.puede_editar ? () => borrar.mutate(x.id, { onError: fallo }) : undefined} />
          ))}
        </div>
      </div>
      {p.puede_editar ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
          <span className="inline-flex overflow-hidden rounded-full border border-border text-xs">
            {(["dar", "quitar"] as const).map((m) => (
              <button key={m} type="button" onClick={() => setModo(m)}
                className={cn("flex items-center gap-1 px-3 py-1.5", modo === m ? "bg-foreground/10 text-foreground" : "text-muted-foreground")}>
                {m === "dar" ? <Plus className="h-3 w-3" /> : <Minus className="h-3 w-3" />}{t(m === "dar" ? "posiciones.cw.dar" : "posiciones.cw.quitar")}
              </button>
            ))}
          </span>
          <div className="min-w-[220px] flex-1">
            <Selector datos={d.data} excluir={ya} onElegir={(a) => dar.mutate({ persona, tipo: a.tipo, ref: a.ref_id, modo, vence: vence ? new Date(`${vence}T23:59:59`).toISOString() : null }, { onError: fallo })} />
          </div>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            {t("posiciones.cw.hastaCampo")}
            <input type="date" className={cn(CAMPO_AJUSTE, "w-36 px-2")} value={vence} onChange={(e) => setVence(e.target.value)} />
          </label>
          {(dar.isPending || borrar.isPending) && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
        </div>
      ) : (
        <p className="text-[11px] text-muted-foreground">{t("posiciones.cw.soloJefes")}</p>
      )}
      <p className="text-[11px] text-muted-foreground">{t("posiciones.cw.reglas")}</p>
    </section>
  );
}

/* ── En Ajustes → Empresa: el área de cada Cowork ───────────────────────── */

export function CoworkPorArea() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const q = useDatosCowork();
  const guardar = useAreaDeCowork();
  const [abierto, setAbierto] = useState<string | null>(null);
  if (q.isError) return <FalloAjuste texto={t("posiciones.cw.error")} boton={t("posiciones.reintentar")} onReintentar={() => void q.refetch()} />;
  if (!q.data) return null;
  const d = q.data;
  const fallo = (e: unknown) => toast({ title: t("posiciones.cw.noSeGuardo"), description: (e as Error).message, variant: "destructive" });
  const SelectArea = ({ valor, onCambio, heredada }: { valor: string | null; onCambio: (v: string | null) => void; heredada?: string }) => (
    <select className={cn(CAMPO_AJUSTE, "w-44 shrink-0 px-2")} value={valor ?? ""} disabled={!d.puede_areas || guardar.isPending}
      aria-label={t("posiciones.cw.areaDe")} onChange={(e) => onCambio(e.target.value || null)}>
      <option value="">{heredada ? t("posiciones.cw.comoElCowork", { a: heredada }) : t("posiciones.cw.sinArea")}</option>
      {d.areas.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
    </select>
  );
  return (
    <section className="vidrio overflow-hidden p-0">
      <header className="flex items-start gap-3 border-b border-border/50 px-4 py-3">
        <Layers className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-foreground">{t("posiciones.cw.areasTitulo")}</h2>
          <p className="text-xs text-muted-foreground">{t("posiciones.cw.areasSub")}</p>
        </div>
      </header>
      {d.areas.length === 0 ? (
        <p className="px-4 py-4 text-sm text-muted-foreground">{t("posiciones.cw.primeroAreas")}</p>
      ) : (
        <ul className="divide-y divide-border/40">
          {d.coworks.map((c) => {
            const areaCw = d.areas.find((a) => a.id === c.area_id)?.nombre;
            return (
              <li key={c.id} className="px-4 py-2.5 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <button type="button" className="min-w-0 text-left" onClick={() => setAbierto(abierto === c.id ? null : c.id)}>
                    <span className="block truncate font-medium text-foreground">{c.nombre}</span>
                    <span className="block text-[11px] text-muted-foreground">{t("posiciones.cw.nSalas", { n: c.salas.length })} · {t(abierto === c.id ? "posiciones.cw.ocultar" : "posiciones.cw.verSalas")}</span>
                  </button>
                  <SelectArea valor={c.area_id} onCambio={(v) => guardar.mutate({ tipo: "cowork", id: c.id, area: v }, { onError: fallo })} />
                </div>
                {abierto === c.id && (
                  <ul className="mt-2 space-y-1.5 border-l border-border/60 pl-3">
                    {c.salas.map((s) => (
                      <li key={s.id} className="flex items-center justify-between gap-3">
                        <span className="truncate text-xs text-foreground/85">{s.nombre}</span>
                        <SelectArea valor={s.area_id} heredada={areaCw} onCambio={(v) => guardar.mutate({ tipo: "sala", id: s.id, area: v }, { onError: fallo })} />
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/* ── El interruptor: «Cowork obedece los accesos» (etapa 3) ─────────────── */

export function CoworkObedece() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["cowork-obedece"],
    queryFn: async () => {
      const { data, error } = await (supabase as unknown as { rpc: (f: string) => Promise<{ data: unknown; error: { message: string } | null }> }).rpc("cowork_accesos_estado");
      if (error) throw new Error(error.message);
      return data as { activo: boolean; puede: boolean };
    },
  });
  const cambiar = useMutation({
    mutationFn: async (activo: boolean) => {
      const { error } = await (supabase as unknown as { rpc: (f: string, a: unknown) => Promise<{ error: { message: string } | null }> }).rpc("cowork_accesos_activar", { _activo: activo });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["cowork-obedece"] }); },
  });
  if (!q.data) return null;
  return (
    <section className={cn("vidrio flex flex-col gap-2 p-4", q.data.activo ? "border-success/40" : "")}>
      <label className="flex items-start justify-between gap-4">
        <span className="min-w-0">
          <span className="flex items-center gap-2 text-sm font-semibold text-foreground"><Video className="h-4 w-4 text-muted-foreground" />{t("posiciones.cw.obedeceTitulo")}</span>
          <span className="mt-1 block text-xs text-muted-foreground">{t(q.data.activo ? "posiciones.cw.obedeceSi" : "posiciones.cw.obedeceNo")}</span>
        </span>
        <Switch checked={q.data.activo} disabled={!q.data.puede || cambiar.isPending} aria-label={t("posiciones.cw.obedeceTitulo")}
          onCheckedChange={(v) => {
            if (v && !window.confirm(t("posiciones.cw.obedeceConfirmar"))) return;
            cambiar.mutate(v, {
              onSuccess: () => toast({ title: t(v ? "posiciones.cw.obedecePrendido" : "posiciones.cw.obedeceApagado") }),
              onError: (e) => toast({ title: t("posiciones.cw.noSeGuardo"), description: (e as Error).message, variant: "destructive" }),
            });
          }} />
      </label>
    </section>
  );
}
