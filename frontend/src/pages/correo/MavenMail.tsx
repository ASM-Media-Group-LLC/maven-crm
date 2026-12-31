import { useState } from "react";
import { ArrowLeft, Mail } from "lucide-react";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/hooks/useLanguage";
import { supabase } from "@/integrations/supabase/client";
import type { TranslationKey } from "@/lib/i18n";
import { toast } from "sonner";

type Box = {
  id: string;
  user_id: string;
  local_part: string;
  enabled: boolean;
};
type Person = { id: string; full_name: string };
type Account = {
  owner: boolean;
  actor: string;
  boxes: Box[];
  domain: string;
  people: Person[];
  external: boolean;
};
type Payload = Record<string, unknown>;
export type Api = <T>(body: Payload) => Promise<T>;

const call: Api = async <T,>(body: Payload) => {
  const { data, error } = await supabase.functions.invoke("maven-mail", {
    body,
  });
  if (error) {
    const result = await error.context?.json?.().catch(() => null);
    throw new Error(result?.error || "error");
  }
  return data as T;
};
const field =
  "min-w-0 w-full h-10 rounded-xl border bg-background/70 px-3 text-sm focus-visible:outline-primary";
const errors = [
  "forbidden",
  "restricted",
  "permission",
  "duplicate",
  "unknown",
  "invalid",
  "config",
  "provider",
];
const key = (e: unknown) =>
  ("mail.maven." +
    (e instanceof Error && errors.includes(e.message)
      ? e.message
      : "error")) as TranslationKey;
export default function MavenMail() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const api = call;
  const account = useQuery({
    queryKey: ["mm-admin", user?.id],
    enabled: !!user,
    queryFn: () => api<Account>({ action: "inicio" }),
    retry: false,
    gcTime: 0,
  });
  const info = account.data;
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast.error(t(key(e)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page>
      <PageHeader
        compacto
        title={t("mail.maven.admin")}
        actions={
          <>
            <Link
              className="inline-flex gap-2 text-sm items-center"
              to="/correo"
            >
              <ArrowLeft size={16} />
              {t("mail.maven.return")}
            </Link>
            <Button
              variant="outline"
              className="rounded-full"
              onClick={() => void account.refetch()}
            >
              {t("mail.maven.refresh")}
            </Button>
          </>
        }
      />
      {account.isError
        ? <p role="alert">{t(key(account.error))}</p>
        : !info
        ? <p>{t("mail.maven.load")}</p>
        : !info.owner
        ? <p>{t("mail.maven.forbidden")}</p>
        : (
          <section className="vidrio space-y-5 rounded-2xl border p-5">
            <div>
              <h2 className="font-display text-lg font-semibold">
                {t("mail.maven.subtitle")}
              </h2>
              <p className="text-sm text-muted-foreground">
                {t("mail.maven.private")}
              </p>
            </div>
            <form
              className="grid gap-3 md:grid-cols-[1fr_1.4fr_auto] md:items-end"
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const fields = new FormData(form);
                void run(async () => {
                  await api<Account>({
                    action: "alta",
                    alias: fields.get("alias"),
                    user: fields.get("user"),
                  });
                  form.reset();
                  await account.refetch();
                });
              }}
            >
              <label className="text-sm">
                {t("mail.maven.user")}
                <select
                  name="user"
                  className={field + " mt-1"}
                  required
                  defaultValue=""
                >
                  <option disabled value="">{t("mail.maven.choose")}</option>
                  {info.people.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.full_name} · {person.id.slice(0, 6)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="min-w-0 text-sm">
                {t("mail.maven.alias")}
                <span className="mt-1 flex items-center gap-2">
                  <input
                    aria-label={t("mail.maven.name")}
                    className={field}
                    required
                    name="alias"
                    autoCapitalize="none"
                    maxLength={64}
                  />
                  <span className="shrink-0 whitespace-nowrap text-muted-foreground">
                    @{info.domain}
                  </span>
                </span>
              </label>
              <Button disabled={busy} className="h-10 rounded-full">
                {t("mail.maven.create")}
              </Button>
            </form>
            <ul className="divide-y">
              {info.boxes.map((item) => (
                <li key={item.id} className="flex items-center gap-3 py-3">
                  <Mail size={17} />
                  <div className="min-w-0 flex-1">
                    <p className="break-all text-sm font-medium">
                      {item.local_part}@{info.domain}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {info.people.find((p) =>
                        p.id === item.user_id
                      )?.full_name}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="rounded-full"
                    disabled={busy}
                    onClick={() => {
                      if (
                        !item.enabled ||
                        window.confirm(t("mail.maven.confirm"))
                      ) {
                        void run(async () => {
                          await api({
                            action: "estado",
                            box: item.id,
                            enabled: !item.enabled,
                          });
                          await account.refetch();
                        });
                      }
                    }}
                  >
                    {t(
                      item.enabled ? "mail.maven.pause" : "mail.maven.resume",
                    )}
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        )}
    </Page>
  );
}
