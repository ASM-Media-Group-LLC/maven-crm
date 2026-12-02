// «Que se vea quién ya leyó el mensaje como WhatsApp: ✓ si no le ha llegado,
// ✓✓ si le llegó, ✓✓ azulito si ya lo abrió» (Alvaro, 01/12/2026).
//
// Lo que se cuida acá:
//   1. una sola regla (estadoDelVisto) para la burbuja y la lista;
//   2. que el azul se LEA en todos los skins y temas (contraste ≥3:1 medido con
//      los tokens reales de index.css, no con números copiados);
//   3. la burbuja: el leído va azul sobre su pastilla, y tocar los ✓ abre Info;
//   4. la lista: solo mis últimos mensajes, un «leído» no se vuelve a pedir y
//      un fallo no hace parpadear a ✓ (la tabla de recibos es la que más escribe);
//   5. Info del mensaje: Leído / Entregado / Sin entregar, y sin nombres para
//      quien no puede ver la lista de miembros.
// @ts-expect-error: el tsconfig de la app no trae los tipos de Node; vitest sí corre en Node.
import { readFileSync } from "node:fs";
// @ts-expect-error: el tsconfig de la app no trae los tipos de Node; vitest sí corre en Node.
import { resolve } from "node:path";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { estadoDelVisto } from "@/pages/messenger/estadoDelVisto";
import { hslToRgb, relativeLuminance, contrastRatio } from "@/lib/wcag";

vi.mock("@/hooks/useLanguage", (original) =>
  import("@/test/messenger/espanolEnTests").then((m) => m.idiomaEnEspanol(original)));

vi.mock("lucide-react", async (original) => ({
  ...(await original() as object),
  Check: (p: Record<string, unknown>) => <span data-testid="check-simple" {...p} />,
  CheckCheck: (p: Record<string, unknown>) => <span data-testid="check-doble" {...p} />,
}));

const consultas: string[][] = [];
let fallar = false;
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        in: (_col: string, ids: string[]) => {
          consultas.push(ids);
          return Promise.resolve(fallar ? { data: null, error: { message: "x" } } : { data: [], error: null });
        },
      }),
    }),
  },
}));

vi.mock("@/hooks/useExtrasDelChat", () => ({
  infoDelMensaje: async () => [
    { user_id: "ana", delivered_at: "2026-12-01T10:00:00Z", read_at: "2026-12-01T10:05:00Z" },
    { user_id: "beto", delivered_at: "2026-12-01T10:01:00Z", read_at: null },
  ],
}));

describe("una sola regla", () => {
  it("directo: ✓ → ✓✓ → ✓✓ azul", () => {
    expect(estadoDelVisto({ totalParticipants: 2, deliveredCount: 0, readCount: 0 })).toBe("enviado");
    expect(estadoDelVisto({ totalParticipants: 2, deliveredCount: 1, readCount: 0 })).toBe("entregado");
    expect(estadoDelVisto({ totalParticipants: 2, deliveredCount: 1, readCount: 1 })).toBe("leido");
  });
  it("grupo: azul SOLO cuando lo leyeron todos", () => {
    expect(estadoDelVisto({ totalParticipants: 5, deliveredCount: 4, readCount: 3 })).toBe("entregado");
    expect(estadoDelVisto({ totalParticipants: 5, deliveredCount: 4, readCount: 4 })).toBe("leido");
    expect(estadoDelVisto({ totalParticipants: 5, deliveredCount: 1, readCount: 0 })).toBe("entregado");
  });
});

// ── 2. contraste con los tokens reales ──────────────────────────────────────
// En jsdom import.meta.url no es file://: se resuelve desde la raíz del repo
// (donde vive vitest.config.ts).
// @ts-expect-error: el tsconfig de la app no trae los tipos de Node; vitest sí corre en Node.
const css: string = readFileSync(resolve(process.cwd(), "frontend/src/index.css"), "utf8");

/** Valor de un token dentro del PRIMER bloque que empieza con `selector {`. */
const token = (selector: string, nombre: string): [number, number, number] => {
  const i = css.indexOf(`${selector} {`);
  expect(i, `no está el bloque ${selector}`).toBeGreaterThanOrEqual(0);
  const bloque = css.slice(i, css.indexOf("\n  }", i));
  const m = bloque.match(new RegExp(`--${nombre}:\\s*([\\d.]+)\\s+([\\d.]+)%\\s+([\\d.]+)%`));
  expect(m, `no está --${nombre} en ${selector}`).not.toBeNull();
  return [Number(m![1]), Number(m![2]), Number(m![3])];
};
const lum = (hsl: [number, number, number]) => relativeLuminance(hslToRgb(...hsl));
const contraste = (a: [number, number, number], b: [number, number, number]) => contrastRatio(lum(a), lum(b));

describe("el azul se lee en todos los skins", () => {
  it("dentro de la burbuja: azul vs la pastilla (= letra de la burbuja) ≥ 3:1", () => {
    const blanco: [number, number, number] = [0, 0, 100];
    expect(contraste(token(":root", "visto-burbuja"), blanco)).toBeGreaterThanOrEqual(3);
    for (const skin of ["gris", "negro"]) {
      const sel = `.dark[data-skin="${skin}"]`;
      expect(contraste(token(sel, "visto-burbuja"), token(sel, "primary-foreground"))).toBeGreaterThanOrEqual(3);
    }
  });

  it("la pastilla se distingue de la burbuja en cada skin (≥ 3:1)", () => {
    const skins = [...css.matchAll(/:root\[data-skin="([a-z]+)"\] \{/g)].map((m) => m[1]);
    expect(skins.length).toBeGreaterThanOrEqual(10);
    for (const s of skins) {
      // Los skins claros llevan letra blanca (contrato AA de index.css).
      expect(contraste(token(`:root[data-skin="${s}"]`, "primary"), [0, 0, 100]), s).toBeGreaterThanOrEqual(3);
    }
    for (const s of ["gris", "negro"]) {
      const sel = `.dark[data-skin="${s}"]`;
      expect(contraste(token(sel, "primary"), token(sel, "primary-foreground")), s).toBeGreaterThanOrEqual(3);
    }
  });

  it("sobre superficies (lista, hilos, Info) ≥ 3:1 en claro y en oscuro", () => {
    for (const fondo of ["background", "card", "muted"]) {
      expect(contraste(token(":root", "visto"), token(":root", fondo)), fondo).toBeGreaterThanOrEqual(3);
      expect(contraste(token(".dark", "visto"), token(".dark", fondo)), fondo).toBeGreaterThanOrEqual(3);
      for (const s of ["gris", "negro"]) {
        expect(contraste(token(".dark", "visto"), token(`.dark[data-skin="${s}"]`, fondo)), `${s} ${fondo}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("el leído ya no es blanco: es el azul", () => {
    expect(contraste(token(":root", "visto-burbuja"), [0, 0, 100])).toBeGreaterThan(1.5);
  });
});

// ── 3. la burbuja ───────────────────────────────────────────────────────────
describe("la burbuja", async () => {
  const { default: ReadReceiptIndicator } = await import("@/pages/messenger/components/ReadReceiptIndicator");
  const perfiles = { a: { full_name: "Ana" } } as never;

  it("leído = ✓✓ azul sobre su pastilla; entregado = ✓✓ tenue", () => {
    const { unmount } = render(<ReadReceiptIndicator isMe deliveredByUsers={["a"]} readByUsers={["a"]} profiles={perfiles} totalParticipants={2} />);
    const leido = screen.getByTestId("check-doble");
    expect(leido.getAttribute("data-visto")).toBe("leido");
    expect(leido.className).toContain("text-visto-burbuja");
    expect(leido.parentElement!.className).toContain("bg-primary-foreground");
    unmount();
    render(<ReadReceiptIndicator isMe deliveredByUsers={["a"]} readByUsers={[]} profiles={perfiles} totalParticipants={2} />);
    const entregado = screen.getByTestId("check-doble");
    expect(entregado.getAttribute("data-visto")).toBe("entregado");
    expect(entregado.className).not.toContain("text-visto");
  });

  it("tocar los ✓ abre Info, sin abrir las acciones de la burbuja", () => {
    const abrir = vi.fn();
    const burbuja = vi.fn();
    render(
      <div onClick={burbuja}>
        <ReadReceiptIndicator isMe deliveredByUsers={["a"]} readByUsers={[]} profiles={perfiles} totalParticipants={3} onAbrirInfo={abrir} />
      </div>,
    );
    fireEvent.click(screen.getByRole("button"));
    expect(abrir).toHaveBeenCalledTimes(1);
    expect(burbuja).not.toHaveBeenCalled();
  });
});

// ── 4. la lista ─────────────────────────────────────────────────────────────
describe("los ✓ de la lista", async () => {
  const { vistosDeLaLista, idsPorPedir, recibosDeLaLista } = await import("@/hooks/vistosDeLaLista");
  const ultimos = [
    { id: "m1", conversation_id: "c1", sender_id: "yo" },
    { id: "m2", conversation_id: "c2", sender_id: "otra" },
    { id: "m3", conversation_id: "g", sender_id: "yo" },
  ];
  const filas = [
    { message_id: "m1", user_id: "ana", delivered_at: "x", read_at: "y" },
    { message_id: "m3", user_id: "ana", delivered_at: "x", read_at: "y" },
    { message_id: "m3", user_id: "beto", delivered_at: "x", read_at: null },
    { message_id: "m3", user_id: "yo", delivered_at: "x", read_at: "y" },
  ];

  it("solo mis últimos mensajes, con la regla de grupos", () => {
    const v = vistosDeLaLista({ yo: "yo", ultimos, participantesPorConversacion: { c1: 2, c2: 2, g: 3 }, filas, anteriores: {} });
    expect(v.c1).toEqual({ messageId: "m1", estado: "leido" });
    expect(v.c2).toBeUndefined();
    expect(v.g).toEqual({ messageId: "m3", estado: "entregado" });
  });

  it("un «leído» ya no se vuelve a pedir", () => {
    const anteriores = { c1: { messageId: "m1", estado: "leido" as const } };
    expect(idsPorPedir("yo", ultimos, anteriores)).toEqual(["m3"]);
    expect(vistosDeLaLista({ yo: "yo", ultimos, participantesPorConversacion: {}, filas: [], anteriores }).c1.estado).toBe("leido");
  });

  it("si la consulta falla, se queda lo que había (no parpadea a ✓)", () => {
    const anteriores = { g: { messageId: "m3", estado: "entregado" as const } };
    const v = vistosDeLaLista({ yo: "yo", ultimos, participantesPorConversacion: { g: 3 }, filas: null, anteriores });
    expect(v.g.estado).toBe("entregado");
    expect(v.c1).toBeUndefined();
  });

  it("pide en tandas de 100 y devuelve null si una falla", async () => {
    consultas.length = 0;
    const ids = Array.from({ length: 230 }, (_, i) => `m${i}`);
    expect(await recibosDeLaLista(ids)).toEqual([]);
    expect(consultas.map((c) => c.length)).toEqual([100, 100, 30]);
    fallar = true;
    expect(await recibosDeLaLista(ids)).toBeNull();
    fallar = false;
  });

  it("la fila dibuja el ✓ solo si el dato es de ESE último mensaje", async () => {
    const { default: VistoEnLaLista } = await import("@/pages/messenger/components/VistoEnLaLista");
    const ultimo = { id: "m1", sender_id: "yo", type: "text", is_deleted: false } as never;
    const { container, rerender } = render(<VistoEnLaLista userId="yo" conversation={{ lastMessage: ultimo, ultimoVisto: { messageId: "m1", estado: "leido" } }} />);
    expect(container.querySelector('[data-visto="leido"]')).not.toBeNull();
    expect(screen.getByTestId("check-doble").className).toContain("text-visto");
    rerender(<VistoEnLaLista userId="yo" conversation={{ lastMessage: ultimo, ultimoVisto: { messageId: "viejo", estado: "leido" } }} />);
    expect(container.innerHTML).toBe("");
    rerender(<VistoEnLaLista userId="otra" conversation={{ lastMessage: ultimo, ultimoVisto: { messageId: "m1", estado: "leido" } }} />);
    expect(container.innerHTML).toBe("");
  });
});

// ── 5. Info del mensaje ─────────────────────────────────────────────────────
describe("Info del mensaje", async () => {
  const { default: InfoDelMensaje } = await import("@/pages/messenger/components/InfoDelMensaje");
  const profiles = { ana: { full_name: "Ana" }, beto: { full_name: "Beto" }, caro: { full_name: "Caro" } } as never;

  it("Leído (azul) / Entregado / Sin entregar, con nombres", async () => {
    render(<InfoDelMensaje messageId="m" yo="yo" participantes={["yo", "ana", "beto", "caro"]} profiles={profiles} onClose={() => {}} />);
    await waitFor(() => expect(screen.getByText("Ana")).toBeInTheDocument());
    expect(screen.getByText("Beto")).toBeInTheDocument();
    expect(screen.getByText("Caro")).toBeInTheDocument();
    const leido = document.querySelector('[data-visto="leido"]')!;
    expect(leido.getAttribute("class")).toContain("text-visto");
    expect(document.querySelector('[data-visto="entregado"]')).not.toBeNull();
    expect(document.querySelector('[data-visto="enviado"]')).not.toBeNull();
  });

  it("a ciegas: solo las cuentas, sin nombres", async () => {
    render(<InfoDelMensaje aCiegas messageId="m" yo="yo" participantes={["yo", "ana", "beto", "caro"]} profiles={profiles} onClose={() => {}} />);
    await waitFor(() => expect(document.querySelector('[data-visto="leido"]')).not.toBeNull());
    expect(screen.queryByText("Ana")).toBeNull();
    expect(screen.queryByText("Caro")).toBeNull();
  });
});
