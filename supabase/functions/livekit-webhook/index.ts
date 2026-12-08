// LiveKit nos avisa cuando una grabación termina.
//
// POR QUÉ EXISTE: una grabación solo se cerraba bien si alguien apretaba
// Detener. Si se cerraba la pestaña o la reunión terminaba sola, la fila
// quedaba abierta: no se podía descargar y su archivo NO se borraba nunca
// (el vencimiento de 15 días solo mira filas cerradas). Hay un barrido que
// sondea cada 2 minutos, pero preguntar cada rato es peor que que te avisen.
//
// QUÉ HACE ESTA FUNCIÓN Y QUÉ NO: verifica que el aviso venga de LiveKit de
// verdad y dispara el MISMO barrido de siempre, apuntado a esa grabación.
// Toda la lógica de cierre (peso, destinatario, correo) vive en un solo
// lugar, en `recordings`. Acá no se duplica nada: si se duplicara, el día
// que cambie la regla de cierre habría dos verdades.
//
// EL SONDEO NO SE SACA. Un webhook que no llega no se reintenta: si en ese
// momento la función está caída o hay un deploy, el aviso se pierde y la
// grabación queda abierta para siempre, sin nadie que lo note. El barrido
// periódico es la red que atrapa eso — la misma razón por la que Stripe te
// dice que no confíes solo en sus webhooks.

import { WebhookReceiver } from "https://esm.sh/livekit-server-sdk@2.9.2?deps=@bufbuild/protobuf@1.10.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { usuarioDeIdentidad } from "../_shared/grabacion-al-drive.ts";
import { reunionEsperaAlInvitado } from "../_shared/meet-link.ts";

const PROJECT_URL = Deno.env.get("SUPABASE_URL")!;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    // El cuerpo CRUDO, sin parsear: la firma cubre los bytes exactos.
    // Parsearlo y volver a serializarlo cambiaría el orden de las claves y
    // la verificación fallaría.
    const crudo = await req.text();
    const auth = req.headers.get("Authorization") ?? "";

    const receiver = new WebhookReceiver(
      Deno.env.get("LIVEKIT_API_KEY")!,
      Deno.env.get("LIVEKIT_API_SECRET")!,
    );

    let evento;
    try {
      evento = await receiver.receive(crudo, auth);
    } catch (e) {
      // Firma inválida = no vino de nuestro LiveKit. Se contesta 401 y punto:
      // este endpoint es público (LiveKit no puede mandar un JWT nuestro), y
      // la firma es lo ÚNICO que lo protege.
      console.warn("[livekit-webhook] firma rechazada:", (e as Error).message);
      return json({ error: "Unauthorized" }, 401);
    }

    // Alguien entró a una sala: si se está grabando, queda anotado, para que la
    // copia de la grabación en el Drive se comparta con quien estuvo en la
    // llamada (grabaciones-al-drive). La función de la base no hace nada si la
    // sala no se está grabando, así que no hace falta preguntarlo antes.
    if (evento.event === "participant_joined") {
      const uid = usuarioDeIdentidad(evento.participant?.identity);
      const sala = evento.room?.name;
      if (!uid || !sala) return json({ ok: true, ignorado: "participant_joined sin usuario de Maven" });
      const admin = createClient(PROJECT_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
      const { error } = await admin.rpc("grabacion_anotar_participantes", { p_sala: sala, p_usuarios: [uid] });
      // Un fallo acá no se reintenta (contestar 200): el barrido y el Detener
      // vuelven a anotar a quien siga en la sala.
      if (error) console.warn("[livekit-webhook] anotar participante:", error.message);
      return json({ ok: true });
    }

    // Se vació una sala de llamada del Messenger: la llamada terminó. Antes nadie
    // la marcaba como terminada (cada uno cerraba su pestaña y listo), así que
    // tampoco quedaba en el chat. Al pasar a 'ended', la base deja el aviso
    // «Llamada de video · N min» en la conversación (llamada_al_chat).
    if (evento.event === "room_finished") {
      const sala = evento.room?.name;
      // COMO ZOOM (Alvaro, 03/12/2026): un Meet termina cuando sale el último y pasa
      // al historial. Menos «Mi sala» (personal) y las agendadas para más adelante.
      if (sala && sala.startsWith("meet_")) {
        const admin = createClient(PROJECT_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
        const ahora = new Date().toISOString();
        // ESPERA AL INVITADO (Alvaro, 08/12/2026): si nadie más llegó a entrar, la sala
        // vacía no es «la reunión terminó»: el link que se mandó tiene que seguir abriendo.
        const { data: reunion } = await admin.from("meet_rooms").select("id")
          .eq("livekit_room_name", sala).eq("status", "active").maybeSingle();
        if (!reunion) return json({ ok: true, ignorado: "meet que no está abierto" });
        const [equipo, invitados] = await Promise.all([
          admin.from("meet_room_members").select("*", { count: "exact", head: true }).eq("meet_room_id", reunion.id),
          admin.from("meet_guest_requests").select("*", { count: "exact", head: true }).eq("meet_room_id", reunion.id).eq("status", "admitted"),
        ]);
        // Si la cuenta falla, no se cierra: mejor una reunión abierta de más que un link muerto.
        if (equipo.error || invitados.error || reunionEsperaAlInvitado(equipo.count ?? 0, invitados.count ?? 0)) {
          return json({ ok: true, ignorado: "meet esperando al invitado" });
        }
        const { error } = await admin.from("meet_rooms")
          .update({ status: "ended", ended_at: ahora })
          .eq("livekit_room_name", sala).eq("status", "active").eq("personal", false)
          .or(`scheduled_for.is.null,scheduled_for.lte.${new Date(Date.now() + 15 * 60_000).toISOString()}`);
        if (error) console.warn("[livekit-webhook] cerrar meet:", error.message);
        return json({ ok: true });
      }
      if (!sala || !sala.startsWith("call-")) return json({ ok: true, ignorado: "room_finished de otra sala" });
      const admin = createClient(PROJECT_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
      const ahora = new Date().toISOString();
      const { error } = await admin.from("calls")
        .update({ call_status: "ended", end_time: ahora })
        .eq("room_id", sala)
        .in("call_status", ["ringing", "accepted"]);
      if (error) console.warn("[livekit-webhook] cerrar llamada:", error.message);
      await admin.from("call_participants")
        .update({ status: "missed", actualizado: ahora })
        .eq("status", "ringing")
        .in("call_id", (await admin.from("calls").select("id").eq("room_id", sala).gte("created_at", new Date(Date.now() - 12 * 3600_000).toISOString())).data?.map((c) => c.id) ?? []);
      return json({ ok: true });
    }

    // Solo interesa el fin de una grabación. `room_finished` no sirve acá:
    // el egress sigue cerrando el archivo unos segundos después de que la
    // sala muere, así que mirar el peso en ese momento da un valor parcial.
    if (evento.event !== "egress_ended") {
      return json({ ok: true, ignorado: evento.event });
    }

    const egressId = evento.egressInfo?.egressId;
    if (!egressId) return json({ ok: true, ignorado: "egress_ended sin egressId" });

    // El cierre lo hace `recordings`: es quien sabe firmar contra rec-server,
    // registrar al destinatario y mandar el correo.
    const r = await fetch(`${PROJECT_URL}/functions/v1/recordings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Cron-Token": Deno.env.get("RECORDINGS_CRON_TOKEN")!,
      },
      body: JSON.stringify({ action: "sweep", egress_id: egressId }),
    });
    const resultado = await r.json().catch(() => ({}));
    console.log(`[livekit-webhook] egress_ended ${egressId} ->`, JSON.stringify(resultado));

    // Si el cierre falla se devuelve error a propósito: LiveKit reintenta, y
    // si igual se pierde, el barrido de cada 2 minutos lo agarra después.
    if (!r.ok) return json({ error: "no se pudo cerrar", detalle: resultado }, 502);
    return json({ ok: true, ...resultado });
  } catch (e) {
    console.error("[livekit-webhook]", e);
    return json({ error: (e as Error).message ?? "unexpected error" }, 500);
  }
});
