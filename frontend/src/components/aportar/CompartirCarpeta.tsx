import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Camera, Eye, Loader2, RefreshCw, X } from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";
import { Button } from "@/components/ui/button";
import { CajaDeLink, urlDeAportar } from "@/components/oficina/LinkDeSubida";
import { invocarAporte, type LinkCompartido } from "@/lib/aportar/api";

// COMPARTIR desde la carpeta de la creadora (Alvaro, 10/11/2026: «comparten con
// externos»). Dos clases de link, ninguno abre su carpeta entera:
//   · para el fotógrafo o editor: SOLO SUBE a su carpeta (no ve nada suyo);
//   · una carpeta compartida (se saca en «Mis archivos»): solo ve y baja ESA.
// Aquí se crean los de subir y se ven/cierran todos. Si la creadora cierra el
// suyo (o el equipo lo apaga), estos mueren con él.

// 30/11/2026 (como Drive): por carpeta, «solo ver» o «puede subir», con
// vencimiento opcional. Sin carpeta abierta, la carpeta entera.
const VENCE_DIAS = [0, 1, 7, 30] as const;

export function CompartirCarpeta({ token, carpetaActual = null }: { token: string; carpetaActual?: { id: string; nombre: string } | null }) {
  const { t, language } = useLanguage();
  const [nombre, setNombre] = useState("");
  const [tipo, setTipo] = useState<"ver" | "invitado">("invitado");
  const [dias, setDias] = useState<(typeof VENCE_DIAS)[number]>(0);
  const [enCarpeta, setEnCarpeta] = useState(!!carpetaActual);
  const [creando, setCreando] = useState(false);
  const [nuevo, setNuevo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cerrando, setCerrando] = useState<string | null>(null);
  const [porCerrar, setPorCerrar] = useState<string | null>(null);

  const q = useQuery<LinkCompartido[]>({
    queryKey: ["aportar-mis-links", token],
    queryFn: async () => (await invocarAporte<{ links: LinkCompartido[] }>(token, "mis_links")).links ?? [],
    staleTime: 30_000,
    retry: 1,
  });

  async function crear() {
    setCreando(true);
    setError(null);
    try {
      const vence = dias ? new Date(Date.now() + dias * 24 * 3600 * 1000).toISOString() : null;
      const r = await invocarAporte<{ token: string }>(token, "crear_link", {
        tipo, nombre, vence, carpeta: enCarpeta && carpetaActual ? carpetaActual.id : null,
      });
      setNuevo(urlDeAportar(r.token));
      setNombre("");
      void q.refetch();
    } catch (e) {
      setError((e as Error).message || t("drive.carpeta.compartir.falloCrear"));
    } finally {
      setCreando(false);
    }
  }

  async function cerrar(hijo: string) {
    setCerrando(hijo);
    setError(null);
    try {
      await invocarAporte(token, "cerrar_link", { hijo });
      setPorCerrar(null);
      if (nuevo?.endsWith(hijo)) setNuevo(null);
      void q.refetch();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCerrando(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-3 rounded-panel border border-border/50 bg-card/30 p-4">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-primary/15 text-primary"><Camera className="h-4 w-4" /></span>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">{t("drive.link.comp.titulo")}</h2>
            <p className="text-xs text-muted-foreground">{t("drive.link.comp.desc")}</p>
          </div>
        </div>
        <div role="radiogroup" aria-label={t("drive.link.comp.queDeja")} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {([["invitado", Camera, "drive.link.comp.subir", "drive.link.comp.subirDesc"], ["ver", Eye, "drive.link.comp.ver", "drive.link.comp.verDesc"]] as const).map(([v, Icono, tit, desc]) => (
            <button key={v} type="button" role="radio" aria-checked={tipo === v} onClick={() => setTipo(v)}
              className={`flex items-start gap-2 rounded-panel border p-3 text-left transition ${tipo === v ? "border-primary bg-primary/10" : "border-border/60 hover:border-primary/40"}`}>
              <Icono className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <span><span className="block text-sm font-semibold">{t(tit)}</span><span className="block text-xs text-muted-foreground">{t(desc)}</span></span>
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          {carpetaActual && (
            <select value={enCarpeta ? "esta" : "todo"} onChange={(e) => setEnCarpeta(e.target.value === "esta")} aria-label={t("drive.link.comp.que")}
              className="rounded-control border border-border/60 bg-background/60 px-3 py-2 text-sm">
              <option value="esta">{t("drive.link.comp.estaCarpeta", { c: carpetaActual.nombre })}</option>
              <option value="todo">{t("drive.link.comp.todo")}</option>
            </select>
          )}
          <select value={dias} onChange={(e) => setDias(Number(e.target.value) as (typeof VENCE_DIAS)[number])} aria-label={t("drive.link.comp.vence")}
            className="rounded-control border border-border/60 bg-background/60 px-3 py-2 text-sm">
            {VENCE_DIAS.map((d) => <option key={d} value={d}>{d === 0 ? t("drive.link.comp.noVence") : t("drive.link.comp.venceEn", { n: d })}</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder={t("drive.carpeta.compartir.nombre")}
            aria-label={t("drive.carpeta.compartir.nombre")} maxLength={80}
            className="min-w-0 flex-1 rounded-control border border-border/60 bg-background/60 px-3 py-2 text-sm outline-none ring-primary/40 focus:ring-2" />
          <Button onClick={() => void crear()} disabled={creando}>
            {creando ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
            {t(creando ? "drive.carpeta.compartir.creando" : "drive.carpeta.compartir.crear")}
          </Button>
        </div>
        {nuevo && (
          <div className="flex flex-col gap-1.5">
            <p className="text-xs text-success">{t("drive.carpeta.compartir.listo")}</p>
            <CajaDeLink url={nuevo} />
          </div>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold">{t("drive.carpeta.compartir.activos")}</h2>
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        {q.isLoading ? (
          <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        ) : q.isError ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-panel border border-destructive/30 bg-destructive/10 p-3 text-sm">
            <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" />
            <span className="min-w-0 flex-1">{t("drive.carpeta.compartir.falloLista")}</span>
            <Button variant="outline" size="sm" onClick={() => void q.refetch()}><RefreshCw className="mr-1.5 h-3.5 w-3.5" />{t("drive.carpeta.reintentar")}</Button>
          </div>
        ) : !q.data?.length ? (
          <p className="rounded-panel border border-border/50 bg-card/30 p-4 text-sm text-muted-foreground">{t("drive.carpeta.compartir.ninguno")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border/40 overflow-hidden rounded-panel border border-border/50 bg-card/30">
            {q.data.map((l) => (
              <li key={l.token} className="flex flex-col gap-2 p-3">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{l.nombre || t(l.tipo === "ver" ? "drive.carpeta.compartir.sinNombreVer" : "drive.carpeta.compartir.sinNombre")}</p>
                    <p className="text-xs text-muted-foreground">
                      {l.tipo === "ver" ? t("drive.carpeta.compartir.tipoVer", { c: l.carpeta ?? "" }) : t("drive.link.comp.tipoSubir", { c: l.carpeta ?? "" })}
                      {l.vence_at ? ` · ${t("drive.link.comp.venceEl", { f: new Date(l.vence_at).toLocaleDateString(language === "es" ? "es-CO" : "en-US", { day: "numeric", month: "short" }) })}` : ""}
                    </p>
                  </div>
                  {porCerrar === l.token ? (
                    <div className="flex shrink-0 items-center gap-1">
                      <Button size="sm" variant="destructive" onClick={() => void cerrar(l.token)} disabled={cerrando === l.token}>
                        {cerrando === l.token ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : t("drive.carpeta.compartir.siCerrar")}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setPorCerrar(null)} aria-label={t("drive.carpeta.cerrar")}><X className="h-3.5 w-3.5" /></Button>
                    </div>
                  ) : (
                    <Button size="sm" variant="ghost" className="shrink-0" onClick={() => setPorCerrar(l.token)}>{t("drive.carpeta.compartir.cerrarLink")}</Button>
                  )}
                </div>
                {porCerrar === l.token && <p className="text-xs text-muted-foreground">{t("drive.carpeta.compartir.confirmarCerrar")}</p>}
                <CajaDeLink url={urlDeAportar(l.token)} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
