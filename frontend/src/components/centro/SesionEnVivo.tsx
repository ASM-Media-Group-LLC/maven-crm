import { Link } from "react-router-dom";
import { ArrowRight, Eye } from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";
import { UserAvatar } from "@/components/UserAvatar";
import type { AdminSessionRow } from "@/hooks/useCoworkSession";
import { tituloBonito } from "@/lib/tituloBonito";
import { PANEL, RENGLONES } from "@/components/hr/PiezasPersona";

// SALAS EN VIVO, BIEN HECHAS (Alvaro, 18/11/2026: «si lo vas a poner, ponerlo
// bien» → cada sala con las caras de quién está adentro). Las caras salen de
// LiveKit (quién está conectado de verdad, sin los que miran escondidos); si
// LiveKit no contestó, de las asignaciones de la sala. Las salas vacías van en
// una sola línea. «Mirar» abre la sesión de incógnito (solo admin).
// 29/11/2026: como las tarjetas de Cowork (título, el gris debajo, las salas en su
// panel con líneas finas y, abajo a la derecha tras una línea, la acción).

type Fotos = Record<string, { foto: string | null; seed: string | null }>;
const MAX_CARAS = 6;

export function SesionEnVivo({ s, fotos }: { s: AdminSessionRow; fotos: Fotos }) {
  const { t } = useLanguage();
  const activas = s.rooms.filter((r) => (r.online ?? 0) > 0);
  const vacias = s.rooms.filter((r) => (r.online ?? 0) === 0);
  const enLinea = s.online == null ? "–" : s.online;

  const conGente = (s.online ?? 0) > 0;

  return (
    <div className="tarjeta-ficha flex flex-col gap-3 p-4">
      <div className="min-w-0">
        <div className="truncate font-display text-[15px] font-semibold leading-snug" title={tituloBonito(s.name)}>{tituloBonito(s.name)}</div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
          <span className={`inline-flex items-center gap-1.5 tabular-nums ${conGente ? "font-medium text-success" : ""}`}>
            {conGente && <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden />}
            {t("cowork.common.online", { n: enLinea })}
          </span>
          <span aria-hidden>·</span>
          <span>{s.rooms.length === 1 ? t("cowork.page.oneRoom") : t("cowork.page.roomsCount", { n: s.rooms.length })}</span>
          {(s.hubOnline ?? 0) > 0 && (
            <>
              <span aria-hidden>·</span>
              <span className="tabular-nums">{t("dashboard.centro.hub")} {s.hubOnline}</span>
            </>
          )}
        </div>
      </div>

      {activas.length > 0 ? (
        <div className={PANEL}>
          <ul className={RENGLONES}>
            {activas.map((r) => {
              // Quién está: LiveKit si contestó; si no, las asignaciones (solo nombres).
              const caras = r.adentro
                ? r.adentro.map((p) => ({ clave: p.id, nombre: p.nombre, foto: fotos[p.id] }))
                : (r.gente ?? []).map((nombre) => ({ clave: nombre, nombre, foto: undefined }));
              const visibles = caras.slice(0, MAX_CARAS);
              const resto = Math.max(0, (r.online ?? caras.length) - visibles.length);
              return (
                <li key={r.id} className="flex items-center gap-2.5 px-3 py-2">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-success" aria-hidden />
                  <span className="min-w-0 flex-1 truncate text-[13px] font-medium" title={caras.map((c) => c.nombre).join(", ")}>
                    {tituloBonito(r.name)}
                  </span>
                  <span className="flex shrink-0 items-center">
                    <span className="flex -space-x-1.5">
                      {visibles.map((c) => (
                        <span key={c.clave} title={c.nombre} className="rounded-full ring-2 ring-card">
                          <UserAvatar name={c.nombre} src={c.foto?.foto} seed={c.foto?.seed} size="xs" />
                        </span>
                      ))}
                    </span>
                    {resto > 0 && <span className="ml-1.5 text-[11px] font-semibold tabular-nums text-muted-foreground">{t("dashboard.salas.mas", { n: resto })}</span>}
                  </span>
                  <span className="w-5 shrink-0 text-right text-xs font-semibold tabular-nums text-foreground/80">{r.online}</span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">{t("dashboard.salas.nadieAdentro")}</p>
      )}

      {/* Pie: las salas vacías a la izquierda, la acción a la derecha (como Cowork). */}
      <div className="flex items-center justify-between gap-3 border-t border-border/40 pt-2.5">
        <span className="min-w-0 truncate text-[11px] text-muted-foreground" title={vacias.map((r) => tituloBonito(r.name)).join(", ")}>
          {vacias.length === 0 ? "" : vacias.length === 1 ? t("dashboard.salas.vacia") : t("dashboard.salas.vacias", { n: vacias.length })}
        </span>
        <Link
          to={`/cowork?session=${s.id}&spy=1`}
          title={t("dashboard.salas.mirarSesion")}
          className="group inline-flex shrink-0 items-center gap-1 text-[13px] font-medium text-primary"
        >
          <Eye className="h-3.5 w-3.5" />{t("dashboard.salas.mirar")}
          <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transform-none" />
        </Link>
      </div>
    </div>
  );
}
