import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { escucharPausa, marcarPausa, marcarPausaServidor } from "@/lib/coworkPausa";
import { useMonitorEstado } from "@/hooks/useMonitorEstado";
import { actualizarRequisitos, motivoSinAvisos } from "@/lib/turnoActivo";

const datos = vi.hoisted(() => ({
  id: "primero", permiso: vi.fn(), cfg: vi.fn(),
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: datos.id } }) }));
vi.mock("@/hooks/useCanalQueRevive", () => ({ useCanalQueRevive: () => {} }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: datos.cfg }) }) }),
    rpc: (nombre: string) => nombre === "argos_mi_turno" ? datos.permiso() : Promise.resolve({ data: true }),
  },
}));

beforeEach(() => {
  vi.useFakeTimers();
  datos.id = "primero";
  datos.permiso.mockResolvedValue({ data: true });
  datos.cfg.mockResolvedValue({ data: { empresa_por_turno: "empresa", activo_por_turno: true, avisar_captura: true } });
});
afterEach(() => {
  vi.useRealTimers();
  marcarPausa(false);
  marcarPausaServidor(false);
  vi.resetAllMocks();
});
const avanzar = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
it("espera autorización tras la última pausa y reintenta si vuelve la red", async () => {
  const cambio = vi.fn();
  const quitar = escucharPausa(cambio);
  const { result, unmount } = renderHook(() => useMonitorEstado(true));
  expect(result.current.activo).toBeNull();
  await avanzar();
  expect(result.current.activo).toBe(true);
  act(() => { marcarPausa(true); marcarPausaServidor(true); marcarPausa(false); });
  expect(result.current.activo).toBe(false);
  expect(datos.permiso).toHaveBeenCalledTimes(1);
  datos.permiso.mockRejectedValueOnce(Error("sin red"));
  act(() => marcarPausaServidor(false));
  await avanzar();
  expect(result.current.activo).toBe(false);
  expect(cambio).toHaveBeenCalledTimes(2);
  expect(datos.permiso).toHaveBeenCalledTimes(2);
  act(() => { window.dispatchEvent(new Event("online")); });
  await avanzar();
  expect(result.current.activo).toBe(true);
  quitar();
  unmount();
  window.dispatchEvent(new Event("online"));
  expect(datos.cfg).toHaveBeenCalledTimes(3);
});
it("la autorización retrasada de otro usuario no habilita el monitor", async () => {
  let resolver!: (r: { data: boolean }) => void;
  datos.permiso.mockReturnValueOnce(new Promise(r => { resolver = r; })).mockResolvedValueOnce({ data: false });
  const { result, rerender, unmount } = renderHook(() => useMonitorEstado(true));
  await avanzar();
  datos.id = "segundo";
  rerender();
  await avanzar();
  resolver({ data: true });
  await avanzar();
  expect(result.current.activo).toBe(false);
  await avanzar(60_000);
  expect(result.current.activo).toBe(true);
  unmount();
});
it("distingue una marca vieja de una entrada permitida antes del turno", () => {
  const hoy = { aplica: true, obligatorio: true, abierta: true, horario_confirmado: true, terminos_ok: true,
    turno_inicio: "2026-12-31T13:00Z", turno_fin: "2026-12-31T21:00Z", puede_desde: "2026-12-31T12:45Z" };
  const ahora = Date.parse("2026-12-31T15:00Z");
  actualizarRequisitos({ ...hoy, marca_inicio: "2026-12-30T13:00Z" }, ahora);
  expect(motivoSinAvisos()).toBe("anterior");
  actualizarRequisitos({ ...hoy, marca_inicio: hoy.puede_desde }, ahora);
  expect(motivoSinAvisos()).toBeNull();
});
