import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, MessageCircle, NotebookPen, Pencil, Send } from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";
import type { TranslationKey } from "@/lib/i18n";
import { type Comentario, type EstadoTanda, invocarAporte, type Tanda } from "@/lib/aportar/api";
import { cn } from "@/lib/utils";

// LAS TANDAS DE UNA CARPETA en el link de la creadora (30/11/2026): lo que
// subió de una vez, con sus instrucciones para el equipo (las puede editar),
// en qué va (Subido → El equipo lo vio → En edición → Publicado) y los
// comentarios con el equipo, con su puntito de nuevo.

export const PASOS: EstadoTanda[] = ["subido", "visto", "edicion", "publicado"];
const TEXTO_ESTADO: Record<EstadoTanda, TranslationKey> = {
  subido: "drive.link.estado.subido", visto: "drive.link.estado.visto", edicion: "drive.link.estado.edicion", publicado: "drive.link.estado.publicado",
};

/** Los 4 pasos con el actual marcado (como el seguimiento de un envío). */
export function EstadoDeTanda({ estado, oscuro = false }: { estado: EstadoTanda; oscuro?: boolean }) {
  const { t } = useLanguage();
  const actual = PASOS.indexOf(estado);
  return (
    <ol className="flex flex-wrap items-center gap-1" aria-label={t("drive.link.estado")}>
      {PASOS.map((p, i) => (
        <li key={p} className="flex items-center gap-1">
          <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
            i < actual ? (oscuro ? "bg-white/10 text-white/70" : "bg-success/10 text-success")
              : i === actual ? "bg-primary text-primary-foreground"
              : oscuro ? "text-white/40" : "text-muted-foreground/70")}>
            {i < actual && <Check className="h-3 w-3" />}{t(TEXTO_ESTADO[p])}
          </span>
          {i < PASOS.length - 1 && <span className={cn("h-px w-3", oscuro ? "bg-white/20" : "bg-border")} aria-hidden />}
        </li>
      ))}
    </ol>
  );
}

function Comentarios({ token, tanda, puedeComentar }: { token: string; tanda: Tanda; puedeComentar: boolean }) {
  const { t, language } = useLanguage();
  const qc = useQueryClient();
  const [texto, setTexto] = useState("");
  const [mandando, setMandando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const q = useQuery<Comentario[]>({
    queryKey: ["aportar-comentarios", token, tanda.id],
    queryFn: async () => (await invocarAporte<{ comentarios: Comentario[] }>(token, "comentarios", { tanda: tanda.id })).comentarios ?? [],
    staleTime: 20_000,
  });
  // Al abrirlos quedan vistos: se apaga el puntito de la tanda.
  useEffect(() => {
    if (q.data && tanda.nuevos > 0) void qc.invalidateQueries({ queryKey: ["aportar-listar"] });
  }, [q.data, tanda.nuevos, qc]);

  async function mandar() {
    if (!texto.trim()) return;
    setMandando(true); setError(null);
    try {
      await invocarAporte(token, "comentar", { tanda: tanda.id, texto });
      setTexto("");
      await q.refetch();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setMandando(false);
    }
  }
  const hora = (iso: string) => new Date(iso).toLocaleString(language === "es" ? "es-CO" : "en-US", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "America/Bogota" });

  return (
    <div className="flex flex-col gap-2 border-t border-border/50 pt-3">
      {q.isLoading ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /> : (
        (q.data ?? []).length === 0 ? <p className="text-xs text-muted-foreground">{t("drive.link.sinComentarios")}</p> : (
          <ul className="flex flex-col gap-2">
            {(q.data ?? []).map((c) => (
              <li key={c.id} className={cn("max-w-[85%] rounded-panel px-3 py-2 text-sm", c.del_equipo ? "self-start bg-foreground/[0.06]" : "self-end bg-primary/15")}>
                <span className="mb-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  {c.del_equipo ? (c.autor || t("drive.link.elEquipo")) : t("drive.link.tu")} · {hora(c.created_at)}
                  {c.nuevo && <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-label={t("drive.link.nuevo")} />}
                </span>
                <span className="whitespace-pre-wrap text-foreground">{c.texto}</span>
              </li>
            ))}
          </ul>
        )
      )}
      {puedeComentar && (
        <div className="flex items-end gap-2">
          <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={1} maxLength={2000} placeholder={t("drive.link.escribeComentario")}
            aria-label={t("drive.link.escribeComentario")}
            className="min-h-[40px] min-w-0 flex-1 resize-none rounded-panel border border-border/60 bg-background/60 px-3 py-2 text-sm outline-none ring-primary/40 focus:ring-2" />
          <button type="button" onClick={() => void mandar()} disabled={mandando || !texto.trim()} aria-label={t("drive.link.mandar")}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground disabled:opacity-40">
            {mandando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </button>
        </div>
      )}
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

function TarjetaTanda({ token, tanda, puedeEditar }: { token: string; tanda: Tanda; puedeEditar: boolean }) {
  const { t, language } = useLanguage();
  const qc = useQueryClient();
  const [editando, setEditando] = useState(false);
  const [nota, setNota] = useState(tanda.nota ?? "");
  const [guardando, setGuardando] = useState(false);
  const [abierta, setAbierta] = useState(tanda.nuevos > 0);
  useEffect(() => { if (!editando) setNota(tanda.nota ?? ""); }, [tanda.nota, editando]);

  async function guardar() {
    setGuardando(true);
    try {
      await invocarAporte(token, "nota", { tanda: tanda.id, nota });
      setEditando(false);
      void qc.invalidateQueries({ queryKey: ["aportar-listar"] });
    } finally {
      setGuardando(false);
    }
  }
  const cuando = new Date(tanda.created_at).toLocaleString(language === "es" ? "es-CO" : "en-US", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "America/Bogota" });

  return (
    <article className="tarjeta-ficha flex flex-col gap-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          <NotebookPen className="h-4 w-4 text-primary" />{t("drive.link.subidoEl", { c: cuando })}{tanda.quien ? ` · ${tanda.quien}` : ""}
        </span>
        <EstadoDeTanda estado={tanda.estado} />
      </div>
      {editando ? (
        <div className="flex flex-col gap-2">
          <textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={4} maxLength={4000} autoFocus placeholder={t("drive.link.notaEjemplo")}
            aria-label={t("drive.link.instrucciones")}
            className="w-full rounded-panel border border-border/60 bg-background/60 px-3 py-2 text-sm outline-none ring-primary/40 focus:ring-2" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditando(false)} className="h-9 rounded-full px-4 text-sm text-muted-foreground hover:text-foreground">{t("drive.link.cancelar")}</button>
            <button type="button" onClick={() => void guardar()} disabled={guardando} className="h-9 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50">
              {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : t("drive.link.guardar")}
            </button>
          </div>
        </div>
      ) : tanda.nota ? (
        <div className="flex items-start gap-2">
          <p className="min-w-0 flex-1 whitespace-pre-wrap text-sm text-foreground">{tanda.nota}</p>
          {puedeEditar && (
            <button type="button" onClick={() => setEditando(true)} aria-label={t("drive.link.editarNota")}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-foreground/10 hover:text-foreground"><Pencil className="h-4 w-4" /></button>
          )}
        </div>
      ) : puedeEditar ? (
        <button type="button" onClick={() => setEditando(true)} className="self-start text-sm font-medium text-primary hover:underline">{t("drive.link.agregarNota")}</button>
      ) : null}
      <button type="button" onClick={() => setAbierta((x) => !x)} aria-expanded={abierta}
        className="flex items-center gap-1.5 self-start text-xs font-medium text-muted-foreground hover:text-foreground">
        <MessageCircle className="h-4 w-4" />
        {t("drive.link.comentarios", { n: tanda.comentarios })}
        {tanda.nuevos > 0 && <span className="rounded-full bg-primary px-1.5 text-[10px] font-bold text-primary-foreground">{tanda.nuevos}</span>}
      </button>
      {abierta && <Comentarios token={token} tanda={tanda} puedeComentar={puedeEditar} />}
    </article>
  );
}

/** Arriba de la carpeta: sus tandas con nota o comentarios (las otras no estorban). */
export function TandasDeLaCarpeta({ token, tandas, puedeEditar }: { token: string; tandas: Tanda[]; puedeEditar: boolean }) {
  const visibles = tandas.filter((x) => x.nota || x.comentarios > 0 || x.estado !== "subido" || puedeEditar);
  if (!visibles.length) return null;
  return (
    <div className="flex flex-col gap-3">
      {visibles.map((x) => <TarjetaTanda key={x.id} token={token} tanda={x} puedeEditar={puedeEditar} />)}
    </div>
  );
}
