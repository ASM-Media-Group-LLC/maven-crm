import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { LogOut, Settings } from "lucide-react";
import Logo from "@/components/Logo";
import { NavLink } from "@/components/NavLink";
import { UserAvatar } from "@/components/UserAvatar";
import { ACTIVE_CLASS, LINK_CLASS } from "@/components/dashboard/estilosDelMenu";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar,
} from "@/components/ui/sidebar";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/hooks/useLanguage";
import { usePermissions } from "@/hooks/usePermissions";
import { useMyProfile } from "@/hooks/useUserProfile";
import { useUnreadChatCount } from "@/hooks/useUnreadChatCount";
import { MENU_IPHONE } from "./pantallasDelMenu";

export default function Menu() {
  const { t } = useLanguage();
  const { user, signOut } = useAuth();
  const { data: perfil } = useMyProfile();
  const { canAccess } = usePermissions();
  const { isMobile, setOpenMobile } = useSidebar();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const sinLeer = useUnreadChatCount();
  const nombre = perfil?.full_name || user?.user_metadata?.full_name || user?.email || "Maven";

  useEffect(() => { if (isMobile) setOpenMobile(false); }, [pathname, isMobile, setOpenMobile]);

  return (
    <Sidebar collapsible="offcanvas">
      <SidebarHeader className="flex h-14 shrink-0 flex-row items-center px-4"><Logo size="sm" /></SidebarHeader>
      <SidebarContent className="px-2 py-1">
        <SidebarMenu>
          {MENU_IPHONE.filter((i) => canAccess(i.modulo, i.submodulo)).map((i) => (
            <SidebarMenuItem key={i.url}>
              <SidebarMenuButton asChild className="h-11">
                <NavLink to={i.url} end={i.url === "/dashboard"} className={LINK_CLASS} activeClassName={ACTIVE_CLASS}>
                  <i.icono className="h-5 w-5 shrink-0" />
                  <span>{t(i.texto)}</span>
                  {i.url === "/messenger" && sinLeer > 0 && (
                    <span className="ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary/15 px-1.5 text-[11px] font-semibold text-primary">
                      {sinLeer > 99 ? "99+" : sinLeer}
                    </span>
                  )}
                </NavLink>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarContent>
      <SidebarFooter className="gap-1 border-t border-border p-2.5 pb-safe">
        <div className="flex items-center gap-2.5 px-2 py-2">
          <UserAvatar name={nombre} src={perfil?.avatar_url ?? null} seed={perfil?.avatar_seed} size="sm" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium leading-tight">{nombre}</span>
            <span className="block truncate text-[11px] leading-tight text-muted-foreground">{user?.email}</span>
          </span>
        </div>
        <button type="button" onClick={() => navigate("/settings")} className="flex h-11 items-center gap-3 rounded-lg px-2 text-sm">
          <Settings className="h-5 w-5" /> {t("nav.settings")}
        </button>
        <button type="button" onClick={() => void signOut().then(() => navigate("/login"))} className="flex h-11 items-center gap-3 rounded-lg px-2 text-sm text-destructive">
          <LogOut className="h-5 w-5" /> {t("topbar.logout")}
        </button>
      </SidebarFooter>
    </Sidebar>
  );
}
