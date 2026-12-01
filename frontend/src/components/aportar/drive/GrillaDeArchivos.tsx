import type * as React from "react";
import { type ReactNode, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Check, Download, File as IconoArchivo, Film, Folder, FolderInput, Image as IconoImagen, Inbox, MoreVertical, Pencil, Play,
  RotateCcw, Star, Trash2,
} from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useLanguage } from "@/hooks/useLanguage";
import { tamano } from "@/lib/drive/formato";
import { esImagen, esVideo, type HijoDeCarpeta, invocarAporte } from "@/lib/aportar/api";
import { cn } from "@/lib/utils";

// LA CUADRÍCULA DEL LINK DE LA CREADORA, como Google Drive (30/11/2026):
// carpetas con portada y cuántos tienen, archivos con miniatura grande o en
// lista, estrella, casilla para elegir varios (en el teléfono, dejar presionado)
// y el ⋯ de cada uno. docs/link-creadora-drive.md.

export type Vista = "cuadricula" | "lista";

export interface AccionesDeArchivo {
  abrir: (h: HijoDeCarpeta) => void;
  bajar?: (h: HijoDeCarpeta) => void;
  renombrar?: (h: HijoDeCarpeta) => void;
  mover?: (h: HijoDeCarpeta) => void;
  favorito?: (h: HijoDeCarpeta) => void;
  borrar?: (h: HijoDeCarpeta) => void;
  restaurar?: (h: HijoDeCarpeta) => void;
}

/** Las miniaturas (y portadas de carpetas) de lo que se ve, firmadas por la edge. */
export function useMiniaturasDelLink(token: string, ids: string[]) {
  const clave = ids.join(",");
  return useQuery<Record<string, string>>({
    queryKey: ["aportar-minis-arbol", token, clave],
    enabled: ids.length > 0,
    staleTime: 5 * 60_000,
    queryFn: async () => (await invocarAporte<{ urls: Record<string, string> }>(token, "miniaturas", { ids: ids.slice(0, 200) })).urls ?? {},
  });
}

function IconoDe({ h, className }: { h: HijoDeCarpeta; className?: string }) {
  if (h.tipo === "carpeta") return h.del_equipo ? <Inbox className={className} /> : <Folder className={className} />;
  if (esVideo(h)) return <Film className={className} />;
  if (esImagen(h)) return <IconoImagen className={className} />;
  return <IconoArchivo className={className} />;
}

/** Tipo de dato del arrastre interno (mover), distinto de los archivos que se suben. */
export const TIPO_MOVER = "application/x-maven-mover";

export function GrillaDeArchivos({
  token, hijos, vista, elegidos, onElegir, acciones, nombreDe, vacio, modoElegir = false, onSoltarEn,
}: {
  /** «Elegir» encendido arriba: se ven todas las casillas y tocar elige (01/12/2026). */
  modoElegir?: boolean;
  /** Arrastrar archivos/carpetas encima de una carpeta los mueve ahí. Sin esto no se arrastra. */
  onSoltarEn?: (ids: string[], carpetaId: string) => void;
  token: string;
  hijos: HijoDeCarpeta[];
  vista: Vista;
  elegidos: Set<string>;
  onElegir: (id: string, sumar: boolean) => void;
  acciones: AccionesDeArchivo;
  /** Cómo se llama una carpeta en pantalla (los días: «Hoy», «Ayer», «lun 24 nov»). */
  nombreDe: (h: HijoDeCarpeta) => string;
  vacio: ReactNode;
}) {
  const { t, language } = useLanguage();
  const ids = useMemo(() => {
    const r: string[] = [];
    for (const h of hijos) {
      if (h.tipo === "archivo" && h.estado === "listo" && (esImagen(h) || esVideo(h))) r.push(h.id);
      if (h.tipo === "carpeta" && h.portada) r.push(h.portada);
    }
    return r;
  }, [hijos]);
  const minis = useMiniaturasDelLink(token, ids);
  const eligiendo = elegidos.size > 0 || modoElegir;
  const presion = useRef<number | null>(null);
  // Carpeta sobre la que se está arrastrando algo (se resalta).
  const [sobre, setSobre] = useState<string | null>(null);

  if (hijos.length === 0) return <>{vacio}</>;

  const fecha = (iso: string) => new Date(iso).toLocaleDateString(language === "es" ? "es-CO" : "en-US", { day: "numeric", month: "short" });

  // En el teléfono: dejar presionado elige (como Drive); con algo elegido, tocar suma.
  const tactil = (h: HijoDeCarpeta) => ({
    onTouchStart: () => { presion.current = window.setTimeout(() => { presion.current = null; onElegir(h.id, true); navigator.vibrate?.(15); }, 450); },
    onTouchEnd: () => { if (presion.current) { window.clearTimeout(presion.current); presion.current = null; } },
    onTouchMove: () => { if (presion.current) { window.clearTimeout(presion.current); presion.current = null; } },
  });
  const tocar = (h: HijoDeCarpeta, e: React.MouseEvent) => {
    if (eligiendo || e.shiftKey || e.metaKey || e.ctrlKey) { onElegir(h.id, true); return; }
    acciones.abrir(h);
  };

  const menu = (h: HijoDeCarpeta) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" onClick={(e) => e.stopPropagation()} aria-label={t("drive.link.acciones", { n: h.nombre })}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition hover:bg-foreground/10 hover:text-foreground">
          <MoreVertical className="h-4 w-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
        {acciones.restaurar ? (
          <DropdownMenuItem onClick={() => acciones.restaurar!(h)}><RotateCcw className="mr-2 h-4 w-4" />{t("drive.link.restaurar")}</DropdownMenuItem>
        ) : (
          <>
            <DropdownMenuItem onClick={() => acciones.abrir(h)}>{h.tipo === "carpeta" ? <Folder className="mr-2 h-4 w-4" /> : <Play className="mr-2 h-4 w-4" />}{t("drive.link.abrir")}</DropdownMenuItem>
            {acciones.bajar && <DropdownMenuItem onClick={() => acciones.bajar!(h)}><Download className="mr-2 h-4 w-4" />{t("drive.link.bajar")}</DropdownMenuItem>}
            {acciones.favorito && !h.del_equipo && (
              <DropdownMenuItem onClick={() => acciones.favorito!(h)}><Star className="mr-2 h-4 w-4" />{t(h.favorito ? "drive.link.quitarFavorito" : "drive.link.favorito")}</DropdownMenuItem>
            )}
            {acciones.renombrar && !h.del_equipo && <DropdownMenuItem onClick={() => acciones.renombrar!(h)}><Pencil className="mr-2 h-4 w-4" />{t("drive.link.renombrar")}</DropdownMenuItem>}
            {acciones.mover && !h.del_equipo && <DropdownMenuItem onClick={() => acciones.mover!(h)}><FolderInput className="mr-2 h-4 w-4" />{t("drive.link.mover")}</DropdownMenuItem>}
            {acciones.borrar && !h.del_equipo && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => acciones.borrar!(h)}><Trash2 className="mr-2 h-4 w-4" />{t("drive.link.aPapelera")}</DropdownMenuItem>
              </>
            )}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  // ARRASTRAR PARA MOVER, como Drive (pedido de las creadoras, 01/12/2026): se
  // arrastra un archivo (o todos los elegidos, si es uno de ellos) y se suelta en
  // una carpeta. Va con su propio tipo de dato para no confundirse con subir.
  const arrastre = (h: HijoDeCarpeta) => (!onSoltarEn || h.del_equipo ? {} : {
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      const ids = elegidos.has(h.id) ? [...elegidos] : [h.id];
      e.dataTransfer.setData(TIPO_MOVER, JSON.stringify(ids));
      e.dataTransfer.effectAllowed = "move";
    },
  });
  const destino = (h: HijoDeCarpeta) => (!onSoltarEn || h.tipo !== "carpeta" || h.del_equipo ? {} : {
    onDragOver: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes(TIPO_MOVER)) return;
      e.preventDefault(); e.dataTransfer.dropEffect = "move";
      if (sobre !== h.id) setSobre(h.id);
    },
    onDragLeave: () => setSobre((x) => (x === h.id ? null : x)),
    onDrop: (e: React.DragEvent) => {
      const crudo = e.dataTransfer.getData(TIPO_MOVER);
      setSobre(null);
      if (!crudo) return;
      e.preventDefault(); e.stopPropagation();
      const ids = (JSON.parse(crudo) as string[]).filter((id) => id !== h.id);
      if (ids.length) onSoltarEn(ids, h.id);
    },
  });
  const resaltada = (h: HijoDeCarpeta) => sobre === h.id && "ring-2 ring-primary bg-primary/10";

  const casilla = (h: HijoDeCarpeta, encima = false) => (
    <button type="button" role="checkbox" aria-checked={elegidos.has(h.id)} aria-label={t("drive.link.elegir", { n: h.nombre })}
      onClick={(e) => { e.stopPropagation(); onElegir(h.id, true); }}
      className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition",
        elegidos.has(h.id) ? "border-primary bg-primary text-primary-foreground" : "border-foreground/40 bg-background/70 text-transparent",
        encima && !eligiendo && !elegidos.has(h.id) && "opacity-0 group-hover:opacity-100 max-sm:hidden")}>
      <Check className="h-3.5 w-3.5" strokeWidth={3} />
    </button>
  );

  const detalle = (h: HijoDeCarpeta) => h.tipo === "carpeta"
    ? t("drive.link.cuantos", { n: h.hijos ?? 0 })
    : h.estado !== "listo" ? t("drive.link.procesando") : `${h.size != null ? tamano(h.size) : ""} · ${fecha(h.created_at)}`;

  if (vista === "lista") {
    return (
      <ul className="tarjeta-ficha divide-y divide-border/40 overflow-hidden">
        {hijos.map((h) => {
          const mini = h.tipo === "carpeta" ? (h.portada ? minis.data?.[h.portada] : undefined) : minis.data?.[h.id];
          return (
            <li key={h.id} className={cn("group flex items-center gap-3 px-3 py-2.5 transition", elegidos.has(h.id) ? "bg-primary/10" : "hover:bg-foreground/[0.04]", resaltada(h))}
              {...tactil(h)} {...arrastre(h)} {...destino(h)}>
              {casilla(h, true)}
              <button type="button" onClick={(e) => tocar(h, e)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                <span className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-control bg-foreground/[0.06] text-muted-foreground">
                  {mini ? <img src={mini} alt="" loading="lazy" className="h-full w-full object-cover" /> : <IconoDe h={h} className="h-5 w-5" />}
                  {h.tipo === "archivo" && esVideo(h) && mini && <Play className="absolute h-4 w-4 fill-background text-background drop-shadow" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 truncate text-sm font-medium text-foreground">
                    <span className="truncate">{nombreDe(h)}</span>
                    {h.favorito && <Star className="h-3.5 w-3.5 shrink-0 fill-warning text-warning" />}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">{detalle(h)}</span>
                </span>
              </button>
              {menu(h)}
            </li>
          );
        })}
      </ul>
    );
  }

  const carpetas = hijos.filter((h) => h.tipo === "carpeta");
  const archivos = hijos.filter((h) => h.tipo !== "carpeta");
  return (
    <div className="flex flex-col gap-5">
      {carpetas.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {carpetas.map((h) => {
            const mini = h.portada ? minis.data?.[h.portada] : undefined;
            return (
              <div key={h.id} {...tactil(h)} {...arrastre(h)} {...destino(h)}
                className={cn("tarjeta-ficha group overflow-hidden transition", elegidos.has(h.id) ? "ring-2 ring-primary/60" : "hover:ring-1 hover:ring-primary/30",
                  h.del_equipo && "ring-1 ring-primary/30", resaltada(h))}>
                <button type="button" onClick={(e) => tocar(h, e)} className="block w-full text-left">
                  <span className="relative flex aspect-[4/3] items-center justify-center overflow-hidden bg-foreground/[0.05] text-muted-foreground">
                    {mini ? <img src={mini} alt="" loading="lazy" className="h-full w-full object-cover" /> : <IconoDe h={h} className="h-10 w-10 opacity-70" />}
                    <span className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/55 to-transparent" />
                    <span className="absolute bottom-2 left-2 flex items-center gap-1 rounded-full bg-black/45 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur">
                      <IconoDe h={h} className="h-3 w-3" />{t("drive.link.cuantos", { n: h.hijos ?? 0 })}
                    </span>
                  </span>
                </button>
                <div className="flex items-center gap-1 py-1.5 pl-3 pr-1">
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">{nombreDe(h)}</span>
                  {h.favorito && <Star className="h-3.5 w-3.5 shrink-0 fill-warning text-warning" />}
                  {menu(h)}
                </div>
                <span className="absolute left-2 top-2">{casilla(h, true)}</span>
              </div>
            );
          })}
        </div>
      )}
      {archivos.length > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4 xl:grid-cols-5">
          {archivos.map((h) => {
            const mini = minis.data?.[h.id];
            return (
              <div key={h.id} {...tactil(h)} {...arrastre(h)}
                className={cn("tarjeta-ficha group overflow-hidden transition", elegidos.has(h.id) ? "ring-2 ring-primary/60" : "hover:ring-1 hover:ring-primary/30")}>
                <button type="button" onClick={(e) => tocar(h, e)} className="block w-full text-left">
                  <span className="relative flex aspect-square items-center justify-center overflow-hidden bg-foreground/[0.05] text-muted-foreground">
                    {mini ? <img src={mini} alt="" loading="lazy" className="h-full w-full object-cover" /> : <IconoDe h={h} className="h-9 w-9 opacity-60" />}
                    {esVideo(h) && (
                      <span className="absolute flex h-10 w-10 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur">
                        <Play className="h-5 w-5 fill-white" />
                      </span>
                    )}
                    {h.estado !== "listo" && (
                      <span className="absolute inset-x-2 bottom-2 rounded-full bg-black/55 px-2 py-0.5 text-center text-[10px] text-white">{t("drive.link.procesando")}</span>
                    )}
                  </span>
                </button>
                <div className="flex items-center gap-1 py-1 pl-2.5 pr-1">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-medium text-foreground">{h.nombre}</span>
                    <span className="block truncate text-[10px] text-muted-foreground">{detalle(h)}</span>
                  </span>
                  {h.favorito && <Star className="h-3.5 w-3.5 shrink-0 fill-warning text-warning" />}
                  {menu(h)}
                </div>
                <span className="absolute left-2 top-2">{casilla(h, true)}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
