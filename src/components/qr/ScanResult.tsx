import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { AlertCircle, AlertTriangle, CalendarClock, CheckCircle2, Clock, CreditCard, RefreshCw, UserCheck, X } from "lucide-react";
import type {
  AttendanceRecord,
  AttendanceStatus,
  OnlineClassItem,
  Student,
  StudentDetail,
  StudentListItem,
  StudentPaymentStatus,
} from "@/types";
import { Avatar, Badge, Button, Select, Skeleton, StatusBadge } from "@/components/ui/primitives";
import { RecordPaymentModal } from "@/components/finance/RecordPaymentModal";
import { StudentMonthlyPaymentDetails } from "@/components/finance/StudentMonthlyPaymentDetails";
import { useToast } from "@/components/ui/toast";
import { useAppData, formatModuleName } from "@/hooks/useAppData";
import { listOnlineClasses } from "@/api/onlineClasses";
import { getStudentById } from "@/api/students";
import { attendanceApi } from "@/lib/api";
import { addDays, computeMonthlyPaymentDetails, getMonthBounds, todayISO, toISO, type MonthlyPaymentDetails } from "@/lib/utils";

type ScanStudent = (Student | StudentListItem | StudentDetail) & {
  feeTotal?: number;
  paidTotal?: number;
  outstanding?: number;
  paymentStatus?: StudentPaymentStatus;
  paymentMonth?: string;
  currentMonthFee?: number;
  currentMonthPaid?: number;
  currentMonthPending?: number;
  lastMonth?: string;
  previousMonthFee?: number;
  lastMonthPaid?: number;
  lastMonthPending?: number;
  enrolledLastMonth?: boolean;
  totalMonthlyOutstanding?: number;
};

interface LiveBalance {
  feeTotal: number;
  paidTotal: number;
  outstanding: number;
  paymentStatus: StudentPaymentStatus;
  monthly: MonthlyPaymentDetails;
}

function deriveStatus(paidTotal: number, outstanding: number): StudentPaymentStatus {
  if (outstanding <= 0) return "paid";
  if (paidTotal > 0) return "partial";
  return "unpaid";
}

interface ScanResultProps {
  student: ScanStudent;
  initialModuleId?: string;
  alreadyMarked?: boolean;
  existingRecord?: AttendanceRecord;
  verificationMessage?: string;
  onDismiss: () => void;
  onMarkSuccess?: (record: AttendanceRecord) => void;
}

export function ScanResult({
  student,
  initialModuleId,
  alreadyMarked: initialAlreadyMarked,
  existingRecord: initialExistingRecord,
  verificationMessage,
  onDismiss,
  onMarkSuccess,
}: ScanResultProps) {
  const { modules, getModule, outstanding, feeTotal, paidTotal, attendance, markAttendance, transactions } = useAppData();
  const toast = useToast();

  const defaultModule = initialModuleId && student.moduleIds.some((id) => id.toLowerCase() === initialModuleId.toLowerCase())
    ? (student.moduleIds.find((id) => id.toLowerCase() === initialModuleId.toLowerCase()) ?? initialModuleId)
    : (student.moduleIds[0] ?? "");

  const [moduleId, setModuleId] = useState(defaultModule);
  const [pay, setPay] = useState(false);
  const [marking, setMarking] = useState(false);
  const today = todayISO();
  const defaultBounds = getMonthBounds(today);

  const [activeClasses, setActiveClasses] = useState<
    { cls: OnlineClassItem; matchedModuleId: string }[]
  >([]);
  const [loadingClasses, setLoadingClasses] = useState(true);

  // Detect scheduled classes currently active for this student ([start - 1h, end]) and auto-select module
  useEffect(() => {
    const controller = new AbortController();
    setLoadingClasses(true);
    const nowMs = Date.now();
    const ONE_HOUR_MS = 3_600_000;
    const studentBatch = (student.batch ?? "").trim().toLowerCase();

    listOnlineClasses(
      { from: toISO(addDays(today, -1)), to: toISO(addDays(today, 2)) },
      controller.signal,
    )
      .then((items) => {
        if (controller.signal.aborted) return;
        const matched: { cls: OnlineClassItem; matchedModuleId: string }[] = [];

        for (const c of items) {
          if (c.status === "cancelled") continue;
          const startDt = new Date(c.start);
          const startDate = Number.isNaN(startDt.getTime())
            ? (c.start ?? "").slice(0, 10)
            : toISO(startDt);
          if (startDate !== today) continue;

          const startMs = startDt.getTime();
          const endMs = new Date(c.end).getTime();
          if (Number.isNaN(startMs) || Number.isNaN(endMs)) continue;
          if (nowMs < startMs - ONE_HOUR_MS || nowMs > endMs) continue;

          const clsBatch = (c.batch ?? "").trim().toLowerCase();
          if (clsBatch && studentBatch && clsBatch !== studentBatch) continue;

          const clsMod = (c.moduleId ?? "").trim().toLowerCase();
          const matchedId = student.moduleIds.find((sid) => {
            if (sid.toLowerCase() === clsMod) return true;
            const mod = getModule(sid);
            return Boolean(
              mod &&
                (mod.id.toLowerCase() === clsMod ||
                  (mod.code && mod.code.toLowerCase() === clsMod)),
            );
          });
          if (matchedId) {
            matched.push({ cls: c, matchedModuleId: matchedId });
          }
        }

        setActiveClasses(matched);
        if (!initialModuleId && matched.length > 0) {
          setModuleId(matched[0].matchedModuleId);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setActiveClasses([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingClasses(false);
      });

    return () => controller.abort();
  }, [student.id, student.batch, student.moduleIds, today, initialModuleId, getModule]);

  const hasInitialServerBalance =
    typeof student.feeTotal === "number" &&
    typeof student.paidTotal === "number" &&
    typeof student.outstanding === "number" &&
    typeof student.currentMonthPending === "number" &&
    typeof student.lastMonthPending === "number";

  const buildServerMonthly = (s: ScanStudent): MonthlyPaymentDetails => {
    const enrolledLast = s.enrolledLastMonth ?? true;
    const prevFee = s.previousMonthFee ?? (enrolledLast ? s.feeTotal! : 0);
    const prevPaid = s.lastMonthPaid ?? 0;
    const prevPending = s.lastMonthPending!;
    const currFee = s.currentMonthFee ?? s.feeTotal!;
    const currPaid = s.currentMonthPaid ?? 0;
    const currPending = s.currentMonthPending!;
    return {
      paymentMonth: s.paymentMonth ?? defaultBounds.paymentMonth,
      currentMonthFee: currFee,
      currentMonthPaid: currPaid,
      currentMonthPending: currPending,
      currentMonthPercent: currFee > 0 ? Math.min(100, Math.round((currPaid / currFee) * 100)) : 100,
      currentMonthStatus: currPending === 0 ? "paid" : currPaid > 0 ? "partial" : "pending",
      lastMonth: s.lastMonth ?? defaultBounds.lastMonth,
      previousMonthFee: prevFee,
      lastMonthPaid: prevPaid,
      lastMonthPending: prevPending,
      previousMonthStatus: prevPending === 0 ? "paid" : "pending",
      enrolledLastMonth: enrolledLast,
      totalOutstanding: s.totalMonthlyOutstanding ?? prevPending + currPending,
    };
  };

  const [liveBalance, setLiveBalance] = useState<LiveBalance | null>(() =>
    hasInitialServerBalance
      ? {
          feeTotal: student.feeTotal!,
          paidTotal: student.paidTotal!,
          outstanding: student.outstanding!,
          paymentStatus:
            student.paymentStatus ?? deriveStatus(student.paidTotal!, student.outstanding!),
          monthly: buildServerMonthly(student),
        }
      : null,
  );
  const [loadingBalance, setLoadingBalance] = useState(!hasInitialServerBalance);

  // Sync live balance when student changes, or fetch from backend if not provided on scan
  useEffect(() => {
    if (
      typeof student.feeTotal === "number" &&
      typeof student.paidTotal === "number" &&
      typeof student.outstanding === "number" &&
      typeof student.currentMonthPending === "number" &&
      typeof student.lastMonthPending === "number"
    ) {
      setLiveBalance({
        feeTotal: student.feeTotal,
        paidTotal: student.paidTotal,
        outstanding: student.outstanding,
        paymentStatus:
          student.paymentStatus ?? deriveStatus(student.paidTotal, student.outstanding),
        monthly: buildServerMonthly(student),
      });
      setLoadingBalance(false);
      return;
    }

    const controller = new AbortController();
    setLoadingBalance(true);
    getStudentById(student.id, controller.signal)
      .then((res) => {
        const monthly = computeMonthlyPaymentDetails(
          res.feeTotal,
          res.payments,
          res.enrollmentDate,
          today,
        );
        setLiveBalance({
          feeTotal: res.feeTotal,
          paidTotal: res.paidTotal,
          outstanding: res.outstanding,
          paymentStatus: deriveStatus(res.paidTotal, res.outstanding),
          monthly,
        });
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingBalance(false);
      });

    return () => controller.abort();
  }, [
    student.id,
    student.feeTotal,
    student.paidTotal,
    student.outstanding,
    student.paymentStatus,
    student.paymentMonth,
    student.currentMonthFee,
    student.currentMonthPaid,
    student.currentMonthPending,
    student.lastMonth,
    student.previousMonthFee,
    student.lastMonthPaid,
    student.lastMonthPending,
    student.enrolledLastMonth,
    student.totalMonthlyOutstanding,
    today,
  ]);

  const resolvedFeeTotal = liveBalance?.feeTotal ?? feeTotal(student.id);
  const resolvedPaidTotal = liveBalance?.paidTotal ?? paidTotal(student.id);
  const owed = liveBalance?.outstanding ?? outstanding(student.id);
  const paymentStatus = liveBalance?.paymentStatus ?? deriveStatus(resolvedPaidTotal, owed);
  const monthlyDetails =
    liveBalance?.monthly ??
    computeMonthlyPaymentDetails(
      resolvedFeeTotal,
      ("payments" in student ? student.payments : undefined) ??
        transactions.filter((tx) => tx.studentId?.toLowerCase() === student.id.toLowerCase()),
      student.enrollmentDate,
      today,
    );

  const localExisting = attendance.find(
    (a) =>
      a.studentId.toLowerCase() === student.id.toLowerCase() &&
      a.date === today &&
      (a.moduleId.toLowerCase() === moduleId.toLowerCase() ||
        getModule(a.moduleId)?.code?.toLowerCase() === moduleId.toLowerCase() ||
        getModule(a.moduleId)?.id?.toLowerCase() === moduleId.toLowerCase()),
  );
  const existing =
    initialExistingRecord &&
    (initialExistingRecord.moduleId.toLowerCase() === moduleId.toLowerCase() ||
      getModule(initialExistingRecord.moduleId)?.code?.toLowerCase() === moduleId.toLowerCase() ||
      getModule(initialExistingRecord.moduleId)?.id?.toLowerCase() === moduleId.toLowerCase())
      ? initialExistingRecord
      : localExisting;

  const isDuplicate =
    existing?.status === "present" ||
    (Boolean(initialAlreadyMarked) &&
      (!initialModuleId || moduleId.toLowerCase() === initialModuleId.toLowerCase()));
  const recordedMethod = existing?.method || initialExistingRecord?.method || "manual";
  const isEnrolledInSelected = !moduleId || student.moduleIds.some((id) => id.toLowerCase() === moduleId.toLowerCase());

  const handleMark = async (status: AttendanceStatus = "present") => {
    if (!moduleId) {
      toast.error("This student has no registered modules.");
      return;
    }
    if (!isEnrolledInSelected) {
      toast.error(`${student.fullName} is not enrolled in ${formatModuleName(getModule(moduleId)?.name ?? moduleId, modules)}.`);
      return;
    }

    setMarking(true);
    try {
      const res = await attendanceApi.markQr({
        code: student.id,
        moduleId,
        date: today,
        status,
      });

      // The server already accepted the mark above; this only syncs local state.
      await markAttendance(student.id, moduleId, today, status, "qr").catch(() => {});

      if (onMarkSuccess && res.record) {
        onMarkSuccess(res.record);
      }

      toast.success(
        res.isNew
          ? `${student.fullName} marked ${status} in ${res.module?.name ?? formatModuleName(getModule(moduleId)?.name ?? moduleId, modules)} (QR scan recorded)`
          : `Updated ${student.fullName} attendance to ${status}`,
      );
    } catch (err) {
      toast.error(`Attendance was not saved: ${err instanceof Error ? err.message : "server error"}`);
    } finally {
      setMarking(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      className={`overflow-hidden rounded-3xl border shadow-card transition-colors ${
        isDuplicate
          ? "border-secondary/50 bg-surface dark:border-secondary/30"
          : "border-primary/40 bg-surface dark:border-secondary/30"
      }`}
    >
      <div
        className={`flex items-center justify-between px-5 py-3 ${
          isDuplicate ? "bg-tint text-tint-ink" : "bg-soft-primary text-soft-primary-ink"
        }`}
      >
        <span className="flex items-center gap-2 text-sm font-semibold">
          {isDuplicate ? (
            <>
              <AlertTriangle className="h-4 w-4 text-navy dark:text-secondary" />
              Duplicate Scan — Already Marked Present Today
            </>
          ) : (
            <>
              <CheckCircle2 className="h-4 w-4 text-primary dark:text-secondary" />
              Student Verified & Eligible
            </>
          )}
        </span>
        <button
          onClick={onDismiss}
          aria-label="Dismiss and scan next"
          className="rounded-lg p-1 text-muted hover:text-ink transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="space-y-5 p-5">
        {/* Student Overview Header */}
        <div className="flex items-center gap-4">
          <Avatar name={student.fullName} size="lg" />
          <div className="min-w-0 flex-1">
            <h3 className="truncate font-heading text-lg font-extrabold">{student.fullName}</h3>
            <p className="num text-sm text-muted">{student.id}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <Badge tone="primary">{student.batch}</Badge>
              <StatusBadge status={student.status} />
            </div>
          </div>
        </div>

        {/* Verification Message if provided */}
        {verificationMessage && (
          <p className="text-xs text-muted bg-surface-2 p-2.5 rounded-xl border border-line">
            {verificationMessage}
          </p>
        )}

        {/* Duplicate / Existing Status Alert */}
        {isDuplicate && (
          <div className="flex items-start gap-3 rounded-2xl border border-secondary/40 bg-secondary/15 p-3.5">
            <Clock className="h-4 w-4 shrink-0 text-navy dark:text-secondary mt-0.5" />
            <div className="text-xs text-navy dark:text-secondary">
              <p className="font-semibold">Student already recorded today</p>
              <p className="mt-0.5 opacity-90">
                Marked as <b className="capitalize">{existing?.status ?? initialExistingRecord?.status ?? "present"}</b> via{" "}
                <b className="font-semibold">{recordedMethod}</b> for module{" "}
                <b>{formatModuleName(getModule(moduleId)?.name ?? moduleId, modules)}</b>.
              </p>
            </div>
          </div>
        )}

        {/* Current Active Class Window */}
        {!loadingClasses && (
          <div className="rounded-2xl border border-line bg-surface-2/60 p-3">
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-muted">
              <CalendarClock className="h-3.5 w-3.5 text-brand" />
              <span>Current class time</span>
            </div>
            {activeClasses.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {activeClasses.map(({ cls, matchedModuleId }) => {
                  const sMs = new Date(cls.start).getTime();
                  const eMs = new Date(cls.end).getTime();
                  const timeLabel =
                    !Number.isNaN(sMs) && !Number.isNaN(eMs)
                      ? `${new Date(sMs).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} – ${new Date(eMs).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
                      : "";
                  const selected = moduleId.toLowerCase() === matchedModuleId.toLowerCase();
                  return (
                    <button
                      key={cls.id}
                      type="button"
                      onClick={() => setModuleId(matchedModuleId)}
                      className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                        selected
                          ? "border-primary bg-primary/10 text-brand"
                          : "border-line bg-surface text-ink hover:border-primary/40"
                      }`}
                    >
                      <span>{formatModuleName(getModule(matchedModuleId)?.name ?? matchedModuleId, modules)}</span>
                      {timeLabel && <span className="text-[11px] font-medium text-muted">· {timeLabel}</span>}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-muted">
                No scheduled class is active right now for this student — select a module manually below.
              </p>
            )}
          </div>
        )}

        {/* Modules Registered */}
        <div>
          <p className="mb-2 text-xs font-semibold text-muted">Registered modules</p>
          <div className="flex flex-wrap gap-1.5">
            {student.moduleIds.length > 0 ? (
              student.moduleIds.map((id) => {
                const isMarkedThis = attendance.some(
                  (a) =>
                    a.studentId === student.id &&
                    (a.moduleId.toLowerCase() === id.toLowerCase() ||
                      getModule(a.moduleId)?.code?.toLowerCase() === id.toLowerCase()) &&
                    a.date === today &&
                    a.status === "present",
                );
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setModuleId(id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                      moduleId.toLowerCase() === id.toLowerCase()
                        ? "bg-primary text-white font-semibold shadow-sm"
                        : "bg-surface-2 text-muted hover:text-ink hover:bg-surface-3"
                    }`}
                  >
                    <span>{formatModuleName(getModule(id)?.name ?? id, modules)}</span>
                    {isMarkedThis && (
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                          moduleId.toLowerCase() === id.toLowerCase()
                            ? "bg-white/20 text-white"
                            : "bg-primary/15 text-primary dark:text-secondary"
                        }`}
                      >
                        ✓ Present
                      </span>
                    )}
                  </button>
                );
              })
            ) : (
              <span className="text-xs text-navy dark:text-secondary">No modules registered</span>
            )}
          </div>
        </div>

        {/* Module enrollment warning if teacher selected another module */}
        {!isEnrolledInSelected && (
          <div className="flex items-center gap-2 rounded-xl bg-navy/10 px-3 py-2 text-xs text-navy dark:bg-white/10 dark:text-secondary">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>Student is not registered for the selected class. Choose one of their registered modules above.</span>
          </div>
        )}

        {/* Live Payment Balance Section */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <div>
              <span className="text-sm font-semibold text-ink">Tuition payment details</span>
              <p className="text-[11px] text-muted">
                {monthlyDetails.totalOutstanding > 0
                  ? "Pending tuition balance across previous and current month"
                  : "All monthly tuition fees up to date"}
              </p>
            </div>
            {loadingBalance ? (
              <Skeleton className="h-5 w-16 rounded-full" />
            ) : (
              <Badge
                tone={
                  paymentStatus === "paid"
                    ? "green"
                    : paymentStatus === "partial"
                      ? "amber"
                      : "rose"
                }
              >
                {paymentStatus === "paid"
                  ? "Paid"
                  : paymentStatus === "partial"
                    ? "Partial"
                    : "Unpaid"}
              </Badge>
            )}
          </div>

          <StudentMonthlyPaymentDetails details={monthlyDetails} loading={loadingBalance} />
        </div>

        {/* Inactive Student Warning */}
        {student.status !== "active" && (
          <p className="rounded-xl bg-secondary/15 px-3 py-2 text-xs font-medium text-navy dark:text-secondary">
            This student is currently {student.status}. Please check with the administrator before admitting to class.
          </p>
        )}

        {/* Action Controls */}
        <div className="space-y-3 pt-1">
          <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
            <Select
              value={moduleId}
              onChange={(e) => setModuleId(e.target.value)}
              aria-label="Module to mark"
            >
              {student.moduleIds.map((id) => {
                const mod = getModule(id);
                const isMarkedThis = attendance.some(
                  (a) =>
                    a.studentId === student.id &&
                    (a.moduleId.toLowerCase() === id.toLowerCase() ||
                      getModule(a.moduleId)?.code?.toLowerCase() === id.toLowerCase()) &&
                    a.date === today &&
                    a.status === "present",
                );
                return (
                  <option key={id} value={id}>
                    {formatModuleName(mod?.name ?? id, modules)} ({mod?.code ?? id}){isMarkedThis ? " — ✓ Present" : ""}
                  </option>
                );
              })}
            </Select>

            <div className="flex gap-2">
              <Button
                onClick={() => handleMark("present")}
                disabled={marking || !moduleId || !isEnrolledInSelected}
                variant={isDuplicate ? "secondary" : "primary"}
              >
                {isDuplicate ? (
                  <>
                    <RefreshCw className={`h-4 w-4 ${marking ? "animate-spin" : ""}`} />
                    Update Present
                  </>
                ) : (
                  <>
                    <UserCheck className={`h-4 w-4 ${marking ? "animate-spin" : ""}`} />
                    Mark Present
                  </>
                )}
              </Button>

              <Button variant="secondary" onClick={() => setPay(true)}>
                <CreditCard className="h-4 w-4" /> Pay
              </Button>
            </div>
          </div>

          {/* Quick status change buttons if already marked or late */}
          <div className="flex items-center justify-between pt-1">
            <div className="flex items-center gap-1.5 text-xs text-muted">
              <span>Change:</span>
              {(["late", "excused", "absent"] as AttendanceStatus[]).map((st) => (
                <button
                  key={st}
                  type="button"
                  disabled={marking || !moduleId}
                  onClick={() => handleMark(st)}
                  className="rounded-md bg-surface-2 px-2 py-0.5 text-[11px] font-medium capitalize text-ink hover:bg-surface-3 transition active:scale-95 cursor-pointer"
                >
                  {st}
                </button>
              ))}
            </div>

            <Button size="sm" variant="ghost" onClick={onDismiss}>
              Scan Next →
            </Button>
          </div>
        </div>
      </div>

      <RecordPaymentModal
        open={pay}
        studentId={student.id}
        studentSummary={
          liveBalance
            ? {
                id: student.id,
                fullName: student.fullName,
                feeTotal: liveBalance.feeTotal,
                paidTotal: liveBalance.paidTotal,
                outstanding: liveBalance.outstanding,
              }
            : undefined
        }
        onDone={(res) => {
          const s = res.studentSummary;
          const paidAmount = res.payment?.amount ?? 0;
          const paidDate = res.payment?.date ?? today;
          const isTuitionFee = !res.payment?.category || res.payment.category === "Tuition fees";

          setLiveBalance((prev) => {
            const base = prev?.monthly ?? monthlyDetails;
            const addPrev = isTuitionFee && paidDate.startsWith(base.lastMonth) ? paidAmount : 0;
            const addCurr = isTuitionFee && paidDate.startsWith(base.paymentMonth) ? paidAmount : 0;
            const nextLastMonthPaid = base.lastMonthPaid + addPrev;
            const nextLastMonthPending = Math.max(0, base.previousMonthFee - nextLastMonthPaid);
            const nextCurrentMonthPaid = base.currentMonthPaid + addCurr;
            const nextCurrentMonthPending = Math.max(0, base.currentMonthFee - nextCurrentMonthPaid);
            const nextPercent =
              base.currentMonthFee > 0
                ? Math.min(100, Math.round((nextCurrentMonthPaid / base.currentMonthFee) * 100))
                : 100;

            return {
              feeTotal: s.feeTotal,
              paidTotal: s.paidTotal,
              outstanding: s.outstanding,
              paymentStatus: s.paymentStatus ?? deriveStatus(s.paidTotal, s.outstanding),
              monthly: {
                ...base,
                lastMonthPaid: nextLastMonthPaid,
                lastMonthPending: nextLastMonthPending,
                previousMonthStatus: nextLastMonthPending === 0 ? "paid" : "pending",
                currentMonthPaid: nextCurrentMonthPaid,
                currentMonthPending: nextCurrentMonthPending,
                currentMonthPercent: nextPercent,
                currentMonthStatus:
                  nextCurrentMonthPending === 0
                    ? "paid"
                    : nextCurrentMonthPaid > 0
                      ? "partial"
                      : "pending",
                totalOutstanding: nextLastMonthPending + nextCurrentMonthPending,
              },
            };
          });
        }}
        onClose={() => setPay(false)}
      />
    </motion.div>
  );
}
