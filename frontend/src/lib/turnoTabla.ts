// EL PARTE DEL TURNO (Alvaro, 25/11/2026): «en Argos uno no sabe quién salió al
// lunch, a qué hora salió, cuántas veces le dijo la pantalla que atendiera… el
// baño, cuándo estuvo conectado, si llegó tarde, en un solo lugar».
//
// Decisiones del dueño (con botones, 25/11/2026):
//   · Argos abre con una tabla del turno: una fila por persona con llegada,
//     comida, baño, avisos y conexión; tocar la fila abre su expediente.
//   · Semáforo «normal»: ámbar si se pasó poco o corrigió avisos; rojo si se pasó
//     más, ignoró un aviso o se fue antes.
//   · «Almuerzo» y «break» son lo mismo: una sola columna «Comida».
//
// Aquí solo hay cuentas puras (se prueban sin red). Los datos los trae
// hooks/useTurnoTabla.ts de tablas que ya existen: cowork_tiempo_segmentos,
// cowork_breaks, turno_pausas, argos_nudges, turno_marcas y el horario de cada persona.

import { hhmmBogota, opcionQueCuenta, ultimaOpcionDelDia, ventanasDelDia, type OpcionHorario, type TipoHorario } from "@/lib/tipoHorario";

export type Nivel = "ok" | "ambar" | "rojo";
export type NivelFila = Nivel;

/** Umbrales del semáforo «normal», en un solo lugar. */
export const UMBRALES = {
  /** Minutos tarde desde los que la llegada es roja (antes, ámbar). */
  tardeRojoMin: 30,
  /** Irse antes: ámbar desde 15 min antes, rojo desde 60. */
  antesAmbarMin: 15,
  antesRojoMin: 60,
  /** Comida: cortesía sobre el tope; ámbar hasta 10 min de más, luego rojo. */
  comidaCortesiaMin: 2,
  comidaRojoMin: 10,
  /** Baño (saldo del día): ámbar hasta 5 min de más, luego rojo. */
  banoRojoMin: 5,
  /** Avisos de Argos en el día. */
  avisosAmbar: 6,
  avisosRojo: 10,
  /** Avisos ignorados (escalaron al supervisor). */
  ignoradosRojo: 2,
  /** Cortes de internet: solo avisan desde aquí (nunca rojo: puede no ser culpa suya). */
  cortesAmbar: 5,
  cortesMinAmbar: 15,
  /** Parte del tiempo conectado en que estuvo trabajando. */
  activoAmbar: 0.7,
  activoRojo: 0.5,
} as const;

/** Estados de cowork_tiempo_segmentos que son «sin conexión». */
const SIN_CONEXION = new Set(["sin_conexion", "sin_conexion_larga"]);

export interface Segmento { estado: string; inicio: number; fin: number }
export interface Pausa { kind: string; inicio: number; fin: number | null; autoCerrada: boolean }
export interface Aviso {
  tipo: string; at: number; escalado: boolean; cerrado: boolean;
  /** Cuándo lo corrigió (null = no lo corrigió). */
  cerradoAt?: number | null;
  /** El motivo corto que guardó Argos («Tenía la cámara apagada»). */
  mensaje?: string | null;
  /** Lo que Argos le dijo, llamado por llamado (desde el 27/11/2026). */
  frases?: string[];
}
export interface Marca { inicio: number; fin: number | null; cierre: string | null }

export interface Horario {
  /** «HH:MM[:SS]» de ese día, o null si ese día no tiene turno. */
  entrada: string | null;
  salida: string | null;
  toleranciaMin: number;
  /** Sin horario confirmado no se cuenta tarde (regla del 19/11/2026). */
  confirmado: boolean;
  comidaMin: number;
  banoMin: number;
}

export interface EntradaPersona {
  userId: string;
  nombre: string;
  horario: Horario;
  segmentos: Segmento[];
  pausas: Pausa[];
  avisos: Aviso[];
  marcas: Marca[];
  /** Tipo de horario (28/11/2026). Sin esto, o «fijo», todo es igual que antes. */
  tipoHorario?: { tipo: TipoHorario; opciones: OpcionHorario[]; minutosAntes: number; toleranciaMin?: number } | null;
}

/** Instante (ms) de «AAAA-MM-DD» + «HH:MM» en Bogotá (UTC−5 todo el año). */
export function instanteBogota(dia: string, hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return Date.parse(`${dia}T00:00:00-05:00`) + ((h || 0) * 60 + (m || 0)) * 60_000;
}

/** Inicio y fin del turno de ese día (cruza la medianoche si la salida es antes). */
export function ventanaTurno(dia: string, h: Pick<Horario, "entrada" | "salida">): { inicio: number; fin: number } | null {
  if (!h.entrada || !h.salida) return null;
  const inicio = instanteBogota(dia, h.entrada);
  let fin = instanteBogota(dia, h.salida);
  // «11:59 PM» es medianoche (Alvaro, 27/11/2026: «of 7 h 59 min» cuando los demás
  // dicen «of 8 h»): se lleva a las 12:00 AM para que el turno mida lo que es.
  if (h.salida.slice(0, 5) === "23:59") fin += 60_000;
  if (fin <= inicio) fin += 24 * 3_600_000;
  return { inicio, fin };
}

/** Desde dónde y hasta dónde se miran los datos de esa persona ese día: una hora
 *  antes de su entrada hasta tres después de su salida; sin turno, el día entero. */
export function ventanaDatos(dia: string, h: Pick<Horario, "entrada" | "salida">): { desde: number; hasta: number } {
  const v = ventanaTurno(dia, h);
  if (v) return { desde: v.inicio - 60 * 60_000, hasta: v.fin + 3 * 3_600_000 };
  const d0 = Date.parse(`${dia}T00:00:00-05:00`);
  return { desde: d0, hasta: d0 + 24 * 3_600_000 };
}

const min = (ms: number) => Math.round(ms / 60_000);

export interface TramoComida { inicio: number; fin: number | null }

/** Un pedazo de la franja del día (Alvaro, 27/11/2026: «una franja por fila»). */
/** Qué está haciendo ahora (Alvaro, 28/11/2026: filtrar Shift «por situaciones»). */
export type Situacion = "trabajando" | "comida" | "bano" | "sinCamPant" | "sinInternet" | "desconectado" | "yaSalio";
export const SITUACIONES: Situacion[] = ["trabajando", "comida", "bano", "sinCamPant", "sinInternet", "desconectado", "yaSalio"];

export type TipoFranja = "trabajo" | "comida" | "bano" | "pausa" | "sin_camara" | "sin_pantalla" | "corte";
export interface TramoFranja { tipo: TipoFranja; inicio: number; fin: number }

/** Lo normal de la persona en los días anteriores (Alvaro, 27/11/2026: «contra lo normal»). */
export interface Costumbre {
  /** Días que llegó tarde en los 6 días anteriores. */
  tardesSemana: number;
  /** Minutos conectado promedio en los días anteriores que trabajó (null si no hay). */
  conectadoPromedio: number | null;
}

export interface FilaTurno {
  userId: string;
  nombre: string;
  /** Sigue conectado pasada la medianoche en el turno de AYER (29/11/2026): la fila es
   *  la de ese turno (su llegada, sus horas) y su ficha se abre en ese día. */
  deAyer?: string;
  /** Horario del día «HH:MM» (o null sin turno). */
  entrada: string | null;
  salida: string | null;
  turnoInicio: number | null;
  turnoFin: number | null;
  /** ¿El turno está pasando ahora? */
  enCurso: boolean;
  /** ¿Aún no empieza (hoy)? */
  empiezaLuego: boolean;
  /** ¿Está en su turno en este momento (trabajando, en comida, en el baño…)? */
  activoAhora: boolean;
  /** Qué está haciendo en este momento (solo tiene sentido hoy). */
  situacion: Situacion;

  llegada: number | null;
  /** ¿La llegada salió de la marca de entrada (y no hubo trabajo en Cowork)? */
  sinMarca: boolean;
  /** Marcó entrada en su turno (turno_marcas dentro de la ventana del día). «Vino» = marcó
   *  (Alvaro, 29/11/2026); conectado sin marcar no cuenta como «vino». */
  marco?: boolean;
  /** ¿Su jornada registra horas? false = no marca entrada ni se le pagan horas: sale
   *  en gris, nunca «no vino» y fuera de las cuentas. undefined = no se sabe (cuenta). */
  registraHoras?: boolean;
  /** Minutos pagados del día (lo mismo que su pestaña Pago: argos_gracia_calculo). */
  pagadoMin?: number | null;
  tardeMin: number | null;
  /** Hoy: minutos desde su entrada sin aparecer. */
  noLlegaMin: number | null;
  noVino: boolean;
  salidaAt: number | null;
  cierre: string | null;
  antesMin: number | null;
  sigueMin: number | null;
  nivelLlegada: Nivel;

  comida: TramoComida[];
  comidaMin: number;
  comidaTope: number;
  comidaAhora: number | null;
  comidaDeMas: number;
  /** Minutos que comió fuera de su hora obligatoria (null = sin hora o no se sabe). */
  comidaFueraHoraMin?: number | null;
  nivelComida: Nivel;

  banos: number;
  /** Cada ida al baño con su hora (29/11/2026: «quiero ver de qué hora a qué hora»). */
  banoTramos?: TramoComida[];
  banoMin: number;
  banoTope: number;
  banoAhora: number | null;
  nivelBano: Nivel;

  avisos: number;
  ignorados: number;
  corregidos: number;
  avisosPorTipo: Record<string, number>;
  avisoAbierto: string | null;
  nivelAvisos: Nivel;

  activoMin: number;
  /** Minutos sin cámara o sin pantalla (para la gracia). */
  sinCamPantMin: number;
  /** Gracia por turno de la persona (la pone el hook; 10 si no se sabe). */
  graciaMin?: number;
  conectadoMin: number;
  cortes: number;
  cortesMin: number;
  nivelConexion: Nivel;

  /** No vino y no ha entrado a Cowork en los 14 días anteriores (cuenta sin uso o
   *  días libres mal puestos): va aparte, plegado (Alvaro, 26/11/2026). Lo marca el hook. */
  inactivo?: boolean;
  /** RR. HH. marcó este día como libre o con permiso (tabla argos_dia_libre): no cuenta
   *  como falta (Alvaro, 27/11/2026). Lo marca el hook. */
  diaLibre?: { motivo: string | null } | null;
  /** Lo normal de la persona (lo pone el hook). */
  costumbre?: Costumbre | null;
  /** La franja del día, en orden, y las horas de cada aviso de Argos. */
  franja: TramoFranja[];
  marcasAviso: number[];
  /** Cada aviso de Argos con su detalle (motivo, frases, cuándo lo corrigió). */
  avisosDet: Aviso[];
  /** No debe estar en Cowork y no tiene horario: entrada y salida = su primera y última conexión. */
  sinHorario?: boolean;
  /** Tipo de horario (28/11/2026): «libre» nunca llega tarde ni falta; «opciones»
   *  se mide contra el horario que contó (opcionNombre). */
  tipoHorario?: TipoHorario;
  opcionNombre?: string | null;
  /** Días raros sin decidir en la bandeja «Revisar flexibles» (lo pone el hook). */
  porAprobar?: number;
  /** El peor de todos. */
  nivel: NivelFila;
  /** Por qué (claves de motivo, de la más grave a la menos). */
  motivos: Motivo[];
}

export type Motivo =
  | { k: "noVino" }
  | { k: "noLlega"; min: number }
  | { k: "tarde"; min: number }
  | { k: "seFue"; min: number }
  | { k: "ignoro"; n: number }
  | { k: "avisos"; n: number }
  | { k: "comida"; min: number }
  | { k: "comidaHora"; min: number }
  | { k: "bano"; min: number }
  | { k: "pocoActivo"; pct: number }
  | { k: "cortes"; n: number }
  | { k: "sinMarca" }
  | { k: "sinCierre" };

const PESO: Record<Nivel, number> = { ok: 0, ambar: 1, rojo: 2 };
export const peor = (...n: Nivel[]): Nivel => n.reduce((a, b) => (PESO[b] > PESO[a] ? b : a), "ok" as Nivel);

/** Mismo criterio que pausas_tramos: si la pausa pasa del menú a Cowork sin
 * interrupción, el tramo compartido cuenta una sola vez. Solo para una persona
 * y una ventana ya filtradas. Una pausa abierta conserva su estado. */
function unirPausas(pausas: Pausa[]): Pausa[] {
  const ultimas = new Map<string, Pausa>();
  const unidas: Pausa[] = [];
  for (const p of pausas) {
    if (p.fin != null && p.fin <= p.inicio) continue;
    const grupo = p.kind === "break" ? "almuerzo" : p.kind;
    const anterior = ultimas.get(grupo);
    if (anterior && p.inicio <= (anterior.fin ?? Infinity)) {
      if (anterior.fin != null && (p.fin == null || p.fin > anterior.fin)) {
        anterior.fin = p.fin;
        anterior.autoCerrada = p.autoCerrada;
      }
    } else {
      const nueva = { ...p };
      ultimas.set(grupo, nueva);
      unidas.push(nueva);
    }
  }
  return unidas;
}

/** Arma la fila de una persona para un día. `ahora` permite probar sin reloj. */
export function armarFila(dia: string, p: EntradaPersona, ahora: number): FilaTurno {
  const { horario: h, opcionNombre } = horarioEfectivo(dia, p);
  const turno = ventanaTurno(dia, h);
  const { desde: v0, hasta: v1 } = ventanaDatos(dia, h);
  const dentro = (x: number) => x >= v0 && x < v1;
  const segs = p.segmentos.filter((s) => dentro(s.inicio) && s.fin > s.inicio).sort((a, b) => a.inicio - b.inicio);
  const pausas = unirPausas(p.pausas.filter((x) => dentro(x.inicio)).sort((a, b) => a.inicio - b.inicio));
  const avisos = p.avisos.filter((a) => dentro(a.at)).sort((a, b) => a.at - b.at);
  const marcas = p.marcas.filter((m) => dentro(m.inicio)).sort((a, b) => a.inicio - b.inicio);

  const enCurso = !!turno && ahora >= turno.inicio && ahora < turno.fin;
  const empiezaLuego = !!turno && ahora < turno.inicio;
  const terminado = !turno || ahora >= turno.fin;

  // LLEGADA: el primer rato de trabajo en Cowork (la misma cuenta que Jornada:
  // «In at 4:17 PM +17 min»). Sin Cowork, su marca de entrada.
  const trabajo = segs.filter((s) => !SIN_CONEXION.has(s.estado));
  const primerTrabajo = trabajo[0]?.inicio ?? null;
  const marca = marcas[0] ?? null;
  const llegada = primerTrabajo ?? marca?.inicio ?? null;
  const sinMarca = primerTrabajo == null && marca != null;
  let tardeMin: number | null = null;
  if (turno && llegada != null && h.confirmado) {
    const dif = min(llegada - turno.inicio);
    tardeMin = dif > h.toleranciaMin ? dif : null;
  }
  const noLlegaMin = turno && llegada == null && enCurso ? Math.max(0, min(ahora - turno.inicio)) : null;
  const noVino = !!turno && llegada == null && terminado && h.confirmado;

  // SALIDA: la marca de salida; si no hay, el último rato en Cowork.
  const ultimaMarca = marcas[marcas.length - 1] ?? null;
  const ultimoTrabajo = trabajo.length ? Math.max(...trabajo.map((s) => s.fin)) : null;
  const salidaAt = ultimaMarca?.fin ?? (enCurso ? null : ultimoTrabajo);
  const cierre = ultimaMarca?.cierre ?? null;
  let antesMin: number | null = null;
  let sigueMin: number | null = null;
  if (turno && salidaAt != null && !enCurso) {
    const dif = min(turno.fin - salidaAt);
    if (dif >= UMBRALES.antesAmbarMin) antesMin = dif;
  }
  if (turno && enCurso === false && salidaAt == null && llegada != null && ahora >= turno.fin) {
    sigueMin = min(ahora - turno.fin);
  }

  let nivelLlegada: Nivel = "ok";
  if (noVino) nivelLlegada = "rojo";
  else if (noLlegaMin != null && h.confirmado) nivelLlegada = noLlegaMin >= UMBRALES.tardeRojoMin ? "rojo" : noLlegaMin > h.toleranciaMin ? "ambar" : "ok";
  else if (tardeMin != null) nivelLlegada = tardeMin >= UMBRALES.tardeRojoMin ? "rojo" : "ambar";
  if (antesMin != null) nivelLlegada = peor(nivelLlegada, antesMin >= UMBRALES.antesRojoMin ? "rojo" : "ambar");

  // Sin turno fijo, una pausa de hoy sigue corriendo mientras sea reciente,
  // igual que en «Activo ahora». Una salida antigua sin regreso no suma horas.
  const corriendo = (x: Pausa) => x.fin == null && x.inicio <= ahora &&
    (turno ? !terminado : ahora < v1 && ahora - x.inicio < 3 * 3_600_000);
  const finPausa = (x: Pausa) => x.fin ?? (corriendo(x) ? ahora : x.inicio);

  // COMIDA: almuerzo + break juntos (el dueño: «son lo mismo»). Las de 0 min no cuentan.
  // Las de menos de un minuto (marcó y desmarcó) no cuentan.
  const comidas = pausas.filter((x) => (x.kind === "almuerzo" || x.kind === "break") && (x.fin == null || x.fin - x.inicio >= 60_000));
  const comidaMs = comidas.reduce((s, x) => s + (finPausa(x) - x.inicio), 0);
  const comidaMin = min(comidaMs);
  const abiertaComida = comidas.find(corriendo) ?? null;
  const comidaDeMas = Math.max(0, comidaMin - h.comidaMin);
  let nivelComida: Nivel = "ok";
  if (h.comidaMin === 0 && comidas.length) nivelComida = "ambar";
  else if (comidaDeMas > UMBRALES.comidaRojoMin) nivelComida = "rojo";
  else if (comidaDeMas > UMBRALES.comidaCortesiaMin) nivelComida = "ambar";

  // BAÑO: saldo del día (10 min), no por ida. Las idas de menos de 30 s no cuentan.
  const banos = pausas.filter((x) => x.kind === "bano" && (x.fin == null || x.fin - x.inicio >= 30_000));
  const banoMin = min(banos.reduce((s, x) => s + (finPausa(x) - x.inicio), 0));
  const abiertoBano = banos.find(corriendo) ?? null;
  const banoDeMas = Math.max(0, banoMin - h.banoMin);
  const nivelBano: Nivel = banoDeMas > UMBRALES.banoRojoMin ? "rojo" : banoDeMas > 0 ? "ambar" : "ok";

  // AVISOS de Argos: cuántos, cuántos ignoró (escalaron) y cuántos corrigió solo.
  const ignorados = avisos.filter((a) => a.escalado).length;
  const corregidos = avisos.filter((a) => a.cerrado && !a.escalado).length;
  const avisosPorTipo: Record<string, number> = {};
  for (const a of avisos) avisosPorTipo[a.tipo] = (avisosPorTipo[a.tipo] ?? 0) + 1;
  const abierto = !terminado ? avisos.find((a) => !a.cerrado) ?? null : null;
  let nivelAvisos: Nivel = "ok";
  if (avisos.length >= UMBRALES.avisosRojo || ignorados >= UMBRALES.ignoradosRojo) nivelAvisos = "rojo";
  else if (avisos.length >= UMBRALES.avisosAmbar || ignorados >= 1) nivelAvisos = "ambar";

  // CONEXIÓN: horas en Cowork, cuánto de eso trabajando y los cortes de internet.
  let activoMs = 0, conectadoMs = 0, cortesMs = 0, cortes = 0, sinCamPantMs = 0;
  for (const s of segs) {
    const dur = s.fin - s.inicio;
    if (SIN_CONEXION.has(s.estado)) { cortes++; cortesMs += dur; continue; }
    if (s.estado !== "pausa") conectadoMs += dur;
    if (s.estado === "activo" || s.estado === "meet") activoMs += dur;
    if (s.estado === "sin_camara" || s.estado === "sin_pantalla" || s.estado === "fuera_de_camara") sinCamPantMs += dur;
  }
  const activoMin = min(activoMs), conectadoMin = min(conectadoMs), cortesMin = min(cortesMs);
  // Activo ahora = está en su turno en este momento (Alvaro, 27/11/2026: «aunque
  // estén en lunch, los tenés que sacar ahí»): se vio en Cowork hace menos de 3 min
  // en cualquier estado que no sea un corte de internet (trabajando, en pausa, sin
  // cámara…), o tiene una comida o un baño abiertos.
  const ultimo = segs[segs.length - 1];
  const vistoHacePoco = !!ultimo && !SIN_CONEXION.has(ultimo.estado) && ahora - ultimo.fin < 3 * 60_000;
  const enSalida = pausas.some((x) => x.fin == null && ahora - x.inicio < 3 * 60 * 60_000);
  // ACTIVO AHORA = CONECTADO AHORA, sin excepciones (Alvaro, 27/11/2026: «¿aquí
  // está toda la gente que está conectada, sí o no?»). También quien sigue
  // conectado después de su turno o no tiene horario.
  const activoAhora = vistoHacePoco || enSalida;
  const situacion = situacionAhora({
    comida: !!abiertaComida, bano: !!abiertoBano, vistoHacePoco,
    estado: ultimo?.estado ?? null, cortaReciente: !!ultimo && ahora - ultimo.fin < 3 * 60_000,
    salio: !!ultimaMarca?.cierre || (!!turno && ahora >= turno.fin && llegada != null),
  });
  const pct = conectadoMs > 0 ? activoMs / conectadoMs : 1;
  let nivelConexion: Nivel = "ok";
  // Con menos de una hora conectado no se juzga el porcentaje (recién empieza).
  if (conectadoMin >= 60 && pct < UMBRALES.activoRojo) nivelConexion = "rojo";
  else if (conectadoMin >= 60 && pct < UMBRALES.activoAmbar) nivelConexion = "ambar";
  if (cortes >= UMBRALES.cortesAmbar || cortesMin >= UMBRALES.cortesMinAmbar) nivelConexion = peor(nivelConexion, "ambar");

  // FRANJA: los ratos en Cowork con su estado; encima, las pausas con su tipo.
  const ESTADO: Record<string, TipoFranja> = {
    activo: "trabajo", meet: "trabajo", pausa: "pausa", sin_camara: "sin_camara",
    sin_pantalla: "sin_pantalla", fuera_de_camara: "sin_camara", sin_conexion: "corte", sin_conexion_larga: "corte",
  };
  const franja: TramoFranja[] = segs.map((x) => ({ tipo: ESTADO[x.estado] ?? "trabajo", inicio: x.inicio, fin: x.fin }));
  for (const x of pausas) {
    const fin = finPausa(x);
    if (fin - x.inicio < 30_000) continue;
    franja.push({ tipo: x.kind === "bano" ? "bano" : "comida", inicio: x.inicio, fin });
  }
  franja.sort((a, b) => a.inicio - b.inicio || (a.tipo === "trabajo" ? -1 : 1));

  // MOTIVOS, del más grave al menos (la frase de Argos sale de aquí).
  const motivos: Motivo[] = [];
  if (noVino) motivos.push({ k: "noVino" });
  if (noLlegaMin != null && nivelLlegada !== "ok") motivos.push({ k: "noLlega", min: noLlegaMin });
  if (antesMin != null) motivos.push({ k: "seFue", min: antesMin });
  if (ignorados > 0) motivos.push({ k: "ignoro", n: ignorados });
  if (tardeMin != null) motivos.push({ k: "tarde", min: tardeMin });
  if (nivelConexion !== "ok" && conectadoMin >= 60 && pct < UMBRALES.activoAmbar) motivos.push({ k: "pocoActivo", pct: Math.round(pct * 100) });
  if (nivelComida !== "ok") motivos.push({ k: "comida", min: comidaDeMas });
  if (nivelBano !== "ok") motivos.push({ k: "bano", min: banoDeMas });
  if (nivelAvisos !== "ok" && ignorados === 0) motivos.push({ k: "avisos", n: avisos.length });
  if (cortes >= UMBRALES.cortesAmbar || cortesMin >= UMBRALES.cortesMinAmbar) motivos.push({ k: "cortes", n: cortes });
  if (sinMarca) motivos.push({ k: "sinMarca" });

  return {
    userId: p.userId,
    nombre: p.nombre,
    ...(p.tipoHorario && p.tipoHorario.tipo !== "fijo" ? { tipoHorario: p.tipoHorario.tipo, opcionNombre } : {}),
    entrada: h.entrada ? h.entrada.slice(0, 5) : null,
    salida: h.salida ? h.salida.slice(0, 5) : null,
    turnoInicio: turno?.inicio ?? null,
    turnoFin: turno?.fin ?? null,
    enCurso,
    empiezaLuego,
    activoAhora,
    situacion,
    llegada,
    sinMarca,
    marco: marcas.length > 0,
    tardeMin,
    noLlegaMin,
    noVino,
    salidaAt,
    cierre,
    antesMin,
    sigueMin,
    nivelLlegada,
    comida: comidas.map((x) => ({ inicio: x.inicio, fin: x.fin })),
    comidaMin,
    comidaTope: h.comidaMin,
    comidaAhora: abiertaComida ? abiertaComida.inicio : null,
    comidaDeMas,
    nivelComida,
    banos: banos.length,
    banoTramos: banos.map((x) => ({ inicio: x.inicio, fin: x.fin })),
    banoMin,
    banoTope: h.banoMin,
    banoAhora: abiertoBano ? abiertoBano.inicio : null,
    nivelBano,
    avisos: avisos.length,
    ignorados,
    corregidos,
    avisosPorTipo,
    avisoAbierto: abierto?.tipo ?? null,
    nivelAvisos,
    activoMin,
    sinCamPantMin: min(sinCamPantMs),
    conectadoMin,
    cortes,
    cortesMin,
    nivelConexion,
    franja,
    marcasAviso: avisos.map((a) => a.at),
    avisosDet: avisos,
    nivel: empiezaLuego ? "ok" : peor(nivelLlegada, nivelComida, nivelBano, nivelAvisos, nivelConexion),
    motivos,
  };
}

/** EL HORARIO DEL DÍA SEGÚN SU TIPO (28/11/2026). Fijo: el de siempre, sin tocar.
 *  Full flexible: sin horario (nunca tarde, nunca falta). Elige entre varios: el que
 *  ya había empezado cuando marcó entrada (o, sin marca, cuando empezó a trabajar);
 *  sin entrada todavía, el que termina más tarde, para que «no vino» solo se diga
 *  al acabar todos. Sus horarios son la regla de su Posición: cuentan como confirmados. */
export function horarioEfectivo(dia: string, p: EntradaPersona): { horario: Horario; opcionNombre: string | null } {
  const th = p.tipoHorario;
  if (!th || th.tipo === "fijo") return { horario: p.horario, opcionNombre: null };
  if (th.tipo === "libre") return { horario: { ...p.horario, entrada: null, salida: null }, opcionNombre: null };
  if (!th.opciones.length) return { horario: p.horario, opcionNombre: null };
  // LA COLA DEL TURNO DE AYER (29/11/2026): quien sigue conectado pasada la medianoche
  // de un horario que acabó a las 12:00 AM no está llegando al de la mañana. Sin esto,
  // ese rato de las 12:01 AM elegía el horario de las 8 y el día salía «8 h tarde».
  const ayer = ventanasDelDia(sumarDias(dia, -1), th.opciones);
  const primeroHoy = ventanasDelDia(dia, th.opciones)[0]?.inicio ?? Infinity;
  const colaDeAyer = (x: number) => x < primeroHoy - th.minutosAntes * 60_000 && ayer.some((w) => x >= w.fin && x < w.fin + 3 * 3_600_000);
  const delDia = (x: number) => !colaDeAyer(x) && opcionQueCuenta(x, th.opciones, th.minutosAntes)?.dia === dia;
  const marcas = p.marcas.map((m) => m.inicio).filter(delDia);
  const trabajo = p.segmentos.filter((s) => !SIN_CONEXION.has(s.estado)).map((s) => s.inicio).filter(delDia);
  const primeras = marcas.length ? marcas : trabajo;
  const w = primeras.length
    ? opcionQueCuenta(Math.min(...primeras), th.opciones, th.minutosAntes)
    : ultimaOpcionDelDia(dia, th.opciones);
  if (!w) return { horario: { ...p.horario, entrada: null, salida: null }, opcionNombre: null };
  // Tolerancia: la del tipo (rol → empresa → 5), si la base la dijo.
  return {
    horario: { ...p.horario, entrada: hhmmBogota(w.inicio), salida: hhmmBogota(w.fin), confirmado: true, toleranciaMin: th.toleranciaMin ?? p.horario.toleranciaMin },
    opcionNombre: w.nombre,
  };
}

/** ¿Sale en la tabla? Quien tenía turno ese día o quien trabajó aunque no le tocara. */
/** Minutos trabajados (27/11/2026): con cámara y pantalla, más hasta su gracia
 *  de tiempo sin cámara o sin pantalla (10 por defecto). */
export function minutosTrabajados(f: Pick<FilaTurno, "activoMin" | "sinCamPantMin" | "graciaMin">): number {
  return f.activoMin + Math.min(f.sinCamPantMin, f.graciaMin ?? 10);
}

export function apareceEnElDia(f: FilaTurno): boolean {
  return f.turnoInicio != null || f.llegada != null;
}

export type Seccion = "mirar" | "ojo" | "bien" | "luego" | "inactivos" | "libres" | "noVinieron";

export function seccionDe(f: FilaTurno): Seccion {
  if (f.empiezaLuego) return "luego";
  if (f.inactivo) return "inactivos";
  if (f.diaLibre) return "libres";
  // Los que no vinieron van juntos y plegados al final (Alvaro, 27/11/2026).
  if (f.noVino) return "noVinieron";
  return f.nivel === "rojo" ? "mirar" : f.nivel === "ambar" ? "ojo" : "bien";
}

/** Orden «por atención»: lo grave primero; dentro, el más tarde / más avisos primero;
 *  los que van bien, por hora de llegada. */
export function ordenarPorAtencion(filas: FilaTurno[]): FilaTurno[] {
  const peso = (f: FilaTurno) =>
    (f.noVino ? 1000 : 0) + (f.antesMin ?? 0) + (f.noLlegaMin ?? 0) + f.ignorados * 60 + (f.tardeMin ?? 0) + f.avisos * 3 + f.comidaDeMas + f.banoMin;
  return [...filas].sort((a, b) => {
    const s = PESO[b.nivel] - PESO[a.nivel];
    if (s) return s;
    if (a.nivel === "ok") return (a.llegada ?? a.turnoInicio ?? Infinity) - (b.llegada ?? b.turnoInicio ?? Infinity);
    return peso(b) - peso(a);
  });
}

/** Turnos reales de ese día («08:00–16:00»), del más temprano al más tarde. */
export function turnosDelDia(filas: FilaTurno[]): string[] {
  const s = new Set<string>();
  for (const f of filas) if (f.entrada && f.salida) s.add(`${f.entrada}–${f.salida}`);
  return [...s].sort();
}

/** LA JORNADA (Alvaro, 27/11/2026): «aquí el AM es de 8 de la mañana a 4 de la
 *  tarde, de 4 a 12 es el PM y la madrugada el resto». Se mira la hora de entrada. */
export type Jornada = "am" | "pm" | "madrugada";
export const JORNADAS: Jornada[] = ["am", "pm", "madrugada"];
export function jornadaDe(entrada: string | null | undefined): Jornada | null {
  if (!entrada) return null;
  const h = Number(entrada.slice(0, 2));
  if (!Number.isFinite(h)) return null;
  return h >= 8 && h < 16 ? "am" : h >= 16 ? "pm" : "madrugada";
}

/** Los días de la semana (lunes a domingo) que contienen `dia`. */
export function semanaDe(dia: string): string[] {
  const [a, m, d] = dia.split("-").map(Number);
  const base = new Date(Date.UTC(a, m - 1, d));
  const dow = (base.getUTCDay() + 6) % 7; // lunes = 0
  return Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(a, m - 1, d - dow + i)).toISOString().slice(0, 10));
}

export function sumarDias(dia: string, n: number): string {
  const [a, m, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
}

/** La situación de ahora: comida y baño abiertos mandan; luego lo último que se vio en Cowork. */
export function situacionAhora(x: {
  comida: boolean; bano: boolean; vistoHacePoco: boolean; estado: string | null; cortaReciente: boolean; salio: boolean;
}): Situacion {
  if (x.comida) return "comida";
  if (x.bano) return "bano";
  if (x.vistoHacePoco) {
    return x.estado === "sin_camara" || x.estado === "sin_pantalla" || x.estado === "fuera_de_camara" ? "sinCamPant" : "trabajando";
  }
  if (x.estado && SIN_CONEXION.has(x.estado) && x.cortaReciente) return "sinInternet";
  return x.salio ? "yaSalio" : "desconectado";
}

/** «HH:MM» dentro de un turno de la empresa (la salida no cuenta; cruza la medianoche). */
function horaDentro(hhmm: string, x: { entrada: string; salida: string }): boolean {
  const m = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
  const h = m(hhmm), e = m(x.entrada), s = m(x.salida);
  return e < s ? h >= e && h < s : h >= e || h < s;
}

/**
 * EN QUÉ TURNO DE LA EMPRESA VA LA FILA (grupos y fichas «Todos · AM · PM…»).
 * Fijo: el suyo, el de su puesto o el que contiene su entrada (como siempre).
 * Elige entre varios (29/11/2026): el horario que eligió ese día, nunca el turno fijo
 * que tenga anotado (Thianny entró a las 4 PM → PM, no AM): el turno de la empresa con
 * la misma entrada, o el que contiene su entrada. Sin lista de la empresa: AM/PM/Madrugada.
 */
export function turnoDeLaFila(
  f: Pick<FilaTurno, "entrada" | "tipoHorario">,
  catalogo: Array<{ id: string; entrada: string; salida: string }>,
  suyo: string | null | undefined,
): string | null {
  if (!catalogo.length) return jornadaDe(f.entrada);
  const flexible = f.tipoHorario === "opciones" || f.tipoHorario === "libre";
  if (!flexible && suyo && catalogo.some((x) => x.id === suyo)) return suyo;
  if (!f.entrada) return null;
  const e = f.entrada.slice(0, 5);
  return (catalogo.find((x) => x.entrada.slice(0, 5) === e) ?? catalogo.find((x) => horaDentro(e, x)))?.id ?? null;
}

/**
 * EL TURNO CON QUE ARRANCA SHIFT (29/11/2026). Hoy, el que corre ahora; pero si en
 * ese turno no hay nadie y en otros sí, «Todos» (después de medianoche salía
 * «Madrugada» con la página vacía). Otro día: «Todos» (la hora de ahora no dice nada
 * de un día pasado). null = Todos.
 */
export function turnoPorDefecto(esHoy: boolean, actual: string | null | undefined, enActual: number, total: number): string | null {
  if (!esHoy || !actual) return null;
  if (enActual === 0 && total > 0) return null;
  return actual;
}

/** ¿La fila de AYER es la que vale ahora? Llegó, sigue conectado y su turno acabó hace
 *  menos de 3 h (o sigue): 12:22 AM con PM 4 PM – 12 AM. (29/11/2026) */
export function esColaDeAyer(f: Pick<FilaTurno, "llegada" | "turnoInicio" | "turnoFin" | "activoAhora">, ahora: number): boolean {
  return f.llegada != null && f.turnoInicio != null && f.turnoFin != null && f.activoAhora && ahora < f.turnoFin + 3 * 3_600_000;
}

/** PROMEDIO PESADO (29/11/2026): el % de un grupo pesa a cada uno por su tiempo (o
 *  sus capturas revisadas): quien estuvo 32 min no pesa como quien estuvo 8 h.
 *  null si nadie tiene dato o el peso total es 0. */
export function promedioPesado(xs: Array<{ v: number | null; peso: number }>): number | null {
  const con = xs.filter((x) => x.v != null && x.peso > 0);
  const total = con.reduce((s, x) => s + x.peso, 0);
  return total > 0 ? Math.round(con.reduce((s, x) => s + (x.v as number) * x.peso, 0) / total) : null;
}

/** Horas para mostrar (Alvaro: «nunca 2 h 49 min»): «0», «<1», «½» o la hora redonda. */
export function horasRedondas(minutos: number): string {
  if (minutos <= 0) return "0";
  if (minutos < 20) return "<1";
  if (minutos < 45) return "½";
  return String(Math.round(minutos / 60));
}


/** ¿Entra en las cuentas (números de arriba, tarjeta del grupo)? Solo quien registra
 *  horas (29/11/2026: quien no marca entrada sale en gris y no se cuenta). */
export function cuentaEnShift(f: Pick<FilaTurno, "registraHoras">): boolean {
  return f.registraHoras !== false;
}

/** ¿Vino? Marcó entrada en su turno. Quien no registra horas: si se conectó. */
export function vino(f: Pick<FilaTurno, "marco" | "registraHoras" | "llegada">): boolean {
  return f.registraHoras === false ? f.llegada != null : !!f.marco;
}

/** Conectado (Cowork) sin haber marcado entrada: chip ámbar, no cuenta como «vino». */
export function conectadoSinMarcar(f: Pick<FilaTurno, "marco" | "registraHoras" | "llegada">): boolean {
  return f.registraHoras !== false && f.llegada != null && !f.marco;
}

/** Minutos pagados (los de su pestaña Pago); si no se pudieron leer, los trabajados. */
export function minutosPagados(f: Pick<FilaTurno, "pagadoMin" | "activoMin" | "sinCamPantMin" | "graciaMin">): number {
  return f.pagadoMin ?? minutosTrabajados(f);
}

/** Largo del turno en minutos (o null sin turno). */
export function minutosDelTurno(f: Pick<FilaTurno, "turnoInicio" | "turnoFin">): number | null {
  return f.turnoInicio != null && f.turnoFin != null ? Math.round((f.turnoFin - f.turnoInicio) / 60_000) : null;
}

/** ¿Le tocaba ya? Tiene turno, ya empezó y no es su día libre (y registra horas). */
export function leTocaba(f: Pick<FilaTurno, "turnoInicio" | "empiezaLuego" | "diaLibre" | "registraHoras">): boolean {
  return cuentaEnShift(f) && f.turnoInicio != null && !f.empiezaLuego && !f.diaLibre;
}

/**
 * LAS CUENTAS DE UN GRUPO DE FILAS (29/11/2026): las mismas para la fila, el grupo y los
 * números de arriba, así siempre suman igual. Vinieron = marcaron; horas = pagadas
 * sobre las del turno de quienes debían estar.
 */
export function resumenShift(filas: FilaTurno[]): { vinieron: number; conTurno: number; pagadoMin: number; esperadoMin: number } {
  const cuentan = filas.filter(cuentaEnShift);
  const tocan = cuentan.filter(leTocaba);
  return {
    vinieron: tocan.filter(vino).length,
    conTurno: tocan.length,
    pagadoMin: cuentan.reduce((s, f) => s + minutosPagados(f), 0),
    esperadoMin: tocan.reduce((s, f) => s + (minutosDelTurno(f) ?? 0), 0),
  };
}

/** El marcador de la fila (29/11/2026): la parte de su turno pagada, con tope 100 %, y
 *  las horas de más aparte (Andrea Palacio, sáb. 28: turno de 10 a 12, pagadas 2,4 h →
 *  100 % y «+½ h», no «122 %»). Lo de más solo cuenta desde 15 min. */
export function avanceDeFila(pagadoMin: number, turnoMin: number | null): { parte: number; deMasMin: number } | null {
  if (!turnoMin) return null;
  const deMas = pagadoMin - turnoMin;
  return { parte: Math.min(1, Math.max(0, pagadoMin / turnoMin)), deMasMin: deMas >= 15 ? deMas : 0 };
}

/** LAS SALIDAS DEL DÍA, UNA POR RENGLÓN (Alvaro, 29/11/2026: en vez de «Aún no» o «0»,
 *  «12:31 PM – 1:02 PM (31 min)»): en orden, con sus minutos (la abierta, hasta
 *  `ahora`), las primeras `max` y cuántas más quedan. */
export function listaDeSalidas(tramos: TramoComida[] | undefined, ahora: number, max = 4): {
  items: Array<{ inicio: number; fin: number | null; min: number }>; mas: number;
} {
  const xs = [...(tramos ?? [])].sort((a, b) => a.inicio - b.inicio)
    .map((x) => ({ inicio: x.inicio, fin: x.fin, min: Math.max(1, min((x.fin ?? ahora) - x.inicio)) }));
  return { items: xs.slice(0, max), mas: Math.max(0, xs.length - max) };
}

/** LOS NÚMEROS DE LA FICHA SACADOS DE SU FILA DE SHIFT (Alvaro, 29/11/2026: arriba todo
 *  «—» mientras el resumen ya decía «8:07 AM · 3 h»). Hoy la franja de la ficha usa lo
 *  mismo que el resumen: lo conectado, lo que pasó sin pantalla (sin pantalla, sin
 *  cámara, pausas y cortes) y lo que se pasó de comida y baño. */
export function numerosDeLaFila(f: Pick<FilaTurno, "conectadoMin" | "franja" | "comidaDeMas" | "banoMin" | "banoTope">): {
  conectadoMin: number; sinPantallaMin: number; pausasDeMasMin: number;
} {
  const sinPantallaMs = f.franja
    .filter((x) => x.tipo === "sin_pantalla" || x.tipo === "sin_camara" || x.tipo === "pausa" || x.tipo === "corte")
    .reduce((s, x) => s + Math.max(0, x.fin - x.inicio), 0);
  return {
    conectadoMin: f.conectadoMin,
    sinPantallaMin: min(sinPantallaMs),
    pausasDeMasMin: f.comidaDeMas + Math.max(0, f.banoMin - f.banoTope),
  };
}

// ─── LOS NÚMEROS DE ARGOS QUE TAMBIÉN VAN EN EL DASHBOARD (01/12/2026) ────────
// Alvaro: «el Dashboard me decía 2 tarde y Argos 5; eso no puede volver a pasar».
// Shift (TurnoTabla) y la franja del Dashboard cuentan con ESTAS funciones sobre
// las MISMAS filas (useTurnoTabla, el mismo día y la misma caché): el número no
// puede salir distinto en las dos pantallas.

/** No vino (turno terminado) o aún no llega (turno empezado). Sin contar cuentas
 *  sin uso ni a quien tiene el día libre: la tarjeta y la vista dicen lo mismo. */
export const noHaVenido = (f: Pick<FilaTurno, "noVino" | "llegada" | "noLlegaMin" | "inactivo" | "diaLibre">): boolean =>
  (f.noVino || (f.llegada == null && f.noLlegaMin != null)) && !f.inactivo && !f.diaLibre;

// FUERA DE CÁMARA (Alvaro, 07/12/2026: «lo más importante que quiero saber es si
// tuvieron reporte de no estar en la cámara, si la cámara no los vio»). Cuenta todo:
// cámara apagada, nadie al frente, tapada u oscura y cuando se ve solo un pedazo (los
// ratos «sin_camara» y «fuera_de_camara» de Cowork y los avisos de cámara de Argos).
export const AVISOS_DE_CAMARA = new Set(["camara_apagada", "fuera_cuadro"]);
const RATO_DE_CAMARA_MS = 60_000;

export interface FueraDeCamara { veces: number; min: number }

/** Cuántas veces la cámara no lo vio y cuánto sumó; null si ninguna.
 *  Una vez = un rato seguido de un minuto o más, o un aviso de cámara de Argos que
 *  no cae en uno de esos ratos (el aviso y su rato son la misma vez, no dos). */
export function fueraDeCamara(f: Pick<FilaTurno, "franja" | "avisosDet">): FueraDeCamara | null {
  const ratos: Array<{ inicio: number; fin: number }> = [];
  let ms = 0;
  for (const x of [...f.franja].filter((x) => x.tipo === "sin_camara").sort((a, b) => a.inicio - b.inicio)) {
    ms += Math.max(0, x.fin - x.inicio);
    const u = ratos[ratos.length - 1];
    if (u && x.inicio - u.fin < RATO_DE_CAMARA_MS) u.fin = Math.max(u.fin, x.fin); else ratos.push({ inicio: x.inicio, fin: x.fin });
  }
  const largos = ratos.filter((r) => r.fin - r.inicio >= RATO_DE_CAMARA_MS);
  const sueltos = (f.avisosDet ?? []).filter((a) => AVISOS_DE_CAMARA.has(a.tipo)
    && !largos.some((r) => a.at >= r.inicio - RATO_DE_CAMARA_MS && a.at <= r.fin + RATO_DE_CAMARA_MS));
  // El aviso suelto también suma su tiempo (08/12/2026): «no estaba frente a la cámara»
  // 6 min con la cámara prendida no es un rato «sin cámara», pero la cámara no lo vio.
  for (const a of sueltos) if (a.cerradoAt != null) ms += Math.max(0, a.cerradoAt - a.at);
  const veces = largos.length + sueltos.length;
  return veces ? { veces, min: Math.round(ms / 60_000) } : null;
}

/** Con problemas AHORA: conectado sin cámara o sin pantalla, o se le cortó el internet. */
export const conProblemaAhora = (f: Pick<FilaTurno, "situacion">): boolean =>
  f.situacion === "sinCamPant" || f.situacion === "sinInternet";

export interface NumerosArgosHoy { activos: number; problemas: number; noVinieron: number }

/** Activos · Con problemas · No vinieron de hoy, en todos los turnos. Con `soloIds`,
 *  solo esa gente (la de un jefe, igual que Shift con ?gente=mia). */
export function numerosArgosHoy(filas: FilaTurno[], soloIds?: Set<string> | null): NumerosArgosHoy {
  const xs = soloIds ? filas.filter((f) => soloIds.has(f.userId)) : filas;
  return {
    activos: xs.filter((f) => f.activoAhora).length,
    problemas: xs.filter(conProblemaAhora).length,
    noVinieron: xs.filter(noHaVenido).length,
  };
}
