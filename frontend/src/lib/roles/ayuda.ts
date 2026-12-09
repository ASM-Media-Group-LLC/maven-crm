// LA AYUDA PARA DECIDIR DE CADA FUNCIÓN (Alvaro, 07/12/2026: «que la gente lo
// entienda mejor… tiene muchas funciones que la gente podría tocar»). Por cada
// opción de la guía:
//   · grupo / icono → el grupito de la lista y su dibujito.
//   · cuidado → Tranquila · Con cuidado · Delicada (la delicada avisa y pide
//               confirmar al darla; no la bloquea).
//   · suelen  → a quién se le suele dar. Solo INFORMA y marca «recomendado» en
//               los puestos que calzan; nunca prende nada sola.
//   · junto   → otras casillas sin las que esta no sirve (se avisa al darla).
// Las exigencias (pide cámara, marca entrada…) no se «dan»: solo llevan grupo e
// ícono. Lo interno de la agencia (ventas, operaciones, finanzas) sale por regla.
// El «dónde se ve» y la frase corta van en los textos (roles.o.<base>.d / .c).

export type Cuidado = "tranquila" | "cuidado" | "delicada";
/** Desde qué tipo de puesto se suele dar (ese y los de más arriba). «area» = al
 *  equipo que trabaja en esa área: no marca «recomendado» en ningún puesto. */
export type Suelen = "todos" | "supervisores" | "rrhh" | "admin" | "dueno" | "area";
export type TipoPuesto = "empleado" | "supervisor" | "rrhh" | "admin" | "dueno";
export type IconoAyuda =
  | "telefono" | "grupo" | "enlace" | "entrar" | "colgar" | "visita" | "agenda" | "borrar"
  | "camara" | "pantalla" | "reloj" | "ojo" | "campana" | "archivo" | "carpeta" | "persona" | "llave"
  | "escudo" | "grafico" | "dinero" | "lapiz" | "mas" | "chat" | "correo" | "mazo" | "ajustes"
  | "subir" | "compartir" | "lista" | "sala" | "megafono" | "calendario" | "navegador" | "comida";

export interface Ayuda { cuidado?: Cuidado; suelen?: Suelen; junto?: string[]; grupo?: string; icono?: IconoAyuda }

/** El orden de los grupitos de cada tema (lo que no cae en ninguno sale al final). */
export const GRUPOS_DE: Partial<Record<string, string[]>> = {
  llamadas: ["llamar", "reuniones", "afuera"],
  camara: ["sePide", "mirar", "corregir", "casos", "reglas"],
  horario: ["marcar", "suGente", "asistencia"],
  cowork: ["suSala", "anfitrion"],
  mensajes: ["chat", "varios", "correo"],
  oficina: ["documentos", "drive"],
  gente: ["cuentas", "rrhh", "contactos"],
  empresa: ["general", "puestos"],
  ventas: ["creadoras", "closers", "leadgen", "canales"],
  operaciones: ["chatters", "calidad", "pedidos", "contenido", "tickets", "panel"],
};

const a = (grupo: string, icono: IconoAyuda, cuidado?: Cuidado, suelen?: Suelen, junto?: string[]): Ayuda => ({ grupo, icono, cuidado, suelen, junto });

const ESCRITA: Record<string, Ayuda> = {
  // Llamadas y reuniones
  "N:msg.llamar": a("llamar", "telefono", "tranquila", "supervisores", ["Messenger|*"]),
  "N:msg.llamar_grupo": a("llamar", "grupo", "tranquila", "supervisores", ["N:msg.llamar"]),
  "N:meet.crear": a("reuniones", "agenda", "tranquila", "supervisores", ["Meet|*"]),
  "Meet|*": a("reuniones", "entrar", "tranquila", "todos"),
  "Meet|Terminar reunión": a("reuniones", "colgar", "cuidado", "supervisores", ["Meet|*"]),
  "N:meet.invitar_externos": a("afuera", "enlace", "cuidado", "rrhh", ["N:meet.crear"]),
  "Meet|Crear reunión": a("afuera", "visita", "cuidado", "rrhh", ["Meet|*"]),

  // Cámara y Argos
  "campo:pide_camara": a("sePide", "camara"),
  "campo:pide_pantalla": a("sePide", "pantalla"),
  "campo:gracia": a("sePide", "reloj"),
  "campo:solo_navegador": a("sePide", "navegador"),
  "N:argos.apps_ajenas": a("sePide", "escudo"),
  "N:argos.presencia": a("mirar", "ojo", "cuidado", "supervisores"),
  "N:argos.video": a("mirar", "camara", "delicada", "rrhh", ["N:argos.presencia"]),
  "N:argos.expediente": a("mirar", "archivo", "cuidado", "supervisores"),
  "N:argos.pdf": a("mirar", "archivo", "cuidado", "rrhh", ["N:argos.expediente"]),
  "N:argos.avisar": a("corregir", "campana", "tranquila", "supervisores", ["N:argos.presencia"]),
  "N:argos.perdonar": a("corregir", "reloj", "delicada", "rrhh", ["N:argos.expediente"]),
  "N:camara_pantalla.decidir": a("corregir", "ajustes", "delicada", "rrhh"),
  "N:argos.casos.juzgar": a("casos", "mazo", "cuidado", "rrhh"),
  "N:argos.casos.obligado": a("casos", "reloj", undefined, "rrhh", ["N:argos.casos.juzgar"]),
  "N:argos.casos.corregir": a("casos", "lapiz", "delicada", "admin", ["N:argos.casos.juzgar"]),
  "N:argos.casos.reporte": a("casos", "correo", "tranquila", "rrhh"),
  "N:argos.casos.jefe": a("casos", "campana", "tranquila", "admin"),
  "N:argos.ajustes": a("reglas", "ajustes", "delicada", "admin"),

  // Horario y pausas
  "campo:registra_horas": a("marcar", "reloj"),
  "campo:registra_comida": a("marcar", "comida"),
  "campo:registra_bano": a("marcar", "reloj"),
  "N:horarios.gestionar": a("suGente", "calendario", "cuidado", "supervisores"),
  "N:horarios.flexibles": a("suGente", "mazo", "cuidado", "rrhh"),
  "N:pausas.equipo": a("suGente", "comida", "cuidado", "rrhh"),
  // Planilla (08/12/2026): ver sueldos es delicado; aprobar y marcar pagada, de más arriba.
  "N:planilla.gestionar": a("suGente", "dinero", "delicada", "rrhh"),
  "N:planilla.aprobar": a("suGente", "dinero", "delicada", "admin", ["N:planilla.gestionar"]),
  "N:planilla.mia": a("marcar", "dinero", "tranquila", "todos"),
  "HR|Horarios": a("suGente", "calendario", "cuidado", "rrhh"),
  "HR|Horarios Chatters": a("suGente", "calendario", "cuidado", "supervisores"),
  "HR|Asistencia": a("asistencia", "lista", "tranquila", "supervisores"),
  "HR|Horas Extra": a("asistencia", "reloj", "cuidado", "rrhh"),
  "HR|Banco de Horas": a("asistencia", "grafico", "cuidado", "rrhh"),
  "HR|Vacaciones": a("asistencia", "calendario", "cuidado", "rrhh"),
  "HR|Permisos": a("asistencia", "archivo", "cuidado", "rrhh"),

  // Cowork
  "Cowork|*": a("suSala", "sala", "tranquila", "todos"),
  "Cowork|Crear sesión": a("suSala", "entrar", "tranquila", "todos", ["Cowork|*"]),
  "campo:debe_cowork": a("suSala", "escudo"),
  "campo:capturas_sueltas": a("sePide", "pantalla"),
  "N:cowork.abrir": a("anfitrion", "llave", "cuidado", "supervisores", ["Cowork|*"]),
  "N:cowork.miembros": a("anfitrion", "grupo", "cuidado", "supervisores", ["N:cowork.abrir"]),
  "N:cowork.verpantallas": a("anfitrion", "pantalla", "delicada", "rrhh", ["Cowork|*"]),
  "N:cowork.sumar": a("anfitrion", "mas", "tranquila", "supervisores", ["N:cowork.abrir"]),

  // Mensajes y correo
  "Messenger|*": a("chat", "chat", "tranquila", "todos"),
  "N:msg.archivos": a("chat", "archivo", "tranquila", "todos", ["Messenger|*"]),
  "N:msg.ultima_vez": a("chat", "ojo", undefined, "todos"),
  "N:msg.borrar": a("chat", "borrar", "delicada", "admin", ["Messenger|*"]),
  "N:msg.grupo": a("varios", "grupo", "tranquila", "supervisores", ["Messenger|*"]),
  "N:msg.difusion": a("varios", "megafono", "cuidado", "rrhh", ["Messenger|*"]),
  "Correo|*": a("correo", "correo", "tranquila", "todos"),

  // Oficina y Drive
  "Oficina|Documentos": a("documentos", "archivo", "tranquila", "todos"),
  "Oficina|Hojas de cálculo": a("documentos", "grafico", "tranquila", "todos"),
  "Oficina|Presentaciones": a("documentos", "pantalla", "tranquila", "todos"),
  "Oficina|Calendario": a("documentos", "calendario", "tranquila", "todos"),
  "Grabaciones|*": a("documentos", "camara", "cuidado", "supervisores"),
  "Oficina|Drive": a("drive", "carpeta", "tranquila", "todos"),
  "N:drive.subir": a("drive", "subir", "tranquila", "todos", ["Oficina|Drive"]),
  "N:drive.compartir": a("drive", "compartir", "cuidado", "supervisores", ["Oficina|Drive"]),
  "N:drive.empresa": a("drive", "carpeta", "cuidado", "supervisores", ["Oficina|Drive"]),
  "N:drive.borrar": a("drive", "borrar", "cuidado", "supervisores", ["Oficina|Drive"]),

  // Gente y RR. HH.
  "Administración|Usuarios": a("cuentas", "lista", "tranquila", "rrhh"),
  "N:usr.agregar": a("cuentas", "mas", "cuidado", "rrhh", ["Administración|Usuarios"]),
  "N:usr.editar": a("cuentas", "lapiz", "cuidado", "rrhh", ["Administración|Usuarios"]),
  "N:usr.asignar": a("cuentas", "llave", "delicada", "rrhh", ["Administración|Usuarios"]),
  "N:usr.reset": a("cuentas", "llave", "delicada", "rrhh", ["Administración|Usuarios"]),
  "N:usr.desactivar": a("cuentas", "borrar", "delicada", "rrhh", ["Administración|Usuarios"]),
  "N:rrhh.es": a("rrhh", "escudo", "delicada", "rrhh"),
  "HR|Empleados Activos": a("rrhh", "lista", "tranquila", "rrhh"),
  "HR|Directorio": a("rrhh", "persona", "cuidado", "rrhh"),
  "HR|Organigrama": a("rrhh", "grupo", "tranquila", "supervisores"),
  "HR|Monitoreo": a("rrhh", "ojo", "cuidado", "rrhh"),
  "HR|Candidatos": a("rrhh", "visita", "cuidado", "rrhh"),
  "HR|Onboarding": a("rrhh", "entrar", "tranquila", "rrhh"),
  "HR|Offboarding": a("rrhh", "colgar", "cuidado", "rrhh"),
  "HR|Incidentes": a("rrhh", "campana", "delicada", "rrhh"),
  "HR|Desempeño": a("rrhh", "grafico", "cuidado", "rrhh"),
  "HR|Capacitación": a("rrhh", "archivo", "tranquila", "rrhh"),
  "HR|Deducciones": a("rrhh", "dinero", "delicada", "rrhh"),
  "HR|Anuncios": a("rrhh", "megafono", "cuidado", "rrhh"),
  "Contactos|Contactos": a("contactos", "persona", "tranquila", "todos"),
  "Contactos|Dashboard": a("contactos", "grafico", "tranquila", "supervisores", ["Contactos|Contactos"]),
  "Contactos|Crear Contacto": a("contactos", "mas", "tranquila", "todos", ["Contactos|Contactos"]),
  "Contactos|Editar Contacto": a("contactos", "lapiz", "cuidado", "supervisores", ["Contactos|Contactos"]),
  "Contactos|Ver Teléfonos": a("contactos", "telefono", "delicada", "admin", ["Contactos|Contactos"]),
  "Contactos|Eliminar Contacto": a("contactos", "borrar", "delicada", "admin", ["Contactos|Contactos"]),

  // Empresa y permisos
  "Dashboard|*": a("general", "grafico", "tranquila", "todos"),
  "N:empresa.configurar": a("general", "ajustes", "delicada", "admin"),
  "Administración|Auditoría": a("general", "ojo", "cuidado", "admin"),
  "Administración|Roles": a("puestos", "lista", "tranquila", "rrhh"),
  "N:pos.agregar": a("puestos", "mas", "cuidado", "admin", ["Administración|Roles"]),
  "N:pos.editar": a("puestos", "lapiz", "cuidado", "admin", ["Administración|Roles"]),
  "N:pos.activar": a("puestos", "ajustes", "cuidado", "admin", ["Administración|Roles"]),
  "N:pos.permisos": a("puestos", "llave", "delicada", "admin", ["Administración|Roles"]),
  "N:pos.borrar": a("puestos", "borrar", "delicada", "admin", ["Administración|Roles"]),
};

// ── Lo interno de la agencia, por regla (no se escribe una por una) ──
const GRUPO_DE_MENU: Record<string, string> = {
  Creadores: "creadoras", "Creator Sales": "creadoras", Closers: "closers", LeadGen: "leadgen",
  WhatsApp: "canales", Telegram: "canales", Telefonos: "canales",
  Chatters: "chatters", "Agency QA": "calidad", Personalizados: "pedidos", Parrilla: "contenido", Promolog: "contenido",
  Tickets: "tickets", "Panel de control": "panel", "Scouter Assist": "panel",
};
const ES_DELICADA = /Eliminar|Borrar|Banking|Nómina|Comisiones|Configuración|Control de Gasto/;
const ES_CON_CUIDADO = /Editar|Crear|Nuevo|Asignar|Gestionar|Aprobar|Cambiar|Convertir|Admin|Generar|Recomputar|Enviar|Offboarding|Monetización|Documentos|Cuentas|Dispositivos/;

function porRegla(clave: string): Ayuda | null {
  const [menu, sub = ""] = clave.split("|");
  if (menu === "Finanzas") {
    const delicada = ES_DELICADA.test(sub);
    return { icono: "dinero", cuidado: delicada ? "delicada" : "cuidado", suelen: "admin" };
  }
  const grupo = GRUPO_DE_MENU[menu];
  if (!grupo) return null;
  if (ES_DELICADA.test(sub)) return { grupo, icono: /Eliminar|Borrar/.test(sub) ? "borrar" : "dinero", cuidado: "delicada", suelen: "admin" };
  if (ES_CON_CUIDADO.test(sub)) return { grupo, icono: /Editar|Cambiar/.test(sub) ? "lapiz" : /Crear|Nuevo/.test(sub) ? "mas" : "ajustes", cuidado: "cuidado", suelen: "supervisores" };
  return { grupo, icono: /Dashboard|Rendimiento|Analítica|Scorecard/.test(sub) ? "grafico" : "lista", cuidado: "tranquila", suelen: "area" };
}

/** La ayuda de una opción: por su casilla o por la exigencia (campo). */
export function ayudaDe(fuente: string | { tipo: "check"; clave: string } | { tipo: "campo"; campo: string }): Ayuda | null {
  const llave = typeof fuente === "string" ? fuente : fuente.tipo === "check" ? fuente.clave : `campo:${fuente.campo}`;
  return ESCRITA[llave] ?? (llave.startsWith("campo:") ? null : porRegla(llave));
}

/** Las escritas a mano (para las pruebas). */
export const AYUDA_ESCRITA = ESCRITA;

const RANGO: Record<TipoPuesto, number> = { empleado: 0, supervisor: 1, rrhh: 2, admin: 3, dueno: 4 };
const DESDE: Record<Exclude<Suelen, "area">, number> = { todos: 0, supervisores: 1, rrhh: 2, admin: 3, dueno: 4 };

/** Qué tipo de puesto es, por lo que ya puede hacer (no por su nombre). */
export function tipoDePuesto(p: { acceso_total?: boolean; checks?: Record<string, boolean> | null }): TipoPuesto {
  const c = p.checks ?? {};
  if (p.acceso_total) return "dueno";
  if (c["N:pos.permisos"] || c["N:empresa.configurar"]) return "admin";
  if (c["N:rrhh.es"]) return "rrhh";
  if (c["N:argos.avisar"] || c["N:argos.presencia"] || c["N:cowork.miembros"] || c["N:cowork.abrir"]) return "supervisor";
  return "empleado";
}

/** ¿A este puesto se le suele dar esta función? */
export function seSueleDar(ay: Ayuda | null, p: { acceso_total?: boolean; checks?: Record<string, boolean> | null }): boolean {
  if (!ay?.suelen || ay.suelen === "area") return false;
  return RANGO[tipoDePuesto(p)] >= DESDE[ay.suelen];
}
