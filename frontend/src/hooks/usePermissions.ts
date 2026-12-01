import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useUserRole } from "@/hooks/useUserRole";
import { moduloEstaOculto } from "@/lib/modulosOcultos";
import { esPrimeraCarga, leerArranque } from "@/lib/arranque";
import { useFuncionesPosicion } from "@/hooks/useFuncionesPosicion";
import { verComoActual } from "@/lib/verComoPersona";
import { accesoPosicion, decisionPosicion, alcancePosicion } from "@/lib/posiciones/permisos";

interface Permission {
  module: string;
  submodule: string | null;
  can_access: boolean;
  data_scope: string;
}

// Modules everyone can reach unless an admin explicitly turned them off in the role
// config. Exportada porque SetPermissionsModal la necesita: un modulo universal SIN
// fila guardada tiene que mostrarse ENCENDIDO, que es como se comporta de verdad.
// Si arrancara apagado, abrir un rol y guardar le quitaria un acceso que hoy tiene.
// ⚠️ "Universal" = visible por default para todo rol, NO "sin control": el
// admin puede apagárselo a un rol desde la pantalla de Roles, y lo que cada
// persona ve adentro lo sigue decidiendo la RLS (en Oficina, dueño o equipo).
// Oficina entró el 17/09/2026 por pedido de Jhon: la usa todo el mundo.
export const UNIVERSAL_MODULES = ["Dashboard", "Messenger", "Cowork", "Meet", "Correo", "Grabaciones", "Oficina"];

export const usePermissions = () => {
  const { role, isAdmin: soyAdmin, isLoading: roleLoading, isError: roleError, roleConocido, recargarRol } = useUserRole();
  // «Ver como esta persona»: no se mira el rol de quien mira, sino lo de esa persona.
  const verComo = verComoActual();
  const { user } = useAuth();
  const funcionesPosicion = useFuncionesPosicion();
  const isAdmin = verComo ? !!(funcionesPosicion.data as { es_admin?: boolean } | undefined)?.es_admin : soyAdmin;
  const posicionSinVerificar = !!user && funcionesPosicion.data === undefined;

  const {
    data: permissionsData, isLoading: permsLoading, isError: permsError, refetch: recargarPermisos,
  } = useQuery({
    queryKey: ["user-permissions", role],
    queryFn: async ({ client }) => {
      if (!role) return [];

      // Primera carga: los permisos vienen en la petición única del arranque
      // (lib/arranque.ts), solo si son del MISMO rol. `permisos: null` o un
      // fallo → el camino de siempre, que distingue error de vacío.
      if (esPrimeraCarga(client, ["user-permissions", role])) {
        const a = await leerArranque(user?.id);
        if (a && a.rol === role && a.permisos) return a.permisos as Permission[];
      }

      // UN SOLO VIAJE (pantallas al instante, 19/11/2026): los permisos se piden
      // junto con su roles_config (embed por la FK role_permissions.role_id).
      // Antes eran dos en fila —primero el id del rol, después sus permisos— y
      // toda pantalla con permisos esperaba los dos. `!inner` hace que solo
      // vengan las filas del rol activo con ese nombre: sin rol configurado (o
      // inactivo) la respuesta es [] de verdad, igual que antes.
      const { data, error } = await supabase
        .from("role_permissions")
        .select("module, submodule, can_access, data_scope, roles_config!inner(name, is_active)")
        .eq("roles_config.name", role)
        .eq("roles_config.is_active", true);

      // ⚠️ Un fallo NO es "rol sin configurar". Tragarse el error devolvía []
      // y la app concluía "solo módulos universales": menú recortado y
      // PermissionRoute sacando a la persona del evaluador en pleno roleplay
      // (John Idrobo, 07/10: "se cerró el roleplay solo"). Con throw,
      // react-query conserva los permisos anteriores y marca el error.
      if (error) throw error;
      if (!data) return [];
      return (data as unknown as Array<Permission & { roles_config?: unknown }>).map(
        ({ module, submodule, can_access, data_scope }) => ({ module, submodule, can_access, data_scope }),
      );
    },
    enabled: !!role && !isAdmin, // Admin gets full access, skip query
    staleTime: 5 * 60 * 1000,
    // Igual que el rol: de esto depende todo lo que se ve, así que se reintenta
    // más que el resto de la app (ver la nota en useUserRole).
  });

  const permissions = permissionsData ?? [];

  // Examinador agregado o sacado A MANO en Chatter Evaluator → Admin (Grace,
  // 05/11/2026): manda sobre el rol, solo para Chatters → Evaluator (igual que
  // has_chatter_evaluator_access en la base).
  const { data: examinadorAMano } = useQuery({
    queryKey: ["chatter-examinador-yo", user?.id],
    enabled: !!user?.id && !isAdmin,
    staleTime: 5 * 60 * 1000,
    queryFn: async ({ client }): Promise<boolean | null> => {
      if (esPrimeraCarga(client, ["chatter-examinador-yo", user?.id])) {
        const a = await leerArranque(user?.id);
        if (a) return a.examinador;
      }
      const { data, error } = await supabase
        .from("chatter_examinadores" as never)
        .select("permitido")
        .eq("user_id", user!.id)
        .maybeSingle();
      if (error) throw error;
      return (data as { permitido: boolean } | null)?.permitido ?? null;
    },
  });

  // Modules everyone can reach unless an admin explicitly turned them
  // off in the role config. The check happens AFTER explicit perm
  // lookup so a `can_access: false` row still wins; this matters for
  // backwards compat — roles saved before a given module existed have
  // no row for it and would otherwise lose access on deploy.
  // "Correo" entra acá porque es parte de la suite que reemplaza a Google
  // (como Messenger/Cowork/Meet): la casilla se provisiona en el alta y la
  // pestaña tiene que estar ahí sin que nadie configure permisos. Quien no
  // tenga casilla ve un estado vacío que se lo explica, y un admin puede
  // apagarlo por rol con can_access: false, que siempre gana.

  const canAccess = (module: string, submodule?: string): boolean => {
    if (posicionSinVerificar) return false;
    if (!isAdmin && moduloEstaOculto(module, submodule)) return false;
    const porPosicion = accesoPosicion(funcionesPosicion.data, module, submodule);
    if (porPosicion !== null) return porPosicion;
    // Compatibilidad para funciones/personas que siguen en el sistema anterior.
    if (isAdmin) return true;

    // Recorte reversible del menú (lib/modulosOcultos.ts): esconde módulos/
    // submódulos enteros PARA EL EQUIPO sin borrar nada. Va DESPUÉS del bypass de
    // admin (el admin los sigue viendo) y ANTES de los permisos de rol, así que
    // esconde aunque el rol tenga el módulo concedido. Tapa menú y rutas de una.
    if (moduloEstaOculto(module, submodule)) return false;

    if (module === "Chatters" && submodule === "Evaluator" && typeof examinadorAMano === "boolean") {
      return examinadorAMano;
    }

    // No permissions configured for this role at all → only universal
    // modules are reachable (everything else is locked).
    if (permissions.length === 0) {
      return UNIVERSAL_MODULES.includes(module);
    }

    // Check specific submodule permission first
    if (submodule) {
      const specific = permissions.find(
        (p) => p.module === module && p.submodule === submodule,
      );
      if (specific) return specific.can_access;
    }

    // Check module-level permission
    const moduleLevel = permissions.find(
      (p) => p.module === module && !p.submodule,
    );
    if (moduleLevel) return moduleLevel.can_access;

    // If the module has any submodule permissions, check if any grant access
    const modulePerms = permissions.filter((p) => p.module === module);
    if (modulePerms.length > 0) {
      return modulePerms.some((p) => p.can_access);
    }

    // Nothing configured for this module on this role — fall back to
    // universal so roles saved before this module existed still work.
    if (UNIVERSAL_MODULES.includes(module)) return true;

    return false;
  };

  // Permiso EXPLÍCITO de una acción: true/false si el rol tiene fila para ella,
  // `null` si no tiene ninguna. Distinguir "no hay fila" de "está en false" es lo
  // que permite que una acción caiga a su default (p. ej. el nivel de acceso del
  // rol) sin pisar lo que un admin configuró a mano.
  //
  // `canAccess` NO sirve para esto: cuando no encuentra fila específica cae al
  // permiso del módulo, y para los módulos universales (Dashboard, Messenger,
  // Cowork) eso es `true` para todo el mundo — o sea, cualquier acción quedaría
  // habilitada por defecto.
  //
  // Espeja `can_use_module_function()` en la DB, que es la que realmente decide
  // del lado del servidor.
  const explicitPermission = (module: string, submodule: string): boolean | null => {
    if (posicionSinVerificar) return false;
    const porPosicion = decisionPosicion(funcionesPosicion.data, `${module}|${submodule}`);
    if (porPosicion !== null) return porPosicion;
    if (isAdmin) return true;
    const row = permissions.find(
      (p) => p.module === module && p.submodule === submodule,
    );
    return row ? row.can_access : null;
  };

  const dataScope = (module: string): "all" | "subordinates" | "self" => {
    if (posicionSinVerificar) return "self";
    const porPosicion = alcancePosicion(funcionesPosicion.data, module);
    if (porPosicion !== null) return porPosicion;
    if (isAdmin) return "all";

    const perm = permissions.find(
      (p) => p.module === module && !p.submodule
    );
    return (perm?.data_scope as "all" | "subordinates" | "self") ?? "all";
  };

  return {
    canAccess,
    explicitPermission,
    canFunction: (clave: string, fallback = false): boolean => posicionSinVerificar ? false : (decisionPosicion(funcionesPosicion.data, clave) ?? fallback),
    dataScope,
    isLoading: roleLoading || permsLoading || funcionesPosicion.isLoading,
    /**
     * No pudimos averiguar qué puede ver esta persona.
     *
     * ⚠️ Hay que mirarlo SIEMPRE antes de dibujar algo basado en `canAccess`.
     * Cuando falla, `canAccess` cae a los módulos universales (Dashboard,
     * Messenger, Cowork, Meet, Correo, Grabaciones) — que es lo correcto por
     * seguridad, pero presentarlo como si fuera la verdad deja el menú
     * recortado y parece que la sesión se cayó. Ojo: la consulta de permisos
     * está deshabilitada mientras no haya rol, así que si el rol falla NINGUNA
     * de las dos queda "cargando" y sin esto la app se cree lista.
     */
    // Solo cuenta como error si NO tenemos nada que usar: con permisos ya
    // cargados, un refetch fallido (foco de ventana, bache de red) se queda
    // con los anteriores y la pantalla no se desmonta. Antes, un fallo en
    // segundo plano reemplazaba el evaluador por "No pudimos verificar".
    hayError: (roleError && !roleConocido) || (permsError && permissionsData === undefined) || (funcionesPosicion.isError && posicionSinVerificar),
    reintentar: () => { void recargarRol(); void recargarPermisos(); void funcionesPosicion.refetch(); },
    permissions,
  };
};
