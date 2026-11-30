import { useState } from "react";
import { Layers, Loader2, Plus, Trash2 } from "lucide-react";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { CAMPO_AJUSTE, CargandoAjuste, FalloAjuste, PanelLista, SELECTOR_AJUSTE, TarjetaAjuste, TituloTramo } from "@/components/ajustes/PiezasAjustes";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/hooks/useLanguage";
import {
  type AreaEmpresa, type PuestoArea,
  useAreasEmpresa, useBorrarArea, useGuardarArea, useGuardarAreaPuesto,
} from "@/hooks/useAreasEmpresa";

// LAS ÁREAS DE LA EMPRESA (Alvaro, 28/11/2026): cada empresa crea las suyas
// («Chat», «Ventas»…) y cada posición elige a cuál pertenece. Sirven para
// filtrar Argos → Shift. La lista empieza vacía en cada empresa: nada viene
// escrito para una en particular. Cambian: dueño, quien configura la empresa y RR. HH.

const CAMPO = `${CAMPO_AJUSTE} min-w-[8rem] flex-1`;

function FilaArea({ x, editable }: { x: AreaEmpresa | null; editable: boolean }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const guardar = useGuardarArea();
  const borrar = useBorrarArea();
  const [nombre, setNombre] = useState(x?.nombre ?? "");
  const cambiado = !x || nombre.trim() !== x.nombre;
  const valido = nombre.trim().length > 0;
  const fallo = (e: unknown) => toast({ title: t("hr.areas.noSeGuardo"), description: mensajeAmigable(e), variant: "destructive" });
  const enviar = () => guardar.mutate({ id: x?.id ?? null, nombre }, {
    onSuccess: () => { toast({ title: t("hr.areas.guardada") }); if (!x) setNombre(""); },
    onError: fallo,
  });

  if (!editable && x) {
    return (
      <li className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
        <span className="font-medium text-foreground">{x.nombre}</span>
        <span className="text-xs text-muted-foreground">{t("hr.areas.uso", { n: x.puestos })}</span>
      </li>
    );
  }
  const contenidoBoton = guardar.isPending
    ? <Loader2 className="h-4 w-4 animate-spin" />
    : x ? <>{t("hr.turnosEmp.guardar")}</> : <><Plus className="mr-1 h-4 w-4" />{t("hr.turnosEmp.agregar")}</>;
  return (
    <li className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm">
      <input className={CAMPO} value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={40}
        placeholder={t("hr.areas.nombre")} aria-label={t("hr.areas.nombre")}
        onKeyDown={(e) => { if (e.key === "Enter" && cambiado && valido) enviar(); }} />
      {x && <span className="text-[11px] text-muted-foreground">{t("hr.areas.uso", { n: x.puestos })}</span>}
      <Button size="sm" className="ml-auto h-9 rounded-full px-4" disabled={!cambiado || !valido || guardar.isPending} onClick={enviar}>
        {contenidoBoton}
      </Button>
      {x && (
        <Button size="sm" variant="ghost" className="h-9 w-9 rounded-full p-0 text-muted-foreground hover:text-destructive"
          disabled={borrar.isPending} aria-label={t("hr.areas.borrarDe", { a: x.nombre })}
          onClick={() => { if (window.confirm(t("hr.areas.confirmarBorrar", { a: x.nombre }))) borrar.mutate(x.id, { onError: fallo }); }}>
          {borrar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
        </Button>
      )}
    </li>
  );
}

function FilaPuesto({ p, areas, editable }: { p: PuestoArea; areas: AreaEmpresa[]; editable: boolean }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const guardar = useGuardarAreaPuesto();
  const actual = areas.find((a) => a.id === p.area_id) ?? null;
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
      <span className="min-w-0">
        <span className="block truncate font-medium text-foreground">{p.nombre}</span>
        <span className="block text-[11px] text-muted-foreground">{t("hr.turnosEmp.personas", { n: p.personas })}</span>
      </span>
      {editable ? (
        <select
          className={`${SELECTOR_AJUSTE} shrink-0`}
          value={p.area_id ?? ""}
          disabled={guardar.isPending}
          aria-label={t("hr.areas.areaDe", { p: p.nombre })}
          onChange={(e) => guardar.mutate({ posicion: p.id, area: e.target.value || null }, {
            onError: (err) => toast({ title: t("hr.areas.noSeGuardo"), description: mensajeAmigable(err), variant: "destructive" }),
          })}
        >
          <option value="">{t("hr.areas.sinArea")}</option>
          {areas.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
        </select>
      ) : (
        <span className="shrink-0 text-xs text-muted-foreground">{actual?.nombre ?? t("hr.areas.sinArea")}</span>
      )}
    </li>
  );
}

export function AreasEmpresa() {
  const { t } = useLanguage();
  const q = useAreasEmpresa();
  return (
    <TarjetaAjuste icono={<Layers />} titulo={t("hr.areas.titulo")} sub={t("hr.areas.sub")}>
      {q.isLoading ? (
        <CargandoAjuste />
      ) : q.isError || !q.data ? (
        <FalloAjuste texto={t("hr.areas.error")} boton={t("hr.casos.reintentar")} onReintentar={() => void q.refetch()} />
      ) : (
        <>
          <PanelLista>
            {q.data.areas.length === 0 && !q.data.puede_editar && (
              <li className="px-4 py-3 text-sm text-muted-foreground">{t("hr.areas.vacia")}</li>
            )}
            {q.data.areas.map((x) => <FilaArea key={`${x.id}-${x.nombre}`} x={x} editable={q.data!.puede_editar} />)}
            {q.data.puede_editar && <FilaArea x={null} editable />}
          </PanelLista>
          {q.data.areas.length > 0 && q.data.puestos.length > 0 && (
            <>
              <TituloTramo>{t("hr.areas.porPuesto")}</TituloTramo>
              <PanelLista>
                {q.data.puestos.map((p) => <FilaPuesto key={p.id} p={p} areas={q.data!.areas} editable={q.data!.puede_editar} />)}
              </PanelLista>
            </>
          )}
        </>
      )}
    </TarjetaAjuste>
  );
}

/** En la ficha de una Posición (30/11/2026): solo el selector de su área. */
export function AreaDelPuesto({ posicion }: { posicion: string }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const q = useAreasEmpresa();
  const guardar = useGuardarAreaPuesto();
  const p = q.data?.puestos.find((x) => x.id === posicion);
  if (!q.data || !p) return null;
  const actual = q.data.areas.find((a) => a.id === p.area_id) ?? null;
  if (!q.data.puede_editar || q.data.areas.length === 0) return <p className="text-sm text-foreground">{actual?.nombre ?? t("hr.areas.sinArea")}</p>;
  return (
    <select className={`${SELECTOR_AJUSTE} w-full`} value={p.area_id ?? ""} disabled={guardar.isPending}
      aria-label={t("hr.areas.areaDe", { p: p.nombre })}
      onChange={(e) => guardar.mutate({ posicion: p.id, area: e.target.value || null }, {
        onError: (err) => toast({ title: t("hr.areas.noSeGuardo"), description: mensajeAmigable(err), variant: "destructive" }),
      })}>
      <option value="">{t("hr.areas.sinArea")}</option>
      {q.data.areas.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
    </select>
  );
}
