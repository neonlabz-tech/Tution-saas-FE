import { formatLkrPrice } from "@/lib/formatPrice";
import {
  formatDate,
  formatTime,
  formatDateTime,
  formatRelativeTime,
  formatShortDate,
  DateDisplay,
  ShortDateDisplay,
  TimeDisplay,
  DateTimeDisplay,
  RelativeTimeDisplay,
} from "@/lib/dateTime";

export {
  formatLkrPrice,
  formatDate,
  formatTime,
  formatDateTime,
  formatRelativeTime,
  formatShortDate,
  DateDisplay,
  ShortDateDisplay,
  TimeDisplay,
  DateTimeDisplay,
  RelativeTimeDisplay,
};

export { cn } from "@/utils/cn";

export const pad = (n: number) => String(n).padStart(2, "0");

/** Local YYYY-MM-DD */
export function toISO(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
/** Local YYYY-MM-DDTHH:mm */
export function toLocalDT(d: Date): string {
  return `${toISO(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function parseISO(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}
export const todayISO = () => toISO(new Date());
export function addDays(d: Date | string, n: number): Date {
  const x = typeof d === "string" ? parseISO(d) : new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}
export function diffDays(a: string, b: string): number {
  return Math.round((parseISO(b).getTime() - parseISO(a).getTime()) / 86400000);
}
export function startOfWeek(iso: string): string {
  const d = parseISO(iso);
  const dow = (d.getDay() + 6) % 7; // Monday = 0
  return toISO(addDays(d, -dow));
}

export function toDateInput(iso?: string | null): string {
  return iso ? iso.slice(0, 10) : "";
}

export function fmtDate(iso: string, withYear = true): string {
  if (!iso) return "—";
  return withYear ? formatShortDate(iso) : formatShortDate(iso).replace(/, \d{4}$/, "");
}

export function fmtDateTime(iso?: string | null): string {
  if (!iso) return "—";
  return formatDateTime(iso);
}

/** Formats date & time strictly as DD/Jan/YYYY, hh:mm A (e.g. 23/Nov/2026, 01:36 PM) */
export function fmtNotificationDateTime(iso?: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);

  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const day = String(date.getDate()).padStart(2, "0");
  const month = months[date.getMonth()];
  const year = date.getFullYear();

  let hours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, "0");
  const ampm = hours >= 12 ? "PM" : "AM";
  hours = hours % 12;
  hours = hours ? hours : 12;
  const formattedHours = String(hours).padStart(2, "0");

  return `${day}/${month}/${year}, ${formattedHours}:${minutes} ${ampm}`;
}

export function buildQuery(
  params: Record<string, string | number | boolean | undefined | null>,
): string {
  const qs = new URLSearchParams();
  for (const [key, val] of Object.entries(params)) {
    if (val === undefined || val === null || val === "" || val === "all") continue;
    qs.set(key, String(val));
  }
  const str = qs.toString();
  return str ? `?${str}` : "";
}
export function fmtTime(dt: string): string {
  return formatTime(dt);
}
export function fmtLKR(n: number): string {
  return formatLkrPrice(n);
}
export function fmtCompact(n: number): string {
  const a = Math.abs(n);
  if (a >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (a >= 1_000) return `${Math.round(n / 1_000)}K`;
  return String(Math.round(n));
}

export function initials(name: string): string {
  return name
    .replace(/^(Dr|Mr|Ms|Mrs|Prof)\.?\s+/i, "")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

/** Random temporary password from a CSPRNG (ambiguous characters omitted). */
export function randomTempPassword(prefix: string, length = 10): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return `${prefix}@${Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("")}`;
}

export const uid = (prefix: string) => `${prefix}_${Math.random().toString(36).slice(2, 9)}`;

/** Locally generated opaque reference for QR codes. It carries no personal data. */
export function makeRef(): string {
  const bytes = new Uint8Array(10);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 16);
}
export const QR_PREFIX = "EDUFLOW:";
export const qrPayload = (ref: string) => `${QR_PREFIX}${ref}`;
export const parseQrPayload = (text: string) =>
  text.trim().startsWith(QR_PREFIX) ? text.trim().slice(QR_PREFIX.length) : text.trim();

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getNoticeExpiryDate(notice: {
  expiryDate: string;
  expiryTime?: string;
  expiresAt?: string;
}): Date {
  if (notice.expiresAt) {
    const parsed = new Date(notice.expiresAt);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  const datePart = (notice.expiryDate || "").slice(0, 10);
  const [y, m, d] = datePart.split("-").map(Number);
  const timePart = notice.expiryTime && /^\d{2}:\d{2}$/.test(notice.expiryTime) ? notice.expiryTime : "23:59";
  const [hh, mm] = timePart.split(":").map(Number);
  return new Date(y || 1970, (m || 1) - 1, d || 1, hh ?? 23, mm ?? 59, 59, 999);
}

export function isNoticeExpired(
  notice: { expiryDate: string; expiryTime?: string; expiresAt?: string },
  now = new Date(),
): boolean {
  return now.getTime() >= getNoticeExpiryDate(notice).getTime();
}

export interface NotificationExcelAttachment {
  noticeId: string;
  fileName: string;
  size?: number;
}

const EXCEL_NOTICE_EXT_RE = /\.(xlsx?|csv)$/i;

export function getExcelNoticeAttachment(item: {
  type?: string;
  metadata?: Record<string, unknown>;
}): NotificationExcelAttachment | null {
  if (item.type !== "notice" || !item.metadata) return null;
  const noticeId = typeof item.metadata.noticeId === "string" ? item.metadata.noticeId : null;
  const att = item.metadata.attachment as { fileName?: unknown; size?: unknown } | null | undefined;
  if (!noticeId || !att || typeof att.fileName !== "string") return null;
  if (!EXCEL_NOTICE_EXT_RE.test(att.fileName)) return null;
  return {
    noticeId,
    fileName: att.fileName,
    size: typeof att.size === "number" ? att.size : undefined,
  };
}

export async function downloadBlobResponse(res: Response, fallbackFileName: string): Promise<void> {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const disposition = res.headers.get("content-disposition") ?? "";
  const utf8Match = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  const plainMatch = disposition.match(/filename="?([^";]+)"?/i);
  const fileName = utf8Match?.[1]
    ? decodeURIComponent(utf8Match[1])
    : (plainMatch?.[1] ?? fallbackFileName);

  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = objectUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export async function triggerPresignedFileDownload(url: string, fileName: string): Promise<void> {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  try {
    const res = await fetch(url);
    if (res.ok) {
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objectUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      return;
    }
  } catch {
    /* Fall back to hidden iframe when cross-origin storage blocks fetch CORS */
  }

  const iframe = document.createElement("iframe");
  iframe.style.display = "none";
  iframe.setAttribute("aria-hidden", "true");
  iframe.src = url;
  document.body.appendChild(iframe);
  window.setTimeout(() => iframe.remove(), 60_000);
}

export function downloadDataUrl(url: string, filename: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export interface MonthlyPaymentDetails {
  paymentMonth: string;
  currentMonthFee: number;
  currentMonthPaid: number;
  currentMonthPending: number;
  currentMonthPercent: number;
  currentMonthStatus: "paid" | "partial" | "pending";
  lastMonth: string;
  previousMonthFee: number;
  lastMonthPaid: number;
  lastMonthPending: number;
  previousMonthStatus: "paid" | "pending";
  enrolledLastMonth: boolean;
  totalOutstanding: number;
}

export function getMonthBounds(referenceDate: string) {
  const safeDate = /^\d{4}-\d{2}-\d{2}/.test(referenceDate) ? referenceDate.slice(0, 10) : todayISO();
  const [year, month] = safeDate.split("-").map(Number);
  const lastMonthDate = new Date(Date.UTC(year, month - 2, 1));
  return {
    paymentMonth: safeDate.slice(0, 7),
    lastMonth: lastMonthDate.toISOString().slice(0, 7),
  };
}

export function formatMonthLabel(monthKey: string, style: "long" | "short" = "long") {
  const [year, month] = monthKey.split("-").map(Number);
  if (!year || !month) return monthKey;
  return new Intl.DateTimeFormat("en-US", {
    month: style,
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 1)));
}

export function computeMonthlyPaymentDetails(
  feeTotal: number,
  payments: { type?: string; category?: string; amount: number; date: string }[] | undefined,
  enrollmentDate: string | undefined,
  referenceDate = todayISO(),
): MonthlyPaymentDetails {
  const { paymentMonth, lastMonth } = getMonthBounds(referenceDate);
  const tuitionPayments = (payments ?? []).filter(
    (tx) => (!tx.type || tx.type === "income") && (!tx.category || tx.category === "Tuition fees"),
  );

  const enrolledLastMonth = !enrollmentDate || enrollmentDate.slice(0, 7) <= lastMonth;
  const previousMonthFee = enrolledLastMonth ? feeTotal : 0;
  const lastMonthPaid = tuitionPayments
    .filter((tx) => tx.date.startsWith(lastMonth))
    .reduce((sum, tx) => sum + tx.amount, 0);
  const lastMonthPending = Math.max(0, previousMonthFee - lastMonthPaid);
  const previousMonthStatus: "paid" | "pending" = lastMonthPending === 0 ? "paid" : "pending";

  const currentMonthFee = feeTotal;
  const currentMonthPaid = tuitionPayments
    .filter((tx) => tx.date.startsWith(paymentMonth))
    .reduce((sum, tx) => sum + tx.amount, 0);
  const currentMonthPending = Math.max(0, currentMonthFee - currentMonthPaid);
  const currentMonthPercent =
    currentMonthFee > 0 ? Math.min(100, Math.round((currentMonthPaid / currentMonthFee) * 100)) : 100;
  const currentMonthStatus: "paid" | "partial" | "pending" =
    currentMonthPending === 0 ? "paid" : currentMonthPaid > 0 ? "partial" : "pending";

  return {
    paymentMonth,
    currentMonthFee,
    currentMonthPaid,
    currentMonthPending,
    currentMonthPercent,
    currentMonthStatus,
    lastMonth,
    previousMonthFee,
    lastMonthPaid,
    lastMonthPending,
    previousMonthStatus,
    enrolledLastMonth,
    totalOutstanding: lastMonthPending + currentMonthPending,
  };
}

/** Audio & haptic feedback for QR scanning events */
export function playScanFeedback(type: "success" | "warning" | "error"): void {
  if (typeof window !== "undefined") {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);

        if (type === "success") {
          osc.type = "sine";
          osc.frequency.setValueAtTime(880, ctx.currentTime);
          osc.frequency.exponentialRampToValueAtTime(1760, ctx.currentTime + 0.1);
          gain.gain.setValueAtTime(0.15, ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.12);
          osc.start();
          osc.stop(ctx.currentTime + 0.13);
        } else if (type === "warning") {
          osc.type = "triangle";
          osc.frequency.setValueAtTime(520, ctx.currentTime);
          osc.frequency.setValueAtTime(440, ctx.currentTime + 0.08);
          gain.gain.setValueAtTime(0.2, ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.2);
          osc.start();
          osc.stop(ctx.currentTime + 0.22);
        } else {
          osc.type = "sawtooth";
          osc.frequency.setValueAtTime(220, ctx.currentTime);
          gain.gain.setValueAtTime(0.25, ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.25);
          osc.start();
          osc.stop(ctx.currentTime + 0.27);
        }
      }
    } catch {
      /* ignore audio error */
    }

    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      try {
        if (type === "success") navigator.vibrate(80);
        else if (type === "warning") navigator.vibrate([100, 50, 100]);
        else navigator.vibrate([200, 100, 200]);
      } catch {
        /* ignore vibrate error */
      }
    }
  }
}
