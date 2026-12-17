import { EN_IPHONE } from "@/lib/enIphone";
import { useEffect, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/hooks/useLanguage";
import { esAppNativa } from "@/lib/appNativa";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

// REGLAS DE USO (02/12/2026). Apple pide que en una app con chat la persona acepte, antes
// de usarla, que no hay tolerancia para contenido ofensivo ni personas abusivas (guía
// 1.2). Se muestra UNA vez por persona en la app de iPhone; en la web no molesta. Sin
// aceptar no se usa la app: la otra salida es cerrar la sesión.
// En la app de iPhone las reglas cuentan además quién puede ver Cowork (16/12/2026): v2,
// para que también la lea quien ya había aceptado las anteriores.
export const claveReglas = (userId: string) => `maven.reglasDeUso.${EN_IPHONE ? "v2" : "v1"}.${userId}`;
const EULA_APPLE = "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/";

export function ReglasDeUso() {
  const { user, signOut } = useAuth();
  const { t } = useLanguage();
  const [abierto, setAbierto] = useState(false);

  useEffect(() => {
    if (!user || !esAppNativa()) { setAbierto(false); return; }
    try { setAbierto(localStorage.getItem(claveReglas(user.id)) !== "1"); } catch { setAbierto(true); }
  }, [user]);

  if (!user || !abierto) return null;

  const aceptar = () => {
    try { localStorage.setItem(claveReglas(user.id), "1"); } catch { /* se vuelve a preguntar la próxima vez */ }
    setAbierto(false);
  };

  return (
    <Dialog open onOpenChange={() => { /* no se cierra sin elegir */ }}>
      <DialogContent className="max-w-md [&>button]:hidden" onEscapeKeyDown={(e) => e.preventDefault()} onPointerDownOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{t("pwa.reglas.titulo")}</DialogTitle>
          <DialogDescription>{t("pwa.reglas.intro")}</DialogDescription>
        </DialogHeader>
        <ul className="list-disc space-y-2 pl-5 text-sm">
          <li>{t("pwa.reglas.respeto")}</li>
          <li>{t("pwa.reglas.derechos")}</li>
          <li>{t("pwa.reglas.reportar")}</li>
          {EN_IPHONE && <li>{t("iphone.coworkVisibleRegla")}</li>}
        </ul>
        <p className="text-sm text-muted-foreground">{t("pwa.reglas.tolerancia")}</p>
        <p className="text-xs text-muted-foreground">
          {t("pwa.reglas.aceptasTambien")}{" "}
          <a className="underline" href={EN_IPHONE ? "https://app.maven-ai.me/privacy" : "/privacy"}>{t("pwa.reglas.privacidad")}</a>
          {" · "}
          <a className="underline" href={EULA_APPLE} target="_blank" rel="noreferrer">{t("pwa.reglas.terminos")}</a>
        </p>
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={() => void signOut()}>{t("pwa.reglas.salir")}</Button>
          <Button onClick={aceptar}>{t("pwa.reglas.acepto")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
