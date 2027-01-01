import { describe, expect, it } from "vitest";

const sql = Object.values(import.meta.glob("../../../../supabase/migrations/20261230163300_argos_pausas_dueno.sql", { query: "?raw", import: "default", eager: true }))[0] as string;
const pertenencia = Object.values(import.meta.glob("../../../../supabase/migrations/20260929090000_drive_cupos.sql", { query: "?raw", import: "default", eager: true }))[0] as string;

describe("visibilidad de pausas del menú en Argos", () => {
  it("conserva la lectura propia y exige tanto propiedad como pertenencia para las ajenas", () => {
    const regla = sql.replace(/--.*/g, "").replace(/\s+/g, " ").trim();
    expect(regla).toMatch(/^alter policy turno_pausas_ver on public\.turno_pausas using \( user_id = \(select auth\.uid\(\)\) or \( \(select public\.es_dueno\(\(select auth\.uid\(\)\)\)\) and public\.drive_es_de_mi_agencia\(user_id\) \) \);$/i);
  });

  it("la comprobación utiliza la empresa activa y devuelve solo un booleano", () => {
    const helper = pertenencia.split(/function public\.drive_es_de_mi_agencia\(p_user uuid\)/i)[1].split("$$;")[0];
    expect(helper).toMatch(/returns boolean language sql stable security definer set search_path = public/i);
    expect(helper).toMatch(/m\.user_id = p_user and m\.tenant_id = public\.current_tenant_id\(\)/i);
  });
});
