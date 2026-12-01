// Ajustes → Empresa → «Al pasarse de una pausa» (Alvaro, 01/12/2026): la empresa
// elige si la comida se paga, si se marca salida, los minutos para volver, y si
// avisa al supervisor y lo registra en Argos. Cada modalidad (Posición) puede tener
// su margen; vacío = el de la empresa.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LanguageProvider } from "@/hooks/useLanguage";

const llamadas: Array<{ f: string; a: unknown }> = [];
const respuestas: Record<string, unknown> = {};
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (f: string, a?: unknown) => {
      llamadas.push({ f, a });
      return Promise.resolve({ data: respuestas[f] ?? null, error: null });
    },
  },
}));

import { ReglasPausas } from "@/components/horarios/ReglasPausas";

function montar(editable = true) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}><LanguageProvider><ReglasPausas editable={editable} /></LanguageProvider></QueryClientProvider>,
  );
}

beforeEach(() => {
  llamadas.length = 0;
  respuestas.pausas_reglas_de_mi_empresa = [{
    comida_pagada: false, desconectar: true, margen_comida_min: 10, margen_bano_min: 5, avisar_supervisor: true, abrir_caso: true,
  }];
  respuestas.pausas_margenes_de_modalidades = [
    { id: "m1", nombre: "1 hora", comida_min: 60, bano_min: 10, margen_comida_min: null, margen_bano_min: null },
  ];
});
afterEach(cleanup);

describe("Al pasarse de una pausa", () => {
  it("muestra las reglas de la empresa y guarda lo que se cambia", async () => {
    montar();
    const pagada = await screen.findByRole("switch", { name: "La comida se paga" });
    expect(pagada).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("switch", { name: "Marcar salida si no vuelve" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(pagada);
    fireEvent.click(screen.getAllByRole("button", { name: "Guardar" }).find((b) => !(b as HTMLButtonElement).disabled)!);
    await waitFor(() => expect(llamadas.some((l) => l.f === "pausas_reglas_guardar")).toBe(true));
    expect(llamadas.find((l) => l.f === "pausas_reglas_guardar")!.a).toEqual({
      _comida_pagada: true, _desconectar: true, _margen_comida: 10, _margen_bano: 5, _avisar_supervisor: true, _abrir_caso: true,
    });
  });

  it("el margen de cada modalidad: vacío muestra el de la empresa y se guarda como propio", async () => {
    montar();
    expect(await screen.findByText("1 hora")).toBeInTheDocument();
    const campos = screen.getAllByPlaceholderText("10");
    fireEvent.change(campos[0], { target: { value: "15" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Guardar" }).find((b) => !(b as HTMLButtonElement).disabled)!);
    await waitFor(() => expect(llamadas.some((l) => l.f === "pausas_modalidad_margenes_guardar")).toBe(true));
    expect(llamadas.find((l) => l.f === "pausas_modalidad_margenes_guardar")!.a).toEqual({ _id: "m1", _margen_comida: 15, _margen_bano: null });
  });

  it("sin permiso no hay botón de guardar", async () => {
    montar(false);
    await screen.findByText("1 hora");
    expect(screen.queryByRole("button", { name: "Guardar" })).toBeNull();
  });
});
