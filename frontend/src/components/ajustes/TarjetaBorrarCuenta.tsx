import { useState } from "react";
import { UserX } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/hooks/useLanguage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TarjetaAjuste } from "@/components/ajustes/PiezasAjustes";

// BORRAR MI CUENTA (01/12/2026). Apple exige que quien tiene cuenta pueda borrarla
// desde la app (guía 5.1.1(v)). Va a la misma papelera de 30 días que «Eliminar» del
// panel (edge admin-user-actions, acción borrar_mi_cuenta): se cierra la sesión en todos
// lados y, si fue un error, un admin la recupera dentro de esos 30 días. El dueño no
// puede (dejaría la empresa sin dueño): la edge lo frena y aquí se le explica.
export function TarjetaBorrarCuenta() {
  const { t } = useLanguage();
  const { signOut } = useAuth();
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState("");
  const [borrando, setBorrando] = useState(false);
  const palabra = t("settings.borrarCuenta.palabra");

  const borrar = async () => {
    setBorrando(true);
    const { data, error } = await supabase.functions.invoke("admin-user-actions", { body: { action: "borrar_mi_cuenta" } });
    if (error || !(data as { success?: boolean } | null)?.success) {
      setBorrando(false);
      let razon: string | undefined;
      try {
        razon = ((await (error as { context?: Response } | null)?.context?.json?.()) as { reason?: string } | undefined)?.reason;
      } catch { /* sin cuerpo */ }
      toast.error(t(razon === "es_dueno" ? "settings.borrarCuenta.esDueno" : "settings.borrarCuenta.error"));
      return;
    }
    await signOut().catch(() => { /* la sesión ya quedó revocada en el servidor */ });
    window.location.replace("/login");
  };

  return (
    <>
      <TarjetaAjuste
        icono={<UserX />}
        titulo={t("settings.borrarCuenta.titulo")}
        pie={
          <Button variant="outline" onClick={() => { setTexto(""); setAbierto(true); }} className="h-9 gap-2 rounded-full px-4 text-destructive">
            <UserX className="h-4 w-4" />
            {t("settings.borrarCuenta.boton")}
          </Button>
        }
      >
        <p className="text-sm text-muted-foreground">{t("settings.borrarCuenta.explica")}</p>
      </TarjetaAjuste>

      <Dialog open={abierto} onOpenChange={(o) => !borrando && setAbierto(o)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("settings.borrarCuenta.confirmarTitulo")}</DialogTitle>
            <DialogDescription>{t("settings.borrarCuenta.confirmarTexto")}</DialogDescription>
          </DialogHeader>
          <Input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={palabra} autoCapitalize="characters" aria-label={palabra} />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAbierto(false)} disabled={borrando}>{t("settings.borrarCuenta.cancelar")}</Button>
            <Button variant="destructive" onClick={() => void borrar()} disabled={borrando || texto.trim().toUpperCase() !== palabra}>
              {t("settings.borrarCuenta.confirmar")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
