// Los permisos que la app de iPhone usa (la lista completa es de la web).
// Los cuida test/iphone/appIphone.test.ts.
export type AlcanceDatos = "all" | "subordinates" | "self";
export const TODAS_LAS_CLAVES: string[] = [
  "Dashboard|*",
  "N:pausas.equipo",
  "Cowork|*",
  "Cowork|Crear sesión",
  "N:cowork.abrir",
  "N:cowork.miembros",
  "N:cowork.verpantallas",
  "N:cowork.sumar",
  "Messenger|*",
  "N:msg.archivos",
  "N:msg.grupo",
  "N:msg.difusion",
  "N:msg.ultima_vez",
  "N:msg.llamar",
  "N:msg.llamar_grupo",
  "N:msg.borrar",
  "Correo|*",
  "Meet|*",
  "Meet|Crear reunión",
  "Meet|Terminar reunión",
  "N:meet.crear",
  "N:meet.invitar_externos",
  "Oficina|Calendario",
];
export const ENTRADA_DEL_MODULO: Record<string, string> = { Cowork: "Cowork|*" };
