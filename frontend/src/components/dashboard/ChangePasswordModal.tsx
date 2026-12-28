import { useState } from "react";
import { Eye, EyeOff, Check, X } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/hooks/useLanguage";

interface ChangePasswordModalProps {
  open: boolean;
  salir?: () => Promise<void>;
  onOpenChange: (open: boolean) => void;
}

const ChangePasswordModal = ({ open, onOpenChange, salir }: ChangePasswordModalProps) => {
  const { toast } = useToast();
  const { t } = useLanguage();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);

  const hasMinLength = password.length >= 8;
  const hasUppercase = /[A-Z]/.test(password);
  const hasNumber = /\d/.test(password);
  const passwordsMatch = password === confirm && confirm.length > 0;
  const isValid = hasMinLength && hasUppercase && hasNumber && passwordsMatch;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (!isValid) {
      toast({ title: t("common.error"), description: t("shared.password.notMet"), variant: "destructive" });
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.updateUser({ password })
      .catch(() => ({ error: new Error(t("auth.initialRetry")) }));
    setLoading(false);
    if (error) {
      toast({ title: t("common.error"), description: error.message, variant: "destructive" });
    } else {
      toast({ title: t("auth.passwordUpdated"), description: t("shared.password.changedDesc") });
      setPassword("");
      setConfirm("");
      if (salir) {
        // La nueva sesión lee los metadatos de la base tras el cambio.
        const fresh = await supabase.auth.refreshSession().catch(() => null);
        if (!fresh?.data.session || fresh.data.session.user.app_metadata?.cambio_inicial === true) await salir();
      } else onOpenChange(false);
    }
  };

  const RequirementItem = ({ met, label }: { met: boolean; label: string }) => (
    <div className="flex items-center gap-1.5 text-xs">
      {met ? <Check className="h-3 w-3 text-success" /> : <X className="h-3 w-3 text-muted-foreground" />}
      <span className={met ? "text-success" : "text-muted-foreground"}>{label}</span>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent sinCerrar={!!salir} className="sm:max-w-md max-h-[92dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("topbar.changePassword")}</DialogTitle>
          {salir && <p className="text-sm text-muted-foreground">{t("auth.initialHint")}</p>}
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label>{t("auth.newPassword")}</Label>
            <div className="relative">
              <Input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t("auth.reqMinLength")}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7 text-muted-foreground"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? t("shared.password.hide") : t("shared.password.show")}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </Button>
            </div>
          </div>
          <div className="space-y-2">
            <Label>{t("auth.confirmPassword")}</Label>
            <div className="relative">
              <Input
                type={showConfirm ? "text" : "password"}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder={t("shared.password.repeat")}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7 text-muted-foreground"
                onClick={() => setShowConfirm(!showConfirm)}
                aria-label={showConfirm ? t("shared.password.hide") : t("shared.password.show")}
              >
                {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </Button>
            </div>
          </div>
          <div className="space-y-1.5 pt-1">
            <RequirementItem met={hasMinLength} label={t("auth.reqMinLength")} />
            <RequirementItem met={hasUppercase} label={t("auth.reqUppercase")} />
            <RequirementItem met={hasNumber} label={t("auth.reqNumber")} />
            <RequirementItem met={passwordsMatch} label={t("auth.reqMatch")} />
          </div>
          <Button type="submit" className="w-full" disabled={loading || !isValid}>
            {loading ? t("shared.password.updating") : t("auth.updatePassword")}
          </Button>
          {salir && <Button type="button" variant="ghost" className="w-full" disabled={loading} onClick={() => void salir()}>{t("topbar.logout")}</Button>}
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default ChangePasswordModal;
