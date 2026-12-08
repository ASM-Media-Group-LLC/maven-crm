import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { calcularNota, fraccionConectado, type Nota } from "@/lib/notaEmpleado";
import { minutoBogota, minutoDeHora, minutosTarde } from "@/lib/llegadas";
import { calificaCamara, calificaPantalla, cargarExoneracion } from "@/lib/exoneracionCamara";
import { cargarHorarios, horarioDe } from "@/lib/horarioEmpleado";
import { fetchAllRows } from "@/lib/supabasePaginate";

// EL EXPEDIENTE del empleado (Argos): el mes día por día — qué hizo cada día,
// con su nota, y al abrir un día el detalle (horas, faltas, pausas, pantallazos
// y capturas). Junta datos que ya existen por día: cowork_tiempo_diario (horas),
// monitor_eventos (faltas), cowork_pausas_resumen (pausas) y monitor_capturas
// (pantallazos/cámara). Lo ven supervisor+ (lo fuerza la RLS).

export interface FaltaDia { id: string; tipo: string; fuente: string; detalle: string | null; capturaPath: string | null; createdAt: string; }
export interface CapturaDia { id: string; tipo: "pantalla" | "camara"; path: string; nasPath: string | null; enNas: boolean; fueraDeLugar: boolean | null; veredicto: string | null; caraVisible: boolean | null; perdonado: boolean; createdAt: string; }
export interface DiaExpediente {
  fecha: string;         // YYYY-MM-DD
  horas: number;
  faltas: FaltaDia[];
  minutosPausaDeMas: number;
  capturas: CapturaDia[];
  // Segundos por estado del día (para pantalla%/cámara% sobre la jornada).
  segActivo?: number;
  segSinPantalla?: number;
  segSinCamara?: number;
  segFueraCamara?: number;
  // Lo que suma «sin pantalla» (Alvaro, 13/11/2026: «cuánto lleva sin pantalla en
  // las 8 horas; solo tiene lo del almuerzo»): pausas, sin conexión y fuera de Cowork.
  segPausa?: number;
  segSinConexion?: number;
  minFueraCowork?: number;
  // Asistencia del día (Alvaro 05/11): entró y salió reales + comparado al horario.
  entroAt?: string | null;  // ISO
  salioAt?: string | null;  // ISO
  nota: Nota;
  /** Nota v3 (18/11/2026): lo que pesa además de pantalla/cámara/atención. */
  llamadosArgos?: number;
  escaladosArgos?: number;
  tardeMinNota?: number | null;
  minFueraPuesto?: number;
}
export interface Expediente {
  nombre: string;
  avatarUrl: string | null;
  avatarSeed: string | null;
  /** Horario asignado (entrada/salida HH:MM) para comparar entró/salió reales. */
  horario: { entrada: string | null; salida: string | null };
  /** Minutos permitidos sin pantalla (comida + baño): 40 el grupo de chats, 70 el resto. */
  permitidoMin: number;
  dias: Map<string, DiaExpediente>;  // por YYYY-MM-DD
}

const SERIAS = ["camara_apagada", "se_fue", "celular", "distraido", "no_mira", "pantalla_distraccion"];

type RpcDb = { rpc: (f: string, a: unknown) => Promise<{ data: unknown[] | null; error: { message: string } | null }> };

function fechaBogota(d: Date): string {
  return d.toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
}
function diaDe(iso: string): string {
  return new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
}

/** año y mes (1-12) del período a mirar. */
export function useExpedienteEmpleado(userId: string | null, anio: number, mes: number) {
  const { user } = useAuth();
  const desde = `${anio}-${String(mes).padStart(2, "0")}-01`;
  const finMes = new Date(Date.UTC(anio, mes, 0)).getUTCDate(); // último día del mes
  const hasta = `${anio}-${String(mes).padStart(2, "0")}-${String(finMes).padStart(2, "0")}`;

  const q = useQuery({
    enabled: !!user?.id && !!userId,
    queryKey: ["expediente", userId, anio, mes],
    staleTime: 60_000,
    queryFn: async (): Promise<Expediente> => {
      const db = supabase as unknown as RpcDb;
      const permiso = await supabase.rpc("argos_puede_abrir_expediente" as never, { _target: userId } as never);
      if (permiso.error) throw permiso.error;
      if ((permiso.data as unknown) !== true) throw new Error("No tienes acceso al expediente de esta persona");
      const inicioISO = `${desde}T00:00:00-05:00`;
      const finISO = `${hasta}T23:59:59-05:00`;

      // Fuera de Cowork en su turno: va aparte del Promise.all (con un elemento más,
      // TypeScript se ahoga infiriendo la tupla).
      type FilaFuera = { desde: string; hasta: string | null };
      const fueraP = (supabase as unknown as { from: (t: string) => { select: (c: string) => { eq: (k: string, v: string) => { gte: (k: string, v: string) => { lte: (k: string, v: string) => { limit: (n: number) => Promise<{ data: FilaFuera[] | null }> } } } } } })
        .from("cowork_fuera").select("desde, hasta").eq("user_id", userId!).gte("desde", inicioISO).lte("desde", finISO).limit(1000);
      // Nota v3 (18/11/2026): los llamados de atención de Argos del mes.
      type FilaNudge = { avisado_at: string; escalado_at: string | null };
      const nudgesP = (supabase as unknown as { from: (t: string) => { select: (c: string) => { eq: (k: string, v: string) => { gte: (k: string, v: string) => { lte: (k: string, v: string) => { limit: (n: number) => Promise<{ data: FilaNudge[] | null }> } } } } } })
        .from("argos_nudges").select("avisado_at, escalado_at").eq("user_id", userId!).gte("avisado_at", inicioISO).lte("avisado_at", finISO).limit(3000);
      // TODAS LAS CAPTURAS DEL MES, POR PÁGINAS (29/11/2026): la base corta en 1000
      // filas por pedido y quien trabaja todo el mes pasa de 5000; con .limit(3000) solo
      // llegaban las 1000 más nuevas y los días de antes salían sin fotos y sin revisión.
      // Aparte del Promise.all (con su tipo suelto, como cowork_fuera): TypeScript se ahoga.
      // POR LA CONSULTA RÁPIDA (08/12/2026): pedirlas directo a la tabla revisaba el permiso
      // foto por foto (~5 s por cada 1000) y con el mes avanzado se cortaba con error 500:
      // la ficha salía sin nota y sin fotos. capturas_de_la_persona revisa el MISMO permiso
      // una sola vez y devuelve lo mismo, ya ordenado.
      const conRpc = supabase as unknown as { rpc: (f: string, a: unknown) => { range: (a: number, b: number) => PromiseLike<{ data: unknown[] | null; error: unknown }> } };
      const capturasP = fetchAllRows((a, b) => conRpc.rpc("capturas_de_la_persona", { _user_id: userId, _desde: inicioISO, _hasta: finISO }).range(a, b))
        .then((data) => ({ data, error: null }));
      const [perfRes, tiempoRes, eventosRes, pausasRes, exo, rolesRes, horarioRes] = await Promise.all([
        supabase.from("profiles").select("full_name, avatar_url, avatar_seed").eq("id", userId!).maybeSingle(),
        db.rpc("cowork_tiempo_diario", { _desde: desde, _hasta: hasta, _user_id: userId, _limit: 100, _offset: 0 }),
        supabase.from("monitor_eventos").select("id, tipo, fuente, detalle, captura_path, created_at, estado").eq("user_id", userId!).neq("estado", "descartado").gte("created_at", inicioISO).lte("created_at", finISO).order("created_at", { ascending: false }).limit(1000),
        db.rpc("cowork_pausas_resumen", { _desde: desde, _hasta: hasta, _session_id: null, _user_id: userId, _limit: 100, _offset: 0 }),
        cargarExoneracion([userId!]),
        (supabase as unknown as { from: (t: string) => { select: (c: string) => { eq: (k: string, v: string) => Promise<{ data: Array<{ role: string }> | null }> } } }).from("user_roles").select("role").eq("user_id", userId!),
        cargarHorarios([userId!]),
      ]);
      const fueraRes = await fueraP;
      const capturasRes = await capturasP;
      const nudgesRes = await nudgesP;
      // ¿Exonerado de cámara/pantalla? (por persona o por rol) → no se califica en esos factores.
      const rolesUser = new Set(((rolesRes.data ?? []) as Array<{ role: string }>).map((r) => r.role));
      // Desde el 19/11/2026 por separado: solo se califica lo que su puesto pide.
      const sinNotaCamara = !calificaCamara(exo, userId!, rolesUser);
      const sinNotaPantalla = !calificaPantalla(exo, userId!, rolesUser);
      // Horario de la persona: jornada + baño/comida para el denominador de la nota.
      const horarioUser = horarioDe(horarioRes, userId!);

      const dias = new Map<string, DiaExpediente>();
      const asegura = (f: string): DiaExpediente => {
        let d = dias.get(f);
        if (!d) { d = { fecha: f, horas: 0, faltas: [], minutosPausaDeMas: 0, capturas: [], segActivo: 0, segSinPantalla: 0, segSinCamara: 0, segFueraCamara: 0, segPausa: 0, segSinConexion: 0, minFueraCowork: 0, nota: { valor: null, banda: null, factores: [] } }; dias.set(f, d); }
        return d;
      };

      // segundos por estado por día (para la nota) + horas de trabajo + entró/salió
      for (const r of (tiempoRes.data ?? []) as Array<{ dia: string; seg_activo: number | string; seg_sin_pantalla?: number | string; seg_sin_camara?: number | string; seg_fuera_de_camara?: number | string; seg_pausa?: number | string; seg_sin_conexion?: number | string; seg_sin_conexion_larga?: number | string; primer_ingreso?: string | null; ultima_salida?: string | null }>) {
        const f = r.dia?.slice(0, 10);
        if (!f) continue;
        const d = asegura(f);
        d.segActivo = Number(r.seg_activo ?? 0);
        d.segSinPantalla = Number(r.seg_sin_pantalla ?? 0);
        d.segSinCamara = Number(r.seg_sin_camara ?? 0);
        d.segFueraCamara = Number(r.seg_fuera_de_camara ?? 0);
        d.segPausa = Number(r.seg_pausa ?? 0);
        d.segSinConexion = Number(r.seg_sin_conexion ?? 0) + Number(r.seg_sin_conexion_larga ?? 0);
        d.horas = (d.segActivo + d.segSinPantalla + d.segSinCamara + d.segFueraCamara) / 3600;
        d.entroAt = r.primer_ingreso ?? null;
        d.salioAt = r.ultima_salida ?? null;
      }
      // fuera de Cowork en su turno, por día (minutos; si sigue abierto, hasta ahora)
      for (const x of (fueraRes.data ?? [])) {
        const ini = Date.parse(x.desde);
        const fin = x.hasta ? Date.parse(x.hasta) : Date.now();
        if (!Number.isFinite(ini) || fin <= ini) continue;
        const d = asegura(diaDe(x.desde));
        d.minFueraCowork = (d.minFueraCowork ?? 0) + Math.round((fin - ini) / 60_000);
      }
      // faltas por día
      for (const e of (eventosRes.data ?? []) as Array<{ id: string; tipo: string; fuente: string; detalle: string | null; captura_path: string | null; created_at: string }>) {
        const f = diaDe(e.created_at);
        asegura(f).faltas.push({ id: e.id, tipo: e.tipo, fuente: e.fuente, detalle: e.detalle, capturaPath: e.captura_path, createdAt: e.created_at });
      }
      // pausas de más por día
      for (const r of (pausasRes.data ?? []) as Array<{ dia: string; seg_bano?: number | null; bano_limite_seg?: number | null; bano_excedido?: boolean | null; seg_break_de_mas?: number | null; seg_almuerzo_de_mas?: number | null }>) {
        const f = r.dia?.slice(0, 10);
        if (!f) continue;
        const banoDeMas = r.bano_excedido ? Math.max(0, Number(r.seg_bano ?? 0) - Number(r.bano_limite_seg ?? 0)) : 0;
        asegura(f).minutosPausaDeMas += (banoDeMas + Number(r.seg_break_de_mas ?? 0) + Number(r.seg_almuerzo_de_mas ?? 0)) / 60;
      }
      // capturas por día
      for (const c of (capturasRes.data ?? []) as Array<{ id: string; tipo: "pantalla" | "camara"; path: string; nas_path: string | null; en_nas: boolean; fuera_de_lugar: boolean | null; veredicto: string | null; cara_visible: boolean | null; perdonado: boolean | null; created_at: string }>) {
        const f = diaDe(c.created_at);
        asegura(f).capturas.push({ id: c.id, tipo: c.tipo, path: c.path, nasPath: c.nas_path, enNas: c.en_nas === true, fueraDeLugar: c.fuera_de_lugar, veredicto: c.veredicto, caraVisible: c.cara_visible, perdonado: c.perdonado === true, createdAt: c.created_at });
      }

      const hoyExp = new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
      const llamadosPorDia = new Map<string, { n: number; escalados: number }>();
      for (const n of (nudgesRes.data ?? [])) {
        const f = diaDe(n.avisado_at);
        const c = llamadosPorDia.get(f) ?? { n: 0, escalados: 0 };
        c.n++;
        if (n.escalado_at) c.escalados++;
        llamadosPorDia.set(f, c);
      }

      // nota por día (v2, Alvaro 05/11): pantalla 45 / cámara 35 / distracción 20.
      // Pantalla/cámara en SEGUNDOS sobre la jornada de 8 h (pausa libre descontada),
      // así las horas quedan metidas y medio día ≈ 50.
      for (const d of dias.values()) {
        const act = d.segActivo ?? 0, sinPant = d.segSinPantalla ?? 0;
        const sinCam = d.segSinCamara ?? 0, fueraCam = d.segFueraCamara ?? 0;
        const segPantalla = act + sinCam + fueraCam;  // compartiendo pantalla
        const segCamara = act + sinPant;              // cámara/cara bien
        const hayTiempo = (act + sinPant + sinCam + fueraCam) > 0;
        // Exonerado → no se califica en cámara/pantalla (quedan en N/A, se reparte el peso).
        // v3 (18/11/2026): sobre el tiempo CONECTADO, no sobre el turno completo.
        const conectado = act + sinPant + sinCam + fueraCam;
        const pantallaPct = sinNotaPantalla || !hayTiempo ? undefined : fraccionConectado(segPantalla, conectado);
        const camaraPct = sinNotaCamara || !hayTiempo ? undefined : fraccionConectado(segCamara, conectado);
        // Distracción: de los pantallazos juzgados, cuántos en lo suyo. Las
        // PERDONADAS cuentan como en lo suyo (no bajan la nota).
        const juzgadas = d.capturas.filter((c) => c.tipo === "pantalla" && c.veredicto != null);
        const atencionPct = juzgadas.length > 0
          ? juzgadas.filter((c) => c.fueraDeLugar !== true || c.perdonado).length / juzgadas.length
          : undefined;
        // v3: puntualidad, llamados de Argos y tiempo fuera de su puesto.
        const ll = llamadosPorDia.get(d.fecha) ?? { n: 0, escalados: 0 };
        let salioAntes = 0;
        const salidaMin = minutoDeHora(horarioUser.salida);
        const entradaMin = minutoDeHora(horarioUser.entrada);
        const nocturno = salidaMin != null && entradaMin != null && salidaMin <= entradaMin;
        const terminado = d.fecha < hoyExp || (salidaMin != null && minutoBogota(new Date().toISOString())! >= salidaMin);
        if (d.salioAt && salidaMin != null && terminado && !nocturno) {
          const s2 = minutoBogota(d.salioAt);
          if (s2 != null && salidaMin - s2 > 5) salioAntes = salidaMin - s2;
        }
        d.llamadosArgos = ll.n;
        d.escaladosArgos = ll.escalados;
        // Sin horario confirmado no se cuenta tarde (19/11/2026).
        d.tardeMinNota = horarioUser.entrada && horarioUser.confirmado && d.entroAt ? minutosTarde(horarioUser.entrada, d.entroAt) : undefined;
        d.minFueraPuesto = (d.minFueraCowork ?? 0) + salioAntes;
        d.nota = calcularNota({
          pantallaPct, camaraPct, atencionPct,
          tardeMin: horarioUser.entrada && horarioUser.confirmado && d.entroAt ? minutosTarde(horarioUser.entrada, d.entroAt) : undefined,
          llamados: hayTiempo ? ll.n : undefined,
          escalados: ll.escalados,
          minFuera: hayTiempo ? (d.minFueraCowork ?? 0) + salioAntes : undefined,
        });
      }

      const p = perfRes.data as { full_name: string | null; avatar_url: string | null; avatar_seed: string | null } | null;
      const toHHMM = (s: string | null) => (s ? s.slice(0, 5) : null);
      return {
        nombre: p?.full_name?.trim() || "",
        avatarUrl: p?.avatar_url ?? null,
        avatarSeed: p?.avatar_seed ?? null,
        horario: { entrada: toHHMM(horarioUser.entrada), salida: toHHMM(horarioUser.salida) },
        permitidoMin: Math.round(horarioUser.exentoSeg / 60),
        dias,
      };
    },
  });

  return { expediente: q.data ?? null, cargando: q.isLoading, error: q.error, desde, hasta, hoy: fechaBogota(new Date()) };
}
