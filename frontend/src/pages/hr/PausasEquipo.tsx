import { useMemo, useState } from "react";
import { Coffee, Loader2, Lock, Search } from "lucide-react";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { CAMPO_AJUSTE, CAMPO_NUMERO, CargandoAjuste, FalloAjuste, SELECTOR_AJUSTE } from "@/components/ajustes/PiezasAjustes";
import { useLanguage } from "@/hooks/useLanguage";
import { useToast } from "@/hooks/use-toast";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { cn } from "@/lib/utils";
import { useAsignarPausasEquipo, useModalidades, usePausasEquipo, usePuedoCambiarPausasEquipo } from "@/hooks/usePausas";
import {
  COMO_SU_POSICION, type EleccionPausa, type FilaPausaEquipo, lunesDeLaSemana, pausaEfectiva, sePuedeElegir, seleccionValida,
} from "@/lib/pausasEquipo";

// PAUSAS DEL EQUIPO (Alvaro, 02/12/2026): «que RR. HH. decida quién tiene 1 hora y
// quién 30 minutos». Toda la empresa con su Posición, la pausa de esa Posición y la
// que le toca de verdad. Se eligen una o varias personas y se les pone una modalidad
// de la empresa, minutos propios o «Como su Posición». Solo el Dueño y quien tenga
// N:pausas.equipo; nadie cambia la suya (la base lo vuelve a revisar).
//
// El pago, la pantalla de pausa, el menú y Argos se calculan al momento con estos
// minutos: al cambiarlos, la semana (desde el lunes) se recalcula sola.

const POSICION = "__posicion__";
const PROPIOS = "__propios__";

export default function PausasEquipo() {
  const { t } = useLanguage();
  const puede = usePuedoCambiarPausasEquipo();
  return (
    <Page>
      <PageHeader icon={<Coffee className="h-5 w-5" />} title={t("hr.pausasEq.titulo")} subtitle={t("hr.pausasEq.sub")} />
      {puede.isLoading ? (
        <CargandoAjuste />
      ) : puede.data ? (
        <ListaPausasEquipo />
      ) : (
        <div className="mt-4 flex items-center gap-3 text-sm text-muted-foreground">
          <Lock className="h-4 w-4 shrink-0" />
          {t("hr.pausasEq.sinPermiso")}
        </div>
      )}
    </Page>
  );
}

function ListaPausasEquipo() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const lista = usePausasEquipo(true);
  const modalidades = useModalidades();
  const asignar = useAsignarPausasEquipo();
  const [busca, setBusca] = useState("");
  const [elegidos, setElegidos] = useState<Set<string>>(new Set());
  const [opcion, setOpcion] = useState<string>(POSICION);
  const [comida, setComida] = useState("60");
  const [bano, setBano] = useState("10");

  // Para elegir, solo las activas; para mostrar lo que ya tiene alguien, todas.
  const todasMods = useMemo(() => modalidades.data?.modalidades ?? [], [modalidades.data]);
  const mods = useMemo(() => todasMods.filter((m) => m.activa), [todasMods]);
  const filas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const todas = lista.data ?? [];
    return q ? todas.filter((f) => `${f.nombre} ${f.posicion ?? ""}`.toLowerCase().includes(q)) : todas;
  }, [lista.data, busca]);

  if (lista.isLoading) return <CargandoAjuste />;
  if (lista.isError || !lista.data) {
    return <FalloAjuste texto={t("hr.pausasEq.error")} boton={t("hr.casos.reintentar")} onReintentar={() => void lista.refetch()} />;
  }

  const elegibles = filas.filter(sePuedeElegir);
  const todosMarcados = elegibles.length > 0 && elegibles.every((f) => elegidos.has(f.user_id));
  const alternar = (id: string) => setElegidos((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const alternarTodos = () => setElegidos((s) => {
    const n = new Set(s);
    if (todosMarcados) elegibles.forEach((f) => n.delete(f.user_id)); else elegibles.forEach((f) => n.add(f.user_id));
    return n;
  });

  const eleccion: EleccionPausa | null = opcion === POSICION
    ? COMO_SU_POSICION
    : opcion === PROPIOS
      ? (/^\d{1,3}$/.test(comida) && /^\d{1,3}$/.test(bano) ? { modalidadId: null, comida: Number(comida), bano: Number(bano) } : null)
      : { modalidadId: opcion, comida: null, bano: null };

  const ids = seleccionValida(elegidos, lista.data);
  const aplicar = () => {
    if (!eleccion || ids.length === 0) return;
    asignar.mutate({ uids: ids, ...eleccion }, {
      onSuccess: () => {
        toast({ title: t("hr.pausasEq.listo", { n: ids.length }), description: t("hr.pausasEq.semana", { d: lunesDeLaSemana(new Date()).toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" }) }) });
        setElegidos(new Set());
      },
      onError: (e) => toast({ title: t("hr.pausasEq.noSeGuardo"), description: mensajeAmigable(e), variant: "destructive" }),
    });
  };

  return (
    <div className="mt-2 flex flex-col gap-4">
      {/* Lo que se aplica a los elegidos. */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border/40 pb-4">
        <span className="text-sm text-muted-foreground">{t("hr.pausasEq.elegidos", { n: ids.length })}</span>
        <select className={cn(SELECTOR_AJUSTE, "min-w-[12rem]")} value={opcion} onChange={(e) => setOpcion(e.target.value)} aria-label={t("hr.pausasEq.ponerles")}>
          <option value={POSICION}>{t("hr.pausasEq.comoPosicion")}</option>
          {mods.map((m) => <option key={m.id} value={m.id}>{m.nombre} · {t("hr.pausas.minutos", { a: m.comida_min, b: m.bano_min })}</option>)}
          <option value={PROPIOS}>{t("hr.pausasEq.propios")}</option>
        </select>
        {opcion === PROPIOS && (
          <>
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
              {t("hr.pausas.almuerzo")}
              <input className={`${CAMPO_NUMERO} w-16`} inputMode="numeric" value={comida} onChange={(e) => setComida(e.target.value.replace(/\D/g, ""))} />
            </label>
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
              {t("hr.pausas.bano")}
              <input className={`${CAMPO_NUMERO} w-16`} inputMode="numeric" value={bano} onChange={(e) => setBano(e.target.value.replace(/\D/g, ""))} />
            </label>
          </>
        )}
        <Button size="sm" className="h-9 rounded-full px-4" disabled={!eleccion || ids.length === 0 || asignar.isPending} onClick={aplicar}>
          {asignar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : t("hr.pausasEq.aplicar")}
        </Button>
        <div className="relative ml-auto w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input className={cn(CAMPO_AJUSTE, "w-full pl-9")} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={t("hr.pausasEq.buscar")} aria-label={t("hr.pausasEq.buscar")} />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">{t("hr.pausasEq.comoFunciona")}</p>

      <ul className="divide-y divide-border/40">
        <li className="flex items-center gap-3 px-1 py-2 text-xs text-muted-foreground">
          <Checkbox checked={todosMarcados} onCheckedChange={alternarTodos} aria-label={t("hr.pausasEq.todos")} disabled={elegibles.length === 0} />
          <span className="flex-1">{t("hr.pausasEq.persona")}</span>
          <span className="hidden w-44 sm:block">{t("hr.pausasEq.dePosicion")}</span>
          <span className="w-48 text-right sm:w-60">{t("hr.pausasEq.leToca")}</span>
        </li>
        {filas.map((f) => <FilaPersona key={f.user_id} f={f} marcado={elegidos.has(f.user_id)} onAlternar={() => alternar(f.user_id)} mods={todasMods} />)}
        {filas.length === 0 && <li className="px-1 py-6 text-center text-sm text-muted-foreground">{t("hr.pausasEq.nadie")}</li>}
      </ul>
    </div>
  );
}

function FilaPersona({ f, marcado, onAlternar, mods }: {
  f: FilaPausaEquipo; marcado: boolean; onAlternar: () => void;
  mods: { id: string; nombre: string; comida_min: number; bano_min: number }[];
}) {
  const { t } = useLanguage();
  const ef = pausaEfectiva(f, mods);
  const propia = !sePuedeElegir(f);
  // Lo que se ve es lo que dice la base (comida_min/bano_min); el espejo da el origen.
  const comida = f.comida_min ?? ef.comida;
  const bano = f.bano_min ?? ef.bano;
  return (
    <li className={cn("flex items-center gap-3 px-1 py-2.5 text-sm", marcado && "bg-primary/[0.04]")}>
      <Checkbox checked={marcado} onCheckedChange={onAlternar} disabled={propia} aria-label={f.nombre} />
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium text-foreground">{f.nombre}{propia && <span className="ml-2 text-xs font-normal text-muted-foreground">{t("hr.pausasEq.tuya")}</span>}</div>
        <div className="truncate text-xs text-muted-foreground">{f.posicion ?? t("hr.pausasEq.sinPosicion")}</div>
      </div>
      <div className="hidden w-44 truncate text-xs text-muted-foreground sm:block">
        {f.posicion_modalidad ?? t("hr.pausasEq.base")}
      </div>
      <div className="w-48 text-right sm:w-60">
        <div className="tabular-nums text-foreground">
          {comida === 0 && bano === 0 ? t("hr.pausasEq.sinPausa") : t("hr.pausasEq.comidaBano", { a: comida, b: bano })}
        </div>
        <div className={cn("text-xs", ef.origen === "persona" || ef.origen === "minutos" ? "text-primary" : "text-muted-foreground")}>
          {ef.origen === "persona"
            ? (ef.modalidad ? t("hr.pausasEq.origenPersona", { m: ef.modalidad }) : t("hr.pausasEq.origenPersonaSola"))
            : ef.origen === "minutos"
              ? t("hr.pausasEq.origenMinutos")
              : ef.origen === "posicion"
                ? t("hr.pausasEq.origenPosicion")
                : t("hr.pausasEq.origenBase")}
        </div>
      </div>
    </li>
  );
}
