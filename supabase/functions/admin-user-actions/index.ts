import { corsFor } from "../_shared/cors.ts";
import { assertCanManage } from "../_shared/user-hierarchy.ts";
import { onlyVisibleUsers, visibleUserIds } from "../_shared/user-visibility.ts";
import { type ClienteParaRoles, esAdmin } from "../_shared/es-admin.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  DOMINIO_CASILLA,
  direccionSugerida,
  provisionMailbox,
  provisioningConfigured,
  type ProvisionResult,
} from "../_shared/mail-provision.ts";
import { hayPuestoDeCorreo, licenciasDeZoho, listAccounts, zohoConfigured } from "../_shared/zoho.ts";
// DIAS_DE_PAPELERA: días que una cuenta eliminada queda recuperable, como en
// Google Workspace. Pasado ese plazo, el cron la purga de verdad (borrado
// destructivo de siempre) y recién ahí se borra su buzón de Zoho.
import {
  DIAS_DE_PAPELERA,
  datosDeSupabase,
  fechaDeBorrado,
  procesarBuzon,
  type ResultadoBuzon,
  zohoDeVerdad,
} from "../_shared/buzon-por-borrar.ts";

const corsHeaders = (req: Request) => corsFor(req, { "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version" });

// Deja constancia en public.cuenta_eventos. Guarda nombre y correo COMO COPIA
// porque la bitácora tiene que seguir legible después de la purga, que es justo
// cuando alguien pregunta quién dio de baja a quién.
// Solo lo que anotarEvento usa. Tipar el parámetro como ReturnType<typeof
// createClient> no compila: el genérico que devuelve createClient acá no es el
// mismo que el del cliente ya construido y deno check lo rechaza.
type ClienteQueEscribe = {
  from: (tabla: string) => {
    insert: (fila: Record<string, unknown>) => PromiseLike<{ error: { message: string } | null }>;
  };
};

async function anotarEvento(
  adminClient: ClienteQueEscribe,
  accion: "eliminada" | "restaurada" | "purgada",
  destino: { id: string; email?: string | null; full_name?: string | null },
  actor: { id: string; email?: string | null },
  detalle?: Record<string, unknown>,
  // El id se puede fijar desde afuera: la purga lo anota en la cola del buzón
  // ANTES de escribir el evento, para que quien borre el buzón después (en el
  // acto o el cron) complete ESE evento con el resultado.
  id: string = crypto.randomUUID(),
) {
  const { error } = await adminClient.from("cuenta_eventos").insert({
    id,
    user_id: destino.id,
    user_email: destino.email ?? null,
    user_full_name: destino.full_name ?? null,
    accion,
    actor_id: actor.id,
    actor_email: actor.email ?? null,
    detalle: detalle ?? null,
  });
  // La bitácora no puede tumbar la operación, pero que quede ruidoso en los logs:
  // una baja sin registro es exactamente el agujero que esto viene a tapar.
  if (error) console.error(`[${accion}] no pude anotar el evento:`, error.message);
}

type ClienteRpc = {
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<
    { data: unknown; error: { message: string } | null }
  >;
};

/** La casilla de Zoho de una cuenta: la credencial vigente (o la que se revocó
 *  con la baja) y, si no tiene, su acceso cuando es del dominio del equipo.
 *  La regla vive en la base (app_casilla_de_la_cuenta) porque la purga del cron
 *  necesita exactamente la misma, y dos copias terminan diciendo cosas distintas.
 *  Hay que preguntarla ANTES de purgar: app_purge_user_refs borra mail_credentials. */
async function casillaDeLaCuenta(
  adminClient: ClienteRpc,
  userId: string,
): Promise<{ ok: true; direccion: string | null } | { ok: false; error: string }> {
  const { data, error } = await adminClient.rpc("app_casilla_de_la_cuenta", {
    p_user_id: userId,
    p_dominio: DOMINIO_CASILLA,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true, direccion: typeof data === "string" && data ? data : null };
}

function generateTempPassword(): string {
  // Solo letras+números (sin I/O/0/l/1 para evitar confusiones), sin
  // símbolos. Algunos clientes de email/chat re-codifican `!@#$%` o se
  // pierden en copy/paste manual (caracter invisible, autocorrect).
  // 14 chars de [A-HJ-NP-Z][a-hj-km-z][2-9] = ~83 bits de entropía,
  // suficiente para una contraseña temporal que el usuario cambia al
  // primer login.
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  const buf = new Uint32Array(14);
  crypto.getRandomValues(buf);
  let result = "";
  for (let i = 0; i < 14; i++) {
    result += chars[buf[i] % chars.length];
  }
  return result;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders(req) });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      console.error("[admin-user-actions] Missing or malformed Authorization header");
      return new Response(JSON.stringify({ error: "Unauthorized", reason: "missing_auth_header" }), {
        status: 401,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    const token = authHeader.replace("Bearer ", "");

    const authClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user }, error: userError } = await authClient.auth.getUser(token);
    if (userError || !user?.id) {
      console.error("[admin-user-actions] getUser failed:", userError?.message ?? "no user");
      return new Response(JSON.stringify({ error: "Unauthorized", reason: "invalid_token" }), {
        status: 401,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    const callerId = user.id;
    const callerEmail = user.email ?? null;

    const adminClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    // La papelera (30 días), en un solo lugar: la usan «Eliminar» del panel y «Borrar mi
    // cuenta» (la persona misma desde la app de iPhone; Apple lo exige, 01/12/2026).
    const suspenderCuenta = async (user_id: string, extra: Record<string, unknown> = {}): Promise<Response> => {
      console.log(`[delete_user] suspendiendo user_id=${user_id}`);

      const { data: auDel } = await adminClient.auth.admin.getUserById(user_id);
      const { data: perfilDel } = await adminClient
        .from("profiles").select("full_name, deleted_at").eq("id", user_id).maybeSingle();

      if ((perfilDel as { deleted_at?: string } | null)?.deleted_at) {
        return new Response(JSON.stringify({ error: "Esa cuenta ya está en la papelera" }), {
          status: 409,
          headers: { ...corsHeaders(req), "Content-Type": "application/json" },
        });
      }

      // La casilla que se va a borrar al purgar. Se pregunta ANTES de marcar la
      // baja, con la credencial todavía vigente. Solo informa (queda en la
      // bitácora y en la respuesta): si falla, la baja sigue igual, y la purga
      // la vuelve a averiguar con la misma regla.
      const casilla = await casillaDeLaCuenta(adminClient, user_id);
      if (!casilla.ok) console.error("[delete_user] no pude averiguar la casilla:", casilla.error);

      // 1. Fuera de la sesión YA. Banear frena el refresh del token, pero el
      // access token que ya tiene en el navegador le sirve hasta que vence.
      const { error: revErr } = await adminClient.rpc("app_revoke_user_sessions", {
        p_user_id: user_id,
      });
      if (revErr) console.error("[delete_user] no pude cerrar sesiones:", revErr.message);

      // 2. Bloquear la entrada. 100 años ~ para siempre; restaurar lo quita.
      const { error: banErr } = await adminClient.auth.admin.updateUserById(user_id, {
        ban_duration: "876000h",
      });
      if (banErr) {
        return new Response(JSON.stringify({ error: `No pude bloquear la cuenta: ${banErr.message}` }), {
          status: 500,
          headers: { ...corsHeaders(req), "Content-Type": "application/json" },
        });
      }

      // 3. Marcar el perfil. Esto es lo que la esconde de los listados.
      const eliminadaEl = new Date();
      const { error: markErr } = await adminClient
        .from("profiles")
        .update({ deleted_at: eliminadaEl.toISOString(), deleted_by: callerId })
        .eq("id", user_id)
        .select("id");
      if (markErr) {
        // Revertimos el baneo: una cuenta bloqueada que sigue apareciendo como
        // activa es el peor de los dos mundos.
        await adminClient.auth.admin.updateUserById(user_id, { ban_duration: "none" });
        return new Response(JSON.stringify({ error: `No pude marcar la baja: ${markErr.message}` }), {
          status: 500,
          headers: { ...corsHeaders(req), "Content-Type": "application/json" },
        });
      }

      // 4. El buzón de Zoho NO se toca: se conserva con todo su correo y se
      // borra al purgar la cuenta. Queda dicho en la bitácora, con la fecha.
      const direccion = casilla.ok ? casilla.direccion : null;
      const seBorraEl = fechaDeBorrado(eliminadaEl).toISOString();
      await anotarEvento(adminClient, "eliminada",
        { id: user_id, email: auDel?.user?.email ?? null, full_name: (perfilDel as { full_name?: string } | null)?.full_name ?? null },
        { id: callerId, email: callerEmail },
        {
          casilla_zoho: direccion,
          casilla_zoho_liberada: null,
          casilla_zoho_se_borra_el: direccion ? seBorraEl : null,
          // Un null sin motivo fue lo que dejó el bug escondido nueve bajas.
          ...extra,
          casilla_zoho_motivo: !casilla.ok
            ? `no se pudo averiguar la casilla: ${casilla.error}`
            : direccion
            ? `se conserva en la papelera y se borra al purgar la cuenta (desde el ${seBorraEl.slice(0, 10)})`
            : "la cuenta no tenía casilla de correo de Maven",
          dias_de_papelera: DIAS_DE_PAPELERA,
        });

      console.log(`[delete_user] suspendida user_id=${user_id}, recuperable ${DIAS_DE_PAPELERA} días`);
      return new Response(JSON.stringify({
        success: true,
        // Ya no se borra al suspender: siempre null. Se deja el campo para no
        // romper a quien lo lea.
        mailbox_removed: null,
        mailbox_kept: direccion,
        mailbox_delete_after: direccion ? seBorraEl : null,
        recuperable_hasta_dias: DIAS_DE_PAPELERA,
      }), { headers: { ...corsHeaders(req), "Content-Type": "application/json" } });
    };

    // === BORRAR MI CUENTA (la persona misma) ===
    // Va ANTES del permiso de gestionar usuarios: cualquiera puede mandar SU cuenta a
    // la papelera, y nadie la de otro por aquí. El dueño no: dejaría la empresa sin
    // dueño; primero pasa la empresa a otra persona.
    const body = await req.json();
    if (body?.action === "borrar_mi_cuenta") {
      const { data: esDueno } = await adminClient.rpc("es_dueno", { _uid: callerId });
      if (esDueno === true) {
        return new Response(JSON.stringify({ error: "El dueño no puede borrar su cuenta desde aquí", reason: "es_dueno" }), {
          status: 409,
          headers: { ...corsHeaders(req), "Content-Type": "application/json" },
        });
      }
      return await suspenderCuenta(callerId, { pedida_por_la_persona: true });
    }

    // Verify caller is admin
    // Gate de ENTRADA: permiso de GESTIONAR USUARIOS, ya no el literal role='admin'.
    // La jerarquía por acción se valida abajo, rama por rama, con assertCanManage.
    const { data: canManage, error: gateErr } = await adminClient
      .rpc("can_manage_users", { _user_id: callerId });

    if (gateErr || !canManage) {
      return new Response(JSON.stringify({ error: "Forbidden: sin permiso de gestión de usuarios" }), {
        status: 403,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    const {
      action, user_id, full_name, email, first_name, last_name, role,
      ai_daily_quota_override,
      // Correo personal, fuera de Maven. Ahí van la contraseña temporal y
      // los links de recuperación: la casilla de trabajo se lee solo desde
      // adentro de Maven, así que no sirve para recuperar el acceso a Maven.
      recovery_email,
      // Casilla de trabajo a crear (ej. nombre@maven-ai.me). Si no viene,
      // no se provisiona nada.
      mailbox_email,
    } = body;

    if (!action) {
      return new Response(JSON.stringify({ error: "action is required" }), {
        status: 400,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    // === LIST USERS (returns emails from auth.users) ===
    if (action === "list_users") {
      const visibleIds = await visibleUserIds(authClient);
      if (!visibleIds.size) {
        return new Response(JSON.stringify({ users: [] }), {
          headers: { ...corsHeaders(req), "Content-Type": "application/json" },
        });
      }
      const { data: { users }, error: listError } = await adminClient.auth.admin.listUsers({ perPage: 1000 });
      if (listError) {
        return new Response(JSON.stringify({ error: listError.message }), {
          status: 500,
          headers: { ...corsHeaders(req), "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({
        users: onlyVisibleUsers(users || [], visibleIds).map((u) => ({ id: u.id, email: u.email })),
      }), {
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    // Acciones sin persona concreta: crear una, o listar. El resto va sobre un
    // user_id. ⚠️ list_deleted_users faltaba aquí: la papelera respondía 400
    // "user_id is required" y el front lo leía como "No hay cuentas
    // eliminadas" (Jhon, 24/09), con ocho cuentas recuperables en la base.
    const SIN_USER_ID = new Set(["create_user", "list_users", "list_deleted_users"]);
    if (!SIN_USER_ID.has(action) && !user_id) {
      return new Response(JSON.stringify({ error: "user_id is required" }), {
        status: 400,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    // === CREATE USER ===
    if (action === "create_user") {
      const gCreate = await assertCanManage(adminClient, callerId, null, "create_user", role ?? null);
      if (!gCreate.ok) {
        return new Response(JSON.stringify(gCreate.body), {
          status: gCreate.status,
          headers: { ...corsHeaders(req), "Content-Type": "application/json" },
        });
      }
      // El APELLIDO es opcional (pedido de Jhon, 11/09/2026). Hay gente con un
      // solo nombre y hay buzones funcionales —capturados@, soporte@— que no
      // tienen apellido y obligaba a inventar uno.
      if (!first_name) {
        return new Response(JSON.stringify({ error: "first_name es requerido" }), {
          status: 400,
          headers: { ...corsHeaders(req), "Content-Type": "application/json" },
        });
      }

      // La cuenta nueva va a la agencia de quien la crea (una persona es de una
      // sola agencia: tenant_members_una_agencia). Sin agencia no se crea nada.
      const { data: membresiaDeQuienCrea } = await adminClient
        .from("tenant_members")
        .select("tenant_id")
        .eq("user_id", callerId)
        .maybeSingle();
      const agenciaDeQuienCrea = (membresiaDeQuienCrea as { tenant_id?: string } | null)?.tenant_id;
      if (!agenciaDeQuienCrea) {
        return new Response(JSON.stringify({
          error: "Tu cuenta no pertenece a ninguna agencia, así que no puede crear usuarios.",
          reason: "sin_agencia",
        }), { status: 403, headers: { ...corsHeaders(req), "Content-Type": "application/json" } });
      }

      // === Guarda de cupos de correo (Zoho) ===
      // Si este alta va a CREAR una casilla nueva y ya no quedan puestos en
      // Zoho, frenamos aquí con un mensaje claro, en vez de crear un usuario a
      // medias (sin correo). Los puestos los dice Zoho (licencias compradas y
      // asignadas del plan): el tope fijo de 10 (ZOHO_SEAT_LIMIT) frenaba
      // altas con 63 de 70 usadas (Jhon, 06/10). Fail-open: si Zoho no lo dice
      // (falta el scope de suscripciones, o no responde), no se bloquea el alta.
      {
        const explicitMailbox = (mailbox_email as string | undefined)?.trim().toLowerCase() || "";
        // Se crea casilla cuando hay mailbox_email explícito, o cuando el login
        // se genera del nombre (sin `email`) → identidad = casilla.
        const creaCasilla = provisioningConfigured() && (!!explicitMailbox || !email);
        if (creaCasilla) {
          const licencias = await licenciasDeZoho();
          if (!licencias.ok && !licencias.skipped) {
            console.warn(`[admin-user-actions] Zoho no dijo las licencias (${licencias.error}); el alta no frena por puestos`);
          }
          const datos = licencias.ok ? licencias.data ?? null : null;
          if (datos && !hayPuestoDeCorreo(datos)) {
            // Reusar una casilla que ya existe no gasta puesto.
            const cuentas = explicitMailbox ? await listAccounts() : null;
            const reusa = !!cuentas?.data?.some((a) => (a.primaryEmailAddress ?? "").toLowerCase() === explicitMailbox);
            if (!reusa) {
              return new Response(JSON.stringify({
                error: `No quedan puestos de correo en Zoho (${datos.usadas}/${datos.compradas}). Libera uno desde el panel de Zoho o amplía el plan. Eliminar a alguien en Maven no libera su puesto en el acto: su casilla se conserva ${DIAS_DE_PAPELERA} días por si se recupera la cuenta, y se borra después.`,
                reason: "zoho_seats_full",
              }), { status: 409, headers: { ...corsHeaders(req), "Content-Type": "application/json" } });
            }
          }
        }
      }

      // filter(Boolean): sin apellido, un template daría "Capturados " con un
      // espacio colgando que después aparece en el Para de cada correo.
      const fullName = [first_name, last_name].filter(Boolean).join(" ");
      // Generamos un password temporal para que el usuario pueda
      // entrar al primer login sin esperar magic link. Mismo alfabeto
      // (sin símbolos) que reset_password — fácil de copy-paste.
      const tempPassword = generateTempPassword();

      // === Identidad = casilla ===
      // Cuando el alta no trae `email`, el correo de acceso SE GENERA del
      // nombre: juan.perez@<dominio>, y si está ocupado, juan.perez1@...
      // Decisión de producto de Jhon (21/08): el admin solo carga nombre,
      // apellido y rol; la contraseña temporal se entrega en mano.
      let loginEmail = (email as string | undefined)?.trim().toLowerCase() || null;
      let newUser: { user?: { id?: string } } | null = null;

      if (loginEmail) {
        const { data, error: createError } = await adminClient.auth.admin.createUser({
          email: loginEmail,
          password: tempPassword,
          email_confirm: true,
          user_metadata: { full_name: fullName },
          // Sello de "esta alta la hizo un admin". Hoy NO lo exige nadie:
          // el guard que lo pedía en la base rompía las altas legítimas y se
          // sacó (ver migración 20260904230000). Se deja porque marca el
          // origen del alta y porque `app_metadata` sólo lo puede escribir la
          // API de admin — el registro público ignora lo que manda el
          // navegador—, así que sirve si alguna vez se rehace el candado bien
          // (con un CONSTRAINT TRIGGER diferido, y probándolo creando un
          // usuario de verdad antes de dejarlo puesto).
          app_metadata: { alta: "admin" },
        });
        if (createError) return respuestaDeAltaFallida(createError);
        newUser = data;
      } else {
        const base = direccionSugerida(first_name, last_name);
        if (!base) {
          return new Response(
            JSON.stringify({ error: "No se pudo derivar un correo de ese nombre." }),
            { status: 400, headers: { ...corsHeaders(req), "Content-Type": "application/json" } },
          );
        }

        // Direcciones ya ocupadas EN EL PROVEEDOR. Importa por un caso
        // concreto: si un "Juan Pérez" se fue y entra otro, el email de
        // Maven puede estar libre pero el buzón viejo seguir existiendo —
        // adjudicárselo le mostraría al nuevo el correo del anterior. Ante
        // colisión en cualquiera de los dos lados, se prueba el siguiente
        // número.
        const ocupadasEnProveedor = new Set<string>();
        if (zohoConfigured()) {
          const cuentas = await listAccounts();
          for (const a of cuentas.data ?? []) {
            if (a.primaryEmailAddress) ocupadasEnProveedor.add(a.primaryEmailAddress.toLowerCase());
          }
        }

        let ultimoError: { message?: string } | null = null;
        for (let n = 0; n < 50 && !newUser; n++) {
          const candidato = `${base}${n === 0 ? "" : n}@${DOMINIO_CASILLA}`;
          if (ocupadasEnProveedor.has(candidato)) continue;
          const { data, error: createError } = await adminClient.auth.admin.createUser({
            email: candidato,
            password: tempPassword,
            email_confirm: true,
            user_metadata: { full_name: fullName },
            // El mismo sello que arriba (informativo, ver comentario).
            app_metadata: { alta: "admin" },
          });
          if (!createError) {
            newUser = data;
            loginEmail = candidato;
            break;
          }
          // Ocupado en Maven: probamos el siguiente número. Cualquier otro
          // error corta — repetirlo 50 veces no lo va a arreglar.
          if (!/already (been )?registered|already exists|duplicate/i.test(createError.message ?? "")) {
            return respuestaDeAltaFallida(createError);
          }
          ultimoError = createError;
        }
        if (!newUser || !loginEmail) {
          return respuestaDeAltaFallida(
            ultimoError ?? { message: "no quedó ningún candidato libre para ese nombre" },
          );
        }
      }

      // deno-lint-ignore no-inner-declarations
      function respuestaDeAltaFallida(createError: { message?: string }) {
        // Mapeamos los errores comunes a español para que el modal del
        // admin muestre algo accionable. createUser de Supabase Auth
        // devuelve mensajes como "A user with this email address has
        // already been registered" o "Email rate limit exceeded".
        const raw = createError.message ?? "";
        let friendly = raw;
        if (/already (been )?registered|already exists|duplicate/i.test(raw)) {
          friendly = "Ya existe un usuario con ese email.";
        } else if (/invalid email/i.test(raw)) {
          friendly = "Email inválido.";
        } else if (/rate limit/i.test(raw)) {
          friendly = "Demasiados intentos seguidos, espera un minuto y vuelve a intentar.";
        } else if (/database error/i.test(raw)) {
          // Así envuelve GoTrue CUALQUIER error de la base al crear el
          // usuario, y el texto crudo no le dice nada a quien está dando el
          // alta. Pasó de verdad: un trigger nuestro en auth.users rechazaba
          // todas las altas y en pantalla se leía "Database error creating
          // new user", en inglés. El detalle técnico viaja en `raw`.
          friendly = "La base rechazó el alta. No es algo que puedas arreglar desde aquí: avísale al equipo técnico con la hora exacta.";
        } else if (raw && !/[áéíóúñ¿¡]/i.test(raw)) {
          // Cualquier otro mensaje del servidor de auth viene en inglés. Que
          // no llegue crudo a la pantalla: el detalle queda en `raw` para
          // depurar.
          friendly = "No se pudo crear el usuario.";
        }
        return new Response(JSON.stringify({ error: friendly, raw }), {
          status: 400,
          headers: { ...corsHeaders(req), "Content-Type": "application/json" },
        });
      }

      // === La agencia de la cuenta nueva ===
      // La de quien la crea, y va ANTES que todo lo demás: si no se puede poner,
      // el alta se deshace sin haber tocado rol, correo ni casilla. Desde
      // 20261001210000_agencias_base la base ya no mete a nadie en asm-tech: este
      // es el único lugar que pone la agencia (la base no puede, porque GoTrue no
      // escribe app_metadata en el mismo INSERT; ver esa migración).
      //
      // ON CONFLICT DO NOTHING + releer: así anda igual con el handle_new_user
      // viejo, que ya puso asm-tech (= la agencia de quien crea, mientras haya una
      // sola), y con el nuevo, que no pone nada. Si la fila que quedó es de OTRA
      // agencia, o no quedó ninguna, se deshace.
      if (newUser?.user?.id) {
        const nuevoId = newUser.user.id;
        const { error: tmErr } = await adminClient
          .from("tenant_members")
          .upsert(
            { user_id: nuevoId, tenant_id: agenciaDeQuienCrea },
            { onConflict: "user_id,tenant_id", ignoreDuplicates: true },
          );
        const { data: quedo } = await adminClient
          .from("tenant_members")
          .select("tenant_id")
          .eq("user_id", nuevoId)
          .maybeSingle();
        const agenciaQueQuedo = (quedo as { tenant_id?: string } | null)?.tenant_id;
        if (tmErr || agenciaQueQuedo !== agenciaDeQuienCrea) {
          console.error(
            "[admin-user-actions] la cuenta nueva no quedó en la agencia de quien la crea; se deshace el alta:",
            tmErr?.message ?? `quedó en ${agenciaQueQuedo ?? "ninguna"}`,
          );
          const { error: delErr } = await adminClient.auth.admin.deleteUser(nuevoId);
          if (delErr) console.error("[admin-user-actions] no se pudo deshacer el alta:", delErr.message);
          return new Response(JSON.stringify({
            error: "No se pudo asignar la agencia a la cuenta nueva, así que el alta se deshizo. Avísale al equipo técnico con la hora exacta.",
            reason: "alta_sin_agencia",
            raw: tmErr?.message ?? null,
          }), { status: 500, headers: { ...corsHeaders(req), "Content-Type": "application/json" } });
        }
      }

      if (role && role !== "employee" && newUser?.user?.id) {
        await adminClient
          .from("user_roles")
          .update({ role })
          .eq("user_id", newUser.user.id);
      }

      // === Correo personal de recuperación ===
      // Va antes que todo lo demás porque de esto depende que la persona
      // pueda recibir su contraseña temporal.
      let recoveryStored = false;
      if (recovery_email && newUser?.user?.id) {
        const { error: recErr } = await adminClient
          .from("user_recovery_emails")
          .upsert(
            { user_id: newUser.user.id, recovery_email: String(recovery_email).trim().toLowerCase() },
            { onConflict: "user_id" },
          );
        if (recErr) {
          console.error("[create_user] no se pudo guardar el correo de recuperación:", recErr.message);
        } else {
          recoveryStored = true;
        }
      }

      // === Casilla de correo de trabajo ===
      // MEJOR ESFUERZO A PROPÓSITO: crear usuarios es camino crítico. Si
      // el proveedor de correo está caído o sin configurar, el alta tiene
      // que terminar igual — la casilla se repara después reintentando,
      // que es idempotente. Lo que NO puede pasar es que un admin no
      // pueda dar de alta a nadie porque un servicio de terceros falla.
      let mailboxResult: ProvisionResult | null = null;
      // La casilla por defecto ES el correo de acceso: identidad = casilla.
      // `mailbox_email` explícito se respeta (compatibilidad con el flujo
      // viejo por API); solo si viene vacío Y el login se generó del
      // nombre, la casilla es esa misma dirección.
      const casillaFinal =
        (mailbox_email as string | undefined)?.trim().toLowerCase() ||
        (!email ? loginEmail : null);
      if (casillaFinal && newUser?.user?.id) {
        try {
          mailboxResult = await provisionMailbox({
            adminClient,
            userId: newUser.user.id,
            email: casillaFinal,
            firstName: first_name,
            lastName: last_name,
          });
          if (!mailboxResult.ok) {
            console.error("[create_user] provisión de casilla falló:", mailboxResult.error);
          }
        } catch (e) {
          const msg = (e as Error).message ?? "error inesperado";
          console.error("[create_user] provisión de casilla explotó:", msg);
          mailboxResult = {
            ok: false, email_address: casillaFinal, outcome: null, error: msg,
          };
        }
      }

      // Email de bienvenida con el password temporal vía Resend.
      // ANTES estaba en EdgeRuntime.waitUntil para no bloquear la
      // respuesta, pero los logs mostraban que el isolate moría antes
      // de que el fetch a Resend completara — los emails nunca salían.
      // Pasamos a await sincrónico: 1-2s extra de latencia en el modal
      // a cambio de garantía de delivery. Crear cuenta es una acción
      // poco frecuente, esa latencia es aceptable.
      const welcomeTo = recoveryStored
        ? String(recovery_email).trim().toLowerCase()
        : loginEmail!;

      // Si el destino es la casilla que acabamos de crear, NO se manda:
      // la persona necesita la contraseña para abrirla — mandársela ahí es
      // el círculo vicioso. La contraseña temporal viaja en la RESPUESTA y
      // el admin la entrega en mano (decisión de Jhon: el reset también es
      // por admin).
      const entregaEnMano = !recoveryStored &&
        !!casillaFinal && welcomeTo.toLowerCase() === casillaFinal;

      const resendKey = Deno.env.get("RESEND_API_KEY");
      let emailSent = false;
      let emailError: string | null = null;

      if (entregaEnMano) {
        // A propósito: ver arriba. emailSent queda en false sin error.
      } else if (!resendKey) {
        emailError = "RESEND_API_KEY no configurada";
      } else {
        try {
          // Si el env var viene pelado (sin display name), le anteponemos
          // "Maven CRM" para que Gmail muestre el nombre y no "noreply".
          const rawFrom =
            Deno.env.get("NOTIFICATION_FROM_EMAIL") || "noreply@mail.maven-ai.me";
          const fromEmail = rawFrom.includes("<") ? rawFrom : `Maven CRM <${rawFrom}>`;
          const appUrl = Deno.env.get("APP_URL") || "https://maven.asmtech.ai";

          const html = `
            <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:560px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e5e7eb;">
              <div style="background:linear-gradient(135deg,#6d28d9,#4338ca);padding:28px 24px;color:#ffffff;">
                <div style="font-size:11px;font-weight:700;letter-spacing:1.5px;opacity:0.85;text-transform:uppercase;">Maven CRM</div>
                <h1 style="font-size:22px;font-weight:700;margin:6px 0 0;line-height:1.3;">Bienvenido/a a Maven</h1>
              </div>
              <div style="padding:24px;">
                <p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 16px;">
                  Hola <strong>${fullName}</strong>,
                  se creó tu cuenta en Maven CRM. Esta es tu contraseña
                  temporal para iniciar sesión:
                </p>
                <div style="margin:18px 0;padding:14px;background:#f3f4f6;border:1px solid #e5e7eb;border-radius:10px;text-align:center;">
                  <code style="font-family:'SF Mono',Menlo,Consolas,monospace;font-size:18px;font-weight:700;letter-spacing:2px;color:#111827;">${tempPassword}</code>
                </div>
                <p style="color:#6b7280;font-size:13px;line-height:1.55;margin:0 0 16px;">
                  Inicia sesión con tu correo (<strong>${loginEmail}</strong>)
                  y esta contraseña, después cámbiala desde
                  Settings → Cuenta. Si no esperabas este correo,
                  ignóralo o avísale al admin.
                </p>
                <div style="text-align:center;margin:20px 0 0;">
                  <a href="${appUrl}" style="display:inline-block;background:linear-gradient(135deg,#6d28d9,#4338ca);color:#ffffff;text-decoration:none;font-size:14px;font-weight:700;padding:12px 28px;border-radius:9999px;">
                    Entrar a Maven →
                  </a>
                </div>
              </div>
              <div style="background:#f9fafb;padding:14px 24px;text-align:center;border-top:1px solid #e5e7eb;">
                <p style="color:#9ca3af;font-size:11px;margin:0;">Enviado por Maven CRM · No respondas a este correo.</p>
              </div>
            </div>
          `;

          const resp = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${resendKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              from: fromEmail,
              // Al correo personal si lo hay. Si la direccion de login es
              // la casilla interna, mandarle ahi la contrasena temporal es
              // pedirle que entre para poder entrar.
              to: [welcomeTo],
              subject: "Maven CRM · Bienvenido/a — tu contraseña temporal",
              html,
            }),
          });
          if (resp.ok) {
            emailSent = true;
          } else {
            const body = await resp.text().catch(() => "");
            emailError = `Resend ${resp.status}: ${body.slice(0, 200)}`;
            console.error("[create_user] Resend failed", emailError);
          }
        } catch (e) {
          emailError = (e as Error).message ?? "fetch failed";
          console.error("[create_user] email exception", e);
        }
      }

      return new Response(
        JSON.stringify({
          success: true,
          user_id: newUser?.user?.id,
          // El correo con el que la persona entra a Maven. Cuando se generó
          // del nombre, el admin lo ve por primera vez ACÁ.
          email: loginEmail,
          temp_password: tempPassword,
          // true = la contraseña no viajó por correo: el admin la entrega.
          hand_delivery: entregaEnMano,
          email_sent: emailSent,
          email_error: emailError,
          email_sent_to: entregaEnMano ? null : welcomeTo,
          recovery_email_stored: recoveryStored,
          // El admin tiene que ver si la casilla quedo o no: el alta
          // termina bien igual, y sin esto el fallo pasa desapercibido.
          mailbox: mailboxResult,
        }),
        { headers: { ...corsHeaders(req), "Content-Type": "application/json" } },
      );
    }

    // === MIGRATE EMAIL (cambiar dominio del login + provisionar buzón) ===
    // Pasa una cuenta de, ej., @unlok.me a @maven-ai.me SIN borrar/recrear: mantiene
    // el MISMO user_id → todo lo linkeado por id queda intacto. Y si se conserva el
    // LOCAL (juan.perez@unlok.me → juan.perez@maven-ai.me), la `chatter_identity`
    // (indexada por email_local) y sus vínculos de Hubstaff/BLU se preservan. Además
    // provisiona el buzón Zoho en la nueva dirección. `email` = la NUEVA dirección.
    if (action === "migrate_email") {
      // También se permite la cuenta propia si su posición concede editarla.
      // Para otras cuentas se conservan alcance, jerarquía y protección del dueño.
      {
        const gMig = await assertCanManage(adminClient, callerId, user_id, "update_profile");
        if (!gMig.ok) {
          return new Response(JSON.stringify(gMig.body), {
            status: gMig.status,
            headers: { ...corsHeaders(req), "Content-Type": "application/json" },
          });
        }
      }
      const nuevo = (email as string | undefined)?.trim().toLowerCase();
      if (!nuevo) {
        return new Response(JSON.stringify({ error: "email (la nueva dirección) es requerido" }), {
          status: 400,
          headers: { ...corsHeaders(req), "Content-Type": "application/json" },
        });
      }

      // Nombre para el display de la casilla.
      const { data: prof } = await adminClient
        .from("profiles").select("full_name").eq("id", user_id).maybeSingle();
      const partes = String((prof as { full_name?: string } | null)?.full_name || "Usuario Maven")
        .trim().split(/\s+/);
      const first = partes[0] || "Usuario";
      const last = partes.slice(1).join(" ") || "Maven";

      // 0) ¿La dirección ya es de otra cuenta? gotrue responde "Error updating
      //    user" a secas, que no le dice nada a quien lo está usando. Caso real:
      //    John Idrobo tenía DOS cuentas (una vieja con el @maven-ai.me y otra
      //    nueva con el @unlok.me) y el destino estaba ocupado por la suya vieja.
      //    Avisamos con nombre y propuesta en vez del error opaco.
      const { data: duenoRaw } = await adminClient.rpc("auth_user_by_email", { _email: nuevo });
      const dueno = (duenoRaw as { user_id: string; full_name: string }[] | null)?.[0];
      if (dueno && dueno.user_id !== user_id) {
        return new Response(JSON.stringify({
          error: `La dirección ${nuevo} ya la usa otra cuenta de Maven (${dueno.full_name}). ` +
            `Si son la misma persona con cuenta duplicada, hay que decidir cuál se queda: ` +
            `la que ya tiene esa dirección conserva su casilla, su historial y sus vínculos.`,
          reason: "email_ya_en_uso",
          owner_user_id: dueno.user_id,
          owner_name: dueno.full_name,
        }), {
          status: 409,
          headers: { ...corsHeaders(req), "Content-Type": "application/json" },
        });
      }

      // 1) Cambiar el email de LOGIN (gotrue). email_confirm:true → sin mail de verificación.
      const { error: mailErr } = await adminClient.auth.admin.updateUserById(user_id as string, {
        email: nuevo,
        email_confirm: true,
      });
      if (mailErr) {
        return new Response(JSON.stringify({ error: `no pude cambiar el email de login: ${mailErr.message}` }), {
          status: 400,
          headers: { ...corsHeaders(req), "Content-Type": "application/json" },
        });
      }

      // 2) Provisionar el buzón Zoho en la nueva dirección (crea + guarda credencial cifrada).
      const mailboxResult = await provisionMailbox({
        adminClient,
        userId: user_id as string,
        email: nuevo,
        firstName: first,
        lastName: last,
      });

      return new Response(JSON.stringify({ success: true, email: nuevo, mailbox: mailboxResult }), {
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    // Prevent self-destructive actions
    if (action === "delete_user" && user_id === callerId) {
      return new Response(JSON.stringify({ error: "No puedes eliminarte a ti mismo" }), {
        status: 400,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    if (action === "reset_password") {
      const gReset = await assertCanManage(adminClient, callerId, user_id, "reset_password");
      if (!gReset.ok) {
        return new Response(JSON.stringify(gReset.body), {
          status: gReset.status,
          headers: { ...corsHeaders(req), "Content-Type": "application/json" },
        });
      }
      const tempPassword = generateTempPassword();

      const { error: resetError } = await adminClient.auth.admin.updateUserById(user_id, {
        password: tempPassword,
      });

      if (resetError) {
        return new Response(JSON.stringify({ error: resetError.message }), {
          status: 500,
          headers: { ...corsHeaders(req), "Content-Type": "application/json" },
        });
      }

      // El email viaja en background (Resend tarda 1-3s y no queremos
      // bloquear la respuesta del modal). Devolvemos email_sent=true
      // optimistamente cuando hay key configurada — si Resend falla
      // queda en los logs del edge function. Si la key falta, sí
      // bloqueamos amber para que el admin sepa que tiene que
      // comunicar el password a mano.
      // Email vía Resend con await directo. Antes intenté con
      // EdgeRuntime.waitUntil (más rápido en el modal) pero el isolate
      // a veces se shutdown antes que el fetch complete y el correo no
      // sale. Mejor pagar 1-2s extra de latencia y garantizar delivery.
      const resendKey = Deno.env.get("RESEND_API_KEY");
      let emailSent = false;
      let emailError: string | null = null;

      if (!resendKey) {
        emailError = "RESEND_API_KEY no configurada";
      } else {
        try {
          const { data: targetUser } = await adminClient.auth.admin.getUserById(user_id);
          const targetEmail = targetUser?.user?.email;
          if (!targetEmail) {
            emailError = "Usuario sin email registrado";
          } else {
            const { data: profile } = await adminClient
              .from("profiles")
              .select("full_name")
              .eq("id", user_id)
              .maybeSingle();
            const fullName = (profile as { full_name?: string } | null)?.full_name ?? "";
            const rawFrom =
              Deno.env.get("NOTIFICATION_FROM_EMAIL") || "noreply@mail.maven-ai.me";
            const fromEmail = rawFrom.includes("<") ? rawFrom : `Maven CRM <${rawFrom}>`;
            const appUrl = Deno.env.get("APP_URL") || "https://maven.asmtech.ai";

            const html = `
              <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:560px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e5e7eb;">
                <div style="background:linear-gradient(135deg,#6d28d9,#4338ca);padding:28px 24px;color:#ffffff;">
                  <div style="font-size:11px;font-weight:700;letter-spacing:1.5px;opacity:0.85;text-transform:uppercase;">Maven CRM</div>
                  <h1 style="font-size:22px;font-weight:700;margin:6px 0 0;line-height:1.3;">Tu contraseña fue restablecida</h1>
                </div>
                <div style="padding:24px;">
                  <p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 16px;">
                    ${fullName ? `Hola <strong>${fullName}</strong>,` : "Hola,"}
                    un administrador de Maven restableció tu contraseña.
                    Esta es tu nueva contraseña temporal:
                  </p>
                  <div style="margin:18px 0;padding:14px;background:#f3f4f6;border:1px solid #e5e7eb;border-radius:10px;text-align:center;">
                    <code style="font-family:'SF Mono',Menlo,Consolas,monospace;font-size:18px;font-weight:700;letter-spacing:2px;color:#111827;">${tempPassword}</code>
                  </div>
                  <p style="color:#6b7280;font-size:13px;line-height:1.55;margin:0 0 16px;">
                    Inicia sesión con esta contraseña y cámbiala inmediatamente
                    desde Settings → Cuenta. Si tú no pediste este reset,
                    avísale al admin lo antes posible.
                  </p>
                  <div style="text-align:center;margin:20px 0 0;">
                    <a href="${appUrl}" style="display:inline-block;background:linear-gradient(135deg,#6d28d9,#4338ca);color:#ffffff;text-decoration:none;font-size:14px;font-weight:700;padding:12px 28px;border-radius:9999px;">
                      Entrar a Maven →
                    </a>
                  </div>
                </div>
                <div style="background:#f9fafb;padding:14px 24px;text-align:center;border-top:1px solid #e5e7eb;">
                  <p style="color:#9ca3af;font-size:11px;margin:0;">Enviado por Maven CRM · No respondas a este correo.</p>
                </div>
              </div>
            `;

            const resp = await fetch("https://api.resend.com/emails", {
              method: "POST",
              headers: {
                Authorization: `Bearer ${resendKey}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                from: fromEmail,
                to: [targetEmail],
                subject: "Maven CRM · Tu contraseña fue restablecida",
                html,
              }),
            });
            if (resp.ok) {
              emailSent = true;
            } else {
              const body = await resp.text().catch(() => "");
              emailError = `Resend ${resp.status}: ${body.slice(0, 200)}`;
              console.error("[reset_password] Resend failed", emailError);
            }
          }
        } catch (e) {
          emailError = (e as Error).message ?? "fetch failed";
          console.error("[reset_password] email exception", e);
        }
      }

      return new Response(
        JSON.stringify({
          success: true,
          temp_password: tempPassword,
          email_sent: emailSent,
          email_error: emailError,
        }),
        { headers: { ...corsHeaders(req), "Content-Type": "application/json" } },
      );
    }

    if (action === "remove_role") {
      const gRemove = await assertCanManage(adminClient, callerId, user_id, "remove_role");
      if (!gRemove.ok) {
        return new Response(JSON.stringify(gRemove.body), {
          status: gRemove.status,
          headers: { ...corsHeaders(req), "Content-Type": "application/json" },
        });
      }
      if (user_id === callerId) {
        return new Response(JSON.stringify({ error: "No puedes quitarte tu propio rol" }), {
          status: 400,
          headers: { ...corsHeaders(req), "Content-Type": "application/json" },
        });
      }

      const { error: removeError } = await adminClient
        .from("user_roles")
        .delete()
        .eq("user_id", user_id);

      if (removeError) {
        return new Response(JSON.stringify({ error: removeError.message }), {
          status: 500,
          headers: { ...corsHeaders(req), "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    // === ELIMINAR (suspender): la cuenta se va a la papelera 30 días ===
    // No se borra NADA, tampoco el buzón de Zoho. Se le cierra la sesión, se le
    // bloquea la entrada y se marca el perfil. El buzón se borra recién al
    // PURGAR (a los 30 días, o antes si un admin purga a mano): decisión de
    // Jhon del 05/10/2026, para que recuperar a alguien le devuelva su correo.
    // Hasta el 05/10 se borraba aquí mismo, y recuperar devolvía la cuenta sin
    // correo. La credencial la revoca el trigger profiles_baja_revoca_correo al
    // marcar deleted_at, así que el worker deja de sincronizar ese buzón.
    if (action === "delete_user") {
      const gDelete = await assertCanManage(adminClient, callerId, user_id, "delete_user");
      if (!gDelete.ok) {
        return new Response(JSON.stringify(gDelete.body), {
          status: gDelete.status,
          headers: { ...corsHeaders(req), "Content-Type": "application/json" },
        });
      }
      return await suspenderCuenta(user_id);
    }

    // === RESTAURAR: sacar de la papelera ===
    // Mismo permiso que eliminar. El buzón de Zoho sigue vivo mientras la cuenta
    // esté en la papelera (se borra al purgar), así que recuperar le devuelve
    // también su correo: se reactiva la credencial que revocó la baja.
    if (action === "restore_user") {
      const gRestore = await assertCanManage(adminClient, callerId, user_id, "delete_user");
      if (!gRestore.ok) {
        return new Response(JSON.stringify(gRestore.body), {
          status: gRestore.status,
          headers: { ...corsHeaders(req), "Content-Type": "application/json" },
        });
      }

      const { data: perfilRes } = await adminClient
        .from("profiles").select("full_name, deleted_at").eq("id", user_id).maybeSingle();
      const marcado = perfilRes as { full_name?: string; deleted_at?: string } | null;
      if (!marcado) {
        return new Response(JSON.stringify({ error: "Esa cuenta ya fue purgada: no se puede recuperar" }), {
          status: 410,
          headers: { ...corsHeaders(req), "Content-Type": "application/json" },
        });
      }
      if (!marcado.deleted_at) {
        return new Response(JSON.stringify({ error: "Esa cuenta no está en la papelera" }), {
          status: 409,
          headers: { ...corsHeaders(req), "Content-Type": "application/json" },
        });
      }

      // La casilla, con la MISMA regla que la purga. Antes de limpiar deleted_at:
      // la regla reconoce la credencial que revocó la baja comparando con esa fecha.
      const casillaRes = await casillaDeLaCuenta(adminClient, user_id);

      const { error: unbanErr } = await adminClient.auth.admin.updateUserById(user_id, {
        ban_duration: "none",
      });
      if (unbanErr) {
        return new Response(JSON.stringify({ error: `No pude desbloquear la cuenta: ${unbanErr.message}` }), {
          status: 500,
          headers: { ...corsHeaders(req), "Content-Type": "application/json" },
        });
      }

      const { error: clearErr } = await adminClient
        .from("profiles")
        .update({ deleted_at: null, deleted_by: null })
        .eq("id", user_id)
        .select("id");
      if (clearErr) {
        await adminClient.auth.admin.updateUserById(user_id, { ban_duration: "876000h" });
        return new Response(JSON.stringify({ error: `No pude limpiar la marca de baja: ${clearErr.message}` }), {
          status: 500,
          headers: { ...corsHeaders(req), "Content-Type": "application/json" },
        });
      }

      // Devolverle el correo: reactivar la credencial que revocó la baja
      // (trigger profiles_baja_revoca_correo), para que el worker vuelva a
      // sincronizar. Solo si el buzón sigue existiendo en Zoho: una credencial
      // viva contra un buzón que ya no está son logins fallidos cada pocos
      // minutos, y Zoho castiga eso con tarpit a TODAS las casillas. Lo que no
      // se pueda reactivar queda dicho en la bitácora; se arregla vinculándola
      // desde «Cambiar correo / crear casilla».
      const direccionRes = casillaRes.ok ? casillaRes.direccion : null;
      let casillaReactivada = false;
      let motivoCasilla: string | null = null;
      if (!casillaRes.ok) {
        motivoCasilla = `no se pudo averiguar la casilla: ${casillaRes.error}`;
      } else if (!direccionRes) {
        motivoCasilla = "la cuenta no tenía casilla de correo de Maven";
      } else {
        try {
          const { data: credRes } = await adminClient
            .from("mail_credentials")
            .select("id, revoked_at")
            .eq("user_id", user_id)
            .eq("email_address", direccionRes)
            .maybeSingle();
          const cred = credRes as { id: string; revoked_at: string | null } | null;
          if (!cred) {
            motivoCasilla = `${direccionRes} no tiene credencial guardada en Maven`;
          } else if (!cred.revoked_at) {
            casillaReactivada = true; // nunca se revocó: nada que hacer
          } else if (!zohoConfigured()) {
            motivoCasilla = "Zoho no está configurado: no se pudo confirmar que el buzón siga existiendo";
          } else {
            const cuentas = await listAccounts();
            const existe = cuentas.ok && (cuentas.data ?? []).some(
              (a) => (a.primaryEmailAddress ?? "").toLowerCase() === direccionRes.toLowerCase(),
            );
            if (!cuentas.ok) {
              motivoCasilla = `no se pudo listar la organización: ${cuentas.error ?? "error desconocido"}`;
            } else if (!existe) {
              motivoCasilla = `${direccionRes} ya no existe en Zoho`;
            } else {
              const { error: reErr } = await adminClient
                .from("mail_credentials")
                .update({ revoked_at: null, last_error: null })
                .eq("id", cred.id);
              if (reErr) motivoCasilla = `no se pudo reactivar la credencial: ${reErr.message}`;
              else casillaReactivada = true;
            }
          }
        } catch (e) {
          motivoCasilla = `reactivar la casilla explotó: ${(e as Error).message}`;
        }
        if (motivoCasilla) console.warn(`[restore_user] ${motivoCasilla}`);
      }

      const { data: auRes } = await adminClient.auth.admin.getUserById(user_id);
      await anotarEvento(adminClient, "restaurada",
        { id: user_id, email: auRes?.user?.email ?? null, full_name: marcado.full_name ?? null },
        { id: callerId, email: callerEmail },
        {
          eliminada_el: marcado.deleted_at,
          casilla_zoho: direccionRes,
          casilla_zoho_reactivada: casillaReactivada,
          casilla_zoho_motivo: motivoCasilla,
        });

      console.log(`[restore_user] recuperada user_id=${user_id}`);
      return new Response(JSON.stringify({
        success: true,
        mailbox_restored: casillaReactivada,
        mailbox: direccionRes,
        mailbox_reason: motivoCasilla,
      }), { headers: { ...corsHeaders(req), "Content-Type": "application/json" } });
    }

    // === PAPELERA: qué hay y cuánto le queda ===
    if (action === "list_deleted_users") {
      const visibleIds = await visibleUserIds(authClient);
      if (!visibleIds.size) {
        return new Response(JSON.stringify({ dias_de_papelera: DIAS_DE_PAPELERA, users: [] }), {
          headers: { ...corsHeaders(req), "Content-Type": "application/json" },
        });
      }
      const { data: enPapelera, error: papErr } = await adminClient
        .from("profiles")
        .select("id, full_name, avatar_url, avatar_seed, deleted_at, deleted_by")
        .in("id", [...visibleIds])
        .not("deleted_at", "is", null)
        .order("deleted_at", { ascending: false });
      if (papErr) {
        return new Response(JSON.stringify({ error: papErr.message }), {
          status: 500,
          headers: { ...corsHeaders(req), "Content-Type": "application/json" },
        });
      }

      const filas = (enPapelera ?? []) as {
        id: string; full_name: string | null; avatar_url: string | null;
        avatar_seed: string | null; deleted_at: string; deleted_by: string | null;
      }[];

      // Nombre de quien la dio de baja, para no mostrar un uuid en pantalla.
      const idsActores = [...new Set(filas.map((f) => f.deleted_by)
        .filter((id): id is string => !!id && visibleIds.has(id)))];
      const nombreDelActor = new Map<string, string>();
      if (idsActores.length) {
        const { data: actores } = await adminClient
          .from("profiles").select("id, full_name").in("id", idsActores);
        for (const a of (actores ?? []) as { id: string; full_name: string | null }[]) {
          if (a.full_name) nombreDelActor.set(a.id, a.full_name);
        }
      }

      const ahora = Date.now();
      return new Response(JSON.stringify({
        dias_de_papelera: DIAS_DE_PAPELERA,
        users: await Promise.all(filas.map(async (f) => {
          const { data: au } = await adminClient.auth.admin.getUserById(f.id);
          const transcurridos = (ahora - new Date(f.deleted_at).getTime()) / 86_400_000;
          return {
            id: f.id,
            full_name: f.full_name,
            avatar_url: f.avatar_url,
            avatar_seed: f.avatar_seed,
            email: au?.user?.email ?? "",
            deleted_at: f.deleted_at,
            deleted_by: f.deleted_by && visibleIds.has(f.deleted_by) ? f.deleted_by : null,
            deleted_by_name: f.deleted_by ? nombreDelActor.get(f.deleted_by) ?? null : null,
            // Puede dar 0: es una cuenta que el cron va a purgar en el próximo pase.
            dias_restantes: Math.max(0, Math.ceil(DIAS_DE_PAPELERA - transcurridos)),
          };
        })),
      }), { headers: { ...corsHeaders(req), "Content-Type": "application/json" } });
    }

    // === PURGAR: el borrado destructivo de siempre, ahora solo-admin ===
    // Esto es lo que corría antes con cada "eliminar". Se lleva los roles, el
    // correo, las horas de Cowork, los espacios que la persona creó, y deja sin
    // autor ~50 columnas created_by/assigned_to por todo el CRM. Irreversible.
    // Exige que la cuenta ya esté en la papelera: nadie destruye de un clic.
    //
    // Y aquí se borra el buzón de Zoho (desde el 05/10/2026; antes se borraba al
    // suspender). Igual que la purga automática del cron: el buzón se anota en
    // la cola buzones_por_borrar ANTES de destruir nada, y con la cuenta ya
    // purgada se procesa esa fila en el acto. procesarBuzon vuelve a confirmar
    // todo antes de borrar; en particular, que pasaron los 30 días: si un admin
    // purga antes, el buzón queda en la cola y lo borra el cron ese día.
    if (action === "purge_user") {
      const gPurge = await assertCanManage(adminClient, callerId, user_id, "delete_user");
      if (!gPurge.ok) {
        return new Response(JSON.stringify(gPurge.body), {
          status: gPurge.status,
          headers: { ...corsHeaders(req), "Content-Type": "application/json" },
        });
      }
      // No rpc("has_role"): hay dos y PostgREST no elige; daba «no es admin»
      // a todos (ver _shared/es-admin.ts).
      if (!(await esAdmin(adminClient as unknown as ClienteParaRoles, callerId))) {
        return new Response(JSON.stringify({ error: "Solo un admin puede purgar una cuenta" }), {
          status: 403,
          headers: { ...corsHeaders(req), "Content-Type": "application/json" },
        });
      }

      const { data: perfilPur } = await adminClient
        .from("profiles").select("full_name, deleted_at").eq("id", user_id).maybeSingle();
      const aPurgar = perfilPur as { full_name?: string; deleted_at?: string } | null;
      if (!aPurgar?.deleted_at) {
        return new Response(JSON.stringify({
          error: "Primero hay que eliminar la cuenta: la purga solo aplica a lo que está en la papelera",
        }), { status: 409, headers: { ...corsHeaders(req), "Content-Type": "application/json" } });
      }

      console.log(`[purge_user] purgando for user_id=${user_id}`);
      const { data: auPur } = await adminClient.auth.admin.getUserById(user_id);

      // El buzón, ANTES de destruir: app_purge_user_refs borra mail_credentials,
      // que es de donde sale la dirección. Si no se puede averiguar o anotar, no
      // se purga: una cuenta purgada con el buzón sin anotar es un buzón que ya
      // nadie va a borrar (y un puesto de Zoho pagado para siempre).
      const casillaPur = await casillaDeLaCuenta(adminClient, user_id);
      if (!casillaPur.ok) {
        console.error("[purge_user] no pude averiguar la casilla:", casillaPur.error);
        return new Response(JSON.stringify({
          error: `No se purgó nada: no pude averiguar la casilla de correo (${casillaPur.error})`,
        }), { status: 500, headers: { ...corsHeaders(req), "Content-Type": "application/json" } });
      }
      const eventoId = crypto.randomUUID();
      let colaId: string | null = null;
      if (casillaPur.direccion) {
        const { data: idCola, error: colaErr } = await adminClient.rpc("app_encolar_buzon", {
          p_user_id: user_id,
          p_direccion: casillaPur.direccion,
          p_eliminada_el: aPurgar.deleted_at,
          p_dias: DIAS_DE_PAPELERA,
          p_origen: "purga_manual",
          p_evento_id: eventoId,
        });
        if (colaErr || typeof idCola !== "string") {
          const err = colaErr?.message ?? "sin id";
          console.error("[purge_user] no pude anotar el buzón en la cola:", err);
          return new Response(JSON.stringify({
            error: `No se purgó nada: no pude anotar el buzón ${casillaPur.direccion} para borrarlo (${err})`,
          }), { status: 500, headers: { ...corsHeaders(req), "Content-Type": "application/json" } });
        }
        colaId = idCola;
      }

      // La constancia va ANTES de destruir: después no queda de dónde copiar el
      // nombre ni el correo. El resultado del buzón lo completa
      // app_buzon_por_borrar_resultado sobre ESTE evento (por eso el id fijo).
      await anotarEvento(adminClient, "purgada",
        { id: user_id, email: auPur?.user?.email ?? null, full_name: aPurgar.full_name ?? null },
        { id: callerId, email: callerEmail },
        {
          eliminada_el: aPurgar.deleted_at,
          casilla_zoho: casillaPur.direccion,
          casilla_zoho_liberada: null,
          casilla_zoho_estado: casillaPur.direccion ? "pendiente" : null,
          casilla_zoho_motivo: casillaPur.direccion
            ? "en cola: se borra al terminar la purga"
            : "la cuenta no tenía casilla de correo de Maven",
        },
        eventoId);

      // Con la cuenta ya purgada: el buzón, con todas las comprobaciones. Lo que
      // no se pueda ahora (Zoho caído, plazo sin cumplir) lo retoma el cron.
      const rematarBuzon = async (): Promise<ResultadoBuzon | null> => {
        if (!colaId) return null;
        try {
          const datos = datosDeSupabase(adminClient);
          const entrada = await datos.uno(colaId);
          if (!entrada) {
            console.error(`[purge_user] la fila ${colaId} de la cola no apareció: la retoma el cron`);
            return null;
          }
          return await procesarBuzon(entrada, datos, zohoDeVerdad, new Date());
        } catch (e) {
          console.error("[purge_user] el buzón explotó (lo retoma el cron):", (e as Error).message);
          return null;
        }
      };
      const respuestaPurgada = (buzon: ResultadoBuzon | null) =>
        new Response(JSON.stringify({
          success: true,
          purged: true,
          mailbox: buzon
            ? { address: buzon.direccion, status: buzon.estado, reason: buzon.motivo }
            : casillaPur.direccion
            ? { address: casillaPur.direccion, status: "pendiente", reason: "lo retoma el cron" }
            : null,
        }), { headers: { ...corsHeaders(req), "Content-Type": "application/json" } });

      // 1. Limpia TODAS las refs en public.* a este user_id usando la
      // función SQL app_purge_user_refs. Antes esto era una lista
      // hardcoded de 6 tablas (employees, project_members,
      // chat_participants, user_roles, notifications, profiles), pero
      // hay 49 FKs a auth.users en public — las 43 restantes hacían
      // que auth.deleteUser fallara con "Database error deleting user"
      // y el frontend mostraba el delete como exitoso (porque el
      // profile sí se borraba) dejando huérfanos en auth.users que
      // bloqueaban recrear el usuario con el mismo email.
      const { error: purgeErr } = await adminClient.rpc("app_purge_user_refs", {
        p_user_id: user_id,
      });
      if (purgeErr) {
        console.error("[purge_user] app_purge_user_refs failed:", purgeErr.message);
        return new Response(
          JSON.stringify({ error: `Error limpiando datos del usuario: ${purgeErr.message}` }),
          {
            status: 500,
            headers: { ...corsHeaders(req), "Content-Type": "application/json" },
          },
        );
      }

      // 2. Delete auth user. Si esto falla (FK rara, lock, etc.) NO
      // devolvemos éxito — el frontend tiene que ver el error para
      // que el admin no asuma que el usuario quedó borrado.
      //
      // Fallback: gotrue.deleteUser surfacea "Database error deleting
      // user" genérico que oculta el error PG real (FK violation,
      // trigger fail, etc.). Si falla, intentamos un DELETE directo
      // a auth.users con el service role — eso sí devuelve el FK
      // violation específico para diagnosticar y arreglar el purge.
      const { error: deleteError } = await adminClient.auth.admin.deleteUser(user_id);
      if (deleteError) {
        console.error(
          "[purge_user] gotrue deleteUser failed:",
          JSON.stringify({
            message: deleteError.message,
            status: (deleteError as { status?: number }).status,
            code: (deleteError as { code?: string }).code,
            name: deleteError.name,
          }),
        );
        // Probar DELETE directo para obtener el FK violation real
        let pgErrorDetail: string | null = null;
        try {
          const { error: pgErr } = await adminClient.rpc("app_force_delete_auth_user", {
            p_user_id: user_id,
          });
          if (pgErr) {
            pgErrorDetail = pgErr.message;
            console.error("[purge_user] direct delete also failed:", pgErr.message);
          } else {
            // El DELETE directo funcionó — gotrue habrá fallado por
            // razones de su propio side (sesiones colgadas, etc.).
            console.log(`[purge_user] purgada por DELETE directo user_id=${user_id}`);
            return respuestaPurgada(await rematarBuzon());
          }
        } catch (e) {
          console.warn(
            "[purge_user] app_force_delete_auth_user RPC not available:",
            (e as Error).message,
          );
        }
        return new Response(
          JSON.stringify({
            error: `Error eliminando usuario: ${deleteError.message}`,
            detail: pgErrorDetail,
          }),
          {
            status: 500,
            headers: { ...corsHeaders(req), "Content-Type": "application/json" },
          },
        );
      }

      console.log(`[purge_user] purgada user_id=${user_id}`);
      return respuestaPurgada(await rematarBuzon());
    }

    if (action === "update_profile") {
      const gUpdate = await assertCanManage(adminClient, callerId, user_id, "update_profile", role ?? null);
      if (!gUpdate.ok) {
        return new Response(JSON.stringify(gUpdate.body), {
          status: gUpdate.status,
          headers: { ...corsHeaders(req), "Content-Type": "application/json" },
        });
      }
      const newFullName = first_name
        ? [first_name, last_name].filter(Boolean).join(" ")
        : full_name;

      if (!newFullName) {
        return new Response(JSON.stringify({ error: "full_name or first_name+last_name is required" }), {
          status: 400,
          headers: { ...corsHeaders(req), "Content-Type": "application/json" },
        });
      }

      const profilePatch: Record<string, unknown> = { full_name: newFullName };
      if (ai_daily_quota_override !== undefined) profilePatch.ai_daily_quota_override = ai_daily_quota_override;
      const { error: updateError } = await adminClient
        .from("profiles")
        .update(profilePatch)
        .eq("id", user_id);

      if (updateError) {
        return new Response(JSON.stringify({ error: updateError.message }), {
          status: 500,
          headers: { ...corsHeaders(req), "Content-Type": "application/json" },
        });
      }

      if (role) {
        // Este camino escribía el rol SIN validarlo contra roles_config (el otro
        // endpoint sí lo hace). Se valida igual acá: si no existe o está inactivo,
        // no se escribe. La jerarquía ya la chequeó gUpdate arriba.
        // En la agencia de la persona (ver manage-user-roles: cada agencia tiene
        // sus roles desde 20261001211000; select("*") para andar antes y después).
        const { data: agenciaDe } = await adminClient
          .from("tenant_members").select("tenant_id").eq("user_id", user_id).maybeSingle();
        const { data: rolesConEseNombre } = await adminClient
          .from("roles_config")
          .select("*")
          .eq("name", role)
          .eq("is_active", true);
        const validRoleUp = (rolesConEseNombre ?? []).find((r: Record<string, unknown>) =>
          !("tenant_id" in r) || r.tenant_id === (agenciaDe as { tenant_id?: string } | null)?.tenant_id);

        if (!validRoleUp) {
          return new Response(JSON.stringify({ error: `Rol inválido o inactivo: ${role}` }), {
            status: 400,
            headers: { ...corsHeaders(req), "Content-Type": "application/json" },
          });
        }

        const { error: roleError } = await adminClient
          .from("user_roles")
          .update({ role })
          .eq("user_id", user_id);

        if (roleError) {
          return new Response(JSON.stringify({ error: roleError.message }), {
            status: 500,
            headers: { ...corsHeaders(req), "Content-Type": "application/json" },
          });
        }
      }

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ error: "Invalid action" }), {
      status: 400,
      headers: { ...corsHeaders(req), "Content-Type": "application/json" },
    });
  } catch (err: unknown) {
    console.error("[admin-user-actions] Internal error:", err);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { ...corsHeaders(req), "Content-Type": "application/json" },
    });
  }
});
