// La autorización del puesto se verifica antes de firmar tokens o mutar sesiones.
type Base = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{data: unknown; error: unknown}> };
const salida = new Set(["leaveRoom", "leaveSession", "incognitoLeave", "salirDeMeetGrupal", "endBreak", "pausaAbierta"]);
const anfitrion = new Set(["barrerAsignacionesColgadas", "crearMeetGrupal", "terminarMeetGrupal", "approveScreenShare", "endSession", "getHostCode", "addRoom", "updateSession", "setAlertRules", "updateRoom", "closeRoom", "ackHostRequest", "resolveHostRequest"]);
export async function revisarPosicion(db: Base, uid: string, action: string, body: Record<string, unknown>): Promise<{ok:true;soloVideo?:true}|{ok:false;status:403|503;error:string}> {
  if (salida.has(action)) return {ok:true};
  const claves = new Set(["Cowork|*"]);
  if (anfitrion.has(action) || (action === "joinSession" && body.role === "host") || (action === "issueLiveKitToken" && body.purpose === "join_host_hub")) claves.add("N:cowork.abrir");
  if (action === "asignarSala") claves.add("N:cowork.miembros");
  const supervisa = action === "issueLiveKitToken" && ["preview_room", "monitor_room", "incognito_room"].includes(String(body.purpose));
  if (supervisa || action === "incognitoPing") claves.add("N:cowork.verpantallas");
  for (const clave of claves) {
    const {data,error} = await db.rpc("posicion_decision", {_uid:uid,_clave:clave});
    if (error || (data !== true && data !== false && data !== null)) return {ok:false,status:503,error:"No se pudo verificar el permiso de tu posición"};
    if (data === false || (clave === "N:cowork.miembros" && data !== true)) return {ok:false,status:403,error:"Tu posición no permite esta función de Cowork"};
  }
  if (supervisa) {
    const {data,error} = await db.rpc("cowork_posicion_ver_sala", {_session:body.sessionId,_room:body.roomId});
    if (error || (data !== true && data !== false && data !== null)) return {ok:false,status:503,error:"No se pudo verificar el alcance de tu posición"};
    // Una autorización visual permite exclusivamente el monitor aislado.
    if (data === false && body.purpose==="monitor_room" && body.roomId && body.roomId !== "hub") {
      const extra = await db.rpc("cowork_solo_video",{_session:body.sessionId,_room:body.roomId});
      if (extra.error) return {ok:false,status:503,error:"No se pudo comprobar el permiso visual"};
      if (extra.data===true) return {ok:true,soloVideo:true};
    }
    if (data === false) return {ok:false,status:403,error:"Esta sala está fuera de tu alcance de supervisión"};
  }
  // Etapa 3 de accesos (01/12/2026): con «Cowork obedece los accesos» prendido en la
  // empresa, entrar a una sala pedida (el anfitrión elige roomId) solo si la ve. null =
  // el interruptor está apagado y todo sigue como antes. Al participante el servidor
  // igual lo manda a su propia sala, que siempre ve.
  if (action === "issueLiveKitToken" && body.purpose === "join_room" && typeof body.roomId === "string" && body.roomId) {
    const {data,error} = await db.rpc("cowork_puede_entrar_sala", {_session:body.sessionId,_room:body.roomId});
    if (error || (data !== true && data !== false && data !== null)) return {ok:false,status:503,error:"No se pudo verificar a qué salas tienes acceso"};
    if (data === false) return {ok:false,status:403,error:"No tienes acceso a esta sala"};
  }
  // Revisión de accesos (01/12/2026): con el interruptor prendido, el anfitrión solo
  // cambia, cierra o asigna gente a una sala que ve; y entrar como anfitrión (con
  // código o por ser admin del sistema viejo) también exige ver alguna sala de ese Cowork.
  if (["updateRoom", "closeRoom", "asignarSala"].includes(action) && typeof body.roomId === "string" && body.roomId) {
    const {data,error} = await db.rpc("cowork_puede_entrar_sala", {_session:typeof body.sessionId === "string" ? body.sessionId : null,_room:body.roomId});
    if (error || (data !== true && data !== false && data !== null)) return {ok:false,status:503,error:"No se pudo verificar a qué salas tienes acceso"};
    if (data === false) return {ok:false,status:403,error:"No tienes acceso a esta sala"};
  }
  if (action === "joinSession" && body.role === "host" && typeof body.sessionId === "string") {
    const {data,error} = await db.rpc("cowork_puede_ser_anfitrion", {_session:body.sessionId});
    if (error || (data !== true && data !== false && data !== null)) return {ok:false,status:503,error:"No se pudo verificar a qué salas tienes acceso"};
    if (data === false) return {ok:false,status:403,error:"No tienes salas asignadas en este Cowork"};
  }
  return {ok:true};
}
