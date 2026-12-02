// Messenger como WhatsApp, ronda 4 (Alvaro, 01/12/2026).
import { describe, expect, it } from "vitest";
import { puedoFijar, MAX_FIJADOS } from "@/hooks/useExtrasDelChat";
import { resumenDeMensaje } from "@/pages/messenger/components/BarraDeFijados";

// Las fuentes con import.meta.glob (?raw): el tsconfig de la app no trae Node.
type Glob = { glob: (p: string | string[], o: Record<string, unknown>) => Record<string, string> };
const fuentes = (import.meta as unknown as Glob).glob(
  [
    "/frontend/src/pages/messenger/components/MessageBubble.tsx",
    "/frontend/src/pages/messenger/components/TextoDeNotaDeVoz.tsx",
    "/frontend/src/pages/messenger/NewChatModal.tsx",
    "/frontend/src/lib/posiciones/catalogo.ts",
    "/supabase/migrations/20261201160719_messenger_como_whatsapp.sql",
  ],
  { query: "?raw", import: "default", eager: true },
);
const fuente = (fin: string) => Object.entries(fuentes).find(([ruta]) => ruta.endsWith(fin))?.[1] ?? "";
const t = (k: string) => k;
const leer = (p: string) => fuente(p);

describe("fijar mensajes arriba", () => {
  const grupo = (rol: string) => ({ type: "group", participants: [{ user_id: "yo", role: rol }, { user_id: "otro", role: "admin" }] });
  it("en grupos solo los admins del grupo", () => {
    expect(puedoFijar(grupo("admin"), "yo")).toBe(true);
    expect(puedoFijar(grupo("member"), "yo")).toBe(false);
  });
  it("en chats de dos, cualquiera de los dos; quien no está, nadie", () => {
    const dm = { type: "direct", participants: [{ user_id: "yo", role: "member" }, { user_id: "otro", role: "admin" }] };
    expect(puedoFijar(dm, "yo")).toBe(true);
    expect(puedoFijar(dm, "extraño")).toBe(false);
    expect(puedoFijar(null, "yo")).toBe(false);
  });
  it("como WhatsApp: hasta 3, y la base saca al más viejo", () => {
    expect(MAX_FIJADOS).toBe(3);
    const sql = fuente("20261201160719_messenger_como_whatsapp.sql");
    expect(sql).toMatch(/order by fijado_at desc offset 3/);
    expect(sql).toMatch(/c\.type <> 'group' or p\.role = 'admin'/);
  });
});

describe("resumen de un mensaje en la barrita y en Destacados", () => {
  it("texto, foto, nota de voz y archivo", () => {
    expect(resumenDeMensaje({ content: "  hola\n mundo ", type: "text", file_name: null }, t)).toBe("hola mundo");
    expect(resumenDeMensaje({ content: "", type: "image", file_name: "a.png" }, t)).toBe("messenger.extras.foto");
    expect(resumenDeMensaje({ content: null, type: "file", file_name: "voice-note-1-3s.webm" }, t)).toBe("messenger.extras.notaDeVoz");
    expect(resumenDeMensaje({ content: null, type: "file", file_name: "factura.pdf" }, t)).toBe("factura.pdf");
  });
});

describe("decisiones del dueño", () => {
  it("«Info» solo en mis propios mensajes", () => {
    const burbuja = leer("pages/messenger/components/MessageBubble.tsx");
    // Solo mis mensajes ya confirmados; el menú y los ✓ usan el mismo `abrirInfo`.
    expect(burbuja).toMatch(/const abrirInfo = isMe && confirmado && abrirInfoCtx/);
    expect(burbuja).toMatch(/\{abrirInfo && \(\s*<DropdownMenuItem onClick=\{abrirInfo\}/);
    expect(burbuja).toMatch(/onAbrirInfo=\{abrirInfo\}/);
  });
  it("audios a texto solo bajo pedido (botón), nunca automático", () => {
    const burbuja = leer("pages/messenger/components/TextoDeNotaDeVoz.tsx");
    expect(burbuja).toMatch(/useState<"nada"/);
    expect(burbuja).not.toMatch(/useEffect/);
  });
  it("la difusión depende del permiso de la Posición", () => {
    expect(leer("pages/messenger/NewChatModal.tsx")).toMatch(/canFunction\("N:msg\.difusion", isAdmin\)/);
    expect(leer("lib/posiciones/catalogo.ts")).toContain('"clave": "N:msg.difusion"');
  });
});
