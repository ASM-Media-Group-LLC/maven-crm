import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Bell, Camera, ChevronRight, Globe, KeyRound, Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Page } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/UserAvatar";
import ChangePasswordModal from "@/components/dashboard/ChangePasswordModal";
import { TarjetaAjuste } from "@/components/ajustes/PiezasAjustes";
import { TarjetaBorrarCuenta } from "@/components/ajustes/TarjetaBorrarCuenta";
import { TarjetaDeApariencia } from "@/components/ajustes/TarjetaDeApariencia";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/hooks/useLanguage";
import { useMyProfile, useUploadUserAvatar } from "@/hooks/useUserProfile";
import { IDIOMAS, NOMBRE_IDIOMA, type Idioma } from "@/lib/idiomas";
import { mensajeAmigable } from "@/lib/mensajeAmigable";

/** Ajustes del iPhone: solo la cuenta de la persona. La empresa se administra en la computadora. */
export default function Ajustes() {
  const { t, language, setLanguage } = useLanguage();
  const { user } = useAuth();
  const { data: perfil } = useMyProfile();
  const subir = useUploadUserAvatar();
  const archivo = useRef<HTMLInputElement>(null);
  const [clave, setClave] = useState(false);
  const nombre = perfil?.full_name || user?.email || "Maven";

  const elegirFoto = async (f: File | undefined) => {
    if (!f) return;
    try {
      await subir.mutateAsync(f);
      toast.success(t("settings.photoUpdated"));
    } catch (e) {
      toast.error(t("settings.couldNotUpload"), { description: mensajeAmigable(e) });
    } finally {
      if (archivo.current) archivo.current.value = "";
    }
  };

  return (
    <Page>
      <div className="flex flex-col gap-5 pb-safe">
        <h1 className="font-display text-2xl font-bold tracking-tight">{t("nav.settings")}</h1>
        <section className="tarjeta-ficha flex items-center gap-4 p-4">
          <UserAvatar name={nombre} src={perfil?.avatar_url ?? null} seed={perfil?.avatar_seed} className="h-16 w-16" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">{nombre}</div>
            <div className="truncate text-xs text-muted-foreground">{user?.email}</div>
          </div>
          <Button type="button" variant="outline" size="icon" className="h-11 w-11 rounded-full" disabled={subir.isPending}
            onClick={() => archivo.current?.click()} aria-label={t("settings.changePhotoAria")}>
            {subir.isPending ? <Loader2 className="h-5 w-5 animate-spin" /> : <Camera className="h-5 w-5" />}
          </Button>
          <input ref={archivo} type="file" accept="image/*" className="hidden" onChange={(e) => void elegirFoto(e.target.files?.[0])} />
        </section>
        <Link to="/ajustes/notificaciones" className="tarjeta-ficha flex min-h-12 items-center gap-3 p-4 text-sm font-medium">
          <Bell className="h-5 w-5 text-primary" /> {t("iphone.avisos")} <ChevronRight className="ml-auto h-4 w-4 text-muted-foreground" />
        </Link>
        <label className="tarjeta-ficha flex min-h-12 items-center gap-3 p-4 text-sm font-medium">
          <Globe className="h-5 w-5 text-primary" /> {t("topbar.idioma")}
          <select value={language} onChange={(e) => setLanguage(e.target.value as Idioma)} className="ml-auto bg-transparent text-right text-base text-muted-foreground outline-none">
            {IDIOMAS.map((l) => <option key={l} value={l}>{NOMBRE_IDIOMA[l]}</option>)}
          </select>
        </label>
        <TarjetaDeApariencia />
        <TarjetaAjuste icono={<KeyRound />} titulo={t("settings.security")}
          pie={<Button variant="outline" onClick={() => setClave(true)} className="h-11 rounded-full px-4">{t("topbar.changePassword")}</Button>} />
        <ChangePasswordModal open={clave} onOpenChange={setClave} />
        <a href="https://app.maven-ai.me/privacy" target="_blank" rel="noreferrer" className="tarjeta-ficha flex min-h-12 items-center gap-3 p-4 text-sm font-medium">
          <ShieldCheck className="h-5 w-5 text-primary" /> {t("pwa.reglas.privacidad")} <ChevronRight className="ml-auto h-4 w-4 text-muted-foreground" />
        </a>
        <TarjetaBorrarCuenta />
      </div>
    </Page>
  );
}
