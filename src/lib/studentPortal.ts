// Assembles the Student Portal view exclusively from the student-scoped backend endpoint (`GET /student-auth/portal`)
// and live student resources (`GET /resources`).
import { describePattern } from "@/data/mock/student";
import { listResources } from "@/api/resources";
import { studentRequest } from "@/lib/studentApi";
import type {
  Assignment,
  ClassRecording,
  DuePayment,
  PhysicalClass,
  StudentAccount,
  StudentModule,
  StudentNotificationItem,
  StudentPayment,
  StudentPortalData,
  StudyMaterial,
} from "@/types/student";
import type {
  Module,
  Notice,
  OnlineClass,
  Student,
  StudentAttendanceRecord,
  StudentAttendanceSummary,
  Teacher,
} from "@/types";
import { addDays, toISO, toLocalDT, todayISO } from "@/lib/utils";

export const INSTITUTE_NAME =
  import.meta.env.VITE_INSTITUTE_NAME || "Tuition Institute";

interface BackendPortalModule extends Module {
  teacher: Teacher | null;
}

interface BackendPortalResponse {
  linked: boolean;
  instituteName?: string;
  profile: Student | null;
  modules: BackendPortalModule[];
  classes: OnlineClass[];
  notices: Notice[];
  payments: Array<{
    id: string;
    receiptNo: string;
    date: string;
    description: string;
    category: string;
    amount: number;
    method: string;
    status: string;
  }>;
  paymentSummary: {
    totalFees: number;
    paid: number;
    outstanding: number;
  };
  attendanceSummary: StudentAttendanceSummary;
  attendanceRecords: StudentAttendanceRecord[];
  notifications?: StudentNotificationItem[];
}

function emptyPortal(instituteName = INSTITUTE_NAME): StudentPortalData {
  return {
    linked: false,
    profile: null,
    modules: [],
    onlineClasses: [],
    physicalClasses: [],
    notices: [],
    assignments: [],
    materials: [],
    recordings: [],
    payments: [],
    dues: [],
    paymentSummary: { totalFees: 0, paid: 0, outstanding: 0, pendingVerification: 0, overdue: 0 },
    instituteName,
    attendanceSummary: { rate: 0, present: 0, late: 0, absent: 0, excused: 0, total: 0 },
    attendanceRecords: [],
    notifications: [],
  };
}

export async function getLivePortalData(_account: StudentAccount): Promise<StudentPortalData> {
  const portal = await studentRequest<BackendPortalResponse>("/student-auth/portal");
  const liveInstituteName = portal?.instituteName?.trim() || INSTITUTE_NAME;

  if (!portal || !portal.linked || !portal.profile) {
    return emptyPortal(liveInstituteName);
  }

  const today = todayISO();
  const nowDT = toLocalDT(new Date());
  const student = portal.profile;
  const myModules = Array.isArray(portal.modules) ? portal.modules : [];
  const enrolledIds = new Set(myModules.map((m) => m.id));
  const classPool = Array.isArray(portal.classes) ? portal.classes : [];

  const onlineClasses = classPool
    .filter((c) => (c.classType === "online" || !c.classType) && enrolledIds.has(c.moduleId))
    .sort((a, b) => a.start.localeCompare(b.start));

  const physicalClasses: PhysicalClass[] = classPool
    .filter((c) => c.classType === "physical" && enrolledIds.has(c.moduleId))
    .map((c) => ({
      id: c.id,
      moduleId: c.moduleId,
      title: c.title,
      start: c.start,
      end: c.end,
      location: c.hall || (c as { location?: string }).location || "Main Hall",
      status: (c.status as "scheduled" | "completed" | "cancelled") || "scheduled",
    }))
    .sort((a, b) => a.start.localeCompare(b.start));

  const priorityRank: Record<string, number> = { high: 0, medium: 1, low: 2 };
  const notices = (Array.isArray(portal.notices) ? portal.notices : [])
    .filter(
      (n) =>
        n &&
        n.status === "published" &&
        n.publishDate <= today &&
        n.expiryDate >= today &&
        (!n.expiresAt || new Date(n.expiresAt) > new Date()) &&
        Boolean(
          (n as { allBatches?: boolean }).allBatches ||
            !n.batches ||
            n.batches.length === 0 ||
            !student.batch ||
            n.batches.includes(student.batch),
        ),
    )
    .sort((a, b) => (priorityRank[a.priority] ?? 1) - (priorityRank[b.priority] ?? 1) || b.publishDate.localeCompare(a.publishDate));

  // Fetch live student resources (materials + assignments)
  let liveResources: Awaited<ReturnType<typeof listResources>> = [];
  try {
    const fetched = await listResources({ batch: student.batch || undefined }, { asStudent: true });
    liveResources = fetched.filter(
      (r) => enrolledIds.has(r.moduleId) && (!student.batch || !r.batch || r.batch === student.batch),
    );
  } catch {
    liveResources = [];
  }

  const assignments: Assignment[] = liveResources
    .filter((r) => r.category === "assignment")
    .map((r) => {
      const due = r.dueDate || `${toISO(addDays(new Date(), 7))}T23:59`;
      const sub = r.submission;
      const status: Assignment["status"] = sub
        ? "submitted"
        : due < nowDT
          ? "overdue"
          : "pending";
      return {
        id: r.id,
        moduleId: r.moduleId,
        title: r.title,
        description: r.description,
        dueDate: due,
        status,
        fileUrl: r.url || undefined,
        r2Key: r.storageKey || undefined,
        allowLateSubmission: r.allowLateSubmission ?? true,
        ...(sub
          ? {
              submittedAt: sub.submittedAt.slice(0, 16),
              submissionType: sub.submissionType,
              submissionUrl: sub.submissionUrl,
              submissionFileName: sub.fileName,
            }
          : {}),
      };
    });

  const materials: StudyMaterial[] = liveResources
    .filter((r) => r.category === "material")
    .map((r) => ({
      id: r.id,
      moduleId: r.moduleId,
      name: r.title,
      description: r.description,
      fileType: r.kind === "link" ? "link" : (r.fileName?.split(".").pop()?.toLowerCase() ?? "pdf"),
      sizeKb: r.sizeBytes ? Math.max(1, Math.round(r.sizeBytes / 1024)) : 0,
      uploadedAt: r.createdAt.slice(0, 10),
      url: r.url || undefined,
    }));

  const recordings: ClassRecording[] = onlineClasses
    .filter((c) => Boolean((c as { recordingUrl?: string }).recordingUrl))
    .map((c) => {
      const ext = c as { recordingUrl?: string; recordingDuration?: number; duration?: number };
      return {
        id: `rec_${c.id}`,
        moduleId: c.moduleId,
        title: c.title,
        date: c.start.slice(0, 10),
        durationMin: ext.recordingDuration || (ext.duration ? Math.round(ext.duration) : 60),
        videoUrl: ext.recordingUrl!,
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  const modules: StudentModule[] = myModules.map((m) => {
    const online = onlineClasses.filter((c) => c.moduleId === m.id);
    const physical = physicalClasses.filter((c) => c.moduleId === m.id);
    const modAssignments = assignments.filter((a) => a.moduleId === m.id);
    const modMaterials = materials.filter((x) => x.moduleId === m.id);
    const upcoming = [
      ...online.filter((c) => c.status === "scheduled" && c.end >= nowDT).map((c) => ({ kind: "online" as const, start: c.start })),
      ...physical.filter((c) => c.status === "scheduled" && c.end >= nowDT).map((c) => ({ kind: "physical" as const, start: c.start })),
    ].sort((a, b) => a.start.localeCompare(b.start));

    return {
      ...m,
      teacher: m.teacher ?? null,
      physicalSchedule: describePattern(physical.slice(0, 1), physical[0]?.location),
      onlineSchedule: describePattern(online.slice(0, 4)),
      nextSession: upcoming[0] ?? null,
      openAssignments: modAssignments.filter((a) => a.status === "pending" || a.status === "overdue").length,
      totalAssignments: modAssignments.length,
      materialsCount: modMaterials.length,
      recordingsCount: recordings.filter((x) => x.moduleId === m.id).length,
    };
  });

  const payments: StudentPayment[] = (Array.isArray(portal.payments) ? portal.payments : [])
    .map((p) => ({
      id: p.id,
      receiptNo: p.receiptNo || p.id,
      date: p.date ? p.date.slice(0, 10) : today,
      description: p.description || `${p.category || "Tuition fees"}`,
      category: p.category || "Tuition fees",
      amount: Number(p.amount) || 0,
      method: p.method || "Cash",
      status: p.status === "paid" || p.status === "completed" ? ("paid" as const) : ("pending" as const),
    }))
    .sort((a, b) => b.date.localeCompare(a.date));

  const totalFees = Number(portal.paymentSummary?.totalFees ?? 0);
  const paid = Number(portal.paymentSummary?.paid ?? 0);
  const outstanding = Number(portal.paymentSummary?.outstanding ?? Math.max(0, totalFees - paid));
  const pendingVerification = payments
    .filter((p) => p.status === "pending")
    .reduce((sum, p) => sum + p.amount, 0);

  // Derive per-module due breakdown from real fees, real paid balance, and enrollment date (+30 days).
  const baseDate = student.enrollmentDate && /^\d{4}-\d{2}-\d{2}/.test(student.enrollmentDate)
    ? new Date(`${student.enrollmentDate.slice(0, 10)}T00:00`)
    : new Date(`${today}T00:00`);
  const defaultDueDate = toISO(addDays(baseDate, 30));
  const diffDays = Math.round(
    (new Date(`${defaultDueDate}T00:00`).getTime() - new Date(`${today}T00:00`).getTime()) / 86400000,
  );
  const dueStatus: DuePayment["status"] =
    diffDays < 0 ? "overdue" : diffDays <= 7 ? "due-soon" : "upcoming";

  let credit = paid;
  const dues: DuePayment[] = [];
  myModules.forEach((m) => {
    const fee = Number(m.fee) || 0;
    const covered = Math.min(credit, fee);
    credit -= covered;
    const remaining = fee - covered;
    if (remaining <= 0) return;
    dues.push({
      id: `due_${m.id}`,
      moduleId: m.id,
      moduleName: m.name,
      amount: remaining,
      dueDate: defaultDueDate,
      status: dueStatus,
    });
  });

  const overdue = dues
    .filter((x) => x.status === "overdue")
    .reduce((sum, x) => sum + x.amount, 0);

  const att = portal.attendanceSummary ?? { rate: 0, present: 0, late: 0, absent: 0, excused: 0, total: 0 };
  const attendanceSummary: StudentAttendanceSummary = {
    rate: att.rate ?? 0,
    present: att.present ?? 0,
    late: att.late ?? 0,
    absent: att.absent ?? 0,
    excused: att.excused ?? 0,
    total: att.total ?? (att.present ?? 0) + (att.late ?? 0) + (att.absent ?? 0) + (att.excused ?? 0),
  };

  return {
    linked: true,
    profile: student,
    modules,
    onlineClasses,
    physicalClasses,
    notices,
    assignments,
    materials,
    recordings,
    payments,
    dues,
    paymentSummary: {
      totalFees,
      paid,
      outstanding,
      pendingVerification,
      overdue,
    },
    instituteName: liveInstituteName,
    attendanceSummary,
    attendanceRecords: Array.isArray(portal.attendanceRecords) ? portal.attendanceRecords : [],
    notifications: Array.isArray(portal.notifications) ? portal.notifications : [],
  };
}
