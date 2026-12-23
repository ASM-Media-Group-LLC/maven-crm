import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import type { ReactNode } from "react";
import { ConectadosAhoraPanel } from "@/components/hr/ConectadosAhoraPanel";
import { DondeEstaPanel } from "@/components/hr/DondeEstaPanel";
import { PantallazosVivoPanel } from "@/components/hr/PantallazosVivoPanel";

const TOMA = "2026-11-18T20:30:00Z";
const CAMARA = "2026-11-18T20:32:00Z";
const DETALLE = "2026-11-18T20:28:00Z";
const registros = [
  { user_id: "a", tipo: "camara", path: "camara-a", created_at: CAMARA },
  { user_id: "a", tipo: "pantalla", path: "pantalla-a", created_at: TOMA },
  { user_id: "a", tipo: "pantalla", path: "anterior-a", veredicto: "Diseño de catálogo", created_at: DETALLE },
  { user_id: "b", tipo: "pantalla", path: null, nas_path: "pantalla-b", en_nas: true, created_at: TOMA },
];
const perfiles = [{ id: "a", full_name: "Ángela" }, { id: "b", full_name: "Tomás" }];
const firma = vi.fn(async (ruta: string) => "/foto/" + ruta);
const nas = vi.fn(async (rutas: string[]) => Object.fromEntries(rutas.map((r) => [r, "/nas/" + r])));
const obtenerCapturas = vi.fn();
let errorLectura = false;

vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => true }));
vi.mock("@/hooks/useLanguage", () => {
  const idioma = { language: "es", t: (k: string) => k };
  return { useLanguage: () => idioma, useLanguageSiHay: () => idioma };
});
vi.mock("@/hooks/useMonitorEventos", () => ({
  urlCaptura: (r: string) => firma(r),
  urlsDeNas: (r: string[]) => nas(r),
}));
vi.mock("@/hooks/useAtencionAhora", () => ({ useAtencionAhora: () => ({ personas: [] }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  rpc: async () => ({
    data: perfiles.map((p, i) => ({
      nombre: p.full_name, user_id: p.id, equipo: i ? "Ventas" : "Diseño", estado: "activo",
      pantalla_que: i ? null : "Diseño de catálogo", pantalla_at: DETALLE, captura_at: TOMA,
    })), error: null,
  }),
  from: (tabla: string) => {
    let filas = registros;
    const consulta = {
      select: () => consulta,
      in: async () => ({ data: perfiles, error: null }),
      eq: (campo: "user_id" | "tipo", valor: string) => {
        filas = filas.filter((f) => f[campo] === valor);
        return consulta;
      },
      gte: () => consulta,
      order: () => consulta,
      limit: async (n: number) => {
        obtenerCapturas(tabla);
        return { data: errorLectura ? null : filas.slice(0, n), error: null };
      },
    };
    return consulta;
  },
} }));

function montar(contenido: ReactNode) {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  render(<MemoryRouter><QueryClientProvider client={cliente}>{contenido}</QueryClientProvider></MemoryRouter>);
}

beforeEach(() => {
  vi.clearAllMocks();
  errorLectura = false;
});

describe("Argos en teléfono", () => {
  it("al abrir el mural se puede cambiar de pantalla a cámara sin tapar la captura", async () => {
    montar(<PantallazosVivoPanel />);
    fireEvent.click(await screen.findByRole("img", { name: "Ángela" }));
    const modal = within(await screen.findByRole("dialog"));
    expect(modal.getByRole("img", { name: "Ángela" })).toHaveAttribute("src", "/foto/pantalla-a");
    fireEvent.click(modal.getByRole("button", { name: /hr.pantallazos.camara/ }));
    expect(modal.getByRole("img", { name: "Ángela" })).toHaveAttribute("src", "/foto/camara-a");
  });

  it("busca por nombre o actividad sin firmar fotos y conserva el filtro al cerrar el visor", async () => {
    montar(<ConectadosAhoraPanel />);
    const buscar = await screen.findByRole("searchbox");
    fireEvent.change(buscar, { target: { value: "angela" } });
    expect(screen.queryByText("Tomás")).not.toBeInTheDocument();
    fireEvent.change(buscar, { target: { value: "catalogo" } });
    expect(screen.getByText("Ángela")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(firma).not.toHaveBeenCalled();
    expect(nas).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("hr.monia.verCaptura"));
    const modal = within(await screen.findByRole("dialog"));
    expect(await modal.findByRole("img", { name: "Ángela" })).toHaveAttribute("src", "/foto/pantalla-a");
    expect(firma).toHaveBeenCalledTimes(2);
    expect(nas).not.toHaveBeenCalled();
    expect(modal.getByText("3:30 PM")).toHaveAttribute("datetime", TOMA);
    expect(modal.getByText("3:32 PM")).toHaveAttribute("datetime", CAMARA);
    expect(modal.getByText(/3:28 PM/)).toHaveAttribute("datetime", DETALLE);
    fireEvent.click(modal.getByRole("button", { name: /hr.pantallazos.camara/ }));
    expect(modal.getByRole("img", { name: "Ángela" })).toHaveAttribute("src", "/foto/camara-a");
    fireEvent.click(modal.getByRole("button", { name: "common.close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(buscar).toHaveValue("catalogo");
    fireEvent.change(buscar, { target: { value: "inexistente" } });
    expect(screen.getByText("hr.movil.sinResultados")).toBeInTheDocument();
  });

  it("en Presencia, espera a que se toque una persona y pide solo sus imágenes", async () => {
    montar(<DondeEstaPanel />);
    await screen.findByText("Tomás");
    expect(obtenerCapturas).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("hr.donde.porEquipo"), { target: { value: "Ventas" } });
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    fireEvent.click(screen.getByText("hr.monia.verCaptura"));
    const modal = within(await screen.findByRole("dialog"));
    expect(await modal.findByRole("img", { name: "Tomás" })).toHaveAttribute("src", "/nas/pantalla-b");
    expect(nas).toHaveBeenCalledWith(["pantalla-b"]);
    expect(firma).not.toHaveBeenCalled();
    expect(obtenerCapturas).toHaveBeenCalledTimes(2);
    expect(modal.queryByText("hr.pantallazos.camara")).not.toBeInTheDocument();
    expect(screen.queryByText("Ángela")).not.toBeInTheDocument();
  });

  it("si falla la lectura o la descarga, ofrece reintentar y nunca lo cuenta como ausencia", async () => {
    errorLectura = true;
    montar(<DondeEstaPanel />);
    const persona = (await screen.findAllByRole("listitem")).find((el) => el.textContent?.includes("Ángela"))!;
    fireEvent.click(within(persona).getByText("hr.monia.verCaptura"));
    const modal = within(await screen.findByRole("dialog"));
    expect(await modal.findByRole("alert")).toHaveTextContent("hr.pantallazos.error");
    expect(modal.queryByText("hr.donde.sinPantallazos")).not.toBeInTheDocument();
    errorLectura = false;
    fireEvent.click(modal.getByText("hr.donde.reintentar"));
    fireEvent.error(await modal.findByRole("img", { name: "Ángela" }));
    expect(await modal.findByRole("alert")).toHaveTextContent("hr.pantallazos.error");
    fireEvent.click(modal.getByText("hr.donde.reintentar"));
    expect(await modal.findByRole("img", { name: "Ángela" })).toHaveAttribute("src", "/foto/pantalla-a");
  });
});
