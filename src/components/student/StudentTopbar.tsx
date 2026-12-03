import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AlertTriangle, Bell, CalendarClock, CheckCheck, ChevronRight, Download, FileSpreadsheet, LogOut, Menu, Moon, PanelLeft, Receipt, Sparkles, Sun, User, UserCheck } from "lucide-react";
import { Avatar, Badge } from "@/components/ui/primitives";
import { Dropdown } from "@/components/ui/overlays";
import { useToast } from "@/components/ui/toast";
import { useTheme } from "@/hooks/useTheme";
import { useStudentAuth } from "@/hooks/useStudentAuth";
import { useStudentData } from "@/hooks/useStudentData";
import { downloadStudentNoticeAttachment, studentAuthApi } from "@/lib/studentApi";
import { STUDENT_HOME, STUDENT_NAV } from "@/lib/studentNav";
import { getExcelNoticeAttachment } from "@/lib/utils";
import type { StudentNotificationItem } from "@/types/student";

function iconForNotification(type: StudentNotificationItem["type"]) {
  switch (type) {
    case "student":
      return { icon: Sparkles, tone: "bg-[#EDF4FF] text-[#172D66] dark:bg-[#1E2B45] dark:text-[#79C8FA]" };
    case "notice":
      return { icon: AlertTriangle, tone: "bg-[#172D66]/10 text-[#172D66] dark:bg-white/10 dark:text-[#79C8FA]" };
    case "class":
      return { icon: CalendarClock, tone: "bg-[#345BC1]/15 text-[#345BC1] dark:text-[#79C8FA]" };
    case "payment":
      return { icon: Receipt, tone: "bg-[#345BC1]/15 text-[#172D66] dark:text-[#79C8FA]" };
    case "attendance":
      return { icon: UserCheck, tone: "bg-[#79C8FA]/20 text-[#345BC1] dark:text-[#79C8FA]" };
    default:
      return { icon: Bell, tone: "bg-[#345BC1]/15 text-[#345BC1] dark:text-[#79C8FA]" };
  }
}

function Notifications() {
  const { data, reload } = useStudentData();
  const { account } = useStudentAuth();
  const toast = useToast();
  const [items, setItems] = useState<StudentNotificationItem[]>([]);
  const [locallyRead, setLocallyRead] = useState<Set<string>>(() => new Set());
  const locallyReadRef = useRef<Set<string>>(new Set());
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const knownIdsRef = useRef<Set<string>>(new Set());
  const seededRef = useRef(false);

  useEffect(() => {
    locallyReadRef.current = locallyRead;
  }, [locallyRead]);

  useEffect(() => {
    if (data?.notifications) {
      setItems(data.notifications);
      data.notifications.forEach((n) => knownIdsRef.current.add(n.id));
      seededRef.current = true;
    }
  }, [data?.notifications]);

  const refreshNotifications = useCallback(async () => {
    if (!account || account.mustChangePassword) return;
    try {
      const res = await studentAuthApi.getNotifications();
      const nextItems = Array.isArray(res?.items) ? res.items : [];
      setItems(nextItems);

      if (!seededRef.current) {
        nextItems.forEach((n) => knownIdsRef.current.add(n.id));
        seededRef.current = true;
        return;
      }

      const freshUnreadNotices = nextItems.filter(
        (n) => !n.read && !locallyReadRef.current.has(n.id) && !knownIdsRef.current.has(n.id) && n.type === "notice",
      );
      nextItems.forEach((n) => knownIdsRef.current.add(n.id));
      if (freshUnreadNotices.length > 0) {
        reload();
        toast.info(`New notice: ${freshUnreadNotices[0].title}`);
      }
    } catch {
      /* ignore transient polling failures */
    }
  }, [account, reload, toast]);

  useEffect(() => {
    if (!account || account.mustChangePassword) {
      knownIdsRef.current.clear();
      seededRef.current = false;
      return;
    }
    void refreshNotifications();
    const timer = window.setInterval(() => {
      void refreshNotifications();
    }, 20_000);
    const onFocus = () => void refreshNotifications();
    const onVisibility = () => {
      if (document.visibilityState === "visible") void refreshNotifications();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [account, refreshNotifications]);

  const enriched = useMemo(
    () =>
      items.map((n) => ({
        ...n,
        read: Boolean(n.read || locallyRead.has(n.id)),
      })),
    [items, locallyRead],
  );

  const unreadCount = useMemo(() => enriched.filter((i) => !i.read).length, [enriched]);

  const markAllRead = () => {
    const allIds = new Set(locallyRead);
    enriched.forEach((i) => allIds.add(i.id));
    setLocallyRead(allIds);
    setItems((prev) => prev.map((i) => ({ ...i, read: true })));
    void studentAuthApi.markAllNotificationsRead().catch(() => {});
  };

  const markOneRead = (id: string) => {
    if (!locallyRead.has(id)) {
      const next = new Set(locallyRead);
      next.add(id);
      setLocallyRead(next);
    }
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, read: true } : i)));
    void studentAuthApi.markNotificationRead(id).catch(() => {});
  };

  const handleDownloadExcel = async (item: StudentNotificationItem) => {
    const att = getExcelNoticeAttachment(item);
    if (!att || downloadingId) return;
    setDownloadingId(item.id);
    try {
      await downloadStudentNoticeAttachment(att.noticeId, att.fileName);
      if (!item.read && !locallyRead.has(item.id)) {
        markOneRead(item.id);
      }
      toast.success(`Downloading ${att.fileName}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to download attachment");
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <Dropdown
      width="w-84"
      mobileFixed
      trigger={({ toggle }) => (
        <button
          onClick={() => {
            toggle();
            void refreshNotifications();
          }}
          aria-label="Notifications"
          className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-surface text-muted transition hover:text-ink"
        >
          <Bell className="h-[18px] w-[18px]" />
          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#345BC1] px-1 text-[10px] font-bold text-white ring-2 ring-surface">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </button>
      )}
    >
      {(close) => (
        <div>
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <div className="flex items-center gap-2">
              <p className="font-heading text-sm font-bold">Notifications</p>
              {unreadCount > 0 && <Badge tone="primary">{unreadCount} new</Badge>}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
              >
                <CheckCheck className="h-3 w-3" /> Mark all read
              </button>
            )}
          </div>
          <div className="max-h-80 overflow-y-auto">
            {enriched.length === 0 && <p className="px-4 py-8 text-center text-sm text-muted">You're all caught up.</p>}
            {enriched.map((i) => {
              const isUnread = !i.read;
              const { icon: Icon, tone } = iconForNotification(i.type);
              const targetTo = i.link && i.link.startsWith("/student") ? i.link : STUDENT_HOME;
              const excelAtt = getExcelNoticeAttachment(i);
              return (
                <div
                  key={i.id}
                  className={`flex items-start gap-3 px-4 py-3 transition hover:bg-surface-2 ${isUnread ? "bg-primary/5" : ""}`}
                >
                  <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${tone}`}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <Link
                      to={targetTo}
                      onClick={() => {
                        markOneRead(i.id);
                        close();
                      }}
                      className="block"
                    >
                      <span className="line-clamp-2 block text-sm font-semibold leading-snug">{i.title}</span>
                      <span className="mt-0.5 block text-[11px] text-muted">{i.subtitle}</span>
                    </Link>
                    {excelAtt && (
                      <button
                        type="button"
                        disabled={downloadingId === i.id}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          void handleDownloadExcel(i);
                        }}
                        className="mt-2 inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-lg border border-primary/25 bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-brand transition hover:bg-primary/15 disabled:opacity-60"
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate max-w-[140px]">{excelAtt.fileName}</span>
                        <Download className="h-3 w-3 shrink-0" />
                        <span>{downloadingId === i.id ? "Downloading…" : "Download"}</span>
                      </button>
                    )}
                  </div>
                  {isUnread && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-[#345BC1]" />}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </Dropdown>
  );
}

export function StudentTopbar({
  onMenu,
  collapsed,
  onToggleCollapse,
}: {
  onMenu: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
}) {
  const { pathname } = useLocation();
  const nav = useNavigate();
  const { dark, toggle } = useTheme();
  const { account, logout } = useStudentAuth();
  const toast = useToast();
  const isDetail = /^\/student\/modules\/[^/]+/.test(pathname);
  const current = isDetail ? { title: "Module Details", route: pathname } : (STUDENT_NAV.find((n) => n.route === pathname) ?? STUDENT_NAV[0]);
  const name = account?.fullName ?? "Student";
  const short = name.split(" ")[0] + (name.split(" ")[1] ? ` ${name.split(" ")[1][0]}.` : "");
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-canvas/80 backdrop-blur-xl dark:bg-[#0D1218]/90">
      <div className="flex h-[72px] items-center gap-3 px-4 sm:px-6 lg:px-8">
        <button onClick={onMenu} aria-label="Open menu" className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-surface lg:hidden">
          <Menu className="h-5 w-5" />
        </button>
        <button onClick={onToggleCollapse} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} className="hidden h-10 w-10 items-center justify-center rounded-xl border border-line bg-surface text-muted hover:text-ink lg:flex">
          <PanelLeft className="h-[18px] w-[18px]" />
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-heading text-lg font-extrabold leading-tight sm:text-xl">{current.title}</h2>
          <nav aria-label="Breadcrumb" className="hidden items-center gap-1 text-xs text-muted sm:flex">
            <Link to={STUDENT_HOME} className="hover:text-ink">Home</Link>
            <ChevronRight className="h-3 w-3" />
            <span>Student</span>
            {current.route !== STUDENT_HOME && (
              <>
                <ChevronRight className="h-3 w-3" />
                <span className="font-semibold text-ink">{current.title}</span>
              </>
            )}
          </nav>
        </div>
        <Notifications />
        <button onClick={toggle} aria-label="Toggle theme" className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-surface text-muted transition hover:text-ink">
          {dark ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
        </button>
        <Dropdown
          width="w-60"
          trigger={({ toggle: t }) => (
            <button onClick={t} aria-label="Profile menu" className="flex items-center gap-2 rounded-xl border border-line bg-surface p-1 pr-1 sm:pr-3">
              <Avatar name={name} size="sm" />
              <span className="hidden text-left leading-tight sm:block">
                <span className="block text-xs font-bold">{short}</span>
                <span className="block text-[10px] text-muted">Student</span>
              </span>
            </button>
          )}
        >
          {(close) => (
            <div className="p-2">
              <Link
                to="/student/profile"
                onClick={close}
                className="mb-1 flex items-center gap-3 rounded-xl bg-surface-2 p-3 transition hover:bg-surface-2/80 hover:ring-1 hover:ring-primary/30"
              >
                <Avatar name={name} />
                <div className="min-w-0 leading-tight">
                  <p className="truncate text-sm font-bold">{name}</p>
                  <p className="truncate text-[11px] text-muted">{account?.email}</p>
                </div>
              </Link>
              <Link
                to="/student/profile"
                onClick={close}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-ink hover:bg-surface-2"
              >
                <User className="h-4 w-4 text-muted" /> Profile & password
              </Link>
              <button
                onClick={() => {
                  close();
                  void logout().then(() => {
                    nav("/student/login");
                    toast.success("Signed out");
                  });
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-[#172D66] dark:text-[#79C8FA] hover:bg-[#345BC1]/10"
              >
                <LogOut className="h-4 w-4" /> Log out
              </button>
            </div>
          )}
        </Dropdown>
      </div>
    </header>
  );
}
