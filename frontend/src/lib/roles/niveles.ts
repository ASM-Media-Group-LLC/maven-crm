import { OPCIONES, type IdSeccion, type Opcion } from "@/lib/roles/guia";

// NIVELES POR TEMA (Alvaro, 07/12/2026: «muy completo y muy sencillo de manejar»).
// Cada tema (Mensajes, Gente, Horario…) tiene cuatro niveles:
//   Nada · Ver · Hacer · Administrar
// Con eso basta casi siempre; las casillas finas siguen en «Avanzado».
// Cada casilla del catálogo cae en uno de los tres escalones (o «aparte» si no es
// un acceso sino una marca: «Es de RR. HH.», «se le vigilan las apps ajenas»…;
// esas no las toca ningún nivel).

export type Escalon = 1 | 2 | 3; // 1 = Ver, 2 = Hacer, 3 = Administrar
export type Nivel = 0 | Escalon; // 0 = Nada
export const NIVELES: Nivel[] = [0, 1, 2, 3];

/** No son accesos: son marcas o avisos de la Posición. Ningún nivel las cambia. */
const APARTE = new Set([
  "N:rrhh.es", "N:argos.apps_ajenas", "N:argos.silenciar_voz", "N:argos.casos.obligado", "N:argos.casos.reporte", "N:argos.casos.jefe", "N:msg.ultima_vez",
]);

/** Las que no se deducen bien de su nombre. */
const A_MANO: Record<string, Escalon> = {
  "Meet|*": 1, "Cowork|*": 1, "Messenger|*": 2, "Correo|*": 2, "Grabaciones|*": 1, "Dashboard|*": 1,
  "Cowork|Crear sesión": 2, "Meet|Crear reunión": 2, "Meet|Terminar reunión": 3,
  "N:argos.presencia": 1, "N:argos.video": 1, "N:argos.expediente": 1, "N:argos.pdf": 1, "N:argos.avisar": 2,
  "N:cowork.abrir": 2, "N:cowork.verpantallas": 3, "N:cowork.sumar": 3, "N:cowork.miembros": 3,
  "N:drive.empresa": 2, "N:drive.subir": 2, "N:drive.compartir": 2, "N:drive.borrar": 3,
  "Oficina|Drive": 2, "Oficina|Documentos": 2, "Oficina|Hojas de cálculo": 2, "Oficina|Presentaciones": 2, "Oficina|Calendario": 2,
  "Administración|Usuarios": 3, "Administración|Roles": 3, "Administración|Auditoría": 3,
  "HR|Directorio": 1, "HR|Organigrama": 1, "HR|Anuncios": 1, "HR|Capacitación": 1, "HR|Asistencia": 1,
  "HR|Horarios": 1, "HR|Horarios Chatters": 1, "HR|Vacaciones": 2, "HR|Permisos": 2,
  "Contactos|Ver Teléfonos": 2,
  "Creadores|Perfil: Monetización": 3, "Creadores|Perfil: Documentos": 3, "Creator Sales|Dashboard": 3,
  "WhatsApp|Bandeja": 2, "Telegram|Bandeja": 2, "WhatsApp|IA": 2,
  "Chatters|Workspace": 2, "Chatters|Evaluator": 2, "Chatters|Horarios": 1,
  "Agency QA|New QA": 2, "Agency QA|QA Chat": 2, "Agency QA|Managers QA": 3,
  "Personalizados|Crear pedido": 2, "Parrilla|Referencias": 1, "Tickets|Plantillas": 2,
  "Promolog|Promobot": 2, "Scouter Assist|Mis Tareas": 2,
};

const ADMIN = /borrar|eliminar|asignar|gestionar|configur|permisos|ajustes|admin|aprobar|desactivar|reset|agregar|activar|decidir|perdonar|juzgar|corregir|comisiones|banking|supervisores|agentes|generar|recomputar|canales|cuentas|dispositivos|plataforma|gasto|nómina|templates|financiero|flexibles|equipo|deducciones|offboarding|onboarding|candidatos|monitoreo|incidentes|desempeño|activos|horas extra|banco de horas|horas variables|invoices|collections|reportes|reclutamiento|spammer|modelos|n:pos\.|n:usr\./i;
const HACER = /crear|nuevo|editar|archivos|grupo|difusion|llamar|invitar|enviar|status|convertir|masivos|entrada/i;

const cache = new Map<string, Escalon | null>();
/** El escalón de una casilla, o null si va aparte. */
export function escalonDe(clave: string): Escalon | null {
  if (cache.has(clave)) return cache.get(clave)!;
  const e: Escalon | null = APARTE.has(clave) ? null : A_MANO[clave] ?? (ADMIN.test(clave) ? 3 : HACER.test(clave) ? 2 : 1);
  cache.set(clave, e);
  return e;
}

/** Las casillas del tema que entran en los niveles (sin las «aparte» ni exigencias). */
export function casillasDelTema(seccion: IdSeccion): Array<{ op: Opcion; clave: string; escalon: Escalon }> {
  return OPCIONES.filter((o) => o.seccion === seccion && o.fuente.tipo === "check").flatMap((o) => {
    const clave = (o.fuente as { clave: string }).clave;
    const escalon = escalonDe(clave);
    return escalon ? [{ op: o, clave, escalon }] : [];
  });
}

/** Los niveles que de verdad cambian algo en este tema (si no hay nada de «Ver», no sale). */
export function nivelesDelTema(seccion: IdSeccion): Nivel[] {
  const hay = new Set(casillasDelTema(seccion).map((c) => c.escalon));
  return NIVELES.filter((n) => n === 0 || hay.has(n as Escalon));
}

/** El nivel en que está el tema, o "medida" si las casillas no calzan con ninguno. */
export function nivelActual(seccion: IdSeccion, tiene: (clave: string) => boolean): Nivel | "medida" {
  const cs = casillasDelTema(seccion);
  if (cs.length === 0) return 0;
  for (const n of [...NIVELES].reverse()) {
    const calza = (c: { clave: string; escalon: Escalon }) => {
      const debe = c.escalon <= n;
      return tiene(c.clave) === debe;
    };
    if (cs.every(calza)) return n;
  }
  return "medida";
}

/** Las casillas con el tema puesto en ese nivel (lo de otros temas no se toca). */
export function checksConNivel(checks: Record<string, boolean>, seccion: IdSeccion, nivel: Nivel): Record<string, boolean> {
  const n = { ...checks };
  for (const c of casillasDelTema(seccion)) {
    if (c.escalon <= nivel) n[c.clave] = true; else delete n[c.clave];
  }
  return n;
}
