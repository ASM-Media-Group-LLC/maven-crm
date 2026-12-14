import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { enHoras } from "../_shared/duracion.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

// argos-vigia — ATENCIÓN AHORA (Álvaro, 02/11).
//
// El vigía server-side de Argos: cada 2 min (pg_cron, minutos impares) evalúa
// 4 señales por persona y mantiene argos_alertas (una alerta viva por persona y
// tipo; se abre, se actualiza, se cierra sola cuando la causa desaparece):
//   1. fuera_de_lugar  — el último veredicto de la IA dice que el SISTEMA que
//                        usa no es de trabajo (monitor_capturas.fuera_de_lugar).
//   2. sin_senal       — estaba trabajando (capturas en los últimos 60 min) y
//                        dejó de mandar pantallazos hace ≥ 8 min sin pausa abierta.
//   3. pausa_de_mas    — una pausa abierta (baño/break/almuerzo) pasó su límite:
//                        el de la sala (alert_rules.pausas) o el de la empresa.
//   4. cámara/puesto   — faltas de los últimos 5 min en monitor_eventos (cámara
//                        apagada/tapada, se fue, cara incompleta, celular…).
// Al ABRIRSE una alerta se avisa (notifications → push automático) según LA regla
// destinatarios_de_aviso (Alvaro, 12/11/2026): dueño, admins y RR. HH. todo;
// supervisores su equipo; jefes sus equipos a cargo. «Avisar siempre», pero una
// sola vez por alerta,
// no cada 2 min. Solo entra por cron (X-Cron-Token). Huella en argos_diag.
// El aviso abre /hr/en-vivo/<persona>?alerta=<id> (la vista en vivo, 11/11).

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CRON_TOKEN = Deno.env.get("CRON_INTERNAL_TOKEN") ?? "";

const ACTIVO_MIN = 60; // «estaba trabajando»: alguna captura en esta ventana
const SIN_SENAL_MIN = 8; // sin pantallazos hace ≥ esto = sin señal
const IA_VENTANA_MIN = 40; // el veredicto de la IA vale esto (se re-juzga cada ~30 min)
const FALTA_FRESCA_MIN = 5; // una falta de cámara/puesto es «ahora» si tiene ≤ 5 min
const PANTALLA_MIN = 10; // conectado sin PANTALLA hace ≥ esto = no comparte (exigida)

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

function igualesConstante(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

type Tipo =
  | "fuera_de_lugar" | "sin_senal" | "sin_pantalla" | "pausa_de_mas"
  | "camara_apagada" | "camara_tapada" | "se_fue" | "cara_incompleta"
  | "celular" | "distraido" | "no_mira"
  | "comiendo" | "de_espaldas" | "fuera_de_cuadro";

// Texto del aviso (el push no pasa por i18n del navegador): español neutro.
const LABEL: Record<Tipo, string> = {
  fuera_de_lugar: "Fuera de lugar",
  sin_senal: "Sin señal",
  sin_pantalla: "No comparte pantalla",
  pausa_de_mas: "Pausa de más",
  camara_apagada: "Cámara apagada",
  camara_tapada: "Cámara tapada",
  se_fue: "Fuera del puesto",
  cara_incompleta: "Cara incompleta",
  celular: "En el celular",
  distraido: "Distraído",
  no_mira: "No mira la pantalla",
  comiendo: "Tomando algo o comiendo",
  de_espaldas: "De espaldas a la cámara",
  fuera_de_cuadro: "Fuera del cuadro de la cámara",
};
// LOS 4 NIVELES (Alvaro, 01/12/2026, preguntas y respuestas):
//   1 Leve  — solo queda anotado.            · tomando algo o comiendo
//   2 Medio — se le avisa a la persona.      · de espaldas, distraído, no mira
//   3 Alto  — a la persona y a su jefe.      · fuera del cuadro, cara cortada, celular,
//                                              sin compartir pantalla, pausa de más, sin pantallazos
//   4 Grave — a los dos + RR. HH. (caso).    · prendida y no aparece, fuera de lugar,
//                                              cámara apagada, cámara tapada
// Lo mismo 3 veces en el turno sube un nivel (Grave no sube más).
const LEVE = 1, MEDIO = 2, ALTO = 3, GRAVE = 4;
const GRAVEDAD: Record<Tipo, number> = {
  comiendo: LEVE,
  de_espaldas: MEDIO, distraido: MEDIO, no_mira: MEDIO,
  fuera_de_cuadro: ALTO, cara_incompleta: ALTO, celular: ALTO, sin_pantalla: ALTO, pausa_de_mas: ALTO, sin_senal: ALTO,
  se_fue: GRAVE, fuera_de_lugar: GRAVE, camara_apagada: GRAVE, camara_tapada: GRAVE,
};
const NOMBRE_NIVEL: Record<number, string> = { 1: "Leve", 2: "Medio", 3: "Alto", 4: "Grave" };
// CÁMARA: SOLO 4 COSAS CUENTAN (Alvaro, 06/12/2026): no hay nadie en el puesto,
// cámara tapada o negra, muy oscuro, se ve solo una parte (+ cámara apagada).
// Celular, distraído, no mira, comiendo/tomando agua y de espaldas YA NO CUENTAN:
// la IA marcaba cosas sin sentido (ojos cerrados, un vaso de agua). Quedan en el
// tipo por las filas viejas, pero no abren ni mantienen alertas.
const FALTAS: Tipo[] = ["camara_apagada", "camara_tapada", "se_fue", "cara_incompleta", "fuera_de_cuadro"];
// AVISO «ARGOS SE DETUVO» (Alvaro, 06/12/2026): del 03 al 06/12 Argos dejó de
// revisar (sin saldo) y nadie se enteró. Si hay gente mandando pantallazos y en
// DETENIDO_MIN ninguno quedó revisado, avisa al teléfono con la causa a quien
// tenga Argos en su Posición (N:argos.presencia) y a los dueños. Uno cada
// DETENIDO_REPITE_MIN mientras siga parado.
const DETENIDO_MIN = 15;
const DETENIDO_REPITE_MIN = 180;
const PAUSA_LABEL: Record<string, string> = { bano: "Baño", break: "Break", almuerzo: "Almuerzo" };

interface Deseada {
  user_id: string;
  tipo: Tipo;
  gravedad: number;
  detalle: string;
  captura_path: string | null;
}

interface Captura { user_id: string; tipo: string; path: string | null; created_at: string; veredicto: string | null; fuera_de_lugar: boolean | null; origen?: string | null; }
// Pausas (01/12/2026): una sola fuente para las dos tablas de pausa (Cowork y la del
// menú) con su vencimiento según empresa → Posición → persona (pausas_abiertas).
interface Pausa { user_id: string; kind: string; inicio: string; limite_min: number; vence_at: string; abrir_caso: boolean; }
interface Evento { user_id: string; tipo: string; created_at: string; detalle: string | null; captura_path: string | null; }
interface Abierta { id: string; user_id: string; tipo: string; gravedad: number; detalle: string | null; captura_path: string | null; }

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ ok: false, error: "method" }, 405);

  // Solo el cron.
  const tokenCron = req.headers.get("X-Cron-Token") ?? "";
  if (!tokenCron || !igualesConstante(tokenCron, CRON_TOKEN)) return json({ ok: false, error: "no-auth" }, 401);

  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const ronda = crypto.randomUUID().slice(0, 8);
  const diag = async (paso: string, detalle: Record<string, unknown> = {}) => {
    await admin.from("argos_diag").insert({ ronda, paso: `vigia_${paso}`, detalle }).then(() => {}, () => {});
  };

  // Monitor apagado → no se abre nada nuevo (lo abierto se deja como está).
  const { data: cfg } = await admin.from("monitor_config").select("activo").eq("id", 1).maybeSingle();
  if (cfg && cfg.activo === false) { await diag("apagado"); return json({ ok: true, skip: "off" }); }

  const ahora = Date.now();
  const iso = (minAtras: number) => new Date(ahora - minAtras * 60_000).toISOString();

  // 1) Todo lo que hace falta, en paralelo.
  const [capRes, pausasRes, eventosRes, abiertasRes, duenosRes] = await Promise.all([
    admin.from("monitor_capturas").select("user_id, tipo, path, created_at, veredicto, fuera_de_lugar, origen")
      .gte("created_at", iso(ACTIVO_MIN)).order("created_at", { ascending: false }).limit(8000),
    admin.rpc("pausas_abiertas"),
    admin.from("monitor_eventos").select("user_id, tipo, created_at, detalle, captura_path")
      .gte("created_at", iso(FALTA_FRESCA_MIN)).neq("estado", "descartado").order("created_at", { ascending: false }).limit(1000),
    admin.from("argos_alertas").select("id, user_id, tipo, gravedad, detalle, captura_path").is("cerrada_at", null).limit(2000),
    admin.from("tenant_owners").select("tenant_id, user_id"),
  ]);
  const errCarga = [capRes.error, eventosRes.error, abiertasRes.error, duenosRes.error].find(Boolean);
  if (errCarga) { await diag("carga_error", { error: errCarga.message }); return json({ ok: false, error: "carga", detalle: errCarga.message }, 500); }

  const capturas = (capRes.data ?? []) as Captura[];
  // Si las pausas no cargan, Argos sigue (como antes de que existieran) y queda anotado.
  if (pausasRes.error) await diag("pausas_error", { error: pausasRes.error.message });
  const pausas = (pausasRes.data ?? []) as Pausa[];
  const eventos = (eventosRes.data ?? []) as Evento[];
  const abiertas = (abiertasRes.data ?? []) as Abierta[];
  const duenos = (duenosRes.data ?? []) as Array<{ tenant_id: string; user_id: string }>;
  const esDueno = new Set(duenos.map((d) => d.user_id));
  // RR. HH. recibe copia de cada alerta, igual que el dueño (Alvaro, 11/11/2026).
  // Si la lista no carga, se avisa igual al dueño y queda anotado: una copia que
  // falta no frena la alerta.
  const rrhhRes = await admin.rpc("equipo_rrhh");
  if (rrhhRes.error) await diag("rrhh_error", { error: rrhhRes.error.message });
  const rrhh = (rrhhRes.data ?? []) as Array<{ tenant_id: string; user_id: string }>;


  // 2) Las alertas que DEBERÍAN estar vivas ahora.
  const deseadas = new Map<string, Deseada>();
  const poner = (d: Deseada) => { if (!esDueno.has(d.user_id)) deseadas.set(`${d.user_id}|${d.tipo}`, d); };

  // 2a/2b. Por persona, desde las capturas (ya vienen de más nueva a más vieja).
  const ultimaPor = new Map<string, Captura>(); // última captura (cualquier tipo)
  const ultimaPantallaPor = new Map<string, Captura>();
  const ultimaJuzgadaPor = new Map<string, Captura>();
  for (const c of capturas) {
    // Los pantallazos sueltos de la app (fuera de Cowork, uno cada 10 min, 09/12/2026)
    // no cuentan para «Sin señal» ni «No comparte pantalla»: esas son de Cowork.
    // La IA sí los juzga (fuera de lugar), como a todos.
    if (c.origen !== "escritorio") {
      if (!ultimaPor.has(c.user_id)) ultimaPor.set(c.user_id, c);
      if (c.tipo === "pantalla" && !ultimaPantallaPor.has(c.user_id)) ultimaPantallaPor.set(c.user_id, c);
    }
    if (c.veredicto != null && !ultimaJuzgadaPor.has(c.user_id)) ultimaJuzgadaPor.set(c.user_id, c);
  }
  const enPausa = new Set(pausas.map((p) => p.user_id));
  for (const [userId, ult] of ultimaPor) {
    const hace = Math.round((ahora - Date.parse(ult.created_at)) / 60_000);
    if (hace >= SIN_SENAL_MIN && !enPausa.has(userId)) {
      poner({ user_id: userId, tipo: "sin_senal", gravedad: GRAVEDAD.sin_senal, detalle: `Sin pantallazos hace ${enHoras(hace)}`, captura_path: ultimaPantallaPor.get(userId)?.path ?? null });
    }
    // PANTALLA EXIGIDA (Alvaro): conectado (señal fresca) pero sin compartir
    // pantalla hace ≥ PANTALLA_MIN y sin pausa abierta → alerta + aviso a la persona.
    const p = ultimaPantallaPor.get(userId);
    const haceP = p ? Math.round((ahora - Date.parse(p.created_at)) / 60_000) : Infinity;
    if (hace < SIN_SENAL_MIN && haceP >= PANTALLA_MIN && !enPausa.has(userId)) {
      poner({
        user_id: userId,
        tipo: "sin_pantalla",
        gravedad: GRAVEDAD.sin_pantalla,
        detalle: p ? `Conectado sin compartir pantalla hace ${enHoras(haceP)}` : "Conectado sin compartir pantalla",
        captura_path: p?.path ?? null,
      });
    }
  }
  // Fuera de lugar: con cualquier pantallazo juzgado (de Cowork o de la app).
  for (const [userId, j] of ultimaJuzgadaPor) {
    if (j.fuera_de_lugar === true && !enPausa.has(userId) && ahora - Date.parse(j.created_at) <= IA_VENTANA_MIN * 60_000) {
      poner({ user_id: userId, tipo: "fuera_de_lugar", gravedad: GRAVEDAD.fuera_de_lugar, detalle: j.veredicto ?? LABEL.fuera_de_lugar, captura_path: j.path });
    }
  }

  // 2c. Pausas que pasaron su tiempo (el del día, según empresa → Posición → persona).
  //     Dentro de su tiempo, Argos no dice nada; si la empresa no quiere caso, tampoco.
  for (const p of pausas) {
    const vence = Date.parse(p.vence_at);
    if (!p.abrir_caso || !(ahora > vence)) continue;
    const demas = Math.round((ahora - vence) / 60_000);
    poner({
      user_id: p.user_id,
      tipo: "pausa_de_mas",
      gravedad: demas > Math.max(10, p.limite_min) ? GRAVE : GRAVEDAD.pausa_de_mas,
      detalle: `${PAUSA_LABEL[p.kind] ?? "Pausa"}: ${enHoras(demas)} de más (le tocaban ${enHoras(p.limite_min)} en el día)`,
      captura_path: ultimaPantallaPor.get(p.user_id)?.path ?? null,
    });
  }

  // 2d. Faltas de cámara/puesto de los últimos minutos (la más reciente por persona y tipo).
  // CÁMARA APAGADA CON GRACIA (Alvaro, 01/12/2026): mientras le queden minutos de
  // gracia sin cámara, Argos solo le recuerda A LA PERSONA cada 2 min (esta ronda);
  // pasada la gracia, alerta Grave al instante. Sin gracia configurada: estricto.
  const conCamaraApagada = [...new Set(eventos.filter((e) => e.tipo === "camara_apagada" && !enPausa.has(e.user_id)).map((e) => e.user_id))];
  const enGraciaDeCamara = new Set<string>();
  const hoyBogota = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date(ahora));
  for (const uid of conCamaraApagada) {
    const aplica = await admin.rpc("argos_gracia_aplica", { _uid: uid });
    if (aplica.error || aplica.data !== true) continue;
    const calc = await admin.rpc("argos_gracia_calculo", { _uid: uid, _turno: hoyBogota });
    const fila = ((calc.data ?? []) as Array<{ extra_camara_min: number | null; gracia_camara_min: number | null; sin_camara_seg: number | null }>)[0];
    if (calc.error || !fila) continue;
    if ((fila.extra_camara_min ?? 0) > 0) continue; // ya se pasó: estricto
    enGraciaDeCamara.add(uid);
    const quedan = Math.max(0, Math.round((fila.gracia_camara_min ?? 0) - (fila.sin_camara_seg ?? 0) / 60));
    await admin.from("notifications").insert({
      user_id: uid,
      type: "argos_camara_gracia",
      title: "Argos: prende tu cámara",
      message: quedan > 0
        ? `Tienes la cámara apagada. Te quedan ${enHoras(quedan)} de gracia hoy; después cuenta como falta grave.`
        : "Tienes la cámara apagada y se te acaba la gracia de hoy: préndela ya.",
      module_origin: "HR",
      priority: "high",
      status: "new",
      visibility_scope: "personal",
      deep_link_url: "/cowork",
    }).then(() => {}, () => {});
  }
  for (const e of eventos) {
    if (!FALTAS.includes(e.tipo as Tipo) || enPausa.has(e.user_id)) continue;
    if (e.tipo === "camara_apagada" && enGraciaDeCamara.has(e.user_id)) continue;
    const k = `${e.user_id}|${e.tipo}`;
    if (deseadas.has(k)) continue;
    poner({ user_id: e.user_id, tipo: e.tipo as Tipo, gravedad: GRAVEDAD[e.tipo as Tipo], detalle: e.detalle ?? LABEL[e.tipo as Tipo], captura_path: e.captura_path ?? ultimaPantallaPor.get(e.user_id)?.path ?? null });
  }

  // 3) Conciliar con lo que está abierto: abrir, actualizar, cerrar.
  const abiertaPor = new Map(abiertas.map((a) => [`${a.user_id}|${a.tipo}`, a]));
  const nuevas: Deseada[] = [];
  const actualizar: Array<{ id: string; d: Deseada }> = [];
  for (const [k, d] of deseadas) {
    const a = abiertaPor.get(k);
    if (!a) nuevas.push(d);
    else if (a.detalle !== d.detalle || a.gravedad !== d.gravedad || a.captura_path !== d.captura_path) actualizar.push({ id: a.id, d });
  }
  const cerrar = abiertas.filter((a) => !deseadas.has(`${a.user_id}|${a.tipo}`)).map((a) => a.id);

  // Empresa de cada persona (para la alerta y para saber a qué dueños avisar).
  const usuarios = [...new Set(nuevas.map((n) => n.user_id))];
  const tenantDe = new Map<string, string>();
  const nombreDe = new Map<string, string>();
  if (usuarios.length) {
    const [{ data: miembros }, { data: perfiles }] = await Promise.all([
      admin.from("tenant_members").select("user_id, tenant_id").in("user_id", usuarios),
      admin.from("profiles").select("id, full_name").in("id", usuarios),
    ]);
    for (const m of (miembros ?? []) as Array<{ user_id: string; tenant_id: string }>) if (!tenantDe.has(m.user_id)) tenantDe.set(m.user_id, m.tenant_id);
    for (const p of (perfiles ?? []) as Array<{ id: string; full_name: string | null }>) nombreDe.set(p.id, p.full_name?.trim() || "Alguien");
  }

  const ahoraISO = new Date(ahora).toISOString();
  let abiertasN = 0, actualizadasN = 0, cerradasN = 0, avisosN = 0;
  const errores: string[] = [];

  if (cerrar.length) {
    const { error } = await admin.from("argos_alertas").update({ cerrada_at: ahoraISO, actualizada_at: ahoraISO }).in("id", cerrar);
    if (error) errores.push(`cerrar: ${error.message}`); else cerradasN = cerrar.length;
  }
  for (const { id, d } of actualizar) {
    const { error } = await admin.from("argos_alertas").update({ detalle: d.detalle, gravedad: d.gravedad, captura_path: d.captura_path, actualizada_at: ahoraISO }).eq("id", id);
    if (error) errores.push(`actualizar: ${error.message}`); else actualizadasN++;
  }

  // LA 3.ª VEZ SUBE UN NIVEL (Alvaro, 01/12/2026): si hoy ya se le abrió 2 veces la
  // misma cosa, esta entra un nivel más arriba (Grave no sube más).
  if (nuevas.length) {
    const inicioDia = new Date(`${hoyBogota}T05:00:00Z`).toISOString(); // 00:00 en Bogotá
    const { data: deHoy } = await admin.from("argos_alertas").select("user_id, tipo")
      .gte("abierta_at", inicioDia).in("user_id", [...new Set(nuevas.map((n) => n.user_id))]).limit(5000);
    const veces = new Map<string, number>();
    for (const r of (deHoy ?? []) as Array<{ user_id: string; tipo: string }>) veces.set(`${r.user_id}|${r.tipo}`, (veces.get(`${r.user_id}|${r.tipo}`) ?? 0) + 1);
    for (const d of nuevas) {
      const n = veces.get(`${d.user_id}|${d.tipo}`) ?? 0;
      if (n >= 2 && d.gravedad < GRAVE) { d.gravedad += 1; d.detalle = `${d.detalle} · ${n + 1}.ª vez hoy`; }
    }
  }

  // 4) Abrir las nuevas y avisar según el nivel (una vez por alerta).
  for (const d of nuevas) {
    const tenantId = tenantDe.get(d.user_id) ?? null;
    const { data: fila, error } = await admin
      .from("argos_alertas")
      .insert({ tenant_id: tenantId, user_id: d.user_id, tipo: d.tipo, gravedad: d.gravedad, detalle: d.detalle, captura_path: d.captura_path })
      .select("id")
      .single();
    if (error || !fila) { errores.push(`abrir: ${error?.message ?? "sin-fila"}`); continue; }
    abiertasN++;

    // A QUIÉN, SEGÚN EL NIVEL (Alvaro, 01/12/2026): Leve solo se anota; Medio, la
    // persona; Alto, la persona y su jefe directo; Grave, además todos los que la
    // regla destinatarios_de_aviso pone (dueño, admins, RR. HH.) y entra al caso del día.
    if (d.gravedad <= LEVE) continue;
    let destinatarios: string[] = [];
    if (d.gravedad >= ALTO) {
      // Jefes EN TURNO (si ninguno, todos) y, sin jefe directo, RR. HH. (Alvaro,
      // 08/12/2026). Si la regla nueva aún no está en la base, la de antes.
      let jefes = await admin.rpc("jefes_que_avisar", { _target: d.user_id });
      if (jefes.error) jefes = await admin.rpc("jefes_directos", { _target: d.user_id });
      if (jefes.error) await diag("jefes_error", { error: jefes.error.message });
      destinatarios = ((jefes.data ?? []) as Array<{ user_id: string }>).map((x) => x.user_id);
    }
    if (d.gravedad >= GRAVE) {
      const regla = await admin.rpc("destinatarios_de_aviso", { _target: d.user_id });
      if (regla.error) await diag("destinatarios_error", { error: regla.error.message });
      destinatarios = destinatarios.concat(regla.error
        ? [...duenos, ...rrhh].filter((o) => !tenantId || o.tenant_id === tenantId).map((o) => o.user_id)
        : ((regla.data ?? []) as Array<{ user_id: string }>).map((x) => x.user_id));
    }
    destinatarios = destinatarios.filter((u) => u && u !== d.user_id);
    // La persona se entera desde Medio, con su nivel.
    await admin.from("notifications").insert({
      user_id: d.user_id,
      type: "argos_para_ti",
      title: `Argos · ${NOMBRE_NIVEL[d.gravedad]}: ${LABEL[d.tipo]}`,
      message: d.detalle,
      reference_id: fila.id,
      reference_type: "argos_alerta",
      module_origin: "HR",
      priority: d.gravedad >= ALTO ? "high" : "medium",
      status: "new",
      visibility_scope: "personal",
      deep_link_url: "/cowork",
    }).then(() => { avisosN++; }, (e: unknown) => errores.push(`avisar-persona: ${(e as Error)?.message}`));
    if (destinatarios.length === 0) continue;
    const nombre = nombreDe.get(d.user_id) ?? "Alguien";
    const filas = [...new Set(destinatarios)].map((uid) => ({
      user_id: uid,
      type: "argos_alerta",
      title: `Argos · ${NOMBRE_NIVEL[d.gravedad]}: ${nombre} · ${LABEL[d.tipo]}`,
      message: d.detalle,
      reference_id: fila.id,
      reference_type: "argos_alerta",
      module_origin: "HR",
      priority: d.gravedad >= GRAVE ? "high" : "medium",
      status: "new",
      visibility_scope: "personal",
      // Tocar el aviso abre la VISTA EN VIVO de la persona con ESTA alerta arriba
      // (Alvaro, 11/11): qué vio Argos, desde cuándo, y su pantalla y cámara ahora
      // — no el expediente con fotos. Si la alerta ya cerró, ahí mismo sale el
      // video de esos minutos.
      deep_link_url: `/hr/en-vivo/${d.user_id}?alerta=${fila.id}`,
      // Sin required_permission: a quién le llega ya lo decidió la regla; con el
      // permiso de HR, la campana se lo escondía a supervisores y jefes.
    }));
    const { error: nErr } = await admin.from("notifications").insert(filas);
    if (nErr) { errores.push(`avisar: ${nErr.message}`); continue; }
    avisosN += filas.length;
    await admin.from("argos_alertas").update({ notificada_at: ahoraISO }).eq("id", fila.id);

  }

  // 5) ¿Argos dejó de revisar? (ver DETENIDO_MIN arriba)
  try {
    const recientes = capturas.filter((c) => c.tipo === "pantalla" && Date.parse(c.created_at) >= ahora - DETENIDO_MIN * 60_000);
    const mandando = new Set(recientes.map((c) => c.user_id));
    const revisadas = recientes.filter((c) => c.veredicto != null).length;
    // Hace falta que llegue algo desde hace rato: lo de los últimos 5 min puede estar en fila.
    const viejas = recientes.filter((c) => Date.parse(c.created_at) <= ahora - 5 * 60_000).length;
    if (mandando.size > 0 && viejas > 0 && revisadas === 0) {
      const { data: yaAvisado } = await admin.from("argos_diag").select("at").eq("paso", "vigia_detenido_aviso")
        .gte("at", iso(DETENIDO_REPITE_MIN)).limit(1);
      if (!yaAvisado || yaAvisado.length === 0) {
        const causa = await causaDeLaParada(admin, iso(DETENIDO_MIN + 15));
        const con = await admin.rpc("con_funcion", { _clave: "N:argos.presencia", _sin_dueno: false });
        if (con.error) await diag("detenido_destinatarios_error", { error: con.error.message });
        const quienes = [...new Set([
          ...((con.data ?? []) as Array<{ user_id: string }>).map((x) => x.user_id),
          ...duenos.map((d) => d.user_id),
        ])].filter(Boolean);
        const filas = quienes.map((uid) => ({
          user_id: uid,
          type: "argos_detenido",
          title: "Argos dejó de revisar",
          message: `Hace ${DETENIDO_MIN} min que no revisa nada y hay ${mandando.size} ${mandando.size === 1 ? "persona" : "personas"} en turno. Causa: ${causa}`,
          module_origin: "HR",
          priority: "high",
          status: "new",
          visibility_scope: "personal",
          deep_link_url: "/hr/monitor-ia",
        }));
        if (filas.length) {
          const { error: dErr } = await admin.from("notifications").insert(filas);
          if (dErr) errores.push(`avisar-detenido: ${dErr.message}`); else avisosN += filas.length;
        }
        await diag("detenido_aviso", { personas: mandando.size, causa, avisados: filas.length });
      }
    }
  } catch (e) {
    errores.push(`detenido: ${(e as Error)?.message}`);
  }

  // 6) ¿El gasto de IA del día pasó del aviso? (Alvaro, 08/12/2026: «$1, pero se
  // puede pasar»). Un aviso al día; Argos sigue revisando y solo frena en el tope.
  try {
    const [{ data: cfgG }, { data: gasto }] = await Promise.all([
      admin.from("monitor_config").select("argos_aviso_dia_usd, argos_tope_dia_usd").eq("id", 1).maybeSingle(),
      admin.rpc("argos_gasto_hoy"),
    ]);
    const aviso = Number((cfgG as Record<string, unknown> | null)?.argos_aviso_dia_usd);
    const tope = Number((cfgG as Record<string, unknown> | null)?.argos_tope_dia_usd);
    const usd = Number((gasto as Record<string, unknown> | null)?.usd);
    if (debeAvisarGasto(usd, aviso)) {
      const { data: yaHoy } = await admin.from("argos_diag").select("at").eq("paso", "vigia_gasto_aviso")
        .gte("at", inicioDelDiaBogota(ahora)).limit(1);
      if (!yaHoy || yaHoy.length === 0) {
        const con = await admin.rpc("con_funcion", { _clave: "N:argos.presencia", _sin_dueno: false });
        const quienes = [...new Set([
          ...((con.data ?? []) as Array<{ user_id: string }>).map((x) => x.user_id),
          ...duenos.map((d) => d.user_id),
        ])].filter(Boolean);
        const filas = quienes.map((uid) => ({
          user_id: uid,
          type: "argos_gasto",
          title: `Argos pasó de $${dolares(aviso)} hoy`,
          message: Number.isFinite(tope) && tope > aviso
            ? `Sigue revisando normal. Solo se detiene si llega a $${dolares(tope)} en el día.`
            : "Sigue revisando normal.",
          module_origin: "HR",
          priority: "high",
          status: "new",
          visibility_scope: "personal",
          deep_link_url: "/hr/monitor-ia",
        }));
        if (filas.length) {
          const { error: gErr } = await admin.from("notifications").insert(filas);
          if (gErr) errores.push(`avisar-gasto: ${gErr.message}`); else avisosN += filas.length;
        }
        await diag("gasto_aviso", { usd, aviso, tope, avisados: filas.length });
      }
    }
  } catch (e) {
    errores.push(`gasto: ${(e as Error)?.message}`);
  }

  await diag("fin", { personas_vistas: ultimaPor.size, deseadas: deseadas.size, abiertas: abiertasN, actualizadas: actualizadasN, cerradas: cerradasN, avisos: avisosN, errores: errores.slice(0, 5) });
  return json({ ok: true, abiertas: abiertasN, actualizadas: actualizadasN, cerradas: cerradasN, avisos: avisosN, errores: errores.slice(0, 5) });
});

/** ¿El gasto de hoy ya pasó del aviso? Sin aviso configurado (o en 0) no se avisa. */
function debeAvisarGasto(usd: number, aviso: number): boolean {
  return Number.isFinite(usd) && Number.isFinite(aviso) && aviso > 0 && usd >= aviso;
}

/** Medianoche de hoy en Bogotá (UTC−5, sin horario de verano), como argos_gasto_hoy. */
function inicioDelDiaBogota(ahoraMs: number): string {
  const local = new Date(ahoraMs - 5 * 3_600_000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) + 5 * 3_600_000).toISOString();
}

/** «1», «1,50»: plata en palabras de la gente. */
function dolares(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(".", ",");
}

/** En palabras simples, por qué Argos no está revisando (mira lo que dejó anotado argos-mirar). */
// deno-lint-ignore no-explicit-any
async function causaDeLaParada(admin: any, desde: string): Promise<string> {
  const { data } = await admin.from("argos_diag").select("paso, detalle, at")
    .in("paso", ["fin", "vision_error", "embudo"]).gte("at", desde).order("at", { ascending: false }).limit(30);
  const filas = (data ?? []) as Array<{ paso: string; detalle: Record<string, unknown> | null }>;
  if (filas.length === 0) return "el revisor no está corriendo (no hay rondas en la última media hora).";
  const fin = filas.find((f) => f.paso === "fin");
  if (fin && Number(fin.detalle?.sin_juzgar_tope ?? 0) > 0) return "llegó al tope de gasto del día.";
  const embudo = filas.find((f) => f.paso === "embudo");
  if (embudo && embudo.detalle?.activo === false) return "Argos está apagado en la configuración.";
  const err = filas.find((f) => f.paso === "vision_error");
  if (err) {
    // Gemini es el proveedor de verdad; los de respaldo siempre fallan (sin clave) y confunden.
    const fallas = (err.detalle?.fallas ?? {}) as Record<string, unknown>;
    const t = String(fallas.gemini ?? JSON.stringify(err.detalle ?? {})).toLowerCase();
    if (/402|credit|billing|prepay|balance|saldo/.test(t)) return "se acabó el saldo de Google AI Studio. Hay que recargar.";
    if (/429|quota|rate/.test(t)) return "Google está limitando las consultas (cuota).";
    if (/401|403|api key|permission/.test(t)) return "la clave de la IA no funciona.";
    if (/503|unavailable|overloaded|high demand/.test(t)) return "la IA de Google está saturada; suele pasar solo.";
    return "la IA está dando error.";
  }
  return "no se sabe todavía; revisar Argos.";
}
