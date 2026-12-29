import { beforeEach, describe, expect, it, vi } from "vitest";
import { buzon, leer, lista, operacion } from "@/lib/correo/pilotoMaven";

const invocar = vi.hoisted(() => vi.fn());
vi.mock(
  "@/integrations/supabase/client",
  () => ({ supabase: { functions: { invoke: invocar } } }),
);
vi.mock("@/lib/i18n", () => ({ traducir: (clave: string) => clave }));

describe("La bandeja original con el proveedor aislado", () => {
  beforeEach(() => {
    invocar.mockReset().mockImplementation(async (fn, { body }) => {
      expect(fn).toEqual("maven-mail");
      if (body.action === "propio") {
        return {
          data: {
            domain: "maven-ai.me",
            actor: "a",
            box: { id: "box-a", local_part: "prueba", user_id: "a" },
          },
        };
      }
      expect(body.box).toBe("box-a");
      const m = {
        id: "id",
        direction: body.sent ? "out" : "in",
        uid: 15,
        event_id: "a",
        peer: "otro@maven-ai.me",
        subject: "Turnos",
        created_at: "2026-01-01",
        unread: true,
      };
      if (body.action === "lista") return { data: { items: [m], total: 1 } };
      if (body.action === "abrir") {
        return { data: { ...m, body: "Hola", attachments: [] } };
      }
      return { data: { sent: true } };
    });
  });
  it.each([
    ["restricted", "restricted"],
    ["unknown", "unknown"],
    ["provider", "provider"],
    ["detalle privado", "sendUnconfirmed"],
  ])("explica %s sin reenviar ni exponer el error original", async (error, clave) => {
    invocar.mockResolvedValueOnce({
      data: { actor: "a", domain: "maven-ai.me", box: { id: "box-a", local_part: "prueba", user_id: "a" } },
    }).mockResolvedValueOnce({
      error: { context: new Response(JSON.stringify({ error }), { status: 400 }) },
    });
    await expect(operacion({ action: "send", to: ["prueba@example.org"], text: "Hola" }))
      .rejects.toThrow("mail.maven." + clave);
    expect(invocar).toHaveBeenCalledTimes(2);
  });
  it("muestra el buzón del titular y rechaza otra sesión", async () => {
    expect((await buzon("a"))?.email_address).toBe("prueba@maven-ai.me");
    await expect(buzon("b")).rejects.toThrow("mail.maven.forbidden");
  });
  it("distingue recibidos, enviados y la precarga de una lectura", async () => {
    expect((await lista("INBOX", 0)).messages[0].from).toBe("otro@maven-ai.me");
    expect((await lista("Enviado", 1)).messages[0].from).toBe(
      "prueba@maven-ai.me",
    );
    expect(invocar.mock.lastCall?.[1].body.offset).toBe(50);
    expect((await leer("id", true)).text).toBe("Hola");
    expect(invocar.mock.lastCall?.[1].body.peek).toBe(true);
    await leer("id", false);
    expect(invocar.mock.lastCall?.[1].body.peek).toBe(false);
  });
  it("mantiene el identificador al mover y canaliza los borradores sin llamar al proveedor anterior", async () => {
    const m = (await lista("Archive", 0)).messages[0];
    expect(m.uid).toBe(15);
    expect(m.messageId).toBe("<a@maven-ai.me>");
    for (const action of ["bulk", "save_draft", "delete_draft"]) {
      await operacion({ action, folder: "Borrador", box: "otro" });
      expect(invocar.mock.lastCall?.[1].body).toMatchObject({
        action,
        box: "box-a",
      });
    }
  });
  it("respeta el formato y no envía listas excesivas o adjuntos incompletos ni recurre a Zoho", async () => {
    const mail = {
      action: "send",
      to: ["otro@maven-ai.me"],
      subject: "Turnos",
      text: "Hola",
      html: "<b>Hola</b>",
    };
    for (
      const dato of [{ cc: Array(50).fill("otro@example.com") }, { attachments: [{}] }, {
        action: "schedule_send",
      }]
    ) {
      await expect(operacion({ ...mail, ...dato })).rejects.toThrow(
        "mail.maven.pilotLimit",
      );
    }
    expect(invocar).not.toHaveBeenCalled();
    const grupo = {to:[...mail.to,"tercero@example.org"],cc:["visible@example.org"],bcc:["privado@example.org"]};
    await operacion({...mail,...grupo});
    expect(invocar.mock.lastCall?.[1].body).toMatchObject(grupo);
    await operacion(mail);
    expect(invocar.mock.lastCall?.[1].body).toMatchObject({
      action: "enviar",
      body: "Hola",
      html: mail.html,
      to: mail.to[0],
    });
  });
});
