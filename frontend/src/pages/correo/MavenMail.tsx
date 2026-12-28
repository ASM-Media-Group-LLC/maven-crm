import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Inbox,
  Mail,
  PanelLeft,
  Paperclip,
  PenSquare,
  RefreshCw,
  Reply,
  Search,
  Send,
  Settings2,
  X,
} from "lucide-react";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { BOTON_CABECERA, FilaMensaje } from "./CorreoPage";
import { BotonPanelDeLectura } from "@/components/correo/OpcionesDeVista";
import { cn } from "@/lib/utils";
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
type Summary = {
  id: string;
  subject: string;
  peer: string;
  created_at: string;
  status: string;
  snippet?: string;
  unread?: boolean;
};
type Message = {
  body: string;
  attachments: { filename: string; id: string }[];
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
  return user ? <VistaCorreo key={user.id} actor={user.id} api={call} /> : null;
}
export function VistaCorreo(
  { actor, api, preview = false }: {
    actor: string;
    api: Api;
    preview?: boolean;
  },
) {
  const { t } = useLanguage();
  const [choice, choose] = useState("");
  const [manage, setManage] = useState(false);
  const [busy, setBusy] = useState(false);
  const [search, filter] = useState("");
  const [term, find] = useState("");
  const [expanded, expand] = useState(true);
  const [layout, changeLayout] = useState<"dividir" | "completa">("dividir");
  useEffect(() => {
    const timer = window.setTimeout(() => {
      find(search.trim());
      page(0);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);
  const [sent, setSent] = useState(false);
  const [offset, page] = useState(0);
  const [selected, open] = useState<Summary>();
  const [draft, write] = useState<
    { to: string; subject: string; body: string; event: string }
  >();
  const account = useQuery({
    queryKey: ["maven-mail", actor, preview],
    queryFn: () => api<Account>({ action: "inicio" }),
    retry: false,
    refetchInterval: 60000,
    gcTime: 0,
  });
  const info = account.data;
  const mine = info?.boxes.filter((b) => b.user_id === actor && b.enabled) ??
    [];
  const box = mine.find((b) => b.id === choice) ??
    (!choice ? mine[0] : undefined);
  const admin = info?.owner && (manage || !mine.length);
  const list = useQuery({
    queryKey: ["mm-list", actor, preview, box?.id, sent, offset, term],
    queryFn: () =>
      api<{ items: Summary[] }>({
        action: "lista",
        box: box?.id,
        sent,
        offset,
        term,
      }),
    enabled: !!box && !admin,
    retry: false,
    refetchInterval: 30000,
    gcTime: 0,
  });
  const message = useQuery({
    queryKey: ["mm-body", actor, preview, box?.id, selected?.id],
    queryFn: () =>
      api<Message>({ action: "abrir", box: box?.id, id: selected?.id }),
    enabled: !!selected && !!box && !admin,
    retry: false,
    gcTime: 0,
  });
  useEffect(() => {
    // Fijar el remitente aunque aparezca otro buzón primero al actualizar.
    if (!choice && box) choose(box.id);
    if (account.isSuccess && choice && !box) {
      choose("");
      page(0);
      open(undefined);
      write(undefined);
    }
  }, [choice, box, account.isSuccess]);
  useEffect(() => {
    if (message.isSuccess && selected?.unread) void list.refetch();
  }, [message.isSuccess, selected?.id]);
  function reset() {
    if (
      busy ||
      (draft && (draft.to || draft.subject || draft.body) &&
        !window.confirm(t("mail.maven.leave")))
    ) return false;
    write(undefined);
    open(undefined);
    return true;
  }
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
  function compose(to = "", subject = "") {
    if (!box || !reset()) return;
    choose(box.id);
    setManage(false);
    write({ to, subject, body: "", event: crypto.randomUUID() });
  }
  const reload = () => {
    void account.refetch();
    if (box) void list.refetch();
    if (selected && box) void message.refetch();
  };
  const problem = (e: unknown) => (
    <p className="p-5 text-sm text-destructive" role="alert">{t(key(e))}</p>
  );
  const loading = (
    <p className="p-5 text-sm text-muted-foreground">{t("mail.maven.load")}</p>
  );
  const back = preview ? null : (
    <Link
      to="/correo"
      className={BOTON_CABECERA}
      aria-label={t("mail.maven.return")}
    >
      <ArrowLeft size={16} />
    </Link>
  );
  if (!info || admin || !box || account.isError) {
    return (
      <Page>
        <PageHeader
          compacto
          icon={<Mail size={20} />}
          title={t("mail.maven.title")}
          actions={
            <>
              {back}
              <Button
                variant="outline"
                className="rounded-full"
                onClick={reload}
              >
                {t("mail.maven.refresh")}
              </Button>
              {admin && box && (
                <Button
                  className="rounded-full"
                  onClick={() => setManage(false)}
                >
                  {t("mail.maven.in")}
                </Button>
              )}
            </>
          }
        />
        {account.isError
          ? problem(account.error)
          : !info
          ? loading
          : !admin
          ? <p>{t("mail.maven.none")}</p>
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
                    const updated = await api<Account>({
                      action: "alta",
                      alias: fields.get("alias"),
                      user: fields.get("user"),
                    });
                    form.reset();
                    setManage(true);
                    if (!mine.length) {
                      choose(
                        updated.boxes.find((x) =>
                          x.user_id === actor && x.enabled
                        )?.id ?? "",
                      );
                    }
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
  const address = box.local_part + "@" + info.domain;
  const reading = !!draft || !!selected;
  const split = layout === "dividir";
  const folder = t(sent ? "mail.maven.out" : "mail.maven.in");
  return (
    <Page padded={false} scroll={false}>
      <div className="flex h-full min-h-0 flex-col gap-3 p-3 max-sm:flex-1 sm:gap-4 sm:p-4 md:p-6">
        <header className="flex shrink-0 items-center gap-2 sm:gap-3">
          {back}
          <Mail className="hidden sm:block h-5 w-5 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-lg font-bold leading-tight tracking-tight sm:text-xl">
              {t("nav.mail")}
            </h1>
            {mine.length === 1
              ? (
                <p
                  className="truncate text-xs text-muted-foreground"
                  title={address}
                >
                  {address}
                </p>
              )
              : (
                <select
                  className={"max-w-full truncate bg-transparent text-xs text-muted-foreground"}
                  aria-label={t("mail.maven.alias")}
                  value={box.id}
                  onChange={(e) => {
                    if (reset()) {
                      choose(e.target.value);
                      filter("");
                      find("");
                      page(0);
                    }
                  }}
                >
                  {mine.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.local_part}@{info.domain}
                    </option>
                  ))}
                </select>
              )}
          </div>
          <button
            type="button"
            aria-expanded={expanded}
            className={cn(BOTON_CABECERA, "hidden min-[860px]:inline-flex")}
            onClick={() => expand(!expanded)}
            aria-label={t(expanded ? "mail.hideFolders" : "mail.showFolders")}
          >
            <PanelLeft size={16} />
          </button>
          <BotonPanelDeLectura
            lectura={layout}
            onCambiar={changeLayout}
            className={cn(BOTON_CABECERA, "hidden md:inline-flex")}
          />
          {info.owner && (
            <button
              className={BOTON_CABECERA}
              aria-label={t("mail.maven.admin")}
              title={t("mail.maven.admin")}
              onClick={() => {
                if (reset()) setManage(true);
              }}
            >
              <Settings2 size={16} />
            </button>
          )}
          <button
            className={BOTON_CABECERA}
            onClick={reload}
            disabled={list.isFetching}
            aria-label={t("mail.maven.refresh")}
          >
            <RefreshCw
              size={16}
              className={cn(list.isFetching && "animate-spin")}
            />
          </button>
          <Button
            className="h-9 shrink-0 gap-2 rounded-full px-3 sm:px-5"
            disabled={busy}
            aria-label={t("mail.compose")}
            onClick={() => compose()}
          >
            <PenSquare size={16} />
            <span className="hidden sm:inline">{t("mail.compose")}</span>
          </Button>
        </header>
        <section className="vidrio flex min-h-0 flex-1 overflow-hidden max-sm:-mx-3 max-sm:!rounded-none max-sm:!border-x-0 max-sm:!border-b-0 max-sm:!bg-none max-sm:!shadow-none max-sm:![backdrop-filter:none] flex-col min-[860px]:flex-row">
          <nav
            className={cn(
              "flex shrink-0 border-b p-2 min-[860px]:flex-col min-[860px]:border-b-0 min-[860px]:border-r border-border/70 dark:border-white/[0.08]",
              expanded ? "min-[860px]:w-56" : "min-[860px]:w-[60px]",
              reading && "max-md:hidden",
            )}
          >
            {expanded && (
              <p className="hidden min-[860px]:block px-3 py-1.5 text-xs font-medium text-muted-foreground">
                {t("mail.folders")}
              </p>
            )}
            {[false, true].map((out) => {
              const Icon = out ? Send : Inbox;
              const label = t(out ? "mail.maven.out" : "mail.maven.in");
              return (
                <button
                  key={String(out)}
                  title={label}
                  aria-label={label}
                  aria-current={out === sent ? "page" : undefined}
                  className={cn(
                    "relative flex h-9 w-full items-center gap-2.5 rounded-full px-3 text-left text-sm transition-colors",
                    !expanded && "min-[860px]:justify-center min-[860px]:px-0",
                    out === sent
                      ? "bg-primary/12 font-medium text-foreground"
                      : "text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground",
                  )}
                  onClick={() => {
                    if (reset()) {
                      setSent(out);
                      filter("");
                      find("");
                      page(0);
                    }
                  }}
                >
                  <Icon
                    size={16}
                    className={cn(out === sent && "text-primary")}
                  />
                  <span className={cn(!expanded && "min-[860px]:hidden")}>
                    {label}
                  </span>
                </button>
              );
            })}
          </nav>
          <div className="flex min-h-0 min-w-0 flex-1">
            <div
              className={cn(
                "min-h-0 min-w-0 flex-col border-border/70 dark:border-white/[0.08]",
                reading ? "hidden" : "flex flex-1",
                split &&
                  "md:flex md:flex-none md:w-80 md:border-r lg:w-96 2xl:w-[28rem]",
              )}
            >
              <label className="flex items-center gap-2 border-b px-4 py-3 text-muted-foreground">
                <Search size={16} />
                <input
                  type="search"
                  maxLength={80}
                  className="w-full bg-transparent text-sm outline-none"
                  value={search}
                  onChange={(e) => filter(e.target.value)}
                  placeholder={t("mail.searchIn", { folder })}
                  aria-label={t("mail.searchIn", { folder })}
                />
              </label>
              <div className="min-h-0 flex-1 overflow-y-auto">
                {list.isError ? problem(list.error) : !list.data ? loading : (
                  <>
                    {!list.data.items.length && (
                      <p className="p-5 text-sm text-muted-foreground">
                        {term
                          ? t("mail.searchEmpty", { q: term, folder })
                          : t("mail.maven.empty")}
                      </p>
                    )}
                    {list.data.items.map((m) => (
                      <FilaMensaje
                        key={m.id}
                        m={{
                          id: m.id,
                          subject: m.subject,
                          from: sent ? address : m.peer,
                          to: sent ? m.peer : address,
                          date: m.created_at,
                          unread: !!m.unread,
                          origen: "cache",
                          inReplyTo: undefined,
                          refs: undefined,
                          snippet: m.status === "pending"
                            ? t("mail.maven.pending")
                            : m.snippet,
                        }}
                        activo={selected?.id === m.id}
                        seleccionado={false}
                        mostrarDestinatario={sent}
                        onClick={() => {
                          if (reset()) open(m);
                        }}
                        onPrecargar={() => undefined}
                      />
                    ))}
                    {(offset > 0 || list.data.items.length === 25) && (
                      <div className="flex justify-end gap-2 p-3">
                        <Button
                          variant="outline"
                          disabled={!offset}
                          onClick={() => page(offset - 25)}
                        >
                          {t("mail.maven.back")}
                        </Button>
                        <Button
                          variant="outline"
                          disabled={list.data.items.length < 25}
                          onClick={() => page(offset + 25)}
                        >
                          {t("mail.maven.next")}
                        </Button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
            <div
              className={cn(
                "min-w-0 flex-1 overflow-y-auto",
                reading ? "block" : split ? "hidden md:block" : "hidden",
              )}
            >
              {draft
                ? (
                  <form
                    className="space-y-3 p-4"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void run(async () => {
                        await api({ action: "enviar", box: box.id, ...draft });
                        write(undefined);
                        filter("");
                        find("");
                        setSent(true);
                        page(0);
                        toast.success(t("mail.maven.sent"));
                        if (sent && !offset) await list.refetch();
                      });
                    }}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-sm text-muted-foreground">
                        {t(
                          info.external
                            ? "mail.maven.pilot"
                            : "mail.maven.inside",
                        )}
                      </p>
                      <Button
                        size="icon"
                        variant="ghost"
                        type="button"
                        aria-label={t("mail.maven.close")}
                        onClick={reset}
                      >
                        <X size={16} />
                      </Button>
                    </div>
                    <input
                      className={field}
                      required
                      type="email"
                      aria-label={t("mail.maven.to")}
                      placeholder={t("mail.maven.to")}
                      disabled={busy}
                      value={draft.to}
                      onChange={(e) => write({ ...draft, to: e.target.value })}
                    />
                    <input
                      className={field}
                      required
                      maxLength={200}
                      aria-label={t("mail.maven.subject")}
                      placeholder={t("mail.maven.subject")}
                      disabled={busy}
                      value={draft.subject}
                      onChange={(e) =>
                        write({ ...draft, subject: e.target.value })}
                    />
                    <textarea
                      className="min-w-0 w-full h-52 rounded-xl border bg-background/70 p-3 text-sm focus-visible:outline-primary"
                      required
                      maxLength={50000}
                      aria-label={t("mail.maven.text")}
                      disabled={busy}
                      value={draft.body}
                      onChange={(e) =>
                        write({ ...draft, body: e.target.value })}
                    />
                    <Button disabled={busy} className="gap-2 rounded-full">
                      <Send size={16} />
                      {t("mail.maven.send")}
                    </Button>
                  </form>
                )
                : selected
                ? (
                  <article className="min-w-0 space-y-4 break-words p-5">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => open(undefined)}
                    >
                      <ArrowLeft size={16} />
                      {t(sent ? "mail.maven.out" : "mail.maven.in")}
                    </Button>
                    <div>
                      <h2 className="text-lg font-semibold">
                        {selected.subject || t("mail.maven.untitled")}
                      </h2>
                      <p className="text-sm text-muted-foreground">
                        {selected.peer}
                      </p>
                    </div>
                    {message.isError
                      ? problem(message.error)
                      : !message.data
                      ? loading
                      : (
                        <>
                          <p className="whitespace-pre-wrap text-sm leading-relaxed">
                            {message.data.body}
                          </p>
                          {message.data.attachments.map((a) => (
                            <Button
                              key={a.id}
                              variant="outline"
                              className="max-w-full gap-2"
                              onClick={() =>
                                void run(async () => {
                                  const file = await api<{ url: string }>({
                                    action: "adjunto",
                                    id: selected.id,
                                    box: box.id,
                                    file: a.id,
                                  });
                                  window.open(
                                    file.url,
                                    "_blank",
                                    "noopener,noreferrer",
                                  );
                                })}
                            >
                              <Paperclip size={15} />
                              <span className="truncate">{a.filename}</span>
                            </Button>
                          ))}
                          <div>
                            <Button
                              variant="outline"
                              className="gap-2 rounded-full"
                              onClick={() =>
                                compose(
                                  selected.peer.match(/<([^<>]+)>$/)?.[1] ||
                                    selected.peer,
                                  "Re: " + selected.subject,
                                )}
                            >
                              <Reply size={16} />
                              {t("mail.maven.reply")}
                            </Button>
                          </div>
                        </>
                      )}
                  </article>
                )
                : (
                  <div className="flex h-full flex-col items-center justify-center gap-3 text-muted-foreground">
                    <Mail className="h-10 w-10 opacity-40" />
                    <p className="text-sm">{t("mail.pickOne")}</p>
                  </div>
                )}
            </div>
          </div>
        </section>
      </div>
    </Page>
  );
}
