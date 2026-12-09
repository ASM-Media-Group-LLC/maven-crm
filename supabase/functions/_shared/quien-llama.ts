// ¿Quién llama a esta función? Para las funciones con verify_jwt=false que
// antes usaban authorizeCronOrJwt («cualquier Bearer de más de 20 caracteres»).
//
// Pasa SOLO una de estas tres credenciales:
//   · X-Cron-Token igual a CRON_INTERNAL_TOKEN (crons y llamadas entre funciones),
//   · Bearer igual a la llave de servicio del proyecto,
//   · Bearer de una SESIÓN REAL: se le pregunta a Auth (/auth/v1/user) de quién es.
// La llave pública (anon) sola NO pasa: no es una sesión.
//
// Correr: deno test --no-check supabase/functions/_shared/quien-llama.test.ts

import { tokenDeCronValido } from "./cron-token.ts";

export type QuienLlama =
  | { ok: true; via: "cron" | "servicio"; userId: null }
  | { ok: true; via: "sesion"; userId: string }
  | { ok: false; via: null; userId: null };

export interface EntornoDeQuienLlama {
  cronToken?: string;
  serviceKey?: string;
  anonKey?: string;
  supabaseUrl?: string;
  fetch?: typeof fetch;
}

const NADIE: QuienLlama = { ok: false, via: null, userId: null };

function entornoReal(): EntornoDeQuienLlama {
  return {
    cronToken: Deno.env.get("CRON_INTERNAL_TOKEN") ?? undefined,
    serviceKey: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? undefined,
    anonKey: Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? undefined,
    supabaseUrl: Deno.env.get("SUPABASE_URL") ?? undefined,
  };
}

export async function quienLlama(req: Request, env: EntornoDeQuienLlama = entornoReal()): Promise<QuienLlama> {
  if (await tokenDeCronValido(req.headers.get("X-Cron-Token"), env.cronToken)) {
    return { ok: true, via: "cron", userId: null };
  }
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.toLowerCase().startsWith("bearer ")) return NADIE;
  const token = auth.slice(7).trim();
  if (!token) return NADIE;
  if (await tokenDeCronValido(token, env.serviceKey)) {
    return { ok: true, via: "servicio", userId: null };
  }
  // La llave pública no es una sesión: ni se pregunta.
  if (env.anonKey && token === env.anonKey) return NADIE;
  if (!env.supabaseUrl) return NADIE;
  try {
    const resp = await (env.fetch ?? fetch)(`${env.supabaseUrl}/auth/v1/user`, {
      headers: { Authorization: `Bearer ${token}`, apikey: env.anonKey ?? env.serviceKey ?? "" },
    });
    if (!resp.ok) return NADIE;
    const u = await resp.json() as { id?: unknown };
    if (typeof u?.id === "string" && u.id.length > 0) return { ok: true, via: "sesion", userId: u.id };
    return NADIE;
  } catch {
    // Si Auth no contesta, no se deja pasar.
    return NADIE;
  }
}
