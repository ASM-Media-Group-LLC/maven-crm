import { useState, useMemo, useEffect } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Search, LayoutGrid, List, Shield, UserCog, Users, User, Plus, ArrowLeft, Clock } from "lucide-react";
import { useLocation, useNavigate, useSearchParams, Link } from "react-router-dom";
import StatChip from "@/components/StatChip";
import { useAdminUsers, type AdminUser } from "./useAdminUsers";
import UsersTable from "./UsersTable";
import UsersGrid from "./UsersGrid";
import ChangeRoleModal from "./ChangeRoleModal";
import EditUserModal from "./EditUserModal";
import DeleteUserDialog from "./DeleteUserDialog";
import RolesContent from "./RolesContent";
import ResetPasswordModal from "./ResetPasswordModal";
import MigrarCorreoModal from "./MigrarCorreoModal";
import AddUserModal, { type CredencialesCreadas } from "./AddUserModal";
import PapeleraTabla from "./PapeleraTabla";
import { usePapelera } from "./usePapelera";
import { useUserRole, type AppRole } from "@/hooks/useUserRole";
import { usePermissions } from "@/hooks/usePermissions";
import { useIsMobile } from "@/hooks/use-mobile";
import { Loader2 } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { avisarPersona } from "@/lib/avisoPersona";
import { adminInvoke, SessionExpiredError } from "@/lib/adminInvoke";
import { PageHeader } from "@/components/ui/page-header";
import { useLanguage } from "@/hooks/useLanguage";
import { usePermisosUsuarios } from "./usePermisosUsuarios";

// Búsqueda tolerante: sin distinguir mayúsculas ni tildes, porque el roster está
// lleno de apellidos acentuados (Suárez, Durán, Pinzón) y nadie los tipea con tilde.
const norm = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");

const AdminUsuarios = () => {
  const { t } = useLanguage();
  const funcionesUsuario = usePermisosUsuarios();
  const [credenciales, setCredenciales] = useState<CredencialesCreadas | null>(null);
  const navigate = useNavigate();
  // Esta pantalla vive en dos lados: embebida en Settings (?sub=usuarios) y con
  // ruta propia (/admin/usuarios). Embebida, Settings ya pone su "Volver al
  // menú" arriba, así que el botón propio quedaba duplicado — dos flechas de
  // volver apiladas diciendo casi lo mismo.
  const embebidaEnSettings = useLocation().pathname === "/settings";
  const { canAccess, isLoading: permisosCargando } = usePermissions();
  const { users, isLoading, refetch, changeRole, isChangingRole, stats } = useAdminUsers();
  // ?pestana=roles&permisos=<rol>: se entra a Roles con los permisos de ese rol abiertos
  // (lo usa Conectar tu plataforma con los roles nuevos que llegan sin permisos).
  const [params] = useSearchParams();
  const permisosDe = params.get("pestana") === "roles" ? params.get("permisos") : null;
  const [search, setSearch] = useState(() => permisosDe ?? "");
  const [view, setView] = useState<"list" | "grid">("list");
  // Las tarjetas de arriba eran decorativas. Ahora filtran: clic en "Admins" deja
  // sólo los admins, clic de nuevo (o en "Total") limpia.
  const [filtroRol, setFiltroRol] = useState<"admins" | "managers" | "chatters" | null>(null);
  // En mobile la tabla es injugable: mide ~844px intrínsecos (6 columnas) y hay
  // que barrerla en horizontal con la columna de acciones sticky encima. Las
  // tarjetas (UsersGrid) ya existían para eso, así que en pantalla chica se
  // fuerzan y se esconde el selector — elegir "lista" ahí solo empeora todo.
  const isMobile = useIsMobile();
  const vistaEfectiva = isMobile ? "grid" : view;
  const [activeTab, setActiveTab] = useState<"usuarios" | "roles" | "papelera">(
    () => (params.get("pestana") === "roles" ? "roles" : "usuarios"),
  );
  const [selectedUser, setSelectedUser] = useState<AdminUser | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [addUserOpen, setAddUserOpen] = useState(false);
  const [resetPwOpen, setResetPwOpen] = useState(false);
  const [migrarCorreoOpen, setMigrarCorreoOpen] = useState(false);
  const [createRoleOpen, setCreateRoleOpen] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Nombre O correo: el correo ya se muestra en ambas vistas (UsersTable/UsersGrid),
  // así que buscar por él no expone nada nuevo. Ojo: si la edge function list_users
  // falla, useAdminUsers deja email en "" y solo queda la búsqueda por nombre.
  const filtered = useMemo(() => {
    const porRol =
      filtroRol === "admins" ? users.filter((u) => u.role === "admin")
      : filtroRol === "managers" ? users.filter((u) => u.role === "manager")
      : filtroRol === "chatters" ? users.filter((u) => u.role === "Chatter")
      : users;
    const q = norm(search);
    const base = q
      ? porRol.filter((u) => norm(u.full_name ?? "").includes(q) || norm(u.email).includes(q))
      : porRol;
    // Alfabético por nombre; quien no tenga nombre cargado se ordena por su correo
    // para que no queden todos amontonados al principio. localeCompare con "es"
    // pone la ñ donde va y trata á/a como la misma letra.
    return [...base].sort((a, b) =>
      (a.full_name?.trim() || a.email).localeCompare(
        b.full_name?.trim() || b.email,
        "es",
        { sensitivity: "base" },
      ),
    );
  }, [users, search, filtroRol]);

  const handleEditRole = (user: AdminUser) => {
    if (funcionesUsuario.posiciones) { navigate(`/ajustes/posiciones?persona=${encodeURIComponent(user.id)}`); return; }
    setSelectedUser(user);
    setModalOpen(true);
  };

  const handleConfirmRole = (userId: string, role: AppRole) => {
    changeRole({ userId, role }, { onSuccess: () => setModalOpen(false) });
  };

  const adminAction = useMutation({
    mutationFn: async (body: Record<string, unknown>) => {
      return adminInvoke("admin-user-actions", body);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
    },
    // OJO: el `onError` de la mutación y el de cada `mutate` corren LOS DOS.
    // El alta trae el suyo, con la cara de quien se estaba creando, así que
    // acá se saltea o salen dos avisos del mismo error.
    onError: (e: Error, variables) => {
      if (e instanceof SessionExpiredError) {
        toast({ title: t("common.sessionExpired"), description: e.message, variant: "destructive" });
        return;
      }
      if ((variables as { action?: string } | undefined)?.action === "create_user") return;
      toast({ title: t("admin.users.actionFailed"), description: e.message, variant: "destructive" });
    },
  });

  const handleEdit = (user: AdminUser) => { setSelectedUser(user); setEditOpen(true); };
  const handleDelete = (user: AdminUser) => { setSelectedUser(user); setDeleteOpen(true); };
  const handleResetPassword = (user: AdminUser) => {
    setSelectedUser(user);
    setResetPwOpen(true);
  };

  /** Cambiar el correo de acceso y crearle la casilla del equipo.
   *  El backend (`migrate_email`) ya hacia las dos cosas; lo que faltaba
   *  era la pantalla — se venia haciendo a mano. */
  const handleMigrarCorreo = (user: AdminUser) => {
    setSelectedUser(user);
    setMigrarCorreoOpen(true);
  };

  // "Employees" contaba un rol que ya no tiene nadie y salía siempre en 0. Lo
  // reemplaza Chatters, el grupo más grande. Cada tarjeta filtra la lista.
  const kpis = [
    { key: null, label: "Total", value: String(stats.total), icon: Users, color: "bg-primary" },
    { key: "admins" as const, label: "Admins", value: String(stats.admins), icon: Shield, color: "bg-destructive" },
    { key: "managers" as const, label: "Managers", value: String(stats.managers), icon: UserCog, color: "bg-warning" },
    { key: "chatters" as const, label: "Chatters", value: String(stats.chatters), icon: User, color: "bg-success" },
  ];

  // El tab "Roles" (CRUD de roles + permisos) se gatea con el permiso "Roles".
  // El fallback de canAccess concede a quien tenga el módulo Administración, así que
  // los admins (que además bypassan) lo siguen viendo; permite restringirlo por rol.
  const { isAdmin } = useUserRole();
  const papelera = usePapelera(activeTab === "papelera");

  const canManageRoles = canAccess("Administración", "Roles");
  // Entrar por URL a Roles sin el permiso de Roles: de vuelta a Usuarios (cuando los
  // permisos ya cargaron; mientras cargan, canAccess da false para todos).
  useEffect(() => {
    if (!permisosCargando && activeTab === "roles" && !canManageRoles) setActiveTab("usuarios");
  }, [permisosCargando, activeTab, canManageRoles]);
  useEffect(() => {
    if (activeTab === "roles" && canManageRoles && funcionesUsuario.posiciones) navigate("/ajustes/posiciones", { replace: true });
  }, [activeTab, canManageRoles, funcionesUsuario.posiciones, navigate]);
  const tabs = [
    { key: "usuarios" as const, label: t("admin.usersLabel") },
    ...(canManageRoles ? [{ key: "roles" as const, label: "Roles" }] : []),
    // Quien puede eliminar puede recuperar; purgar antes del plazo es solo-admin
    // y eso lo gatea la propia tabla (y la edge, que es lo que manda).
    { key: "papelera" as const, label: t("admin.users.tabDeleted") },
  ];

  return (
    <main className="flex-1 flex flex-col h-full overflow-hidden min-w-0">
            {/* Fixed Header */}
            <header className="bg-background/30 backdrop-blur-xl px-4 sm:px-6 pt-4 sm:pt-6 pb-4 border-b border-white/10 shrink-0">
              {!embebidaEnSettings && (
                <button
                  type="button"
                  onClick={() => navigate("/settings")}
                  className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
                >
                  <ArrowLeft className="h-4 w-4" />
                  {t("admin.users.backToSettings")}
                </button>
              )}
              <PageHeader
                title={t("admin.users.title")}
                subtitle={t("admin.users.subtitle")}
                actions={
                  <div className="flex items-center gap-2">
                    <Button asChild variant="outline" size="sm">
                      <Link to="/admin/horarios"><Clock className="h-4 w-4 mr-1" />{t("admin.horarios.titulo")}</Link>
                    </Button>
                    {activeTab === "usuarios" && funcionesUsuario.agregar ? (
                      <Button variant="outline" size="sm" onClick={() => setAddUserOpen(true)}>
                        <Plus className="h-4 w-4 mr-1" />
                        {t("admin.users.addUser")}
                      </Button>
                    ) : activeTab === "roles" ? (
                      <Button variant="outline" size="sm" onClick={() => setCreateRoleOpen(true)}>
                        <Plus className="h-4 w-4 mr-1" />
                        {t("admin.users.newRole")}
                      </Button>
                    ) : null}
                  </div>
                }
              />
            </header>

            {/* Scrollable Area */}
            <div className="flex-1 overflow-auto p-6 space-y-6">
              {/* KPIs — estáticas (la tabla detallada vive abajo) */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {kpis.map((kpi) => (
                  <StatChip
                    key={kpi.label}
                    label={kpi.label}
                    value={kpi.value}
                    icon={<kpi.icon className="h-3.5 w-3.5" />}
                    color={kpi.color}
                    onClick={() => setFiltroRol((prev) => (prev === kpi.key ? null : kpi.key))}
                    className={filtroRol === kpi.key ? "border-primary ring-1 ring-primary/40" : undefined}
                  />
                ))}
              </div>

              {/* Tab bar */}
              <div className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 p-1">
                {tabs.map((tab) => (
                  <Button
                    key={tab.key}
                    variant={activeTab === tab.key ? "secondary" : "ghost"}
                    size="sm"
                    onClick={() => { setActiveTab(tab.key); setSearch(""); }}
                  >
                    {tab.label}
                  </Button>
                ))}
              </div>

              {/* Search bar — no va en la papelera: son pocas filas y la vista
                  ya trae su propia explicación arriba. */}
              <div className={activeTab === "papelera" ? "hidden" : "flex items-center justify-between"}>
                <div className="relative flex-1 max-w-sm">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder={activeTab === "usuarios" ? t("admin.users.searchUsers") : t("admin.users.searchRoles")}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="pl-9"
                  />
                </div>
                <div className="hidden sm:flex gap-1 border rounded-md p-0.5">
                  <Button variant={view === "list" ? "secondary" : "ghost"} size="icon" className="h-8 w-8" onClick={() => setView("list")} aria-label={t("admin.users.listView")}>
                    <List className="h-4 w-4" />
                  </Button>
                  <Button variant={view === "grid" ? "secondary" : "ghost"} size="icon" className="h-8 w-8" onClick={() => setView("grid")} aria-label={t("admin.users.gridView")}>
                    <LayoutGrid className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              {activeTab === "papelera" ? (
                <PapeleraTabla
                  cuentas={papelera.cuentas}
                  diasDePapelera={papelera.diasDePapelera}
                  isLoading={papelera.isLoading}
                  puedePurgar={isAdmin && funcionesUsuario.desactivar}
                  puedeRecuperar={funcionesUsuario.desactivar}
                  onRecuperar={(id) => papelera.recuperar.mutate(id)}
                  onPurgar={(id) => papelera.purgar.mutate(id)}
                  recuperando={papelera.recuperar.isPending}
                  purgando={papelera.purgar.isPending}
                  error={papelera.error}
                  onReintentar={() => { void papelera.refetch(); }}
                />
              ) : activeTab === "usuarios" ? (
                <>
                  {/* Content */}
                  {isLoading ? (
                    <div className="flex justify-center py-12">
                      <Loader2 className="h-8 w-8 animate-spin text-primary" />
                    </div>
                  ) : filtered.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
                      <Users className="h-12 w-12 mb-3 opacity-40" />
                      <p>{t("admin.users.empty")}</p>
                    </div>
                  ) : vistaEfectiva === "list" ? (
                    <UsersTable
                      users={filtered}
                      onEditRole={handleEditRole}
                      onEdit={handleEdit}
                      onResetPassword={handleResetPassword}
                      onMigrarCorreo={handleMigrarCorreo}
                      onDelete={handleDelete}
                      onRemoveRole={(user) => {
                        if (funcionesUsuario.posiciones) { handleEditRole(user); return; }
                        adminAction.mutate(
                          { action: "remove_role", user_id: user.id },
                          { onSuccess: () => avisarPersona({
                            nombre: user.full_name || t("admin.noName"), foto: user.avatar_url, seed: user.avatar_seed,
                            titulo: t("admin.users.roleRemoved"), detalle: user.full_name || undefined, tono: "ojo",
                          }) }
                        );
                      }}
                    />
                  ) : (
                    <UsersGrid
                      users={filtered}
                      onEditRole={handleEditRole}
                      onEdit={handleEdit}
                      onResetPassword={handleResetPassword}
                      onMigrarCorreo={handleMigrarCorreo}
                      onDelete={handleDelete}
                      onRemoveRole={(user) => {
                        if (funcionesUsuario.posiciones) { handleEditRole(user); return; }
                        adminAction.mutate(
                          { action: "remove_role", user_id: user.id },
                          { onSuccess: () => avisarPersona({
                            nombre: user.full_name || t("admin.noName"), foto: user.avatar_url, seed: user.avatar_seed,
                            titulo: t("admin.users.roleRemoved"), detalle: user.full_name || undefined, tono: "ojo",
                          }) }
                        );
                      }}
                    />
                  )}

                  <ChangeRoleModal
                    user={selectedUser}
                    open={modalOpen}
                    onOpenChange={setModalOpen}
                    onConfirm={handleConfirmRole}
                    isLoading={isChangingRole}
                  />

                  <EditUserModal
                    puedeAsignarRol={!funcionesUsuario.posiciones && funcionesUsuario.asignar && !!selectedUser?.manageable}
                    porPosiciones={funcionesUsuario.posiciones}
                    onAsignarPosicion={selectedUser ? () => navigate(`/ajustes/posiciones?persona=${encodeURIComponent(selectedUser.id)}`) : undefined}
                    open={editOpen}
                    onOpenChange={setEditOpen}
                    user={selectedUser}
                    onConfirm={(data) => {
                      if (selectedUser) {
                        adminAction.mutate(
                          { action: "update_profile", user_id: selectedUser.id, first_name: data.first_name, last_name: data.last_name, role: data.role, ai_daily_quota_override: data.ai_daily_quota_override },
                          { onSuccess: () => {
                            setEditOpen(false);
                            avisarPersona({
                              nombre: selectedUser.full_name || t("admin.noName"), foto: selectedUser.avatar_url, seed: selectedUser.avatar_seed,
                              titulo: t("admin.users.userUpdated"), detalle: selectedUser.full_name || undefined, tono: "bien",
                            });
                          } }
                        );
                      }
                    }}
                    isLoading={adminAction.isPending}
                  />

                  <ResetPasswordModal
                    key={selectedUser?.id}
                    userEmail={selectedUser?.email}
                    open={resetPwOpen}
                    onOpenChange={setResetPwOpen}
                    userName={selectedUser?.full_name || ""}
                    userId={selectedUser?.id || ""}
                  />

                  <MigrarCorreoModal
                    open={migrarCorreoOpen}
                    onOpenChange={setMigrarCorreoOpen}
                    userId={selectedUser?.id || ""}
                    userName={selectedUser?.full_name || ""}
                    emailActual={selectedUser?.email || ""}
                    onMigrado={() => refetch()}
                  />

                  <DeleteUserDialog
                    open={deleteOpen}
                    onOpenChange={setDeleteOpen}
                    userName={selectedUser?.full_name || t("admin.noName")}
                    onConfirm={() => {
                      if (selectedUser) {
                        adminAction.mutate(
                          { action: "delete_user", user_id: selectedUser.id },
                          { onSuccess: (res) => {
                            setDeleteOpen(false);
                            // El buzón ya no se borra al eliminar: se conserva mientras la
                            // cuenta está en la papelera y se borra al purgarla.
                            const r = res as { mailbox_kept?: string | null; recuperable_hasta_dias?: number } | undefined;
                            avisarPersona({
                              nombre: selectedUser.full_name || t("admin.noName"), foto: selectedUser.avatar_url, seed: selectedUser.avatar_seed,
                              titulo: t("admin.users.deletedTitle", { name: selectedUser.full_name || t("admin.users.theUser") }),
                              detalle: r?.mailbox_kept
                                ? t("admin.users.mailboxKept", { mailbox: r.mailbox_kept, days: r.recuperable_hasta_dias ?? 30 })
                                : undefined,
                              tono: "ojo",
                            });
                          } }
                        );
                      }
                    }}
                    isLoading={adminAction.isPending}
                  />
                </>
              ) : (
                <RolesContent search={search} view={view} createOpen={createRoleOpen} onCreateOpenChange={setCreateRoleOpen}
                  abrirPermisosDe={permisosDe} />
              )}

              <AddUserModal
                puedeAsignarRol={!funcionesUsuario.posiciones && funcionesUsuario.asignar}
                porPosiciones={funcionesUsuario.posiciones}
                onAsignarPosicion={(id) => navigate(`/ajustes/posiciones?persona=${encodeURIComponent(id)}`)}
                open={addUserOpen}
                onOpenChange={(o) => {
                  setAddUserOpen(o);
                  if (!o) setCredenciales(null);
                }}
                credenciales={credenciales}
                onConfirm={(data) => {
                  // El nombre de quien se está creando, para que el aviso —y
                  // sobre todo el de error— hable de esa persona y no de
                  // "Error" a secas. Todavía no tiene avatar en la base, así
                  // que el muñequito sale del nombre.
                  const quien = [data.first_name, data.last_name].filter(Boolean).join(" ").trim() || t("admin.users.theUserLower");
                  adminAction.mutate(
                    { action: "create_user", ...data },
                    {
                      onError: (e: Error) => {
                        if (e instanceof SessionExpiredError) return; // ya lo avisa el onError general
                        avisarPersona({
                          nombre: quien,
                          titulo: t("admin.users.couldNotCreate", { name: quien }),
                          detalle: e.message,
                          tono: "mal",
                          duracion: 9000,
                        });
                      },
                      onSuccess: (res) => {
                        // El modal NO se cierra: pasa a la vista de entrega
                        // con el correo generado y la contraseña temporal,
                        // que es lo que el admin le pasa a la persona. La
                        // casilla es mejor-esfuerzo y su estado se muestra
                        // ahí mismo.
                        const r = res as {
                          email?: string;
                          temp_password?: string;
                          hand_delivery?: boolean;
                          email_sent?: boolean;
                          email_sent_to?: string | null;
                          email_error?: string | null;
                          mailbox?: { ok: boolean; error?: string | null } | null;
                        } | undefined;
                        setCredenciales({
                          email: r?.email ?? "",
                          temp_password: r?.temp_password ?? "",
                          hand_delivery: r?.hand_delivery ?? true,
                          email_sent: r?.email_sent ?? false,
                          email_sent_to: r?.email_sent_to ?? null,
                          email_error: r?.email_error ?? null,
                          mailbox_ok: r?.mailbox?.ok ?? false,
                          mailbox_error: r?.mailbox?.error ?? null,
                          user_id: (r as { user_id?: string } | undefined)?.user_id ?? null,
                        });
                      },
                    }
                  );
                }}
                isLoading={adminAction.isPending}
              />
            </div>
          </main>
  );
};

export default AdminUsuarios;
