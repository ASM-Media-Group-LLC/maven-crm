// El servidor es común a todos los participantes de la llamada. Separar por
// persona deja a usuarios de una misma sala sin voz ni pantalla compartida.
export function urlDeLiveKit(_userId: string | null | undefined): string {
  return Deno.env.get("LIVEKIT_URL")!;
}
