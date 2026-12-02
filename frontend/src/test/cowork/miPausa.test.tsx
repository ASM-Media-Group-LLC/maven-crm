import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import MiPausa, { estadoMiPausa, inicialesDe, relojDePausa } from "@/pages/cowork/MiPausa";
import { traducir } from "@/lib/i18n";

describe("inicialesDe", () => {
  it("toma la primera y la última palabra", () => {
    expect(inicialesDe("Grace Duque")).toBe("GD");
    expect(inicialesDe("María De Los Ángeles Suárez")).toBe("MS");
    expect(inicialesDe("Mario")).toBe("M");
    expect(inicialesDe("")).toBe("·");
  });
});

describe("reloj y color de la pausa", () => {
  it("el reloj grande cuenta lo transcurrido", () => {
    expect(relojDePausa(0)).toBe("0:00");
    expect(relojDePausa(53 * 60 + 12)).toBe("53:12");
    expect(relojDePausa(3725)).toBe("1:02:05");
  });
  it("amarillo en los últimos 5 min, rojo al pasarse, neutro sin tope", () => {
    expect(estadoMiPausa(600)).toBe("ok");
    expect(estadoMiPausa(240)).toBe("poco");
    expect(estadoMiPausa(-1)).toBe("excedida");
    expect(estadoMiPausa(null)).toBe("ok");
  });
});

describe("<MiPausa> plana como Cowork", () => {
  const base = { kind: "almuerzo" as const, horaDesde: "1:10 p. m.", onVolver: () => {}, t: traducir };

  it("1 hora de almuerzo, 53 min dentro: le quedan 7 (no «de 30 min»)", () => {
    render(<MiPausa {...base} segundos={53 * 60} restanteSeg={7 * 60} />);
    expect(screen.getByTestId("mi-pausa").dataset.estado).toBe("ok");
    expect(screen.getByText(traducir("cowork.pauseTile.inLunch"))).toBeInTheDocument();
    expect(screen.getByTestId("mi-pausa-reloj").textContent).toBe("53:00");
    expect(screen.getByTestId("mi-pausa-restante").textContent).toBe(traducir("cowork.miPausa.quedan", { n: 7 }));
    expect(screen.getByText(traducir("cowork.miPausa.imBack"))).toBeInTheDocument();
  });

  it("al pasarse dice «Te pasaste N min» en rojo", () => {
    render(<MiPausa {...base} segundos={63 * 60} restanteSeg={-3 * 60} />);
    expect(screen.getByTestId("mi-pausa").dataset.estado).toBe("excedida");
    const r = screen.getByTestId("mi-pausa-restante");
    expect(r.textContent).toBe(traducir("cowork.miPausa.pasaste", { n: 3 }));
    expect(r.className).toContain("text-destructive");
  });

  it("sin luna, estrellas, montañas, anillo del avatar ni recuadros: fondo de Maven", () => {
    const { container } = render(<MiPausa {...base} segundos={60} restanteSeg={null} />);
    const raiz = screen.getByTestId("mi-pausa");
    expect(raiz.className).toContain("bg-background");
    expect(container.querySelector("svg")).toBeNull();
    expect(container.querySelector(".rounded-xl")).toBeNull();
    expect(screen.getByTestId("mi-pausa-restante").textContent).toBe("");
  });
});
