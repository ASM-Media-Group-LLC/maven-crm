import { supabase } from "@/integrations/supabase/client";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "@/lib/conexionSupabase";
import { getPublicBaseUrl } from "@/lib/getPublicUrl";
import { ErrorConCodigo } from "@/lib/permisoDeLlamar";

// Llamar a la edge meet-room con la sesión de quien está en Maven. La usan
// «Invitar de afuera» (link directo de invitado) y «Agendar» de Meet.
// Un error de la edge sube como Error con su mensaje: un fallo no es «vacío».
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function invocarMeetRoom(action: string, payload: Record<string, unknown> = {}): Promise<any> {
  const { data: { session } } = await supabase.auth.getSession();
  const res = await fetch(`${SUPABASE_URL}/functions/v1/meet-room`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${session?.access_token}`,
    },
    body: JSON.stringify({ action, ...payload }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ErrorConCodigo(json.error || `HTTP ${res.status}`, typeof json.codigo === "string" ? json.codigo : null);
  return json;
}

/** ¿Esta sala admite link de invitado? Meet y llamadas del Messenger; Cowork no. */
export function salaAdmiteInvitados(sala: string | undefined | null): boolean {
  return !!sala && (sala.startsWith("meet_") || /^call-[0-9a-f-]{36}$/.test(sala));
}

/** UN SOLO LINK (Alvaro, 02/12/2026): lo que se comparte con gente de afuera
 *  es siempre el link directo /unirse/abc-defg-hjk (corto desde el 09/12/2026; escribe su nombre y entra),
 *  nunca /entrar/<código>. Las rutas /entrar siguen sirviendo para los links
 *  que ya se mandaron, pero nada nuevo las reparte. */
export async function linkParaCompartir(livekitRoom: string): Promise<string> {
  const r = await invocarMeetRoom("inviteLink", { livekitRoom });
  if (typeof r?.link !== "string" || !r.link) throw new Error("sin link");
  return `${getPublicBaseUrl()}/unirse/${r.link}`;
}
