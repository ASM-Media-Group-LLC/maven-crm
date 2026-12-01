import type * as React from "react";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTheme } from "next-themes";
import {
  ArrowDownAZ, CheckSquare, ChevronRight, Clock, Download, FolderOpen, FolderPlus, FolderUp, HardDrive, Inbox, LayoutGrid, List, Loader2, Menu,
  Monitor, Moon, Plus, RotateCcw, Search, Share2, Star, Sun, Trash2, Upload, X, FolderInput,
} from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";
import { mandarAlNas } from "@/hooks/useDriveVarios";
import { tamano } from "@/lib/drive/formato";
import {
  type HijoDeCarpeta, hoyEnColombia, type InfoDelLink, invocarAporte, type Listado, queDiaEs, type Tanda,
} from "@/lib/aportar/api";
import { useSubidasDelLink } from "@/components/aportar/useSubidasDelLink";
import { CompartirCarpeta } from "@/components/aportar/CompartirCarpeta";
import { GrillaDeArchivos, type Vista } from "@/components/aportar/drive/GrillaDeArchivos";
import { VisorCompleto } from "@/components/aportar/drive/VisorCompleto";
import { TandasDeLaCarpeta } from "@/components/aportar/drive/TandasDeLaCarpeta";
import { PanelDeSubidas } from "@/components/aportar/drive/PanelDeSubidas";
import { cn } from "@/lib/utils";

// EL DRIVE DE LA CREADORA por su link personal (Alvaro, 30/11/2026: «la misma
// experiencia que se vive en Google Drive… lo importante es que ellas puedan
// ver y correr lo que ya subieron»). Diseño en docs/link-creadora-drive.md.
// Secciones a la izquierda (abajo en el teléfono), «+ Nuevo», arrastrar a
// cualquier parte, cuadrícula o lista, elegir varios, papelera de 30 días,
// notas y comentarios por tanda, y el visor a pantalla completa.

type Seccion = "mios" | "recientes" | "favoritos" | "equipo" | "compartido" | "papelera";
type Orden = "fecha" | "nombre" | "tamano";

const claveVista = (token: string) => `aportar:vista:${token}`;
const leer = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const guardar = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } };

function ordenar(hijos: HijoDeCarpeta[], orden: Orden): HijoDeCarpeta[] {
  if (orden === "fecha") return hijos; // la edge ya los manda como en Drive (días nuevos primero)
  const cmp = orden === "nombre"
    ? (a: HijoDeCarpeta, b: HijoDeCarpeta) => a.nombre.localeCompare(b.nombre, "es", { numeric: true, sensitivity: "base" })
    : (a: HijoDeCarpeta, b: HijoDeCarpeta) => (b.size ?? 0) - (a.size ?? 0);
  const equipo = hijos.filter((h) => h.del_equipo);
  const carpetas = hijos.filter((h) => h.tipo === "carpeta" && !h.del_equipo).sort(cmp);
  const archivos = hijos.filter((h) => h.tipo !== "carpeta").sort(cmp);
  return [...equipo, ...carpetas, ...archivos];
}

export function DriveDeLaCreadora({ token, info }: { token: string; info: InfoDelLink }) {
  const { t, language } = useLanguage();
  const qc = useQueryClient();
  const raiz = info.carpeta_id!;
  const delEquipo = info.del_equipo_id ?? null;
  const organizar = info.permisos?.organizar !== false;

  const [seccion, setSeccion] = useState<Seccion>("mios");
  const [carpetaId, setCarpetaId] = useState(raiz);
  const [vista, setVista] = useState<Vista>(() => (leer(claveVista(token)) as Vista) || "cuadricula");
  const [orden, setOrden] = useState<Orden>("fecha");
  const [texto, setTexto] = useState("");
  const [buscado, setBuscado] = useState("");
  const [elegidos, setElegidos] = useState<Set<string>>(new Set());
  const [visor, setVisor] = useState<{ lista: HijoDeCarpeta[]; i: number } | null>(null);
  const [nuevoAbierto, setNuevoAbierto] = useState(false);
  // «Elegir» visible (01/12/2026: las creadoras no encontraban cómo elegir varios;
  // la casilla solo salía al pasar el mouse o dejando presionado).
  const [modoElegir, setModoElegir] = useState(false);
  const [masAbierto, setMasAbierto] = useState(false);
  const [dialogo, setDialogo] = useState<null | { tipo: "carpeta" } | { tipo: "renombrar"; h: HijoDeCarpeta } | { tipo: "mover"; ids: string[] } | { tipo: "borrar"; ids: string[] }>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [arrastrando, setArrastrando] = useState(false);
  const [tanda, setTanda] = useState<{ id: string; nota: string; guardada: boolean } | null>(null);
  const [panelVisible, setPanelVisible] = useState(false);

  useEffect(() => { guardar(claveVista(token), vista); }, [vista, token]);
  useEffect(() => { const id = window.setTimeout(() => setBuscado(texto.trim()), 300); return () => window.clearTimeout(id); }, [texto]);
  useEffect(() => { setElegidos(new Set()); setModoElegir(false); }, [seccion, carpetaId, buscado]);
  // El menú «+ Nuevo» se cierra al tocar fuera. Antes lo hacía una capa invisible
  // que quedaba ENCIMA del menú de la izquierda: no se podía elegir nada.
  useEffect(() => {
    if (!nuevoAbierto) return;
    const fuera = (e: PointerEvent) => {
      const el = e.target as Node;
      if ((el as Element).closest?.("[data-menu-nuevo], [data-boton-nuevo]")) return;
      setNuevoAbierto(false);
    };
    document.addEventListener("pointerdown", fuera);
    return () => document.removeEventListener("pointerdown", fuera);
  }, [nuevoAbierto]);
  useEffect(() => { if (!aviso) return; const id = window.setTimeout(() => setAviso(null), 4000); return () => window.clearTimeout(id); }, [aviso]);

  const refrescar = useCallback(() => {
    void qc.invalidateQueries({ queryKey: ["aportar-listar"] });
    void qc.invalidateQueries({ queryKey: ["aportar-seccion"] });
    void qc.invalidateQueries({ queryKey: ["aportar-espacio"] });
  }, [qc]);
  const subidas = useSubidasDelLink(token, { alSubir: refrescar });

  // ── Lo que se ve ──
  const enCarpeta = (seccion === "mios" || seccion === "equipo") && !buscado;
  const listado = useQuery<Listado>({
    queryKey: ["aportar-listar", token, carpetaId],
    enabled: enCarpeta,
    staleTime: 20_000,
    queryFn: () => invocarAporte<Listado>(token, "listar", { carpeta: carpetaId }),
  });
  const accionSeccion = buscado ? "buscar" : seccion === "recientes" || seccion === "favoritos" || seccion === "papelera" ? seccion : null;
  const plano = useQuery<HijoDeCarpeta[]>({
    queryKey: ["aportar-seccion", token, accionSeccion, buscado],
    enabled: !!accionSeccion,
    staleTime: 20_000,
    queryFn: async () => (await invocarAporte<{ hijos: HijoDeCarpeta[] }>(token, accionSeccion!, { q: buscado })).hijos ?? [],
  });
  const espacio = useQuery<{ bytes: number; archivos: number }>({
    queryKey: ["aportar-espacio", token],
    staleTime: 5 * 60_000,
    queryFn: () => invocarAporte(token, "espacio"),
  });
  // «Del equipo»: el puntito de nuevo (lo de siempre, guardado en su navegador).
  const equipo = useQuery<Listado>({
    queryKey: ["aportar-listar", token, delEquipo],
    enabled: !!delEquipo,
    staleTime: 60_000,
    queryFn: () => invocarAporte<Listado>(token, "listar", { carpeta: delEquipo }),
  });
  const [vistoEquipo, setVistoEquipo] = useState<string | null>(() => leer(`aportar:equipo-visto:${token}`));
  const nuevosEquipo = (equipo.data?.hijos ?? []).filter((h) => !vistoEquipo || h.created_at > vistoEquipo).length;
  useEffect(() => {
    if (seccion !== "equipo") return;
    const ahora = new Date().toISOString();
    guardar(`aportar:equipo-visto:${token}`, ahora);
    setVistoEquipo(ahora);
  }, [seccion, token]);

  const hijos = useMemo(
    () => ordenar((accionSeccion ? plano.data : listado.data?.hijos) ?? [], orden)
      .filter((h) => !(seccion === "mios" && carpetaId === raiz && !buscado && h.del_equipo)),
    [accionSeccion, plano.data, listado.data, orden, seccion, carpetaId, raiz, buscado],
  );
  const tandas: Tanda[] = enCarpeta ? listado.data?.tandas ?? [] : [];
  const cargando = accionSeccion ? plano.isLoading : enCarpeta ? listado.isLoading : false;
  const fallo = accionSeccion ? plano.isError : enCarpeta ? listado.isError : false;

  const hoy = hoyEnColombia();
  const nombreDe = useCallback((h: HijoDeCarpeta) => {
    if (h.tipo !== "carpeta") return h.nombre;
    const d = queDiaEs(h.nombre, hoy);
    if (d === "hoy") return t("drive.carpeta.hoy");
    if (d === "ayer") return t("drive.carpeta.ayer");
    if (d instanceof Date) return d.toLocaleDateString(language === "es" ? "es-CO" : "en-US", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
    return h.nombre;
  }, [hoy, language, t]);

  const irA = (s: Seccion) => {
    setSeccion(s); setTexto(""); setBuscado(""); setMasAbierto(false);
    if (s === "mios") setCarpetaId(raiz);
    if (s === "equipo" && delEquipo) setCarpetaId(delEquipo);
  };

  // ── Subir ──
  const destino = seccion === "mios" && carpetaId !== raiz ? carpetaId : null;
  const subir = (files: FileList | File[] | null, carpeta: string | null = destino) => {
    const lista = files ? Array.from(files) : [];
    if (!lista.length) return;
    // Una tanda nueva si no hay una subiendo; la nota es de la tanda.
    const sigue = tanda && subidas.enCurso;
    const id = sigue ? tanda!.id : crypto.randomUUID();
    if (!sigue) setTanda({ id, nota: "", guardada: false });
    setPanelVisible(true);
    subidas.agregar(lista, { carpeta, tanda: id });
  };
  const subirCarpeta = async (files: FileList | null) => {
    const lista = files ? Array.from(files) : [];
    if (!lista.length) return;
    const nombre = (lista[0] as File & { webkitRelativePath?: string }).webkitRelativePath?.split("/")[0] || t("drive.link.carpetaNueva");
    try {
      const r = await invocarAporte<{ id: string }>(token, "crear_carpeta", { carpeta: destino ?? raiz, nombre });
      subir(lista, r.id);
      refrescar();
    } catch (e) {
      setAviso((e as Error).message);
    }
  };

  // ── Acciones ──
  const correr = async (accion: string, extra: Record<string, unknown>, listo?: string) => {
    try {
      await invocarAporte(token, accion, extra);
      refrescar();
      setElegidos(new Set());
      if (listo) setAviso(listo);
    } catch (e) {
      setAviso((e as Error).message);
    }
  };
  const bajarUno = async (h: HijoDeCarpeta) => {
    try {
      if (h.tipo === "carpeta") {
        const p = await invocarAporte<{ url: string; t: string }>(token, "bajar_carpeta", { carpeta: h.id });
        mandarAlNas(p.url, p.t, () => setAviso(t("drive.carpeta.falloBajar")));
        return;
      }
      const { url } = await invocarAporte<{ url: string }>(token, "abrir", { id: h.id, descargar: true });
      window.location.href = url;
    } catch (e) {
      setAviso((e as Error).message);
    }
  };
  const bajarElegidos = async () => {
    try {
      const p = await invocarAporte<{ url: string; t: string }>(token, "bajar_varios", { ids: [...elegidos] });
      mandarAlNas(p.url, p.t, () => setAviso(t("drive.carpeta.falloBajar")));
    } catch (e) {
      setAviso((e as Error).message);
    }
  };
  const abrir = (h: HijoDeCarpeta) => {
    if (h.tipo === "carpeta") {
      if (seccion !== "mios" && seccion !== "equipo") setSeccion("mios");
      setTexto(""); setBuscado("");
      setCarpetaId(h.id);
      return;
    }
    const lista = hijos.filter((x) => x.tipo === "archivo");
    setVisor({ lista, i: Math.max(0, lista.findIndex((x) => x.id === h.id)) });
  };
  const elegir = (id: string) => setElegidos((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const favorito = (h: HijoDeCarpeta) => void correr("favorito", { ids: [h.id], on: !h.favorito });

  // Arrastrar archivos a cualquier parte de la página los sube (en «Mi carpeta»).
  const contador = useRef(0);
  const enDrag = {
    onDragEnter: (e: React.DragEvent) => { if (!e.dataTransfer.types.includes("Files")) return; contador.current++; setArrastrando(true); },
    onDragLeave: () => { contador.current = Math.max(0, contador.current - 1); if (!contador.current) setArrastrando(false); },
    onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); },
    onDrop: (e: React.DragEvent) => { e.preventDefault(); contador.current = 0; setArrastrando(false); subir(e.dataTransfer.files); },
  };

  const ruta = listado.data?.ruta ?? [];
  const desdeRaiz = (() => { const i = ruta.findIndex((x) => x.id === (seccion === "equipo" ? delEquipo : raiz)); return i >= 0 ? ruta.slice(i) : ruta; })();

  const SECCIONES: Array<{ s: Seccion; icono: ReactNode; texto: string; marca?: number; oculta?: boolean }> = [
    { s: "mios", icono: <FolderOpen className="h-5 w-5" />, texto: t("drive.link.sec.mios") },
    { s: "recientes", icono: <Clock className="h-5 w-5" />, texto: t("drive.link.sec.recientes") },
    { s: "favoritos", icono: <Star className="h-5 w-5" />, texto: t("drive.link.sec.favoritos") },
    { s: "equipo", icono: <Inbox className="h-5 w-5" />, texto: t("drive.link.sec.equipo"), marca: seccion !== "equipo" ? nuevosEquipo : 0, oculta: !delEquipo },
    { s: "compartido", icono: <Share2 className="h-5 w-5" />, texto: t("drive.link.sec.compartido"), oculta: !info.permisos?.compartir },
    { s: "papelera", icono: <Trash2 className="h-5 w-5" />, texto: t("drive.link.sec.papelera"), oculta: !organizar },
  ];

  const menuNuevo = (
    <div data-menu-nuevo className="flex w-60 flex-col gap-0.5 rounded-panel border border-border/60 bg-popover p-1.5 text-popover-foreground shadow-2xl">
      {/* <label> que envuelve el input real: abre el selector también dentro de Instagram/WhatsApp. */}
      <label className="flex cursor-pointer items-center gap-3 rounded-control px-3 py-2.5 text-sm hover:bg-foreground/[0.06]">
        <Upload className="h-4 w-4 text-muted-foreground" />{t("drive.link.subirArchivos")}
        <input type="file" multiple className="sr-only" onChange={(e) => { subir(e.target.files); e.target.value = ""; setNuevoAbierto(false); }} />
      </label>
      {organizar && (
        <label className="flex cursor-pointer items-center gap-3 rounded-control px-3 py-2.5 text-sm hover:bg-foreground/[0.06]">
          <FolderUp className="h-4 w-4 text-muted-foreground" />{t("drive.link.subirCarpeta")}
          <input type="file" multiple className="sr-only" {...({ webkitdirectory: "" } as Record<string, string>)}
            onChange={(e) => { void subirCarpeta(e.target.files); e.target.value = ""; setNuevoAbierto(false); }} />
        </label>
      )}
      {organizar && (
        <button type="button" onClick={() => { setNuevoAbierto(false); setDialogo({ tipo: "carpeta" }); }}
          className="flex items-center gap-3 rounded-control px-3 py-2.5 text-left text-sm hover:bg-foreground/[0.06]">
          <FolderPlus className="h-4 w-4 text-muted-foreground" />{t("drive.link.nuevaCarpeta")}
        </button>
      )}
    </div>
  );

  const barraEspacio = espacio.data && (
    <div className="flex flex-col gap-1.5 px-3 text-xs text-muted-foreground">
      <span className="flex items-center gap-2"><HardDrive className="h-4 w-4" />{t("drive.link.espacio")}</span>
      <span className="font-medium text-foreground">{t("drive.link.usas", { b: tamano(espacio.data.bytes), n: espacio.data.archivos.toLocaleString(language === "es" ? "es-CO" : "en-US") })}</span>
    </div>
  );

  // Dentro de una subcarpeta, el título es su nombre («Hoy», «Viaje a Cartagena»).
  const actual = enCarpeta && desdeRaiz.length > 1 ? desdeRaiz[desdeRaiz.length - 1] : null;
  const titulo = buscado ? t("drive.link.resultados", { q: buscado })
    : actual ? nombreDe({ tipo: "carpeta", nombre: actual.nombre } as HijoDeCarpeta)
    : seccion === "mios" ? t("drive.link.sec.mios") : seccion === "equipo" ? t("drive.link.sec.equipo")
    : SECCIONES.find((x) => x.s === seccion)?.texto ?? "";

  const accionesGrilla = seccion === "papelera"
    ? { abrir: () => {}, restaurar: (h: HijoDeCarpeta) => void correr("restaurar", { ids: [h.id] }, t("drive.link.restaurado")) }
    : {
      abrir, bajar: (h: HijoDeCarpeta) => void bajarUno(h),
      ...(organizar && seccion !== "equipo" ? {
        favorito, renombrar: (h: HijoDeCarpeta) => setDialogo({ tipo: "renombrar", h }),
        mover: (h: HijoDeCarpeta) => setDialogo({ tipo: "mover", ids: [h.id] }),
        borrar: (h: HijoDeCarpeta) => setDialogo({ tipo: "borrar", ids: [h.id] }),
      } : {}),
    };

  return (
    <div className="flex min-h-[100svh] bg-background text-foreground" {...(organizar ? enDrag : {})}>
      {/* ── Izquierda (computador) ── */}
      <aside className="sticky top-0 z-[60] hidden h-[100svh] w-64 shrink-0 flex-col gap-5 border-r border-border/40 bg-foreground/[0.02] px-3 py-5 lg:flex">
        <div className="flex items-center gap-3 px-2">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-primary/25 to-accent/20 text-primary"><FolderOpen className="h-5 w-5" /></span>
          <span className="min-w-0">
            <span className="block truncate font-display text-base font-bold">{info.creadora ? t("drive.carpeta.hola", { n: info.creadora }) : t("drive.carpeta.tuCarpeta")}</span>
            <span className="block text-xs text-muted-foreground">{t("drive.carpeta.tuCarpeta")}</span>
          </span>
        </div>
        <div className="relative">
          <button type="button" data-boton-nuevo onClick={() => setNuevoAbierto((x) => !x)} aria-expanded={nuevoAbierto}
            className="flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-md transition hover:opacity-95">
            <Plus className="h-5 w-5" />{t("drive.link.nuevo")}
          </button>
          {nuevoAbierto && <div className="absolute left-0 top-14 z-50">{menuNuevo}</div>}
        </div>
        <nav className="flex flex-col gap-0.5">
          {SECCIONES.filter((x) => !x.oculta).map((x) => (
            <button key={x.s} type="button" onClick={() => irA(x.s)} aria-current={seccion === x.s ? "page" : undefined}
              className={cn("flex h-10 items-center gap-3 rounded-full px-4 text-sm transition",
                seccion === x.s ? "bg-foreground/90 font-semibold text-background shadow-sm" : "text-foreground/80 hover:bg-foreground/[0.06]")}>
              {x.icono}<span className="flex-1 text-left">{x.texto}</span>
              {!!x.marca && <span className="rounded-full bg-primary px-1.5 text-[10px] font-bold text-primary-foreground">{x.marca}</span>}
            </button>
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-4">
          {barraEspacio}
          <SelectorDeTema />
        </div>
      </aside>

      {/* ── Centro ── */}
      <main className="flex min-w-0 flex-1 flex-col pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-8">
        {/* LA CABECERA DE COWORK (el diseño de Maven): tarjeta con degradé, ícono
            redondo, el saludo grande y, tras la línea fina, buscar y las migas. */}
        <header className="mx-3 mt-3 flex flex-col gap-4 rounded-card border border-primary/10 bg-gradient-to-br from-primary/10 via-accent/5 to-transparent px-4 py-4 sm:mx-6 sm:mt-5 sm:px-6 sm:py-5">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary/20 to-accent/20 text-primary">
              {seccion === "equipo" ? <Inbox className="h-6 w-6" /> : seccion === "recientes" ? <Clock className="h-6 w-6" /> : seccion === "favoritos" ? <Star className="h-6 w-6" />
                : seccion === "papelera" ? <Trash2 className="h-6 w-6" /> : seccion === "compartido" ? <Share2 className="h-6 w-6" /> : <FolderOpen className="h-6 w-6" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-display text-xl font-bold tracking-tight sm:text-2xl">{titulo}</span>
              <span className="block truncate text-sm text-muted-foreground">
                <span className="lg:hidden">{info.creadora ? t("drive.carpeta.hola", { n: info.creadora }) : t("drive.carpeta.tuCarpeta")}</span>
                {espacio.data ? <><span className="lg:hidden"> · </span>{t("drive.link.usas", { b: tamano(espacio.data.bytes), n: espacio.data.archivos.toLocaleString(language === "es" ? "es-CO" : "en-US") })}</> : null}
              </span>
            </span>
          </div>
          <div className="h-px bg-border/40" aria-hidden />
          <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={t("drive.link.buscar")} aria-label={t("drive.link.buscar")}
                className="h-10 w-full rounded-full border border-border/50 bg-background/60 pl-10 pr-10 text-sm outline-none ring-primary/40 focus:ring-2 dark:bg-black/20" />
              {texto && (
                <button type="button" onClick={() => setTexto("")} aria-label={t("drive.link.limpiar")}
                  className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full hover:bg-foreground/10"><X className="h-4 w-4" /></button>
              )}
            </div>
            <button type="button" onClick={() => setVista((v) => (v === "cuadricula" ? "lista" : "cuadricula"))}
              aria-label={t(vista === "cuadricula" ? "drive.link.verLista" : "drive.link.verCuadricula")}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border/50 bg-background/60 hover:bg-foreground/[0.06] dark:bg-black/20">
              {vista === "cuadricula" ? <List className="h-5 w-5" /> : <LayoutGrid className="h-5 w-5" />}
            </button>
          </div>
          {seccion !== "compartido" && (
            <div className="flex min-w-0 items-center gap-2">
              <nav aria-label={t("drive.link.donde")} className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto text-sm [scrollbar-width:none]">
                {enCarpeta && desdeRaiz.length > 1 ? desdeRaiz.map((x, i) => (
                  <span key={x.id} className="flex shrink-0 items-center">
                    {i > 0 && <ChevronRight className="h-4 w-4 text-muted-foreground" />}
                    <button type="button" onClick={() => setCarpetaId(x.id)} disabled={i === desdeRaiz.length - 1}
                      className={cn("rounded-full px-2.5 py-1", i === desdeRaiz.length - 1 ? "font-semibold text-foreground" : "text-muted-foreground hover:bg-foreground/[0.06]")}>
                      {i === 0 ? t(seccion === "equipo" ? "drive.link.sec.equipo" : "drive.link.sec.mios") : nombreDe({ ...(hijos[0] ?? {}), tipo: "carpeta", nombre: x.nombre } as HijoDeCarpeta)}
                    </button>
                  </span>
                )) : <span className="px-2.5 text-xs text-muted-foreground">{seccion === "mios" && !buscado ? t("drive.link.subeAqui") : ""}</span>}
              </nav>
              {hijos.length > 0 && (
                <button type="button" onClick={() => setModoElegir((x) => !x)} aria-pressed={modoElegir}
                  className={cn("flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition",
                    modoElegir ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground")}>
                  <CheckSquare className="h-4 w-4" />{t("drive.link.elegirVarios")}
                </button>
              )}
              {seccion !== "papelera" && (
                <label className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                  <ArrowDownAZ className="h-4 w-4" />
                  <select value={orden} onChange={(e) => setOrden(e.target.value as Orden)} aria-label={t("drive.link.ordenar")}
                    className="h-8 rounded-full border-0 bg-transparent pr-6 text-xs text-foreground outline-none">
                    <option value="fecha">{t("drive.link.orden.fecha")}</option>
                    <option value="nombre">{t("drive.link.orden.nombre")}</option>
                    <option value="tamano">{t("drive.link.orden.tamano")}</option>
                  </select>
                </label>
              )}
            </div>
          )}
        </header>

        <div className="flex flex-col gap-5 px-4 py-5 sm:px-6">
          {seccion === "papelera" && <p className="text-sm text-muted-foreground">{t("drive.link.papeleraAyuda")}</p>}
          {seccion === "compartido" ? (
            <CompartirCarpeta token={token} carpetaActual={carpetaId !== raiz ? { id: carpetaId, nombre: ruta[ruta.length - 1]?.nombre ?? "" } : null} />
          ) : cargando ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" />{t("drive.carpeta.cargandoCarpeta")}</div>
          ) : fallo ? (
            <div role="alert" className="flex flex-wrap items-center gap-3 rounded-panel border border-destructive/30 bg-destructive/10 p-4 text-sm">
              <span className="min-w-0 flex-1">{t("drive.carpeta.falloCarpeta")}</span>
              <button type="button" onClick={refrescar} className="flex items-center gap-1.5 text-sm font-semibold"><RotateCcw className="h-4 w-4" />{t("drive.carpeta.reintentar")}</button>
            </div>
          ) : (
            <>
              {enCarpeta && tandas.length > 0 && <TandasDeLaCarpeta token={token} tandas={tandas} puedeEditar={organizar && seccion === "mios"} />}
              <GrillaDeArchivos token={token} hijos={hijos} vista={vista} elegidos={elegidos} onElegir={elegir} acciones={accionesGrilla} nombreDe={nombreDe}
                modoElegir={modoElegir}
                onSoltarEn={organizar && seccion !== "equipo" && seccion !== "papelera"
                  ? (ids, destinoId) => { setElegidos(new Set()); void correr("mover", { ids, destino: destinoId }, t("drive.link.movido")); }
                  : undefined}
                vacio={<Vacio seccion={buscado ? "buscar" : seccion} onSubir={organizar && seccion === "mios" ? subir : undefined} />} />
            </>
          )}
        </div>
      </main>

      {/* ── Elegir varios ── */}
      {(elegidos.size > 0 || modoElegir) && (
        <div className="fixed inset-x-2 top-2 z-[110] flex items-center gap-1 rounded-full bg-primary px-2 py-1.5 text-primary-foreground shadow-xl sm:inset-x-auto sm:left-1/2 sm:w-auto sm:-translate-x-1/2">
          <button type="button" onClick={() => { setElegidos(new Set()); setModoElegir(false); }} aria-label={t("drive.link.soltar")} className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-white/15"><X className="h-5 w-5" /></button>
          <span className="flex-1 px-1 text-sm font-semibold sm:flex-none">{t("drive.link.elegidos", { n: elegidos.size })}</span>
          {elegidos.size < hijos.length && (
            <button type="button" onClick={() => setElegidos(new Set(hijos.filter((h) => !h.del_equipo || seccion === "equipo").map((h) => h.id)))}
              className="rounded-full px-3 py-1.5 text-xs font-semibold hover:bg-white/15">{t("drive.link.elegirTodo")}</button>
          )}
          {seccion === "papelera" ? (
            <BotonBarra onClick={() => void correr("restaurar", { ids: [...elegidos] }, t("drive.link.restaurado"))} icono={<RotateCcw className="h-5 w-5" />} texto={t("drive.link.restaurar")} />
          ) : (
            <>
              <BotonBarra onClick={() => void bajarElegidos()} icono={<Download className="h-5 w-5" />} texto={t("drive.link.bajar")} />
              {organizar && seccion !== "equipo" && (
                <>
                  <BotonBarra onClick={() => void correr("favorito", { ids: [...elegidos], on: true })} icono={<Star className="h-5 w-5" />} texto={t("drive.link.favorito")} />
                  <BotonBarra onClick={() => setDialogo({ tipo: "mover", ids: [...elegidos] })} icono={<FolderInput className="h-5 w-5" />} texto={t("drive.link.mover")} />
                  <BotonBarra onClick={() => setDialogo({ tipo: "borrar", ids: [...elegidos] })} icono={<Trash2 className="h-5 w-5" />} texto={t("drive.link.aPapelera")} />
                </>
              )}
            </>
          )}
        </div>
      )}

      {/* ── Abajo (teléfono): secciones + botón «+» ── */}
      <nav className="fixed inset-x-0 bottom-0 z-[100] flex border-t border-border/60 bg-background/95 backdrop-blur lg:hidden" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
        {SECCIONES.filter((x) => !x.oculta && x.s !== "compartido" && x.s !== "papelera").map((x) => (
          <button key={x.s} type="button" onClick={() => irA(x.s)} aria-current={seccion === x.s ? "page" : undefined}
            className={cn("relative flex h-16 flex-1 flex-col items-center justify-center gap-0.5 text-[10px] font-medium", seccion === x.s ? "text-foreground" : "text-muted-foreground")}>
            <span className={cn("flex h-7 w-14 items-center justify-center rounded-full transition", seccion === x.s && "bg-foreground/90 text-background")}>{x.icono}</span>
            {x.texto}
            {!!x.marca && <span className="absolute right-[22%] top-2 h-2 w-2 rounded-full bg-primary" />}
          </button>
        ))}
        <button type="button" onClick={() => setMasAbierto(true)} aria-label={t("drive.link.mas")}
          className={cn("flex h-16 flex-1 flex-col items-center justify-center gap-0.5 text-[10px] font-medium", (seccion === "compartido" || seccion === "papelera") ? "text-primary" : "text-muted-foreground")}>
          <span className="flex h-7 w-14 items-center justify-center rounded-full"><Menu className="h-5 w-5" /></span>{t("drive.link.mas")}
        </button>
      </nav>
      <div className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 z-[105] lg:hidden">
        {nuevoAbierto && <div className="absolute bottom-16 right-0">{menuNuevo}</div>}
        <button type="button" data-boton-nuevo onClick={() => setNuevoAbierto((x) => !x)} aria-label={t("drive.link.nuevo")} aria-expanded={nuevoAbierto}
          className="flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xl"><Plus className="h-7 w-7" /></button>
      </div>

      {masAbierto && (
        <HojaAbajo onCerrar={() => setMasAbierto(false)}>
          {SECCIONES.filter((x) => !x.oculta && (x.s === "compartido" || x.s === "papelera")).map((x) => (
            <button key={x.s} type="button" onClick={() => irA(x.s)} className="flex h-12 items-center gap-3 rounded-control px-3 text-sm hover:bg-foreground/[0.06]">{x.icono}{x.texto}</button>
          ))}
          <div className="my-2 h-px bg-border/60" />
          {barraEspacio}
          <div className="mt-3"><SelectorDeTema /></div>
        </HojaAbajo>
      )}

      {/* ── Soltar para subir ── */}
      {arrastrando && (
        <div className="pointer-events-none fixed inset-0 z-[150] flex items-center justify-center bg-primary/15 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-2 rounded-card bg-card px-8 py-6 text-center shadow-2xl">
            <Upload className="h-8 w-8 text-primary" />
            <p className="text-base font-semibold">{t("drive.link.sueltaAqui")}</p>
          </div>
        </div>
      )}

      {panelVisible && (
        <PanelDeSubidas items={subidas.items} enCurso={subidas.enCurso} detalleDe={subidas.detalleDe} onReintentar={(it) => void subidas.reintentar(it)}
          onCerrar={() => { setPanelVisible(false); subidas.quitarTerminados(); if (!subidas.enCurso) setTanda(null); }}
          nota={tanda ? tanda.nota : null}
          onNota={(x) => setTanda((tn) => (tn ? { ...tn, nota: x, guardada: false } : tn))}
          onGuardarNota={() => { if (tanda) { subidas.ponerNota(tanda.id, tanda.nota); setTanda({ ...tanda, guardada: true }); } }}
          notaGuardada={!!tanda?.guardada} />
      )}

      {visor && (
        <VisorCompleto token={token} items={visor.lista} indice={visor.i} onIndice={(i) => setVisor((v) => (v ? { ...v, i } : v))} onCerrar={() => setVisor(null)}
          tandas={tandas} onBajar={(h) => void bajarUno(h)} onFavorito={organizar && seccion !== "equipo" ? favorito : undefined} />
      )}

      {dialogo?.tipo === "carpeta" && (
        <DialogoNombre titulo={t("drive.link.nuevaCarpeta")} inicial="" boton={t("drive.link.crear")} onCerrar={() => setDialogo(null)}
          onListo={(nombre) => { setDialogo(null); void correr("crear_carpeta", { carpeta: seccion === "mios" ? carpetaId : raiz, nombre }); }} />
      )}
      {dialogo?.tipo === "renombrar" && (
        <DialogoNombre titulo={t("drive.link.renombrar")} inicial={dialogo.h.nombre} boton={t("drive.link.guardar")} onCerrar={() => setDialogo(null)}
          onListo={(nombre) => { const h = dialogo.h; setDialogo(null); void correr("renombrar", { id: h.id, nombre }); }} />
      )}
      {dialogo?.tipo === "mover" && (
        <ElegirCarpeta token={token} raiz={raiz} delEquipo={delEquipo} onCerrar={() => setDialogo(null)}
          onElegida={(destinoId) => { const ids = dialogo.ids; setDialogo(null); void correr("mover", { ids, destino: destinoId }, t("drive.link.movido")); }} />
      )}
      {dialogo?.tipo === "borrar" && (
        <Confirmar texto={t("drive.link.confirmarPapelera", { n: dialogo.ids.length })} boton={t("drive.link.aPapelera")} onCerrar={() => setDialogo(null)}
          onSi={() => { const ids = dialogo.ids; setDialogo(null); void correr("borrar", { ids }, t("drive.link.enPapelera")); }} />
      )}

      {aviso && (
        <div role="status" className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] left-1/2 z-[160] -translate-x-1/2 rounded-full bg-foreground px-4 py-2 text-sm text-background shadow-xl lg:bottom-6">{aviso}</div>
      )}
    </div>
  );
}

function BotonBarra({ onClick, icono, texto }: { onClick: () => void; icono: ReactNode; texto: string }) {
  return (
    <button type="button" onClick={onClick} aria-label={texto} title={texto} className="flex h-9 items-center gap-1.5 rounded-full px-2.5 text-sm hover:bg-white/15">
      {icono}<span className="hidden sm:inline">{texto}</span>
    </button>
  );
}

function Vacio({ seccion, onSubir }: { seccion: Seccion | "buscar"; onSubir?: (f: FileList | null) => void }) {
  const { t } = useLanguage();
  const texto: Record<Seccion | "buscar", string> = {
    mios: t("drive.link.vacio.mios"), recientes: t("drive.link.vacio.recientes"), favoritos: t("drive.link.vacio.favoritos"),
    equipo: t("drive.link.vacio.equipo"), compartido: "", papelera: t("drive.link.vacio.papelera"), buscar: t("drive.link.vacio.buscar"),
  };
  return (
    <div className="flex flex-col items-center gap-4 rounded-card border border-dashed border-border/70 px-6 py-14 text-center">
      <FolderOpen className="h-10 w-10 text-muted-foreground/60" />
      <p className="max-w-sm text-sm text-muted-foreground">{texto[seccion]}</p>
      {onSubir && (
        <label className="flex h-11 cursor-pointer items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground">
          <Upload className="h-4 w-4" />{t("drive.link.subirArchivos")}
          <input type="file" multiple className="sr-only" onChange={(e) => { onSubir(e.target.files); e.target.value = ""; }} />
        </label>
      )}
    </div>
  );
}

/** Claro · Oscuro · Como mi teléfono (lo elige ella; arranca como su teléfono). */
function SelectorDeTema() {
  const { t } = useLanguage();
  const { theme, setTheme } = useTheme();
  const opciones: Array<[string, ReactNode, string]> = [
    ["light", <Sun key="s" className="h-4 w-4" />, t("drive.link.tema.claro")],
    ["dark", <Moon key="m" className="h-4 w-4" />, t("drive.link.tema.oscuro")],
    ["system", <Monitor key="p" className="h-4 w-4" />, t("drive.link.tema.sistema")],
  ];
  return (
    <div role="radiogroup" aria-label={t("drive.link.tema")} className="flex items-center gap-0.5 self-start rounded-full bg-foreground/[0.06] p-0.5">
      {opciones.map(([v, icono, texto]) => (
        <button key={v} type="button" role="radio" aria-checked={theme === v} onClick={() => setTheme(v)} title={texto} aria-label={texto}
          className={cn("flex h-8 w-9 items-center justify-center rounded-full transition", theme === v ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
          {icono}
        </button>
      ))}
    </div>
  );
}

function HojaAbajo({ children, onCerrar }: { children: ReactNode; onCerrar: () => void }) {
  return (
    <div className="fixed inset-0 z-[170] flex items-end bg-black/40" onClick={onCerrar}>
      <div className="flex w-full flex-col gap-1 rounded-t-card bg-card p-4 shadow-2xl" style={{ paddingBottom: "calc(1rem + env(safe-area-inset-bottom))" }} onClick={(e) => e.stopPropagation()}>
        <span className="mx-auto mb-2 h-1 w-10 rounded-full bg-foreground/20" aria-hidden />
        {children}
      </div>
    </div>
  );
}

function Modal({ titulo, children, onCerrar }: { titulo: string; children: ReactNode; onCerrar: () => void }) {
  return (
    <div className="fixed inset-0 z-[180] flex items-end justify-center bg-black/40 sm:items-center" onClick={onCerrar}>
      <div role="dialog" aria-modal="true" aria-label={titulo} className="flex w-full max-w-md flex-col gap-4 rounded-t-card bg-card p-5 shadow-2xl sm:rounded-card"
        style={{ paddingBottom: "calc(1.25rem + env(safe-area-inset-bottom))" }} onClick={(e) => e.stopPropagation()}>
        <h2 className="font-display text-lg font-semibold">{titulo}</h2>
        {children}
      </div>
    </div>
  );
}

function DialogoNombre({ titulo, inicial, boton, onListo, onCerrar }: { titulo: string; inicial: string; boton: string; onListo: (n: string) => void; onCerrar: () => void }) {
  const { t } = useLanguage();
  const [nombre, setNombre] = useState(inicial);
  return (
    <Modal titulo={titulo} onCerrar={onCerrar}>
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (nombre.trim()) onListo(nombre.trim()); }}>
        <input value={nombre} onChange={(e) => setNombre(e.target.value)} autoFocus maxLength={120} aria-label={titulo}
          className="h-11 rounded-panel border border-border/60 bg-background px-3 text-sm outline-none ring-primary/40 focus:ring-2" />
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onCerrar} className="h-10 rounded-full px-4 text-sm text-muted-foreground">{t("drive.link.cancelar")}</button>
          <button type="submit" disabled={!nombre.trim()} className="h-10 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-40">{boton}</button>
        </div>
      </form>
    </Modal>
  );
}

function Confirmar({ texto, boton, onSi, onCerrar }: { texto: string; boton: string; onSi: () => void; onCerrar: () => void }) {
  const { t } = useLanguage();
  return (
    <Modal titulo={texto} onCerrar={onCerrar}>
      <p className="text-sm text-muted-foreground">{t("drive.link.papeleraAyuda")}</p>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCerrar} className="h-10 rounded-full px-4 text-sm text-muted-foreground">{t("drive.link.cancelar")}</button>
        <button type="button" onClick={onSi} className="h-10 rounded-full bg-destructive px-5 text-sm font-semibold text-destructive-foreground">{boton}</button>
      </div>
    </Modal>
  );
}

/** «Mover a…»: se navega por sus carpetas y se elige «Mover aquí». */
function ElegirCarpeta({ token, raiz, delEquipo, onElegida, onCerrar }: { token: string; raiz: string; delEquipo: string | null; onElegida: (id: string) => void; onCerrar: () => void }) {
  const { t } = useLanguage();
  const [aqui, setAqui] = useState(raiz);
  const q = useQuery<Listado>({
    queryKey: ["aportar-listar", token, aqui],
    queryFn: () => invocarAporte<Listado>(token, "listar", { carpeta: aqui }),
  });
  const carpetas = (q.data?.hijos ?? []).filter((h) => h.tipo === "carpeta" && h.id !== delEquipo);
  const ruta = q.data?.ruta ?? [];
  const i = ruta.findIndex((x) => x.id === raiz);
  const desde = i >= 0 ? ruta.slice(i) : ruta;
  return (
    <Modal titulo={t("drive.link.moverA")} onCerrar={onCerrar}>
      <nav className="flex flex-wrap items-center gap-0.5 text-sm">
        {desde.map((x, n) => (
          <span key={x.id} className="flex items-center">
            {n > 0 && <ChevronRight className="h-4 w-4 text-muted-foreground" />}
            <button type="button" onClick={() => setAqui(x.id)} className={cn("rounded-full px-2 py-0.5", n === desde.length - 1 ? "font-semibold" : "text-muted-foreground hover:bg-foreground/[0.06]")}>
              {n === 0 ? t("drive.link.sec.mios") : x.nombre}
            </button>
          </span>
        ))}
      </nav>
      <ul className="max-h-72 overflow-y-auto rounded-panel border border-border/60">
        {q.isLoading ? <li className="flex justify-center p-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></li>
          : carpetas.length === 0 ? <li className="p-4 text-sm text-muted-foreground">{t("drive.link.sinSubcarpetas")}</li>
          : carpetas.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => setAqui(c.id)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm hover:bg-foreground/[0.05]">
                <FolderOpen className="h-4 w-4 text-muted-foreground" /><span className="min-w-0 flex-1 truncate">{c.nombre}</span><ChevronRight className="h-4 w-4 text-muted-foreground" />
              </button>
            </li>
          ))}
      </ul>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCerrar} className="h-10 rounded-full px-4 text-sm text-muted-foreground">{t("drive.link.cancelar")}</button>
        <button type="button" onClick={() => onElegida(aqui)} className="h-10 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground">{t("drive.link.moverAqui")}</button>
      </div>
    </Modal>
  );
}
