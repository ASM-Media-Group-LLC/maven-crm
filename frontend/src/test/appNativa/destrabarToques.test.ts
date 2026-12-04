import { describe, it, expect, afterEach } from "vitest";
import { destrabarToques } from "@/lib/destrabarToques";

// 04/12/2026: en la app de iPhone, elegir «Settings» en el menú de la persona (que
// vive dentro del panel lateral) dejaba el body con pointer-events:none pegado y la
// página no respondía ni dejaba llegar a «Borrar mi cuenta».

const fuentes = import.meta.glob(
  ["../../components/dashboard/DashboardSidebar.tsx", "../../components/dashboard/AppShell.tsx"],
  { query: "?raw", import: "default", eager: true },
) as Record<string, string>;
const de = (fin: string) => Object.entries(fuentes).find(([k]) => k.endsWith(fin))?.[1] ?? "";

afterEach(() => {
  document.body.style.pointerEvents = "";
  document.body.innerHTML = "";
});

describe("la página nunca queda sin toques", () => {
  it("quita el bloqueo pegado cuando no hay nada abierto", () => {
    document.body.style.pointerEvents = "none";
    expect(destrabarToques()).toBe(true);
    expect(document.body.style.pointerEvents).toBe("");
  });

  it("no lo quita si hay una ventana abierta de verdad", () => {
    document.body.style.pointerEvents = "none";
    document.body.innerHTML = '<div role="dialog" data-state="open"></div>';
    expect(destrabarToques()).toBe(false);
    expect(document.body.style.pointerEvents).toBe("none");
  });

  it("el menú de la persona no es modal y el cascarón destraba al cambiar de pantalla", () => {
    expect(de("DashboardSidebar.tsx")).toContain("<DropdownMenu modal={false}>");
    expect(de("AppShell.tsx")).toContain("destrabarToques()");
  });
});
