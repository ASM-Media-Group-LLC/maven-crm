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
  const abierto = useRef(open);
  abierto.current = open;

  useEffect(() => {
    if (isMobile) return;
    if (enCorreo) {
      estabaAbierto.current = abierto.current;
      if (abierto.current) setOpen(false);
    } else if (estabaAbierto.current !== null) {
      if (estabaAbierto.current) setOpen(true);
      estabaAbierto.current = null;
    }
  }, [enCorreo, isMobile, setOpen]);

  return null;
}
