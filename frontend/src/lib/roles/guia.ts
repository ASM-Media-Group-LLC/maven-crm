// LA GUÍA DE ROLES Y ACCESOS (Alvaro, 03/12/2026: «como cuando uno se va a la
// parte de settings de Apple… que te explique qué es cada función con ejemplos»).
//
// La estructura NO cambia (Posición como BLU/Infloww, interruptores por persona):
// esto es solo la manera de ENCONTRAR cada cosa. Cada opción sale de:
//   · una casilla del catálogo de Posiciones (`check`), o
//   · algo que la Posición le pide a su gente (`campo`: cámara, pantalla…).
// Las casillas que todavía no tienen su explicación escrita igual aparecen, con
// su nombre del catálogo y su lugar, así nada queda fuera del buscador.
import type { TranslationKey } from "@/lib/i18n";
import { CATALOGO_POSICIONES } from "@/lib/posiciones/catalogo";
import { COLOR_FRANJA } from "@/components/hr/PiezasShift";
import { CLAVES_CON_INTERRUPTOR } from "@/lib/posiciones/interruptores";

export type IdSeccion =
  | "llamadas" | "camara" | "horario" | "cowork" | "mensajes" | "oficina"
  | "gente" | "empresa" | "ventas" | "operaciones" | "finanzas";

export interface Seccion {
  id: IdSeccion;
  etiqueta: TranslationKey;
  sub: TranslationKey;
  /** Color del cuadrito del ícono, como en los Ajustes de la Mac. */
  color: string;
}

/** LOS COLORES DE LOS DIBUJITOS = LOS DE ARGOS (07/12/2026, el dueño: «los colores de
 *  esta página no son como los que manejamos en Argos… dije los colores que tenías
 *  que utilizar, no que se los quitaras»). Son las MISMAS clases de la barra de Shift
 *  (verde trabajando, ámbar sin cámara, azul comida, morado baño) y el gris de su
 *  leyenda. Nada de emerald/rose/sky propios. Como hay más temas que colores, se repiten. */
const BLANCO = " text-white";
const CON_COLOR = {
  verde: COLOR_FRANJA.trabajo + BLANCO,
  ambar: COLOR_FRANJA.sin_camara + BLANCO,
  azul: COLOR_FRANJA.comida + BLANCO,
  morado: COLOR_FRANJA.bano + BLANCO,
  gris: "bg-muted-foreground/40" + BLANCO,
} as const;
/** SIN COLORES (08/12/2026, el dueño lo vio en la muestra y lo pidió para el menú y
 *  para el lado derecho: «acá también aplica como sin color»): todos los dibujitos
 *  van en un gris suave. La paleta de Argos queda arriba (CON_COLOR): para volver a
 *  ella basta poner SIN_COLOR en false.
 *  VUELVEN LOS COLORES (08/12/2026, más tarde, el dueño al ver la Planilla:
 *  «regresemos este tipo de colores a donde está todo lo de los accesos… son los
 *  colores de la plataforma, me gustan»): SIN_COLOR queda en false. */
export const SIN_COLOR = false;
const NEUTRO = "bg-foreground/[0.07] text-foreground/80";
export const COLOR_TEMA: Record<keyof typeof CON_COLOR, string> = SIN_COLOR
  ? { verde: NEUTRO, ambar: NEUTRO, azul: NEUTRO, morado: NEUTRO, gris: NEUTRO }
  : CON_COLOR;

export const SECCIONES: Seccion[] = [
  { id: "llamadas", etiqueta: "roles.s.llamadas", sub: "roles.s.llamadas.sub", color: COLOR_TEMA.verde },
  { id: "camara", etiqueta: "roles.s.camara", sub: "roles.s.camara.sub", color: COLOR_TEMA.ambar },
  { id: "horario", etiqueta: "roles.s.horario", sub: "roles.s.horario.sub", color: COLOR_TEMA.azul },
  { id: "cowork", etiqueta: "roles.s.cowork", sub: "roles.s.cowork.sub", color: COLOR_TEMA.morado },
  { id: "mensajes", etiqueta: "roles.s.mensajes", sub: "roles.s.mensajes.sub", color: COLOR_TEMA.azul },
  { id: "oficina", etiqueta: "roles.s.oficina", sub: "roles.s.oficina.sub", color: COLOR_TEMA.morado },
  { id: "gente", etiqueta: "roles.s.gente", sub: "roles.s.gente.sub", color: COLOR_TEMA.verde },
  { id: "empresa", etiqueta: "roles.s.empresa", sub: "roles.s.empresa.sub", color: COLOR_TEMA.gris },
  { id: "ventas", etiqueta: "roles.s.ventas", sub: "roles.s.ventas.sub", color: COLOR_TEMA.ambar },
  { id: "operaciones", etiqueta: "roles.s.operaciones", sub: "roles.s.operaciones.sub", color: COLOR_TEMA.azul },
  { id: "finanzas", etiqueta: "roles.s.finanzas", sub: "roles.s.finanzas.sub", color: COLOR_TEMA.verde },
];

/** El color del cuadrito de «Posiciones y gente» y el de «Mi rol». */
export const COLOR_ESTRUCTURA = COLOR_TEMA.gris;

// La pastilla «Con cuidado» de la lista (08/12/2026, dueño: «ese amarillo no lo
// tenemos… debería estar en azul o un color parecido a lo que estás poniendo»):
// toma el color del tema, suave (borde y letra), en vez de un amarillo aparte.
const SUAVE: Record<string, string> = SIN_COLOR ? {} : {
  [COLOR_TEMA.verde]: "border-success/40 bg-success/10 text-success dark:border-success/40 dark:bg-success/15 dark:text-foreground/90",
  [COLOR_TEMA.ambar]: "border-warning/40 bg-warning/10 text-warning dark:border-warning/35 dark:bg-warning/15 dark:text-foreground/90",
  [COLOR_TEMA.azul]: "border-[hsl(var(--chart-1)/0.45)] bg-[hsl(var(--chart-1)/0.1)] text-[hsl(var(--chart-1))] dark:border-[hsl(var(--chart-1)/0.5)] dark:bg-[hsl(var(--chart-1)/0.18)] dark:text-foreground/90",
  [COLOR_TEMA.morado]: "border-[hsl(var(--chart-5)/0.45)] bg-[hsl(var(--chart-5)/0.1)] text-[hsl(var(--chart-5))] dark:border-[hsl(var(--chart-5)/0.5)] dark:bg-[hsl(var(--chart-5)/0.18)] dark:text-foreground/90",
};
export const colorSuaveDe = (color: string): string =>
  SUAVE[color] ?? "border-border/60 bg-foreground/[0.04] text-foreground/80 dark:border-border/50 dark:bg-foreground/[0.06] dark:text-foreground/85";
export const COLOR_MIO = "bg-marca text-black";
/** El cuadrito de «Dar o quitar accesos a alguien» y de «Personas» en el buscador. */
export const COLOR_GENTE = SIN_COLOR ? NEUTRO : COLOR_MIO;

/** Lo que la Posición le pide a su gente (no es un permiso: es una exigencia). */
export type IdCampo = "pide_camara" | "pide_pantalla" | "gracia" | "solo_navegador" | "registra_horas" | "registra_comida" | "registra_bano" | "debe_cowork" | "capturas_sueltas";

export type Fuente = { tipo: "check"; clave: string } | { tipo: "campo"; campo: IdCampo };

export interface Opcion {
  id: string;
  seccion: IdSeccion;
  fuente: Fuente;
  /** Las explicaciones escritas a mano (t, q = qué es, e = ejemplo, p = palabras). */
  texto?: { t: TranslationKey; q: TranslationKey; e: TranslationKey; p: TranslationKey; d: TranslationKey; c: TranslationKey };
  /** Si no tiene texto propio: la etiqueta del catálogo y dónde está. */
  etiqueta?: TranslationKey;
  donde?: TranslationKey[];
  /** Se puede cambiar a una sola persona (interruptor). */
  porPersona: boolean;
}

const escrito = (base: string) => ({
  t: `roles.o.${base}.t` as TranslationKey, q: `roles.o.${base}.q` as TranslationKey,
  e: `roles.o.${base}.e` as TranslationKey, p: `roles.o.${base}.p` as TranslationKey,
  // «Dónde se ve» (07/12/2026): todavía no todas lo tienen; quien lo muestra pregunta antes.
  d: `roles.o.${base}.d` as TranslationKey,
  // «c» = la frase corta de la lista.
  c: `roles.o.${base}.c` as TranslationKey,
});

/** Las opciones con su explicación escrita, en el orden en que se leen. */
const ESCRITAS: Array<{ base: string; seccion: IdSeccion; fuente: Fuente }> = [
  // Llamadas y reuniones
  { base: "llamar", seccion: "llamadas", fuente: { tipo: "check", clave: "N:msg.llamar" } },
  { base: "llamarGrupo", seccion: "llamadas", fuente: { tipo: "check", clave: "N:msg.llamar_grupo" } },
  { base: "crearMeet", seccion: "llamadas", fuente: { tipo: "check", clave: "N:meet.crear" } },
  { base: "externos", seccion: "llamadas", fuente: { tipo: "check", clave: "N:meet.invitar_externos" } },
  { base: "meetEntrar", seccion: "llamadas", fuente: { tipo: "check", clave: "Meet|*" } },
  { base: "meetTerminar", seccion: "llamadas", fuente: { tipo: "check", clave: "Meet|Terminar reunión" } },
  { base: "meetExterna", seccion: "llamadas", fuente: { tipo: "check", clave: "Meet|Crear reunión" } },
  // Cámara y Argos
  { base: "pideCamara", seccion: "camara", fuente: { tipo: "campo", campo: "pide_camara" } },
  { base: "pidePantalla", seccion: "camara", fuente: { tipo: "campo", campo: "pide_pantalla" } },
  { base: "gracia", seccion: "camara", fuente: { tipo: "campo", campo: "gracia" } },
  { base: "navegador", seccion: "camara", fuente: { tipo: "campo", campo: "solo_navegador" } },
  { base: "pantallazosSueltos", seccion: "camara", fuente: { tipo: "campo", campo: "capturas_sueltas" } },
  { base: "presencia", seccion: "camara", fuente: { tipo: "check", clave: "N:argos.presencia" } },
  { base: "avisar", seccion: "camara", fuente: { tipo: "check", clave: "N:argos.avisar" } },
  { base: "video", seccion: "camara", fuente: { tipo: "check", clave: "N:argos.video" } },
  { base: "expediente", seccion: "camara", fuente: { tipo: "check", clave: "N:argos.expediente" } },
  { base: "perdonar", seccion: "camara", fuente: { tipo: "check", clave: "N:argos.perdonar" } },
  { base: "pdf", seccion: "camara", fuente: { tipo: "check", clave: "N:argos.pdf" } },
  { base: "apps", seccion: "camara", fuente: { tipo: "check", clave: "N:argos.apps_ajenas" } },
  { base: "decidirCamara", seccion: "camara", fuente: { tipo: "check", clave: "N:camara_pantalla.decidir" } },
  { base: "juzgar", seccion: "camara", fuente: { tipo: "check", clave: "N:argos.casos.juzgar" } },
  { base: "obligado", seccion: "camara", fuente: { tipo: "check", clave: "N:argos.casos.obligado" } },
  { base: "corregir", seccion: "camara", fuente: { tipo: "check", clave: "N:argos.casos.corregir" } },
  { base: "reporte", seccion: "camara", fuente: { tipo: "check", clave: "N:argos.casos.reporte" } },
  { base: "jefeAviso", seccion: "camara", fuente: { tipo: "check", clave: "N:argos.casos.jefe" } },
  { base: "argosAjustes", seccion: "camara", fuente: { tipo: "check", clave: "N:argos.ajustes" } },
  // El resto, sección por sección
  { base: "inicio", seccion: "empresa", fuente: { tipo: "check", clave: "Dashboard|*" } },
  { base: "horariosGestionar", seccion: "horario", fuente: { tipo: "check", clave: "N:horarios.gestionar" } },
  { base: "flexibles", seccion: "horario", fuente: { tipo: "check", clave: "N:horarios.flexibles" } },
  { base: "rrhhEs", seccion: "gente", fuente: { tipo: "check", clave: "N:rrhh.es" } },
  { base: "empresaConfigurar", seccion: "empresa", fuente: { tipo: "check", clave: "N:empresa.configurar" } },
  { base: "pausasEquipo", seccion: "horario", fuente: { tipo: "check", clave: "N:pausas.equipo" } },
  { base: "planillaGestionar", seccion: "horario", fuente: { tipo: "check", clave: "N:planilla.gestionar" } },
  { base: "planillaAprobar", seccion: "horario", fuente: { tipo: "check", clave: "N:planilla.aprobar" } },
  { base: "planillaMia", seccion: "horario", fuente: { tipo: "check", clave: "N:planilla.mia" } },
  { base: "coworkEntrar", seccion: "cowork", fuente: { tipo: "check", clave: "Cowork|*" } },
  { base: "coworkSesion", seccion: "cowork", fuente: { tipo: "check", clave: "Cowork|Crear sesión" } },
  { base: "coworkAbrir", seccion: "cowork", fuente: { tipo: "check", clave: "N:cowork.abrir" } },
  { base: "coworkMiembros", seccion: "cowork", fuente: { tipo: "check", clave: "N:cowork.miembros" } },
  { base: "coworkPantallas", seccion: "cowork", fuente: { tipo: "check", clave: "N:cowork.verpantallas" } },
  { base: "coworkSumar", seccion: "cowork", fuente: { tipo: "check", clave: "N:cowork.sumar" } },
  { base: "messenger", seccion: "mensajes", fuente: { tipo: "check", clave: "Messenger|*" } },
  { base: "msgArchivos", seccion: "mensajes", fuente: { tipo: "check", clave: "N:msg.archivos" } },
  { base: "msgGrupo", seccion: "mensajes", fuente: { tipo: "check", clave: "N:msg.grupo" } },
  { base: "msgDifusion", seccion: "mensajes", fuente: { tipo: "check", clave: "N:msg.difusion" } },
  { base: "msgUltimaVez", seccion: "mensajes", fuente: { tipo: "check", clave: "N:msg.ultima_vez" } },
  { base: "msgBorrar", seccion: "mensajes", fuente: { tipo: "check", clave: "N:msg.borrar" } },
  { base: "correo", seccion: "mensajes", fuente: { tipo: "check", clave: "Correo|*" } },
  { base: "grabaciones", seccion: "oficina", fuente: { tipo: "check", clave: "Grabaciones|*" } },
  { base: "docs", seccion: "oficina", fuente: { tipo: "check", clave: "Oficina|Documentos" } },
  { base: "hojas", seccion: "oficina", fuente: { tipo: "check", clave: "Oficina|Hojas de cálculo" } },
  { base: "presentaciones", seccion: "oficina", fuente: { tipo: "check", clave: "Oficina|Presentaciones" } },
  { base: "calendario", seccion: "oficina", fuente: { tipo: "check", clave: "Oficina|Calendario" } },
  { base: "drive", seccion: "oficina", fuente: { tipo: "check", clave: "Oficina|Drive" } },
  { base: "driveEmpresa", seccion: "oficina", fuente: { tipo: "check", clave: "N:drive.empresa" } },
  { base: "driveSubir", seccion: "oficina", fuente: { tipo: "check", clave: "N:drive.subir" } },
  { base: "driveBorrar", seccion: "oficina", fuente: { tipo: "check", clave: "N:drive.borrar" } },
  { base: "driveCompartir", seccion: "oficina", fuente: { tipo: "check", clave: "N:drive.compartir" } },
  { base: "contactos", seccion: "gente", fuente: { tipo: "check", clave: "Contactos|Contactos" } },
  { base: "contactosDash", seccion: "gente", fuente: { tipo: "check", clave: "Contactos|Dashboard" } },
  { base: "contactosCrear", seccion: "gente", fuente: { tipo: "check", clave: "Contactos|Crear Contacto" } },
  { base: "contactosEditar", seccion: "gente", fuente: { tipo: "check", clave: "Contactos|Editar Contacto" } },
  { base: "contactosBorrar", seccion: "gente", fuente: { tipo: "check", clave: "Contactos|Eliminar Contacto" } },
  { base: "contactosTel", seccion: "gente", fuente: { tipo: "check", clave: "Contactos|Ver Teléfonos" } },
  { base: "usuarios", seccion: "gente", fuente: { tipo: "check", clave: "Administración|Usuarios" } },
  { base: "usrAgregar", seccion: "gente", fuente: { tipo: "check", clave: "N:usr.agregar" } },
  { base: "usrEditar", seccion: "gente", fuente: { tipo: "check", clave: "N:usr.editar" } },
  { base: "usrDesactivar", seccion: "gente", fuente: { tipo: "check", clave: "N:usr.desactivar" } },
  { base: "usrReset", seccion: "gente", fuente: { tipo: "check", clave: "N:usr.reset" } },
  { base: "usrAsignar", seccion: "gente", fuente: { tipo: "check", clave: "N:usr.asignar" } },
  { base: "posVer", seccion: "empresa", fuente: { tipo: "check", clave: "Administración|Roles" } },
  { base: "posAgregar", seccion: "empresa", fuente: { tipo: "check", clave: "N:pos.agregar" } },
  { base: "posEditar", seccion: "empresa", fuente: { tipo: "check", clave: "N:pos.editar" } },
  { base: "posBorrar", seccion: "empresa", fuente: { tipo: "check", clave: "N:pos.borrar" } },
  { base: "posActivar", seccion: "empresa", fuente: { tipo: "check", clave: "N:pos.activar" } },
  { base: "posPermisos", seccion: "empresa", fuente: { tipo: "check", clave: "N:pos.permisos" } },
  { base: "auditoria", seccion: "empresa", fuente: { tipo: "check", clave: "Administración|Auditoría" } },
  { base: "crLista", seccion: "ventas", fuente: { tipo: "check", clave: "Creadores|Lista" } },
  { base: "crDash", seccion: "ventas", fuente: { tipo: "check", clave: "Creadores|Dashboard" } },
  { base: "crNuevo", seccion: "ventas", fuente: { tipo: "check", clave: "Creadores|Nuevo" } },
  { base: "crEditar", seccion: "ventas", fuente: { tipo: "check", clave: "Creadores|Editar Creator" } },
  { base: "crBorrar", seccion: "ventas", fuente: { tipo: "check", clave: "Creadores|Eliminar Creator" } },
  { base: "crPlataforma", seccion: "ventas", fuente: { tipo: "check", clave: "Creadores|Cambiar Plataforma" } },
  { base: "crBlu", seccion: "ventas", fuente: { tipo: "check", clave: "Creadores|Editar Blu CRM" } },
  { base: "crOnb", seccion: "ventas", fuente: { tipo: "check", clave: "Creadores|Onboarding" } },
  { base: "crOff", seccion: "ventas", fuente: { tipo: "check", clave: "Creadores|Offboarding" } },
  { base: "crInfo", seccion: "ventas", fuente: { tipo: "check", clave: "Creadores|Perfil: Info" } },
  { base: "crLineas", seccion: "ventas", fuente: { tipo: "check", clave: "Creadores|Perfil: Lineamientos" } },
  { base: "crRedes", seccion: "ventas", fuente: { tipo: "check", clave: "Creadores|Perfil: Redes" } },
  { base: "crMoneta", seccion: "ventas", fuente: { tipo: "check", clave: "Creadores|Perfil: Monetización" } },
  { base: "crDocs", seccion: "ventas", fuente: { tipo: "check", clave: "Creadores|Perfil: Documentos" } },
  { base: "crNotas", seccion: "ventas", fuente: { tipo: "check", clave: "Creadores|Perfil: Notas" } },
  { base: "crTickets", seccion: "ventas", fuente: { tipo: "check", clave: "Creadores|Perfil: Tickets" } },
  { base: "crHist", seccion: "ventas", fuente: { tipo: "check", clave: "Creadores|Perfil: Historial" } },
  { base: "crBanco", seccion: "ventas", fuente: { tipo: "check", clave: "Creadores|Editar Banking" } },
  { base: "ingresos", seccion: "ventas", fuente: { tipo: "check", clave: "Creator Sales|Dashboard" } },
  { base: "clDash", seccion: "ventas", fuente: { tipo: "check", clave: "Closers|Dashboard" } },
  { base: "clAct", seccion: "ventas", fuente: { tipo: "check", clave: "Closers|Actividad" } },
  { base: "clOps", seccion: "ventas", fuente: { tipo: "check", clave: "Closers|Operaciones" } },
  { base: "clOport", seccion: "ventas", fuente: { tipo: "check", clave: "Closers|Oportunidades" } },
  { base: "clAsignar", seccion: "ventas", fuente: { tipo: "check", clave: "Closers|Asignar Closer" } },
  { base: "clStatus", seccion: "ventas", fuente: { tipo: "check", clave: "Closers|Editar Status" } },
  { base: "clComis", seccion: "ventas", fuente: { tipo: "check", clave: "Closers|Editar Comisiones" } },
  { base: "clConvertir", seccion: "ventas", fuente: { tipo: "check", clave: "Closers|Convertir a Creadora" } },
  { base: "lgLista", seccion: "ventas", fuente: { tipo: "check", clave: "LeadGen|Lista" } },
  { base: "lgDash", seccion: "ventas", fuente: { tipo: "check", clave: "LeadGen|Dashboard" } },
  { base: "lgCrear", seccion: "ventas", fuente: { tipo: "check", clave: "LeadGen|Crear Entrada" } },
  { base: "lgBorrar", seccion: "ventas", fuente: { tipo: "check", clave: "LeadGen|Eliminar Entradas" } },
  { base: "lgAgentes", seccion: "ventas", fuente: { tipo: "check", clave: "LeadGen|Agentes" } },
  { base: "lgSuper", seccion: "ventas", fuente: { tipo: "check", clave: "LeadGen|Supervisores" } },
  { base: "lgRend", seccion: "ventas", fuente: { tipo: "check", clave: "LeadGen|Rendimiento" } },
  { base: "waBandeja", seccion: "ventas", fuente: { tipo: "check", clave: "WhatsApp|Bandeja" } },
  { base: "waCanales", seccion: "ventas", fuente: { tipo: "check", clave: "WhatsApp|Canales" } },
  { base: "waAnal", seccion: "ventas", fuente: { tipo: "check", clave: "WhatsApp|Analítica" } },
  { base: "waIa", seccion: "ventas", fuente: { tipo: "check", clave: "WhatsApp|IA" } },
  { base: "waAsignar", seccion: "ventas", fuente: { tipo: "check", clave: "WhatsApp|Asignar conversaciones" } },
  { base: "tgBandeja", seccion: "ventas", fuente: { tipo: "check", clave: "Telegram|Bandeja" } },
  { base: "tgCuentas", seccion: "ventas", fuente: { tipo: "check", clave: "Telegram|Cuentas" } },
  { base: "tgAsignar", seccion: "ventas", fuente: { tipo: "check", clave: "Telegram|Asignar conversaciones" } },
  { base: "telDash", seccion: "ventas", fuente: { tipo: "check", clave: "Telefonos|Dashboard" } },
  { base: "telDisp", seccion: "ventas", fuente: { tipo: "check", clave: "Telefonos|Dispositivos" } },
  { base: "chWork", seccion: "operaciones", fuente: { tipo: "check", clave: "Chatters|Workspace" } },
  { base: "chEval", seccion: "operaciones", fuente: { tipo: "check", clave: "Chatters|Evaluator" } },
  { base: "chRend", seccion: "operaciones", fuente: { tipo: "check", clave: "Chatters|Rendimiento" } },
  { base: "chHor", seccion: "operaciones", fuente: { tipo: "check", clave: "Chatters|Horarios" } },
  { base: "chHorGest", seccion: "operaciones", fuente: { tipo: "check", clave: "Chatters|Horarios · Gestionar" } },
  { base: "chAdmin", seccion: "operaciones", fuente: { tipo: "check", clave: "Chatters|Admin" } },
  { base: "chBorrar", seccion: "operaciones", fuente: { tipo: "check", clave: "Chatters|Borrar Historial" } },
  { base: "qaScore", seccion: "operaciones", fuente: { tipo: "check", clave: "Agency QA|Chatters: Scorecard" } },
  { base: "qaCuali", seccion: "operaciones", fuente: { tipo: "check", clave: "Agency QA|Chatters: QA Cualitativo" } },
  { base: "qaMasivos", seccion: "operaciones", fuente: { tipo: "check", clave: "Agency QA|Chatters: Masivos" } },
  { base: "qaAsist", seccion: "operaciones", fuente: { tipo: "check", clave: "Agency QA|Chatters: Asistencia" } },
  { base: "qaAnom", seccion: "operaciones", fuente: { tipo: "check", clave: "Agency QA|Chatters: Anomalías" } },
  { base: "qaNotif", seccion: "operaciones", fuente: { tipo: "check", clave: "Agency QA|Chatters: Notificaciones" } },
  { base: "qaCalls", seccion: "operaciones", fuente: { tipo: "check", clave: "Agency QA|Calls" } },
  { base: "qaNuevo", seccion: "operaciones", fuente: { tipo: "check", clave: "Agency QA|New QA" } },
  { base: "qaHist", seccion: "operaciones", fuente: { tipo: "check", clave: "Agency QA|QA History" } },
  { base: "qaChat", seccion: "operaciones", fuente: { tipo: "check", clave: "Agency QA|QA Chat" } },
  { base: "qaBorrar", seccion: "operaciones", fuente: { tipo: "check", clave: "Agency QA|Borrar Calls" } },
  { base: "qaManagers", seccion: "operaciones", fuente: { tipo: "check", clave: "Agency QA|Managers QA" } },
  { base: "qaLlg", seccion: "operaciones", fuente: { tipo: "check", clave: "Agency QA|LLG QA" } },
  { base: "pedTablero", seccion: "operaciones", fuente: { tipo: "check", clave: "Personalizados|Tablero" } },
  { base: "pedTabla", seccion: "operaciones", fuente: { tipo: "check", clave: "Personalizados|Tabla" } },
  { base: "pedCrear", seccion: "operaciones", fuente: { tipo: "check", clave: "Personalizados|Crear pedido" } },
  { base: "pedAprobar", seccion: "operaciones", fuente: { tipo: "check", clave: "Personalizados|Aprobar" } },
  { base: "pedGest", seccion: "operaciones", fuente: { tipo: "check", clave: "Personalizados|Gestionar" } },
  { base: "parVer", seccion: "operaciones", fuente: { tipo: "check", clave: "Parrilla|Parrilla" } },
  { base: "parRef", seccion: "operaciones", fuente: { tipo: "check", clave: "Parrilla|Referencias" } },
  { base: "parEditar", seccion: "operaciones", fuente: { tipo: "check", clave: "Parrilla|Editar" } },
  { base: "parEnviar", seccion: "operaciones", fuente: { tipo: "check", clave: "Parrilla|Enviar al grupo" } },
  { base: "promos", seccion: "operaciones", fuente: { tipo: "check", clave: "Promolog|Promos" } },
  { base: "promobot", seccion: "operaciones", fuente: { tipo: "check", clave: "Promolog|Promobot" } },
  { base: "promoRend", seccion: "operaciones", fuente: { tipo: "check", clave: "Promolog|Rendimiento" } },
  { base: "tkLista", seccion: "operaciones", fuente: { tipo: "check", clave: "Tickets|Lista de Tickets" } },
  { base: "tkCrear", seccion: "operaciones", fuente: { tipo: "check", clave: "Tickets|Crear Ticket" } },
  { base: "tkEditar", seccion: "operaciones", fuente: { tipo: "check", clave: "Tickets|Editar Ticket" } },
  { base: "tkBorrar", seccion: "operaciones", fuente: { tipo: "check", clave: "Tickets|Eliminar Ticket" } },
  { base: "tkAsignar", seccion: "operaciones", fuente: { tipo: "check", clave: "Tickets|Asignar Ticket" } },
  { base: "tkPlant", seccion: "operaciones", fuente: { tipo: "check", clave: "Tickets|Plantillas" } },
  { base: "tkPlantGest", seccion: "operaciones", fuente: { tipo: "check", clave: "Tickets|Gestionar Plantillas" } },
  { base: "panModelos", seccion: "operaciones", fuente: { tipo: "check", clave: "Panel de control|Modelos" } },
  { base: "panReclu", seccion: "operaciones", fuente: { tipo: "check", clave: "Panel de control|Chatters Reclutamiento" } },
  { base: "panSpam", seccion: "operaciones", fuente: { tipo: "check", clave: "Panel de control|Cuentas Spammer" } },
  { base: "panGasto", seccion: "operaciones", fuente: { tipo: "check", clave: "Panel de control|Control de Gasto" } },
  { base: "scTareas", seccion: "operaciones", fuente: { tipo: "check", clave: "Scouter Assist|Mis Tareas" } },
  { base: "scGenerar", seccion: "operaciones", fuente: { tipo: "check", clave: "Scouter Assist|Generar Tareas" } },
  { base: "scLook", seccion: "operaciones", fuente: { tipo: "check", clave: "Scouter Assist|Recomputar Lookalike" } },
  { base: "finDash", seccion: "finanzas", fuente: { tipo: "check", clave: "Finanzas|Dashboard" } },
  { base: "finNomina", seccion: "finanzas", fuente: { tipo: "check", clave: "Finanzas|Nómina" } },
  { base: "finFacturas", seccion: "finanzas", fuente: { tipo: "check", clave: "Finanzas|Invoices" } },
  { base: "finCobros", seccion: "finanzas", fuente: { tipo: "check", clave: "Finanzas|Collections" } },
  { base: "finControl", seccion: "finanzas", fuente: { tipo: "check", clave: "Finanzas|Control Financiero" } },
  { base: "finHoras", seccion: "finanzas", fuente: { tipo: "check", clave: "Finanzas|Horas Variables" } },
  { base: "finPlant", seccion: "finanzas", fuente: { tipo: "check", clave: "Finanzas|Templates" } },
  { base: "finReportes", seccion: "finanzas", fuente: { tipo: "check", clave: "Finanzas|Reportes" } },
  { base: "finConfig", seccion: "finanzas", fuente: { tipo: "check", clave: "Finanzas|Configuración" } },
  { base: "hrCand", seccion: "gente", fuente: { tipo: "check", clave: "HR|Candidatos" } },
  { base: "hrOnb", seccion: "gente", fuente: { tipo: "check", clave: "HR|Onboarding" } },
  { base: "hrActivos", seccion: "gente", fuente: { tipo: "check", clave: "HR|Empleados Activos" } },
  { base: "hrOff", seccion: "gente", fuente: { tipo: "check", clave: "HR|Offboarding" } },
  { base: "hrDir", seccion: "gente", fuente: { tipo: "check", clave: "HR|Directorio" } },
  { base: "hrOrg", seccion: "gente", fuente: { tipo: "check", clave: "HR|Organigrama" } },
  { base: "hrAsist", seccion: "horario", fuente: { tipo: "check", clave: "HR|Asistencia" } },
  { base: "hrHor", seccion: "horario", fuente: { tipo: "check", clave: "HR|Horarios" } },
  { base: "hrHorCh", seccion: "horario", fuente: { tipo: "check", clave: "HR|Horarios Chatters" } },
  { base: "hrExtra", seccion: "horario", fuente: { tipo: "check", clave: "HR|Horas Extra" } },
  { base: "hrBanco", seccion: "horario", fuente: { tipo: "check", clave: "HR|Banco de Horas" } },
  { base: "hrVac", seccion: "horario", fuente: { tipo: "check", clave: "HR|Vacaciones" } },
  { base: "hrPerm", seccion: "horario", fuente: { tipo: "check", clave: "HR|Permisos" } },
  { base: "hrMon", seccion: "gente", fuente: { tipo: "check", clave: "HR|Monitoreo" } },
  { base: "hrInc", seccion: "gente", fuente: { tipo: "check", clave: "HR|Incidentes" } },
  { base: "hrDes", seccion: "gente", fuente: { tipo: "check", clave: "HR|Desempeño" } },
  { base: "hrCap", seccion: "gente", fuente: { tipo: "check", clave: "HR|Capacitación" } },
  { base: "hrDed", seccion: "gente", fuente: { tipo: "check", clave: "HR|Deducciones" } },
  { base: "hrAnun", seccion: "gente", fuente: { tipo: "check", clave: "HR|Anuncios" } },
  { base: "registraHoras", seccion: "horario", fuente: { tipo: "campo", campo: "registra_horas" } },
  { base: "registraComida", seccion: "horario", fuente: { tipo: "campo", campo: "registra_comida" } },
  { base: "registraBano", seccion: "horario", fuente: { tipo: "campo", campo: "registra_bano" } },
  { base: "debeCowork", seccion: "cowork", fuente: { tipo: "campo", campo: "debe_cowork" } },
];

/** En qué sección cae cada menú del catálogo (lo que no tiene texto escrito). */
const SECCION_DE_GRUPO: Record<string, IdSeccion> = {
  Inicio: "empresa", Argos: "camara", Cowork: "cowork", Messenger: "mensajes", Correo: "mensajes",
  Meet: "llamadas", Grabaciones: "oficina", Oficina: "oficina", Contactos: "gente", "Administración": "empresa",
  Creadores: "ventas", Ingresos: "ventas", Closers: "ventas", LeadGen: "ventas", Canales: "ventas",
  Chatters: "operaciones", "Agency QA": "operaciones", Personalizados: "operaciones", Contenido: "operaciones",
  Tickets: "operaciones", "Panel de control": "operaciones", Scouter: "operaciones",
  Finanzas: "finanzas", "RR. HH.": "gente",
};
/** Filas que van mejor en otra sección que la de su menú. */
const SECCION_DE_FILA: Record<string, IdSeccion> = {
  "Horarios y pausas": "horario", Usuarios: "gente", Posiciones: "empresa", Tiempo: "horario",
};

function armar(): Opcion[] {
  const conInterruptor = new Set(CLAVES_CON_INTERRUPTOR);
  const lista: Opcion[] = ESCRITAS.map(({ base, seccion, fuente }) => ({
    id: base, seccion, fuente, texto: escrito(base),
    porPersona: fuente.tipo === "check" && conInterruptor.has(fuente.clave),
  }));
  const yaEstan = new Set(lista.flatMap((o) => (o.fuente.tipo === "check" ? [o.fuente.clave] : [])));
  for (const s of CATALOGO_POSICIONES) {
    for (const g of s.grupos) {
      for (const f of g.filas) {
        const seccion = SECCION_DE_FILA[f.fila] ?? SECCION_DE_GRUPO[g.grupo] ?? "empresa";
        for (const fn of f.funciones) {
          if (yaEstan.has(fn.clave)) continue;
          yaEstan.add(fn.clave);
          lista.push({
            id: fn.clave, seccion, fuente: { tipo: "check", clave: fn.clave },
            etiqueta: fn.etiqueta, donde: [g.etiqueta, f.etiqueta],
            porPersona: conInterruptor.has(fn.clave),
          });
        }
      }
    }
  }
  return lista;
}

export const OPCIONES: Opcion[] = armar();

/** Dónde está en el menú una casilla «Módulo|Sub» (07/12/2026): el «dónde se ve»
 *  de las que no tienen el suyo escrito. Las «N:…» no son un lugar del menú. */
const LUGAR: Map<string, TranslationKey[]> = (() => {
  const m = new Map<string, TranslationKey[]>();
  for (const s of CATALOGO_POSICIONES) for (const g of s.grupos) for (const f of g.filas) for (const fn of f.funciones) {
    if (fn.clave.includes("|") && !m.has(fn.clave)) m.set(fn.clave, fn.clave.endsWith("|*") ? [g.etiqueta] : [g.etiqueta, fn.etiqueta]);
  }
  return m;
})();
export const lugarEnElMenu = (clave: string): TranslationKey[] | null => LUGAR.get(clave) ?? null;

export const opcionesDe = (seccion: IdSeccion) => OPCIONES.filter((o) => o.seccion === seccion);

// ── EL BUSCADOR: palabras y sinónimos, sin IA ──

/** Sin acentos, en minúscula y sin signos. */
export const normalizar = (x: string) =>
  x.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9ñ ]+/g, " ");

const VACIAS = new Set([
  "a", "al", "el", "la", "los", "las", "lo", "de", "del", "en", "y", "o", "que", "se", "un", "una", "por", "para",
  "con", "su", "sus", "mi", "me", "es", "the", "of", "to", "and", "an", "in", "is", "for", "how", "como", "cuando",
  "donde", "quien", "quién", "puede", "pueden",
]);

/** Las palabras que cuentan de lo que escribió la persona. «no» sí cuenta: «no cuenta». */
export function palabrasDe(q: string): string[] {
  return normalizar(q).split(/\s+/).filter((w) => w && !VACIAS.has(w));
}

/** Parecidas: la palabra empieza igual (plural, «apagada» ~ «apagar»), o lo escrito
 *  (a) es el inicio de la palabra (b): así va saliendo lo probable desde las primeras
 *  letras («cam» → cámara, «hor» → horario), sin esperar la palabra entera (08/12/2026). */
const parecida = (a: string, b: string) => {
  if (a === b) return true;
  if (a.length >= 2 && b.startsWith(a)) return true;
  const n = Math.min(a.length, b.length);
  if (n < 4) return false;
  const raiz = Math.max(4, n - 2);
  return a.slice(0, raiz) === b.slice(0, raiz);
};

/** Cuánto se parece una opción a lo buscado. 0 = nada. El título pesa más que
 *  el ejemplo; cada palabra buscada que aparece suma. */
export function puntaje(palabras: string[], campos: { titulo: string; sinonimos: string; resto: string }): number {
  if (!palabras.length) return 0;
  const t = palabrasDe(campos.titulo);
  const s = palabrasDe(campos.sinonimos);
  const r = palabrasDe(campos.resto);
  let total = 0;
  let encontradas = 0;
  for (const w of palabras) {
    let mejor = 0;
    if (t.some((x) => parecida(w, x))) mejor = 3;
    else if (s.some((x) => parecida(w, x))) mejor = 2;
    else if (r.some((x) => parecida(w, x))) mejor = 1;
    if (mejor) encontradas += 1;
    total += mejor;
  }
  // Con varias palabras, pide que al menos la mitad aparezca (no basta un «tiempo» suelto).
  if (palabras.length > 1 && encontradas < Math.ceil(palabras.length / 2)) return 0;
  return total + encontradas * 2;
}
