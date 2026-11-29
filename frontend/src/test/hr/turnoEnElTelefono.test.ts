import { describe, expect, it } from "vitest";

// 28/11/2026: Argos → Shift. Primero en el teléfono (375 px): el título quedaba una
// palabra por renglón y los días se encimaban. Luego, la cabecera compacta en 3
// líneas (Alvaro: «porfa estética»): título y día · los números · las vistas.
const src = Object.values(import.meta.glob("../../components/hr/TurnoTabla.tsx", { query: "?raw", import: "default", eager: true }))[0] as string;
const cabeza = Object.values(import.meta.glob("../../components/hr/CabezaShift.tsx", { query: "?raw", import: "default", eager: true }))[0] as string;
const filtro = Object.values(import.meta.glob("../../components/hr/FiltroShift.tsx", { query: "?raw", import: "default", eager: true }))[0] as string;

describe("la cabecera de Shift, compacta", () => {
  it("TurnoTabla usa la cabecera con el día, el buscador, el turno y el filtro", () => {
    expect(src).toContain("<CabezaShift");
    expect(src).toContain("dia={dia} hoy={hoy} irA={irA}");
    expect(src).toContain("buscar={buscar} onBuscar={setBuscar}");
    expect(src).toContain("onTurno={(j) => { setTurnoElegido(true); setTurno(j); }}");
    expect(src).toContain("filtroBoton={<FiltroShift");
    // «Activos ahora» mirando otro día lleva a hoy.
    expect(src).toContain('if (k === "activos" && !esHoy) irA(hoy); setFiltro(k);');
  });

  it("línea 1: en el teléfono el título va solo y los controles debajo; desde sm, en un renglón", () => {
    expect(cabeza).toContain('className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"');
  });

  it("el día va de uno en uno, sin pasar de hoy, con «Hoy»/«Ayer» y el calendario", () => {
    expect(cabeza).toContain("irA(sumarDias(dia, -1))");
    expect(cabeza).toMatch(/disabled=\{esHoy\} onClick=\{\(\) => \{ const d = sumarDias\(dia, 1\); irA\(d > hoy \? hoy : d\); \}\}/);
    expect(cabeza).toContain('t("hr.turno.ayer")');
    expect(cabeza).toContain("disabled={(d) => d > new Date(`${hoy}T23:59:59`)}");
    expect(cabeza).toContain("onClick={() => irA(hoy)}");
  });

  it("la lupa se abre con un toque o con «/», y Escape la cierra si está vacía", () => {
    expect(cabeza).toContain('if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;');
    expect(cabeza).toMatch(/e\.key === "Escape"\) \{ if \(buscar\) onBuscar\(""\); else \{ setBuscando\(false\)/);
  });

  it("línea 2: los cinco números en una franja; de a tres en el teléfono", () => {
    expect(cabeza).toContain("grid grid-cols-3 border-t border-border/40 sm:grid-cols-5");
    expect(cabeza).toContain('onClick={() => k && onFiltro(filtro === k ? "todos" : k)}');
    expect(cabeza).toContain('"hr.turno.num2.horasDe", { a: Math.round(numeros.horas / 60), b: Math.round(numeros.horasTurno / 60) }');
  });

  it("línea 3: las pestañas se deslizan sin barra; turno y orden en un menú; filtro con su número", () => {
    expect(cabeza).toContain("scrollbar-hide flex min-w-0 flex-1 items-stretch overflow-x-auto");
    expect(cabeza).toContain('[[null, t("hr.turno.jornada.todas")], ...opcionesTurno]');
    expect(cabeza).toContain('k === "mejores" || k === "peores"');
    expect(filtro).toContain('n > 0 && <span className="rounded-full bg-primary');
    expect(filtro).toContain('<span className="hidden sm:inline">{t("hr.filtro.boton")}</span>');
  });
});
