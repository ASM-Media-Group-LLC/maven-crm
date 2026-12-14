import { describe, expect, it } from "vitest";
import { FORZADO_INICIAL, MINUTOS_PARA_APAGAR, siguienteForzado } from "@/lib/equipoForzado";
import { modoDeEntrada, ofreceEntrada } from "@/pages/meet/EntradaComoZoom";

// Modo liviano por trabas (30/11/2026) y la entrada a una reunión como Zoom.
const bien = { lag_ms: 40, trabas: 0 };
const mal = { lag_ms: 600, trabas: 0 };

describe("modo liviano por trabas", () => {
  it("un minuto malo suelto no lo prende; 2 de los últimos 3, sí", () => {
    let e = siguienteForzado(FORZADO_INICIAL, mal);
    expect(e.activo).toBe(false);
    e = siguienteForzado(e, bien);
    expect(e.activo).toBe(false);
    e = siguienteForzado(e, { lag_ms: 50, trabas: 4 });
    expect(e.activo).toBe(true);
  });
  it("se apaga solo tras 10 minutos tranquilos; un minuto malo reinicia la cuenta", () => {
    let e = siguienteForzado(siguienteForzado(FORZADO_INICIAL, mal), mal);
    for (let i = 0; i < MINUTOS_PARA_APAGAR - 1; i++) e = siguienteForzado(e, bien);
    expect(e.activo).toBe(true);
    e = siguienteForzado(e, mal);
    expect(e.tranquilos).toBe(0);
    for (let i = 0; i < MINUTOS_PARA_APAGAR; i++) e = siguienteForzado(e, bien);
    expect(e.activo).toBe(false);
  });
});

describe("entrada a la reunión como Zoom", () => {
  const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/120";
  it("en el navegador de un computador se ofrece elegir app o navegador", () => {
    expect(ofreceEntrada({ ua: mac, enApp: false, tactil: false })).toBe(true);
  });
  it("dentro de la app, en un iPad o en el teléfono se entra directo", () => {
    expect(ofreceEntrada({ ua: mac, enApp: true, tactil: false })).toBe(false);
    expect(ofreceEntrada({ ua: mac, enApp: false, tactil: true })).toBe(false);
    expect(ofreceEntrada({ ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile", enApp: false, tactil: false })).toBe(false);
  });
  it("14/12/2026: siempre pregunta; un «navegador» guardado de antes ya no manda callado al navegador", () => {
    expect(modoDeEntrada({ ofrece: true, pref: null })).toBe("elegir");
    expect(modoDeEntrada({ ofrece: true, pref: "nunca" })).toBe("elegir");
    expect(modoDeEntrada({ ofrece: true, pref: "siempre" })).toBe("abriendo");
    expect(modoDeEntrada({ ofrece: false, pref: "siempre" })).toBe("navegador");
  });
});
