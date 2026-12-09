import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { useSidebar } from "@/components/ui/sidebar";

/** ¿Esta página es el correo? */
export function esElCorreo(pathname: string): boolean {
  return pathname === "/correo" || pathname.startsWith("/correo/");
}

/** EN EL CORREO, EL MENÚ DE MAVEN SE ENCOGE SOLO (Alvaro, 08/12/2026: «el menú
 *  de la izquierda hace conflicto para poder ver bien como si fuera Google»).
 *  Al entrar queda la tira de íconos y su lugar lo toma la columna del correo
 *  (Recibidos, Enviados, etiquetas), como Gmail. Al salir vuelve a como estaba.
 *  Si la persona lo abre a mano estando en el correo, se respeta. */
export function MenuAngostoEnCorreo() {
  const { open, setOpen, isMobile } = useSidebar();
  const { pathname } = useLocation();
  const enCorreo = esElCorreo(pathname);
  const estabaAbierto = useRef<boolean | null>(null);
  // Lo último de cada cosa, para que el efecto corra SOLO al cambiar de página
  // (setOpen cambia de identidad cada vez que el menú se abre o se cierra).
  const ahora = useRef({ open, setOpen, isMobile });
  ahora.current = { open, setOpen, isMobile };

  useEffect(() => {
    const { open: abierto, setOpen: poner, isMobile: movil } = ahora.current;
    if (movil) return;
    if (enCorreo) {
      estabaAbierto.current = abierto;
      if (abierto) poner(false);
    } else if (estabaAbierto.current !== null) {
      if (estabaAbierto.current) poner(true);
      estabaAbierto.current = null;
    }
  }, [enCorreo]);

  return null;
}
