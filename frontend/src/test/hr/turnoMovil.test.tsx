import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router-dom";
import { EnPestanaDeArgos } from "@/components/hr/PiezasArgos";
import { TurnoTabla } from "@/components/hr/TurnoTabla";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useTurnoTabla } from "@/hooks/useTurnoTabla";
import { armarFila, instanteBogota } from "@/lib/turnoTabla";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/hooks/useLanguage", () => {
  const idioma = {
    language: "es",
    t: (k: string, v?: Record<string, unknown>) => v ? [k, ...Object.values(v)].join(" ") : k,
  };
  return { useLanguage: () => idioma, useLanguageSiHay: () => idioma };
});
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => true }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "jefe" } }) }));
vi.mock("@/hooks/useTurnoTabla", () => ({ useTurnoTabla: vi.fn() }));
vi.mock("@/hooks/useHoyDelEquipo", () => ({ hoyEnBogota: () => "2026-12-22" }));
vi.mock("@/hooks/useTurnosEmpresa", () => ({
  useTurnosEmpresa: () => ({ data: { turnos: [] } }),
  useTurnosDeLaGente: () => ({}),
  horaEnTurno: () => false,
}));
vi.mock("@/hooks/useAreasEmpresa", () => ({
  usePosicionesDeLaGente: () => ({
    data: new Map([["u1", [
      { posicion_id: "1", posicion: "Soporte" },
      { posicion_id: "2", posicion: "Coordinación regional de operaciones" },
    ]]]),
  }),
}));
vi.mock("@/hooks/useTurnoPersonas", () => ({ useTurnoPersonas: () => ({ personas: [] }) }));
vi.mock("@/hooks/useOrganigrama", () => ({ useOrganigrama: () => ({}) }));
vi.mock("@/components/UserAvatar", () => ({ UserAvatar: () => null }));

const dia = "2026-12-22";
const h = (hora: string) => instanteBogota(dia, hora);

function Ruta() {
  const { pathname, search } = useLocation();
  return <output>{pathname}{search}</output>;
}

function abrirTurno() {
  const fila = armarFila(dia, {
    userId: "u1", nombre: "Ana Laura Pérez",
    horario: { entrada: "08:00:00", salida: "16:00:00", toleranciaMin: 5, confirmado: true, comidaMin: 30, banoMin: 10 },
    segmentos: [
      { estado: "activo", inicio: h("08:15"), fin: h("10:00") },
      { estado: "sin_camara", inicio: h("10:00"), fin: h("10:05") },
    ],
    pausas: [
      { kind: "bano", inicio: h("08:26"), fin: h("08:29"), autoCerrada: false },
      { kind: "bano", inicio: h("09:20"), fin: h("09:26"), autoCerrada: false },
      { kind: "almuerzo", inicio: h("12:30"), fin: h("12:58"), autoCerrada: false },
    ],
    avisos: [{ tipo: "camara_apagada", at: h("10:01"), escalado: true, cerrado: true }],
    marcas: [{ inicio: h("08:15"), fin: h("16:00"), cierre: null }],
  }, h("17:00"));
  vi.mocked(useTurnoTabla).mockReturnValue({
    data: { filas: [{ ...fila, porAprobar: 2 }], calculadoAt: h("17:00") },
    fotos: {}, isLoading: false, isError: false,
  } as unknown as ReturnType<typeof useTurnoTabla>);
  render(
    <MemoryRouter initialEntries={["/hr/monitor-ia?t=turno&turno=todos&ver=todos"]}>
      <QueryClientProvider client={new QueryClient()}>
        <TooltipProvider>
          <EnPestanaDeArgos.Provider value={true}>
            <TurnoTabla />
            <Ruta />
          </EnPestanaDeArgos.Provider>
        </TooltipProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe("Turno en el teléfono", () => {
  it("conserva horario y llegada junto con los avisos y abre el expediente de ese día", () => {
    abrirTurno();
    const persona = screen.getByText("Ana Laura Pérez").closest("button")!;
    expect(persona).toHaveTextContent("Soporte · Coordinación regional de operaciones");
    expect(persona).toHaveTextContent(/8:00.*4:00.*hr.turno.llego 8:15/);
    expect(persona).toHaveTextContent("hr.flex.chip.porRevisar 2");
    expect(persona).toHaveTextContent("hr.turno.franja.aviso1 1");
    expect(screen.getByTestId("fuera-camara")).toHaveTextContent("hr.turno.cam.vez");
    expect(persona).toHaveTextContent("hr.turno.franja.bano hr.turno.idas 2 · hr.turno.pausas.minutos 9 10");
    expect(persona).toHaveTextContent("hr.turno.franja.comida hr.turno.pausas.minutos 28 30");
    fireEvent.click(within(persona).getByText("hr.turno.franja.bano"));
    expect(screen.getByText(`/hr/expediente/u1?dia=${dia}`)).toBeInTheDocument();
  });

  it("abre el filtro móvil, aplica dos posiciones y permite quitarlas juntas", () => {
    abrirTurno();
    fireEvent.click(screen.getByRole("button", { name: "hr.filtro.boton" }));
    const filtros = within(screen.getByRole("dialog"));
    const soporte = filtros.getByRole("checkbox", { name: /Soporte/ });
    const regional = filtros.getByRole("checkbox", { name: /Coordinación regional/ });
    fireEvent.click(soporte);
    fireEvent.click(regional);
    expect(soporte).toBeChecked();
    expect(regional).toBeChecked();
    expect(filtros.getByText("hr.filtro.activos 2")).toBeInTheDocument();
    fireEvent.click(filtros.getByRole("button", { name: "hr.filtro.limpiar" }));
    expect(soporte).not.toBeChecked();
    expect(regional).not.toBeChecked();
  });

  it("permite cambiar de turno y quitar filtros sin borrar la búsqueda por posición", () => {
    abrirTurno();
    const buscar = screen.getByPlaceholderText("hr.turno.buscarPersona");
    fireEvent.change(buscar, { target: { value: "regional" } });
    expect(screen.getByText("Ana Laura Pérez")).toBeInTheDocument();
    const turno = screen.getByRole("combobox", { name: "hr.turno.turno" });
    fireEvent.change(turno, { target: { value: "pm" } });
    expect(screen.queryByText("Ana Laura Pérez")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "hr.filtro.limpiar" }));
    expect(turno).toHaveValue("");
    expect(buscar).toHaveValue("regional");
    expect(screen.getByText("Ana Laura Pérez")).toBeInTheDocument();
  });
});
