import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { calcularNota, fraccionConectado, type Nota } from "@/lib/notaEmpleado";
import { calificaCamara, calificaPantalla, cargarExoneracion } from "@/lib/exoneracionCamara";
import { cargarHorarios, horarioDe } from "@/lib/horarioEmpleado";
import { a12 } from "@/lib/horaBogota";

// La gente de un TURNO del día (Alvaro, 04/11; nota v2 05/11): para el drill-down
// del Historial. Por persona que trabajó en ese rango de horas: su nota del turno
// y sus factores. Pantalla/cámara se miden en SEGUNDOS sobre el turno completo
// (no un ratio) con el RPC argos_dia_personas, así las horas quedan metidas y medio
// turno ≈ 50. Respeta roles_calificados (a quién se le cuenta cámara/pantalla).

export interface PersonaTurno {
  userId: string;
  nombre: string;
  avatarUrl: string | null;
  avatarSeed: string | null;
  equipo: string;
  nota: Nota;
  pantallaPct: number | null;
  camaraPct: number | null;
  atencionPct: number | null;
  /** Cuántas pantallas revisó Argos (el peso de su atención en un promedio de grupo). */
  atencionN?: number;
  /** Horas de TRABAJO dentro del turno (activo+sin_pantalla+sin_cámara+fuera_cámara). */
  horasTurno: number;
  /** Primera hora que se conectó dentro del rango del turno, HH:MM; null si no hay datos. */
  entroHHMM: string | null;
  /** Última hora detectada dentro del rango del turno (primer_ingreso del último segmento), HH:MM. */
  salioHHMM: string | null;
  /** Minutos de tardanza respecto al horario asignado, pasada la tolerancia. null si
   *  no tiene horario asignado o no se registró ingreso. Positivo = llegó tarde. */
  tardeMin: number | null;
  /** ¿Pantalla y cámara cuentan en su nota? (su puesto se califica y no está exonerado). */
  califica: boolean;
  /** Su horario todavía no lo confirma RR. HH. ni su supervisor: no se le cuenta tarde. */
  horarioSinConfirmar?: boolean;
  /** Sale en gris, sin nota y fuera del promedio de su caja (posiciones, 19/11/2026):
   *  no está obligado a cámara/pantalla o solo es Admin. */
  sinNota?: boolean;
  /** Llamados de atención de Argos en el turno (nota v3). */
  llamados: number;
  /** Minutos fuera de su puesto en el turno: fuera de Cowork + salir antes (nota v3). */
  minFuera: number;
  /** Turno al que la persona está ASIGNADA por su horario (no por cuándo estuvo
   *  activa). "madrugada" 0-8, "am" 8-16, "pm" 16-24; null si no tiene horario. */
  turnoAsignado: "madrugada" | "am" | "pm" | null;
}

/** Turno asignado a partir de la hora de entrada (HH:MM). */
export function turnoDeEntrada(entrada: string | null): "madrugada" | "am" | "pm" | null {
  if (!entrada) return null;
  const h = Number(entrada.split(":")[0]);
  if (Number.isNaN(h)) return null;
  if (h < 8) return "madrugada";
  if (h < 16) return "am";
  return "pm";
}

// El EQUIPO de una persona a partir de su puesto (los UUIDs del campo cowork.equipo
// son salas, no equipos). Se agrupa en los equipos reales de la agencia.
const EQUIPO_POR_ROL: Record<string, string> = {
  "Chatter": "Chatters", "Chatter Supervisor": "Chatters",
  "PR": "PR", "Warming": "Warming",
  "Coordinador": "Editores", "Coordinador Supervisor": "Editores",
  "Finanzas": "Finanzas", "Closer": "Closers",
  "Operations Sales": "Operaciones", "admin": "Admin",
  "HHRR": "RRHH", "RRHH": "RRHH",
};
export function equipoDeRoles(roles: Set<string> | undefined): string {
  if (roles) for (const r of roles) { const e = EQUIPO_POR_ROL[r]; if (e) return e; }
  return "Otros";
}

interface FilaDia {
  user_id: string;
  seg_activo: number | string; seg_sin_pantalla: number | string;
  seg_sin_camara: number | string; seg_fuera_camara: number | string;
  juzgadas: number | string; juzgadas_ok: number | string;
}

type RpcDb = { rpc: (f: string, a: unknown) => Promise<{ data: unknown[] | null; error: { message: string } | null }> };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sinTipar = supabase as unknown as { from: (t: string) => any };

export function useTurnoPersonas(dia: string, hDesde: number, hHasta: number, habilitado: boolean) {
  const q = useQuery({
    enabled: habilitado,
    queryKey: ["argos-turno-personas", dia, hDesde, hHasta],
    staleTime: 60_000,
    queryFn: async (): Promise<PersonaTurno[]> => {
      const db = supabase as unknown as RpcDb;
      const { data, error } = await db.rpc("argos_dia_personas", { _dia: dia, _h_desde: hDesde, _h_hasta: hHasta });
      if (error) throw new Error(error.message);
      const filas = (data ?? []) as FilaDia[];
      if (filas.length === 0) return [];

      const ids = [...new Set(filas.map((f) => f.user_id))];
      // Rango del turno en Bogotá (para primer_ingreso / ultima_salida).
      const pad = (n: number) => String(n).padStart(2, "0");
      const inicioISO = `${dia}T${pad(hDesde)}:00:00-05:00`;
      const finISO = `${dia}T${pad(Math.min(hHasta, 23))}:${hHasta >= 24 ? "59" : "00"}:00-05:00`;
      const [perfRes, rolesRes, cfgRes, exo, horarios, segRes, nudgesRes, fueraRes] = await Promise.all([
        supabase.from("profiles").select("id, full_name, avatar_url, avatar_seed").in("id", ids),
        sinTipar.from("user_roles").select("user_id, role").in("user_id", ids),
        sinTipar.from("monitor_config").select("roles_calificados").eq("id", 1).maybeSingle(),
        cargarExoneracion(ids),
        cargarHorarios(ids, dia),
        // Para entró/salió dentro del turno: primer/último segmento de trabajo
        // (no cuenta pausa ni sin_conexion) en el rango.
        sinTipar.from("cowork_tiempo_segmentos")
          .select("user_id, started_at, seconds, estado")
          .in("user_id", ids)
          .in("estado", ["activo", "sin_pantalla", "sin_camara", "fuera_de_camara"])
          .gte("started_at", inicioISO)
          .lt("started_at", finISO)
          .order("started_at", { ascending: true }),
        // Nota v3 (18/11/2026): los llamados de atención de Argos…
        sinTipar.from("argos_nudges").select("user_id, escalado_at").in("user_id", ids)
          .gte("avisado_at", inicioISO).lt("avisado_at", finISO).limit(5000),
        // …y los ratos fuera de Cowork en su turno.
        sinTipar.from("cowork_fuera").select("user_id, desde, hasta").in("user_id", ids)
          .gte("desde", inicioISO).lt("desde", finISO).limit(5000),
      ]);
      const llamadosPor = new Map<string, { n: number; escalados: number }>();
      for (const n of (nudgesRes.data ?? []) as Array<{ user_id: string; escalado_at: string | null }>) {
        const c = llamadosPor.get(n.user_id) ?? { n: 0, escalados: 0 };
        c.n++;
        if (n.escalado_at) c.escalados++;
        llamadosPor.set(n.user_id, c);
      }
      const minFueraPor = new Map<string, number>();
      for (const x of (fueraRes.data ?? []) as Array<{ user_id: string; desde: string; hasta: string | null }>) {
        const ini = Date.parse(x.desde);
        const fin = x.hasta ? Date.parse(x.hasta) : Date.now();
        if (!Number.isFinite(ini) || fin <= ini) continue;
        minFueraPor.set(x.user_id, (minFueraPor.get(x.user_id) ?? 0) + Math.round((fin - ini) / 60_000));
      }
      // Primer / último minuto trabajado por persona dentro del turno.
      const horariosPorPers = new Map<string, { primero: Date; ultimo: Date }>();
      for (const s of (segRes.data ?? []) as Array<{ user_id: string; started_at: string; seconds: number }>) {
        const t0 = new Date(s.started_at);
        const t1 = new Date(t0.getTime() + Number(s.seconds) * 1000);
        const prev = horariosPorPers.get(s.user_id);
        if (!prev) horariosPorPers.set(s.user_id, { primero: t0, ultimo: t1 });
        else { if (t0 < prev.primero) prev.primero = t0; if (t1 > prev.ultimo) prev.ultimo = t1; }
      }
      const hhmmBogota = (d: Date): string =>
        d.toLocaleTimeString("es-CO", { timeZone: "America/Bogota", hour: "2-digit", minute: "2-digit", hour12: false });
      const perfilPor = new Map(((perfRes.data ?? []) as Array<{ id: string; full_name: string | null; avatar_url: string | null; avatar_seed: string | null }>).map((p) => [p.id, p]));
      const rolesPor = new Map<string, Set<string>>();
      for (const r of (rolesRes.data ?? []) as Array<{ user_id: string; role: string }>) {
        const s = rolesPor.get(r.user_id) ?? new Set<string>();
        s.add(r.role);
        rolesPor.set(r.user_id, s);
      }
      const rolesCalif: string[] | null = (cfgRes.data as { roles_calificados: string[] | null } | null)?.roles_calificados ?? null;
      const esCalificado = (id: string): boolean => {
        if (!rolesCalif || rolesCalif.length === 0) return true;
        const roles = rolesPor.get(id);
        if (!roles) return false;
        for (const r of roles) if (rolesCalif.includes(r)) return true;
        return false;
      };

      const personas: PersonaTurno[] = filas.map((f) => {
        // Segundos sobre el turno: pantalla compartida = activo + sin_cámara +
        // fuera_cámara; cámara bien = activo + sin_pantalla. El denominador es la
        // jornada menos la pausa libre (dentro de fraccionJornada).
        const segPantalla = Number(f.seg_activo) + Number(f.seg_sin_camara) + Number(f.seg_fuera_camara);
        const segCamara = Number(f.seg_activo) + Number(f.seg_sin_pantalla);
        const juz = Number(f.juzgadas), juzOk = Number(f.juzgadas_ok);
        // Calificado en cámara/pantalla si su rol se califica Y no está exonerado.
        // Por separado (19/11/2026): solo lo que su puesto pide.
        const califCamara = esCalificado(f.user_id) && calificaCamara(exo, f.user_id, rolesPor.get(f.user_id));
        const califPantalla = esCalificado(f.user_id) && calificaPantalla(exo, f.user_id, rolesPor.get(f.user_id));
        // Horas de trabajo dentro del turno + entrada/salida.
        const segTrabajoTurno = Number(f.seg_activo) + Number(f.seg_sin_pantalla) + Number(f.seg_sin_camara) + Number(f.seg_fuera_camara);
        // Nota v3 (18/11/2026): pantalla y cámara sobre el tiempo CONECTADO.
        // Lo MEDIDO se ve siempre (Alvaro, 18/11/2026: Daniel Ospina comparte y
        // salía «—»); a la nota solo entra si su puesto se califica.
        const pantallaMedida = fraccionConectado(segPantalla, segTrabajoTurno);
        const camaraMedida = fraccionConectado(segCamara, segTrabajoTurno);
        const pantallaPct = califPantalla ? pantallaMedida : undefined;
        const camaraPct = califCamara ? camaraMedida : undefined;
        const atencionPct = juz > 0 ? juzOk / juz : undefined;
        const perfil = perfilPor.get(f.user_id);
        const h = horariosPorPers.get(f.user_id);
        // Minutos tarde (si tiene horario asignado y se pasó la tolerancia).
        // Comparación SIEMPRE en hora Bogotá, no en la zona del navegador.
        const horPers = horarioDe(horarios, f.user_id);
        let tardeMin: number | null = null;
        // Sin horario confirmado por RR. HH./supervisor no hay «tarde» (19/11/2026).
        if (horPers.entrada && h && horPers.confirmado) {
          const [eh, em] = horPers.entrada.split(":").map(Number);
          const asignadoMin = eh * 60 + (em || 0);
          const [rh, rm] = hhmmBogota(h.primero).split(":").map(Number);
          const realMin = rh * 60 + rm;
          const dif = realMin - asignadoMin;
          tardeMin = dif > horPers.toleranciaMin ? dif : null;
        }
        // Salir antes: solo con el turno ya terminado (si sigue, puede volver).
        let minSalioAntes = 0;
        if (horPers.salida && h && hDesde === 0 && hHasta >= 24) {
          const [sh, sm] = horPers.salida.split(":").map(Number);
          const salidaMin = sh * 60 + (sm || 0);
          const [eh2] = (horPers.entrada ?? "00:00").split(":").map(Number);
          const nocturno = salidaMin <= eh2 * 60;
          const ahoraMin = (() => { const [a, b] = hhmmBogota(new Date()).split(":").map(Number); return a * 60 + b; })();
          const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
          const terminado = dia !== hoy || (!nocturno && ahoraMin >= salidaMin);
          if (terminado && !nocturno) {
            const [uh, um] = hhmmBogota(h.ultimo).split(":").map(Number);
            const antes = salidaMin - (uh * 60 + um);
            if (antes > 5) minSalioAntes = antes;
          }
        }
        const llamados = llamadosPor.get(f.user_id) ?? { n: 0, escalados: 0 };
        const nota = calcularNota({
          pantallaPct, camaraPct, atencionPct,
          tardeMin: horPers.entrada && horPers.confirmado ? tardeMin : undefined,
          llamados: llamados.n, escalados: llamados.escalados,
          minFuera: (minFueraPor.get(f.user_id) ?? 0) + minSalioAntes,
        });
        return {
          userId: f.user_id,
          nombre: perfil?.full_name?.trim() || "",
          avatarUrl: perfil?.avatar_url ?? null,
          avatarSeed: perfil?.avatar_seed ?? null,
          equipo: equipoDeRoles(rolesPor.get(f.user_id)),
          nota,
          // Sobre el tiempo CONECTADO (Alvaro, 18/11/2026: «si está conectado 10
          // minutos y los 10 compartió, eso es 100 %»).
          pantallaPct: pantallaMedida == null ? null : Math.round(pantallaMedida * 100),
          camaraPct: camaraMedida == null ? null : Math.round(camaraMedida * 100),
          califica: califCamara || califPantalla,
          llamados: llamados.n,
          minFuera: (minFueraPor.get(f.user_id) ?? 0) + minSalioAntes,
          atencionPct: atencionPct == null ? null : Math.round(atencionPct * 100),
          atencionN: juz,
          horasTurno: segTrabajoTurno / 3600,
          entroHHMM: h ? a12(hhmmBogota(h.primero)) : null,
          salioHHMM: h ? a12(hhmmBogota(h.ultimo)) : null,
          tardeMin,
          horarioSinConfirmar: !!horPers.entrada && !horPers.confirmado,
          turnoAsignado: turnoDeEntrada(horPers.entrada),
        };
      });

      // De PEOR a mejor (los sin nota, al final).
      personas.sort((a, b) => {
        if (a.nota.valor == null) return 1;
        if (b.nota.valor == null) return -1;
        return a.nota.valor - b.nota.valor;
      });
      return personas;
    },
  });

  return { personas: q.data ?? [], cargando: q.isLoading, error: (q.error as Error | null) ?? null };
}
