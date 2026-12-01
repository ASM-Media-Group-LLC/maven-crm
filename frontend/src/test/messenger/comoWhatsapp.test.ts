// Messenger como WhatsApp, ronda 4 (Alvaro, 01/12/2026).
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { puedoFijar, MAX_FIJADOS } from "@/hooks/useExtrasDelChat";
import { resumenDeMensaje } from "@/pages/messenger/components/BarraDeFijados";

const RAIZ = process.cwd();
const t = (k: string) => k;
const leer = (p: string) => readFileSync(`${RAIZ}/frontend/src/${p}`, "utf8");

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
    const sql = readFileSync(`${RAIZ}/supabase/migrations/20261201120000_messenger_como_whatsapp.sql`, "utf8");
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
    expect(leer("pages/messenger/components/MessageBubble.tsx")).toMatch(/\{isMe && \(\s*<DropdownMenuItem onClick=\{\(\) => extras\.abrirInfo/);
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
