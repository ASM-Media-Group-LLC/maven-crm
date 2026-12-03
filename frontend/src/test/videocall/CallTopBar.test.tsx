import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import CallTopBar from "@/pages/messenger/videocall/CallTopBar";

// Mock sonner
vi.mock("@/hooks/useLanguage", (original) =>
  import("@/test/messenger/espanolEnTests").then((m) => m.idiomaEnEspanol(original)));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() } }));

// Mock clipboard
Object.assign(navigator, {
  clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
});

describe("CallTopBar", () => {
  const defaultProps = {
    roomName: "Reunión de equipo",
    participantCount: 3,
    onOpenAdjustView: vi.fn(),
    shareLink: "https://example.com/call/test-room",
  };

  it("renders room name", () => {
    render(<CallTopBar {...defaultProps} />);
    expect(screen.getByText("Reunión de equipo")).toBeInTheDocument();
  });

  it("hides share link when hideShareLink is true", () => {
    render(<CallTopBar {...defaultProps} hideShareLink />);
    expect(screen.queryByTitle("Copiar enlace")).not.toBeInTheDocument();
  });

  // 02/12/2026 (como Zoom): arriba solo nombre y reloj; cuántos hay va en
  // «Participantes» de abajo. En la ventanita (compacto) sigue arriba.
  it("renders participant count (en la ventanita)", () => {
    render(<CallTopBar {...defaultProps} compact />);
    expect(screen.getByText("3 participantes")).toBeInTheDocument();
  });

  it("renders singular participant count (en la ventanita)", () => {
    render(<CallTopBar {...defaultProps} compact participantCount={1} />);
    expect(screen.getByText("1 participante")).toBeInTheDocument();
  });

  it("en grande: barra fina sin «N participantes»", () => {
    render(<CallTopBar {...defaultProps} />);
    expect(screen.queryByText("3 participantes")).toBeNull();
  });

  it("«Vista» arriba a la derecha elige orador o galería", async () => {
    const elegir = vi.fn();
    render(<CallTopBar {...defaultProps} vista={{ actual: "galeria", elegir }} />);
    fireEvent.click(screen.getByTitle("Vista"));
    const galeria = await screen.findByRole("menuitemradio", { name: "Vista de galería" });
    expect(galeria).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Vista del orador" }));
    expect(elegir).toHaveBeenCalledWith("orador");
  });

  it("«Mini» solo si la ventana de la app lo permite", () => {
    const onMini = vi.fn();
    const { rerender } = render(<CallTopBar {...defaultProps} />);
    expect(screen.queryByTitle("Achicar a ventanita")).toBeNull();
    rerender(<CallTopBar {...defaultProps} onMini={onMini} />);
    fireEvent.click(screen.getByTitle("Achicar a ventanita"));
    expect(onMini).toHaveBeenCalledOnce();
  });

  it("starts timer at 00:00", () => {
    render(<CallTopBar {...defaultProps} />);
    expect(screen.getByText("00:00")).toBeInTheDocument();
  });

  it("calls onOpenAdjustView when adjust view button clicked", () => {
    render(<CallTopBar {...defaultProps} />);
    const buttons = screen.getAllByRole("button");
    const adjustBtn = buttons.find(b => b.getAttribute("title") === "Ajustar vista");
    if (adjustBtn) {
      fireEvent.click(adjustBtn);
      expect(defaultProps.onOpenAdjustView).toHaveBeenCalled();
    }
  });

  it("copies share link when copy button clicked", () => {
    render(<CallTopBar {...defaultProps} />);
    const copyBtn = screen.getByTitle("Copiar enlace");
    fireEvent.click(copyBtn);
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(defaultProps.shareLink);
  });

  it("shows E2E badge when encrypted", () => {
    render(<CallTopBar {...defaultProps} isEncrypted />);
    expect(screen.getByText("E2E")).toBeInTheDocument();
  });

  it("does not show E2E badge by default", () => {
    render(<CallTopBar {...defaultProps} />);
    expect(screen.queryByText("E2E")).not.toBeInTheDocument();
  });
});
