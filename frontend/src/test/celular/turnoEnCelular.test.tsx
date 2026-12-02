// EL CELULAR NO MARCA TURNO NI CUENTA HORAS (Alvaro, 02/12/2026). La base lo hace
// cumplir; la pantalla esconde los botones con la MISMA regla de dispositivo.
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { esDispositivoCelular } from "@/hooks/useTurnoEnCelular";

let bloqueado = true;
const turno = { aplica: true, abierta: false, en_pausa: false, puede: true, puede_desde: null, turno_inicio: null, turno_fin: null, sigue_hasta: null, cupo_seg: 0, pausa_usada_seg: 0 };
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "persona" } }) }));
vi.mock("@/hooks/useLanguage", () => ({ useLanguage: () => ({ t: (key: string) => key }) }));
vi.mock("@/hooks/useMiTurno", () => ({ useMiTurno: () => ({ data: turno }), useAccionesTurno: () => ({ entrar: { mutate: vi.fn() }, salir: { mutate: vi.fn() }, sigo: { mutate: vi.fn() } }) }));
vi.mock("@/hooks/useJornada", () => ({ useJornadaConfig: () => ({ data: { configurada: false } }), useJornadaAcciones: () => ({}) }));
vi.mock("@/hooks/usePausas", () => ({ useMiPausa: () => ({ data: null }), usePausaAbierta: () => ({ data: null }) }));
vi.mock("@/hooks/useTurnoEnCelular", async (orig) => ({ ...(await orig<typeof import("@/hooks/useTurnoEnCelular")>()), useTurnoBloqueadoEnCelular: () => bloqueado }));
vi.mock("@/components/turno/RegistrosJornada", () => ({ RegistrosJornada: () => <div /> }));
vi.mock("@/lib/ahoraCompartido", () => ({ useAhoraCadaSegundo: () => Date.parse("2026-12-02T13:00:00Z") }));
vi.mock("react-router-dom", () => ({ useNavigate: () => vi.fn() }));

import { TurnoEnMenu } from "@/components/turno/TurnoEnMenu";

afterEach(cleanup);

describe("Turno en el celular", () => {
  it("reconoce celulares y deja la app de computador y los navegadores de escritorio", () => {
    expect(esDispositivoCelular("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148")).toBe(true);
    expect(esDispositivoCelular("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36")).toBe(true);
    expect(esDispositivoCelular("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131 Safari/537.36")).toBe(false);
    expect(esDispositivoCelular("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Electron/33 MavenEscritorio/2.1")).toBe(false);
    expect(esDispositivoCelular("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36")).toBe(false);
  });

  it("en el celular no hay botón de marcar: dice que se marca en la computadora", () => {
    bloqueado = true;
    render(<TurnoEnMenu />);
    expect(screen.getByText("cowork.turno.soloComputadora")).toBeInTheDocument();
    expect(screen.queryByText("cowork.turno.marcarEntrada")).toBeNull();
  });
});
