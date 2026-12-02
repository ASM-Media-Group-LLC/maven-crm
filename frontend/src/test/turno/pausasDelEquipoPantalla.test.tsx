import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

// La pantalla «Pausas del equipo»: sin el permiso no se ve la lista; con él, la fila
// propia no se puede elegir y «Aplicar» manda solo a las personas elegidas.
const { estado, asignar } = vi.hoisted(() => ({
  estado: { puede: false },
  asignar: { mutate: vi.fn(), isPending: false },
}));
vi.mock("@/hooks/useLanguage", () => ({ useLanguage: () => ({ t: (k: string) => k }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/components/ui/page", () => ({ Page: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/ui/page-header", () => ({ PageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }));
vi.mock("@/hooks/usePausas", () => ({
  usePuedoCambiarPausasEquipo: () => ({ isLoading: false, data: estado.puede }),
  useModalidades: () => ({ data: { puede_editar: false, modalidades: [
    { id: "m60", nombre: "1 hora", comida_min: 60, bano_min: 10, activa: true, personas: 0, puestos: 0 },
    { id: "m30", nombre: "30 minutos", comida_min: 30, bano_min: 10, activa: true, personas: 0, puestos: 0 },
  ] } }),
  usePausasEquipo: () => ({ isLoading: false, isError: false, data: [
    { user_id: "yo", nombre: "Andrea RR. HH.", avatar_url: null, posicion: "HHRR", posicion_modalidad_id: "m60", posicion_modalidad: "1 hora", posicion_comida_min: 60, posicion_bano_min: 10, persona_modalidad_id: null, persona_comida_min: null, persona_bano_min: null, comida_min: 60, bano_min: 10, origen: "puesto", soy_yo: true },
    { user_id: "b", nombre: "Brayan", avatar_url: null, posicion: "Marketing", posicion_modalidad_id: "m30", posicion_modalidad: "30 minutos", posicion_comida_min: 30, posicion_bano_min: 10, persona_modalidad_id: null, persona_comida_min: null, persona_bano_min: null, comida_min: 30, bano_min: 10, origen: "puesto", soy_yo: false },
  ], refetch: vi.fn() }),
  useAsignarPausasEquipo: () => asignar,
}));
import PausasEquipo from "@/pages/hr/PausasEquipo";

beforeEach(() => { cleanup(); vi.clearAllMocks(); estado.puede = false; });

describe("Pausas del equipo", () => {
  it("sin permiso: ni lista ni botón", () => {
    render(<MemoryRouter><PausasEquipo /></MemoryRouter>);
    expect(screen.getByText("hr.pausasEq.sinPermiso")).toBeInTheDocument();
    expect(screen.queryByText("Brayan")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "hr.pausasEq.aplicar" })).not.toBeInTheDocument();
  });

  it("con permiso: la propia no se elige y se aplica 1 hora a quien se marcó", () => {
    estado.puede = true;
    render(<MemoryRouter><PausasEquipo /></MemoryRouter>);
    expect(screen.getByRole("checkbox", { name: "Andrea RR. HH." })).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Brayan" }));
    fireEvent.change(screen.getByRole("combobox", { name: "hr.pausasEq.ponerles" }), { target: { value: "m60" } });
    fireEvent.click(screen.getByRole("button", { name: "hr.pausasEq.aplicar" }));
    expect(asignar.mutate).toHaveBeenCalledWith({ uids: ["b"], modalidadId: "m60", comida: null, bano: null }, expect.any(Object));
  });

  it("«Elegir a todos» nunca se incluye a uno mismo", () => {
    estado.puede = true;
    render(<MemoryRouter><PausasEquipo /></MemoryRouter>);
    fireEvent.click(screen.getByRole("checkbox", { name: "hr.pausasEq.todos" }));
    fireEvent.click(screen.getByRole("button", { name: "hr.pausasEq.aplicar" }));
    expect(asignar.mutate).toHaveBeenCalledWith({ uids: ["b"], modalidadId: null, comida: null, bano: null }, expect.any(Object));
  });
});
