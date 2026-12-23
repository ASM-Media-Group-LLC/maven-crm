import { useMemo, useState } from "react";
import { BarraCargando } from "@/components/ui/BarraCargando";
import { useNavigate } from "react-router-dom";
import { ChevronRight, Monitor, Radio, RefreshCw, Search } from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import { useLanguage } from "@/hooks/useLanguage";
import { UserAvatar } from "@/components/UserAvatar";
import { useCapturasVivo, useImagenesEnVivo } from "@/hooks/useCapturasVivo";
import { useSemaforos, PUNTO_SEM, type Semaforo } from "@/hooks/useSemaforos";
import { horaUI } from "@/lib/formatoHora";
import { PANEL } from "@/components/hr/PiezasPersona";
import { BOTON_ICONO, CabezaBloque, type Casilla, FalloArgos, FranjaNumeros, MarcoArgos, VacioArgos } from "@/components/hr/PiezasArgos";
import { VisorCapturaMovil } from "@/components/hr/VisorCapturaMovil";

// CONECTADOS AHORA — el TABLERO DE PERSONAL de Argos (Álvaro, 02/11). NO es la
// muralla de fotos (eso es "Pantallazos en vivo"): aquí es QUIÉN está trabajando
// y en qué semáforo va cada quien, en lista limpia SIN pantallazos. Una fila por
// persona: su semáforo, su avatar, su nombre, qué sistema usa (IA) y su % de
// atención de hoy. Filtros por color para guiarse (ver solo los rojos, etc.).
// Clic en alguien → su expediente (ahí sí viven sus fotos). Se refresca solo.
//
// EL SEMÁFORO: el sí-o-no de un vistazo por persona, AHORA (lógica y colores
// compartidos en useSemaforos, iguales a los de Pantallazos en vivo):
// 🟢 trabajando · 🟡 pausa/ojo · 🔴 no está en lo suyo · ⚪ Argos aún no la juzga.

const normalizar = (valor: string) => valor.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export function ConectadosAhoraPanel() {
  const { t } = useLanguage();
  const movil = useIsMobile();
  const [busqueda, setBusqueda] = useState("");
  const [visor, setVisor] = useState<string | null>(null);
  const navigate = useNavigate();
  const { personas, cargando, error, refrescar } = useCapturasVivo(true, movil);
  const { semaforoDe } = useSemaforos();
  const abierta = movil && visor ? personas.find((p) => p.userId === visor) : null;
  const imagenes = useImagenesEnVivo(abierta);
  const texto = movil ? normalizar(busqueda) : "";
  const expediente = (id: string) => navigate(`/hr/expediente/${id}`, { state: { volverA: "/hr/monitor-ia?t=ahora" } });

  const labelSem: Record<Semaforo, string> = {
    verde: t("hr.sem.trabajando"),
    amarillo: t("hr.sem.pausa"),
    naranja: t("hr.sem.sinPantalla"),
    rojo: t("hr.sem.problema"),
    gris: t("hr.sem.esperando"),
  };

  // FILTRO por color del semáforo (Alvaro, 02/11): "todos" o un solo estado,
  // para guiarse rápido (p.ej. ver solo los rojos). Cada persona ya trae su
  // semáforo; contamos cuántos hay de cada color para las pastillas.
  const [filtro, setFiltro] = useState<Semaforo | "todos">("todos");
  const semPorPersona = useMemo(() => new Map(personas.map((p) => [p.userId, semaforoDe(p.userId, p.fueraDeLugar, p.veredicto, p.tienePantalla)])), [personas, semaforoDe]);
  const conteo = useMemo(() => {
    const c: Record<Semaforo, number> = { verde: 0, amarillo: 0, naranja: 0, rojo: 0, gris: 0 };
    for (const s of semPorPersona.values()) c[s]++;
    return c;
  }, [semPorPersona]);

  const orden = useMemo(
    () =>
      [...personas]
        .filter((p) => filtro === "todos" || semPorPersona.get(p.userId) === filtro)
        .filter((p) => !texto || normalizar(`${p.nombre} ${p.veredicto ?? ""}`).includes(texto))
        .sort((a, b) => (Number(b.fueraDeLugar) - Number(a.fueraDeLugar)) || b.ultima.localeCompare(a.ultima)),
    [personas, filtro, semPorPersona, texto],
  );
  // La hora como la eligió el dueño (AM/PM por defecto), no fija en español (29/11/2026).
  const horaDe = (iso: string) => horaUI(iso);

  const casillas: Casilla[] = ([
    { k: "todos", etq: t("hr.conectados.filtroTodos"), n: personas.length },
    { k: "rojo", etq: labelSem.rojo, n: conteo.rojo },
    { k: "naranja", etq: labelSem.naranja, n: conteo.naranja },
    { k: "amarillo", etq: labelSem.amarillo, n: conteo.amarillo },
    { k: "verde", etq: labelSem.verde, n: conteo.verde },
    { k: "gris", etq: labelSem.gris, n: conteo.gris },
  ] as Array<{ k: Semaforo | "todos"; etq: string; n: number }>).map((x) => ({
    k: x.k, etq: x.etq, valor: String(x.n),
    punto: x.k !== "todos" && x.n > 0 ? PUNTO_SEM[x.k] : null,
    elegida: filtro === x.k,
    onClick: () => setFiltro(filtro === x.k && x.k !== "todos" ? "todos" : x.k),
  }));

  return (
    <MarcoArgos>
      <CabezaBloque
        repiteLaPestana={movil}
        icono={<Radio />}
        punto={personas.length > 0}
        titulo={t("hr.conectados.title")}
        sub={movil ? (!error && !cargando ? t("hr.movil.capturas", { n: personas.length }) : null) : personas.length > 0 ? t("hr.conectados.contando", { n: personas.length }) : t("hr.conectados.sub")}
        derecha={
          <button type="button" onClick={() => void refrescar()} className={BOTON_ICONO} title={t("hr.pantallazos.reintentar")} aria-label={t("hr.pantallazos.reintentar")}>
            <RefreshCw className={`h-4 w-4 ${cargando ? "animate-spin" : ""}`} />
          </button>
        }
      />

      {movil && personas.length > 0 && !error && (
        <label className="relative block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)}
            placeholder={t("hr.movil.buscarActividad")} aria-label={t("hr.movil.buscarActividad")}
            className="h-11 w-full rounded-full border border-border/60 bg-transparent pl-9 pr-3 text-base placeholder:text-sm placeholder:text-muted-foreground" />
        </label>
      )}
      {/* LOS NÚMEROS SON LOS FILTROS (como en Shift): cada color del semáforo, con cuántos. */}
      {personas.length > 0 && !error && <FranjaNumeros casillas={casillas} etiqueta={t("hr.conectados.title")} />}

      {error ? (
        <FalloArgos texto={t("hr.pantallazos.error")} boton={t("hr.pantallazos.reintentar")} onReintentar={() => void refrescar()} />
      ) : cargando && personas.length === 0 ? (
        <BarraCargando />
      ) : personas.length === 0 ? (
        <VacioArgos icono={<Radio />}>{t(movil ? "hr.pantallazos.vacio" : "hr.conectados.vacio")}</VacioArgos>
      ) : orden.length === 0 ? (
        <VacioArgos icono={<Radio />}>{t(texto ? "hr.movil.sinResultados" : "hr.conectados.sinEnFiltro")}</VacioArgos>
      ) : movil ? (
        <ul className="divide-y divide-border/60">
          {orden.map((p) => {
            const sem = semPorPersona.get(p.userId) ?? "gris";
            const nombre = p.nombre || t("hr.noName");
            const marca = p.veredictoAt ?? p.ultima;
            return (
              <li key={p.userId} className="py-2 first:pt-0 last:pb-0">
                <button type="button" onClick={() => expediente(p.userId)}
                  aria-label={t("hr.pantallazos.verExpediente", { nombre })}
                  className="flex min-h-11 w-full items-center gap-2.5 text-left">
                  <UserAvatar name={nombre} src={p.avatarUrl} seed={p.avatarSeed} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block break-words font-display text-[15px] font-semibold">{nombre}</span>
                    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${PUNTO_SEM[sem]}`} aria-hidden />
                      {labelSem[sem]}
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                </button>
                {p.veredicto && <p className="mt-1 text-[13px] leading-snug text-foreground/85 [overflow-wrap:anywhere]">{p.veredicto}</p>}
                <div className="flex flex-wrap items-center justify-between gap-x-2">
                  <time dateTime={marca} className="text-xs tabular-nums text-muted-foreground">{horaDe(marca)}</time>
                  <button type="button" onClick={() => setVisor(p.userId)} className="inline-flex min-h-11 items-center gap-1.5 text-[13px] font-medium">
                    <Monitor className="h-4 w-4" />{t("hr.monia.verCaptura")}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        /* MURALLA DE CARAS (Alvaro, 04/11): una rejilla de caras, cada una con el punto
           de su semáforo, dentro del panel de adentro (el de la gente en Shift). Clic → su día. */
        <div className={`${PANEL} p-3`}>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
            {orden.map((p) => {
              const nombre = p.nombre || t("hr.noName");
              const sem = semPorPersona.get(p.userId) ?? "gris";
              return (
                <button
                  key={p.userId}
                  type="button"
                  onClick={() => expediente(p.userId)}
                  title={`${nombre} · ${labelSem[sem]}`}
                  className="group flex min-w-0 flex-col items-center gap-1.5 rounded-panel px-2 py-3 text-center transition-colors hover:bg-foreground/[0.04]"
                >
                  {/* La cara + el punto del semáforo */}
                  <span className="relative rounded-full p-0.5 ring-2 ring-border/60">
                    <UserAvatar name={nombre} src={p.avatarUrl} seed={p.avatarSeed} size="lg" />
                    <span className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-background ${PUNTO_SEM[sem]}`} aria-label={labelSem[sem]} role="img" />
                  </span>
                  <span className="w-full truncate text-xs font-semibold max-sm:line-clamp-2 max-sm:whitespace-normal max-sm:break-words max-sm:leading-tight">{nombre}</span>
                  <span className="w-full truncate text-[11px] text-muted-foreground max-sm:line-clamp-2 max-sm:whitespace-normal max-sm:leading-tight">{labelSem[sem]}</span>
                  <span className="text-[11px] tabular-nums text-muted-foreground/80">{horaDe(p.ultima)}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
      {abierta && (
        <VisorCapturaMovil nombre={abierta.nombre || t("hr.noName")} captura={{ ...abierta, ...imagenes.data }} actividad={abierta.veredicto}
          actividadAt={abierta.veredictoAt} error={!!error || imagenes.isError} cargando={imagenes.isLoading} cerrar={() => setVisor(null)}
          reintentar={() => { void refrescar(); void imagenes.refetch(); }} expediente={() => expediente(abierta.userId)} />
      )}
    </MarcoArgos>
  );
}
