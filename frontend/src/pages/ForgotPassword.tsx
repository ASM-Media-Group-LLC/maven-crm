import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import AuthLayout from "@/components/auth/AuthLayout";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/hooks/useLanguage";
import { Loader2, ArrowLeft } from "lucide-react";

const ForgotPassword = () => {
  const { t } = useLanguage();
  // Desde el portal de creadoras (?desde=portal) se vuelve a su pantalla de entrar.
  const [params] = useSearchParams();
  const volverA = params.get("desde") === "portal" ? "/portal/entrar" : "/login";
  const { toast } = useToast();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!email.trim()) {
      toast({ title: t("auth.fieldRequired"), description: t("auth.fieldRequiredDesc"), variant: "destructive" });
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email.trim())) {
      toast({ title: t("auth.invalidEmail"), description: t("auth.invalidEmailDesc"), variant: "destructive" });
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("forgot-password", {
        body: { email: email.trim() },
      });
      if (error || data?.ok !== true) throw new Error();
      setSent(true);
    } catch {
      toast({ title: t("auth.forgotUnavailable"), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout>
      <div className="space-y-6">
        <div className="flex flex-col items-center gap-2">
          <h2 className="text-2xl font-bold text-white">{t("auth.forgotTitle")}</h2>
        </div>

        {sent ? (
          <div className="space-y-4 text-center">
            <p className="text-sm text-white/70">
              {t("auth.forgotSent")}
            </p>
            <Link to={volverA} className="inline-flex items-center gap-2 text-sm text-white/60 hover:text-white hover:underline">
              <ArrowLeft className="h-4 w-4" />
              {t("auth.backToLogin")}
            </Link>
          </div>
        ) : (
          <>
            <p className="text-sm text-white/50 text-center">
              {t("auth.forgotInstruction")}
            </p>
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="email" className="text-white/70">{t("auth.email")}</Label>
                <Input id="email" type="email" placeholder={t("auth.emailPlaceholder")} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" className="bg-white/10 border-white/10 text-white placeholder:text-white/30" />
              </div>
              <Button type="submit" className="w-full" disabled={loading}>
                {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {t("auth.forgotButton")}
              </Button>
            </form>
            <div className="flex flex-col items-center gap-2 text-sm">
              <Link to={volverA} className="inline-flex items-center gap-2 text-white/60 hover:text-white hover:underline">
                <ArrowLeft className="h-4 w-4" />
                {t("auth.backToLogin")}
              </Link>
            </div>
          </>
        )}
      </div>
    </AuthLayout>
  );
};

export default ForgotPassword;
