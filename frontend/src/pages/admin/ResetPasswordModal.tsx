import { useState } from "react";
import { getPublicBaseUrl } from "@/lib/getPublicUrl";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { KeyRound, Copy, Check, AlertTriangle, Mail, MailX } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { adminInvoke, SessionExpiredError } from "@/lib/adminInvoke";
import { useLanguage } from "@/hooks/useLanguage";
import { ConFormato } from "./ConFormato";

interface ResetPasswordModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userName: string;
  userId: string;
  userEmail?: string;
}

interface ResetPasswordResponse {
  temp_password: string;
  email_sent?: boolean;
  email_error?: string | null;
}

const ResetPasswordModal = ({ open, onOpenChange, userName, userId, userEmail }: ResetPasswordModalProps) => {
  const [step, setStep] = useState<"confirm" | "result">("confirm");
  const [tempPassword, setTempPassword] = useState("");
  const [emailSent, setEmailSent] = useState<boolean | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const { toast } = useToast();
  const { t } = useLanguage();

  const handleReset = async () => {
    setIsLoading(true);
    try {
      const data = await adminInvoke<ResetPasswordResponse>("admin-user-actions", {
        action: "reset_password",
        user_id: userId,
      });
      setTempPassword(data.temp_password);
      setEmailSent(data.email_sent ?? false);
      setEmailError(data.email_error ?? null);
      setStep("result");
    } catch (e: any) {
      const title = e instanceof SessionExpiredError ? t("common.sessionExpired") : t("common.error");
      toast({ title, description: e.message, variant: "destructive" });
    } finally {
      setIsLoading(false);
    }
  };

  const copiar = async (contenido: string, clave = false) => {
    try {
      await navigator.clipboard.writeText(contenido);
      setCopied(clave);
      toast({ title: t("admin.copiedToClipboard") });
    } catch {
      toast({ title: t("admin.resetPw.copyFailed"), variant: "destructive" });
    }
  };

  const handleClose = () => {
    if (isLoading) return;
    setStep("confirm");
    setTempPassword("");
    setCopied(false);
    setEmailSent(null);
    setEmailError(null);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-warning/15 text-warning">
              <KeyRound className="h-5 w-5" />
            </div>
            <DialogTitle>{t("admin.resetPw.title")}</DialogTitle>
          </div>
          <DialogDescription className="sr-only">{t("admin.resetPw.srDescription")}</DialogDescription>
          {userEmail && <p className="break-all text-sm text-muted-foreground">{userEmail}</p>}
        </DialogHeader>

        {step === "confirm" ? (
          <>
            <div className="flex items-start gap-3 rounded-lg border border-warning/30 bg-warning/10 p-4">
              <AlertTriangle className="h-5 w-5 text-warning mt-0.5 shrink-0" />
              <p className="text-sm text-warning">
                <ConFormato texto={t("admin.resetPw.confirm", { name: userName || t("admin.thisUser") })} />
              </p>
            </div>
            <DialogFooter className="gap-2 sm:gap-0">
              <Button variant="outline" onClick={handleClose} disabled={isLoading}>
                {t("common.cancel")}
              </Button>
              <Button
                onClick={handleReset}
                disabled={isLoading}
                className="bg-warning hover:bg-warning/90 text-white"
              >
                {isLoading ? t("admin.resetPw.resetting") : t("admin.resetPw.title")}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              {t("admin.resetPw.done")}
            </p>

            {/* Estado del email — verde si Resend respondió 2xx, amber
                si la key no está configurada o falló el envío. En ambos
                casos el password ya quedó cambiado en auth.users. */}
            {emailSent ? (
              <div className="flex items-start gap-2 rounded-lg border border-success/30 bg-success/10 p-3">
                <Mail className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                <p className="text-sm text-success">
                  {t("admin.resetPw.emailSent")}
                </p>
              </div>
            ) : (
              <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 p-3">
                <MailX className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                <div className="text-sm text-warning">
                  <p className="font-medium">{t("admin.resetPw.emailNotSent")}</p>
                  <p className="mt-0.5 text-xs text-warning">
                    {/* El texto del error lo manda el edge tal cual: es un DATO, se
                        compara con el valor exacto del servidor. */}
                    {emailError === "RESEND_API_KEY no configurada"
                      ? t("admin.resetPw.noResendKey")
                      : emailError ?? t("admin.resetPw.shareManually")}
                  </p>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-sm font-medium">{t("admin.addUser.tempPassword")}</label>
              <div className="flex gap-2">
                <Input value={tempPassword} readOnly className="font-mono" />
                <Button variant="outline" size="icon" onClick={() => void copiar(tempPassword, true)} className="shrink-0" aria-label={t("common.copy")}>
                  {copied ? <Check className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4" />}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                {t("admin.resetPw.mustChange")}
              </p>
            </div>

            <DialogFooter>
              {userEmail && (
                <Button variant="outline" onClick={() => void copiar(t("admin.resetPw.invite", {
                  login: new URL("/login", getPublicBaseUrl()).href,
                  email: userEmail,
                }))}>
                  {t("admin.resetPw.copyInvite")}
                </Button>
              )}
              <Button onClick={handleClose}>{t("common.close")}</Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default ResetPasswordModal;
