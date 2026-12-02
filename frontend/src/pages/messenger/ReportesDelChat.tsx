import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Flag } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/hooks/useLanguage";
import type { TranslationKey } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";

// Los reportes del chat (Moderacion.tsx): los ve el dueño y los admins de la empresa
// (la RLS de chat_reportes decide; a otra persona le llegan solo los suyos). El aviso
// «New chat report» trae aquí.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sinTipar = supabase as unknown as { from: (t: string) => any };

type Reporte = {
  id: string;
  reporta: string | null;
  reportado: string | null;
  motivo: string;
  detalle: string | null;
  contenido: string | null;
  estado: "nuevo" | "revisado" | "descartado";
  conversation_id: string | null;
  message_id: string | null;
  created_at: string;
};

export default function ReportesDelChat() {
  const { t, language } = useLanguage();
  const { user } = useAuth();
  const qc = useQueryClient();

  const q = useQuery({
    queryKey: ["chat-reportes"],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await sinTipar.from("chat_reportes").select("*").order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      const filas = (data ?? []) as Reporte[];
      const ids = [...new Set(filas.flatMap((r) => [r.reporta, r.reportado]).filter((x): x is string => !!x))];
      const nombres = new Map<string, string>();
      if (ids.length) {
        const { data: perfiles } = await supabase.from("profiles").select("id, full_name").in("id", ids);
        for (const p of perfiles ?? []) nombres.set(p.id, p.full_name ?? "");
      }
      return { filas, nombres };
    },
  });

  const cambiar = useMutation({
    mutationFn: async ({ id, estado }: { id: string; estado: Reporte["estado"] }) => {
      const { error } = await sinTipar.from("chat_reportes")
        .update({ estado, revisado_por: user!.id, revisado_at: new Date().toISOString() })
        .eq("id", id);
      if (error) throw error;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["chat-reportes"] }),
  });

  const fecha = (iso: string) => new Date(iso).toLocaleString(language, { dateStyle: "medium", timeStyle: "short" });
  const nombre = (id: string | null) => (id && q.data?.nombres.get(id)) || "—";

  return (
    <Page>
      <PageHeader title={t("messenger.reportes.titulo")} icon={<Flag />} />
      <div className="mx-auto w-full max-w-3xl space-y-4">
      {q.isLoading ? null : q.isError ? (
        <div className="space-y-2">
          <p className="text-sm text-destructive">{t("messenger.reportes.errorCarga")}</p>
          <Button size="sm" variant="outline" onClick={() => void q.refetch()}>{t("messenger.reportes.reintentar")}</Button>
        </div>
      ) : !q.data?.filas.length ? (
        <p className="text-sm text-muted-foreground">{t("messenger.reportes.vacio")}</p>
      ) : (
        <ul className="space-y-3">
          {q.data.filas.map((r) => (
            <li key={r.id} className="space-y-2 rounded-card border border-border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium">
                  {nombre(r.reportado)} · {t(`messenger.moderar.motivo.${r.motivo}` as TranslationKey)}
                </p>
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{t(`messenger.reportes.estado.${r.estado}` as TranslationKey)}</span>
              </div>
              {r.contenido && <blockquote className="border-l-2 border-border pl-3 text-sm text-muted-foreground">{r.contenido}</blockquote>}
              {r.detalle && <p className="text-sm">{r.detalle}</p>}
              <p className="text-xs text-muted-foreground">{t("messenger.reportes.reportadoPor", { name: nombre(r.reporta) })} · {fecha(r.created_at)}</p>
              {r.estado === "nuevo" && r.reporta !== user?.id && (
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => cambiar.mutate({ id: r.id, estado: "revisado" })}>{t("messenger.reportes.marcarRevisado")}</Button>
                  <Button size="sm" variant="ghost" onClick={() => cambiar.mutate({ id: r.id, estado: "descartado" })}>{t("messenger.reportes.descartar")}</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      </div>
    </Page>
  );
}
