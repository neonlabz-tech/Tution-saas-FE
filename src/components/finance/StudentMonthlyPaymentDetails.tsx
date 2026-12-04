import { AlertTriangle, Calendar, CheckCircle2, Clock, Wallet } from "lucide-react";
import { motion } from "framer-motion";
import { Skeleton } from "@/components/ui/primitives";
import { cn, formatLkrPrice, formatMonthLabel, type MonthlyPaymentDetails } from "@/lib/utils";

interface StudentMonthlyPaymentDetailsProps {
  details: MonthlyPaymentDetails;
  loading?: boolean;
}

function StatusPill({ status }: { status: "paid" | "partial" | "pending" }) {
  if (status === "paid") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
        <CheckCircle2 className="h-3 w-3" />
        Paid
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2.5 py-0.5 text-[11px] font-semibold text-orange-700 dark:bg-orange-500/20 dark:text-orange-300">
      <AlertTriangle className="h-3 w-3" />
      {status === "partial" ? "Partial" : "Pending"}
    </span>
  );
}

/**
 * Displays a student's Previous Month payment card, Current Month payment card
 * (with a blue progress bar, green paid values, and orange pending values),
 * and the combined Total Outstanding Balance summary below both cards.
 */
export function StudentMonthlyPaymentDetails({
  details,
  loading = false,
}: StudentMonthlyPaymentDetailsProps) {
  if (loading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="h-36 rounded-2xl" />
        <Skeleton className="h-16 rounded-2xl" />
      </div>
    );
  }

  const prevPending = details.lastMonthPending;
  const currPending = details.currentMonthPending;
  const totalOutstanding = details.totalOutstanding;

  return (
    <div className="space-y-3">
      {/* 1. Previous Month Payment Card (shown only when previous month has pending balance) */}
      {prevPending > 0 && (
        <div className="rounded-2xl border border-orange-200 bg-orange-50/60 p-4 transition-colors dark:border-orange-500/30 dark:bg-orange-500/10">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-100 text-orange-600 dark:bg-orange-500/20 dark:text-orange-300">
                <Clock className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-bold text-ink">{formatMonthLabel(details.lastMonth)}</p>
                <p className="text-[11px] font-medium text-muted">Previous Month</p>
              </div>
            </div>
            <StatusPill status={details.previousMonthStatus} />
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-line/60 bg-surface/90 p-2.5 text-center sm:p-3">
            <div className="min-w-0">
              <p className="text-[10px] font-medium text-muted sm:text-[11px]">Total monthly fees</p>
              <p className="num mt-0.5 truncate text-xs font-bold text-ink sm:text-sm">
                {formatLkrPrice(details.previousMonthFee)}
              </p>
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-medium text-muted sm:text-[11px]">Paid</p>
              <p className="num mt-0.5 truncate text-xs font-bold text-emerald-600 dark:text-emerald-400 sm:text-sm">
                {formatLkrPrice(details.lastMonthPaid)}
              </p>
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-medium text-muted sm:text-[11px]">Pending</p>
              <p className="num mt-0.5 truncate text-xs font-bold text-orange-600 dark:text-orange-400 sm:text-sm">
                {formatLkrPrice(prevPending)}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 2. Current Month Payment Card */}
      <div className="rounded-2xl border border-line bg-surface p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
              <Calendar className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-bold text-ink">{formatMonthLabel(details.paymentMonth)}</p>
              <p className="text-[11px] font-medium text-muted">Current Month</p>
            </div>
          </div>
          <StatusPill status={details.currentMonthStatus} />
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-surface-2/60 p-2.5 text-center sm:p-3">
          <div className="min-w-0">
            <p className="text-[10px] font-medium text-muted sm:text-[11px]">Total monthly fees</p>
            <p className="num mt-0.5 truncate text-xs font-bold text-ink sm:text-sm">
              {formatLkrPrice(details.currentMonthFee)}
            </p>
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-medium text-muted sm:text-[11px]">Paid</p>
            <p className="num mt-0.5 truncate text-xs font-bold text-emerald-600 dark:text-emerald-400 sm:text-sm">
              {formatLkrPrice(details.currentMonthPaid)}
            </p>
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-medium text-muted sm:text-[11px]">Pending</p>
            <p
              className={cn(
                "num mt-0.5 truncate text-xs font-bold sm:text-sm",
                currPending > 0
                  ? "text-orange-600 dark:text-orange-400"
                  : "text-emerald-600 dark:text-emerald-400",
              )}
            >
              {formatLkrPrice(currPending)}
            </p>
          </div>
        </div>

        <div className="mt-3 space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-medium text-muted">Payment progress</span>
            <span className="num font-bold text-blue-600 dark:text-blue-400">
              {details.currentMonthPercent}% paid
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-2">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${Math.min(100, Math.max(0, details.currentMonthPercent))}%` }}
              transition={{ duration: 0.7, ease: "easeOut" }}
              className="h-full rounded-full bg-blue-600 dark:bg-blue-500"
            />
          </div>
        </div>
      </div>

      {/* 3. Total Outstanding Balance */}
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4",
          totalOutstanding > 0
            ? "border-orange-300 bg-orange-50/70 dark:border-orange-500/40 dark:bg-orange-500/10"
            : "border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/30 dark:bg-emerald-500/10",
        )}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={cn(
              "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
              totalOutstanding > 0
                ? "bg-orange-100 text-orange-600 dark:bg-orange-500/20 dark:text-orange-300"
                : "bg-emerald-100 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300",
            )}
          >
            <Wallet className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wider text-ink">
              Total Outstanding Balance
            </p>
            <p className="num text-[11px] text-muted">
              {prevPending > 0
                ? `${formatLkrPrice(prevPending)} (prev) + ${formatLkrPrice(currPending)} (curr)`
                : currPending > 0
                  ? `${formatMonthLabel(details.paymentMonth, "short")} pending balance`
                  : "All current month fees paid"}
            </p>
          </div>
        </div>
        <p
          className={cn(
            "num text-lg font-extrabold sm:text-xl",
            totalOutstanding > 0
              ? "text-orange-600 dark:text-orange-400"
              : "text-emerald-600 dark:text-emerald-400",
          )}
        >
          {formatLkrPrice(totalOutstanding)}
        </p>
      </div>
    </div>
  );
}
