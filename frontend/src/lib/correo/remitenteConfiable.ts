// ¿Las imágenes de este correo se cargan solas? (Alvaro, 01/12/2026: «a veces me
// meto al correo y las imágenes no sirven» — era el logo de la firma de Grace,
// bloqueado por ser de internet.) Sí, si quien lo manda es «gente conocida»:
//   · de mi mismo dominio (mi empresa),
//   · alguien a quien ya le escribí (está en mi carpeta de Enviados),
//   · alguien con quien me escribo seguido: ya me mandó 3 o más correos y los abrí
//     (el buzón de Maven casi no guarda Enviados; Grace tenía 84 en la bandeja),
//   · o alguien que marqué con «Siempre mostrar de este remitente».
// Con desconocidos siguen bloqueadas: un <img> remoto le confirma al que manda
// que abrí el correo (eso es un píxel de rastreo).
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

const CLAVE = "maven.correo.imagenesSiempre";
const CARPETAS_ENVIADOS = ["Enviado", "Enviados", "Sent", "Sent Items", "Sent Messages", "[Gmail]/Sent Mail", "INBOX.Sent"];

/** «Grace <grace@unlok.me>» → «grace@unlok.me». */
export function direccionDe(remitente: string | null | undefined): string {
  const s = (remitente ?? "").trim();
  const m = s.match(/<([^<>\s]+@[^<>\s]+)>/);
  return (m ? m[1] : s).toLowerCase().replace(/^mailto:/, "");
}

export function dominioDe(direccion: string): string {
  return direccion.split("@")[1]?.toLowerCase() ?? "";
}

function guardados(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(CLAVE) ?? "[]") as string[]); } catch { return new Set(); }
}

/** Mismo dominio o marcado a mano: se sabe sin preguntarle a la base. */
export function confiableSinConsultar(remitente: string | null | undefined, miCorreo: string | null | undefined): boolean {
  const de = direccionDe(remitente);
  if (!de.includes("@")) return false;
  const yo = direccionDe(miCorreo);
  if (yo.includes("@") && dominioDe(de) === dominioDe(yo)) return true;
  return guardados().has(de);
}

const yaLeEscribi = new Map<string, Promise<boolean>>();
function leEscribi(direccion: string): Promise<boolean> {
  let p = yaLeEscribi.get(direccion);
  if (!p) {
    p = (async () => {
      const limpia = direccion.replace(/[%_]/g, "");
      const [enviados, recibidos] = await Promise.all([
        supabase.from("mail_messages").select("id").in("folder", CARPETAS_ENVIADOS).ilike("to_addr", `%${limpia}%`).limit(1),
        supabase.from("mail_messages").select("id").ilike("from_addr", `%${limpia}%`).eq("unread", false).limit(3),
      ]);
      return (enviados.data?.length ?? 0) > 0 || (recibidos.data?.length ?? 0) >= 3;
    })().catch(() => false);
    yaLeEscribi.set(direccion, p);
  }
  return p;
}

export function useRemitenteConfiable(remitente: string | undefined, miCorreo: string | undefined, hayImagenes: boolean) {
  const [si, setSi] = useState(() => confiableSinConsultar(remitente, miCorreo));
  useEffect(() => {
    const sinConsultar = confiableSinConsultar(remitente, miCorreo);
    setSi(sinConsultar);
    if (sinConsultar || !hayImagenes) return;
    const de = direccionDe(remitente);
    if (!de.includes("@")) return;
    let vivo = true;
    void leEscribi(de).then((ok) => { if (vivo && ok) setSi(true); });
    return () => { vivo = false; };
  }, [remitente, miCorreo, hayImagenes]);

  const siempre = useCallback(() => {
    const de = direccionDe(remitente);
    if (!de.includes("@")) return;
    const s = guardados(); s.add(de);
    try { localStorage.setItem(CLAVE, JSON.stringify([...s].slice(-500))); } catch { /* sin almacenamiento */ }
    setSi(true);
  }, [remitente]);

  return { si, siempre };
}
