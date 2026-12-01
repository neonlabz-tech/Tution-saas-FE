import { ApiError, request, storageApi } from "@/lib/api";
import { getStudentToken } from "@/lib/studentApi";
import { buildQuery } from "@/lib/utils";

export type ResourceCategory = "material" | "assignment";
export type ResourceKind = "file" | "link" | "none";

export interface ResourceSubmissionItem {
  id: string;
  assignmentId: string;
  moduleId: string;
  batch: string;
  studentId: string;
  studentName: string;
  submissionType: "file" | "drive";
  submissionUrl: string;
  storageKey?: string;
  fileName?: string;
  submittedAt: string;
  late: boolean;
}

export interface LearningResourceItem {
  id: string;
  category: ResourceCategory;
  moduleId: string;
  batch: string;
  teacherId: string;
  title: string;
  description: string;
  kind: ResourceKind;
  url: string;
  storageKey?: string;
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  dueDate?: string; // YYYY-MM-DDTHH:mm
  allowLateSubmission?: boolean;
  createdAt: string;
  updatedAt?: string;
  submissionCount?: number;
  submission?: ResourceSubmissionItem | null;
}

export interface CreateResourcePayload {
  category: ResourceCategory;
  moduleId: string;
  batch: string;
  teacherId?: string;
  title: string;
  description?: string;
  kind: ResourceKind;
  url?: string;
  storageKey?: string;
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  dueDate?: string;
  allowLateSubmission?: boolean;
}

export type UpdateResourcePayload = Partial<Omit<CreateResourcePayload, "moduleId" | "batch" | "teacherId">>;

export interface SubmitAssignmentPayload {
  submissionType: "file" | "drive";
  submissionUrl: string;
  storageKey?: string;
  fileName?: string;
  studentId?: string;
  studentName?: string;
}

const API_BASE = import.meta.env.VITE_API_BASE_URL
  ? import.meta.env.VITE_API_BASE_URL.replace(/\/+$/, "")
  : `${(import.meta.env.VITE_API_URL ?? import.meta.env.VITE_SERVER_URL ?? "http://localhost:4000").replace(/\/+$/, "")}/api`;

const FALLBACK_RESOURCES_KEY = "eduflow-shared-resources-v1";
const FALLBACK_SUBMISSIONS_KEY = "eduflow-shared-submissions-v1";

function isMissingEndpointError(err: unknown): boolean {
  if (err instanceof ApiError) {
    return err.status === 404 || err.status === 0;
  }
  const status = (err as { status?: number } | null)?.status;
  if (status === 404) return true;
  if (err instanceof TypeError) return true;
  return false;
}

function readLocal<T>(key: string): T[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T[]) : [];
  } catch {
    return [];
  }
}

function writeLocal<T>(key: string, items: T[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch {
    /* ignore quota errors */
  }
}

function normalizeResource(raw: Record<string, unknown>): LearningResourceItem {
  const id = String(raw.id ?? raw._id ?? "");
  const createdAt = String(raw.createdAt ?? raw.uploadedAt ?? new Date().toISOString());
  const rawSub = raw.submission as Record<string, unknown> | null | undefined;
  return {
    id,
    category: raw.category === "assignment" ? "assignment" : "material",
    moduleId: String(raw.moduleId ?? ""),
    batch: String(raw.batch ?? ""),
    teacherId: String(raw.teacherId ?? ""),
    title: String(raw.title ?? ""),
    description: String(raw.description ?? ""),
    kind: raw.kind === "link" ? "link" : raw.kind === "none" ? "none" : "file",
    url: String(raw.url ?? ""),
    storageKey: raw.storageKey ? String(raw.storageKey) : undefined,
    fileName: raw.fileName ? String(raw.fileName) : undefined,
    mimeType: raw.mimeType ? String(raw.mimeType) : undefined,
    sizeBytes: typeof raw.sizeBytes === "number" ? raw.sizeBytes : undefined,
    dueDate: raw.dueDate ? String(raw.dueDate) : undefined,
    allowLateSubmission: raw.allowLateSubmission !== undefined ? Boolean(raw.allowLateSubmission) : true,
    createdAt,
    updatedAt: raw.updatedAt ? String(raw.updatedAt) : undefined,
    submissionCount: typeof raw.submissionCount === "number" ? raw.submissionCount : undefined,
    submission: rawSub ? normalizeSubmission(rawSub) : null,
  };
}

function normalizeSubmission(raw: Record<string, unknown>): ResourceSubmissionItem {
  return {
    id: String(raw.id ?? raw._id ?? ""),
    assignmentId: String(raw.assignmentId ?? ""),
    moduleId: String(raw.moduleId ?? ""),
    batch: String(raw.batch ?? ""),
    studentId: String(raw.studentId ?? ""),
    studentName: String(raw.studentName ?? ""),
    submissionType: raw.submissionType === "file" ? "file" : "drive",
    submissionUrl: String(raw.submissionUrl ?? ""),
    storageKey: raw.storageKey ? String(raw.storageKey) : undefined,
    fileName: raw.fileName ? String(raw.fileName) : undefined,
    submittedAt: String(raw.submittedAt ?? raw.createdAt ?? new Date().toISOString()),
    late: Boolean(raw.late),
  };
}

async function studentRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getStudentToken();
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });
  let json: { success?: boolean; message?: string | string[]; data?: T } | null = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  if (!res.ok || (json && json.success === false)) {
    const msg = Array.isArray(json?.message) ? json?.message[0] : (json?.message ?? `Request failed (${res.status})`);
    const err = new Error(msg) as Error & { status: number };
    err.status = res.status;
    throw err;
  }
  if (json && typeof json === "object" && "data" in json && json.data !== undefined) {
    return json.data as T;
  }
  return json as T;
}

export async function uploadResourceFileToR2(
  file: File,
  category: ResourceCategory,
  moduleId: string,
  batch: string,
): Promise<{ url: string; key: string; mimeType: string; sizeBytes: number; fileName: string }> {
  const safeBatch = batch.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "general";
  const folder = `${category === "assignment" ? "assignments" : "study-materials"}/${moduleId}/${safeBatch}`;
  const up = await storageApi.upload(file, folder);
  return {
    url: up.url,
    key: up.key,
    mimeType: file.type || up.mimeType || "application/octet-stream",
    sizeBytes: file.size || up.size || 0,
    fileName: file.name,
  };
}

export async function listResources(
  params: { moduleId?: string; batch?: string; category?: ResourceCategory } = {},
  options: { signal?: AbortSignal; asStudent?: boolean } = {},
): Promise<LearningResourceItem[]> {
  const qs = buildQuery({
    moduleId: params.moduleId || undefined,
    batch: params.batch || undefined,
    category: params.category || undefined,
  });
  try {
    const res = options.asStudent
      ? await studentRequest<unknown>(`/resources${qs}`, { signal: options.signal })
      : await request<unknown>(`/resources${qs}`, { signal: options.signal });
    const list = Array.isArray(res) ? res : ((res as { items?: unknown[] })?.items ?? []);
    return list.map((item) => normalizeResource(item as Record<string, unknown>));
  } catch (err) {
    if (!isMissingEndpointError(err)) throw err;
    const all = readLocal<LearningResourceItem>(FALLBACK_RESOURCES_KEY);
    const subs = readLocal<ResourceSubmissionItem>(FALLBACK_SUBMISSIONS_KEY);
    return all
      .filter((r) => {
        if (params.moduleId && r.moduleId !== params.moduleId) return false;
        if (params.batch && r.batch !== params.batch) return false;
        if (params.category && r.category !== params.category) return false;
        return true;
      })
      .map((r) => ({
        ...r,
        submissionCount: subs.filter((s) => s.assignmentId === r.id).length,
      }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
}

export async function createResource(payload: CreateResourcePayload): Promise<LearningResourceItem> {
  try {
    const res = await request<Record<string, unknown>>("/resources", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    return normalizeResource(res);
  } catch (err) {
    if (!isMissingEndpointError(err)) throw err;
    const created: LearningResourceItem = {
      id: `res_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      category: payload.category,
      moduleId: payload.moduleId,
      batch: payload.batch,
      teacherId: payload.teacherId ?? "",
      title: payload.title.trim(),
      description: (payload.description ?? "").trim(),
      kind: payload.kind,
      url: payload.url ?? "",
      storageKey: payload.storageKey,
      fileName: payload.fileName,
      mimeType: payload.mimeType,
      sizeBytes: payload.sizeBytes,
      dueDate: payload.category === "assignment" ? payload.dueDate : undefined,
      allowLateSubmission: payload.category === "assignment" ? (payload.allowLateSubmission ?? true) : true,
      createdAt: new Date().toISOString(),
      submissionCount: 0,
    };
    const all = readLocal<LearningResourceItem>(FALLBACK_RESOURCES_KEY);
    writeLocal(FALLBACK_RESOURCES_KEY, [created, ...all]);
    return created;
  }
}

export async function updateResource(id: string, payload: UpdateResourcePayload): Promise<LearningResourceItem> {
  try {
    const res = await request<Record<string, unknown>>(`/resources/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    return normalizeResource(res);
  } catch (err) {
    if (!isMissingEndpointError(err)) throw err;
    const all = readLocal<LearningResourceItem>(FALLBACK_RESOURCES_KEY);
    let updated: LearningResourceItem | null = null;
    const next = all.map((r) => {
      if (r.id !== id) return r;
      const category = payload.category ?? r.category;
      updated = {
        ...r,
        ...payload,
        category,
        dueDate: category === "assignment" ? (payload.dueDate ?? r.dueDate) : undefined,
        updatedAt: new Date().toISOString(),
      };
      return updated;
    });
    if (!updated) throw new Error("Resource not found.");
    writeLocal(FALLBACK_RESOURCES_KEY, next);
    return updated;
  }
}

export async function deleteResource(id: string, storageKey?: string): Promise<void> {
  try {
    await request<unknown>(`/resources/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (storageKey) {
      void storageApi.delete(storageKey).catch(() => undefined);
    }
  } catch (err) {
    if (!isMissingEndpointError(err)) throw err;
    if (storageKey) {
      void storageApi.delete(storageKey).catch(() => undefined);
    }
    const all = readLocal<LearningResourceItem>(FALLBACK_RESOURCES_KEY);
    writeLocal(FALLBACK_RESOURCES_KEY, all.filter((r) => r.id !== id));
    const subs = readLocal<ResourceSubmissionItem>(FALLBACK_SUBMISSIONS_KEY);
    writeLocal(FALLBACK_SUBMISSIONS_KEY, subs.filter((s) => s.assignmentId !== id));
  }
}

export async function listResourceSubmissions(assignmentId: string): Promise<ResourceSubmissionItem[]> {
  try {
    const res = await request<unknown>(`/resources/${encodeURIComponent(assignmentId)}/submissions`);
    const list = Array.isArray(res) ? res : ((res as { items?: unknown[] })?.items ?? []);
    return list.map((s) => normalizeSubmission(s as Record<string, unknown>));
  } catch (err) {
    if (!isMissingEndpointError(err)) throw err;
    const subs = readLocal<ResourceSubmissionItem>(FALLBACK_SUBMISSIONS_KEY);
    return subs
      .filter((s) => s.assignmentId === assignmentId)
      .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  }
}

export async function submitAssignmentResource(
  assignmentId: string,
  payload: SubmitAssignmentPayload,
  meta?: { moduleId: string; batch: string; dueDate?: string },
): Promise<ResourceSubmissionItem> {
  try {
    const res = await studentRequest<Record<string, unknown>>(
      `/resources/${encodeURIComponent(assignmentId)}/submissions`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    );
    return normalizeSubmission(res);
  } catch (err) {
    if (!isMissingEndpointError(err)) throw err;
    const nowIso = new Date().toISOString();
    const isLate = meta?.dueDate ? new Date() > new Date(meta.dueDate) : false;
    const created: ResourceSubmissionItem = {
      id: `sub_${Date.now().toString(36)}`,
      assignmentId,
      moduleId: meta?.moduleId ?? "",
      batch: meta?.batch ?? "",
      studentId: payload.studentId ?? "student",
      studentName: payload.studentName ?? "Student",
      submissionType: payload.submissionType,
      submissionUrl: payload.submissionUrl,
      storageKey: payload.storageKey,
      fileName: payload.fileName,
      submittedAt: nowIso,
      late: isLate,
    };
    const subs = readLocal<ResourceSubmissionItem>(FALLBACK_SUBMISSIONS_KEY);
    const filtered = subs.filter(
      (s) => !(s.assignmentId === assignmentId && s.studentId === created.studentId),
    );
    writeLocal(FALLBACK_SUBMISSIONS_KEY, [created, ...filtered]);
    return created;
  }
}
