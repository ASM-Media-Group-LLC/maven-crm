import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useMonitorEstado } from "@/hooks/useMonitorEstado";
import { useFotosCaso } from "@/hooks/useCasosArgos";

const { rpc, cfg, filas, nas, buzon } = vi.hoisted(() => ({
  rpc: vi.fn(), cfg: vi.fn(), filas: vi.fn(), nas: vi.fn(), buzon: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc, from: () => ({ select: () => ({ eq: () => ({ maybeSingle: cfg }), in: filas }) }) },
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "lector" } }) }));
vi.mock("@/hooks/useCanalQueRevive", () => ({ useCanalQueRevive: vi.fn() }));
vi.mock("@/hooks/useMonitorEventos", () => ({ urlsDeNas: nas, urlsDelBuzon: buzon }));
vi.mock("@tanstack/react-query", () => ({ useQuery: (opciones: unknown) => opciones }));

afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

describe("Recuperación de Argos", () => {
  it("mantiene el bloqueo durante el fallo inicial y reintenta sin reiniciar Cowork", async () => {
    vi.useFakeTimers();
    rpc.mockRejectedValueOnce(new Error("sin red")).mockResolvedValue({ data: true, error: null });
    cfg.mockRejectedValueOnce(new Error("sin red")).mockResolvedValue({
      data: { empresa_por_turno: "empresa", activo_por_turno: true, avisar_captura: true }, error: null,
    });
    const h = renderHook(() => useMonitorEstado(true));
    try {
      await act(async () => { await vi.advanceTimersByTimeAsync(29_999); });
      expect(h.result.current.activo).toBeNull();
      expect(h.result.current.esAdmin).toBeNull();
      await act(async () => { await vi.advanceTimersByTimeAsync(30_001); });
      expect(h.result.current.activo).toBe(true);
      expect(h.result.current.esAdmin).toBe(false);
      expect(rpc).toHaveBeenCalledWith("argos_mi_turno");
      expect(rpc).toHaveBeenCalledTimes(3);
    } finally { h.unmount(); }
  });

  it("firma la ubicación vigente y mantiene las rutas del expediente", async () => {
    filas.mockResolvedValue({data:[{path:"a",en_nas:true,nas_path:"archivo/a"},{path:"b",en_nas:false}],error:null});
    nas.mockResolvedValue({"archivo/a":"url-a"});
    buzon.mockResolvedValue({b:"url-b"});
    const h = renderHook(() => useFotosCaso(["a","b","a"]));
    try {
      const opciones = h.result.current as unknown as { queryKey: string[]; queryFn: () => Promise<unknown> };
      expect(opciones.queryKey).toContain("lector");
      expect(await opciones.queryFn()).toEqual({a:"url-a", b:"url-b"});
      expect(nas).toHaveBeenCalledWith(["archivo/a"]);
      expect(buzon).toHaveBeenCalledWith(["b"]);
    } finally { h.unmount(); }
  });
});
