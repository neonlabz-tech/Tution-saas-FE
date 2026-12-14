import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Banknote, Clock, Download, Wallet } from "lucide-react";
import { Badge, Button, Card, CardHeader, Select, Skeleton } from "@/components/ui/primitives";
import { DataTable, type Columns } from "@/components/ui/data-table";
import { StatCard } from "@/components/dashboard/StatCard";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/hooks/useAuth";
import { useTeacherPortal } from "@/hooks/useTeacherPortal";
import { getMyTeacherPayments, type TeacherPaymentItem } from "@/api/teacherPayments";
import { periodLabel } from "@/lib/teacherApi";
import { downloadSalaryReceipt } from "@/lib/teacherFiles";
import { fmtDate, fmtLKR } from "@/lib/utils";

export default function TeacherPaymentsPage() {
  const { config } = useAuth();
  const { actor, profile, instituteName } = useTeacherPortal();
  const nav = useNavigate();
  const toast = useToast();
  const [items, setItems] = useState<TeacherPaymentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [year, setYear] = useState<string>(String(new Date().getFullYear()));

  useEffect(() => {
    if (!actor) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    getMyTeacherPayments({}, controller.signal)
      .then((res) => {
        setItems(res.items);
        const foundYears = [...new Set(res.items.map((p) => p.period.slice(0, 4)).filter(Boolean))].sort().reverse();
        if (foundYears.length > 0) {
          setYear((cur) => (foundYears.includes(cur) ? cur : foundYears[0]));
        }
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "Could not load your salary payments.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [actor, refreshKey]);

  const years = useMemo(
    () => [...new Set(items.map((p) => p.period.slice(0, 4)).filter(Boolean))].sort().reverse(),
    [items],
  );
  const inYear = useMemo(
    () => items.filter((p) => p.period.startsWith(year)).sort((a, b) => b.period.localeCompare(a.period)),
    [items, year],
  );
  const paid = useMemo(() => inYear.filter((p) => p.status === "paid"), [inYear]);
  const total = useMemo(() => paid.reduce((s, p) => s + p.net, 0), [paid]);
  const pending = useMemo(
    () => inYear.filter((p) => p.status === "pending").reduce((s, p) => s + p.net, 0),
    [inYear],
  );

  const receipt = (p: TeacherPaymentItem) => {
    if (!profile) return;
    try {
      downloadSalaryReceipt(p, profile, instituteName, config?.instituteLogo);
      toast.success("Receipt downloaded");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not create the receipt.");
    }
  };

  const columns: Columns<TeacherPaymentItem> = [
    {
      id: "period",
      header: "Month",
      accessorFn: (p) => p.period,
      cell: ({ row: { original: p } }) => <span className="font-semibold">{periodLabel(p.period)}</span>,
    },
    {
      accessorKey: "net",
      header: "Net salary",
      cell: ({ row: { original: p } }) => <span className="num font-semibold">{fmtLKR(p.net)}</span>,
    },
    {
      accessorKey: "paymentDate",
      header: "Paid on",
      cell: ({ row: { original: p } }) => (
        <span className="text-xs text-muted">{p.paymentDate ? fmtDate(p.paymentDate) : "—"}</span>
      ),
    },
    {
      id: "reference",
      header: "Reference / Receipt",
      accessorFn: (p) => p.receiptNo || p.reference,
      cell: ({ row: { original: p } }) => (
        <span className="num text-xs">{p.receiptNo || p.reference || "—"}</span>
      ),
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row: { original: p } }) => <Badge tone={p.status === "paid" ? "green" : "amber"}>{p.status}</Badge>,
    },
    {
      id: "actions",
      header: "",
      enableSorting: false,
      cell: ({ row: { original: p } }) =>
        p.status === "paid" ? (
          <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => receipt(p)}
              aria-label={`Download receipt for ${periodLabel(p.period)}`}
            >
              <Download className="h-3.5 w-3.5" /> Receipt
            </Button>
          </div>
        ) : null,
    },
  ];

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">Read-only. Salary is managed by the institute’s administration.</p>
        <Select value={year} onChange={(e) => setYear(e.target.value)} aria-label="Year" className="w-32">
          {(years.length ? years : [year]).map((y) => (
            <option key={y}>{y}</option>
          ))}
        </Select>
      </div>

      {loading && items.length === 0 ? (
        <div className="mb-5 grid gap-4 sm:grid-cols-3">
          <Skeleton className="h-28 w-full rounded-3xl" />
          <Skeleton className="h-28 w-full rounded-3xl" />
          <Skeleton className="h-28 w-full rounded-3xl" />
        </div>
      ) : (
        <div className="mb-5 grid gap-4 sm:grid-cols-3">
          <StatCard label={`Paid in ${year}`} value={fmtLKR(total)} icon={Wallet} gradient="from-primary to-navy" color="#345BC1" index={0} />
          <StatCard label="Monthly average" value={fmtLKR(paid.length ? total / paid.length : 0)} icon={Banknote} gradient="from-secondary to-primary" color="#79C8FA" sub={`${paid.length} payment${paid.length === 1 ? "" : "s"}`} index={1} />
          <StatCard label="Pending" value={fmtLKR(pending)} icon={Clock} gradient="from-navy to-primary" color="#172D66" index={2} />
        </div>
      )}

      <Card>
        <CardHeader title="Payment history" subtitle={`${inYear.length} month${inYear.length === 1 ? "" : "s"} in ${year}`} />
        <DataTable
          columns={columns}
          data={inYear}
          pageSize={12}
          loading={loading}
          error={error}
          onRetry={() => setRefreshKey((k) => k + 1)}
          onRowClick={(p) => nav(p.id)}
          emptyTitle="No salary records for this year"
        />
      </Card>
    </>
  );
}
