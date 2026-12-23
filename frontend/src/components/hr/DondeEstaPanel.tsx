import { useMemo, useState } from "react";
import { BarraCargando } from "@/components/ui/BarraCargando";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Check, ChevronDown, MapPin, Monitor, RefreshCw, Search, X } from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";
import { useIsMobile } from "@/hooks/use-mobile";
import { horaUI } from "@/lib/formatoHora";
import { a12 } from "@/lib/horaBogota";
import type { TranslationKey } from "@/lib/i18n";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { urlCaptura, urlsDeNas } from "@/hooks/useMonitorEventos";
import { UserAvatar } from "@/components/UserAvatar";
import { supabase } from "@/integrations/supabase/client";
import { type FilaDondeEsta, separarPantalla, type Tono, tonoDe, useDondeEsta } from "@/hooks/useDondeEsta";
import { useCapturasVivo } from "@/hooks/useCapturasVivo";
import { humano } from "@/components/hr/PiezasPersona";
import { BOTON_ICONO, CAMPO_PILDORA, CabezaBloque, FalloArgos, FranjaNumeros, MarcoArgos, Pildora, PUNTO_LEYENDA, VacioArgos } from "@/components/hr/PiezasArgos";
import { VisorCapturaMovil } from "@/components/hr/VisorCapturaMovil";

// PRESENCIA — la primera pestaña de Argos (Alvaro, 10/11/2026: «necesito saber
// dónde está el empleado en todo momento»).
//
// REHECHA EL 18/11/2026 (Alvaro: «esta parte es una porquería… me gusta el de
// En vivo» y «me prometiste que iba a poder ver en vivo a cada empleado dónde
// está ahorita y su pantalla»): una grilla de tarjetas de TODO el equipo. Cada
// tarjeta es su pantalla de ahora (la última captura, con su cámara en la
// esquina) y debajo su cara, su nombre, su estado y desde cuándo. Arriba,
// fichas para filtrar por estado (lo urgente primero) y por equipo. Clic → su
// expediente. Se refresca sola cada 20 s.

const ETIQUETA: Record<string, TranslationKey> = {
  activo: "hr.donde.estado.activo",
  pausa: "hr.donde.estado.pausa",
  meet: "hr.donde.estado.meet",
  en_llamada: "hr.donde.estado.enLlamada",
  sin_pantalla: "hr.donde.estado.sinPantalla",
  sin_camara: "hr.donde.estado.sinCamara",
  fuera_de_camara: "hr.donde.estado.fueraDeCamara",
  sin_conexion: "hr.donde.estado.sinConexion",
  sin_conexion_larga: "hr.donde.estado.sinConexion",
  fuera_de_cowork: "hr.donde.estado.fueraDeCowork",
  no_ha_entrado: "hr.donde.estado.noHaEntrado",
  fuera_de_turno: "hr.donde.estado.fueraDeTurno",
};

// El color va solo en el puntito (Alvaro, 12/11/2026: «no me gusta el rojo»).
// Con los colores de la leyenda de Shift (29/11/2026): fuera o sin llegar = rojo del aviso;
// sin pantalla, cámara o internet = ámbar; en pausa, Meet o llamada = el azul de la comida;
// trabajando = verde; fuera de turno = gris.
const PUNTO: Record<Tono, string> = {
  rojo: PUNTO_LEYENDA.aviso,
  naranja: PUNTO_LEYENDA.sinCamara,
  neutro: PUNTO_LEYENDA.comida,
  verde: PUNTO_LEYENDA.trabajo,
  gris: PUNTO_LEYENDA.gris,
};


type Filtro = "enTurno" | "rojo" | "naranja" | "enCowork" | "gris";
const FILTROS: { k: Filtro; label: TranslationKey; punto: string }[] = [
  { k: "enTurno", label: "hr.donde.filtro.enTurno", punto: "" },
  { k: "rojo", label: "hr.donde.filtro.fuera", punto: PUNTO.rojo },
  { k: "naranja", label: "hr.donde.filtro.problemas", punto: PUNTO.naranja },
  { k: "enCowork", label: "hr.donde.filtro.enCowork", punto: PUNTO.verde },
  { k: "gris", label: "hr.donde.filtro.fueraTurno", punto: PUNTO.gris },
];

/** ¿Esta persona entra en el filtro? «En turno» es todos menos fuera de turno
 *  (Alvaro, 13/11: «solo quien debería trabajar ahora»). */
export function pasaFiltro(f: Pick<FilaDondeEsta, "estado">, filtro: Filtro | "todos"): boolean {
  const tono = tonoDe(f.estado);
  if (filtro === "todos") return true;
  if (filtro === "enTurno") return tono !== "gris";
  if (filtro === "enCowork") return tono === "verde" || tono === "neutro";
  return tono === filtro;
}

// En am/pm, nunca en hora militar (Alvaro, 08/11 y 18/11/2026).
const horaBogota = (iso: string) =>
  a12(new Date(iso).toLocaleTimeString("en-GB", { timeZone: "America/Bogota", hour: "2-digit", minute: "2-digit", hour12: false })) ?? "";
const hora12 = (hhmm: string | null | undefined) => (hhmm ? a12(hhmm.slice(0, 5)) : null);

/** Las fotos de la gente. Si no se pueden leer, quedan las iniciales. */
function useFotos(ids: string[]) {
  const clave = [...ids].sort().join(",");
  return useQuery<Record<string, { foto: string | null; seed: string | null }>>({
    queryKey: ["presencia-fotos", clave],
    enabled: ids.length > 0,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      try {
        const { data } = await supabase.from("profiles").select("id, avatar_url, avatar_seed").in("id", ids);
        const m: Record<string, { foto: string | null; seed: string | null }> = {};
        for (const p of (data ?? []) as { id: string; avatar_url: string | null; avatar_seed: string | null }[]) {
          m[p.id] = { foto: p.avatar_url, seed: p.avatar_seed };
        }
        return m;
      } catch {
        return {};
      }
    },
  });
}

/** Su ÚLTIMO pantallazo y cámara de HOY, para quien no tiene uno de los últimos
 *  minutos (Alvaro, 18/11/2026: «aquí debería estar viendo pantallazos de todo
 *  el mundo»). Una consulta chica por persona (limit 1), cada minuto. */
type UltimaCaptura = { pantallaUrl: string | null; camaraUrl: string | null; ultima: string; pantallaAt?: string; camaraAt?: string };
function useUltimasDelDia(ids: string[], movil: boolean) {
  const clave = [...ids].sort().join(",");
  const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
  return useQuery<Record<string, UltimaCaptura>>({
    queryKey: ["presencia-ultimas", clave, hoy, movil],
    enabled: ids.length > 0,
    staleTime: movil ? 10_000 : 50_000,
    // En teléfono solo hay una consulta activa mientras el visor está abierto.
    refetchInterval: movil ? 20_000 : 60_000,
    queryFn: async () => {
      const desde = new Date(`${hoy}T00:00:00-05:00`).toISOString();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const sinTipar = supabase as unknown as { from: (t: string) => any };
      const una = async (id: string, tipo: "pantalla" | "camara") => {
        const { data, error } = await sinTipar.from("monitor_capturas")
          .select("path, nas_path, en_nas, created_at")
          .eq("user_id", id).eq("tipo", tipo).gte("created_at", desde)
          .order("created_at", { ascending: false }).limit(1);
        if (movil && (error || data == null)) throw new Error(error?.message ?? "monitor_capturas");
        const f = (data ?? [])[0] as { path: string | null; nas_path: string | null; en_nas: boolean; created_at: string } | undefined;
        if (!f) return null;
        const ruta = f.en_nas ? f.nas_path : f.path;
        const url = !ruta ? null : f.en_nas ? (await urlsDeNas([ruta]))[ruta] ?? null : await urlCaptura(ruta);
        return { url, at: f.created_at };
      };
      const m: Record<string, UltimaCaptura> = {};
      await Promise.all(ids.map(async (id) => {
        const [p, c] = await Promise.all([una(id, "pantalla"), una(id, "camara")]);
        if (!p && !c) return;
        m[id] = { pantallaUrl: p?.url ?? null, camaraUrl: c?.url ?? null, pantallaAt: p?.at, camaraAt: c?.at, ultima: [p?.at, c?.at].filter(Boolean).sort().pop()! };
      }));
      return m;
    },
  });
}

type FiltroSituacion = Filtro | "todos";
const SITUACIONES: { k: FiltroSituacion; label: TranslationKey; punto: string }[] = [
  { k: "todos", label: "hr.donde.filtro.all", punto: "" },
  ...FILTROS,
];

export function DondeEstaPanel() {
  const { t } = useLanguage();
  const q = useDondeEsta();
  const movil = useIsMobile();
  const [visor, setVisor] = useState<string | null>(null);
  // Entra viendo a TODOS (Alvaro, 18/11/2026); los menús solo achican.
  const [filtro, setFiltro] = useState<FiltroSituacion>("todos");
  const [equipo, setEquipo] = useState<string | null>(null);
  // El buscador es un desplegable con todos, en orden alfabético (Alvaro,
  // 18/11/2026: «ahí debería haber un drop down con nombre alfabético»). Elegir
  // a alguien deja solo su tarjeta, esté en el estado o equipo que esté.
  const [elegido, setElegido] = useState<string | null>(null);
  const navegar = useNavigate();
  const [abierto, setAbierto] = useState(false);
  const ahora = Date.now();

  const duracion = (desdeIso: string | null): string => {
    if (!desdeIso) return "";
    const min = Math.max(0, Math.floor((ahora - new Date(desdeIso).getTime()) / 60_000));
    if (min < 1) return t("hr.donde.ahora");
    if (min < 60) return t("hr.donde.min", { n: min });
    // Números humanos (Alvaro, 27/11/2026): «3 h» o «2½ h», nunca «2 h 49 min».
    return t("hr.donde.haceD", { d: humano(t, min) });
  };
  const minutosATexto = (min: number): string => (min < 60 ? t("hr.donde.durMin", { n: min }) : humano(t, min));

  const filas = q.data ?? [];
  const fotos = useFotos(filas.map((f) => f.user_id)).data ?? {};
  // Su pantalla y su cámara de AHORA (últimos 12 min). Si no hay, la tarjeta lo dice.
  // En móvil, la consulta de presencia ya incluye la hora y la actividad.
  // No pedir ni firmar imágenes de toda la plantilla para una lista de texto.
  const vivo = useCapturasVivo(!movil);
  const enVivo = useMemo(() => new Map(vivo.personas.map((p) => [p.userId, p])), [vivo.personas]);
  // …y, si no hay, la última de hoy (Alvaro, 18/11/2026: «pantallazos de todo el mundo»).
  const abierta = movil && visor ? filas.find((f) => f.user_id === visor) : null;
  const sinVivo = useMemo(() => movil ? [] : filas.filter((f) => !enVivo.get(f.user_id)?.pantallaUrl).map((f) => f.user_id), [filas, enVivo, movil]);
  const consultaFotos = useUltimasDelDia(abierta ? [abierta.user_id] : sinVivo, movil);
  const ultimas = consultaFotos.data ?? {};

  // Los equipos, con cuánta gente tiene cada uno (el más grande primero).
  const equipos = useMemo(() => {
    const m = new Map<string, number>();
    for (const f of filas) m.set(f.equipo ?? "Otros", (m.get(f.equipo ?? "Otros") ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "es"));
  }, [filas]);
  const delEquipo = useMemo(() => filas.filter((f) => !equipo || (f.equipo ?? "Otros") === equipo), [filas, equipo]);
  const conteo = useMemo(() => {
    const c = { todos: 0, enTurno: 0, rojo: 0, naranja: 0, enCowork: 0, gris: 0 } as Record<FiltroSituacion, number>;
    for (const f of delEquipo) for (const k of Object.keys(c) as FiltroSituacion[]) if (pasaFiltro(f, k)) c[k]++;
    return c;
  }, [delEquipo]);
  const vistas = useMemo(() => {
    // Con alguien elegido se muestra solo esa persona, también fuera de turno.
    if (elegido) return filas.filter((f) => f.user_id === elegido);
    return delEquipo.filter((f) => pasaFiltro(f, filtro));
  }, [filas, delEquipo, filtro, elegido]);
  // El desplegable sigue a las fichas (Alvaro, 18/11/2026: «si agarro On shift,
  // solo los que están en turno; si pongo All, entonces sí todos»): misma
  // situación y mismo equipo que lo de la pantalla, de la A a la Z.
  const alfabetico = useMemo(
    () => delEquipo.filter((f) => pasaFiltro(f, filtro))
      .sort((a, b) => (a.nombre ?? "").localeCompare(b.nombre ?? "", "es", { sensitivity: "base" })),
    [delEquipo, filtro],
  );
  const nombreElegido = elegido ? filas.find((f) => f.user_id === elegido)?.nombre ?? null : null;

  // Lo que cada tarjeta dice de la persona (igual arriba y abajo).
  const datos = (f: FilaDondeEsta): Datos => {
    const tono = tonoDe(f.estado);
    const { app, que } = separarPantalla(f.pantalla_que);
    return {
      tono,
      nombre: f.nombre ?? "—",
      estado: t(ETIQUETA[f.estado] ?? "hr.donde.estado.otro"),
      pantalla: [app, que].filter(Boolean).join(" · "),
      foto: fotos[f.user_id],
      // Cada dato en su renglón, con su etiqueta (Alvaro, 18/11/2026: «separadito,
      // más fácil de entender el cuadrito»).
      desde: f.estado_desde && f.estado !== "fuera_de_turno" && f.estado !== "no_ha_entrado"
        ? { hora: horaBogota(f.estado_desde), hace: duracion(f.estado_desde) }
        : null,
      debia: f.estado === "no_ha_entrado" ? hora12(f.entrada) : null,
      turno: f.entrada && f.salida ? `${hora12(f.entrada)} – ${hora12(f.salida)}` : null,
      fueraHoy: f.fuera_hoy_veces > 0
        ? t(f.fuera_hoy_veces === 1 ? "hr.donde.val.unaVez" : "hr.donde.val.veces", { n: f.fuera_hoy_veces, d: minutosATexto(f.fuera_hoy_min) })
        : "",
    };
  };

  // En «Todos», el pantallazo más reciente de la empresa va primero (Alvaro,
  // 18/11/2026: «el último tomado es el primero que miro aquí»). Quien no tiene
  // ninguno hoy, al final.
  const ultimaDe = (fila: FilaDondeEsta): number => {
    if (movil) return fila.captura_at ? Date.parse(fila.captura_at) : 0;
    const id = fila.user_id;
    const v = enVivo.get(id);
    const iso = v?.pantallaUrl ? v.ultima : ultimas[id]?.ultima;
    return iso ? Date.parse(iso) : 0;
  };
  const ordenadas = !elegido && filtro === "todos"
    ? [...vistas].sort((a, b) => ultimaDe(b) - ultimaDe(a))
    : vistas;

  if (q.isLoading) {
    return <BarraCargando />;
  }
  if (q.isError) {
    // Un fallo no es «todos están bien»: se dice y se ofrece reintentar.
    return <FalloArgos texto={t("hr.donde.fallo")} boton={t("hr.donde.reintentar")} onReintentar={() => void q.refetch()} />;
  }
  if (!filas.length) return <MarcoArgos><VacioArgos icono={<MapPin />}>{t("hr.donde.vacio")}</VacioArgos></MarcoArgos>;

  const enCoworkTotal = filas.filter((f) => pasaFiltro(f, "enCowork")).length;
  return (
    <MarcoArgos>
      {/* LA CABECERA COMO LA DE SHIFT: el título a la izquierda; a la derecha la lista de
          gente (A–Z) en la píldora fina del buscador y actualizar. */}
      <CabezaBloque repiteLaPestana
        icono={<MapPin />}
        titulo={t("hr.donde.titulo")}
        sub={t("hr.donde.resumen", { n: filas.length, c: enCoworkTotal })}
        derecha={<>
          <Popover open={abierto} onOpenChange={setAbierto}>
            <div className="relative min-w-[10rem] flex-1 sm:w-64 sm:flex-none">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <PopoverTrigger asChild>
                <button type="button" role="combobox" aria-expanded={abierto} aria-label={t("hr.donde.buscar")} className={`${CAMPO_PILDORA} pl-8`}>
                  <span className={`min-w-0 flex-1 truncate ${nombreElegido ? "text-foreground" : "text-muted-foreground"}`}>
                    {nombreElegido ?? t("hr.donde.buscar")}
                  </span>
                </button>
              </PopoverTrigger>
              {elegido ? (
                <button
                  type="button"
                  onClick={() => setElegido(null)}
                  aria-label={t("hr.donde.verTodos")}
                  title={t("hr.donde.verTodos")}
                  className="absolute right-1 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
                >
                  <X className="h-3 w-3" />
                </button>
              ) : (
                <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              )}
            </div>
            <PopoverContent align="end" collisionPadding={8} className="w-[var(--radix-popover-trigger-width)] min-w-[min(17rem,calc(100vw-1rem))] rounded-card p-0">
              <Command>
                <CommandInput className="max-md:text-base" placeholder={t("hr.donde.escribeNombre")} />
                <CommandList className="max-h-80 max-md:max-h-[35dvh]">
                  <CommandEmpty>{t("hr.donde.nadieConEseNombre")}</CommandEmpty>
                  <CommandGroup heading={t("hr.donde.todosAZ", { n: alfabetico.length })}>
                    {alfabetico.map((f) => {
                      const foto = fotos[f.user_id];
                      const nombre = f.nombre ?? "—";
                      return (
                        <CommandItem
                          key={f.user_id}
                          value={`${nombre} ${f.user_id}`}
                          keywords={[f.puesto ?? "", f.equipo ?? "", movil ? f.pantalla_que ?? "" : ""]}
                          onSelect={() => {
                            // Elegir a alguien abre su expediente (Alvaro, 18/11/2026):
                            // en vivo arriba y todas sus horas con sus fotos.
                            setAbierto(false);
                            navegar(`/hr/expediente/${f.user_id}`, { state: { volverA: "/hr/monitor-ia?t=donde" } });
                          }}
                          className="gap-2.5 max-md:min-h-11"
                        >
                          <span className="relative shrink-0">
                            <UserAvatar name={nombre} src={foto?.foto} seed={foto?.seed} size="xs" />
                            <span className={`absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border border-background ${PUNTO[tonoDe(f.estado)]}`} aria-hidden />
                          </span>
                          <span className="min-w-0 flex-1 break-words md:truncate">{nombre}</span>
                          <span className="shrink-0 text-[11px] text-muted-foreground max-md:max-w-[34%] max-md:break-words">{f.equipo ?? ""}</span>
                          {elegido === f.user_id && <Check className="h-3.5 w-3.5 shrink-0 text-primary" />}
                        </CommandItem>
                      );
                    })}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
          <button type="button" onClick={() => void q.refetch()} className={BOTON_ICONO} title={t("hr.donde.reintentar")} aria-label={t("hr.donde.reintentar")}>
            <RefreshCw className={`h-4 w-4 ${q.isFetching ? "animate-spin" : ""}`} />
          </button>
        </>}
      />

      {/* LOS NÚMEROS SON LAS VISTAS (como en Shift): cada casilla filtra por situación y
          la elegida lleva la rayita. Entra en «Todos». */}
      <FranjaNumeros
        etiqueta={t("hr.donde.porEstado")}
        casillas={SITUACIONES.map((x) => ({
          k: x.k,
          etq: t(x.label),
          valor: String(conteo[x.k]),
          // El puntito solo si hay algo que mirar (gris y verde no alarman).
          punto: x.punto && conteo[x.k] > 0 ? x.punto : null,
          elegida: !elegido && filtro === x.k,
          onClick: () => { setFiltro(x.k); setElegido(null); },
        }))}
      />

      {/* Por equipo: las fichas en una sola píldora. */}
      {equipos.length > 1 && (movil ? (
        <select aria-label={t("hr.donde.porEquipo")} value={equipo ?? "__todos"}
          onChange={(e) => { setEquipo(e.target.value === "__todos" ? null : e.target.value); setElegido(null); }}
          className="h-11 w-full min-w-0 rounded-full border border-border/60 bg-transparent px-3 text-base text-foreground">
          <option value="__todos">{t("hr.donde.todosLosEquipos")} · {filas.length}</option>
          {equipos.map(([nombre, n]) => <option key={nombre} value={nombre}>{nombre} · {n}</option>)}
        </select>
      ) : (
        <div className="flex justify-end px-1">
          <Pildora
            etiqueta={t("hr.donde.porEquipo")}
            valor={elegido ? null : equipo ?? "__todos"}
            onCambio={(k) => { setEquipo(k === "__todos" ? null : k); setElegido(null); }}
            fichas={[{ k: "__todos", etq: t("hr.donde.todosLosEquipos") }, ...equipos.map(([nombre, n]) => ({ k: nombre, etq: nombre, n }))]}
          />
        </div>
      ))}

      {vistas.length === 0 ? (
        <VacioArgos icono={<MapPin />}>{t("hr.donde.nadie")}</VacioArgos>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {ordenadas.map((f) => {
            const d = datos(f);
            if (movil) return (
              <li key={f.user_id} className="tarjeta-sesion flex min-w-0 flex-col gap-2.5 px-3 pt-3">
                <Quien f={f} d={d} />
                <Detalles f={f} d={d} movil />
                <div className="mt-auto flex flex-wrap items-center justify-between gap-x-2 border-t border-border/50">
                  <button type="button" onClick={() => setVisor(f.user_id)} className="inline-flex min-h-11 items-center gap-1.5 text-[13px] font-medium">
                    <Monitor className="h-4 w-4" />{t("hr.monia.verCaptura")}
                  </button>
                  <Link to={`/hr/expediente/${f.user_id}`} state={{ volverA: "/hr/monitor-ia?t=donde" }}
                    className="inline-flex min-h-11 items-center gap-1 text-[13px] font-medium text-foreground">
                    {t("hr.estado.verExpediente")}<ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              </li>
            );
            const v = enVivo.get(f.user_id);
            const enVivoAhora = !!v?.pantallaUrl;
            const u = enVivoAhora ? null : ultimas[f.user_id];
            const pantallaUrl = enVivoAhora ? v!.pantallaUrl : u?.pantallaUrl ?? null;
            const camaraUrl = enVivoAhora ? v!.camaraUrl : u?.camaraUrl ?? null;
            const cuando = enVivoAhora ? v!.ultima : u?.ultima ?? null;
            const ojo = !!f.pantalla_fuera_de_lugar && d.tono !== "gris";
            return (
              <li key={f.user_id}>
                {/* LA TARJETA DE COWORK: la foto arriba; el nombre, el gris debajo, una
                    línea fina y la acción abajo a la derecha. Toda la tarjeta es el enlace. */}
                <Link
                  to={`/hr/expediente/${f.user_id}`}
                  state={{ volverA: "/hr/monitor-ia?t=donde" }}
                  title={[d.nombre, d.estado, d.pantalla].filter(Boolean).join(" · ")}
                  className={`tarjeta-sesion group flex h-full flex-col overflow-hidden outline-none ${ojo ? "ring-1 ring-destructive/50" : ""}`}
                >
                  {/* Su pantalla (de ahora o la última de hoy), con su cámara en la esquina. */}
                  <div className="relative aspect-video w-full overflow-hidden border-b border-border/40 bg-foreground/[0.04]">
                    {pantallaUrl || camaraUrl ? (
                      <img src={(pantallaUrl ?? camaraUrl)!} alt="" loading="lazy"
                        className={`h-full w-full object-cover object-top ${enVivoAhora ? "" : "opacity-70 grayscale-[35%]"}`} />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-muted-foreground">
                        <UserAvatar name={d.nombre} src={d.foto?.foto} seed={d.foto?.seed} size="lg" />
                        <span className="text-[11px]">{t("hr.donde.sinPantallazos")}</span>
                      </div>
                    )}
                    {pantallaUrl && camaraUrl && (
                      <img src={camaraUrl} alt="" loading="lazy" className="absolute right-2 top-2 h-12 w-16 rounded-control object-cover ring-1 ring-black/40" />
                    )}
                    {cuando && (
                      <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-medium tabular-nums text-white backdrop-blur">
                        {enVivoAhora && <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden />}
                        {enVivoAhora ? horaBogota(cuando) : t("hr.donde.ultimaHace", { h: horaBogota(cuando), d: duracion(cuando) })}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col gap-3 p-4">
                    <Quien f={f} d={d} />
                    <Detalles f={f} d={d} />
                    <div className="mt-auto flex items-center justify-end border-t border-border/40 pt-2.5">
                      <span className="inline-flex items-center gap-1 text-[13px] font-medium text-primary transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transform-none">
                        {t("hr.estado.verExpediente")}<ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {abierta && (
        <VisorCapturaMovil nombre={abierta.nombre || t("hr.noName")} captura={ultimas[abierta.user_id]}
          actividad={abierta.pantalla_que} actividadAt={abierta.pantalla_at}
          cargando={consultaFotos.isLoading} error={consultaFotos.isError}
          cerrar={() => setVisor(null)} reintentar={() => void consultaFotos.refetch()}
          expediente={() => navegar(`/hr/expediente/${abierta.user_id}`, { state: { volverA: "/hr/monitor-ia?t=donde" } })} />
      )}
    </MarcoArgos>
  );
}

type Datos = {
  tono: Tono;
  nombre: string;
  estado: string;
  pantalla: string;
  foto: { foto: string | null; seed: string | null } | undefined;
  desde: { hora: string; hace: string } | null;
  debia: string | null;
  turno: string | null;
  fueraHoy: string;
};

/** Su cara, su nombre y, en gris debajo, su estado con el puntito de su color. */
function Quien({ f, d }: { f: FilaDondeEsta; d: Datos }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <UserAvatar name={d.nombre} src={d.foto?.foto} seed={d.foto?.seed} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="break-words font-display text-[15px] font-semibold leading-snug text-foreground md:truncate">{d.nombre}</p>
        <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${PUNTO[d.tono]}`} aria-hidden />
          <span className="break-words md:truncate">{d.estado}</span>
        </p>
      </div>
      {f.pantalla_fuera_de_lugar && d.tono !== "gris" && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-destructive" aria-hidden />}
    </div>
  );
}

/** Los datos, uno por renglón y con su etiqueta: desde cuándo, qué tenía en
 *  pantalla, cuánto ha estado fuera hoy, a qué hora debía entrar o su turno. */
function Detalles({ f, d, movil }: { f: FilaDondeEsta; d: Datos; movil?: boolean }) {
  const { t } = useLanguage();
  const filas: Array<[string, string, boolean?]> = [];
  if (d.desde) filas.push([t("hr.donde.et.desde"), `${d.desde.hora} · ${d.desde.hace}`]);
  if (d.debia) filas.push([t("hr.donde.et.debia"), d.debia]);
  if (d.pantalla && d.tono !== "gris") filas.push([t("hr.donde.et.pantalla"), movil && f.pantalla_at ? `${horaUI(f.pantalla_at)} · ${d.pantalla}` : d.pantalla, !!f.pantalla_fuera_de_lugar]);
  if (d.fueraHoy) filas.push([t("hr.donde.et.fueraHoy"), d.fueraHoy]);
  if (d.turno && (d.tono === "gris" || !d.desde)) filas.push([t("hr.donde.et.turno"), d.turno]);
  if (filas.length === 0) return null;
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-xs leading-snug max-md:grid-cols-[minmax(0,32%)_minmax(0,1fr)] max-md:text-[13px]">
      {filas.map(([etiqueta, valor, ojo]) => (
        <div key={etiqueta} className="contents">
          <dt className="break-words text-muted-foreground md:whitespace-nowrap">{etiqueta}</dt>
          <dd className={`break-words tabular-nums md:truncate ${ojo ? "text-foreground" : "text-foreground/80"}`} title={valor}>
            {ojo && <span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-destructive align-middle" aria-hidden />}
            {valor}
          </dd>
        </div>
      ))}
    </dl>
  );
}
