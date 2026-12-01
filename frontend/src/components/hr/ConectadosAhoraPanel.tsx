import { useMemo, useState } from "react";
import { BarraCargando } from "@/components/ui/BarraCargando";
import { useNavigate } from "react-router-dom";
import { Radio, Loader2, RefreshCw } from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";
import { UserAvatar } from "@/components/UserAvatar";
import { useCapturasVivo } from "@/hooks/useCapturasVivo";
import { useSemaforos, PUNTO_SEM, type Semaforo } from "@/hooks/useSemaforos";
import { horaUI } from "@/lib/formatoHora";
import { PANEL } from "@/components/hr/PiezasPersona";
import { BOTON_ICONO, CARGANDO, CabezaBloque, type Casilla, FalloArgos, FranjaNumeros, MarcoArgos, VacioArgos } from "@/components/hr/PiezasArgos";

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

export function ConectadosAhoraPanel() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const { personas, cargando, error, refrescar } = useCapturasVivo();
  const { semaforoDe } = useSemaforos();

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
        .sort((a, b) => (Number(b.fueraDeLugar) - Number(a.fueraDeLugar)) || (a.ultima < b.ultima ? 1 : -1)),
    [personas, filtro, semPorPersona],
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
        icono={<Radio />}
        punto={personas.length > 0}
        titulo={t("hr.conectados.title")}
        sub={personas.length > 0 ? t("hr.conectados.contando", { n: personas.length }) : t("hr.conectados.sub")}
        derecha={
          <button type="button" onClick={() => void refrescar()} className={BOTON_ICONO} title={t("hr.pantallazos.reintentar")} aria-label={t("hr.pantallazos.reintentar")}>
            <RefreshCw className={`h-4 w-4 ${cargando ? "animate-spin" : ""}`} />
          </button>
        }
      />

      {/* LOS NÚMEROS SON LOS FILTROS (como en Shift): cada color del semáforo, con cuántos. */}
      {personas.length > 0 && !error && <FranjaNumeros casillas={casillas} etiqueta={t("hr.conectados.title")} />}

      {error ? (
        <FalloArgos texto={t("hr.pantallazos.error")} boton={t("hr.pantallazos.reintentar")} onReintentar={() => void refrescar()} />
      ) : cargando && personas.length === 0 ? (
        <BarraCargando />
      ) : personas.length === 0 ? (
        <VacioArgos icono={<Radio />}>{t("hr.conectados.vacio")}</VacioArgos>
      ) : orden.length === 0 ? (
        <VacioArgos icono={<Radio />}>{t("hr.conectados.sinEnFiltro")}</VacioArgos>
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
                  onClick={() => navigate(`/hr/expediente/${p.userId}`, { state: { volverA: "/hr/monitor-ia?t=ahora" } })}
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
    </MarcoArgos>
  );
}
