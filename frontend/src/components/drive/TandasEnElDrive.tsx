import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, MessageCircle, NotebookPen, Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/hooks/useLanguage";
import type { TranslationKey } from "@/lib/i18n";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { cn } from "@/lib/utils";

// LO QUE LA CREADORA MANDÓ CON SU CONTENIDO, en el Drive de Maven (30/11/2026,
// docs/link-creadora-drive.md): arriba de la carpeta, cada tanda con sus
// instrucciones, en qué va (el equipo lo mueve) y los comentarios (el equipo
// contesta y ella lo ve en su link). Abrirla marca «El equipo lo vio».

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as unknown as { from: (t: string) => any; rpc: (fn: string, args?: Record<string, unknown>) => Promise<{ data: any; error: { message: string } | null }> };

type Estado = "subido" | "visto" | "edicion" | "publicado";
interface Tanda { id: string; nota: string | null; estado: Estado; quien: string | null; created_at: string }
interface Comentario { id: string; autor_id: string | null; autor_nombre: string | null; texto: string; created_at: string }

const ESTADOS: Estado[] = ["subido", "visto", "edicion", "publicado"];
const TEXTO: Record<Estado, TranslationKey> = {
  subido: "drive.link.estado.subido", visto: "drive.link.estado.visto", edicion: "drive.link.estado.edicion", publicado: "drive.link.estado.publicado",
};

function Comentarios({ tanda }: { tanda: string }) {
  const { t, language } = useLanguage();
  const [texto, setTexto] = useState("");
  const q = useQuery<Comentario[]>({
    queryKey: ["drive-tanda-comentarios", tanda],
    queryFn: async () => {
      const { data, error } = await db.from("drive_tanda_comentarios").select("id, autor_id, autor_nombre, texto, created_at").eq("tanda_id", tanda).order("created_at");
      if (error) throw error;
      return (data ?? []) as Comentario[];
    },
  });
  const mandar = useMutation({
    mutationFn: async () => {
      const { error } = await db.rpc("drive_tanda_comentar", { _tanda: tanda, _texto: texto });
      if (error) throw error;
    },
    onSuccess: () => { setTexto(""); void q.refetch(); },
    onError: (e: { message?: string }) => toast.error(mensajeAmigable(e)),
  });
  const hora = (iso: string) => new Date(iso).toLocaleString(language === "es" ? "es-CO" : "en-US", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  return (
    <div className="flex flex-col gap-2 border-t border-border/50 pt-3">
      {q.isLoading ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /> : (q.data ?? []).length === 0
        ? <p className="text-xs text-muted-foreground">{t("drive.link.sinComentarios")}</p>
        : (
          <ul className="flex flex-col gap-2">
            {(q.data ?? []).map((c) => (
              <li key={c.id} className={cn("max-w-[85%] rounded-panel px-3 py-2 text-sm", c.autor_id ? "self-end bg-primary/15" : "self-start bg-foreground/[0.06]")}>
                <span className="mb-0.5 block text-[11px] text-muted-foreground">{c.autor_nombre ?? "—"} · {hora(c.created_at)}</span>
                <span className="whitespace-pre-wrap">{c.texto}</span>
              </li>
            ))}
          </ul>
        )}
      <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (texto.trim()) mandar.mutate(); }}>
        <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={1} maxLength={2000} placeholder={t("drive.equipo.contestar")}
          aria-label={t("drive.equipo.contestar")}
          className="min-h-[40px] min-w-0 flex-1 resize-none rounded-panel border border-border/60 bg-background/60 px-3 py-2 text-sm outline-none ring-primary/40 focus:ring-2" />
        <button type="submit" disabled={mandar.isPending || !texto.trim()} aria-label={t("drive.link.mandar")}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground disabled:opacity-40">
          {mandar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </button>
      </form>
    </div>
  );
}

function TarjetaTanda({ tanda, abiertaDeEntrada }: { tanda: Tanda; abiertaDeEntrada: boolean }) {
  const { t, language } = useLanguage();
  const qc = useQueryClient();
  const [abierta, setAbierta] = useState(abiertaDeEntrada);
  const estado = useMutation({
    mutationFn: async (e: Estado) => {
      const { error } = await db.rpc("drive_tanda_estado", { _tanda: tanda.id, _estado: e });
      if (error) throw error;
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["drive-tandas"] }); toast.success(t("drive.equipo.estadoGuardado")); },
    onError: (e: { message?: string }) => toast.error(mensajeAmigable(e)),
  });
  const cuando = new Date(tanda.created_at).toLocaleString(language === "es" ? "es-CO" : "en-US", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  return (
    <article className="flex flex-col gap-3 rounded-card border border-primary/25 bg-primary/[0.04] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          <NotebookPen className="h-4 w-4 text-primary" />{t("drive.equipo.mandoLaCreadora", { c: cuando })}{tanda.quien ? ` · ${tanda.quien}` : ""}
        </span>
        <div role="radiogroup" aria-label={t("drive.link.estado")} className="flex flex-wrap items-center gap-0.5 rounded-full bg-foreground/[0.06] p-0.5">
          {ESTADOS.map((e) => (
            <button key={e} type="button" role="radio" aria-checked={tanda.estado === e} disabled={estado.isPending} onClick={() => estado.mutate(e)}
              className={cn("h-7 rounded-full px-2.5 text-[11px] font-medium transition", tanda.estado === e ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
              {t(TEXTO[e])}
            </button>
          ))}
        </div>
      </div>
      {tanda.nota
        ? <p className="whitespace-pre-wrap text-sm text-foreground">{tanda.nota}</p>
        : <p className="text-xs text-muted-foreground">{t("drive.equipo.sinNota")}</p>}
      <button type="button" onClick={() => setAbierta((x) => !x)} aria-expanded={abierta}
        className="flex items-center gap-1.5 self-start text-xs font-medium text-muted-foreground hover:text-foreground">
        <MessageCircle className="h-4 w-4" />{t("drive.equipo.comentarios")}
      </button>
      {abierta && <Comentarios tanda={tanda.id} />}
    </article>
  );
}

/** Arriba de la carpeta del Drive, si tiene tandas de la creadora con nota o
 *  comentarios. `abrir`: la tanda que viene en el enlace del aviso. */
export function TandasEnElDrive({ carpeta, abrir }: { carpeta: string; abrir?: string | null }) {
  const { t } = useLanguage();
  const q = useQuery<Tanda[]>({
    queryKey: ["drive-tandas", carpeta],
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await db.from("drive_tandas").select("id, nota, estado, quien, created_at")
        .eq("carpeta_id", carpeta).order("created_at", { ascending: false }).limit(30);
      if (error) throw error;
      return (data ?? []) as Tanda[];
    },
  });
  // Abrir la carpeta = el equipo lo vio (solo las que estaban en «Subido»).
  useEffect(() => {
    for (const x of q.data ?? []) if (x.estado === "subido") void db.rpc("drive_tanda_vista", { _tanda: x.id });
  }, [q.data]);
  // Arriba, las que traen instrucciones (o la del aviso); las demás, plegadas.
  const [todas, setTodas] = useState(false);
  const conNota = (q.data ?? []).filter((x) => x.nota || x.id === abrir);
  const resto = (q.data ?? []).filter((x) => !(x.nota || x.id === abrir));
  if (!conNota.length && !resto.length) return null;
  return (
    <section className="flex flex-col gap-3">
      {[...conNota, ...(todas ? resto : [])].map((x) => <TarjetaTanda key={x.id} tanda={x} abiertaDeEntrada={x.id === abrir} />)}
      {resto.length > 0 && (
        <button type="button" onClick={() => setTodas((v) => !v)} className="self-start text-xs font-medium text-muted-foreground hover:text-foreground">
          {todas ? t("drive.equipo.ocultarTandas") : t("drive.equipo.verTandas", { n: resto.length })}
        </button>
      )}
    </section>
  );
}
