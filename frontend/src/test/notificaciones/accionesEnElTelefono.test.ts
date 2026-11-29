import { describe, expect, it } from "vitest";

// 28/11/2026: Archivar/Borrar en la campana y las acciones de un hilo eran
// `opacity-0 group-hover:opacity-100`: en el teléfono (sin hover) no se veían
// pero se podían tocar sin querer. Ahora, como MessageBubble: con mouse
// aparecen al pasar por encima; en táctil se ven y son de tamaño de dedo.
const fuentes = import.meta.glob(["../../components/notifications/NotificationItem.tsx", "../../pages/messenger/components/ThreadPanel.tsx"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const de = (fin: string) => Object.entries(fuentes).find(([k]) => k.endsWith(fin))![1];

describe("acciones visibles en táctil", () => {
  it("la campana: solo se esconden con mouse y en táctil miden 44 px", () => {
    const src = de("NotificationItem.tsx");
    expect(src).not.toMatch(/"[^"]*\bopacity-0 group-hover:opacity-100/);
    expect(src).toContain("[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100");
    expect(src).toContain("[@media(hover:none)]:h-11 [@media(hover:none)]:w-11");
    expect(src.match(/className=\{(`\$\{)?ACCION_NOTIF/g)?.length).toBe(2);
  });

  it("el hilo: igual, con botones de 32 px en táctil", () => {
    const src = de("ThreadPanel.tsx");
    expect(src).not.toContain("opacity-0 group-hover/msg:opacity-100");
    expect(src).toContain("[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/msg:opacity-100");
    expect(src.match(/\[@media\(hover:none\)\]:h-8 \[@media\(hover:none\)\]:w-8/g)?.length).toBe(2);
  });
});
