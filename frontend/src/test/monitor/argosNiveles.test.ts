// Los 4 niveles de Argos (Alvaro, 01/12/2026): la tabla del servidor y la de la pantalla dicen lo mismo.
import { describe, expect, it } from "vitest";
import { NIVEL_ARGOS, TONO_NIVEL } from "@/lib/argosNiveles";

type Glob = { glob: (p: string | string[], o: Record<string, unknown>) => Record<string, string> };
const fuentes = (import.meta as unknown as Glob).glob(["/supabase/functions/argos-vigia/index.ts", "/supabase/functions/monitor-vision/index.ts"], { query: "?raw", import: "default", eager: true });
const fuente = (fin: string) => Object.entries(fuentes).find(([r]) => r.endsWith(fin))?.[1] ?? "";

describe("Argos: 4 niveles", () => {
  it("cada nivel tiene nombre y color", () => {
    for (const n of [1, 2, 3, 4]) { expect(NIVEL_ARGOS[n]).toBeTruthy(); expect(TONO_NIVEL[n]).toBeTruthy(); }
  });
  it("las decisiones del dueño están en el servidor", () => {
    const v = fuente("argos-vigia/index.ts");
    expect(v).toMatch(/comiendo: LEVE/);
    expect(v).toMatch(/de_espaldas: MEDIO/);
    expect(v).toMatch(/fuera_de_cuadro: ALTO[\s\S]*celular: ALTO[\s\S]*sin_pantalla: ALTO/);
    expect(v).toMatch(/se_fue: GRAVE, fuera_de_lugar: GRAVE, camara_apagada: GRAVE, camara_tapada: GRAVE/);
    expect(v).toMatch(/if \(d\.gravedad <= LEVE\) continue;/); // Leve solo se anota
    expect(v).toMatch(/n >= 2 && d\.gravedad < GRAVE/); // 3.ª vez sube
    expect(v).toMatch(/argos_camara_gracia/); // gracia de cámara: recordatorio a la persona
  });
  it("la IA de la cámara separa lo leve de lo grave", () => {
    const m = fuente("monitor-vision/index.ts");
    for (const campo of ["fuera_de_cuadro", "de_espaldas", "comiendo_o_bebiendo"]) expect(m).toContain(`"${campo}"`);
  });
});
