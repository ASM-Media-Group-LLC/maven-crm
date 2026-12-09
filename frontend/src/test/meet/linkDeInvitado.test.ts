import { describe, it, expect } from "vitest";
// La edge es Deno, pero el helper es WebCrypto puro: el test lo importa directo
// (mismo patrón que test/correo/bodystructure.test.ts).
import {
  firmarLink, verificarLink, vencimientoDelLink, sirveParaReusar, nombreDeInvitado, correosDeInvitacion, reunionEsperaAlInvitado,
} from "../../../../supabase/functions/_shared/meet-link";
import { formaDeLink } from "@/hooks/useMeetLink";
import { salaAdmiteInvitados } from "@/lib/meetLinkInvitado";
import webhook from "../../../../supabase/functions/livekit-webhook/index.ts?raw";

// Alvaro (17/11/2026): «el invitado abre un link, escribe su nombre y entra».
// Estas son las guardas de que ese link no se pueda inventar ni abrir otra sala.

const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const SECRETO = "secreto-de-prueba-0123456789";

describe("link de invitado: firma", () => {
  it("un link firmado se verifica y devuelve el id de la fila", async () => {
    const link = await firmarLink(ID, SECRETO);
    expect(formaDeLink(link)).toBe(true);
    expect(await verificarLink(link, SECRETO)).toBe(ID);
  });

  it("con otro secreto, o tocando un carácter, no abre nada", async () => {
    const link = await firmarLink(ID, SECRETO);
    expect(await verificarLink(link, "otro-secreto")).toBeNull();
    const ultimo = link.slice(-1) === "A" ? "B" : "A";
    expect(await verificarLink(link.slice(0, -1) + ultimo, SECRETO)).toBeNull();
    // Cambiar el id (para apuntar a otra fila) rompe la firma.
    const otroId = (link[0] === "a" ? "b" : "a") + link.slice(1);
    expect(await verificarLink(otroId, SECRETO)).toBeNull();
  });

  it("lo que no tiene forma de link ni se intenta", async () => {
    for (const malo of ["", "ABC234", "meet_abc", null, 123, `${"0".repeat(32)}.corto`]) {
      expect(await verificarLink(malo, SECRETO)).toBeNull();
    }
  });
});

describe("link de invitado: vencimiento", () => {
  const ahora = new Date("2026-11-17T15:00:00Z");
  it("llamada del Messenger: 12 h de tope (02/12/2026); Meet: 7 días o 12 h tras la hora agendada", () => {
    expect(vencimientoDelLink("llamada", ahora).toISOString()).toBe("2026-11-18T03:00:00.000Z");
    expect(vencimientoDelLink("meet", ahora).toISOString()).toBe("2026-11-24T15:00:00.000Z");
    const lejos = new Date("2026-12-20T15:00:00Z");
    expect(vencimientoDelLink("meet", ahora, lejos).toISOString()).toBe("2026-12-21T03:00:00.000Z");
  });
  it("no se reusa un link al que le queda menos de una hora", () => {
    expect(sirveParaReusar(new Date(ahora.getTime() + 30 * 60_000), ahora)).toBe(false);
    expect(sirveParaReusar(new Date(ahora.getTime() + 2 * 3600_000), ahora)).toBe(true);
  });
});

describe("link de invitado: datos del invitado", () => {
  it("el nombre se limpia y tiene que tener al menos 2 letras", () => {
    expect(nombreDeInvitado("  Ana   María  ")).toBe("Ana María");
    expect(nombreDeInvitado("<b>Jo</b>")).toBe("bJo/b");
    expect(nombreDeInvitado("a")).toBeNull();
    expect(nombreDeInvitado("x".repeat(80))).toHaveLength(40);
  });
  it("correos: válidos, sin repetir y con tope", () => {
    expect(correosDeInvitacion("a@b.com, A@B.com; malo, c@d.co")).toEqual(["a@b.com", "c@d.co"]);
    expect(correosDeInvitacion(Array.from({ length: 40 }, (_, i) => `p${i}@x.com`))).toHaveLength(25);
  });
  it("solo Meet y llamadas del Messenger admiten invitados; Cowork no", () => {
    expect(salaAdmiteInvitados("meet_ab12cd34ef56")).toBe(true);
    expect(salaAdmiteInvitados(`call-${ID}`)).toBe(true);
    expect(salaAdmiteInvitados("cowork_hub_1234abcd")).toBe(false);
    expect(salaAdmiteInvitados("room-123")).toBe(false);
  });
});

// Alvaro (08/12/2026): «me mandan estos links y dice que están expirados». Quien creaba
// la reunión salía un momento, la sala quedaba vacía y la reunión se cerraba sola a los
// 2 minutos: el link moría antes de que el invitado lo abriera.
describe("la reunión espera al invitado", () => {
  it("si solo entró quien la creó, la sala vacía NO termina la reunión", () => {
    expect(reunionEsperaAlInvitado(1, 0)).toBe(true);
    expect(reunionEsperaAlInvitado(0, 0)).toBe(true);
  });
  it("si ya hubo reunión (dos o más), termina al salir el último, como Zoom", () => {
    expect(reunionEsperaAlInvitado(2, 0)).toBe(false);
    expect(reunionEsperaAlInvitado(1, 1)).toBe(false);
  });
  it("el aviso de sala vacía lo consulta antes de cerrar, y si la cuenta falla no cierra", () => {
    const i = webhook.indexOf("reunionEsperaAlInvitado(equipo.count ?? 0, invitados.count ?? 0)");
    expect(i).toBeGreaterThan(0);
    expect(i).toBeLessThan(webhook.indexOf('.update({ status: "ended", ended_at: ahora })'));
    expect(webhook).toContain("equipo.error || invitados.error ||");
  });
});

// ── LINK CORTO (Alvaro, 09/12/2026) ─────────────────────────────────────────
// «Que no sea grandote, un montón de números y letras sin sentido… que sea
// fácil entrar.» Lo que se comparte es /unirse/abc-defg-hjk.
import {
  firmarLinkCorto, letrasDeLinkCorto, resolverLink, tieneFormaDeLink as formaEnServidor, LETRAS_DEL_LINK,
} from "../../../../supabase/functions/_shared/meet-link";
import { tieneFormaDeLink as formaEnPantalla } from "@/lib/invitadoDeAfuera";
import { parseJoinInput } from "@/lib/meetJoinInput";
import meetRoom from "../../../../supabase/functions/meet-room/index.ts?raw";
import meetGuest from "../../../../supabase/functions/meet-guest/index.ts?raw";

const OTRO = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const TERCERO = "3fa85f64-5717-4562-b3fc-2c963f66afa6";
const recientes = (ids: string[]) => async () => ids;

describe("link corto: cómo se ve", () => {
  it("son diez letras en tres grupos, sin números, vocales ni «l»", async () => {
    const link = await firmarLinkCorto(ID, SECRETO);
    expect(link).toMatch(/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/);
    expect(link).not.toMatch(/[aeioul0-9]/);
    expect(link.length).toBe(12);
    for (const letra of link.replace(/-/g, "")) expect(LETRAS_DEL_LINK).toContain(letra);
  });

  it("el mismo link siempre da el mismo texto, y links distintos dan textos distintos", async () => {
    expect(await firmarLinkCorto(ID, SECRETO)).toBe(await firmarLinkCorto(ID, SECRETO));
    expect(await firmarLinkCorto(ID, SECRETO)).not.toBe(await firmarLinkCorto(OTRO, SECRETO));
    expect(await firmarLinkCorto(ID, SECRETO)).not.toBe(await firmarLinkCorto(ID, "otro-secreto"));
  });

  it("es mucho más corto que el de antes", async () => {
    expect((await firmarLinkCorto(ID, SECRETO)).length).toBeLessThan((await firmarLink(ID, SECRETO)).length / 5);
  });
});

describe("link corto: todas las formas de entrar", () => {
  it("abre tal cual se copió", async () => {
    const link = await firmarLinkCorto(ID, SECRETO);
    expect(await resolverLink(link, SECRETO, recientes([OTRO, ID, TERCERO]))).toBe(ID);
  });

  it("abre escrito a mano: mayúsculas, espacios, sin guiones, con puntos", async () => {
    const link = await firmarLinkCorto(ID, SECRETO);
    const letras = link.replace(/-/g, "");
    const formas = [
      link.toUpperCase(),
      letras,
      letras.toUpperCase(),
      link.replace(/-/g, " "),
      `  ${link}  `,
      link.replace(/-/g, "."),
      link.replace(/-/g, "–"),
      `${letras.slice(0, 5)} ${letras.slice(5)}`,
    ];
    for (const f of formas) {
      expect(formaEnPantalla(f), f).toBe(true);
      expect(await resolverLink(f, SECRETO, recientes([ID])), f).toBe(ID);
    }
  });

  it("los links largos que ya se mandaron siguen abriendo, sin buscar en la lista", async () => {
    const largo = await firmarLink(ID, SECRETO);
    let busco = false;
    expect(await resolverLink(largo, SECRETO, async () => { busco = true; return []; })).toBe(ID);
    expect(busco).toBe(false);
  });

  it("un link corto de una reunión que no está en la lista no abre nada", async () => {
    const link = await firmarLinkCorto(ID, SECRETO);
    expect(await resolverLink(link, SECRETO, recientes([OTRO, TERCERO]))).toBeNull();
    expect(await resolverLink(link, SECRETO, recientes([]))).toBeNull();
  });

  it("con una letra cambiada, o con otro secreto, no abre nada", async () => {
    const link = await firmarLinkCorto(ID, SECRETO);
    const cambiada = (link[0] === "b" ? "c" : "b") + link.slice(1);
    expect(await resolverLink(cambiada, SECRETO, recientes([ID]))).toBeNull();
    expect(await resolverLink(link, "otro-secreto", recientes([ID]))).toBeNull();
    expect(await resolverLink(link, "", recientes([ID]))).toBeNull();
  });

  it("lo que no tiene forma de link ni se busca", async () => {
    let busco = false;
    const lista = async () => { busco = true; return [ID]; };
    for (const malo of ["", "ABC234", "meet_abc", "abc-defg-hij", "bcd-fghj-km", "bcd-fghj-kmnp", "bcd-fgh1-kmn", null, 123, undefined]) {
      expect(await resolverLink(malo, SECRETO, lista), String(malo)).toBeNull();
      expect(letrasDeLinkCorto(malo)).toBeNull();
    }
    expect(busco).toBe(false);
  });

  it("un id raro en la lista no rompe la búsqueda", async () => {
    const link = await firmarLinkCorto(ID, SECRETO);
    expect(await resolverLink(link, SECRETO, recientes(["no-es-un-id", "", ID]))).toBe(ID);
  });

  it("la pantalla y el servidor reconocen exactamente lo mismo", async () => {
    const corto = await firmarLinkCorto(ID, SECRETO);
    const largo = await firmarLink(ID, SECRETO);
    const casos = [corto, corto.toUpperCase(), corto.replace(/-/g, ""), largo, "", "ABC234", "abc-defg-hij", "meet_ab12", `${corto}x`, corto.slice(1)];
    for (const c of casos) expect(formaEnPantalla(c), c).toBe(formaEnServidor(c));
    expect(formaDeLink(corto)).toBe(true);
    expect(formaDeLink(largo)).toBe(true);
  });
});

describe("link corto: pegarlo en «Entrar con un link o un código»", () => {
  it("el link completo, con o sin https, y con cosas detrás", async () => {
    const corto = await firmarLinkCorto(ID, SECRETO);
    for (const pegado of [
      `https://app.maven-ai.me/unirse/${corto}`,
      `app.maven-ai.me/unirse/${corto}`,
      `/unirse/${corto}`,
      `https://app.maven-ai.me/unirse/${corto}?desde=whatsapp`,
      `Te espero aquí: https://app.maven-ai.me/unirse/${corto}`,
      `https://app.maven-ai.me/unirse/${await firmarLink(ID, SECRETO)}`,
    ]) {
      expect(parseJoinInput(pegado).enlace, pegado).toBeTruthy();
    }
  });

  it("solo las letras también sirven, y no se confunden con el código de 6", async () => {
    const corto = await firmarLinkCorto(ID, SECRETO);
    expect(parseJoinInput(corto)).toEqual({ enlace: corto });
    expect(parseJoinInput(corto.toUpperCase().replace(/-/g, " "))).toEqual({ enlace: corto });
    expect(parseJoinInput("ABC234").enlace).toBeUndefined();
    expect(parseJoinInput("ABC234").code).toBeTruthy();
    expect(parseJoinInput("/call/meet_ab12cd34ef56").livekitRoom).toBe("meet_ab12cd34ef56");
  });

  it("un /unirse/ con basura no se toma por link", () => {
    expect(parseJoinInput("https://app.maven-ai.me/unirse/hola")).toEqual({});
  });
});

describe("link corto: lo que reparte y lo que abre el servidor", () => {
  it("meet-room reparte solo el link corto", () => {
    expect(meetRoom).toContain("firmarLinkCorto(");
    expect(meetRoom).not.toMatch(/await firmarLink\(/);
  });

  it("meet-guest abre largos y cortos, y el corto lo busca también entre vencidos y anulados", () => {
    expect(meetGuest).toContain("resolverLink(body.link, secretoDeLinks");
    const bloque = meetGuest.slice(meetGuest.indexOf("resolverLink(body.link"), meetGuest.indexOf("resolverLink(body.link") + 600);
    expect(bloque).toContain('.gte("created_at", desde)');
    expect(bloque).not.toContain("revoked_at");
    expect(bloque).not.toContain("expires_at");
  });

  it("un intento fallido sigue contando para el tope por IP", () => {
    const desde = meetGuest.indexOf("resolverLink(body.link");
    const trozo = meetGuest.slice(desde, desde + 1400);
    expect(trozo).toContain('insert({ ip_hash: ipHash, ok: false })');
  });
});
