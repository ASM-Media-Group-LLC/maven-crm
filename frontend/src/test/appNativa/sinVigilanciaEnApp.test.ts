import { describe, it, expect } from "vitest";

// Apple revisa la app de iPhone como herramienta para hablar con el equipo (04/12/2026):
// adentro de la app no corre nada de Argos ni del turno (el celular no marca turno, PR 376).
// Si alguien vuelve a montar estas piezas sin la condición, la app se ve como vigilancia.

const fuentes = import.meta.glob(
  ["../../components/dashboard/AppShell.tsx", "../../components/turno/AvisoNovedadTurno.tsx", "../../pages/centro/CentroDeOperaciones.tsx", "../../pages/cowork/CoworkParticipantView.tsx", "../../components/turno/TurnoEnMenu.tsx", "../../pages/Settings.tsx"],
  { query: "?raw", import: "default", eager: true },
) as Record<string, string>;

const de = (fin: string) => Object.entries(fuentes).find(([k]) => k.endsWith(fin))?.[1] ?? "";

describe("la app de iPhone no vigila", () => {
  it("el cascarón no monta Argos ni recordatorios de turno adentro de la app", () => {
    const s = de("AppShell.tsx");
    for (const pieza of ["ArgosVigilante", "AvisoFueraDeCowork", "AvisoAlertaGrave", "RecordatorioComida"]) {
      expect(s).toContain(`{!enApp && <SinTrabar modo="silencio" nombre="${pieza}">`);
    }
    expect(s).toContain("const irACowork = !enApp &&");
  });

  it("el aviso del turno no sale en la app", () => {
    expect(de("AvisoNovedadTurno.tsx")).toContain("esAppNativa()) return null");
  });

  it("el tablero de la persona esconde turno y nota de Argos en la app", () => {
    const s = de("CentroDeOperaciones.tsx");
    expect(s).toContain("{!enApp && (<>");
    expect(s).toContain("dashboard.porPersona.subEmpleadoApp");
  });

  it("la sala de Cowork no muestra reloj de horas, gracia ni monitor en la app", () => {
    const s = de("CoworkParticipantView.tsx");
    expect(s).toContain("{celularNoCuenta && !enApp && (");
    expect(s).toContain("{!enApp && (<>\n          <RelojCowork");
    expect(s).toContain("{!enApp && <IndicadorMonitorActivo");
    expect(de("TurnoEnMenu.tsx")).toContain("if (esAppNativa()) return null;");
  });

  it("Ajustes hace scroll en el celular (sin min-h-0 no se llega a «Borrar mi cuenta»)", () => {
    expect(de("pages/Settings.tsx")).toContain('<main className="flex min-h-0 flex-1 flex-col overflow-y-auto">');
  });
});
