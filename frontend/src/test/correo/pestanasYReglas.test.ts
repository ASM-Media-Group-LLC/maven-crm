import { describe, it, expect } from "vitest";
import {
  AVISOS_MAVEN, PRINCIPAL, correoDelRemitente, mismaPestana, nombreDePestana, pestanasDeRecibidos, reglaAplica,
} from "@/lib/correo/pestanas";
import { PREFS_CORREO_POR_DEFECTO, sanitizarPrefsCorreo } from "@/hooks/usePreferenciasCorreo";

// Alvaro, 08/12/2026: «la funcionalidad de Gmail para ordenar los mensajes»,
// prendida para todos y que cada quien arme sus reglas a mano. El correo no se
// mueve de carpeta: lleva una categoría y la pantalla lo muestra en su pestaña.

const migracion = Object.values(import.meta.glob("../../../../supabase/migrations/20261209050000_correo_reglas_como_gmail.sql", { query: "?raw", import: "default", eager: true }))[0] as string;
const pagina = Object.values(import.meta.glob("../../pages/correo/CorreoPage.tsx", { query: "?raw", import: "default", eager: true }))[0] as string;
const buzon = Object.values(import.meta.glob("../../hooks/useMailbox.ts", { query: "?raw", import: "default", eager: true }))[0] as string;

describe("las pestañas de Recibidos", () => {
  it("Principal y Avisos de Maven siempre; luego las carpetas del proveedor y las propias", () => {
    const p = pestanasDeRecibidos(
      [{ categoria: PRINCIPAL, noLeidos: 3, total: 40 }, { categoria: AVISOS_MAVEN, noLeidos: 12, total: 900 }, { categoria: "Facturas", noLeidos: 1, total: 5 }],
      ["Facturas", "bancos", null, PRINCIPAL],
      [{ folder: "INBOX", unread: 16 }, { folder: "Newsletter", unread: 4 }, { folder: "Notification", unread: 6 }],
    );
    expect(p.map((x) => x.clave)).toEqual([PRINCIPAL, AVISOS_MAVEN, "carpeta:Notification", "carpeta:Newsletter", "bancos", "Facturas"]);
    expect(p.find((x) => x.clave === PRINCIPAL)?.noLeidos).toBe(3);
    expect(p.find((x) => x.clave === "carpeta:Notification")).toMatchObject({ tipo: "carpeta", carpeta: "Notification", noLeidos: 6 });
    expect(p.find((x) => x.clave === "Facturas")).toMatchObject({ tipo: "propia", nombre: "Facturas", noLeidos: 1 });
  });

  it("sin nada todavía: solo Principal y Avisos de Maven", () => {
    expect(pestanasDeRecibidos([], [], []).map((x) => x.clave)).toEqual([PRINCIPAL, AVISOS_MAVEN]);
  });

  it("una pestaña propia no se repite por mayúsculas o tildes, ni pisa las de base", () => {
    expect(mismaPestana("Facturación", "facturacion")).toBe(true);
    expect(nombreDePestana("  Principal ")).toBeNull();
    expect(nombreDePestana("MAVEN")).toBeNull();
    expect(nombreDePestana("  Bancos   y  pagos ")).toBe("Bancos y pagos");
    const p = pestanasDeRecibidos([{ categoria: "facturas", noLeidos: 0, total: 2 }], ["Facturas"], []);
    expect(p.filter((x) => x.tipo === "propia")).toHaveLength(1);
  });

  it("una pestaña propia vacía y sin regla desaparece", () => {
    const p = pestanasDeRecibidos([{ categoria: "Vieja", noLeidos: 0, total: 0 }], [], []);
    expect(p.some((x) => x.clave === "Vieja")).toBe(false);
  });
});

describe("las reglas", () => {
  it("del remitente se propone solo el correo", () => {
    expect(correoDelRemitente('"Maven CRM" <noreply@envios.maven-ai.me>')).toBe("noreply@envios.maven-ai.me");
    expect(correoDelRemitente("Ana@Empresa.com")).toBe("ana@empresa.com");
  });

  it("las condiciones son «contiene», sin mayúsculas, y todas deben cumplirse", () => {
    const correo = { from: '"Banco" <avisos@banco.com>', subject: "Tu Factura de mayo", snippet: "Pago confirmado" };
    expect(reglaAplica({ de: "BANCO.com", asunto: "", contiene: "" }, correo)).toBe(true);
    expect(reglaAplica({ de: "banco.com", asunto: "factura", contiene: "confirmado" }, correo)).toBe(true);
    expect(reglaAplica({ de: "banco.com", asunto: "recibo", contiene: "" }, correo)).toBe(false);
  });

  it("la base hace lo mismo: contiene literal (un % no es comodín) y la más vieja gana", () => {
    expect(migracion).toMatch(/position\(lower\(btrim\(_busca\)\) in lower\(coalesce\(_texto, ''\)\)\) > 0/);
    expect(migracion).toMatch(/order by r\.created_at, r\.id limit 1/);
    // Sin condición o sin acción la regla no se guarda.
    expect(migracion).toMatch(/constraint mail_reglas_con_condicion check/);
    expect(migracion).toMatch(/constraint mail_reglas_con_accion check/);
  });

  it("cada quien ve y toca solo sus reglas", () => {
    expect(migracion).toMatch(/alter table public\.mail_reglas enable row level security/);
    expect(migracion).toMatch(/using \(user_id = \(select auth\.uid\(\)\)\)\s+with check \(user_id = \(select auth\.uid\(\)\)\)/);
    expect(migracion).toMatch(/revoke all on function public\.mail_reordenar_mis_recibidos\(\) from public, anon/);
  });
});

describe("cómo se ordena solo", () => {
  it("lo que manda Maven va a «Avisos de Maven», salvo que una regla diga «siempre en Principal»", () => {
    expect(migracion).toMatch(/~\* 'noreply@\(mail\|envios\)\\\.maven-ai\\\.me' then 'maven'/);
    expect(migracion).toMatch(/nullif\(coalesce\(/);
    expect(migracion).toMatch(/\), 'principal'\);/);
  });

  it("solo Recibidos tiene pestañas: al salir de la carpeta la categoría se borra y al volver se recalcula", () => {
    expect(migracion).toMatch(/before insert or update of folder on public\.mail_messages/);
    expect(migracion).toMatch(/if tg_op = 'INSERT' or old\.folder is distinct from new\.folder then/);
    expect(migracion).toMatch(/else\s+new\.categoria := null;/);
  });

  it("un aviso automático no hace sonar el teléfono: el push es solo para Principal", () => {
    const push = migracion.slice(migracion.indexOf("function public.push_correo_nuevo"));
    expect(push).toMatch(/if new\.categoria is not null then\s+return null;/);
  });

  it("prendido para todos: lo de Maven que ya estaba en Recibidos pasa a su pestaña", () => {
    expect(migracion).toMatch(/update public\.mail_messages\s+set categoria = 'maven'\s+where folder = 'INBOX' and categoria is null/);
    expect(PREFS_CORREO_POR_DEFECTO.pestanas).toBe(true);
    expect(sanitizarPrefsCorreo({ pestanas: false })).toEqual({ pestanas: false });
    expect(sanitizarPrefsCorreo({ pestanas: "no" })).toEqual({});
  });
});

describe("la pantalla", () => {
  it("la lista pide solo la pestaña que se ve, y si falta la columna se ve todo como antes", () => {
    expect(buzon).toMatch(/pestana === "principal" \? q\.is\("categoria" as never, null\) : q\.eq\("categoria" as never, pestana as never\)/);
    expect(buzon).toMatch(/if \(error && \/categoria\/\.test\(error\.message \?\? ""\)\)/);
    // La pestaña va al final de la clave: el prefijo ["mail-messages", carpeta] la sigue alcanzando.
    expect(buzon).toMatch(/\.concat\(soloLeidos \? \["leidos"\] : \[\], pestana \? \[`pestana:\$\{pestana\}`\] : \[\]\)/);
    expect(buzon).toMatch(/\["mail-pestanas"\],/);
  });

  it("las pestañas salen en Recibidos (no buscando ni dentro de una etiqueta) y el número de Recibidos es el de Principal", () => {
    expect(pagina).toMatch(/const seVenPestanas = hayPestanas && !etiquetaVista && !enBusqueda && \(carpeta === "INBOX" \|\| esCarpetaPestana\)/);
    expect(pagina).toMatch(/const pestanaDeLista = hayPestanas && carpeta === "INBOX" \? pestana : undefined;/);
    expect(pagina).toMatch(/conteoPestanas\.data\?\.find\(\(x\) => x\.categoria === PRINCIPAL\)\?\.noLeidos \?\? 0/);
    // Sin la migración (conteo null) o con la preferencia apagada no hay pestañas.
    expect(pagina).toMatch(/const hayPestanas = prefs\.pestanas && conteoPestanas\.data != null;/);
  });

  it("las secciones también van como «Mis carpetas» en la columna izquierda, con su «+» (Alvaro, 09/12)", () => {
    expect(pagina).toMatch(/<CarpetasPropias[\s\S]{0,200}carpetas=\{pestanas\.filter\(\(p\) => p\.tipo === "maven" \|\| p\.tipo === "propia"\)\}/);
    expect(pagina).toMatch(/onNueva=\{\(\) => setReglaDesde\(\{\}\)\}/);
    // «Recibidos» en la columna es Principal, y no queda elegida mirando otra sección.
    expect(pagina).toMatch(/setCarpeta\(f\);[\s\S]{0,120}setPestana\(PRINCIPAL\);/);
    expect(pagina).toMatch(/const enOtraSeccion = hayPestanas && carpeta === "INBOX" && pestana !== PRINCIPAL;/);
  });

  it("se crea una regla desde un correo marcado, con su remitente", () => {
    expect(pagina).toMatch(/etiqueta=\{t\("mail\.rules\.fromThis"\)\}/);
    expect(pagina).toMatch(/setReglaDesde\(\{ de: correoDelRemitente\(primero\.from\) \}\)/);
  });
});
