import { useState, useCallback, useEffect, useRef } from "react";
import { supabase, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, fetchConSesion } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { estadoTrasRechazo, ID_AVISO_SESION } from "@/lib/estadoSesionCowork";
import { traducir } from "@/lib/i18n";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { idDePestana } from "@/lib/idDePestana";
import type { ReglasCowork } from "@/lib/coworkReglas";
import { manosDesde } from "@/lib/manoVigente";
import { verComoActual } from "@/lib/verComoPersona";
import { useCanalQueRevive } from "@/hooks/useCanalQueRevive";
import {
  TABLAS_COWORK, tablaQueSeRelee, esperaAlAzar, aplicarCambio, masNuevoPrimero,
  perfilesQueFaltan, guardarPerfiles, perfilesGuardados,
  COWORK_RELECTURA_MIN_MS, COWORK_RELECTURA_MAX_MS,
  type TablaCowork, type PerfilCorto,
} from "@/lib/muchaGente";

// La fila de cowork_sessions tal como la lee el hook (select *). Mínima a
// propósito: solo lo que Cowork consume. `alert_rules` todavía no está en los
// tipos generados de Supabase, por eso es opcional y `unknown`: quien la use
// la pasa por normalizarReglas, que tolera cualquier cosa (null = estándar).
export interface CoworkSessionRow {
  id: string;
  name: string;
  description: string | null;
  status: string;
  host_hub_livekit_room: string | null;
  created_by: string;
  created_at: string;
  ended_at: string | null;
  updated_at: string;
  /** Reglas de alerta propias de la sesión. null/ausente = estándar. */
  alert_rules?: unknown;
  /** Quién guardó las reglas por última vez. null = nadie las tocó (o volvió al estándar). */
  alert_rules_updated_by?: string | null;
  /** Cuándo. Aparte de `updated_at`, que también se mueve al renombrar la sesión. */
  alert_rules_updated_at?: string | null;
  /** Quién la finalizó (auth user id). Lo escribe la edge en endSession. */
  ended_by?: string | null;
  /** Hasta cuándo vale el enlace de host. null = nunca emitido. */
  host_code_expires_at?: string | null;
}

/** Una sesión finalizada hace poco en la que estuve, con quién la finalizó. */
export interface SesionFinalizada {
  id: string;
  name: string;
  endedAt: string;
  endedBy: string | null;
  endedByName: string | null;
  createdBy: string | null;
  createdByName: string | null;
  members: number;
}

export interface CoworkRoom {
  id: string;
  session_id: string;
  name: string;
  livekit_room_name: string;
  sort_order: number;
  preview_mode?: "video" | "avatars";
  // Código corto que el coordinador comparte para entrar a ESTA sala. Solo lo
  // ve quien puede leer la fila (el host); el participante lo recibe por fuera.
  join_code?: string;
}

// Fila de la lista de admin: sesión activa ajena o propia, con ocupación en
// vivo (online=null cuando LiveKit no contestó — se dibuja "–", no "0").
export interface AdminSessionRow {
  id: string;
  name: string;
  description: string | null;
  members: number;
  created_at: string;
  host_name: string | null;
  my_role: string | null;
  online: number | null;
  // Conectados al Supervisor Hub (null = LiveKit no contestó o no hay hub).
  hubOnline: number | null;
  // `gente` = nombres ASIGNADOS a la sala (DB, is_active): dice quién trabaja
  // dónde aunque tenga la pestaña cerrada; el punto/conteo `online` sigue
  // siendo la verdad en vivo de LiveKit. Opcional: una edge vieja no lo manda.
  // `adentro` = quién está conectado AHORA en la sala según LiveKit (sin los que
  // miran escondidos). null = LiveKit no contestó; ausente = edge vieja.
  rooms: Array<{ id: string; name: string; online: number | null; gente?: string[]; adentro?: Array<{ id: string; nombre: string }> | null }>;
  // Admins mirando esta sesión DE INCÓGNITO ahora (latido fresco). Solo lo ven
  // otros admins: el dato sale de adminListSessions, que exige rol admin.
  incognito: string[];
}

export interface CoworkMembership {
  id: string;
  session_id: string;
  user_id: string;
  role: "host" | "participant";
  joined_at: string;
}

export interface CoworkAssignment {
  id: string;
  session_id: string;
  user_id: string;
  room_id: string;
  is_active: boolean;
  assigned_at: string;
  /** Quién la creó: la propia persona (eligió sala) o el anfitrión que la movió. */
  assigned_by?: string | null;
}

/** Meet grupal (Jhon, 10/09/2026): el supervisor se lleva a la gente de una o
 *  varias salas a una sala temporal. Abierto mientras `ended_at` es null. */
export interface CoworkMeetParticipant {
  id: string;
  meet_id: string;
  session_id: string;
  user_id: string;
  /** De qué sala vino (para volver y para el reporte). */
  room_id: string | null;
  joined_at: string;
  left_at: string | null;
  left_reason: "volvio" | "meet_terminado" | "barrido" | null;
}
export interface CoworkMeet {
  id: string;
  session_id: string;
  created_by: string;
  livekit_room_name: string;
  title: string;
  started_at: string;
  ended_at: string | null;
  end_reason: string | null;
  participantes: CoworkMeetParticipant[];
}

export interface HostRequest {
  id: string;
  session_id: string;
  room_id: string;
  user_id: string;
  message: string | null;
  status: "open" | "acknowledged" | "resolved";
  oneone_livekit_room?: string;
  created_at: string;
}

export interface ScreenShareRequest {
  id: string;
  session_id: string;
  room_id: string;
  user_id: string;
  status: "pending" | "approved" | "denied" | "expired";
  created_at: string;
}

// La sesión vencida (19/11/2026): Cowork llamaba con `fetch` a mano y se saltaba
// la renovación de la sesión; con el token vencido todo volvía «Unauthorized»,
// el latido no llegaba y Argos la daba por fuera de Cowork estando adentro. Ahora
// va por fetchConSesion (renueva y repite una vez) y, si ni así entra, se le dice
// a la persona que vuelva a entrar en vez de dejarla fallando en silencio.
async function avisarSesionVencida(anterior?: string) {
  const lectura = await supabase.auth.getSession().catch(() => null);
  if (!lectura) return;
  const estado = estadoTrasRechazo(anterior, lectura);
  if (estado === "cambio-de-sesion") return;
  if (estado === "sin-confirmar") {
    toast.warning(traducir("cowork.sesionVencida.comprobar"), { id: ID_AVISO_SESION, duration: 6500 });
    return;
  }
  // AuthProvider ya dirige al login al perder la sesión. Nunca cerrar sesiones
  // desde este aviso, ni siquiera la local si la persona ya volvió a entrar.
  if (window.location.pathname === "/login") return;
  toast.error(traducir("cowork.sesionVencida.titulo"), {
    id: ID_AVISO_SESION,
    description: traducir("cowork.sesionVencida.desc"),
    duration: 12000,
  });
}

async function invokeCowork(action: string, payload: Record<string, unknown>) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) {
    void avisarSesionVencida();
    throw new Error(traducir("cowork.sesionVencida.comprobar"));
  }
  const res = await fetchConSesion(
    `${SUPABASE_URL}/functions/v1/cowork-session`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${session?.access_token}`,
      },
      body: JSON.stringify({ action, ...payload }),
    }
  );
  // Un 5xx del gateway o un corte de red dejan el cuerpo vacío: res.json() a
  // secas revienta con "Unexpected end of JSON input" y ese texto crudo
  // acababa pintado en la pantalla del Hub. Cuerpo ilegible = fallo del
  // servidor, con el status como pista.
  let json = null;
  try { json = await res.json(); } catch { json = null; }
  if (res.status === 401) void avisarSesionVencida(session.access_token);
  else if (res.ok) toast.dismiss(ID_AVISO_SESION);
  if (!res.ok || json === null) {
    throw Object.assign(new Error(json?.error || `cowork-session: ${res.status}`), { status: res.status });
  }
  return json;
}

/** Cuántas tablas distintas se releen (los participantes vienen dentro del meet). */
const TABLAS_DISTINTAS = new Set(TABLAS_COWORK.map(tablaQueSeRelee)).size;

export function useCoworkSession(sessionId: string | null) {
  const [session, setSession] = useState<CoworkSessionRow | null>(null);
  const [rooms, setRooms] = useState<CoworkRoom[]>([]);
  const [memberships, setMemberships] = useState<CoworkMembership[]>([]);
  const [assignments, setAssignments] = useState<CoworkAssignment[]>([]);
  const [hostRequests, setHostRequests] = useState<HostRequest[]>([]);
  const [meets, setMeets] = useState<CoworkMeet[]>([]);
  const [screenShareRequests, setScreenShareRequests] = useState<ScreenShareRequest[]>([]);
  const [myMembership, setMyMembership] = useState<CoworkMembership | null>(null);
  const [myAssignment, setMyAssignment] = useState<CoworkAssignment | null>(null);
  const [loading, setLoading] = useState(true);
  /** La sesión del enlace no existe o no es visible para esta persona (PostgREST
   *  respondió «0 filas», PGRST116): no es su Cowork. Un fallo de red NO la marca. */
  const [sesionNoVisible, setSesionNoVisible] = useState(false);
  /** Las membresías de la sesión ya se leyeron bien al menos una vez. */
  const [membresiasCargadas, setMembresiasCargadas] = useState(false);
  useEffect(() => { setSesionNoVisible(false); setMembresiasCargadas(false); }, [sessionId]);
  const [profiles, setProfiles] = useState<Record<string, string>>({});
  /** Foto real y avatar_seed (DiceBear) de cada miembro, para que el tablero
   *  dibuje la misma cara que el Messenger y no solo iniciales (Jhon, 10/09). */
  const [avatares, setAvatares] = useState<Record<string, { src: string | null; seed: string | null }>>({});
  const initialLoadDone = useRef(false);
  // Quién soy (para aplicar cambios de realtime a «mi asignación» sin releer).
  const userIdRef = useRef<string | null>(null);
  // Nº de corrida de fetchData: si entran dos refetch juntos (ráfaga o
  // reconexión), solo la ÚLTIMA en empezar puede escribir el estado — así una
  // respuesta vieja que resuelve tarde no pisa datos nuevos.
  const fetchSeqRef = useRef(0);
  // 03/12/2026: con relecturas POR TABLA, cada tabla lleva su propio número: una
  // relectura parcial nueva no tira lo que trae una completa para las demás.
  const seqTablaRef = useRef<Record<string, number>>({});
  // Tablas con una lectura en vuelo (tabla → su número).
  const leyendoRef = useRef<Map<string, number>>(new Map());
  // Debounce de los refetch de realtime: una ráfaga de eventos (10 personas se
  // mueven de sala) se junta en UNA sola relectura, no diez.
  const refetchTimerRef = useRef<number | null>(null);
  // 03/12/2026: tablas pendientes de releer (solo las que cambiaron, no todo).
  const tablasPendientesRef = useRef<Set<TablaCowork>>(new Set());

  const isHost = myMembership?.role === "host";

  // Fetch all data (silent = true skips loading state for realtime refetches)
  const pasoRef = useRef("");
  // `tablas` (03/12/2026): relee solo esas; sin nada = todo (entrada, reconexión).
  const fetchData = useCallback(async (silent = false, tablas?: ReadonlySet<TablaCowork>) => {
    if (!sessionId) return;
    const quiere = (t: TablaCowork) => !tablas || tablas.has(t);
    // Lo que no se relee esta vez: respuesta vacía que no pisa nada.
    const nada = Promise.resolve({ data: null, error: null });
    // Esta corrida; si una más nueva empieza, esta deja de escribir estado.
    // La ruedita solo la manejan las corridas COMPLETAS (entrada, reconexión):
    // una parcial (una tabla) no la prende ni la apaga.
    const esCompleta = !tablas;
    const seq = esCompleta ? ++fetchSeqRef.current : fetchSeqRef.current;
    const vigente = () => seq === fetchSeqRef.current;
    const mias: Record<string, number> = {};
    for (const t of TABLAS_COWORK.map(tablaQueSeRelee)) {
      if (!quiere(t) || mias[t] !== undefined) continue;
      mias[t] = (seqTablaRef.current[t] = (seqTablaRef.current[t] ?? 0) + 1);
      leyendoRef.current.set(t, mias[t]);
    }
    // ¿Lo que trajo esta corrida para `t` sigue siendo lo más nuevo?
    const vigenteT = (t: TablaCowork) => mias[t] !== undefined && seqTablaRef.current[t] === mias[t];
    if (!silent) setLoading(true);
    try {
      // En qué paso va la carga: si se traba, lib/coworkAtascado.ts lo anota.
      pasoRef.current = "usuario";
      // La sesión se lee del navegador (getSession), no del servidor: getUser()
      // era un viaje más antes de empezar (Alvaro, 17/11/2026: «Cowork se tarda
      // mucho en entrar»). Quién es la persona ya lo valida cada consulta (RLS).
      const { data: { session: sesionAuth } } = await supabase.auth.getSession();
      const user = sesionAuth?.user ?? (await supabase.auth.getUser()).data.user;
      if (!user || !vigente()) return;
      userIdRef.current = user.id;

      // REGLA (CLAUDE.md): "un fallo no es vacío". PostgREST devuelve
      // { data:null, error } cuando la petición FALLA (red/5xx), y [] cuando no
      // hay filas. Por eso cada consulta solo pisa su estado si NO hubo error:
      // antes, en cada reconexión (p.ej. tras un reinicio de la base), una
      // consulta fallida vaciaba la sesión/membresías y sacaba al host o al
      // chatter a la pantalla de "Unirse" en medio del turno (el parpadeo).
      //
      // LAS 7 CONSULTAS VAN A LA VEZ (17/11/2026). Antes iban una detrás de otra:
      // 7 viajes de ida y vuelta seguidos (~0,3 s cada uno desde Colombia) antes de
      // quitar la ruedita, y se pagaban 2 a 4 veces por entrada. Ninguna depende de
      // otra; solo los perfiles necesitan la lista de miembros.
      // La tabla de meets es nueva: los types generados se regeneran al aplicar la
      // migración, hasta entonces se consulta sin tipar la tabla.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const sinTipar = supabase as unknown as { from: (tabla: string) => any };
      pasoRef.current = "sesion+salas+miembros+asignaciones+pedidos+meets";
      const [
        { data: sess, error: eSess },
        { data: rms, error: eRms },
        { data: mems, error: eMems },
        { data: assigns, error: eAss },
        { data: hReqs, error: eH },
        { data: ssReqs, error: eSS },
        { data: ms, error: eMs },
        misSalas,
      ] = await Promise.all([
        quiere("cowork_sessions") ? supabase.from("cowork_sessions").select("*").eq("id", sessionId).single() : nada,
        quiere("cowork_rooms") ? supabase.from("cowork_rooms").select("*").eq("session_id", sessionId).order("sort_order") : nada,
        quiere("cowork_memberships") ? supabase.from("cowork_memberships").select("*").eq("session_id", sessionId) : nada,
        quiere("cowork_room_assignments") ? supabase.from("cowork_room_assignments").select("*").eq("session_id", sessionId).eq("is_active", true) : nada,
        quiere("cowork_host_requests") ? supabase.from("cowork_host_requests").select("*").eq("session_id", sessionId).neq("status", "resolved").gte("created_at", manosDesde()).order("created_at", { ascending: false }) : nada,
        quiere("cowork_screenshare_requests") ? supabase.from("cowork_screenshare_requests").select("*").eq("session_id", sessionId).in("status", ["pending", "approved"]).order("created_at", { ascending: false }) : nada,
        // Meets grupales ABIERTOS con su gente. Los cerrados son historia: los ven
        // los reportes, no el tablero.
        quiere("cowork_meets") ? sinTipar.from("cowork_meets")
          .select("*, participantes:cowork_meet_participants(*)")
          .eq("session_id", sessionId).is("ended_at", null).order("started_at", { ascending: false }) : nada,
        // ACCESOS (etapa 3, 01/12/2026): con «Cowork obedece los accesos» prendido en la
        // empresa, el supervisor ve solo las salas que tiene asignadas. Si esto falla se
        // muestran todas: el servidor igual no deja entrar ni mirar las que no ve.
        !quiere("cowork_rooms") ? nada
        : verComoActual()
          ? (supabase as unknown as { rpc: (f: string, a: unknown) => Promise<{ data: unknown; error: unknown }> })
              .rpc("ver_como_salas", { _persona: verComoActual()!.id, _session: sessionId })
              .then((r) => ({ data: r.error ? null : { mandan: true, todas: false, salas: r.data }, error: r.error }))
          : (supabase as unknown as { rpc: (f: string, a: unknown) => Promise<{ data: unknown; error: unknown }> })
              .rpc("cowork_mis_salas", { _session: sessionId }),
      ]);
      // Cada tabla se escribe solo si nadie la releyó (o cambió) después.
      if (vigenteT("cowork_sessions")) {
      if (!eSess && sess) { setSession(sess); setSesionNoVisible(false); }
      else if ((eSess as { code?: string } | null)?.code === "PGRST116") setSesionNoVisible(true);
      }

      if (vigenteT("cowork_rooms") && !eRms && rms) {
        const mias = !misSalas.error ? (misSalas.data as { mandan?: boolean; todas?: boolean; salas?: string[] } | null) : null;
        const filtrar = !!mias?.mandan && !mias.todas && Array.isArray(mias.salas);
        const ve = new Set(mias?.salas ?? []);
        setRooms((rms as CoworkRoom[]).filter((r) => !filtrar || ve.has(r.id)));
      }

      const memsOk = vigenteT("cowork_memberships") && !eMems && mems ? (mems as CoworkMembership[]) : null;
      if (memsOk) {
        setMembresiasCargadas(true);
        setMemberships(memsOk);
        setMyMembership(memsOk.find(m => m.user_id === user.id) || null);
      }

      if (vigenteT("cowork_room_assignments") && !eAss && assigns) {
        const arr = assigns as CoworkAssignment[];
        setAssignments(arr);
        setMyAssignment(arr.find(a => a.user_id === user.id && a.is_active) || null);
      }

      if (vigenteT("cowork_host_requests") && !eH && hReqs) setHostRequests(hReqs as HostRequest[]);
      if (vigenteT("cowork_screenshare_requests") && !eSS && ssReqs) setScreenShareRequests(ssReqs as ScreenShareRequest[]);

      if (vigenteT("cowork_meets") && !eMs && ms) {
        const filas = ms as Array<Omit<CoworkMeet, "participantes"> & { participantes?: CoworkMeetParticipant[] }>;
        setMeets(filas.map((m) => ({ ...m, participantes: m.participantes ?? [] })));
      }

      const userIds = memsOk?.map(m => m.user_id) ?? [];
      if (userIds.length) {
        // Perfiles con memoria (03/12/2026): solo se piden los que faltan o
        // vencieron (10 min); antes se releían todos en cada cambio de Cowork.
        const faltan = perfilesQueFaltan(userIds);
        if (faltan.length) {
          pasoRef.current = "perfiles";
          const { data: profs, error: eP } = await supabase.from("profiles").select("id, full_name, avatar_url, avatar_seed").in("id", faltan);
          if (!vigenteT("cowork_memberships")) return;
          if (!eP && profs) {
            const nuevos: Record<string, PerfilCorto> = {};
            (profs as Array<{ id: string; full_name: string | null; avatar_url: string | null; avatar_seed: string | null }>).forEach((p) => {
              nuevos[p.id] = { nombre: p.full_name || "User", src: p.avatar_url ?? null, seed: p.avatar_seed ?? null };
            });
            guardarPerfiles(nuevos);
          }
        }
        const guardados = perfilesGuardados(userIds);
        const map: Record<string, string> = {};
        const caras: Record<string, { src: string | null; seed: string | null }> = {};
        for (const [id, p] of Object.entries(guardados)) {
          map[id] = p.nombre;
          caras[id] = { src: p.src, seed: p.seed };
        }
        setProfiles(map);
        setAvatares(caras);
      }
    } finally {
      pasoRef.current = "";
      // La corrida que TERMINA última apaga la ruedita, sea silenciosa o no.
      // EL BUG (Isabel, 11/11/2026): al unirse a la sala, el refetch normal
      // prendía la ruedita y, 1,2 s después, el realtime de su propia
      // asignación lanzaba una relectura silenciosa. La normal dejaba de ser
      // "vigente" y no la apagaba; la silenciosa nunca la toca. Ruedita para
      // siempre, aunque los datos ya estaban cargados.
      for (const [t, n] of Object.entries(mias)) if (leyendoRef.current.get(t) === n) leyendoRef.current.delete(t);
      if (esCompleta) {
        if (vigente()) setLoading(false);
      }
      initialLoadDone.current = true;
    }
  }, [sessionId]);

  // Relectura DEBOUNCED y POR TABLA (03/12/2026, «que nada se trabe con mucha
  // gente»). Antes: 8 canales por persona y cualquier cambio releía TODO (8
  // consultas + perfiles) a los 1,2 s exactos en TODAS las pantallas a la vez.
  // Ahora: un solo canal, solo se relee la tabla que cambió y cada pantalla
  // espera un rato al azar (0,4–2,5 s) para no llegar todas juntas a la base.
  // `null` = todo (red de seguridad, volver a la pestaña, reconexión).
  const programarRefetch = useCallback((tabla: TablaCowork | null) => {
    if (tabla) tablasPendientesRef.current.add(tablaQueSeRelee(tabla));
    else TABLAS_COWORK.forEach((t) => tablasPendientesRef.current.add(tablaQueSeRelee(t)));
    if (refetchTimerRef.current != null) return; // ya hay una relectura en camino
    refetchTimerRef.current = window.setTimeout(() => {
      refetchTimerRef.current = null;
      const tablas = tablasPendientesRef.current;
      tablasPendientesRef.current = new Set();
      void fetchData(true, tablas.size >= TABLAS_DISTINTAS ? undefined : tablas);
    }, esperaAlAzar(COWORK_RELECTURA_MIN_MS, COWORK_RELECTURA_MAX_MS));
  }, [fetchData]);
  const programarRef = useRef(programarRefetch);
  programarRef.current = programarRefetch;

  // Cambios que se aplican directo, sin ir a la base (los más frecuentes: gente
  // que cambia de sala, levanta la mano o pide compartir). Si la fila llega
  // incompleta, se relee esa tabla como antes.
  const alCambiar = useCallback((tabla: TablaCowork, cambio: { eventType: string; new?: unknown; old?: unknown }) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const c = cambio as any;
    // aplicarCambio devuelve null solo si la fila llega incompleta (no depende
    // de la lista): se prueba antes con una lista vacía.
    const sePuede = aplicarCambio([], c, () => true) !== null;
    // Si había una lectura de esa tabla en vuelo, puede traer la foto de ANTES
    // de este cambio y pisarlo: se descarta y se relee (con su espera al azar).
    const aplicarDirecto = () => {
      if (!leyendoRef.current.has(tabla)) return;
      seqTablaRef.current[tabla] = (seqTablaRef.current[tabla] ?? 0) + 1;
      leyendoRef.current.delete(tabla);
      programarRef.current(tabla);
    };
    if (sePuede && tabla === "cowork_room_assignments") {
      aplicarDirecto();
      const queda = (f: CoworkAssignment) => f.is_active === true && typeof f.user_id === "string" && typeof f.room_id === "string";
      setAssignments((prev) => aplicarCambio(prev, c, queda) ?? prev);
      const yo = userIdRef.current;
      const nueva = c.new as CoworkAssignment | null | undefined;
      if (c.eventType === "DELETE") {
        const id = (c.old as { id?: string } | null)?.id;
        setMyAssignment((m) => (m && m.id === id ? null : m));
      } else if (yo && nueva?.user_id === yo) {
        setMyAssignment((m) => (queda(nueva) ? nueva : m && m.id === nueva.id ? null : m));
      }
      return;
    }
    if (sePuede && tabla === "cowork_host_requests") {
      aplicarDirecto();
      const desde = manosDesde();
      setHostRequests((prev) => aplicarCambio<HostRequest>(prev, c, (f: HostRequest) => f.status !== "resolved" && typeof f.created_at === "string" && f.created_at >= desde, masNuevoPrimero) ?? prev);
      return;
    }
    if (sePuede && tabla === "cowork_screenshare_requests") {
      aplicarDirecto();
      setScreenShareRequests((prev) => aplicarCambio<ScreenShareRequest>(prev, c, (f: ScreenShareRequest) => (f.status === "pending" || f.status === "approved") && typeof f.created_at === "string", masNuevoPrimero) ?? prev);
      return;
    }
    programarRef.current(tabla);
  }, []);

  // UN solo canal con las 8 tablas, que revive solo si se muere (CLAUDE.md).
  useCanalQueRevive({
    topic: sessionId ? `cowork-session-${sessionId}` : null,
    armar: (canal: RealtimeChannel) => {
      let ch = canal;
      for (const tabla of TABLAS_COWORK) {
        const filter = tabla === "cowork_sessions" ? `id=eq.${sessionId}` : `session_id=eq.${sessionId}`;
        ch = ch.on("postgres_changes", { event: "*", schema: "public", table: tabla, filter }, (p) => alCambiar(tabla, p));
      }
      return ch;
    },
    // Volvió después de una caída: pudo perderse cualquier cosa → todo.
    alRevivir: () => programarRef.current(null),
  });

  useEffect(() => {
    if (!sessionId) return;
    fetchData();
    const todo = () => programarRef.current(null);

    // Red de seguridad (Jhon, 10/09: "tengo que actualizar para ver quiénes
    // están en break, voy perdiendo pantallas"): un canal de Realtime puede
    // morir en silencio y nada lo vuelve a traer. Cada minuto —SOLO con la
    // pestaña a la vista—, y al volver a la pestaña o a tener red, se reprograma
    // una relectura. Con la pestaña oculta no se gasta: nadie la está mirando.
    const cadaMinuto = window.setInterval(() => {
      if (document.visibilityState === "visible") todo();
    }, 60_000);
    const alVolver = () => { if (document.visibilityState === "visible") todo(); };
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("online", todo);

    return () => {
      window.clearInterval(cadaMinuto);
      if (refetchTimerRef.current != null) { window.clearTimeout(refetchTimerRef.current); refetchTimerRef.current = null; }
      tablasPendientesRef.current = new Set();
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("online", todo);
    };
  }, [sessionId, fetchData]);

  // Actions
  const createSession = useCallback(async (name: string, roomNames: string[], description?: string) => {
    return invokeCowork("createSession", { name, roomNames, description });
  }, []);

  // `porEnlace`: el roomId viene del enlace del supervisor → la mueve aunque ya
  // tenga sala y la deja fija ahí (sala fija, 18/11/2026). Sin la marca, el
  // roomId solo vale si no tiene sala.
  const joinSession = useCallback(async (sid: string, role?: string, hostCode?: string, roomId?: string, opts?: { porEnlace?: boolean }) => {
    return invokeCowork("joinSession", { sessionId: sid, role, hostCode, roomId, porEnlace: opts?.porEnlace === true, solicitudesAcceso: true });
  }, []);

  // Gestión de salas (host): añadir, renombrar / cambiar modo de preview, cerrar.
  const renameSession = useCallback(async (name: string) =>
    invokeCowork("updateSession", { sessionId, name }), [sessionId]);
  // Reglas de alerta de la sesión (host). `null` = volver al estándar. La edge
  // valida y normaliza antes de escribir; el realtime de cowork_sessions
  // refetchea la sesión y las reglas nuevas llegan a todos en vivo.
  const updateAlertRules = useCallback(async (rules: ReglasCowork | null) =>
    invokeCowork("setAlertRules", { sessionId, rules }), [sessionId]);
  const addRoom = useCallback(async (name: string) => invokeCowork("addRoom", { sessionId, name }), [sessionId]);
  const updateRoom = useCallback(async (roomId: string, patch: { name?: string; previewMode?: "video" | "avatars" }) =>
    invokeCowork("updateRoom", { roomId, ...patch }), []);
  const closeRoom = useCallback(async (roomId: string) => invokeCowork("closeRoom", { roomId }), []);
  // El anfitrión mueve a una persona a otra sala (Alvaro, 17/11/2026). A ella le
  // llega por Realtime (su fila de asignación) y su vista entra sola a la nueva.
  const asignarSala = useCallback(async (targetUserId: string, roomId: string) =>
    invokeCowork("asignarSala", { sessionId, targetUserId, roomId }) as Promise<{ ok: boolean; sinCambio?: boolean; soloFija?: boolean; roomId: string; roomName: string }>, [sessionId]);

  // Canjea un código de sala. Devuelve { sessionId, roomId, ... } para navegar.
  const joinByCode = useCallback(async (code: string) => invokeCowork("joinByCode", { code, solicitudesAcceso: true }), []);

  // Última sala en la que estuvo el usuario en una sesión, ACTIVA O NO. Sirve para
  // reanudar: el participante que volvió sin `?room=` (o al que se le desactivó la
  // asignación al salir) puede retomar su sala en vez de quedarse esperando a nadie.
  // RLS permite leer las propias asignaciones ("Participants see own assignment"),
  // aunque el nombre de la sala no sea legible sin asignación activa.
  const getMyLastRoomId = useCallback(async (sid: string): Promise<string | null> => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;
    const { data } = await supabase.from("cowork_room_assignments")
      .select("room_id, assigned_at")
      .eq("session_id", sid).eq("user_id", user.id)
      .order("assigned_at", { ascending: false })
      .limit(1).maybeSingle();
    return (data as { room_id: string } | null)?.room_id ?? null;
  }, []);

  const getHostCode = useCallback(async () => {
    if (!sessionId) throw new Error("No session");
    return invokeCowork("getHostCode", { sessionId });
  }, [sessionId]);

  // assignToRoom and moveParticipant removed — participants self-join via URL ?room=X


  const issueLiveKitToken = useCallback(async (purpose: string, roomId?: string) => {
    // `clientId` = id de ESTA pestaña. El monitor lo usa para que su identidad
    // en LiveKit sea única por pestaña y no solo por persona: con el tablero
    // abierto dos veces, los dos monitores de cada sala se expulsaban entre sí
    // y el expulsado dejaba de publicar el micro PARA SIEMPRE, con el botón
    // igual en verde.
    return invokeCowork("issueLiveKitToken", { sessionId, purpose, roomId, clientId: idDePestana() });
  }, [sessionId]);

  // ── Meet grupal: el supervisor se lleva a la gente de una o varias salas ──
  const crearMeetGrupal = useCallback(async (roomIds: string[]) => invokeCowork("crearMeetGrupal", { sessionId, roomIds }), [sessionId]);
  const terminarMeetGrupal = useCallback(async (meetId: string, reason: "supervisor_salio" | "terminado" = "terminado") => invokeCowork("terminarMeetGrupal", { meetId, reason }), []);
  const salirDeMeetGrupal = useCallback(async (meetId: string) => invokeCowork("salirDeMeetGrupal", { meetId }), []);
  const joinMeetGrupal = useCallback(async (meetId: string) => invokeCowork("issueLiveKitToken", { sessionId, purpose: "join_meet_grupal", meetId, clientId: idDePestana() }), [sessionId]);

  /** Apaga las asignaciones de quien lleva más de 3 min sin latir: cerró la
   *  pestaña sin salir. Solo hosts; lo llama el tablero cada un par de minutos. */
  const barrerAsignacionesColgadas = useCallback(async () => {
    const r = await invokeCowork("barrerAsignacionesColgadas", { sessionId });
    if ((r as { cerradas?: number })?.cerradas) await fetchData(true);
    return r;
  }, [sessionId, fetchData]);

  const requestHost = useCallback(async (roomId: string, message?: string, requestOneOnOne?: boolean) => {
    return invokeCowork("requestHost", { sessionId, roomId, message, requestOneOnOne: !!requestOneOnOne });
  }, [sessionId]);

  const ackHostRequest = useCallback(async (requestId: string) => {
    return invokeCowork("ackHostRequest", { requestId });
  }, []);

  const resolveHostRequest = useCallback(async (requestId: string) => {
    return invokeCowork("resolveHostRequest", { requestId });
  }, []);

  const requestScreenShare = useCallback(async (roomId: string) => {
    return invokeCowork("requestScreenShare", { sessionId, roomId });
  }, [sessionId]);

  const approveScreenShare = useCallback(async (requestId: string, approve: boolean) => {
    return invokeCowork("approveScreenShare", { requestId, approve });
  }, []);

  const claimScreenShareToken = useCallback(async (requestId: string) => {
    return invokeCowork("claimScreenShareToken", { requestId });
  }, []);

  const joinOneOnOne = useCallback(async (requestId: string) => {
    return invokeCowork("joinOneOnOne", { requestId });
  }, []);

  const endSession = useCallback(async () => {
    return invokeCowork("endSession", { sessionId });
  }, [sessionId]);

  const leaveRoom = useCallback(async () => {
    if (!sessionId) return;
    return invokeCowork("leaveRoom", { sessionId });
  }, [sessionId]);

  // Abre (kind) o cierra (null) la pausa. El arranque y el cierre los sella el
  // servidor: si el reloj lo llevara el navegador de quien está en pausa, el
  // dato sería lo que esa persona dice que duró.
  const setBreak = useCallback(async (kind: "bano" | "break" | "almuerzo" | null) => {
    const r = kind
      ? await invokeCowork("startBreak", { kind })
      : await invokeCowork("endBreak", {});
    const inicio = (r as any)?.break?.started_at;
    return {
      startedAt: inicio ? new Date(inicio).getTime() : null,
      limiteMinutos: (r as any)?.limiteMinutos ?? null,
    };
  }, []);

  /** La pausa que quedó abierta, si hay. Se consulta al montar para que
   *  recargar la pestaña no le haga perder la pausa a nadie. */
  const getPausaAbierta = useCallback(async () => {
    const r = await invokeCowork("pausaAbierta", {});
    const p = (r as any)?.pausa;
    if (!p) return null;
    return {
      kind: p.kind as "bano" | "break" | "almuerzo",
      startedAt: new Date(p.started_at).getTime(),
      limiteMinutos: (r as any)?.limiteMinutos ?? null,
    };
  }, []);

  // Lista las sesiones cowork ACTIVAS donde el usuario es miembro (host o participante).
  // Puro cliente: el RLS `is_cowork_member` permite leer las propias membresías y sus
  // sesiones. El conteo de miembros es exacto (los miembros ven toda la membresía de su
  // sesión); NO devolvemos conteo de salas porque un participante solo ve su sala por RLS.
  // Un solo viaje de red. Antes eran seis encadenados —getUser, mis membresías,
  // las sesiones, todas las membresías para contar, y mis asignaciones— y cada
  // uno esperaba al anterior. En la base cada consulta tarda ~2 ms: lo que se
  // sentía era la ida y vuelta, no el trabajo. El RPC es SECURITY INVOKER, así
  // que sigue respetando las RLS de cada tabla.
  const listMyActiveSessions = useCallback(async (): Promise<Array<{ id: string; name: string; description: string | null; role: string; members: number; created_at: string; lastRoomId: string | null; createdBy: string | null }>> => {
    const { data, error } = await supabase.rpc("cowork_mis_sesiones_activas");
    if (error) throw error;
    return (data ?? []).map((s: any) => ({
      id: s.id,
      name: s.name,
      description: s.description,
      role: s.role,
      members: s.members ?? 0,
      created_at: s.created_at,
      lastRoomId: s.last_room_id ?? null,
      // Quién la creó: solo esa persona (o un admin) puede finalizarla.
      createdBy: s.created_by ?? null,
    }));
  }, []);

  // Las sesiones en las que estuve y que se finalizaron hace poco, con quién
  // las finalizó. Es la respuesta en pantalla a "¿quién cerró la sala?", que
  // hasta hoy había que ir a buscar a los registros del servidor.
  const listMyEndedSessions = useCallback(async (dias = 10): Promise<SesionFinalizada[]> => {
    // El RPC todavía no está en los tipos generados; el cast se acota acá.
    const { data, error } = await (supabase as unknown as { rpc: (f: string, a: unknown) => Promise<{ data: any[] | null; error: any }> })
      .rpc("cowork_mis_sesiones_finalizadas", { _dias: dias });
    if (error) throw error;
    return (data ?? []).map((s: any) => ({
      id: s.id, name: s.name, endedAt: s.ended_at, endedBy: s.ended_by ?? null,
      endedByName: s.ended_by_name ?? null, createdBy: s.created_by ?? null,
      createdByName: s.created_by_name ?? null, members: s.members ?? 0,
    }));
  }, []);

  // Un host que NO creó la sesión se va de ella (borra su membresía). Es la
  // puerta que faltaba: sin ella, la única visible era Finalizar, que apaga la
  // sesión para todos.
  const leaveSessionById = useCallback(async (sid: string) => invokeCowork("leaveSession", { sessionId: sid }), []);

  // Finalizar una sesión por id (para el botón de la pantalla de inicio, sin sessionId activo).
  const endSessionById = useCallback(async (sid: string) => invokeCowork("endSession", { sessionId: sid }), []);

  // ADMIN: todas las sesiones activas de la empresa, con ocupación en vivo por
  // sala (contada por LiveKit en el edge). Para un no-admin devuelve [].
  const adminListSessions = useCallback(async (): Promise<AdminSessionRow[]> => {
    const r = await invokeCowork("adminListSessions", {});
    const sessions = (r as { sessions?: AdminSessionRow[] })?.sessions ?? [];
    // Normaliza contra una versión vieja del edge que aún no mande los campos.
    return sessions.map((s) => ({ ...s, incognito: s.incognito ?? [], hubOnline: s.hubOnline ?? null }));
  }, []);

  // Latido del modo incógnito (solo admin): mantiene fresca la marca que ven
  // los OTROS admins. `leave` la borra al salir prolijamente; un cierre sucio
  // la deja caducar sola en el edge.
  const incognitoPing = useCallback(async (sid: string) => invokeCowork("incognitoPing", { sessionId: sid }), []);
  const incognitoLeave = useCallback(async (sid: string) => invokeCowork("incognitoLeave", { sessionId: sid }), []);

  return {
    session, rooms, memberships, assignments, hostRequests, screenShareRequests, meets,
    myMembership, myAssignment, isHost, loading, profiles, avatares, sesionNoVisible, membresiasCargadas,
    createSession, joinSession, joinByCode, getMyLastRoomId, renameSession, updateAlertRules, addRoom, updateRoom, closeRoom, asignarSala,
    issueLiveKitToken, requestHost, ackHostRequest, resolveHostRequest, barrerAsignacionesColgadas,
    crearMeetGrupal, terminarMeetGrupal, salirDeMeetGrupal, joinMeetGrupal,
    requestScreenShare, approveScreenShare, claimScreenShareToken, joinOneOnOne, endSession, getHostCode, leaveRoom, setBreak, getPausaAbierta, refetch: fetchData,
    listMyActiveSessions, listMyEndedSessions, leaveSessionById, endSessionById, adminListSessions, incognitoPing, incognitoLeave,
    /** En qué paso va la carga ("" si no está cargando). Para lib/coworkAtascado.ts. */
    pasoDeCarga: () => pasoRef.current,
  };
}
