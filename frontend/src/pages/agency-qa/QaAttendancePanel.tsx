import { useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Clock, CalendarClock, AlertTriangle, Users, CheckCircle2, LogIn } from "lucide-react";
import { useQaAttendance, type QaRole } from "./useQaHubstaff";
import { useHubstaffSyncStatus } from "./chatters-qa/useHubstaffEffort";
import { periodLabel } from "./chatters-qa/useChatterScorecards";
import { useLanguage } from "@/hooks/useLanguage";
import { ConFormato } from "@/pages/admin/ConFormato";
import type { TranslationKey } from "@/lib/i18n";
import { haceCuanto } from "./haceCuanto";

// Panel GENÉRICO de Asistencia (check-in + puntualidad) — idéntico para los 4 QA por rol.
// Deriva el turno de la 1ª actividad de Hubstaff (vista v_qa_attendance, management-only).
// Tolerancia 10 min = a tiempo (llegar antes cuenta a tiempo).

const hhmm = (min: number | null | undefined) => {
  if (min == null) return "—";
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

// La columna `turno` de v_qa_attendance llega como texto en español. Es dato (no se
// cambia), pero se muestra en el idioma de la interfaz; uno que no esté aquí se ve tal cual.
const TURNO_KEY: Record<string, TranslationKey> = {
  "Según horario propio": "agencyQa.shift.own",
  "Madrugada · 12am–8am": "agencyQa.shift.night",
  "Mañana · 8am–4pm": "agencyQa.shift.morning",
  "Tarde · 4pm–12am": "agencyQa.shift.afternoon",
};

type Traductor = (k: TranslationKey, p?: Record<string, string | number>) => string;

export default function QaAttendancePanel({ role }: { role: QaRole }) {
  const { t, language } = useLanguage();
  const { data: rows = [], isLoading } = useQaAttendance(role);
  const { data: sync } = useHubstaffSyncStatus();

  const stats = useMemo(() => {
    if (!rows.length) return null;
    const avgPunct = Math.round(rows.reduce((s, r) => s + (r.pct_a_tiempo ?? 0), 0) / rows.length);
    const totalTard = rows.reduce((s, r) => s + (r.tardanzas ?? 0), 0);
    const aRevisar = rows.filter((r) => (r.pct_a_tiempo ?? 100) < 80).length;
    return { count: rows.length, avgPunct, totalTard, aRevisar, period: rows[0].period };
  }, [rows]);

  if (isLoading) {
    return <Card><CardContent className="p-6 text-sm text-muted-foreground">{t("agencyQa.attendance.loading")}</CardContent></Card>;
  }

  if (!rows.length) {
    return (
      <Card>
        <CardContent className="space-y-2 p-6 text-sm text-muted-foreground">
          <div className="flex items-center gap-2 font-medium text-foreground"><CalendarClock className="h-4 w-4" /> {t("agencyQa.tab.attendance")}</div>
          <ConFormato texto={t("agencyQa.attendance.empty")} piezas={{ code: <code>hubstaff-bridge</code> }} />
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-lg font-semibold">
            <CalendarClock className="h-4 w-4 text-emerald-500" /> {t("agencyQa.attendance.title")}
          </h3>
          <p className="text-sm text-muted-foreground">
            {t("agencyQa.attendance.subtitle", { period: stats ? periodLabel(stats.period, language) : "" })}
          </p>
        </div>
        <span className="text-xs text-muted-foreground">{t("agencyQa.sync.synced", { when: haceCuanto(sync?.last_sync_at ?? null, t) })}</span>
      </div>

      {stats && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatCard icon={Users} label={t("agencyQa.people")} value={String(stats.count)} />
          <StatCard icon={CheckCircle2} label={t("agencyQa.attendance.avgPunctuality")} value={`${stats.avgPunct}%`}
            tone={stats.avgPunct >= 90 ? "ok" : stats.avgPunct >= 75 ? "warn" : "bad"} />
          <StatCard icon={Clock} label={t("agencyQa.attendance.lateTotal")} value={String(stats.totalTard)}
            tone={stats.totalTard ? "warn" : "ok"} />
          <StatCard icon={AlertTriangle} label={t("agencyQa.attendance.toReview")} value={String(stats.aRevisar)}
            tone={stats.aRevisar ? "bad" : "ok"} />
        </div>
      )}

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="tabla-movil w-full min-w-[680px] text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-muted-foreground">
                  <th data-movil="titulo" className="px-4 py-3 text-left font-semibold">{t("agencyQa.person")}</th>
                  <th className="px-3 py-3 text-left font-semibold">{t("agencyQa.attendance.shift")}</th>
                  <th className="px-3 py-3 text-right font-semibold">{t("common.days")}</th>
                  <th className="px-3 py-3 text-right font-semibold"><LogIn className="inline h-3 w-3" /> {t("agencyQa.attendance.checkIn")}</th>
                  <th className="px-3 py-3 text-right font-semibold">{t("agencyQa.attendance.onTime")}</th>
                  <th className="px-3 py-3 text-right font-semibold">{t("agencyQa.attendance.late")}</th>
                  <th className="px-3 py-3 text-right font-semibold">{t("agencyQa.attendance.avgDelay")}</th>
                  <th data-movil="linea" className="px-4 py-3 text-left font-semibold">{t("common.status")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const pct = r.pct_a_tiempo ?? 0;
                  const smallSample = (r.dias ?? 0) < 4;
                  const pctTone = pct >= 90 ? "text-success" : pct >= 80 ? "text-warning" : "text-destructive";
                  const rowTint = pct < 80 ? "bg-destructive/5" : "";
                  return (
                    <tr key={r.hubstaff_user_id} className={`border-b border-border/60 ${rowTint}`}>
                      <td className="px-4 py-2.5 font-medium">{r.name}</td>
                      <td className="px-3 py-2.5 text-muted-foreground">{r.turno ? (TURNO_KEY[r.turno] ? t(TURNO_KEY[r.turno]) : r.turno) : "—"}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">{r.dias}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{hhmm(r.checkin_prom_min)}</td>
                      <td className={`px-3 py-2.5 text-right font-semibold tabular-nums ${pctTone}`}>{pct}%</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">{r.tardanzas || "—"}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">
                        {r.min_tarde_prom != null ? `+${r.min_tarde_prom}m` : "—"}
                      </td>
                      <td className="px-4 py-2.5">{statusPill(t, pct, smallSample)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <p className="px-1 text-[11px] leading-relaxed text-muted-foreground">
        <ConFormato texto={t("agencyQa.attendance.footnote")} />
      </p>
    </div>
  );
}

function statusPill(t: Traductor, pct: number, smallSample: boolean) {
  if (smallSample) {
    return <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">{t("agencyQa.attendance.littleData")}</span>;
  }
  if (pct < 80) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-destructive/15 px-2 py-0.5 text-[11px] font-medium text-destructive">
        <AlertTriangle className="h-3 w-3" /> {t("agencyQa.attendance.unpunctual")}
      </span>
    );
  }
  if (pct >= 100) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-success/15 px-2 py-0.5 text-[11px] font-medium text-success">
        <CheckCircle2 className="h-3 w-3" /> {t("agencyQa.attendance.punctual")}
      </span>
    );
  }
  return <span className="text-[11px] text-muted-foreground">—</span>;
}

function StatCard({ icon: Icon, label, value, tone }: { icon: any; label: string; value: string; tone?: "ok" | "warn" | "bad" }) {
  const toneCls =
    tone === "warn" ? "bg-warning/15 text-warning"
    : tone === "bad" ? "bg-destructive/15 text-destructive"
    : "bg-muted text-muted-foreground";
  return (
    <Card>
      <CardContent className="flex items-center gap-3 p-3">
        <div className={`rounded-lg p-2 ${toneCls}`}><Icon className="h-4 w-4" /></div>
        <div>
          <div className="text-xs text-muted-foreground">{label}</div>
          <div className="text-lg font-bold leading-tight">{value}</div>
        </div>
      </CardContent>
    </Card>
  );
}
