import { describe, expect, it } from "vitest";

// 28/11/2026: Argos → Shift. Primero en el teléfono (375 px): el título quedaba una
// palabra por renglón y los días se encimaban. Luego, la cabecera compacta en 3
// líneas (Alvaro: «porfa estética»): título y día · los números · las vistas.
const src = Object.values(import.meta.glob("../../components/hr/TurnoTabla.tsx", { query: "?raw", import: "default", eager: true }))[0] as string;
const cabeza = Object.values(import.meta.glob("../../components/hr/CabezaShift.tsx", { query: "?raw", import: "default", eager: true }))[0] as string;
const piezas = Object.values(import.meta.glob("../../components/hr/PiezasShift.tsx", { query: "?raw", import: "default", eager: true }))[0] as string;
const filtro = Object.values(import.meta.glob("../../components/hr/FiltroShift.tsx", { query: "?raw", import: "default", eager: true }))[0] as string;

describe("la cabecera de Shift, compacta", () => {
  it("TurnoTabla usa la cabecera con el día, el buscador, el turno y el filtro", () => {
    expect(src).toContain("<CabezaShift");
    expect(src).toContain("dia={dia} hoy={hoy} irA={irA}");
    expect(src).toContain("buscar={buscar} onBuscar={setBuscar}");
    expect(src).toContain("onTurno={(j) => { setTurnoElegido(true); setTurno(j); }}");
    expect(src).toContain("filtroBoton={<FiltroShift");
    // «Activos ahora» mirando otro día lleva a hoy.
    expect(src).toContain('if ((k === "activos" || k === "problemas") && !esHoy) irA(hoy); setFiltro(k);');
  });

  it("línea 1: en el teléfono el título va solo y los controles debajo; desde sm, en un renglón", () => {
    expect(cabeza).toContain('className="flex flex-col gap-2 px-1 sm:flex-row sm:items-center sm:justify-between sm:gap-4"');
    // La fila 2 (buscador y píldora): fuera de Argos, aparte y con aire; dentro de Argos
    // (01/12/2026) es la única fila y lleva también el día a la derecha.
    expect(cabeza).toContain('${enPestana ? "" : "mt-4 sm:justify-between sm:gap-4"}');
    expect(cabeza).toContain("{enPestana && controlesDia}");
  });

  it("el día va de uno en uno, sin pasar de hoy, con «Hoy»/«Ayer» y el calendario", () => {
    expect(cabeza).toContain("irA(sumarDias(dia, -1))");
    expect(cabeza).toMatch(/disabled=\{esHoy\} onClick=\{\(\) => \{ const d = sumarDias\(dia, 1\); irA\(d > hoy \? hoy : d\); \}\}/);
    expect(cabeza).toContain('t("hr.turno.ayer")');
    expect(cabeza).toContain("disabled={(d) => d > new Date(`${hoy}T23:59:59`)}");
    expect(cabeza).toContain("onClick={() => irA(hoy)}");
  });

  it("el buscador es un campo de verdad en la fila 2: «/» lo enfoca y Escape lo vacía o lo suelta", () => {
    expect(cabeza).toContain('if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;');
    expect(cabeza).toContain("caja.current?.focus();");
    expect(cabeza).toContain('if (e.key === "Escape") { if (buscar) onBuscar(""); else e.currentTarget.blur(); }');
    expect(cabeza).toContain('placeholder={t("hr.turno.buscarPersona")}');
    expect(cabeza).toContain('<div className="relative w-full sm:w-72">');
  });

  it("los números son las vistas: Todos, Activos ahora, Con problemas, Vinieron (marcaron / con turno), Tarde, No vinieron, Avisos; Horas no filtra", () => {
    expect(cabeza).toContain("mt-5 grid grid-cols-3 overflow-hidden rounded-2xl border border-border/80 dark:border-border/40 sm:grid-cols-9");
    for (const k of ['["todos", String(cuenta("todos")', '["activos", cuenta("activos")', '["problemas", cuenta("problemas")', '["trabajaron", String(numeros.vinieron), `/${numeros.tocaban}`', '["tarde",', '["noVinieron",', '["ignoro",']) {
      expect(cabeza).toContain(k);
    }
    expect(cabeza).toContain('onClick={() => k && onFiltro(elegida && k !== "todos" ? "todos" : k)}');
    expect(cabeza).toContain('const elegida = !!k && (filtro === k || (k === "trabajaron" && orden));');
    expect(cabeza).toContain('"hr.turno.num2.horasDe", { a: Math.round(numeros.horas / 60), b: Math.round(numeros.horasTurno / 60) }');
    // Ya no hay fila de pestañas aparte.
    expect(cabeza).not.toContain("PESTANAS");
  });

  it("los turnos («Todos» + los de la empresa) y el filtro van en una sola píldora oscura", () => {
    expect(cabeza).toMatch(/rounded-full bg-foreground\/\[0\.07\] p-0\.5 dark:bg-black\/30[\s\S]*\[\[null, t\("hr\.turno\.jornada\.todas"\)\], \.\.\.opcionesTurno\][\s\S]*\{filtroBoton\}/);
    expect(cabeza).toContain("onClick={() => onTurno(j)} aria-pressed={turno === j}");
    expect(src).toContain("<FiltroShift pegado");
    expect(cabeza).toContain('t("hr.turno.control")');
    expect(cabeza).not.toContain("bg-card/25");
  });

  it("el orden vive en el filtro; el número del botón cuenta filtros y el orden; en el teléfono, hoja de abajo", () => {
    expect(src).toContain('orden={filtro === "mejores" || filtro === "peores" ? filtro : "atencion"}');
    expect(filtro).toContain('const n = cuantosFiltros(valor) + (orden !== "atencion" ? 1 : 0);');
    expect(filtro).toContain('n > 0 && <span className="rounded-full bg-primary');
    expect(filtro).toContain('<SheetContent side="bottom"');
    expect(filtro).toContain('w-[22rem]');
    // «Quitar filtros» también vuelve al orden de siempre.
    expect(filtro).toContain('onCambio(SIN_FILTROS); onOrden?.("atencion");');
  });

  it("las barras se llenan al entrar, escalonados, solo en cambios de la persona y sin animar con menos movimiento", () => {
    // Las animaciones (y su «nada» con prefers-reduced-motion) viven en index.css: .shift-barra y .shift-anillo.
    expect(src).toContain('className="shift-barra');
    expect(src).toContain('"--retraso": `${Math.min(i * 30, 400)}ms`');
    // El refresco de cada minuto no cambia la clave; elegir día, turno, vista o filtro sí.
    expect(src).toContain("key={`${dia}|${turno}|${filtro}|${metrica}|${JSON.stringify(filtros)}`}");
  });

  it("a la derecha, un marcador de dos renglones (sin anillo): «28%» en pastilla del color de cómo va y «3 de 10 h»", () => {
    // Los mismos colores que la barra (la misma constante).
    expect(piezas).toContain('p >= 0.9 ? PASTILLA.trabajo : p >= 0.6 ? PASTILLA.sinCamara : PASTILLA.aviso');
    expect(piezas).toContain('trabajo: "bg-success/15 text-success dark:bg-success/55 dark:text-foreground"');
    expect(piezas).toContain("trabajo: COLOR_BARRA.trabajo,");
    expect(piezas).toContain("corte: COLOR_BARRA.corte,");
    // Sin internet ≠ aviso de Argos: gris rayado contra rojo (29/11/2026).
    expect(piezas).toMatch(/corte: "bg-\[repeating-linear-gradient/);
    expect(piezas).toContain('aviso: "bg-destructive"');
    expect(piezas).toContain('{ tipos: null, color: COLOR_BARRA.aviso, etq: "hr.turno.franja.aviso", raya: true }');
    expect(src).toContain("...LEYENDA_FRANJA.map((x) => ({ color: x.color, etq: t(x.etq), raya: x.raya })),");
    expect(piezas).not.toContain("<svg");
    expect(piezas).toContain("w-[6.5rem] shrink-0 flex-col items-end");
    // Todos los estados con el mismo marcador (pastilla + renglón chico), nunca cortado.
    for (const k of ["hr.turno.m.empieza", "hr.turno.m.libre", "hr.turno.m.noVino", "hr.turno.m.noLlega", "hr.turno.m.conectado"]) expect(src).toContain(`t("${k}")`);
    expect(piezas).toContain('neutro: "bg-foreground/[0.07] text-foreground/75"');
    expect(src).toContain("arriba={`${Math.round(av.parte * 100)}%`}");
    // El nombre siempre se ve: las marcas van como puntitos con explicación, no fichas que lo tapen.
    // En el teléfono el nombre se parte en renglones (nunca «Vanessa Giral…»); desde sm, en una línea.
    // 07/12/2026: con la Posición al lado, el nombre no cede espacio (shrink-0); sin ella, como antes.
    expect(src).toContain('<span className={`text-sm font-semibold max-sm:inline max-sm:break-words sm:truncate ${posicion ? "max-w-full sm:shrink-0" : "min-w-0"}`}>{f.nombre}</span>');
    // En el teléfono, tarjeta de 3 renglones: el subtítulo a lo ancho y la barra debajo.
    expect(src).toContain('<div className="col-span-2 row-start-2 -mt-1 min-w-0 sm:hidden">{subtitulo}</div>');
    expect(src).toContain("shift-barra col-span-2 row-start-3 sm:row-start-2");
    expect(src).toContain('title={t("hr.turno.sinMarcarChip")}');
    expect(src).toContain('md:grid-cols-[minmax(11rem,15rem)_1fr_auto]');
  });
});
