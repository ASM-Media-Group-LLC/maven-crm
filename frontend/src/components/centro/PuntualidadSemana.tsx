import { useState } from "react";
import { Link } from "react-router-dom";
import { AlarmClock } from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";
import { UserAvatar } from "@/components/UserAvatar";
import { usePuntualidadSemana } from "@/hooks/usePuntualidadSemana";
import { useFotosDe } from "@/hooks/useHoyDelEquipo";
import { useEsDueno } from "@/hooks/useEsDueno";
import { useEsRh } from "@/hooks/useEsRh";
import { horaBogota } from "@/lib/llegadas";
import { CabezaBloque, FalloArgos, MarcoArgos } from "@/components/hr/PiezasArgos";
import { PANEL, RENGLONES, humano, sinMovimiento } from "@/components/hr/PiezasPersona";

// PUNTUALIDAD DE LA SEMANA (Alvaro, 18/11/2026: la gráfica de horas totales
// «no tiene ningún sentido» → cuántos llegaron tarde cada día, con el número a
// la vista; tocas un día y debajo salen quiénes, con a qué hora entraron).
// Una sola serie: barras finas con su cifra encima, hoy resaltado, sin leyenda.
// 29/11/2026: con la estética de Cowork y Shift (el marco, la cabecera con el ícono
// redondo, la gente en su panel con líneas finas y las columnas que crecen al entrar).

const nombreDia = (dia: string, idioma: string, largo = false) =>
  new Intl.DateTimeFormat(idioma === "es" ? "es" : "en", { weekday: largo ? "long" : "short", timeZone: "UTC" })
    .format(new Date(`${dia}T12:00:00Z`))
    .replace(".", "");

export function PuntualidadSemana() {
  const { t, language } = useLanguage();
  const { dias, cargando, fallo, reintentar } = usePuntualidadSemana(true);
  const [elegido, setElegido] = useState<string | null>(null);
  const { esDueno } = useEsDueno();
  const { esRh } = useEsRh();
  const puedeAbrir = esDueno === true || esRh === true;

  const dia = dias.find((d) => d.dia === elegido) ?? dias[dias.length - 1];
  const fotos = useFotosDe(dia ? dia.tarde.map((p) => p.userId) : []).data ?? {};
  const max = Math.max(1, ...dias.map((d) => d.tarde.length));
  const total = dias.reduce((s, d) => s + d.tarde.length, 0);

  const quieto = sinMovimiento();

  return (
    <MarcoArgos>
      <CabezaBloque icono={<AlarmClock />} titulo={t("dashboard.puntualidad.titulo")} sub={t("dashboard.puntualidad.sub")} />

      {fallo ? (
        <FalloArgos texto={t("dashboard.centro.fallo").trim()} boton={t("dashboard.centro.reintentar")} onReintentar={reintentar} />
      ) : cargando ? (
        <div className="flex h-36 items-end gap-3 px-1">
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="flex-1 animate-pulse rounded-t-md bg-muted" style={{ height: `${25 + ((i * 37) % 50)}%` }} />
          ))}
        </div>
      ) : (
        <>
          <div className="flex h-36 items-end gap-2 px-1 sm:gap-3" role="group" aria-label={t("dashboard.puntualidad.titulo")}>
            {dias.map((d, i) => {
              const activo = dia?.dia === d.dia;
              const n = d.tarde.length;
              return (
                <button
                  key={d.dia}
                  type="button"
                  onClick={() => setElegido(d.dia)}
                  aria-pressed={activo}
                  aria-label={t("dashboard.puntualidad.verDia", { dia: nombreDia(d.dia, language, true) })}
                  className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5 rounded-lg pt-1 outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                >
                  <span className={`font-display text-sm font-semibold tabular-nums ${activo ? "text-foreground" : "text-foreground/70"}`}>{n}</span>
                  {/* Ámbar = llegó tarde, el mismo de la leyenda de Shift; crece desde abajo al entrar. */}
                  <span
                    className={`w-full max-w-[34px] rounded-t-md transition-colors ${quieto ? "" : "argos-columna"} ${
                      n === 0 ? "bg-foreground/10" : activo ? "bg-warning" : "bg-warning/45 group-hover:bg-warning/70"
                    }`}
                    style={{ height: n === 0 ? "3px" : `${Math.max(8, (n / max) * 100)}%`, ["--retraso" as string]: `${i * 50}ms` }}
                  />
                  <span className={`text-[11px] font-semibold ${activo ? "text-foreground" : d.esHoy ? "text-primary" : "text-muted-foreground"}`}>
                    {nombreDia(d.dia, language)}
                  </span>
                  <span className="-mt-1 text-[10px] tabular-nums text-muted-foreground">{t("dashboard.puntualidad.deLlegaron", { n: d.llegaron })}</span>
                </button>
              );
            })}
          </div>

          {/* Quiénes, del día elegido (por defecto hoy): en su panel, con líneas finas. */}
          {dia && (
            <div className="flex flex-col gap-2">
              {/* En oración, sin la «ceja» en mayúsculas (contrato de diseño). */}
              <p className="px-1 text-xs font-medium text-muted-foreground">
                {dia.esHoy ? t("dashboard.puntualidad.hoy") : t("dashboard.puntualidad.elDia", { dia: nombreDia(dia.dia, language, true) })} · <span className="tabular-nums">{dia.tarde.length}</span>
              </p>
              {dia.tarde.length === 0 ? (
                <p className="rounded-card border border-dashed border-border/50 px-4 py-3 text-xs text-muted-foreground">{total === 0 ? t("dashboard.puntualidad.semanaLimpia") : t("dashboard.puntualidad.nadie")}</p>
              ) : (
                <div className={PANEL}>
                  <ul className={RENGLONES}>
                    {dia.tarde.map((p) => {
                      const foto = fotos[p.userId];
                      const cuerpo = (
                        <>
                          <UserAvatar name={p.nombre} src={foto?.foto} seed={foto?.seed} size="sm" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13px] font-medium">{p.nombre}</span>
                            <span className="block truncate text-[11px] tabular-nums text-muted-foreground">
                              {t("dashboard.puntualidad.entroDebia", { h: horaBogota(p.llegoAt), e: p.entrada })}
                            </span>
                          </span>
                          {/* Números humanos: «+23 min», «+1 h», «+1½ h» (nunca «+1 h 05»). */}
                          <span className="shrink-0 rounded-full bg-warning/15 px-2 py-0.5 text-xs font-semibold tabular-nums text-warning dark:bg-warning/45 dark:text-foreground">
                            {t("dashboard.centro.cuantoTarde", { d: humano(t, p.tardeMin) })}
                          </span>
                        </>
                      );
                      return (
                        <li key={p.userId}>
                          {puedeAbrir ? (
                            <Link to={`/hr/expediente/${p.userId}?dia=${dia.dia}`} state={{ volverA: "/dashboard" }}
                              className="flex items-center gap-2.5 px-3 py-2 transition-colors hover:bg-foreground/[0.04]">
                              {cuerpo}
                            </Link>
                          ) : (
                            <div className="flex items-center gap-2.5 px-3 py-2">{cuerpo}</div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </MarcoArgos>
  );
}
