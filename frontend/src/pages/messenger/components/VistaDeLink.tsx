import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

// VISTA PREVIA DE LINKS COMO WHATSAPP (Alvaro, 04/12/2026): el primer link de un
// mensaje muestra arriba el título, la descripción y la imagen de la página. Lo
// lee la edge messenger-vista-link (con sus frenos de seguridad) y queda guardado
// en chat_vistas_link, así cada página se lee una vez y no una por persona.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sinTipar = supabase as unknown as { from: (t: string) => any };

interface Vista { url: string; ok: boolean; titulo: string | null; descripcion: string | null; imagen: string | null; sitio: string | null }

/** El primer link http(s) del texto que merece vista previa (no los de Maven, que
 *  ya se abren adentro). */
export function primerLink(texto: string | null | undefined): string | null {
  if (!texto) return null;
  for (const m of texto.matchAll(/https?:\/\/[^\s<>"']+/gi)) {
    const limpio = m[0].replace(/[),.;:!?]+$/, "");
    try {
      const u = new URL(limpio);
      if (/(^|\.)maven-ai\.me$/i.test(u.hostname)) continue;
      return u.href;
    } catch { /* sigue */ }
  }
  return null;
}

export default function VistaDeLink({ url, esMio }: { url: string; esMio: boolean }) {
  const q = useQuery({
    queryKey: ["chat-vista-link", url],
    staleTime: 60 * 60 * 1000,
    retry: false,
    queryFn: async (): Promise<Vista | null> => {
      const { data } = await sinTipar.from("chat_vistas_link").select("*").eq("url", url).maybeSingle();
      if (data) return data as Vista;
      const r = await supabase.functions.invoke("messenger-vista-link", { body: { url } });
      return (r.data as Vista | null) ?? null;
    },
  });
  const v = q.data;
  if (!v?.ok || !v.titulo) return null;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}
      className={cn("mb-1.5 block overflow-hidden rounded-lg no-underline", esMio ? "bg-primary-foreground/[0.08]" : "bg-foreground/[0.05]")}>
      {v.imagen && (
        <img src={v.imagen} alt="" loading="lazy" referrerPolicy="no-referrer"
          onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }}
          className="max-h-40 w-full object-cover" />
      )}
      <span className="block px-3 py-2">
        <span className="line-clamp-2 block text-sm font-semibold leading-snug">{v.titulo}</span>
        {v.descripcion && <span className="mt-0.5 line-clamp-2 block text-xs opacity-75">{v.descripcion}</span>}
        {v.sitio && <span className="mt-1 block text-[11px] uppercase tracking-wide opacity-60">{v.sitio}</span>}
      </span>
    </a>
  );
}
