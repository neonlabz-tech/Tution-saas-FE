import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowRight, BookOpen, Building2, CalendarClock, CalendarDays, ClipboardList, Clock, CreditCard, Download, Megaphone, Receipt, UserCheck, Video, Wallet } from "lucide-react";
import { Badge, Button, Card, CardHeader, ProgressBar, StatusBadge } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/overlays";
import { StatCard } from "@/components/dashboard/StatCard";
import { DataGate } from "@/components/student/states";
import { DueBadge, PaymentBadge } from "@/components/student/badges";
import { useStudentAuth } from "@/hooks/useStudentAuth";
import { useStudentData } from "@/hooks/useStudentData";
import { useToast } from "@/components/ui/toast";
import { downloadStudentNoticeAttachment } from "@/lib/studentApi";
import type { Notice } from "@/types";
import { addDays, cn, fmtDate, fmtLKR, fmtTime, toISO, toLocalDT } from "@/lib/utils";

export default function StudentOverviewPage() {
  const { account } = useStudentAuth();
  const { data, loading, error, reload } = useStudentData();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [downloadingNoticeId, setDownloadingNoticeId] = useState<string | null>(null);
  const [expiredNoticeIds, setExpiredNoticeIds] = useState<Set<string>>(new Set());
  const toast = useToast();

  const handleDownloadAttachment = async (n: Notice) => {
    if (!n.attachment) return;
    setDownloadingNoticeId(n.id);
    try {
      await downloadStudentNoticeAttachment(n.id, n.attachment.fileName);
      toast.success(`Downloading ${n.attachment.fileName || "attachment"}…`);
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 410) {
        setExpiredNoticeIds((prev) => new Set(prev).add(n.id));
        toast.error("This document has expired and is no longer available.");
      } else {
        toast.error(err instanceof Error ? err.message : "Failed to download attachment");
      }
    } finally {
      setDownloadingNoticeId(null);
    }
  };

  const view = useMemo(() => {
    if (!data) return null;
    const now = toLocalDT(new Date());
    const weekEnd = `${toISO(addDays(new Date(), 7))}T23:59`;
    const weekOnline = (data.onlineClasses || []).filter((c) => c.status === "scheduled" && c.end >= now && c.start <= weekEnd).length;
    const weekPhysical = (data.physicalClasses || []).filter((c) => c.status === "scheduled" && c.end >= now && c.start <= weekEnd).length;
    const openAssignments = (data.assignments || []).filter((a) => a.status === "pending" || a.status === "overdue");

    const allUpcoming = [
      ...(data.onlineClasses || [])
        .filter((c) => c.status === "scheduled" && c.end >= now)
        .map((c) => ({
          id: c.id,
          moduleId: c.moduleId,
          title: c.title,
          start: c.start,
          end: c.end,
          type: "online" as const,
          link: c.link,
          hall: c.hall,
          location: undefined,
          status: c.status,
        })),
      ...(data.physicalClasses || [])
        .filter((c) => c.status === "scheduled" && c.end >= now)
        .map((c) => ({
          id: c.id,
          moduleId: c.moduleId,
          title: c.title,
          start: c.start,
          end: c.end,
          type: "physical" as const,
          link: undefined,
          hall: undefined,
          location: c.location,
          status: c.status,
        })),
    ].sort((a, b) => a.start.localeCompare(b.start));

    return {
      upcomingClasses: allUpcoming.slice(0, 5),
      weekOnline,
      weekPhysical,
      openAssignments,
      overdueAssignments: openAssignments.filter((a) => a.status === "overdue").length,
    };
  }, [data]);

  const firstName = (account?.fullName ?? "there").split(" ")[0];
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <DataGate loading={loading} error={error} linked={data?.linked} data={data} onRetry={reload}>
      {data && view && (
        <>
          {/* Hero */}
          <section className="grain relative mb-6 min-w-0 overflow-hidden rounded-[2rem] bg-mesh p-5 text-white shadow-pop sm:p-8">
            <div className="relative z-10 flex min-w-0 flex-wrap items-end justify-between gap-6">
              <div className="min-w-0 max-w-xl">
                <Badge className="bg-white/15 text-white">{new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}</Badge>
                <h1 className="mt-3 break-words font-heading text-2xl font-extrabold tracking-tight sm:text-4xl">{greet}, {firstName} 👋</h1>
                <p className="mt-2 text-sm text-white/80 sm:text-base">
                  <b className="num">{view.weekOnline + view.weekPhysical}</b> classes in the next 7 days ·{" "}
                  <b className="num">
                    {data.attendanceSummary && data.attendanceSummary.total
                      ? `${data.attendanceSummary.rate}%`
                      : "No attendance"}
                  </b>{" "}
                  {data.attendanceSummary && data.attendanceSummary.total ? "attendance" : "yet"} ·{" "}
                  <b className="num">{fmtLKR(data.paymentSummary.outstanding)}</b> outstanding
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {[
                  { label: "My Modules", icon: BookOpen, to: "/student/modules" },
                  { label: "Payments", icon: CreditCard, to: "/student/payments" },
                  ...(view.upcomingClasses[0] ? [{ label: "Next class", icon: CalendarClock, to: `/student/modules/${view.upcomingClasses[0].moduleId}?tab=calendar` }] : []),
                ].map((q) => (
                  <Link key={q.label} to={q.to} className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-white/15 px-3.5 text-xs font-semibold text-white ring-1 ring-white/20 backdrop-blur transition hover:bg-white/25 active:scale-95 sm:text-sm">
                    <q.icon className="h-4 w-4" />
                    {q.label}
                  </Link>
                ))}
              </div>
            </div>
          </section>

          {/* Summary cards */}
          <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            <StatCard index={0} label="Registered modules" value={String(data.modules.length)} icon={BookOpen} gradient="from-[#345BC1] to-[#172D66]" color="#345BC1" sub={`${data.modules.length} registered module${data.modules.length === 1 ? "" : "s"}`} />
            <StatCard index={1} label="Classes this week" value={String(view.weekOnline + view.weekPhysical)} icon={CalendarDays} gradient="from-[#79C8FA] to-[#345BC1]" color="#79C8FA" sub={`${view.weekOnline} online · ${view.weekPhysical} on-site`} />
            <StatCard index={2} label="Attendance rate" value={data.attendanceSummary && data.attendanceSummary.total ? `${data.attendanceSummary.rate}%` : "—"} icon={UserCheck} gradient="from-[#172D66] to-[#345BC1]" color="#172D66" sub={data.attendanceSummary?.total ? `${data.attendanceSummary.present + (data.attendanceSummary.late || 0)}/${data.attendanceSummary.total} attended` : "No sessions marked yet"} />
            <StatCard index={3} label="Open assignments" value={String(view.openAssignments.length)} icon={ClipboardList} gradient="from-[#79C8FA] to-[#172D66]" color="#79C8FA" sub={view.overdueAssignments ? `${view.overdueAssignments} overdue` : "Nothing overdue"} />
            <StatCard index={4} label="Outstanding balance" value={fmtLKR(data.paymentSummary.outstanding)} icon={Wallet} gradient="from-[#172D66] to-[#345BC1]" color="#172D66" sub={data.dues.length ? `${data.dues.length} payment${data.dues.length > 1 ? "s" : ""} due` : "All fees settled"} />
          </div>

          <div className="mb-6 grid min-w-0 gap-6 xl:grid-cols-3">
            {/* Notices */}
            <Card className="min-w-0 overflow-hidden xl:col-span-2">
              <CardHeader title="Notices & announcements" subtitle={`${data.notices.length} active for your batch`} />
              <div className="space-y-2 p-4">
                {data.notices.slice(0, 5).map((n) => (
                  <button key={n.id} onClick={() => setNotice(n)} className="flex w-full min-w-0 cursor-pointer items-start gap-3 rounded-2xl border border-line p-3.5 text-left transition hover:border-primary/40 hover:bg-surface-2">
                    <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${n.priority === "high" ? "bg-[#172D66]/10 text-[#172D66] dark:bg-white/10 dark:text-[#79C8FA]" : n.priority === "medium" ? "bg-[#EDF4FF] text-[#172D66] dark:bg-[#1E2B45] dark:text-[#79C8FA]" : "bg-[#345BC1]/10 text-[#345BC1] dark:bg-[#374FA7]/25 dark:text-[#93B4FF]"}`}>
                      <Megaphone className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="break-words text-sm font-bold">{n.title}</span>
                        <StatusBadge status={n.priority} />
                      </span>
                      <span className="mt-1 line-clamp-2 break-words block text-xs text-muted">{n.description}</span>
                      <span className="mt-1.5 block truncate text-[11px] text-muted">Posted {fmtDate(n.publishDate, false)} · {n.batches?.length ? n.batches.join(", ") : "All batches"}</span>
                    </span>
                  </button>
                ))}
                {data.notices.length === 0 && <p className="py-10 text-center text-sm text-muted"><Megaphone className="mx-auto mb-2 h-6 w-6" />No announcements right now.</p>}
              </div>
            </Card>

            {/* Upcoming classes (Online & Physical) */}
            <Card className="min-w-0 overflow-hidden">
              <CardHeader title="Upcoming classes" subtitle="Next live & on-site sessions" />
              <div className="space-y-2 p-4">
                {view.upcomingClasses.map((c) => {
                  const mod = data.modules.find((m) => m.id === c.moduleId);
                  const isPhysical = c.type === "physical";
                  const isPast = c.end < toLocalDT(new Date());
                  return (
                    <div key={`${c.type}_${c.id}`} className="flex min-w-0 items-center gap-3 rounded-2xl bg-surface-2/70 p-3 transition hover:bg-surface-2">
                      <Link to={`/student/modules/${c.moduleId}?tab=calendar`} className="flex min-w-0 flex-1 items-center gap-3">
                        <div className="w-12 shrink-0 rounded-xl bg-primary/10 py-1.5 text-center text-brand">
                          <p className="text-[10px] font-bold uppercase">{new Date(c.start).toLocaleDateString("en-US", { month: "short" })}</p>
                          <p className="num text-base font-bold leading-none">{c.start.slice(8, 10)}</p>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <p className="truncate text-sm font-bold">{c.title.replace(/\s\(on-site\)$/, "")}</p>
                            <span
                              className={cn(
                                "shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
                                isPhysical
                                  ? "bg-[#EDF4FF] text-[#172D66] dark:bg-[#1E2B45] dark:text-[#79C8FA]"
                                  : "bg-[#345BC1]/15 text-[#345BC1] dark:text-[#79C8FA]"
                              )}
                            >
                              {isPhysical ? (c.location ? `Hall: ${c.location}` : "On-site") : "Online"}
                            </span>
                          </div>
                          <p className="num truncate text-[11px] text-muted">
                            {new Date(c.start).toLocaleDateString("en-US", { weekday: "short" })} · {fmtTime(c.start)} – {fmtTime(c.end)}
                          </p>
                          <p className="truncate text-[11px] text-muted">{mod?.teacher?.fullName ?? mod?.name}</p>
                        </div>
                      </Link>
                      {isPhysical ? (
                        <div title={c.location ? `On-site in ${c.location}` : "Physical class"} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface text-[#172D66] dark:text-[#79C8FA] shadow-sm">
                          <Building2 className="h-4 w-4" />
                        </div>
                      ) : isPast ? (
                        <div title="Class ended" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface text-muted">
                          <Clock className="h-4 w-4" />
                        </div>
                      ) : c.link ? (
                        <a
                          href={c.link}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`Join ${c.title}`}
                          title="Join online class"
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface text-brand shadow-sm hover:bg-primary/10 transition"
                        >
                          <Video className="h-4 w-4" />
                        </a>
                      ) : (
                        <div title="Online session" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface text-muted">
                          <Video className="h-4 w-4" />
                        </div>
                      )}
                    </div>
                  );
                })}
                {view.upcomingClasses.length === 0 && <p className="py-10 text-center text-sm text-muted"><CalendarClock className="mx-auto mb-2 h-6 w-6" />No upcoming classes scheduled.</p>}
                <Link to="/student/modules"><Button variant="soft" size="sm" className="mt-1 w-full dark:bg-[#536EEB] dark:text-white dark:hover:bg-[#617AF2]">View module calendars <ArrowRight className="h-3.5 w-3.5" /></Button></Link>
              </div>
            </Card>
          </div>

          {/* Attendance Overview */}
          {data.attendanceSummary && (
            <Card className="mb-6">
              <CardHeader
                title="Attendance overview & academic progress"
                subtitle={
                  data.attendanceSummary.total
                    ? `Overall attendance rate: ${data.attendanceSummary.rate}% across ${data.attendanceSummary.total} recorded session${data.attendanceSummary.total === 1 ? "" : "s"}`
                    : "Attendance statistics will update as class sessions are recorded"
                }
              />
              <div className="p-5">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-2xl border border-line p-3 text-center">
                    <p className="num text-2xl font-bold text-brand">
                      {data.attendanceSummary.total ? `${data.attendanceSummary.rate}%` : "—"}
                    </p>
                    <p className="text-[11px] font-medium text-muted">Attendance Rate</p>
                  </div>
                  <div className="rounded-2xl border border-line p-3 text-center">
                    <p className="num text-2xl font-bold text-[#345BC1] dark:text-[#79C8FA]">{data.attendanceSummary.present}</p>
                    <p className="text-[11px] font-medium text-muted">Present</p>
                  </div>
                  <div className="rounded-2xl border border-line p-3 text-center">
                    <p className="num text-2xl font-bold text-[#79C8FA]">{data.attendanceSummary.late}</p>
                    <p className="text-[11px] font-medium text-muted">Late</p>
                  </div>
                  <div className="rounded-2xl border border-line p-3 text-center">
                    <p className="num text-2xl font-bold text-[#172D66] dark:text-slate-300">{data.attendanceSummary.absent}</p>
                    <p className="text-[11px] font-medium text-muted">Absent</p>
                  </div>
                </div>

                {(data.attendanceSummary.total ?? 0) > 0 && (
                  <ProgressBar
                    className="mt-4"
                    tone={data.attendanceSummary.rate >= 80 ? "teal" : data.attendanceSummary.rate >= 60 ? "amber" : "rose"}
                    value={data.attendanceSummary.rate}
                  />
                )}

                {data.attendanceRecords && data.attendanceRecords.length > 0 && (
                  <div className="mt-4">
                    <p className="mb-2 text-xs font-semibold text-muted">Recent attendance records</p>
                    <div className="divide-y divide-line/70 rounded-2xl border border-line">
                      {data.attendanceRecords.slice(0, 5).map((r) => (
                        <div key={r.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold">{r.moduleName ?? r.moduleId}</p>
                            <p className="text-[11px] text-muted">{fmtDate(r.date)} · Marked via {r.method}</p>
                          </div>
                          <StatusBadge status={r.status} />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </Card>
          )}

          <div className="grid min-w-0 gap-6 lg:grid-cols-2">
            {/* Outstanding */}
            <Card className="min-w-0 overflow-hidden">
              <CardHeader title="Outstanding & due payments" subtitle="What you owe and when" action={<Link to="/student/payments" className="text-xs font-semibold text-brand hover:underline">Payments →</Link>} />
              <div className="p-5">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <p className="text-xs font-medium text-muted">Total outstanding</p>
                    <p className={`num text-3xl font-bold ${data.paymentSummary.outstanding > 0 ? "text-ink" : "text-[#345BC1] dark:text-[#79C8FA]"}`}>{fmtLKR(data.paymentSummary.outstanding)}</p>
                  </div>
                  {data.paymentSummary.overdue > 0 && <Badge tone="rose">{fmtLKR(data.paymentSummary.overdue)} overdue</Badge>}
                </div>
                <ProgressBar className="mt-4" tone={data.paymentSummary.overdue > 0 ? "amber" : "teal"} value={data.paymentSummary.totalFees ? (data.paymentSummary.paid / data.paymentSummary.totalFees) * 100 : 0} />
                <p className="mt-1.5 text-[11px] text-muted">{fmtLKR(data.paymentSummary.paid)} paid of {fmtLKR(data.paymentSummary.totalFees)} course fees</p>
                {data.paymentSummary.pendingVerification > 0 && <p className="mt-2 rounded-xl bg-[#79C8FA]/15 px-3 py-2 text-xs text-[#172D66] dark:text-[#79C8FA]">{fmtLKR(data.paymentSummary.pendingVerification)} is awaiting bank-transfer confirmation.</p>}
                <div className="mt-4 space-y-2">
                  {data.dues.map((d) => (
                    <div key={d.id} className="flex items-center gap-3 rounded-2xl border border-line p-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{d.moduleName}</p>
                        <p className="text-[11px] text-muted">Due {fmtDate(d.dueDate)}</p>
                      </div>
                      <span className="num text-sm font-bold">{fmtLKR(d.amount)}</span>
                      <DueBadge status={d.status} />
                    </div>
                  ))}
                  {data.dues.length === 0 && <p className="py-4 text-center text-sm text-[#345BC1] dark:text-[#79C8FA]">You're fully paid up. Nothing due 🎉</p>}
                </div>
              </div>
            </Card>

            {/* Payment history */}
            <Card className="min-w-0 overflow-hidden">
              <CardHeader title="Recent payments" subtitle="Your latest transactions" action={<Link to="/student/payments" className="text-xs font-semibold text-brand hover:underline">All payments →</Link>} />
              <div className="space-y-1 p-3">
                {data.payments.slice(0, 5).map((p) => (
                  <div key={p.id} className="flex items-center gap-3 rounded-xl p-2.5 hover:bg-surface-2">
                    <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${p.status === "paid" ? "bg-[#345BC1]/15 text-[#345BC1] dark:bg-[#374FA7]/25 dark:text-[#93B4FF]" : "bg-[#EDF4FF] text-[#172D66] dark:bg-[#1E2B45] dark:text-[#79C8FA]"}`}><Receipt className="h-4 w-4" /></div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{p.description}</p>
                      <p className="truncate text-[11px] text-muted">{fmtDate(p.date)} · {p.method}</p>
                    </div>
                    <div className="text-right">
                      <p className="num text-xs font-bold">{fmtLKR(p.amount)}</p>
                      <PaymentBadge status={p.status} />
                    </div>
                  </div>
                ))}
                {data.payments.length === 0 && <p className="py-10 text-center text-sm text-muted">No payments recorded yet.</p>}
              </div>
            </Card>
          </div>

          <Modal
            open={!!notice}
            onClose={() => setNotice(null)}
            title={notice?.title}
            description={
              notice
                ? `Posted ${fmtDate(notice.publishDate)} · ${notice.batches.length ? notice.batches.join(", ") : "All batches"}`
                : undefined
            }
            footer={
              <Button variant="secondary" onClick={() => setNotice(null)}>
                Close
              </Button>
            }
          >
            {notice && (() => {
              const now = new Date();
              const isNoticeExpired =
                notice.attachmentExpired ||
                expiredNoticeIds.has(notice.id) ||
                (notice.expiresAt ? new Date(notice.expiresAt) <= now : false);

              return (
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge status={notice.priority} />
                    {isNoticeExpired && (
                      <span className="rounded-md bg-[#79C8FA]/20 px-2 py-0.5 text-[11px] font-semibold text-[#172D66] dark:text-[#79C8FA]">
                        Attachment Expired
                      </span>
                    )}
                  </div>
                  <p className="text-sm leading-relaxed">{notice.description}</p>
                  <p className="text-xs text-muted">Valid until {fmtDate(notice.expiryDate)}</p>

                  {/* Attachment Section */}
                  {notice.attachment && (
                    <div className="pt-2">
                      {isNoticeExpired ? (
                        <div className="flex items-start gap-3 rounded-2xl border border-[#172D66]/20 bg-[#EDF4FF] p-3.5 text-xs text-[#172D66] dark:border-[#374FA7]/40 dark:bg-[#1E2B45] dark:text-[#79C8FA]">
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#172D66] dark:text-[#79C8FA]" />
                          <div className="min-w-0 flex-1 leading-snug">
                            <p className="font-semibold">Attachment Expired</p>
                            <p className="mt-0.5 text-[11px] opacity-90">
                              The document <span className="font-medium">“{notice.attachment.fileName || "Attachment"}”</span> has reached its expiry date and is no longer available for download.
                            </p>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            disabled={downloadingNoticeId === notice.id}
                            onClick={() => handleDownloadAttachment(notice)}
                            className="inline-flex items-center gap-2 text-xs font-semibold text-brand transition hover:border-primary/40"
                          >
                            {downloadingNoticeId === notice.id ? (
                              <>
                                <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-brand border-t-transparent" />
                                Downloading…
                              </>
                            ) : (
                              <>
                                <Download className="h-4 w-4" />
                                Download {notice.attachment.fileName || "Attachment"}
                              </>
                            )}
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}
          </Modal>
        </>
      )}
    </DataGate>
  );
}
