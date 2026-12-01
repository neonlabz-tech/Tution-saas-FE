import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Banknote, CheckCircle2, Clock, Download, Plus, Trash2, Wallet } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Field,
  Input,
  Select,
  Switch,
  Textarea,
} from "@/components/ui/primitives";
import { DataTable, type Columns } from "@/components/ui/data-table";
import { ConfirmDialog, Modal } from "@/components/ui/overlays";
import { StatCard } from "@/components/dashboard/StatCard";
import { useToast } from "@/components/ui/toast";
import { useAppData } from "@/hooks/useAppData";
import { useAuth } from "@/hooks/useAuth";
import {
  createTeacherPayment,
  deleteTeacherPayment,
  listTeacherPayments,
  updateTeacherPayment,
  type TeacherPaymentItem,
} from "@/api/teacherPayments";
import { PAYMENT_METHODS } from "@/lib/constants";
import { periodLabel } from "@/lib/teacherApi";
import { downloadSalaryReceipt } from "@/lib/teacherFiles";
import { hashStr } from "@/data/mock/student";
import { fmtDate, formatLkrPrice, todayISO } from "@/lib/utils";
import type { SalaryStatus, TeacherProfile } from "@/types/teacher";

const currentMonth = () => todayISO().slice(0, 7);

export function TeacherSalariesTab({ onChanged }: { onChanged?: () => void }) {
  const { teachers } = useAppData();
  const { config } = useAuth();
  const toast = useToast();
  const instituteName = config?.instituteName ?? "EduFlow Institute";

  const [teacherFilter, setTeacherFilter] = useState("all");
  const [yearFilter, setYearFilter] = useState(String(new Date().getFullYear()));
  const [statusFilter, setStatusFilter] = useState<"all" | SalaryStatus>("all");

  const [items, setItems] = useState<TeacherPaymentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [teacherId, setTeacherId] = useState("");
  const [period, setPeriod] = useState(currentMonth);
  const [baseSalary, setBaseSalary] = useState("");
  const [allowances, setAllowances] = useState("0");
  const [deductions, setDeductions] = useState("0");
  const [paymentMethod, setPaymentMethod] = useState(PAYMENT_METHODS[1] ?? "Bank Transfer");
  const [status, setStatus] = useState<SalaryStatus>("paid");
  const [paymentDate, setPaymentDate] = useState(todayISO);
  const [referenceNo, setReferenceNo] = useState("");
  const [notes, setNotes] = useState("");
  const [logAsExpense, setLogAsExpense] = useState(true);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [markingId, setMarkingId] = useState<string | null>(null);
  const [delTarget, setDelTarget] = useState<TeacherPaymentItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const teacherMap = useMemo(() => new Map(teachers.map((t) => [t.id, t])), [teachers]);

  const fetchList = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      listTeacherPayments(
        {
          teacherId: teacherFilter,
          year: yearFilter,
          status: statusFilter,
        },
        signal,
      )
        .then(setItems)
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === "AbortError") return;
          setError(err instanceof Error ? err.message : "Failed to load teacher payments.");
        })
        .finally(() => {
          if (!signal?.aborted) setLoading(false);
        });
    },
    [teacherFilter, yearFilter, statusFilter],
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchList(controller.signal);
    return () => controller.abort();
  }, [fetchList, refreshKey]);

  const yearOptions = useMemo(() => {
    const cur = new Date().getFullYear();
    const set = new Set<string>([String(cur), String(cur - 1), String(cur + 1)]);
    items.forEach((p) => {
      const y = p.period.slice(0, 4);
      if (y) set.add(y);
    });
    return [...set].sort().reverse();
  }, [items]);

  const paidItems = useMemo(() => items.filter((p) => p.status === "paid"), [items]);
  const totalPaid = useMemo(() => paidItems.reduce((s, p) => s + p.net, 0), [paidItems]);
  const totalPending = useMemo(
    () => items.filter((p) => p.status === "pending").reduce((s, p) => s + p.net, 0),
    [items],
  );

  const netPreview = useMemo(() => {
    const b = Number(baseSalary) || 0;
    const a = Number(allowances) || 0;
    const d = Number(deductions) || 0;
    return Math.max(0, b + a - d);
  }, [baseSalary, allowances, deductions]);

  const openNewModal = () => {
    setTeacherId(teachers[0]?.id ?? "");
    setPeriod(currentMonth());
    setBaseSalary("");
    setAllowances("0");
    setDeductions("0");
    setPaymentMethod(PAYMENT_METHODS[1] ?? "Bank Transfer");
    setStatus("paid");
    setPaymentDate(todayISO());
    setReferenceNo("");
    setNotes("");
    setLogAsExpense(true);
    setFormErr(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormErr(null);

    if (!teacherId) {
      setFormErr("Please select a teacher.");
      document.querySelector('[name="tp_teacherId"]')?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (!/^\d{4}-\d{2}$/.test(period)) {
      setFormErr("Please select a valid pay period.");
      document.querySelector('[name="tp_period"]')?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    const baseNum = Number(baseSalary);
    if (!Number.isFinite(baseNum) || baseNum <= 0) {
      setFormErr("Enter a basic salary greater than zero.");
      document.querySelector('[name="tp_baseSalary"]')?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    const allowNum = Number(allowances) || 0;
    const dedNum = Number(deductions) || 0;
    if (allowNum < 0 || dedNum < 0) {
      setFormErr("Allowances and deductions cannot be negative.");
      return;
    }

    setSubmitting(true);
    try {
      await createTeacherPayment({
        teacherId,
        period,
        baseSalary: baseNum,
        allowances: allowNum,
        deductions: dedNum,
        netAmount: Math.max(0, baseNum + allowNum - dedNum),
        paymentMethod,
        paymentDate: status === "paid" ? paymentDate || todayISO() : null,
        referenceNo: referenceNo.trim() || undefined,
        status,
        notes: notes.trim() || undefined,
        logAsExpense,
      });
      toast.success("Teacher payment recorded");
      setModalOpen(false);
      setRefreshKey((k) => k + 1);
      onChanged?.();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to record teacher payment.";
      setFormErr(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleMarkPaid = async (item: TeacherPaymentItem) => {
    setMarkingId(item.id);
    try {
      await updateTeacherPayment(item.id, {
        status: "paid",
        paymentDate: todayISO(),
      });
      toast.success("Marked salary as paid");
      setRefreshKey((k) => k + 1);
      onChanged?.();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to mark payment as paid.");
    } finally {
      setMarkingId(null);
    }
  };

  const handleDownloadReceipt = (item: TeacherPaymentItem) => {
    const t = teacherMap.get(item.teacherId);
    const profile: TeacherProfile = {
      userId: t?.id ?? item.teacherId,
      teacherId: item.teacherId,
      fullName: t?.fullName ?? item.teacherName ?? item.teacherId,
      email: t?.email ?? "",
      phone: t?.phone ?? "",
      qualification: t?.qualification ?? "",
      specialization: t?.specialization ?? "",
      employeeNo: `TCH-${String(hashStr(item.teacherId) % 10000).padStart(4, "0")}`,
    };
    try {
      downloadSalaryReceipt(
        {
          ...item,
          reference: item.receiptNo || item.reference || item.id,
        },
        profile,
        instituteName,
      );
      toast.success("Receipt downloaded");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not generate receipt.");
    }
  };

  const handleDeleteConfirm = async () => {
    if (!delTarget) return;
    setDeleting(true);
    try {
      await deleteTeacherPayment(delTarget.id);
      toast.success("Teacher payment deleted");
      setDelTarget(null);
      setRefreshKey((k) => k + 1);
      onChanged?.();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to delete teacher payment.");
    } finally {
      setDeleting(false);
    }
  };

  const columns: Columns<TeacherPaymentItem> = [
    {
      id: "teacher",
      header: "Teacher",
      accessorFn: (p) => teacherMap.get(p.teacherId)?.fullName ?? p.teacherName ?? p.teacherId,
      cell: ({ row: { original: p } }) => {
        const t = teacherMap.get(p.teacherId);
        return (
          <div className="min-w-0">
            <p className="truncate font-semibold">{t?.fullName ?? p.teacherName ?? p.teacherId}</p>
            <p className="num text-[11px] text-muted">{p.teacherId}</p>
          </div>
        );
      },
    },
    {
      accessorKey: "period",
      header: "Period",
      cell: ({ row: { original: p } }) => <span className="whitespace-nowrap font-medium">{periodLabel(p.period)}</span>,
    },
    {
      accessorKey: "net",
      header: "Net salary",
      cell: ({ row: { original: p } }) => <span className="num whitespace-nowrap font-bold">{formatLkrPrice(p.net)}</span>,
    },
    {
      accessorKey: "paymentDate",
      header: "Paid on",
      cell: ({ row: { original: p } }) => (
        <span className="whitespace-nowrap text-xs text-muted">{p.paymentDate ? fmtDate(p.paymentDate) : "—"}</span>
      ),
    },
    {
      id: "reference",
      header: "Receipt / Ref",
      accessorFn: (p) => p.receiptNo || p.reference,
      cell: ({ row: { original: p } }) => (
        <span className="num text-xs text-muted">{p.receiptNo || p.reference || "—"}</span>
      ),
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row: { original: p } }) => (
        <Badge tone={p.status === "paid" ? "green" : "amber"}>{p.status}</Badge>
      ),
    },
    {
      id: "actions",
      header: "",
      enableSorting: false,
      cell: ({ row: { original: p } }) => (
        <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          {p.status === "pending" && (
            <Button
              size="sm"
              variant="soft"
              loading={markingId === p.id}
              onClick={() => void handleMarkPaid(p)}
            >
              <CheckCircle2 className="h-3.5 w-3.5" /> Mark paid
            </Button>
          )}
          {p.status === "paid" && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => handleDownloadReceipt(p)}
              aria-label={`Download receipt for ${p.teacherName ?? p.teacherId}`}
            >
              <Download className="h-3.5 w-3.5" /> Receipt
            </Button>
          )}
          <Button
            size="icon"
            variant="ghost"
            className="hover:text-rose-500"
            aria-label="Delete teacher payment"
            onClick={() => setDelTarget(p)}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          index={0}
          label="Paid teacher salaries"
          value={formatLkrPrice(totalPaid)}
          icon={Wallet}
          gradient="from-emerald-500 to-teal-500"
          color="#10b981"
          sub={`${paidItems.length} paid payout${paidItems.length === 1 ? "" : "s"}`}
        />
        <StatCard
          index={1}
          label="Pending payouts"
          value={formatLkrPrice(totalPending)}
          icon={Clock}
          gradient="from-amber-500 to-orange-500"
          color="#f59e0b"
          sub={`${items.length - paidItems.length} awaiting payout`}
        />
        <StatCard
          index={2}
          label="Total records"
          value={String(items.length)}
          icon={Banknote}
          gradient="from-indigo-500 to-violet-500"
          color="#6366f1"
          sub={`Filter: ${yearFilter === "all" ? "All years" : yearFilter}`}
        />
      </div>

      <Card>
        <CardHeader
          title="Teacher Salaries"
          subtitle="Record salary payouts, mark pending disbursements as paid, and issue PDF receipts."
          action={
            <Button size="sm" onClick={openNewModal}>
              <Plus className="h-3.5 w-3.5" /> Record teacher payment
            </Button>
          }
        />

        <div className="grid gap-3 border-b border-line px-4 py-3 sm:grid-cols-3 sm:px-5">
          <Select
            value={teacherFilter}
            onChange={(e) => setTeacherFilter(e.target.value)}
            aria-label="Filter by teacher"
          >
            <option value="all">All teachers</option>
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.fullName}
              </option>
            ))}
          </Select>

          <Select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            aria-label="Filter by year"
          >
            <option value="all">All years</option>
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </Select>

          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "all" | SalaryStatus)}
            aria-label="Filter by status"
          >
            <option value="all">All statuses</option>
            <option value="paid">Paid</option>
            <option value="pending">Pending</option>
          </Select>
        </div>

        <DataTable
          columns={columns}
          data={items}
          pageSize={10}
          loading={loading}
          error={error}
          onRetry={() => setRefreshKey((k) => k + 1)}
          emptyTitle="No teacher salary records"
          emptyText="Record a teacher salary payment using the button above."
        />
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => !submitting && setModalOpen(false)}
        size="md"
        title="Record teacher payment"
        description="Enter monthly salary breakdown for a teacher."
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" form="teacher-payment-form" loading={submitting}>
              Save payment
            </Button>
          </>
        }
      >
        <form id="teacher-payment-form" onSubmit={(e) => void handleSubmit(e)} className="grid gap-4 sm:grid-cols-2">
          <Field label="Teacher" className="sm:col-span-2">
            <Select
              name="tp_teacherId"
              value={teacherId}
              onChange={(e) => setTeacherId(e.target.value)}
            >
              <option value="">Select teacher…</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.fullName} ({t.id})
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Pay period">
            <Input
              name="tp_period"
              type="month"
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
            />
          </Field>

          <Field label="Payment method">
            <Select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Basic salary (LKR)">
            <Input
              name="tp_baseSalary"
              type="number"
              min={0}
              step="any"
              placeholder="e.g. 65000"
              value={baseSalary}
              onChange={(e) => setBaseSalary(e.target.value)}
              className="num"
            />
          </Field>

          <Field label="Allowances (LKR)">
            <Input
              type="number"
              min={0}
              step="any"
              value={allowances}
              onChange={(e) => setAllowances(e.target.value)}
              className="num"
            />
          </Field>

          <Field label="Deductions (LKR)">
            <Input
              type="number"
              min={0}
              step="any"
              value={deductions}
              onChange={(e) => setDeductions(e.target.value)}
              className="num"
            />
          </Field>

          <div className="flex flex-col justify-center rounded-xl border border-line bg-surface-2/60 px-3.5 py-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              Net salary
            </span>
            <span className="num text-base font-bold text-ink">{formatLkrPrice(netPreview)}</span>
          </div>

          <Field label="Status">
            <Select value={status} onChange={(e) => setStatus(e.target.value as SalaryStatus)}>
              <option value="paid">Paid</option>
              <option value="pending">Pending</option>
            </Select>
          </Field>

          <Field label="Payment date">
            <Input
              type="date"
              disabled={status !== "paid"}
              value={status === "paid" ? paymentDate : ""}
              onChange={(e) => setPaymentDate(e.target.value)}
            />
          </Field>

          <Field label="Reference number (optional)" className="sm:col-span-2">
            <Input
              placeholder="e.g. TXN-2026-0041"
              value={referenceNo}
              onChange={(e) => setReferenceNo(e.target.value)}
              className="num"
            />
          </Field>

          <Field label="Notes (optional)" className="sm:col-span-2">
            <Textarea
              rows={2}
              placeholder="e.g. Monthly salary + extra revision classes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </Field>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-line px-3.5 py-2.5 sm:col-span-2">
            <div>
              <p className="text-sm font-semibold">Also log as Admin Expense</p>
              <p className="text-[11px] text-muted">
                Automatically records a Lecturer fees expense in Income & Expenses when paid.
              </p>
            </div>
            <Switch
              checked={logAsExpense}
              onChange={setLogAsExpense}
              label="Also log as Admin Expense"
            />
          </div>

          {formErr && (
            <p className="text-xs font-medium text-rose-500 sm:col-span-2">{formErr}</p>
          )}
        </form>
      </Modal>

      <ConfirmDialog
        open={!!delTarget}
        onClose={() => !deleting && setDelTarget(null)}
        onConfirm={() => void handleDeleteConfirm()}
        loading={deleting}
        title="Delete teacher payment?"
        message={
          delTarget
            ? `Remove the ${periodLabel(delTarget.period)} salary record (${formatLkrPrice(delTarget.net)}) for ${teacherMap.get(delTarget.teacherId)?.fullName ?? delTarget.teacherName ?? delTarget.teacherId}?`
            : ""
        }
        confirmText="Delete"
        tone="danger"
      />
    </div>
  );
}
