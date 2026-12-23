import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import HRMonitorIA from "@/pages/hr/HRMonitorIA";

const datos = vi.hoisted(() => ({
  movil: true, estado: "activo", presencia: true, revision: false, ajustes: false, permisosFallan: false, reintentar: vi.fn(),
}));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => datos.movil }));
vi.mock("@/hooks/useLanguage", () => ({ useLanguageSiHay: () => null, useLanguage: () => ({ t: (k: string) => k }) }));
vi.mock("@/hooks/useHorariosEquipo", () => ({ useHorariosEquipo: () => ({ data: [] }) }));
vi.mock("@/hooks/useUserRole", () => ({ useUserRole: () => ({ isAdmin: false }) }));
vi.mock("@/hooks/useEsDueno", () => ({ useEsDueno: () => ({ esDueno: false }) }));
vi.mock("@/hooks/useEsRh", () => ({ useEsRh: () => ({ esRh: false }) }));
vi.mock("@/hooks/useOnlyOffice", () => ({ useExportarHorasAHoja: () => ({}) }));
vi.mock("@/hooks/useCasosArgos", () => ({ useFuncionesCasos: () => ({ data: { juzgar: datos.revision } }) }));
vi.mock("@/hooks/usePermissions", () => ({ usePermissions: () => ({
  canFunction: (k: string) => k === "N:argos.presencia" ? datos.presencia : k === "N:argos.ajustes" && datos.ajustes,
  hayError: datos.permisosFallan, reintentar: datos.reintentar,
}) }));
vi.mock("@/hooks/useMonitorConfig", () => ({ useMonitorConfig: () => ({
  config: datos.estado === "cargando" ? null : { activo: datos.estado !== "apagado" },
  error: datos.estado === "error", reintentar: datos.reintentar,
}) }));
vi.mock("@/components/hr/TurnoTabla", () => ({ TurnoTabla: () => <div data-testid="turno" /> }));
vi.mock("@/components/hr/DondeEstaPanel", () => ({ DondeEstaPanel: () => <div data-testid="donde" /> }));
vi.mock("@/components/hr/ConectadosAhoraPanel", () => ({ ConectadosAhoraPanel: () => <div data-testid="gente" /> }));
vi.mock("@/components/hr/PantallazosVivoPanel", () => ({ PantallazosVivoPanel: () => <div data-testid="fotos" /> }));
vi.mock("@/components/hr/RevisionCasos", () => ({ RevisionCasos: () => <div data-testid="casos" /> }));

function Ruta() {
  return <span data-testid="ruta">{useLocation().search}</span>;
}

function abrir(busqueda = "") {
  return render(<MemoryRouter initialEntries={["/hr/monitor-ia" + busqueda]}><HRMonitorIA /><Ruta /></MemoryRouter>);
}

beforeEach(() => {
  Object.assign(datos, { movil: true, estado: "activo", presencia: true, revision: false, ajustes: false, permisosFallan: false });
  datos.reintentar.mockClear();
});

describe("Navegación móvil de Argos", () => {
  it("solo monta el mural al solicitarlo y conserva la fecha y el equipo", async () => {
    abrir("?t=envivo&dia=2026-12-10&eq=QA");
    expect(await screen.findByTestId("gente")).toBeVisible();
    expect(screen.queryByTestId("fotos")).toBeNull();
    fireEvent.click(screen.getByText("hr.movil.pantallas"));
    expect(await screen.findByTestId("fotos")).toBeVisible();
    expect(screen.queryByTestId("gente")).toBeNull();
    expect(screen.getByTestId("ruta")).toHaveTextContent("dia=2026-12-10&eq=QA&vista=pantallas");
    fireEvent.click(screen.getByText("hr.monia.tab.donde"));
    expect(screen.getByTestId("donde")).toBeVisible();
    fireEvent.click(screen.getByText("hr.monia.tab.ahora"));
    expect(await screen.findByTestId("fotos")).toBeVisible();
  });

  it("no presenta controles de revisión o ajustes sin autorización, incluso con enlace directo", () => {
    abrir("?t=revision");
    expect(screen.getByTestId("turno")).toBeVisible();
    fireEvent.click(screen.getByText("hr.movil.mas"));
    expect(screen.queryByText("hr.monia.tab.revision")).toBeNull();
    expect(screen.queryByText("hr.monia.tab.ajustes")).toBeNull();
    expect(screen.queryByText("hr.monia.exportarHoras")).toBeNull();
    expect(screen.getByText("hr.monia.tab.llamadas")).toBeVisible();
  });

  it("permite abrir revisión desde el menú de quien sí la tiene", async () => {
    datos.revision = true;
    abrir();
    fireEvent.click(screen.getByText("hr.movil.mas"));
    fireEvent.click(screen.getByText("hr.monia.tab.revision"));
    expect(await screen.findByTestId("casos")).toBeVisible();
  });

  it.each(["error", "cargando", "apagado"])("no muestra activo si el estado es %s", (estado) => {
    datos.estado = estado;
    abrir();
    expect(screen.queryByText("hr.monia.activo")).toBeNull();
    if (estado === "error") {
      fireEvent.click(screen.getByText("common.retry"));
      expect(datos.reintentar).toHaveBeenCalledOnce();
    }
  });

  it("una consulta fallida no se interpreta como falta de acceso", () => {
    datos.permisosFallan = true;
    datos.presencia = false;
    abrir();
    expect(screen.getByText("hr.monia.errorPermisos")).toBeVisible();
    expect(screen.queryByText("common.noPermission")).toBeNull();
  });

  it("en escritorio se mantienen ambos paneles", async () => {
    datos.movil = false;
    abrir("?t=ahora&vista=pantallas");
    expect(await screen.findByTestId("gente")).toBeVisible();
    expect(await screen.findByTestId("fotos")).toBeVisible();
  });
});
