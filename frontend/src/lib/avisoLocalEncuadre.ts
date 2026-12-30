// Consejo privado cuando el detector local no puede verificar el encuadre.
// No viaja por presencia, ni detiene el reloj, ni abre una falta.
import { reglasActuales } from "./coworkReglas";
import { estaEnPausa } from "./coworkPausa";
import { estaEnMomentoPrivado } from "./momentoPrivado";
import { estaEnLlamadaDeMaven } from "./llamadaEnMaven";
import { motivoSinAvisos } from "./turnoActivo";

export function permiteEncuadre() {
  return !motivoSinAvisos() && !estaEnPausa() && !estaEnMomentoPrivado() && !estaEnLlamadaDeMaven();
}

export function avisoLocalEncuadre() {
  let desde: number | null = null;
  let ultimo: number | null = null;
  let anterior: number | null = null;
  return (sospecha: boolean, oscuro: boolean, ahora: number) => {
    // Un hueco largo entre cuadros no prueba continuidad.
    if (anterior !== null && ahora - anterior > 15000) desde = ultimo = null;
    anterior = ahora;
    const regla = reglasActuales().encuadre;
    if (!sospecha || !regla.activa || !permiteEncuadre()) {
      desde = ultimo = null;
      return null;
    }
    desde ??= ahora;
    if (ahora - desde < regla.primerAvisoSeg * 1000 ||
        (ultimo !== null && ahora - ultimo < regla.repetirSeg * 1000)) return null;
    ultimo = ahora;
    return oscuro ? "luz" : "encuadre";
  };
}
