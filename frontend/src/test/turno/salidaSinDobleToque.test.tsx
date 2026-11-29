import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ConfirmarSalida, PreguntaSigues, AvisoEntrada } from "@/components/turno/PiezasTurno";

// 28/11/2026: «Marcar salida» y «Sí, sigo» se podían tocar dos veces y, si
// fallaban, no decían nada. Mientras se guarda, los botones se apagan y giran.

const t = (k: string) => k;
const menu = Object.values(import.meta.glob("../../components/turno/TurnoEnMenu.tsx", { query: "?raw", import: "default", eager: true }))[0] as string;

describe("salida y «Sí, sigo» sin doble toque", () => {
  it("ConfirmarSalida guardando: el botón se apaga", () => {
    const onConfirmar = vi.fn();
    render(<ConfirmarSalida transcurridoSeg={3600} onConfirmar={onConfirmar} guardando t={t as never} />);
    const boton = screen.getByRole("button", { name: "cowork.turno.marcarSalida" });
    expect(boton).toBeDisabled();
    fireEvent.click(boton);
    expect(onConfirmar).not.toHaveBeenCalled();
  });

  it("PreguntaSigues: con la salida o el «sigo» en camino, los dos botones se apagan", () => {
    const { rerender } = render(<PreguntaSigues salida="16:00" minutosParaCerrar={5} saliendo t={t as never} />);
    expect(screen.getByRole("button", { name: "cowork.turno.marcarSalida" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "cowork.turno.sigues.si" })).toBeDisabled();
    rerender(<PreguntaSigues salida="16:00" minutosParaCerrar={5} t={t as never} />);
    expect(screen.getByRole("button", { name: "cowork.turno.sigues.si" })).not.toBeDisabled();
  });

  it("AvisoEntrada guardando: no se marca entrada dos veces", () => {
    render(<AvisoEntrada primeraVez={false} guardando t={t as never} />);
    expect(screen.getByRole("button", { name: "cowork.turno.marcarEntrada" })).toBeDisabled();
  });

  it("TurnoEnMenu pasa isPending y avisa si «Sí, sigo» falla", () => {
    expect(menu).toContain("guardando={salir.isPending}");
    expect(menu).toContain("siguiendo={sigo.isPending}");
    expect(menu).toContain('t("cowork.turno.toast.noSigo")');
    expect(menu).toContain("if (salir.isPending) return;");
  });
});
