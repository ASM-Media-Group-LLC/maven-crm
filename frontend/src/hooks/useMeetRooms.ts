import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "@/lib/conexionSupabase";
import { ErrorConCodigo } from "@/lib/permisoDeLlamar";

export interface MeetRoom {
  id: string;
  code: string;
  name: string;
  livekit_room_name: string;
  created_at?: string;
  isHost?: boolean;
  pinned?: boolean;
  /** 'active' o 'ended' (terminada: va al historial). */
  status?: string;
  scheduled_for?: string | null;
  ended_at?: string | null;
  /** «Mi sala»: la sala fija de la persona (03/12/2026). */
  personal?: boolean;
}

async function invokeMeet(action: string, payload: Record<string, unknown> = {}) {
  const { data: { session } } = await supabase.auth.getSession();
  const res = await fetch(
    `${SUPABASE_URL}/functions/v1/meet-room`,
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
  const json = await res.json();
  // El código (02/12/2026: «tu Posición no permite crear reuniones») lo traduce la pantalla.
  if (!res.ok) throw new ErrorConCodigo(json.error || "Request failed", typeof json.codigo === "string" ? json.codigo : null);
  return json;
}

// Reuniones ad-hoc (Meet). La llamada en sí la sigue manejando /call/:roomName
// con `livekit-token`; este hook solo administra las reuniones.
export function useMeetRooms() {
  const [myRooms, setMyRooms] = useState<MeetRoom[]>([]);
  const [historial, setHistorial] = useState<MeetRoom[]>([]);
  const [loading, setLoading] = useState(true);
  // Un fallo no es «vacío» (29/11/2026): si la lista no llega, la portada lo dice
  // y ofrece reintentar en vez de mostrar «no tienes reuniones».
  const [error, setError] = useState(false);

  // La lista sale de MIS membresías (meet_room_members), no de lo que yo creé:
  // una reunión que me pasaron por código también me queda a mano, con el nombre
  // que le puso su anfitrión. Orden: primero las fijadas, después el orden que
  // yo haya armado, y al final las más nuevas.
  const refresh = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setMyRooms([]); setLoading(false); return; }

    const { data, error: fallo } = await supabase
      .from("meet_room_members")
      // Abiertas Y terminadas (03/12/2026, como Zoom): las terminadas son el historial.
      .select("pinned, sort_order, joined_at, meet_rooms!inner(id, code, name, livekit_room_name, created_at, created_by, status, scheduled_for, ended_at, personal)")
      .eq("user_id", user.id)
      .order("joined_at", { ascending: false })
      .limit(200);

    if (fallo || data == null) { setError(true); setLoading(false); return; }
    setError(false);

    const filas = (data as any[]) || [];
    filas.sort((a, b) => {
      if (!!b.pinned !== !!a.pinned) return b.pinned ? 1 : -1;
      const ao = a.sort_order ?? Number.MAX_SAFE_INTEGER;
      const bo = b.sort_order ?? Number.MAX_SAFE_INTEGER;
      if (ao !== bo) return ao - bo;
      return String(b.joined_at).localeCompare(String(a.joined_at));
    });

    const todas: MeetRoom[] = filas.map((f) => ({
      id: f.meet_rooms.id,
      code: f.meet_rooms.code,
      name: f.meet_rooms.name,
      livekit_room_name: f.meet_rooms.livekit_room_name,
      created_at: f.meet_rooms.created_at,
      isHost: f.meet_rooms.created_by === user.id,
      pinned: !!f.pinned,
      status: f.meet_rooms.status,
      scheduled_for: f.meet_rooms.scheduled_for ?? null,
      ended_at: f.meet_rooms.ended_at ?? null,
      personal: !!f.meet_rooms.personal,
    }));
    // myRooms sigue siendo SOLO las abiertas (el resto de Maven la usa así);
    // las terminadas van aparte, como historial (03/12/2026).
    setMyRooms(todas.filter((r) => r.status !== "ended"));
    setHistorial(todas.filter((r) => r.status === "ended")
      .sort((x, y) => String(y.ended_at ?? y.created_at).localeCompare(String(x.ended_at ?? x.created_at))));
    setLoading(false);
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const createRoom = useCallback(async (name?: string): Promise<MeetRoom> => {
    const res = await invokeMeet("create", { name });
    await refresh();
    return { ...res.room, isHost: true };
  }, [refresh]);

  const joinByCode = useCallback(async (code: string): Promise<MeetRoom> => {
    const res = await invokeMeet("joinByCode", { code });
    return res.room;
  }, []);

  const resolveByLivekitRoom = useCallback(async (livekitRoom: string): Promise<MeetRoom> => {
    const res = await invokeMeet("resolve", { livekitRoom });
    return res.room;
  }, []);

  const renameRoom = useCallback(async (id: string, name: string) => {
    await invokeMeet("rename", { id, name });
    await refresh();
  }, [refresh]);

  const setPinned = useCallback(async (id: string, pinned: boolean) => {
    await invokeMeet("setPinned", { id, pinned });
    await refresh();
  }, [refresh]);

  // Guarda el orden que armó el usuario arrastrando. Se manda la lista completa:
  // el índice ES el orden, así no hay que reconciliar posiciones sueltas.
  const reorder = useCallback(async (orderedIds: string[]) => {
    await invokeMeet("reorder", { orderedIds });
  }, []);

  /** «Mi sala»: la sala fija; si no existe, la edge la crea. */
  const miSala = useCallback(async (): Promise<MeetRoom> => {
    const res = await invokeMeet("miSala");
    await refresh();
    return { ...res.room, isHost: true, personal: true };
  }, [refresh]);

  const endRoom = useCallback(async (id: string) => {
    await invokeMeet("end", { id });
    await refresh();
  }, [refresh]);

  return {
    myRooms, setMyRooms, historial, loading, error,
    createRoom, joinByCode, resolveByLivekitRoom, renameRoom, setPinned, reorder, endRoom, refresh, miSala,
  };
}
