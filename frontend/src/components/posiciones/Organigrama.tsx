import { useMemo, useState } from "react";
import { ChevronRight, FolderTree, Loader2, Pencil, Plus, Search, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/hooks/useLanguage";
import { cn } from "@/lib/utils";
import { CAMPO_AJUSTE, FalloAjuste } from "@/components/ajustes/PiezasAjustes";
import {
  enArbol, grupoYDebajo, useBorrarGrupo, useGrupoDePersona, useGuardarGrupo, useOrganigrama,
  type GrupoOrg, type Organigrama as Datos, type PersonaOrg,
} from "@/hooks/useOrganigrama";

// EL ORGANIGRAMA (Alvaro, 30/11/2026: «todo tiene que ser como BLU e Infloww»).
// Como «Manage employees» de las dos: a la izquierda el árbol de grupos (agregar,
// renombrar, meter adentro, borrar); a la derecha la gente del grupo elegido, con
// su Posición y el grupo donde está, que se cambia ahí mismo. «Su equipo» de cada
// jefe = la gente de los grupos que cuelgan del suyo.

const SIN_GRUPO = "__sin__";
const TODOS = "__todos__";

export function Organigrama() {
  const { t } = useLanguage();
  const q = useOrganigrama();
  const [elegido, setElegido] = useState<string>(TODOS);
  if (q.isError) return <FalloAjuste texto={t("posiciones.org.error")} boton={t("posiciones.reintentar")} onReintentar={() => void q.refetch()} />;
  if (!q.data) return <div className="h-64 animate-pulse rounded-card bg-muted/40" />;
  return (
    <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
      <ArbolDeGrupos datos={q.data} elegido={elegido} onElegir={setElegido} />
      <GenteDelGrupo datos={q.data} elegido={elegido} />
    </div>
  );
}

function ArbolDeGrupos({ datos, elegido, onElegir }: { datos: Datos; elegido: string; onElegir: (id: string) => void }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const guardar = useGuardarGrupo();
  const borrar = useBorrarGrupo();
  const [editando, setEditando] = useState<{ id: string | null; padre: string | null; nombre: string } | null>(null);
  const arbol = useMemo(() => enArbol(datos.grupos), [datos.grupos]);
  const cuantos = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of datos.personas) if (p.grupo_id) m.set(p.grupo_id, (m.get(p.grupo_id) ?? 0) + 1);
    return m;
  }, [datos.personas]);
  const sinGrupo = datos.personas.filter((p) => !p.grupo_id).length;
  const fallo = (e: unknown) => toast({ title: t("posiciones.org.noSeGuardo"), description: (e as Error).message, variant: "destructive" });
  const enviar = () => {
    if (!editando || !editando.nombre.trim()) return;
    guardar.mutate({ id: editando.id, nombre: editando.nombre, padre: editando.padre }, {
      onSuccess: () => setEditando(null), onError: fallo,
    });
  };

  // Se llaman como funciones (no <Fila/>): así el campo no se vuelve a montar al escribir.
  const fila = ({ id, nombre, n, nivel, grupo }: { id: string; nombre: string; n: number; nivel: number; grupo?: GrupoOrg }) => (
    <li key={id}>
      <div
        className={cn("group flex items-center gap-1.5 rounded-control py-1.5 pr-1.5 text-sm transition-colors",
          elegido === id ? "bg-foreground/10 text-foreground" : "text-foreground/85 hover:bg-foreground/[0.05]")}
        style={{ paddingLeft: 8 + nivel * 16 }}
      >
        <button type="button" className="flex min-w-0 flex-1 items-center gap-1.5 text-left" onClick={() => onElegir(id)}>
          {grupo ? <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /> : <Users className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
          <span className="truncate">{nombre}</span>
          <span className="ml-auto pl-2 text-xs tabular-nums text-muted-foreground">{n}</span>
        </button>
        {grupo && datos.puede_editar && (
          <span className="flex shrink-0 gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
            <button type="button" className="rounded p-1 text-muted-foreground hover:text-foreground" aria-label={t("posiciones.org.subgrupo", { g: grupo.nombre })}
              onClick={() => setEditando({ id: null, padre: grupo.id, nombre: "" })}><Plus className="h-3.5 w-3.5" /></button>
            <button type="button" className="rounded p-1 text-muted-foreground hover:text-foreground" aria-label={t("posiciones.org.renombrar", { g: grupo.nombre })}
              onClick={() => setEditando({ id: grupo.id, padre: grupo.padre_id, nombre: grupo.nombre })}><Pencil className="h-3.5 w-3.5" /></button>
            <button type="button" className="rounded p-1 text-muted-foreground hover:text-destructive" aria-label={t("posiciones.org.borrar", { g: grupo.nombre })}
              onClick={() => { if (window.confirm(t("posiciones.org.confirmarBorrar", { g: grupo.nombre }))) borrar.mutate(grupo.id, { onError: fallo, onSuccess: () => onElegir(TODOS) }); }}>
              <Trash2 className="h-3.5 w-3.5" /></button>
          </span>
        )}
      </div>
      {editando && editando.id === null && editando.padre === id && editor()}
    </li>
  );

  function editor() {
    if (!editando) return null;
    return (
      <div className="my-1 flex items-center gap-1.5 pl-6">
        <input autoFocus className={cn(CAMPO_AJUSTE, "min-w-0 flex-1")} maxLength={60} value={editando.nombre}
          placeholder={t("posiciones.org.nombre")} aria-label={t("posiciones.org.nombre")}
          onChange={(e) => setEditando({ ...editando, nombre: e.target.value })}
          onKeyDown={(e) => { if (e.key === "Enter") enviar(); if (e.key === "Escape") setEditando(null); }} />
        <select className={cn(CAMPO_AJUSTE, "w-32")} value={editando.padre ?? ""} aria-label={t("posiciones.org.dentroDe")}
          onChange={(e) => setEditando({ ...editando, padre: e.target.value || null })}>
          <option value="">{t("posiciones.org.arriba")}</option>
          {arbol.filter(({ g }) => !editando.id || !grupoYDebajo(datos.grupos, editando.id).has(g.id)).map(({ g, nivel }) => (
            <option key={g.id} value={g.id}>{"  ".repeat(nivel)}{g.nombre}</option>
          ))}
        </select>
        <Button size="sm" className="h-9 rounded-control" disabled={!editando.nombre.trim() || guardar.isPending} onClick={enviar}>
          {guardar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : t("posiciones.org.guardar")}
        </Button>
      </div>
    );
  }

  return (
    <section className="vidrio flex flex-col gap-2 p-3">
      <header className="flex items-center justify-between px-1 pb-1">
        <span className="flex items-center gap-2 text-sm font-semibold text-foreground"><FolderTree className="h-4 w-4 text-muted-foreground" />{t("posiciones.org.grupos")}</span>
        {datos.puede_editar && (
          <Button size="sm" variant="outline" className="h-8 rounded-full" onClick={() => setEditando({ id: null, padre: null, nombre: "" })}>
            <Plus className="mr-1 h-3.5 w-3.5" />{t("posiciones.org.nuevo")}
          </Button>
        )}
      </header>
      {editando && editando.id === null && editando.padre === null && editor()}
      <ul className="flex flex-col">
        {fila({ id: TODOS, nombre: t("posiciones.org.todos"), n: datos.personas.length, nivel: 0 })}
        {arbol.map(({ g, nivel }) => (
          editando?.id === g.id
            ? <li key={g.id}>{editor()}</li>
            : fila({ id: g.id, nombre: g.nombre, n: cuantos.get(g.id) ?? 0, nivel, grupo: g })
        ))}
        {fila({ id: SIN_GRUPO, nombre: t("posiciones.org.sinGrupo"), n: sinGrupo, nivel: 0 })}
      </ul>
      {datos.grupos.length === 0 && <p className="px-2 pb-2 text-xs text-muted-foreground">{t("posiciones.org.vacio")}</p>}
      <p className="border-t border-border/50 px-2 pt-2 text-[11px] leading-relaxed text-muted-foreground">{t("posiciones.org.regla")}</p>
    </section>
  );
}

function GenteDelGrupo({ datos, elegido }: { datos: Datos; elegido: string }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const mover = useGrupoDePersona();
  const [buscar, setBuscar] = useState("");
  const arbol = useMemo(() => enArbol(datos.grupos), [datos.grupos]);
  const nombreGrupo = (id: string | null) => datos.grupos.find((g) => g.id === id)?.nombre ?? t("posiciones.org.sinGrupo");
  const titulo = elegido === TODOS ? t("posiciones.org.todos") : elegido === SIN_GRUPO ? t("posiciones.org.sinGrupo") : nombreGrupo(elegido);

  const gente = useMemo(() => {
    const txt = buscar.trim().toLowerCase();
    let l: PersonaOrg[] = datos.personas;
    if (elegido === SIN_GRUPO) l = l.filter((p) => !p.grupo_id);
    else if (elegido !== TODOS) l = l.filter((p) => p.grupo_id === elegido);
    if (txt) l = l.filter((p) => (p.nombre ?? "").toLowerCase().includes(txt));
    return l;
  }, [datos.personas, elegido, buscar]);

  // Debajo de este grupo (para que el jefe vea a quién lleva).
  const debajo = useMemo(() => {
    if (elegido === TODOS || elegido === SIN_GRUPO) return 0;
    const ids = grupoYDebajo(datos.grupos, elegido);
    ids.delete(elegido);
    return datos.personas.filter((p) => p.grupo_id && ids.has(p.grupo_id)).length;
  }, [datos, elegido]);

  return (
    <section className="vidrio flex min-w-0 flex-col p-0">
      <header className="flex flex-wrap items-center gap-3 border-b border-border/50 px-4 py-3">
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold text-foreground">{titulo}</h3>
          <p className="text-xs text-muted-foreground">
            {t("posiciones.org.personas", { n: gente.length })}
            {debajo > 0 ? ` · ${t("posiciones.org.aCargo", { n: debajo })}` : ""}
          </p>
        </div>
        <label className="ml-auto flex items-center gap-2">
          <Search className="h-4 w-4 text-muted-foreground" />
          <input className={cn(CAMPO_AJUSTE, "w-48")} value={buscar} onChange={(e) => setBuscar(e.target.value)}
            placeholder={t("posiciones.org.buscar")} aria-label={t("posiciones.org.buscar")} />
        </label>
      </header>
      {gente.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground">{t("posiciones.org.nadie")}</p>
      ) : (
        <ul className="divide-y divide-border/40">
          {gente.map((p) => {
            const bloqueado = !datos.puede_editar || (p.id === datos.yo && !p.dueno) || (p.dueno && !datos.personas.find((x) => x.id === datos.yo)?.dueno);
            return (
              <li key={p.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-foreground/10 text-xs font-semibold text-foreground">
                  {p.avatar_url ? <img src={p.avatar_url} alt="" className="h-full w-full object-cover" /> : (p.nombre ?? "?").trim().charAt(0).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-foreground">{p.nombre ?? "—"}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {p.posiciones.length ? p.posiciones.join(" · ") : t("posiciones.org.sinPosicion")}
                  </span>
                </span>
                {bloqueado ? (
                  <span className="shrink-0 text-xs text-muted-foreground">{nombreGrupo(p.grupo_id)}</span>
                ) : (
                  <select
                    className={cn(CAMPO_AJUSTE, "w-44 shrink-0 px-2")}
                    value={p.grupo_id ?? ""}
                    disabled={mover.isPending}
                    aria-label={t("posiciones.org.grupoDe", { p: p.nombre ?? "" })}
                    onChange={(e) => mover.mutate({ persona: p.id, grupo: e.target.value || null }, {
                      onError: (err) => toast({ title: t("posiciones.org.noSeGuardo"), description: (err as Error).message, variant: "destructive" }),
                    })}
                  >
                    <option value="">{t("posiciones.org.sinGrupo")}</option>
                    {arbol.map(({ g, nivel }) => <option key={g.id} value={g.id}>{"  ".repeat(nivel)}{g.nombre}</option>)}
                  </select>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
