import { NavLink, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronsLeft, ChevronsRight, LogOut, X } from "lucide-react";
import { Logo, SIDEBAR_CLASSES } from "@/components/layout/Sidebar";
import { useLock } from "@/components/ui/overlays";
import { Avatar } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/hooks/useAuth";
import { useTeacherPortal } from "@/hooks/useTeacherPortal";
import { TEACHER_HOME, TEACHER_NAV_GROUPS } from "@/lib/teacherNav";
import { cn } from "@/lib/utils";

function SidebarContent({ collapsed, onNavigate, onCollapse }: { collapsed: boolean; onNavigate?: () => void; onCollapse?: () => void }) {
  const toast = useToast();
  const nav = useNavigate();
  const { user, logout } = useAuth();
  const { profile } = useTeacherPortal();
  const name = profile?.fullName ?? user?.fullName ?? "Teacher";
  return (
    <div className={SIDEBAR_CLASSES.shell}>
      <div className={cn("flex min-h-[72px] shrink-0 items-start pt-4 pb-2", collapsed ? "justify-center gap-1 px-2" : "justify-between px-5")}>
        <Logo compact={collapsed} portalTag="Teacher Portal" largeLogo />
        {onCollapse && (
          <button
            onClick={onCollapse}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className={SIDEBAR_CLASSES.collapseBtn}
          >
            {collapsed ? <ChevronsRight className="h-4 w-4" /> : <ChevronsLeft className="h-4 w-4" />}
          </button>
        )}
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-3" aria-label="Teacher navigation">
        {TEACHER_NAV_GROUPS.map((g) => (
          <div key={g.label}>
            {collapsed ? <div className={SIDEBAR_CLASSES.divider} /> : <p className={SIDEBAR_CLASSES.sectionLabel}>{g.label}</p>}
            <ul className="space-y-1">
              {g.items.map((item) => (
                <li key={item.route}>
                  <NavLink
                    to={item.route}
                    end={item.route === TEACHER_HOME}
                    onClick={onNavigate}
                    title={collapsed ? item.title : undefined}
                    className={({ isActive }) => SIDEBAR_CLASSES.navLink(isActive, collapsed)}
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && (
                          <motion.span layoutId={collapsed ? "tnav-active-c" : "tnav-active"} className={SIDEBAR_CLASSES.activePill} transition={{ type: "spring", bounce: 0.18, duration: 0.45 }} />
                        )}
                        <item.icon className={SIDEBAR_CLASSES.navIcon(isActive)} />
                        {!collapsed && <span className="relative truncate">{item.title}</span>}
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className={SIDEBAR_CLASSES.footerWrap}>
        <div className={SIDEBAR_CLASSES.footerCard(collapsed)}>
          <Avatar name={name} size="md" />
          {!collapsed && (
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-sm font-semibold text-white">{name}</p>
              <p className={cn("num", SIDEBAR_CLASSES.footerSub)}>{profile?.teacherId ?? profile?.employeeNo ?? "Teacher"}</p>
            </div>
          )}
          <button
            title="Log out"
            aria-label="Log out"
            onClick={() =>
              void logout().then(() => {
                onNavigate?.();
                nav("/teacher/login");
                toast.success("Signed out");
              })
            }
            className={SIDEBAR_CLASSES.footerLogout}
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function TeacherSidebar({ collapsed, onToggle, mobileOpen, onClose }: { collapsed: boolean; onToggle: () => void; mobileOpen: boolean; onClose: () => void }) {
  useLock(mobileOpen, onClose);
  return (
    <>
      <motion.aside initial={false} animate={{ width: collapsed ? 84 : 272 }} transition={{ type: "spring", damping: 30, stiffness: 300 }} className="fixed inset-y-0 left-0 z-40 hidden overflow-hidden lg:block">
        <SidebarContent collapsed={collapsed} onCollapse={onToggle} />
      </motion.aside>

      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-[60] lg:hidden">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} className="absolute inset-0 bg-slate-950/60 backdrop-blur-sm" />
            <motion.aside initial={{ x: "-100%" }} animate={{ x: 0 }} exit={{ x: "-100%" }} transition={{ type: "spring", damping: 32, stiffness: 320 }} className="absolute inset-y-0 left-0 h-dvh w-[280px] max-w-[85vw] shadow-pop overscroll-contain">
              <button onClick={onClose} aria-label="Close menu" className={SIDEBAR_CLASSES.mobileClose}>
                <X className="h-5 w-5" />
              </button>
              <SidebarContent collapsed={false} onNavigate={onClose} />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
