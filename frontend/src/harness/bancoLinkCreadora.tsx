// /harness.html?ver=link-creadora[&tema=claro] → el Drive de la creadora por su
// link (30/11/2026, docs/link-creadora-drive.md), con datos de mentira: carpetas
// por día, fotos y videos con miniatura, una tanda con nota y comentarios.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { supabaseAnon } from "@/integrations/supabase/client";
import { DriveDeLaCreadora } from "@/components/aportar/drive/DriveDeLaCreadora";
import type { HijoDeCarpeta, InfoDelLink, Tanda } from "@/lib/aportar/api";

const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const TEMA = new URLSearchParams(location.search).get("tema") === "claro" ? "light" : "dark";

const COLORES = [["#f472b6", "#7c3aed"], ["#fb923c", "#e11d48"], ["#22d3ee", "#2563eb"], ["#a3e635", "#16a34a"], ["#facc15", "#ea580c"], ["#c084fc", "#db2777"]];
const foto = (i: number, alto = 480, ancho = 360) => `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${COLORES[i % 6][0]}"/><stop offset="1" stop-color="${COLORES[i % 6][1]}"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><circle cx="${ancho / 2}" cy="${alto * 0.42}" r="${ancho * 0.18}" fill="white" fill-opacity=".35"/></svg>`)}`;

const RAIZ = "raiz", EQUIPO = "equipo", HOY = "d-hoy", AYER = "d-ayer", VIAJE = "c-viaje";
const hace = (h: number) => new Date(Date.now() - h * 3600 * 1000).toISOString();
const dia = (h: number) => new Date(Date.now() - h * 3600 * 1000).toLocaleDateString("sv-SE", { timeZone: "America/Bogota" });
const base = { mime: null, size: null, estado: "listo", hijos: null, del_equipo: false, favorito: false, tanda_id: null, portada: null } as const;
const archivo = (id: string, nombre: string, i: number, h: number, extra: Partial<HijoDeCarpeta> = {}): HijoDeCarpeta => ({
  ...base, id, nombre, tipo: "archivo", mime: /\.(mov|mp4)$/i.test(nombre) ? "video/quicktime" : "image/jpeg",
  size: /\.(mov|mp4)$/i.test(nombre) ? 480_000_000 + i * 31_000_000 : 3_200_000 + i * 410_000, created_at: hace(h), ...extra,
});

const HIJOS: Record<string, HijoDeCarpeta[]> = {
  [RAIZ]: [
    { ...base, id: EQUIPO, nombre: "Del equipo", tipo: "carpeta", created_at: hace(300), hijos: 3, del_equipo: true },
    { ...base, id: HOY, nombre: dia(0), tipo: "carpeta", created_at: hace(2), hijos: 6, portada: "f1" },
    { ...base, id: AYER, nombre: dia(24), tipo: "carpeta", created_at: hace(26), hijos: 4, portada: "f7" },
    { ...base, id: VIAJE, nombre: "Viaje a Cartagena", tipo: "carpeta", created_at: hace(200), hijos: 12, portada: "f9", favorito: true },
  ],
  [HOY]: [
    archivo("f1", "IMG_4821.MOV", 0, 1, { tanda_id: "t1" }), archivo("f2", "IMG_4822.HEIC", 1, 1, { tanda_id: "t1", favorito: true }),
    archivo("f3", "IMG_4823.HEIC", 2, 1, { tanda_id: "t1" }), archivo("f4", "IMG_4830.MOV", 3, 1, { tanda_id: "t1" }),
    archivo("f5", "IMG_4831.HEIC", 4, 2, { tanda_id: "t1" }), archivo("f6", "IMG_4840.MOV", 5, 0.2, { tanda_id: "t2", estado: "procesando" }),
  ],
  [AYER]: [archivo("f7", "sesion_playa_01.jpg", 1, 26), archivo("f8", "sesion_playa_02.jpg", 2, 26), archivo("f10", "reel_borrador.mp4", 3, 27), archivo("f11", "sesion_playa_03.jpg", 4, 27)],
  [VIAJE]: [archivo("f9", "atardecer.jpg", 5, 200, { favorito: true }), archivo("f12", "hotel.mov", 0, 201)],
  [EQUIPO]: [archivo("e1", "Edición final reel.mp4", 2, 5), archivo("e2", "Portada aprobada.jpg", 3, 30), archivo("e3", "Guion semana 48.pdf", 4, 50, { mime: "application/pdf" })],
};
const TANDAS: Record<string, Tanda[]> = {
  [HOY]: [
    { id: "t1", nota: "Editar en vertical para Reels. Usar la canción que te mandé por WhatsApp y subir el viernes a las 6 PM.\nEl video IMG_4830 es para TikTok.", estado: "edicion", quien: null, created_at: hace(2), updated_at: hace(1), comentarios: 2, nuevos: 1 },
  ],
};
const RUTAS: Record<string, { id: string; nombre: string }[]> = {
  [RAIZ]: [{ id: RAIZ, nombre: "Alexprivate01" }],
  [HOY]: [{ id: RAIZ, nombre: "Alexprivate01" }, { id: HOY, nombre: dia(0) }],
  [AYER]: [{ id: RAIZ, nombre: "Alexprivate01" }, { id: AYER, nombre: dia(24) }],
  [VIAJE]: [{ id: RAIZ, nombre: "Alexprivate01" }, { id: VIAJE, nombre: "Viaje a Cartagena" }],
  [EQUIPO]: [{ id: RAIZ, nombre: "Alexprivate01" }, { id: EQUIPO, nombre: "Del equipo" }],
};
const TODOS = Object.values(HIJOS).flat().filter((h) => h.tipo === "archivo");
const indice = new Map(TODOS.map((h, i) => [h.id, i]));

function responder(action: string, b: Record<string, unknown>): unknown {
  switch (action) {
    case "listar": { const c = String(b.carpeta ?? RAIZ); return { carpeta: { id: c, nombre: RUTAS[c]?.[RUTAS[c].length - 1]?.nombre ?? "" }, ruta: RUTAS[c] ?? [], hijos: HIJOS[c] ?? [], tandas: TANDAS[c] ?? [] }; }
    case "miniaturas": return { urls: Object.fromEntries(((b.ids as string[]) ?? []).map((id) => [id, foto(indice.get(id) ?? 0)])) };
    case "abrir": case "vista": return { url: foto(indice.get(String(b.id)) ?? 0, 1600, 1200) };
    case "recientes": return { hijos: [...TODOS].sort((a, c) => c.created_at.localeCompare(a.created_at)).slice(0, 12) };
    case "favoritos": return { hijos: Object.values(HIJOS).flat().filter((h) => h.favorito) };
    case "buscar": return { hijos: TODOS.filter((h) => h.nombre.toLowerCase().includes(String(b.q ?? "").toLowerCase())) };
    case "papelera": return { hijos: [archivo("p1", "toma_movida.mov", 2, 40, { trashed_at: hace(30) })] };
    case "espacio": return { bytes: 128_400_000_000, archivos: 3412 };
    case "comentarios": return { comentarios: [
      { id: "c1", del_equipo: false, autor: "Alexprivate01", texto: "¿Le pueden poner subtítulos?", created_at: hace(1.5), nuevo: false },
      { id: "c2", del_equipo: true, autor: "Daniela (editora)", texto: "¡Claro! Sale el viernes con subtítulos 🙌", created_at: hace(0.5), nuevo: true },
    ] };
    case "mis_links": return { links: [{ token: "abc", tipo: "invitado", nombre: "Fotógrafo Juan", carpeta: "Viaje a Cartagena", created_at: hace(48), usado_at: hace(3), vence_at: hace(-24 * 6) }] };
    default: return { ok: true };
  }
}
Object.defineProperty(supabaseAnon, "functions", {
  configurable: true,
  get: () => ({ invoke: (_f: string, o: { body: Record<string, unknown> }) => new Promise((r) => setTimeout(() => r({ data: responder(String(o.body.action), o.body), error: null }), 120)) }),
});

const INFO: InfoDelLink = {
  existe: true, activo: true, tipo: "personal", permisos: { subir: true, ver: true, compartir: true, organizar: true },
  carpeta: "Alexprivate01", carpeta_id: RAIZ, creadora: "Alexprivate01", del_equipo_id: EQUIPO,
};

export function BancoLinkCreadora() {
  return (
    <ThemeProvider attribute="class" enableSystem storageKey={`banco-link-${TEMA}`} defaultTheme={TEMA}>
      <QueryClientProvider client={cliente}>
        <DriveDeLaCreadora token="banco" info={INFO} />
      </QueryClientProvider>
    </ThemeProvider>
  );
}
