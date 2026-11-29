import { Link } from "react-router-dom";
import { format } from "date-fns";
import { Loader2 } from "lucide-react";
import { PANEL, RENGLONES } from "@/components/hr/PiezasPersona";
import { FalloArgos, FranjaNumeros } from "@/components/hr/PiezasArgos";
import { UserAvatar } from "@/components/UserAvatar";
import { useLanguage } from "@/hooks/useLanguage";
import { useFormato } from "@/hooks/useFormato";
import { useFotosCaso, useReporteRrhh } from "@/hooks/useCasosArgos";
import { type FilaReporte, type Veredicto, ETIQUETA_VEREDICTO, fechaDeDia, tonoVeredicto } from "@/lib/casosArgos";
import type { TranslationKey } from "@/lib/i18n";

// El reporte limpio de RR. HH. (19/11/2026): lo que el dueño recibe a las 9 am.
// Cuatro números arriba (como tiles, no anillos) y la lista por veredicto, con
// lo que pasó, la frase de RR. HH. y quién lo decidió.

const GRUPOS: Array<{ v: Veredicto | null; titulo: TranslationKey }> = [
  { v: "cometio", titulo: "hr.casos.rep.cometieron" },
  { v: null, titulo: "hr.casos.rep.sinRevisar" },
  { v: "justificado", titulo: "hr.casos.rep.justificados" },
  { v: "no_cometio", titulo: "hr.casos.rep.sinFalta" },
];

function Fila({ r }: { r: FilaReporte }) {
  const { t } = useLanguage();
  const fotos = useFotosCaso(r.veredicto === "cometio" && r.foto_path ? [r.foto_path] : []);
  const url = r.foto_path ? fotos.data?.[r.foto_path] : undefined;
  return (
    <li className="flex items-start gap-3 px-4 py-3.5">
      <UserAvatar name={r.nombre ?? "?"} size="sm" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <Link to={`/argos/caso/${r.id}`} className="truncate text-sm font-semibold text-foreground hover:underline">{r.nombre}</Link>
          {r.puesto && <span className="truncate text-xs text-muted-foreground">{r.puesto}</span>}
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground">{r.que}</p>
        {r.frase && (
          <p className="mt-1 text-sm text-foreground">
            «{r.frase}» <span className="text-xs text-muted-foreground">— {r.juez ?? "RR. HH."}{r.corregido ? ` · ${t("hr.casos.corregido")}` : ""}</span>
          </p>
        )}
      </div>
      {url && <img src={url} alt="" loading="lazy" className="hidden h-12 w-20 shrink-0 rounded-control border border-border/50 object-cover sm:block" />}
    </li>
  );
}

export function ReporteRrhhVista({ dia }: { dia: string }) {
  const { t } = useLanguage();
  const f = useFormato();
  const q = useReporteRrhh(dia);

  if (q.isLoading) return <div className="flex justify-center p-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  if (q.isError || !q.data) {
    return (
      <FalloArgos texto={t("hr.casos.errorCargar")} boton={t("hr.casos.reintentar")} onReintentar={() => void q.refetch()} />
    );
  }
  const r = q.data;
  return (
    // Sin caja de más (29/11/2026): va dentro del marco de la pestaña, como en Shift.
    <section className="flex flex-col gap-4">
      <header className="px-1">
        <h3 className="text-sm font-semibold text-foreground">{t("hr.casos.rep.titulo")}</h3>
        <p className="mt-0.5 text-xs text-muted-foreground"><span className="capitalize">{format(fechaDeDia(dia), "EEEE d MMMM yyyy", { locale: f.fechas })}</span> · {t("hr.casos.rep.nCasos", { n: r.total })}</p>
      </header>
      {/* Los cuatro números, en la franja de Shift; el puntito con el color del veredicto. */}
      <FranjaNumeros casillas={([
        ["cometio", r.cometio, "hr.casos.rep.cometieron"],
        ["sin", r.sin_revisar, "hr.casos.rep.sinRevisar"],
        ["justificado", r.justificado, "hr.casos.rep.justificados"],
        ["no_cometio", r.no_cometio, "hr.casos.rep.sinFalta"],
      ] as Array<[Veredicto | "sin", number, TranslationKey]>).map(([v, n, etq]) => ({
        k: v, etq: t(etq), valor: String(n), punto: n > 0 ? tonoVeredicto(v === "sin" ? null : v).punto : null,
      }))} />
      {r.total === 0 ? (
        <p className="text-sm text-muted-foreground">{t("hr.casos.rep.vacio")}</p>
      ) : GRUPOS.map((g) => {
        const filas = r.casos.filter((c) => (c.veredicto ?? null) === g.v);
        if (filas.length === 0) return null;
        const tono = tonoVeredicto(g.v);
        return (
          <div key={g.v ?? "sin"} className="flex flex-col gap-2">
            <h4 className="flex items-center gap-2 px-1 text-xs font-medium text-muted-foreground">
              <span className={`h-1.5 w-1.5 rounded-full ${tono.punto}`} />{t(g.titulo)} · {filas.length}
            </h4>
            <ul className={`${PANEL} ${RENGLONES}`}>
              {filas.map((x) => <Fila key={x.id} r={x} />)}
            </ul>
          </div>
        );
      })}
      <p className="px-1 text-[11px] text-muted-foreground">{t("hr.casos.rep.nota", { v: t(ETIQUETA_VEREDICTO.cometio) })}</p>
    </section>
  );
}
