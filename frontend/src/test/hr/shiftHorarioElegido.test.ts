import { describe, expect, it } from "vitest";
import { armarFila, avanceDeFila, esColaDeAyer, horasRedondas, instanteBogota, minutosPagados, promedioPesado, resumenShift, vino, type FilaTurno, turnoDeLaFila, turnoPorDefecto, type EntradaPersona, type Segmento } from "@/lib/turnoTabla";

// 29/11/2026: en Shift, quien «elige entre varios» horarios (Chatters: AM 8–4 o PM 4–12)
// salía en el grupo AM y «llegó 8 h 01 tarde» aunque entró a las 4:01 PM al PM.
// Cuenta el horario que ya empezó al llegar; tarde contra ese; falta solo si no hizo ninguno.
const D = "2026-11-28";
const h = (hhmm: string, dia = D) => instanteBogota(dia, hhmm);
const OPS = [
  { nombre: "AM", entrada: "08:00", salida: "16:00", dias: [0, 1, 2, 3, 4, 5, 6] },
  { nombre: "PM", entrada: "16:00", salida: "00:00", dias: [0, 1, 2, 3, 4, 5, 6] },
];
const activo = (a: number, b: number): Segmento => ({ estado: "activo", inicio: a, fin: b });

function persona(p: Partial<EntradaPersona> = {}): EntradaPersona {
  return {
    userId: "thianny", nombre: "Thianny",
    // Su horario fijo del sábado dice 8–4: no debe mandar.
    horario: { entrada: "08:00:00", salida: "16:00:00", toleranciaMin: 5, confirmado: true, comidaMin: 30, banoMin: 10 },
    segmentos: [], pausas: [], avisos: [], marcas: [],
    tipoHorario: { tipo: "opciones", opciones: OPS, minutosAntes: 15, toleranciaMin: 5 },
    ...p,
  };
}

describe("Shift con «elige entre varios»", () => {
  it("Thianny: llega 4:01 PM (marca 10:10 PM) → PM, a tiempo, con el nombre del horario", () => {
    const f = armarFila(D, persona({
      segmentos: [{ estado: "sin_camara", inicio: h("16:01"), fin: h("16:05") }, activo(h("16:10"), h("23:50"))],
      marcas: [{ inicio: h("22:10"), fin: h("00:02", "2026-11-29"), cierre: null }],
    }), h("23:00"));
    expect([f.entrada, f.salida, f.opcionNombre]).toEqual(["16:00", "00:00", "PM"]);
    expect(f.tardeMin).toBeNull();
    expect(f.noVino).toBe(false);
  });

  it("llega a la 1 PM → AM, 5 h tarde", () => {
    const f = armarFila(D, persona({ segmentos: [activo(h("13:00"), h("16:00"))] }), h("17:00"));
    expect(f.opcionNombre).toBe("AM");
    expect(f.tardeMin).toBe(300);
  });

  it("sin marca todavía a las 12 PM: no es falta mientras el PM pueda pasar", () => {
    const f = armarFila(D, persona(), h("12:00"));
    expect(f.noVino).toBe(false);
    expect(f.noLlegaMin).toBeNull();
    expect(f.empiezaLuego).toBe(true);
    expect(f.entrada).toBe("16:00");
  });

  it("el rato después de medianoche del PM de ayer no elige el AM de hoy", () => {
    const f = armarFila(D, persona({
      segmentos: [activo(h("00:00") + 30_000, h("00:03")), activo(h("16:01"), h("20:00"))],
    }), h("21:00"));
    expect(f.opcionNombre).toBe("PM");
    expect(f.tardeMin).toBeNull();
  });

  it("la tolerancia es la del tipo (rol → empresa)", () => {
    const con = (tol: number) => armarFila(D, persona({
      tipoHorario: { tipo: "opciones", opciones: OPS, minutosAntes: 15, toleranciaMin: tol },
      segmentos: [activo(h("16:07"), h("20:00"))],
    }), h("21:00")).tardeMin;
    expect(con(10)).toBeNull();
    expect(con(5)).toBe(7);
  });

  it("a quien es Fijo no le cambia nada", () => {
    const f = armarFila(D, persona({ tipoHorario: null, segmentos: [activo(h("16:01"), h("20:00"))] }), h("21:00"));
    expect(f.entrada).toBe("08:00");
    expect(f.tardeMin).toBe(481);
  });
});

describe("el grupo y la ficha del turno", () => {
  const CAT = [
    { id: "am", entrada: "08:00:00", salida: "16:00:00" },
    { id: "pm", entrada: "16:00:00", salida: "00:00:00" },
    { id: "mad", entrada: "00:00:00", salida: "08:00:00" },
  ];
  it("quien elige entre varios va en el que eligió, aunque tenga anotado el AM", () => {
    expect(turnoDeLaFila({ entrada: "16:00", tipoHorario: "opciones" }, CAT, "am")).toBe("pm");
  });
  it("Fijo sigue en el suyo", () => {
    expect(turnoDeLaFila({ entrada: "16:00" }, CAT, "am")).toBe("am");
    expect(turnoDeLaFila({ entrada: "17:00" }, CAT, null)).toBe("pm");
  });
});

describe("el turno con que arranca Shift", () => {
  it("hoy: el de ahora", () => expect(turnoPorDefecto(true, "pm", 4, 12)).toBe("pm"));
  it("hoy, pero el de ahora está vacío y otros no: Todos", () => expect(turnoPorDefecto(true, "mad", 0, 12)).toBeNull());
  it("un día pasado: Todos, aunque ahora sea Madrugada", () => expect(turnoPorDefecto(false, "mad", 3, 12)).toBeNull());
});

describe("pasada la medianoche, la fila es la del turno de ayer", () => {
  // Domingo 29, 12:22 AM: Erick y Breyner (PM 4 PM – 12 AM) siguen conectados.
  // Hoy salían «Active now 2» con «Showed up 0/0» y «0 min of 8 h».
  const ahora = h("00:22", "2026-11-29");
  const erick = persona({ segmentos: [activo(h("16:02"), ahora - 30_000)] });
  it("con el día de ayer: llegó, horas de verdad, activo", () => {
    const f = armarFila(D, erick, ahora);
    expect(f.opcionNombre).toBe("PM");
    expect(f.llegada).toBe(h("16:02"));
    expect(f.activoMin).toBeGreaterThan(8 * 60 - 5);
    expect(esColaDeAyer(f, ahora)).toBe(true);
  });
  it("hoy, el mismo rato no elige el AM ni cuenta como «trabajó»", () => {
    const f = armarFila("2026-11-29", erick, ahora);
    expect(f.llegada).toBeNull();
    expect(f.opcionNombre).toBe("PM");
  });
  it("si su turno de ayer acabó hace más de 3 h, ya no", () => {
    const tarde = h("03:30", "2026-11-29");
    const f = armarFila(D, persona({ segmentos: [activo(h("16:02"), tarde - 30_000)] }), tarde);
    expect(esColaDeAyer(f, tarde)).toBe(false);
  });
});

describe("la tarjeta del grupo", () => {
  it("el % del grupo pesa por tiempo conectado: 32 min no pesa como 8 h", () => {
    // 8 h al 100 % y 32 min al 0 %: 94 %, no 50 %.
    expect(promedioPesado([{ v: 100, peso: 8 }, { v: 0, peso: 32 / 60 }])).toBe(94);
    expect(promedioPesado([{ v: null, peso: 3 }, { v: 80, peso: 0 }])).toBeNull();
  });
  it("horas redondas: nunca «2 h 49 min»", () => {
    expect([horasRedondas(0), horasRedondas(10), horasRedondas(30), horasRedondas(169), horasRedondas(600)]).toEqual(["0", "<1", "½", "3", "10"]);
  });
});

describe("vino = marcó; horas = pagadas; fila, grupo y total suman igual", () => {
  const base = (p: Partial<EntradaPersona>, extra: Partial<FilaTurno>): FilaTurno => ({ ...armarFila(D, persona(p), h("23:59")), ...extra });
  const marco = { inicio: h("16:00"), fin: h("23:59"), cierre: null };
  const am = [
    base({ segmentos: [activo(h("16:00"), h("23:00"))], marcas: [marco] }, { pagadoMin: 420, registraHoras: true }),
    // Conectado sin marcar: no «vino».
    base({ segmentos: [activo(h("16:05"), h("20:00"))] }, { pagadoMin: 0, registraHoras: true }),
  ];
  const pm = [
    base({ segmentos: [activo(h("16:00"), h("22:00"))], marcas: [marco] }, { pagadoMin: 360, registraHoras: true }),
    // No registra horas: fuera de las cuentas.
    base({ segmentos: [activo(h("16:00"), h("22:00"))] }, { pagadoMin: 999, registraHoras: false }),
  ];
  it("conectado sin marcar no es «vino»", () => {
    expect(am.map(vino)).toEqual([true, false]);
  });
  it("lo de cada grupo suma lo de arriba, y lo pagado es la suma de las filas que cuentan", () => {
    const a = resumenShift(am), b = resumenShift(pm), todo = resumenShift([...am, ...pm]);
    expect(todo.vinieron).toBe(a.vinieron + b.vinieron);
    expect(todo.conTurno).toBe(a.conTurno + b.conTurno);
    expect(todo.pagadoMin).toBe(a.pagadoMin + b.pagadoMin);
    expect(todo.esperadoMin).toBe(a.esperadoMin + b.esperadoMin);
    expect(todo.pagadoMin).toBe([...am, pm[0]].reduce((s, f) => s + minutosPagados(f), 0));
    expect(todo).toEqual({ vinieron: 2, conTurno: 3, pagadoMin: 780, esperadoMin: 3 * 480 });
  });
});

describe("el marcador de la fila", () => {
  it("Andrea Palacio (sáb. 28, turno 10–12, pagadas 2,4 h): 100 % y +½ h de más, no 122 %", () => {
    expect(avanceDeFila(146, 120)).toEqual({ parte: 1, deMasMin: 26 });
    expect(horasRedondas(26)).toBe("½");
  });
  it("menos de 15 min de más no cuenta; sin turno, sin marcador", () => {
    expect(avanceDeFila(130, 120)).toEqual({ parte: 1, deMasMin: 0 });
    expect(avanceDeFila(60, 120)).toEqual({ parte: 0.5, deMasMin: 0 });
    expect(avanceDeFila(60, null)).toBeNull();
  });
});
