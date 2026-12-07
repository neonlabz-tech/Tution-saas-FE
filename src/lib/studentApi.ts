// Student-portal API client — real backend calls via cookie + Bearer token auth.
import type { Module } from "@/types";
import type { StudentAccount, StudentNotificationItem, StudentPortalData } from "@/types/student";
import { getLivePortalData } from "@/lib/studentPortal";

export const PASSWORD_MIN_LENGTH = 8;

export interface AuthResult {
  account: StudentAccount;
}

export interface RegisterPayload {
  fullName: string;
  email: string;
  phone: string;
  dob: string;
  address: string;
  guardianName: string;
  guardianPhone: string;
  batch: string;
  moduleIds: string[];
  password: string;
}

export interface RegistrationOptions {
  batches: Array<{ id: string; name: string; code?: string; year?: string; status?: string }>;
  modules: Module[];
}

export const STUDENT_API_BASE = import.meta.env.VITE_API_BASE_URL
  ? import.meta.env.VITE_API_BASE_URL.replace(/\/+$/, "")
  : `${(import.meta.env.VITE_API_URL ?? import.meta.env.VITE_SERVER_URL ?? "http://localhost:4000").replace(/\/+$/, "")}/api`;

const STUDENT_TOKEN_KEY = "student_session_token";

export function getStudentToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return sessionStorage.getItem(STUDENT_TOKEN_KEY) || localStorage.getItem(STUDENT_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStudentToken(token: string): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(STUDENT_TOKEN_KEY, token);
    localStorage.setItem(STUDENT_TOKEN_KEY, token);
  } catch {}
}

export function clearStudentToken(): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(STUDENT_TOKEN_KEY);
    localStorage.removeItem(STUDENT_TOKEN_KEY);
  } catch {}
}

export function clearStudentStorage(): void {
  clearStudentToken();
  if (typeof window === "undefined") return;
  try {
    for (const store of [localStorage, sessionStorage]) {
      const toRemove: string[] = [];
      for (let i = 0; i < store.length; i++) {
        const k = store.key(i);
        if (
          k &&
          (k.startsWith("student_notif_") ||
            k.startsWith("eduflow-student-") ||
            k === "student_session_token")
        ) {
          toRemove.push(k);
        }
      }
      for (const k of toRemove) {
        store.removeItem(k);
      }
    }
  } catch {
    // ignore
  }
}

interface ApiResponse<T> {
  success?: boolean;
  message?: string | string[];
  data?: T;
}

export async function studentRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const token = getStudentToken();
  const isFormData = typeof FormData !== "undefined" && init?.body instanceof FormData;
  const res = await fetch(`${STUDENT_API_BASE}${url}`, {
    ...init,
    credentials: "include",
    headers: {
      ...(isFormData ? {} : { "Content-Type": "application/json" }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });

  let json: ApiResponse<T> | null = null;
  try {
    json = (await res.json()) as ApiResponse<T>;
  } catch {
    json = null;
  }

  if (!res.ok || (json && json.success === false)) {
    let msg = `Request failed (${res.status})`;
    if (json?.message) {
      msg = Array.isArray(json.message) ? json.message[0] : json.message;
    }
    const err = new Error(msg) as Error & { status: number };
    err.status = res.status;
    throw err;
  }

  if (json && typeof json === "object" && "data" in json && json.data !== undefined) {
    return json.data as T;
  }
  return json as T;
}

export async function downloadStudentNoticeAttachment(
  noticeId: string,
  fallbackFileName = "notice-document.pdf",
): Promise<void> {
  const token = getStudentToken();
  const res = await fetch(`${STUDENT_API_BASE}/notices/${encodeURIComponent(noticeId)}/attachment`, {
    method: "GET",
    credentials: "include",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  if (!res.ok) {
    let message = `Download failed (${res.status})`;
    try {
      const body = (await res.json()) as { message?: string | string[] };
      if (Array.isArray(body.message)) message = body.message.join(", ");
      else if (typeof body.message === "string" && body.message) message = body.message;
    } catch {
      /* ignore non-JSON error */
    }
    const err = new Error(message) as Error & { status: number };
    err.status = res.status;
    throw err;
  }

  const contentType = res.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    const json = (await res.json()) as {
      data?: { url?: string; fileName?: string };
      url?: string;
      fileName?: string;
    };
    const url = json.data?.url ?? json.url;
    const fileName = json.data?.fileName ?? json.fileName ?? fallbackFileName;
    if (!url) throw new Error("Download URL missing in server response");
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.target = "_blank";
    a.rel = "noreferrer";
    document.body.appendChild(a);
    a.click();
    a.remove();
    return;
  }

  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = objectUrl;
  a.download = fallbackFileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export async function uploadStudentAssignmentFile(
  file: File,
  folder = "assignments",
): Promise<{ url: string; key: string; fileName: string; size: number; mimeType: string }> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("folder", folder);
  return studentRequest<{ url: string; key: string; fileName: string; size: number; mimeType: string }>(
    "/storage/upload",
    {
      method: "POST",
      body: formData,
    },
  );
}

export const studentAuthApi = {
  async getRegistrationOptions(): Promise<RegistrationOptions> {
    return studentRequest<RegistrationOptions>("/student-auth/registration-options");
  },

  async checkAccount(email: string): Promise<{ exists: boolean; mustChangePassword: boolean }> {
    try {
      return await studentRequest<{ exists: boolean; mustChangePassword: boolean }>(
        `/student-auth/check-account?email=${encodeURIComponent(email.trim().toLowerCase())}`,
      );
    } catch {
      return { exists: false, mustChangePassword: false };
    }
  },

  async register(p: RegisterPayload): Promise<{ message: string; studentId?: string }> {
    return studentRequest<{ message: string; studentId?: string }>("/student-auth/register", {
      method: "POST",
      body: JSON.stringify({
        fullName: p.fullName.trim(),
        email: p.email.trim().toLowerCase(),
        phone: p.phone.trim(),
        dob: p.dob,
        address: p.address.trim(),
        guardianName: p.guardianName.trim(),
        guardianPhone: p.guardianPhone.trim(),
        batch: p.batch.trim(),
        moduleIds: p.moduleIds,
        password: p.password,
      }),
    });
  },

  async login(email: string, password: string, newPassword?: string): Promise<AuthResult> {
    const res = await studentRequest<{
      accessToken: string;
      user: {
        id: string;
        fullName: string;
        email: string;
        role: string;
        studentId: string | null;
        phone?: string;
        mustChangePassword?: boolean;
      };
    }>("/student-auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: email.trim().toLowerCase(),
        password: password.trim(),
        ...(newPassword?.trim() ? { newPassword: newPassword.trim() } : {}),
      }),
    });

    const user = res?.user;
    if (res?.accessToken) {
      setStudentToken(res.accessToken);
    }
    if (!user) {
      throw new Error("Invalid response from server: user data missing");
    }

    const account: StudentAccount = {
      id: user.id,
      studentId: user.studentId,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone ?? "",
      mustChangePassword: Boolean(user.mustChangePassword),
    };
    return { account };
  },

  async me(): Promise<StudentAccount | null> {
    try {
      const user = await studentRequest<{
        id: string;
        fullName: string;
        email: string;
        role: string;
        studentId: string | null;
        phone?: string;
        mustChangePassword?: boolean;
      }>("/student-auth/me");

      if (!user || !user.id) return null;

      return {
        id: user.id,
        studentId: user.studentId,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone ?? "",
        mustChangePassword: Boolean(user.mustChangePassword),
      };
    } catch {
      return null;
    }
  },

  async getNotifications(): Promise<{ items: StudentNotificationItem[]; unreadCount: number }> {
    return studentRequest<{ items: StudentNotificationItem[]; unreadCount: number }>(
      "/student-auth/notifications",
    );
  },

  async markNotificationRead(id: string): Promise<{ id: string; read: true }> {
    return studentRequest<{ id: string; read: true }>(
      `/student-auth/notifications/${encodeURIComponent(id)}/read`,
      { method: "PATCH" },
    );
  },

  async markAllNotificationsRead(): Promise<{ updatedCount: number }> {
    return studentRequest<{ updatedCount: number }>("/student-auth/notifications/read-all", {
      method: "PATCH",
    });
  },

  async changePassword(newPassword: string, currentPassword?: string): Promise<{ message: string }> {
    return studentRequest<{ message: string }>("/student-auth/change-password", {
      method: "PATCH",
      body: JSON.stringify({ newPassword, currentPassword }),
    });
  },

  async logout(): Promise<void> {
    try {
      await studentRequest<unknown>("/student-auth/logout", { method: "POST" });
    } catch {
      /* ignore */
    } finally {
      clearStudentToken();
    }
  },

  async forgotPassword(email: string): Promise<{ message?: string; devResetUrl?: string }> {
    return studentRequest<{ message?: string; devResetUrl?: string }>("/student-auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email: email.trim().toLowerCase() }),
    });
  },

  async validateResetToken(token: string): Promise<boolean> {
    try {
      const res = await studentRequest<{ valid: boolean }>(
        `/student-auth/reset-password/validate?token=${encodeURIComponent(token)}`,
      );
      return Boolean(res.valid);
    } catch {
      return false;
    }
  },

  async resetPassword(token: string, newPassword: string): Promise<void> {
    await studentRequest<unknown>("/student-auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ token, newPassword }),
    });
  },
};

export const studentPortalApi = {
  async getPortal(account: StudentAccount): Promise<StudentPortalData> {
    return getLivePortalData(account);
  },
};
