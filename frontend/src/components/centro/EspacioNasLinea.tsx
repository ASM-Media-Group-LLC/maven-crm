import { Link } from "react-router-dom";
import { ArrowRight, HardDrive, Loader2, RefreshCw } from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";
import { pctUsado, tamanoNas, tonoDelNas, type ResumenNas } from "@/lib/espacioNas";
import { RUTA_ESPACIO_NAS, useResumenNas } from "./EspacioNasBloque";
import { CabezaBloque, MarcoArgos } from "@/components/hr/PiezasArgos";
import { sinMovimiento } from "@/components/hr/PiezasPersona";

// EL NAS EN EL CENTRO DE OPERACIONES, CERRADO (Alvaro, 10/11/2026): "no quiero
// que venga todo abierto... quiero un botón para entrar a ver más adentro". Una
// sola línea con lo justo y «Entrar al NAS». Si pasa del 80 % se pone en
// amarillo (rojo al 90 %) para verlo sin entrar. Solo dueño/admin.
// 29/11/2026: con la cabecera de Cowork/Shift (ícono redondo, título, el gris debajo)
// y «Entrar al NAS» como píldora fina; la barra se llena al entrar.

const TONO_TEXTO = { ok: "text-muted-foreground", atento: "text-warning", urgente: "text-destructive" } as const;
const TONO_BARRA = { ok: "bg-foreground/50", atento: "bg-warning", urgente: "bg-destructive" } as const;

export default function EspacioNasLinea() {
  const { puede, q } = useResumenNas();
  if (!puede) return null;
  return <EspacioNasLineaVista resumen={q.data} cargando={q.isLoading} fallo={q.isError} onReintentar={() => void q.refetch()} />;
}

export function EspacioNasLineaVista({ resumen: r, cargando, fallo, onReintentar }: {
  resumen: ResumenNas | undefined; cargando: boolean; fallo: boolean; onReintentar: () => void;
}) {
  const { t, language } = useLanguage();
  const pct = r && !r.sin_muestras ? pctUsado(r) : 0;
  const tono = tonoDelNas(pct);

  const quieto = sinMovimiento();

  const estado = cargando ? <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
    : fallo ? (
      <button type="button" onClick={onReintentar} className="inline-flex items-center gap-1 text-xs text-destructive hover:underline">
        <RefreshCw className="h-3 w-3" />{t("dashboard.centro.nas.fallo")}
      </button>
    ) : r && !r.sin_muestras ? (
      <span className={`tabular-nums ${TONO_TEXTO[tono]}`}>
        {t("dashboard.centro.nas.linea", { usado: tamanoNas(r.usado, language), total: tamanoNas(r.total, language), pct: Math.round(pct) })}
      </span>
    ) : null;

  return (
    <MarcoArgos>
      <CabezaBloque
        icono={<HardDrive />}
        titulo={t("dashboard.centro.nas.titulo")}
        sub={estado}
        derecha={
          <Link to={RUTA_ESPACIO_NAS} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-border/60 px-3.5 text-xs font-medium transition-colors hover:bg-foreground/[0.05]">
            {t("dashboard.centro.nas.entrar")}<ArrowRight className="h-3.5 w-3.5" />
          </Link>
        }
      />
      {r && !r.sin_muestras && (
        <div className="mx-1 h-1.5 overflow-hidden rounded-full bg-foreground/[0.07]">
          <div className={`h-full rounded-full ${TONO_BARRA[tono]} ${quieto ? "" : "shift-barra"}`} style={{ width: `${Math.min(100, pct)}%` }} />
        </div>
      )}
    </MarcoArgos>
  );
}
