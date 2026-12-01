import { request } from "@/lib/api";
import { buildQuery } from "@/lib/utils";
import type { SalaryPayment, SalaryStatus } from "@/types/teacher";

export interface TeacherPaymentItem extends SalaryPayment {
  teacherName?: string;
  receiptNo?: string;
  notes?: string;
}

export interface TeacherPaymentQueryParams {
  teacherId?: string;
  period?: string;
  year?: string;
  status?: SalaryStatus | "all";
}

export interface CreateTeacherPaymentDto {
  teacherId: string;
  period: string; // YYYY-MM
  baseSalary: number;
  allowances?: number;
  deductions?: number;
  netAmount?: number;
  paymentMethod: string;
  paymentDate?: string | null;
  referenceNo?: string;
  status: SalaryStatus;
  notes?: string;
  logAsExpense?: boolean;
}

export type UpdateTeacherPaymentDto = Partial<CreateTeacherPaymentDto>;

export interface TeacherPaymentsSummary {
  totalPaid: number;
  monthlyAverage: number;
  pending: number;
}

export interface TeacherPaymentsMeResponse {
  items: TeacherPaymentItem[];
  summary: TeacherPaymentsSummary;
}

function toNum(v: unknown, fallback = 0): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function normalizeTeacherPayment(raw: any): TeacherPaymentItem {
  const basic = toNum(raw?.basic ?? raw?.baseSalary ?? raw?.classFee, 0);
  const allowances = toNum(raw?.allowances ?? raw?.bonus, 0);
  const deductions = toNum(raw?.deductions, 0);
  const net = toNum(raw?.net ?? raw?.netAmount, Math.max(0, basic + allowances - deductions));
  const teacherObj = raw?.teacher && typeof raw.teacher === "object" ? raw.teacher : null;
  const teacherId = String(raw?.teacherId ?? teacherObj?.id ?? teacherObj?._id ?? "");
  const teacherName = raw?.teacherName ?? teacherObj?.fullName ?? undefined;
  const notes = raw?.notes ?? raw?.description ?? "";
  const reference = String(raw?.reference ?? raw?.referenceNo ?? raw?.receiptNo ?? "");
  const receiptNo = raw?.receiptNo ? String(raw.receiptNo) : undefined;
  const status: SalaryStatus = raw?.status === "paid" ? "paid" : "pending";
  const paymentDate = raw?.paymentDate ? String(raw.paymentDate).slice(0, 10) : null;

  return {
    id: String(raw?.id ?? raw?._id ?? ""),
    teacherId,
    teacherName: teacherName ? String(teacherName) : undefined,
    period: String(raw?.period ?? ""),
    basic,
    allowances,
    deductions,
    net,
    status,
    paymentDate,
    reference,
    receiptNo,
    method: String(raw?.method ?? raw?.paymentMethod ?? "Bank Transfer"),
    description: String(notes || `Salary for ${raw?.period ?? ""}`),
    notes: notes ? String(notes) : undefined,
  };
}

export async function listTeacherPayments(
  params: TeacherPaymentQueryParams = {},
  signal?: AbortSignal,
): Promise<TeacherPaymentItem[]> {
  const qs = buildQuery({
    teacherId: params.teacherId && params.teacherId !== "all" ? params.teacherId : undefined,
    period: params.period,
    year: params.year && params.year !== "all" ? params.year : undefined,
    status: params.status && params.status !== "all" ? params.status : undefined,
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const res = await request<any>(`/teacher-payments${qs}`, { signal });
  const rawItems = Array.isArray(res) ? res : Array.isArray(res?.items) ? res.items : Array.isArray(res?.data) ? res.data : [];
  return rawItems.map(normalizeTeacherPayment);
}

export async function createTeacherPayment(
  payload: CreateTeacherPaymentDto,
): Promise<TeacherPaymentItem> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const res = await request<any>("/teacher-payments", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return normalizeTeacherPayment(res?.payment ?? res?.data ?? res);
}

export async function updateTeacherPayment(
  id: string,
  payload: UpdateTeacherPaymentDto,
): Promise<TeacherPaymentItem> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const res = await request<any>(`/teacher-payments/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
  return normalizeTeacherPayment(res?.payment ?? res?.data ?? res);
}

export async function deleteTeacherPayment(
  id: string,
): Promise<{ deleted: boolean; id: string }> {
  return request<{ deleted: boolean; id: string }>(`/teacher-payments/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function getMyTeacherPayments(
  params: { year?: string } = {},
  signal?: AbortSignal,
): Promise<TeacherPaymentsMeResponse> {
  const qs = buildQuery({ year: params.year && params.year !== "all" ? params.year : undefined });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const res = await request<any>(`/teacher-payments/me${qs}`, { signal });
  const rawItems = Array.isArray(res)
    ? res
    : Array.isArray(res?.items)
      ? res.items
      : Array.isArray(res?.data)
        ? res.data
        : [];
  const items: TeacherPaymentItem[] = rawItems.map(normalizeTeacherPayment);
  const paid = items.filter((p) => p.status === "paid");
  const totalPaidFromItems = paid.reduce((s, p) => s + p.net, 0);
  const pendingFromItems = items.filter((p) => p.status === "pending").reduce((s, p) => s + p.net, 0);

  return {
    items,
    summary: {
      totalPaid: toNum(res?.summary?.totalPaid, totalPaidFromItems),
      monthlyAverage: toNum(
        res?.summary?.monthlyAverage,
        paid.length ? totalPaidFromItems / paid.length : 0,
      ),
      pending: toNum(res?.summary?.pending, pendingFromItems),
    },
  };
}

export async function getMyTeacherPaymentById(
  id: string,
  signal?: AbortSignal,
): Promise<TeacherPaymentItem> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const res = await request<any>(`/teacher-payments/me/${encodeURIComponent(id)}`, { signal });
  return normalizeTeacherPayment(res?.payment ?? res?.data ?? res);
}
