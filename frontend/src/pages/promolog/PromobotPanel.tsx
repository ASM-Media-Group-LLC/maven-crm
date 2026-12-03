import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { enHoras } from "@/lib/duracion";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useFormato } from "@/hooks/useFormato";
import type { Formato } from "@/lib/formato";
import { useLanguage } from "@/hooks/useLanguage";
import { traducir, type TranslationKey } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import {
  Play, RefreshCw, Loader2, Search, Bot, CheckCircle2, XCircle, Clock,
  AlertTriangle, Users, Zap, DollarSign, Activity, Trash2, ScanLine, ChevronDown,
} from "lucide-react";

// PromobotPanel — control manual del pipeline de verificación de Promolog.
// IG se escanea desde la extensión de Chrome (promolog-ingest-stories), que corre
// en el navegador del operador y NO se dispara desde acá. Este panel dispara los
// scanners server-side de X/Telegram/Facebook. Un admin puede:
//   1. Lanzar un análisis AHORA (todas las elegibles o un subconjunto).
//   2. Ver las corridas recientes con su estado en vivo.
// (La edición del horario del cron llega en una sección aparte que necesita
// los RPC de pg_cron — ver migración promolog_cron_admin.)
//
// El dispatch valida admin/manager/owner por JWT, así que el backend es la
// fuente de verdad de permisos; acá solo mostramos el panel a management.

interface EligibleCreator {
  id: string;
  name: string | null;
  artistic_name: string | null;
  instagram_handle: string;
}

interface DispatchRun {
  id: string;
  started_at: string;
  finished_at: string | null;
  status: string;
  apify_run_id: string | null;
  creators_count: number;
  creators_succeeded: number;
  creators_failed: number;
  entries_created: number;
  cost_usd: number | null;
  dispatched_by: string | null;
  error: string | null;
  // payload guardado por el dispatch: creator_ids[i] ↔ input.usernames[i]
  // (mismo chunk, mismo orden) → permite el drill-down "qué modelos entraron".
  payload: { input?: { usernames?: string[] }; creator_ids?: string[] } | null;
}

interface PipelineHealth {
  costToday: number;
  cost7d: number;
  cost30d: number;
  runs30: number;
  runsOk30: number;
  runsBad30: number;       // timeout + failed
  zeroEntryRuns30: number; // corridas terminadas con 0 entries (desperdicio)
  wastedCost30: number;    // costo de esas corridas
  lastSuccessAt: string | null;
  scannedToday: number;    // creadoras distintas con entry hoy
  scannedTodayIds: Set<string>; // sus creator_ids (para detectar caídas)
}

const RUNS_LIMIT = 15;
const ACTIVE_POLL_MS = 15_000;
// El cron corre 1×/día → si la última corrida exitosa fue hace más que esto, algo se cayó.
const STALE_HOURS = 26;

// Estados que cuentan como "todavía trabajando" → mientras haya uno así,
// refrescamos la tabla cada 15s para ver cuando termina.
const ACTIVE_STATUSES = new Set(["pending", "running"]);

// La clave (pending, running…) es el `status` de promolog_dispatch_runs; solo el
// rótulo se traduce, al dibujar.
const statusMeta: Record<string, { labelKey: TranslationKey; variant: "success-soft" | "destructive-soft" | "warning-soft" | "secondary-soft"; Icon: typeof CheckCircle2 }> = {
  pending: { labelKey: "common.pending", variant: "secondary-soft", Icon: Clock },
  running: { labelKey: "promolog.runRunning", variant: "secondary-soft", Icon: Loader2 },
  succeeded: { labelKey: "promolog.runOk", variant: "success-soft", Icon: CheckCircle2 },
  partial: { labelKey: "promolog.runPartial", variant: "warning-soft", Icon: AlertTriangle },
  failed: { labelKey: "promolog.runFailed", variant: "destructive-soft", Icon: XCircle },
  timeout: { labelKey: "promolog.runTimeout", variant: "destructive-soft", Icon: XCircle },
};

const fmtTime = (iso: string, f: Formato) => {
  try {
    return new Date(iso).toLocaleString(f.intl("es-CO"), { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  } catch {
    return iso.slice(0, 16).replace("T", " ");
  }
};

const creatorLabel = (c: EligibleCreator) =>
  c.artistic_name || c.name || c.instagram_handle;

// Redes que se pueden escanear a mano + la edge function de cada una. IG NO tiene
// fn: se escanea desde la extensión de Chrome (promolog-ingest-stories) y este panel
// solo informa. Las demás corren su scanner server-side con only_creator_ids.
// El rótulo de IG ("Instagram (extensión)") se traduce al dibujar: ver netLabel().
const NET_OPTIONS: Array<{ key: string; label: string; fn: string }> = [
  { key: "instagram", label: "Instagram", fn: "" },
  { key: "x", label: "X", fn: "x-scan" },
  { key: "telegram", label: "Telegram", fn: "telegram-scan" },
  { key: "facebook", label: "Facebook", fn: "fb-scan" },
];
const NET_LABEL: Record<string, string> = Object.fromEntries(NET_OPTIONS.map((n) => [n.key, n.label]));

const PromobotPanel = () => {
  const f = useFormato();
  const { t } = useLanguage();
  const { toast } = useToast();
  const netLabel = (k: string) => (k === "instagram" ? t("promolog.instagramExtension") : NET_LABEL[k] ?? k);

  const [creators, setCreators] = useState<EligibleCreator[]>([]);
  const [runs, setRuns] = useState<DispatchRun[]>([]);
  const [loadingCreators, setLoadingCreators] = useState(true);
  const [loadingRuns, setLoadingRuns] = useState(true);
  const [runsLimit, setRunsLimit] = useState(RUNS_LIMIT);
  const [runFilter, setRunFilter] = useState<"all" | "error" | "ok">("all");
  // Redes a escanear en el lanzamiento manual (IG por default).
  const [selectedNetworks, setSelectedNetworks] = useState<Set<string>>(new Set(["instagram"]));
  const toggleNet = (k: string) =>
    setSelectedNetworks((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k); else next.add(k);
      return next;
    });

  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set()); // por instagram_handle

  const [launching, setLaunching] = useState(false);
  // scope del diálogo de confirmación: "all" | "selected" | "fallen" | null
  const [confirmScope, setConfirmScope] = useState<"all" | "selected" | "fallen" | null>(null);
  // corrida cuyo detalle de modelos se está viendo (drill-down de "Modelos").
  const [runModels, setRunModels] = useState<DispatchRun | null>(null);

  // Salud del pipeline (agregados de los últimos 30d de corridas + cobertura de hoy).
  const [health, setHealth] = useState<PipelineHealth | null>(null);

  // ── Fetchers ──────────────────────────────────────────────────────────────
  const fetchCreators = useCallback(async () => {
    setLoadingCreators(true);
    // (supabase as any): la vista es nueva y aún no está en los tipos generados.
    const { data, error } = await (supabase as any)
      .from("v_promolog_eligible_creators")
      .select("id, name, artistic_name, instagram_handle");
    if (error) {
      toast({ title: traducir("promolog.errorLoadingModels"), description: error.message, variant: "destructive" });
    } else {
      setCreators((data ?? []) as EligibleCreator[]);
    }
    setLoadingCreators(false);
  }, [toast]);

  const fetchRuns = useCallback(async () => {
    let q = (supabase as any)
      .from("promolog_dispatch_runs")
      .select("id, started_at, finished_at, status, apify_run_id, creators_count, creators_succeeded, creators_failed, entries_created, cost_usd, dispatched_by, error, payload")
      .order("started_at", { ascending: false });
    if (runFilter === "error") q = q.in("status", ["timeout", "failed", "partial"]);
    else if (runFilter === "ok") q = q.eq("status", "succeeded");
    q = q.limit(runsLimit);
    const { data, error } = await q;
    if (error) {
      toast({ title: traducir("promolog.errorLoadingRuns"), description: error.message, variant: "destructive" });
    } else {
      setRuns((data ?? []) as DispatchRun[]);
    }
    setLoadingRuns(false);
  }, [toast, runsLimit, runFilter]);

  // Agregados de salud: 30d de corridas (costo, éxito, desperdicio, última OK) +
  // cobertura de hoy (creadoras distintas con entry). Solo cubre el pipeline de IG
  // (promolog_dispatch_runs); X/Telegram/Facebook corren en sus propios crons.
  const fetchHealth = useCallback(async () => {
    const now = Date.now();
    const since30 = new Date(now - 30 * 86_400_000).toISOString();
    const startToday = new Date();
    startToday.setHours(0, 0, 0, 0);

    const { data: r } = await (supabase as any)
      .from("promolog_dispatch_runs")
      .select("started_at, finished_at, status, entries_created, cost_usd")
      .gte("started_at", since30);
    const rows = (r ?? []) as Array<{ started_at: string; finished_at: string | null; status: string; entries_created: number | null; cost_usd: number | null }>;

    const ms7 = now - 7 * 86_400_000;
    const msToday = startToday.getTime();
    const costSince = (ms: number) =>
      rows.filter((x) => new Date(x.started_at).getTime() >= ms).reduce((s, x) => s + (x.cost_usd ?? 0), 0);
    const terminal = rows.filter((x) => !ACTIVE_STATUSES.has(x.status));
    const zero = terminal.filter((x) => (x.entries_created ?? 0) === 0);
    const lastSuccessAt = rows
      .filter((x) => x.status === "succeeded" && x.finished_at)
      .map((x) => x.finished_at as string)
      .sort()
      .pop() ?? null;

    const { data: e } = await (supabase as any)
      .from("promolog_entries")
      .select("creator_id")
      .gte("created_at", startToday.toISOString());
    const scannedSet = new Set<string>((e ?? []).map((x: any) => x.creator_id).filter(Boolean));

    setHealth({
      costToday: costSince(msToday),
      cost7d: costSince(ms7),
      cost30d: costSince(now - 30 * 86_400_000),
      runs30: rows.length,
      runsOk30: rows.filter((x) => x.status === "succeeded").length,
      runsBad30: rows.filter((x) => x.status === "timeout" || x.status === "failed").length,
      zeroEntryRuns30: zero.length,
      wastedCost30: zero.reduce((s, x) => s + (x.cost_usd ?? 0), 0),
      lastSuccessAt,
      scannedToday: scannedSet.size,
      scannedTodayIds: scannedSet,
    });
  }, []);

  useEffect(() => {
    fetchCreators();
    fetchRuns();
    fetchHealth();
  }, [fetchCreators, fetchRuns, fetchHealth]);

  // Auto-refresh mientras haya una corrida activa.
  const hasActiveRun = useMemo(() => runs.some((r) => ACTIVE_STATUSES.has(r.status)), [runs]);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => {
    if (hasActiveRun && !pollRef.current) {
      pollRef.current = setInterval(fetchRuns, ACTIVE_POLL_MS);
    } else if (!hasActiveRun && pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
    return () => {
      if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
    };
  }, [hasActiveRun, fetchRuns]);

  // ── Selección de modelos ────────────────────────────────────────────────
  const filteredCreators = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return creators;
    return creators.filter((c) =>
      creatorLabel(c).toLowerCase().includes(q) || c.instagram_handle.toLowerCase().includes(q),
    );
  }, [creators, search]);

  // id → creador, para resolver nombres en el drill-down de una corrida.
  const creatorsById = useMemo(() => {
    const m = new Map<string, EligibleCreator>();
    for (const c of creators) m.set(c.id, c);
    return m;
  }, [creators]);

  // Lista de modelos de la corrida abierta: zip creator_ids ↔ usernames del
  // payload. Resolvemos el nombre artístico si el creador sigue cargado; sino
  // caemos al @handle que quedó guardado en el payload (creadora ya no elegible).
  const runModelsList = useMemo(() => {
    const p = runModels?.payload;
    if (!p) return [] as Array<{ key: string; label: string; handle: string; resolved: boolean }>;
    const ids = p.creator_ids ?? [];
    const handles = p.input?.usernames ?? [];
    const n = Math.max(ids.length, handles.length);
    const out: Array<{ key: string; label: string; handle: string; resolved: boolean }> = [];
    for (let i = 0; i < n; i++) {
      const id = ids[i];
      const c = id ? creatorsById.get(id) : undefined;
      const handle = (handles[i] ?? c?.instagram_handle ?? "").replace(/^@/, "");
      out.push({
        key: id || handle || String(i),
        label: c ? creatorLabel(c) : handle ? `@${handle}` : (id ?? "—"),
        handle,
        resolved: !!c,
      });
    }
    return out;
  }, [runModels, creatorsById]);

  const toggle = (handle: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(handle)) next.delete(handle);
      else next.add(handle);
      return next;
    });
  };

  // Caídas: creadoras de corridas timeout/failed de HOY que quedaron SIN entry
  // (anti-join payload.creator_ids ↔ escaneadas hoy). Con el scan por extensión las
  // corridas cierran en "succeeded", así que esto normalmente queda vacío; si aparece,
  // el reescaneo se hace volviendo a correr la extensión (no hay dispatch server-side).
  const fallen = useMemo(() => {
    if (!health) return [] as string[];
    const startToday = new Date();
    startToday.setHours(0, 0, 0, 0);
    const out = new Set<string>();
    for (const r of runs) {
      if (r.status !== "timeout" && r.status !== "failed") continue;
      if (new Date(r.started_at).getTime() < startToday.getTime()) continue;
      const ids = r.payload?.creator_ids ?? [];
      const handles = r.payload?.input?.usernames ?? [];
      ids.forEach((id, i) => {
        if (id && !health.scannedTodayIds.has(id)) {
          const h = (handles[i] ?? "").replace(/^@/, "").trim();
          if (h) out.add(h);
        }
      });
    }
    return [...out];
  }, [runs, health]);

  // ── Lanzar análisis (multi-red) ─────────────────────────────────────────
  // Dispara la edge function server-side de cada red seleccionada. IG YA NO se
  // dispara desde acá: su scan vive en la extensión de Chrome (promolog-ingest-
  // stories), que corre en el navegador del operador y no se puede lanzar por el
  // server — si está seleccionado solo avisamos (no se gasta ninguna corrida de
  // Apify). X/Telegram/Facebook corren sincrónicos y pueden tardar — los lanzamos
  // sin bloquear (fire-and-forget); las entries aparecen al terminar.
  const launch = async (scope: "all" | "selected" | "fallen") => {
    setConfirmScope(null);
    setLaunching(true);
    // "fallen" (reescanear caídas) es del pipeline de IG → hoy vive en la extensión.
    const nets = scope === "fallen" ? ["instagram"] : Array.from(selectedNetworks);
    const only_creator_ids = scope === "selected"
      ? creators.filter((c) => selected.has(c.instagram_handle)).map((c) => c.id)
      : undefined;

    const igSelected = nets.includes("instagram");
    const serverNets = nets.filter((n) => n !== "instagram");

    for (const net of serverNets) {
      const fn = NET_OPTIONS.find((n) => n.key === net)?.fn;
      if (fn) {
        supabase.functions
          .invoke(fn, { body: { ...(only_creator_ids ? { only_creator_ids } : {}) } })
          .catch((e) => console.warn(`${fn}:`, e?.message));
      }
    }

    if (scope === "selected") setSelected(new Set());
    setTimeout(() => { fetchRuns(); fetchHealth(); }, 1200);
    setLaunching(false);

    if (igSelected && serverNets.length === 0) {
      toast({
        title: t("promolog.igScannedFromExtension"),
        description: t("promolog.igScannedFromExtensionDesc"),
      });
    } else {
      const serverLabels = serverNets.map((n) => netLabel(n)).join(", ");
      toast({
        title: t("promolog.analysisLaunched"),
        description: t("promolog.analysisLaunchedDesc", { networks: serverLabels }) + (igSelected ? ` ${t("promolog.igSeparately")}` : ""),
      });
    }
  };

  const selectedCount = selected.size;
  const totalEligible = creators.length;
  const netCount = selectedNetworks.size;
  // Celular: la lista de 58 creadoras con checkbox se pliega (casi nadie elige a
  // mano desde el teléfono) y la salud del pipeline sube arriba de todo.
  const isMobile = useIsMobile();
  const [pickerOpen, setPickerOpen] = useState(false);
  const showPicker = !isMobile || pickerOpen;

  return (
    // flex-1 + min-h-0 + overflow-y-auto: el <main> de Promolog recorta (overflow-hidden)
    // y cada tab pone su propio scroll; sin esto, en celular todo lo que quedaba
    // debajo del lanzador (salud, corridas) era INALCANZABLE.
    <div className="flex flex-1 min-h-0 flex-col gap-4 overflow-y-auto px-4 pb-8 sm:px-6">
      {/* Header (order-first: queda ANTES de la salud, que también sube en celular) */}
      <div className="order-first flex items-center gap-2">
        <Bot className="h-5 w-5 text-primary" />
        <div>
          <h2 className="text-base font-semibold leading-tight">Promobot</h2>
          <p className="text-xs text-muted-foreground">
            {t("promolog.promobotDesc")}
          </p>
        </div>
      </div>

      {/* ── Lanzar análisis ─────────────────────────────────────────────── */}
      <Card>
        <CardContent className="space-y-3 p-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-amber-500" />
              <span className="text-sm font-medium">{t("promolog.launchNow")}</span>
              <Badge variant="secondary-soft" className="text-[10px] gap-1">
                <Users className="h-3 w-3" /> {t("promolog.eligibleCount", { count: loadingCreators ? "…" : totalEligible })}
              </Badge>
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
              <Button
                size="sm"
                variant="outline"
                className="w-full sm:w-auto"
                disabled={launching || selectedCount === 0 || netCount === 0}
                onClick={() => setConfirmScope("selected")}
              >
                {launching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                {t("promolog.analyzeSelected", { count: selectedCount })}
              </Button>
              <Button
                size="sm"
                className="w-full sm:w-auto"
                disabled={launching || loadingCreators || totalEligible === 0 || netCount === 0}
                onClick={() => setConfirmScope("all")}
              >
                {launching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                {t("promolog.analyzeAll")}
              </Button>
            </div>
          </div>

          {/* Redes a escanear (multi-red) */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-muted-foreground">{t("promolog.networksToScan")}</span>
            {NET_OPTIONS.map((n) => {
              const on = selectedNetworks.has(n.key);
              return (
                <button
                  key={n.key}
                  type="button"
                  onClick={() => toggleNet(n.key)}
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ring-1 transition-colors ${on ? "bg-primary/15 text-primary ring-primary/40" : "text-muted-foreground ring-border/60 hover:text-foreground"}`}
                >
                  {netLabel(n.key)}
                </button>
              );
            })}
            {netCount === 0 && <span className="text-[11px] text-destructive">{t("promolog.pickAtLeastOneNetworkInline")}</span>}
          </div>

          {/* Buscador + lista de modelos (plegado en celular) */}
          {isMobile && (
            <button
              type="button"
              onClick={() => setPickerOpen((o) => !o)}
              className="flex w-full items-center justify-between rounded-md border px-3 py-2 text-sm"
            >
              <span>{t("promolog.pickCreators")}{selectedCount > 0 ? ` · ${t(selectedCount === 1 ? "promolog.nSelectedOne" : "promolog.nSelected", { count: selectedCount })}` : ""}</span>
              <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${pickerOpen ? "rotate-180" : ""}`} />
            </button>
          )}
          {showPicker && (
          <>
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("promolog.searchModelByNameHandle")}
              className="pl-8 h-9"
            />
          </div>

          <ScrollArea className="h-56 rounded-md border">
            {loadingCreators ? (
              <div className="flex h-full items-center justify-center py-8 text-sm text-muted-foreground">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> {t("promolog.loadingModels")}
              </div>
            ) : filteredCreators.length === 0 ? (
              <div className="py-8 text-center text-sm text-muted-foreground">{t("common.noResultsShort")}</div>
            ) : (
              <div className="divide-y">
                {filteredCreators.map((c) => (
                  <label
                    key={c.id}
                    className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-muted/40"
                  >
                    <Checkbox
                      checked={selected.has(c.instagram_handle)}
                      onCheckedChange={() => toggle(c.instagram_handle)}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{creatorLabel(c)}</p>
                      <p className="truncate text-xs text-muted-foreground">@{c.instagram_handle.replace(/^@/, "")}</p>
                    </div>
                  </label>
                ))}
              </div>
            )}
          </ScrollArea>
          </>
          )}
          <p className="text-[11px] text-muted-foreground">
            {t("promolog.launchCostNoteBefore")}<code>force</code>{t("promolog.launchCostNoteAfter")}
          </p>
        </CardContent>
      </Card>

      {/* ── Salud del pipeline ──────────────────────────────────────────── */}
      {health && (() => {
        const staleH = health.lastSuccessAt
          ? (Date.now() - new Date(health.lastSuccessAt).getTime()) / 3_600_000
          : Infinity;
        const stale = staleH > STALE_HOURS;
        const usd = (n: number) => `$${n.toFixed(2)}`;
        const ago = (h: number) => (h === Infinity ? t("promolog.never") : enHoras(h * 60));
        const gap = totalEligible > 0 ? totalEligible - health.scannedToday : 0;
        return (
          // order-first: en celular lo primero que importa es CÓMO está el bot, no el lanzador.
          <Card className={`order-first sm:order-none ${stale ? "border-destructive/40" : ""}`}>
            <CardContent className="space-y-3 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Activity className="h-4 w-4 text-primary" />
                <span className="text-sm font-medium">{t("promolog.pipelineHealth")}</span>
                <Badge variant="secondary-soft" className="text-[10px]">{t("promolog.igOnly")}</Badge>
                <span className="ml-auto text-[10px] text-muted-foreground">
                  {t("promolog.lastOk", { value: health.lastSuccessAt ? t("promolog.agoValue", { value: ago(staleH) }) : "—" })}
                </span>
              </div>
              {stale && (
                <div className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>
                    {t("promolog.staleBefore")}<b>{ago(staleH)}</b>{t("promolog.staleAfter")}
                  </span>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <HealthStat
                  icon={<DollarSign className="h-3.5 w-3.5" />}
                  label={t("promolog.costToday")}
                  value={usd(health.costToday)}
                  sub={`7d ${usd(health.cost7d)} · 30d ${usd(health.cost30d)}`}
                />
                <HealthStat
                  icon={<CheckCircle2 className="h-3.5 w-3.5" />}
                  label={t("promolog.runs30d")}
                  value={`${health.runsOk30} OK`}
                  sub={health.runsBad30 > 0 ? t("promolog.withErrorsCount", { count: health.runsBad30 }) : t("promolog.noErrors")}
                  tone={health.runsBad30 > 0 ? "bad" : "ok"}
                />
                <HealthStat
                  icon={<Trash2 className="h-3.5 w-3.5" />}
                  label={t("promolog.waste30d")}
                  value={`${health.zeroEntryRuns30}`}
                  sub={t("promolog.zeroEntryRuns", { cost: usd(health.wastedCost30) })}
                  tone={health.zeroEntryRuns30 > 0 ? "warn" : "ok"}
                />
                <HealthStat
                  icon={<ScanLine className="h-3.5 w-3.5" />}
                  label={t("promolog.scannedToday")}
                  value={`${health.scannedToday}/${totalEligible || "—"}`}
                  sub={gap > 0 ? t("promolog.notScanned", { count: gap }) : t("promolog.fullCoverage")}
                  tone={gap > 0 ? "warn" : "ok"}
                />
              </div>
              {fallen.length > 0 && (
                <div className="flex flex-col gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-warning">
                    {t("promolog.fallenCreators", { count: fallen.length })}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 shrink-0 gap-1"
                    disabled={launching}
                    onClick={() => setConfirmScope("fallen")}
                  >
                    {launching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                    {t("promolog.rescan", { count: fallen.length })}
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        );
      })()}

      {/* ── Corridas recientes ──────────────────────────────────────────── */}
      <Card>
        <CardContent className="space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium">{t("promolog.recentRuns")}</span>
            <div className="flex items-center gap-1">
              {([["all", t("common.allF")], ["error", t("promolog.withErrors")], ["ok", "OK"]] as const).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => { setRunFilter(k); setRunsLimit(RUNS_LIMIT); }}
                  className={`rounded-full px-2 py-0.5 text-[11px] transition-colors ${runFilter === k ? "bg-primary/15 text-primary ring-1 ring-primary/30" : "text-muted-foreground hover:text-foreground"}`}
                >
                  {label}
                </button>
              ))}
              <Button size="sm" variant="ghost" onClick={() => { fetchRuns(); fetchHealth(); }} className="h-7 gap-1 text-xs">
                <RefreshCw className={`h-3.5 w-3.5 ${hasActiveRun ? "animate-spin" : ""}`} /> {t("promolog.refresh")}
              </Button>
            </div>
          </div>

          {loadingRuns ? (
            <div className="flex items-center justify-center py-8 text-sm text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> {t("common.loading")}
            </div>
          ) : runs.length === 0 ? (
            <div className="py-8 text-center text-sm text-muted-foreground">{t("promolog.noRunsYet")}</div>
          ) : isMobile ? (
            <>
            {/* Celular: una fila por corrida en vez de la tabla de 6 columnas. */}
            <ul className="divide-y rounded-md border">
              {runs.map((r) => {
                const meta = statusMeta[r.status] ?? statusMeta.pending;
                const isActive = ACTIVE_STATUSES.has(r.status);
                const conDetalle = r.creators_count > 0 && (r.payload?.creator_ids?.length || r.payload?.input?.usernames?.length);
                return (
                  <li key={r.id} className="flex items-center gap-3 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs tabular-nums">{fmtTime(r.started_at, f)}</span>
                        <span className="text-[11px] text-muted-foreground">{r.dispatched_by ? "Manual" : "Cron"}</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {conDetalle ? (
                          <button type="button" onClick={() => setRunModels(r)} className="font-medium text-primary underline-offset-2 hover:underline">{t("promolog.modelsCount", { count: r.creators_count })}</button>
                        ) : t("promolog.modelsCount", { count: r.creators_count })}
                        {" · "}{r.entries_created} entries{r.cost_usd != null ? ` · $${r.cost_usd.toFixed(3)}` : ""}
                      </p>
                    </div>
                    <Badge variant={meta.variant} className="shrink-0 gap-1 text-[10px]">
                      <meta.Icon className={`h-3 w-3 ${isActive && r.status === "running" ? "animate-spin" : ""}`} />
                      {t(meta.labelKey)}
                    </Badge>
                  </li>
                );
              })}
            </ul>
            {runs.length >= runsLimit && (
              <div className="flex justify-center pt-1">
                <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setRunsLimit((n) => n + 15)}>
                  {t("promolog.showMore")}
                </Button>
              </div>
            )}
            </>
          ) : (
            <>
            <div className="overflow-x-auto">
              <table className="tabla-movil w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th data-movil="titulo" className="px-2 py-1.5 font-medium">{t("promolog.started")}</th>
                    <th data-movil="linea" className="px-2 py-1.5 font-medium">{t("common.status")}</th>
                    <th className="px-2 py-1.5 font-medium">{t("promolog.source")}</th>
                    <th className="px-2 py-1.5 text-right font-medium">{t("promolog.models")}</th>
                    <th className="px-2 py-1.5 text-right font-medium">Entries</th>
                    <th className="px-2 py-1.5 text-right font-medium">{t("promolog.cost")}</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.map((r) => {
                    const meta = statusMeta[r.status] ?? statusMeta.pending;
                    const isActive = ACTIVE_STATUSES.has(r.status);
                    return (
                      <tr key={r.id} className="border-b last:border-0">
                        <td className="px-2 py-1.5 tabular-nums text-xs">{fmtTime(r.started_at, f)}</td>
                        <td className="px-2 py-1.5">
                          <Badge variant={meta.variant} className="gap-1 text-[10px]">
                            <meta.Icon className={`h-3 w-3 ${isActive && r.status === "running" ? "animate-spin" : ""}`} />
                            {t(meta.labelKey)}
                          </Badge>
                        </td>
                        <td className="px-2 py-1.5 text-xs text-muted-foreground">
                          {r.dispatched_by ? "Manual" : "Cron"}
                        </td>
                        <td className="px-2 py-1.5 text-right tabular-nums">
                          {r.creators_count > 0 && (r.payload?.creator_ids?.length || r.payload?.input?.usernames?.length) ? (
                            <button
                              type="button"
                              onClick={() => setRunModels(r)}
                              className="font-medium text-primary underline-offset-2 hover:underline"
                              title={t("promolog.seeRunModels")}
                            >
                              {r.creators_count}
                            </button>
                          ) : (
                            r.creators_count
                          )}
                        </td>
                        <td className="px-2 py-1.5 text-right tabular-nums">{r.entries_created}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums text-xs">
                          {r.cost_usd != null ? `$${r.cost_usd.toFixed(4)}` : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {runs.length >= runsLimit && (
              <div className="flex justify-center pt-1">
                <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setRunsLimit((n) => n + 15)}>
                  {t("promolog.showMore")}
                </Button>
              </div>
            )}
            </>
          )}
        </CardContent>
      </Card>

      {/* ── Confirmación de lanzamiento ──────────────────────────────────── */}
      <Dialog open={confirmScope !== null} onOpenChange={(o) => !o && setConfirmScope(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("promolog.confirmAnalysis")}</DialogTitle>
            <DialogDescription>
              {confirmScope === "all"
                ? t("promolog.confirmAll", { count: totalEligible })
                : confirmScope === "fallen"
                ? t("promolog.confirmFallen", { count: fallen.length })
                : t("promolog.confirmSelected", { count: selectedCount })}
              {confirmScope !== "fallen" && ` ${t("promolog.confirmNetworks", { networks: [...selectedNetworks].map((n) => netLabel(n)).join(", ") })}`}
              {" "}{t("promolog.confirmCostNote")}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmScope(null)}>{t("common.cancel")}</Button>
            <Button onClick={() => confirmScope && launch(confirmScope)} disabled={launching}>
              {launching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              {t("promolog.launch")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Drill-down: modelos de una corrida ───────────────────────────── */}
      <Dialog open={runModels !== null} onOpenChange={(o) => !o && setRunModels(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("promolog.runModels")}</DialogTitle>
            <DialogDescription>
              {runModels
                ? t("promolog.runModelsCount", { time: fmtTime(runModels.started_at, f), count: runModelsList.length })
                : ""}
            </DialogDescription>
          </DialogHeader>
          {runModelsList.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">
              {t("promolog.noRunModels")}
            </p>
          ) : (
            <ScrollArea className="max-h-80 rounded-md border">
              <div className="divide-y">
                {runModelsList.map((m) => (
                  <div key={m.key} className="flex items-center justify-between gap-3 px-3 py-2">
                    <span className="truncate text-sm font-medium">{m.label}</span>
                    {m.handle && (
                      <a
                        href={`https://instagram.com/${m.handle}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="shrink-0 text-xs text-muted-foreground hover:text-primary hover:underline"
                      >
                        @{m.handle}
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </ScrollArea>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setRunModels(null)}>{t("common.close")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

const HealthStat = ({
  icon, label, value, sub, tone = "ok",
}: {
  icon: ReactNode;
  label: string;
  value: string;
  sub: string;
  tone?: "ok" | "warn" | "bad";
}) => (
  <div className="rounded-lg border border-border bg-card/40 p-2.5">
    <div className="flex items-center gap-1.5 text-muted-foreground">
      {icon}
      <span className="text-xs font-semibold">{label}</span>
    </div>
    <p className={`mt-0.5 text-lg font-bold tabular-nums ${tone === "bad" ? "text-destructive" : tone === "warn" ? "text-warning" : ""}`}>
      {value}
    </p>
    <p className="truncate text-[10px] text-muted-foreground">{sub}</p>
  </div>
);

export default PromobotPanel;
