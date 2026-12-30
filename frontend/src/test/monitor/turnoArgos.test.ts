import { describe, expect, it, vi } from "vitest";
import { permitidoAhora } from "@/hooks/useMonitorEstado";
const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
vi.mock("@/hooks/useAuth", () => ({useAuth: vi.fn()}));
vi.mock("@/hooks/useCanalQueRevive", () => ({useCanalQueRevive: vi.fn()}));
describe("Autorización de pantallas por turno", () => {
  it("consulta sin enviar datos de otra persona y solo acepta un sí explícito", async () => {
    for (const data of [false, null, "true", 1, true]) {
      rpc.mockResolvedValueOnce({data,error:null});
      expect(await permitidoAhora()).toBe(data === true);
      expect(rpc).toHaveBeenLastCalledWith("argos_mi_turno");
    }
  });
  it("no captura si falla la autorización", async () => {
    rpc.mockResolvedValueOnce({data:true, error:{message:"sin conexión"}});
    expect(await permitidoAhora()).toBe(false);
    rpc.mockRejectedValueOnce(new Error("sin red"));
    expect(await permitidoAhora()).toBe(false);
  });
});
