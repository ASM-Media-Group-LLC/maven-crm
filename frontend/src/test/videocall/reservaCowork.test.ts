import { afterEach, describe, expect, it, vi } from "vitest";
import { reservarCowork } from "@/lib/reservaCowork";
import { CLAVES_SALA_TOMADA } from "@/lib/sesionDuplicada";
import { compartido } from "@/lib/i18n/compartido";

describe("Reserva entre equipos de Cowork", () => {
  afterEach(() => { vi.useRealTimers(); });

  it("preserva la primera conexión y una salida tardía nunca libera la segunda", async () => {
    vi.useFakeTimers();
    let dueño = "";
    const cliente = { rpc: vi.fn((_nombre: string, p: { p_intento: string; p_accion: string }) => ({
      abortSignal: async () => {
        if (p.p_accion === "trasladar" || (!dueño && p.p_accion === "reservar")) dueño = p.p_intento;
        const propia = dueño === p.p_intento;
        if (propia && p.p_accion === "soltar") dueño = "";
        return { data: propia, error: null };
      },
    })) };
    const abrir = (id: string, mover = false) => reservarCowork(cliente, "cowork_12345678_1", id, mover);
    const [a, b] = await Promise.all([abrir("app"), abrir("web")]);
    expect(a).toBeTruthy();
    expect(b).toBeNull();
    const inicial = dueño;
    await vi.advanceTimersByTimeAsync(25_000);
    expect(cliente.rpc.mock.calls.slice(-1)[0]?.[1].p_accion).toBe("renovar");
    const traslado = await abrir("web", true);
    expect(traslado).toBeTruthy();
    expect(dueño).not.toBe(inicial);
    a?.soltar();
    a?.soltar();
    expect(await abrir("app")).toBeNull();
    traslado?.soltar();
    const ultimo = await abrir("app");
    expect(ultimo).toBeTruthy();
    ultimo?.soltar();
    const total = cliente.rpc.mock.calls.length;
    await vi.advanceTimersByTimeAsync(100_000);
    expect(cliente.rpc).toHaveBeenCalledTimes(total);
  });

  it("un fallo de red no da permiso para entrar a ciegas", async () => {
    const cliente = { rpc: () => ({ abortSignal: async () => ({ data: null, error: "red" }) }) };
    await expect(reservarCowork(cliente, "cowork_12345678_1", "app", false)).rejects.toThrow(/fetch/);
  });

  it("ofrece el traslado antes de cortar y explica la consecuencia", () => {
    const textos = CLAVES_SALA_TOMADA.enUso;
    expect(compartido[textos.usarAqui]).toMatchObject({ es: "Usar aquí", en: "Use here" });
    expect(compartido[textos.detalle].es).toContain("se cerrará allí");
  });
});
