import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useSubmitEvaluation } from "@/hooks/useChatterEvaluator";
import { toast } from "sonner";

const estado = vi.hoisted(() => ({
  config: { aviso_en_servidor: true, notification_emails: [] as string[], notify_user_ids: ["r1", "r1", "r2"] },
  enviar: vi.fn(), avisos: vi.fn(), cierre: vi.fn(), falla: false,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn() } }));
vi.mock("@/lib/correoDeReporte", () => ({ mandarReportePorCorreo: estado.enviar }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: { id: "p" } } }) },
    from: (tabla: string) => {
      const c = {
        select: () => c, eq: () => c,
        neq: estado.cierre,
        update: () => c,
        insert: (datos: unknown) => tabla === "notifications" ? estado.avisos(datos) : c,
        single: async () => ({ data: { id: "e" } }),
        maybeSingle: async () => estado.falla ? { error: new Error("red") } : { data: estado.config },
      };
      return c;
    },
  },
}));
const guardar = async () => {
  const cliente = new QueryClient();
  const { result, unmount } = renderHook(() => useSubmitEvaluation(), {
    wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={cliente}>{children}</QueryClientProvider>,
  });
  await act(async () => {
    const { evaluation } = await result.current.mutateAsync({
      sessionId: "practica", examinerName: "Eva", verdict: "apto", feedback: "", criteriaResults: [], scorePct: 90,
    });
    expect(evaluation.id).toBe("e");
  });
  unmount();
  cliente.clear();
};
describe("resultado de la práctica", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    estado.falla = false;
    estado.config.aviso_en_servidor = true;
    estado.config.notification_emails = [];
    estado.cierre.mockResolvedValue({});
    estado.avisos.mockResolvedValue({});
    estado.enviar.mockResolvedValue({ enviados: 1 });
  });
  it("no duplica los avisos ni manda correo con entrega interna", async () => {
    await guardar();
    expect(estado.avisos).not.toHaveBeenCalled();
    expect(estado.enviar).not.toHaveBeenCalled();
    expect(estado.cierre).toHaveBeenCalledWith("status", "ended");
    expect(toast.warning).not.toHaveBeenCalled();
  });
  it("en una versión anterior el aviso lleva al historial, una vez por persona", async () => {
    estado.config.aviso_en_servidor = false;
    await guardar();
    expect(estado.avisos).toHaveBeenCalledWith(["r1","r2"].map(user_id =>
      expect.objectContaining({ user_id, deep_link_url: "/chatter-evaluator/history/practica" })));
    expect(estado.enviar).not.toHaveBeenCalled();
  });
  it("el correo se conserva donde hay destinatarios", async () => {
    estado.config.notification_emails = ["equipo@example.org"];
    await guardar();
    expect(estado.enviar).toHaveBeenCalledWith("evaluacion_chatter", "e");
  });
  it("si falla la consulta de avisos, conserva el resultado sin inventar un envío", async () => {
    estado.falla = true;
    await guardar();
    expect(estado.cierre).toHaveBeenCalledOnce();
    expect(estado.enviar).not.toHaveBeenCalled();
    expect(toast.warning).toHaveBeenCalledOnce();
  });
});
