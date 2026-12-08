import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { CambioFuncion, FuncionesEmpresa, IdFuncion } from "@/lib/funcionesEmpresa";

// Todo pasa por funciones de la base, que vuelven a revisar quién es quién.
type RpcDb = { rpc: (f: string, a?: unknown) => Promise<{ data: unknown; error: { message: string } | null }> };
const db = supabase as unknown as RpcDb;
const CLAVE = ["funciones-empresa"];

/** La cascada, ya filtrada por la base según mi nivel. */
export function useFuncionesEmpresa() {
  return useQuery<FuncionesEmpresa>({
    queryKey: CLAVE,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("funciones_opcionales");
      if (error) throw new Error(error.message);
      const d = (data ?? {}) as Partial<FuncionesEmpresa>;
      return { nivel: d.nivel ?? null, apagadas: d.apagadas ?? [], funciones: d.funciones ?? [] };
    },
  });
}

export function usePonerFuncion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (x: { funcion: IdFuncion; nivel: "dueno" | "admin"; si: boolean }) => {
      const { error } = await db.rpc("funcion_opcional_poner", { _funcion: x.funcion, _nivel: x.nivel, _si: x.si });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      for (const k of [CLAVE, ["funciones-empresa-historial"], ["planilla-puedo"], ["planilla-mia-puedo"]]) void qc.invalidateQueries({ queryKey: k });
    },
  });
}

export function useHistorialFunciones(activo: boolean) {
  return useQuery<CambioFuncion[]>({
    queryKey: ["funciones-empresa-historial"],
    enabled: activo,
    queryFn: async () => {
      const { data, error } = await db.rpc("funciones_opcionales_historial");
      if (error) throw new Error(error.message);
      return (data ?? []) as CambioFuncion[];
    },
  });
}
