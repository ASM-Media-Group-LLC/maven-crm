import { describe, expect, it } from "vitest";
import { cuandoAviso } from "@/lib/cuandoAviso";
import { fijarReloj24 } from "@/lib/formatoHora";
import DICCIONARIO from "@/lib/diccionario";
import type { TranslationKey } from "@/lib/i18n";

// LA CAMPANA CON LA ESTÉTICA DE COWORK (Alvaro, 29/11/2026: «la estética está mal…
// y que en el teléfono quede todo bien»). Fechas humanas en el idioma de la app,
// hoja desde abajo en el teléfono y el puntito de «sin leer» dentro de la fila.

const fuentes = import.meta.glob(
  ["../../components/notifications/NotificationBell.tsx", "../../components/notifications/PiezasAviso.tsx", "../../components/hr/PendientesDeGestion.tsx"],
  { query: "?raw", import: "default", eager: true },
) as Record<string, string>;
const de = (fin: string) => Object.entries(fuentes).find(([k]) => k.endsWith(fin))![1];

const tDe = (lang: "es" | "en") => (k: TranslationKey, p?: Record<string, string | number>) => {
  let s = (DICCIONARIO as Record<string, { es: string; en: string }>)[k][lang];
  for (const [c, v] of Object.entries(p ?? {})) s = s.replace(`{${c}}`, String(v));
  return s;
};

describe("cuándo llegó cada aviso, en palabras de persona", () => {
  const ahora = new Date(2026, 10, 29, 15, 0);
  const antes = (min: number) => new Date(ahora.getTime() - min * 60_000);
  it("en español: ahora, hace 6 min, hace 3 h, hoy, ayer con la hora AM/PM", () => {
    fijarReloj24(false);
    const t = tDe("es");
    expect(cuandoAviso(antes(0), t, "es-CO", ahora)).toBe("ahora");
    expect(cuandoAviso(antes(6), t, "es-CO", ahora)).toBe("hace 6 min");
    expect(cuandoAviso(antes(180), t, "es-CO", ahora)).toBe("hace 3 h");
    expect(cuandoAviso(new Date(2026, 10, 29, 6, 5), t, "es-CO", ahora)).toMatch(/^hoy 6:05 AM$/);
    expect(cuandoAviso(new Date(2026, 10, 28, 15, 40), t, "es-CO", ahora)).toMatch(/^ayer 3:40 PM$/);
  });
  it("con hora militar la hora sale 15:40", () => {
    fijarReloj24(true);
    expect(cuandoAviso(new Date(2026, 10, 28, 15, 40), tDe("es"), "es-CO", ahora)).toBe("ayer 15:40");
    fijarReloj24(false);
  });
  it("en inglés, nada en español", () => {
    expect(cuandoAviso(antes(6), tDe("en"), "en-US", ahora)).toBe("6 min ago");
    expect(cuandoAviso(new Date(2026, 10, 28, 15, 40), tDe("en"), "en-US", ahora)).toMatch(/^yesterday 3:40 PM$/);
  });
});

describe("el panel", () => {
  it("en el teléfono es una hoja desde abajo con su rayita; en la compu, vidrio de 26rem", () => {
    const src = de("NotificationBell.tsx");
    expect(src).toContain('side="bottom"');
    expect(src).toContain("(max-width: 640px)");
    expect(src).toContain("<Asa ");
    expect(src).toMatch(/glass-panel[^"]*w-\[26rem\]/);
  });
  it("sigue cerrando al navegar (controlado) y sin fecha en inglés fijo de date-fns", () => {
    const src = de("NotificationBell.tsx");
    expect(src).toContain("setAbierta(false);\n    navigate(url);");
    expect(src + de("PiezasAviso.tsx")).not.toContain("formatDistanceToNow");
  });
  it("el puntito de «sin leer» va dentro de la fila, no colgando del borde", () => {
    expect(de("PiezasAviso.tsx")).not.toMatch(/-left-|absolute[^"]*left-/);
  });
  it("los pendientes: plegables y con «Ahora no» como píldora pequeña", () => {
    const src = de("PendientesDeGestion.tsx");
    expect(src).toContain("aria-expanded={abierto}");
    expect(src).toContain('onClick={() => despues(it.clave)} className={PILDORA_SUAVE}');
  });
});
