import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, MoreVertical, Plus, Tag } from "lucide-react";
import { toast } from "sonner";
import { DropdownMenu, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/hooks/useLanguage";
import {
  arbolDeEtiquetas, ramaDe, repartirEnColumna, useBorrarEtiqueta, useEtiquetas,
  type EtiquetaDeCorreo, type NodoEtiqueta,
} from "@/hooks/useEtiquetasCorreo";
import EtiquetaMenu from "./EtiquetaMenu";
import EtiquetaFormDialog from "./EtiquetaFormDialog";
import ColorPersonalizadoDialog from "./ColorPersonalizadoDialog";
import { mensajeAmigable } from "@/lib/mensajeAmigable";

const PLEGADAS_KEY = "maven.correo.etiquetasPlegadas";

const leerPlegadas = (): Set<string> => {
  try {
    const v = JSON.parse(localStorage.getItem(PLEGADAS_KEY) ?? "[]");
    return new Set(Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
  } catch {
    return new Set();
  }
};

type Dialogo =
  | { tipo: "nueva"; madre: string | null }
  | { tipo: "editar"; etiqueta: EtiquetaDeCorreo }
  | { tipo: "color"; etiqueta: EtiquetaDeCorreo; ruta: string }
  | { tipo: "eliminar"; etiqueta: EtiquetaDeCorreo; ruta: string; hijas: number };

/** La sección «Etiquetas» de la columna del correo, como la de Gmail: el
 *  árbol de subetiquetas con su flecha para plegar y el ⋮ de cada una. Qué se
 *  ve lo decide `repartirEnColumna`; lo oculto no se dibuja. */
export default function EtiquetasColumna({
  abierta, etiquetaVista, onAbrir, noLeidos, soltar,
}: {
  /** La columna desplegada (con nombres) o plegada (solo iconos). */
  abierta: boolean;
  etiquetaVista: string | null;
  onAbrir: (id: string | null) => void;
  noLeidos: Map<string, number> | undefined;
  /** Se están arrastrando correos: soltarlos sobre una etiqueta es «Mover a»
   *  esa etiqueta (ponerla y sacarlos de la bandeja), como en Gmail. */
  soltar?: { activo: boolean; onSoltar: (id: string, ruta: string) => void };
}) {
  const { t } = useLanguage();
  const etiquetas = useEtiquetas();
  const borrar = useBorrarEtiqueta();
  const [dialogo, setDialogo] = useState<Dialogo | null>(null);
  const [plegadas, setPlegadas] = useState(leerPlegadas);

  const plegar = (id: string) => {
    setPlegadas((antes) => {
      const nuevas = new Set(antes);
      if (nuevas.has(id)) nuevas.delete(id);
      else nuevas.add(id);
      try { localStorage.setItem(PLEGADAS_KEY, JSON.stringify([...nuevas])); } catch { /* sin storage igual se pliega */ }
      return nuevas;
    });
  };

  const todas = etiquetas.data ?? [];
  const nodos = useMemo(() => arbolDeEtiquetas(etiquetas.data ?? []), [etiquetas.data]);

  // Lo oculto NO se dibuja: sin «Más» al pie (Jhon, 28/09: «quitame ese
  // submenú»). Una etiqueta oculta se vuelve a mostrar desde «Administrar
  // etiquetas» (en los menús Etiquetar y Mover a).
  const { arriba } = useMemo(
    () => repartirEnColumna(nodos, { noLeidos, etiquetaVista, plegadas }),
    [nodos, noLeidos, etiquetaVista, plegadas],
  );

  const pedirEliminar = (n: NodoEtiqueta) => setDialogo({
    tipo: "eliminar", etiqueta: n.etiqueta, ruta: n.ruta,
    hijas: ramaDe(n.etiqueta.id, todas).size - 1,
  });

  const eliminar = (e: EtiquetaDeCorreo) => {
    const rama = ramaDe(e.id, todas);
    borrar.mutate(e.id, {
      onSuccess: () => {
        if (etiquetaVista && rama.has(etiquetaVista)) onAbrir(null);
        toast.success(t("mail.labels.deleted"), { description: t("mail.labels.deletedHelp") });
      },
      onError: (err) => toast.error(mensajeAmigable(err)),
    });
  };

  const fila = (n: NodoEtiqueta) => (
    <FilaEtiqueta
      key={n.etiqueta.id}
      nodo={n}
      abierta={abierta}
      activa={etiquetaVista === n.etiqueta.id}
      sinLeer={noLeidos?.get(n.etiqueta.id) ?? 0}
      plegada={plegadas.has(n.etiqueta.id)}
      onPlegar={() => plegar(n.etiqueta.id)}
      onAbrir={() => onAbrir(etiquetaVista === n.etiqueta.id ? null : n.etiqueta.id)}
      onColorPersonalizado={() => setDialogo({ tipo: "color", etiqueta: n.etiqueta, ruta: n.ruta })}
      onModificar={() => setDialogo({ tipo: "editar", etiqueta: n.etiqueta })}
      onEliminar={() => pedirEliminar(n)}
      onSubetiqueta={() => setDialogo({ tipo: "nueva", madre: n.etiqueta.id })}
      // La etiqueta que se está mirando no recibe: ya están ahí.
      onSoltar={soltar?.activo && etiquetaVista !== n.etiqueta.id
        ? () => soltar.onSoltar(n.etiqueta.id, n.ruta)
        : undefined}
    />
  );

  return (
    <>
      {abierta ? (
        <p className="flex items-center justify-between px-3 pb-1.5 pt-4 text-xs font-medium text-muted-foreground">
          {t("mail.labels")}
          <button
            type="button"
            aria-label={t("mail.labels.new")}
            title={t("mail.labels.new")}
            onClick={() => setDialogo({ tipo: "nueva", madre: null })}
            className="rounded-full p-0.5 transition-colors hover:bg-muted hover:text-foreground"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </p>
      ) : (
        todas.length > 0 && <div className="mx-3 my-2 border-t border-border/60" aria-hidden />
      )}

      {arriba.map(fila)}

      {dialogo?.tipo === "nueva" && (
        <EtiquetaFormDialog madreInicial={dialogo.madre} onCerrar={() => setDialogo(null)} />
      )}
      {dialogo?.tipo === "editar" && (
        <EtiquetaFormDialog etiqueta={dialogo.etiqueta} onCerrar={() => setDialogo(null)} />
      )}
      {dialogo?.tipo === "color" && (
        <ColorPersonalizadoDialog
          etiqueta={dialogo.etiqueta}
          ruta={dialogo.ruta}
          onCerrar={() => setDialogo(null)}
        />
      )}
      <AlertDialog
        open={dialogo?.tipo === "eliminar"}
        onOpenChange={(v) => !v && setDialogo(null)}
      >
        {dialogo?.tipo === "eliminar" && (
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("mail.labels.remove.title")}</AlertDialogTitle>
              <AlertDialogDescription>
                {t("mail.labels.remove.body", { name: dialogo.ruta })}
                {dialogo.hijas > 0 && (
                  <> {t("mail.labels.remove.withSublabels", { n: dialogo.hijas })}</>
                )}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("mail.labels.cancel")}</AlertDialogCancel>
              <AlertDialogAction onClick={() => eliminar(dialogo.etiqueta)}>
                {t("mail.labels.remove.confirm")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        )}
      </AlertDialog>
    </>
  );
}

function FilaEtiqueta({
  nodo, abierta, activa, sinLeer, plegada, onPlegar, onAbrir,
  onColorPersonalizado, onModificar, onEliminar, onSubetiqueta, onSoltar,
}: {
  nodo: NodoEtiqueta;
  abierta: boolean;
  activa: boolean;
  sinLeer: number;
  plegada: boolean;
  onPlegar: () => void;
  onAbrir: () => void;
  onColorPersonalizado: () => void;
  onModificar: () => void;
  onEliminar: () => void;
  onSubetiqueta: () => void;
  /** Presente = hay correos arrastrándose y esta etiqueta los recibe. */
  onSoltar?: () => void;
}) {
  const { t } = useLanguage();
  const [menuAbierto, setMenuAbierto] = useState(false);
  // El correo arrastrado está ENCIMA: se resalta para que se vea dónde cae.
  const [sobre, setSobre] = useState(false);
  const e = nodo.etiqueta;
  const nombre = e.nombre;
  const sangria = abierta ? nodo.nivel * 14 : 0;
  const conFlecha = abierta && nodo.tieneHijas;

  return (
    // ⚠️ Un div y no un botón: adentro van TRES botones (plegar, abrir y ⋮), y
    // un botón dentro de otro es HTML inválido que el navegador desarma.
    <div
      data-soltable={onSoltar ? "" : undefined}
      onDragOver={onSoltar ? (ev) => {
        ev.preventDefault();
        if (ev.dataTransfer) ev.dataTransfer.dropEffect = "move";
        if (!sobre) setSobre(true);
      } : undefined}
      onDragLeave={onSoltar ? (ev) => {
        if (!ev.currentTarget.contains(ev.relatedTarget as Node | null)) setSobre(false);
      } : undefined}
      onDrop={onSoltar ? (ev) => {
        ev.preventDefault();
        setSobre(false);
        onSoltar();
      } : undefined}
      className={cn(
        // La misma píldora de 36 px que las carpetas de arriba.
        "group relative flex h-9 w-full items-center rounded-full text-sm transition-colors",
        onSoltar && sobre && "bg-primary/15 text-foreground ring-2 ring-primary/60",
        activa
          ? "bg-primary/12 font-medium text-foreground"
          : sinLeer > 0
            ? "font-semibold text-foreground hover:bg-foreground/[0.05]"
            : "text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground",
      )}
    >
      {conFlecha && (
        <button
          type="button"
          onClick={onPlegar}
          aria-expanded={!plegada}
          aria-label={t(plegada ? "mail.labels.expand" : "mail.labels.collapse", { name: e.nombre })}
          className="absolute top-1/2 z-10 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
          style={{ left: sangria - 2 }}
        >
          {plegada ? <ChevronRight className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
        </button>
      )}
      <button
        type="button"
        onClick={onAbrir}
        title={abierta ? undefined : nodo.ruta}
        aria-label={nodo.ruta}
        aria-current={activa ? "page" : undefined}
        className={cn(
          "flex h-full min-w-0 flex-1 items-center gap-2.5 text-left",
          abierta ? "pr-1" : "justify-center px-0",
        )}
        style={abierta ? { paddingLeft: 12 + sangria } : undefined}
      >
        {/* Icono de ETIQUETA relleno de su color, como en Gmail. Sin color, el
            contorno gris: se distingue de «tiene color gris». */}
        <span className="relative shrink-0">
          <Tag
            className={cn("h-4 w-4", !e.color && "text-muted-foreground")}
            style={e.color ? { color: e.color.fondo, fill: e.color.fondo } : undefined}
          />
          {!abierta && sinLeer > 0 && (
            <span className="absolute -right-2 -top-1.5 min-w-[15px] rounded-full bg-primary px-1 text-[9px] font-bold leading-[15px] text-primary-foreground">
              {sinLeer > 9 ? "9+" : sinLeer}
            </span>
          )}
        </span>
        {abierta && <span className="truncate">{nombre}</span>}
      </button>

      {abierta && (
        <div className="relative mr-3 flex h-6 w-7 shrink-0 items-center justify-end">
          {/* El número y el ⋮ comparten lugar: al pasar el mouse (o con el
              menú abierto) el ⋮ reemplaza al número, como en Gmail. */}
          {sinLeer > 0 && (
            <span
              className={cn(
                "min-w-[1.25rem] rounded-full px-1.5 text-center text-[11px] font-semibold tabular-nums leading-5 group-hover:hidden",
                activa ? "bg-primary text-primary-foreground" : "bg-primary/15 text-primary",
                menuAbierto && "hidden",
              )}
            >
              {sinLeer > 99 ? "99+" : sinLeer}
            </span>
          )}
          <DropdownMenu open={menuAbierto} onOpenChange={setMenuAbierto}>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={t("mail.labels.options", { name: nodo.ruta })}
                className={cn(
                  "absolute inset-0 flex items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground focus-visible:opacity-100",
                  menuAbierto ? "opacity-100" : "opacity-0 group-hover:opacity-100",
                )}
              >
                <MoreVertical className="h-4 w-4" />
              </button>
            </DropdownMenuTrigger>
            <EtiquetaMenu
              etiqueta={e}
              onColorPersonalizado={onColorPersonalizado}
              onModificar={onModificar}
              onEliminar={onEliminar}
              onSubetiqueta={onSubetiqueta}
            />
          </DropdownMenu>
        </div>
      )}
    </div>
  );
}
