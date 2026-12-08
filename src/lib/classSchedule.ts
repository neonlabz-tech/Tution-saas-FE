import type { FieldErrors, UseFormSetError } from "react-hook-form";
import { z } from "zod";
import { listModules } from "@/api/modules";
import { createNotification } from "@/api/notifications";
import { createOnlineClass, updateOnlineClass } from "@/api/onlineClasses";
import { applyApiValidationErrors, teachersApi, type TeacherListItem } from "@/lib/api";
import { todayISO, toLocalDT } from "@/lib/utils";
import type {
  ClassType,
  CreateOnlineClassDto,
  ModuleListItem,
  OnlineClassItem,
  UpdateOnlineClassDto,
} from "@/types";

/** Validation schema for scheduling or editing a class session. */
export const classFormSchema = z
  .object({
    title: z.string().trim().min(3, "Enter a class title"),
    classType: z.enum(["online", "physical"]),
    moduleId: z.string().min(1, "Select a module"),
    teacherId: z.string().min(1, "Select a teacher"),
    batch: z.string().min(1, "Select a batch"),
    date: z.string().min(1, "Required"),
    startTime: z.string().min(1, "Required"),
    endTime: z.string().min(1, "Required"),
    link: z.string(),
    hall: z.string(),
    description: z.string(),
    status: z.enum(["scheduled", "completed", "cancelled"]),
  })
  .refine((v) => v.endTime > v.startTime, { path: ["endTime"], message: "End must be after start" })
  .superRefine((v, ctx) => {
    if (v.classType === "online") {
      const trimmed = v.link.trim();
      if (trimmed) {
        try {
          new URL(trimmed);
        } catch {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["link"],
            message: "Enter a valid URL (e.g. https://meet.google.com/...)",
          });
        }
      }
    } else if (v.classType === "physical") {
      if (!v.hall.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["hall"],
          message: "Enter hall or room name",
        });
      }
    }
  });

export type ClassFormValues = z.infer<typeof classFormSchema>;

export interface ClassDraft {
  id?: string;
  date?: string;
  startTime?: string;
  endTime?: string;
}

/** Returns true when a class item represents a physical hall session. */
export function isPhysicalClass(c: Pick<OnlineClassItem, "classType" | "hall" | "link">): boolean {
  return c.classType === "physical" || (Boolean(c.hall) && !c.link);
}

/** Checks whether a meeting URL uses http/https. */
export function isValidClassHref(link?: string | null): boolean {
  return /^https?:\/\/.+/i.test((link || "").trim());
}

/** Computes a future-safe default date/time slot for a new class draft. */
export function getDefaultScheduleSlot(draft: ClassDraft): { date: string; startTime: string; endTime: string } {
  if (draft.date && draft.startTime && draft.endTime) {
    return { date: draft.date, startTime: draft.startTime, endTime: draft.endTime };
  }
  const today = todayISO();
  const defaultDate = draft.date ?? today;
  const nowDT = toLocalDT(new Date());
  if (defaultDate === today && `${today}T18:00` <= nowDT) {
    const startDt = new Date();
    startDt.setMinutes(0, 0, 0);
    startDt.setHours(startDt.getHours() + 1);
    const endDt = new Date(startDt.getTime() + 90 * 60000);
    if (toLocalDT(endDt).slice(0, 10) !== toLocalDT(startDt).slice(0, 10)) {
      const tomorrow = toLocalDT(new Date(Date.now() + 86_400_000)).slice(0, 10);
      return { date: tomorrow, startTime: "09:00", endTime: "10:30" };
    }
    return {
      date: toLocalDT(startDt).slice(0, 10),
      startTime: toLocalDT(startDt).slice(11, 16),
      endTime: toLocalDT(endDt).slice(11, 16),
    };
  }
  return {
    date: defaultDate,
    startTime: draft.startTime ?? "18:00",
    endTime: draft.endTime ?? "19:30",
  };
}

/** Maps an existing class record or draft into react-hook-form default values. */
export function toClassFormValues(item: OnlineClassItem | null, draft: ClassDraft): ClassFormValues {
  if (item) {
    const classType: ClassType = item.classType ?? (item.hall && !item.link ? "physical" : "online");
    return {
      title: item.title ?? "",
      classType,
      moduleId: item.moduleId ?? "",
      teacherId: item.teacherId ?? "",
      batch: item.batch ?? "",
      date: item.start.slice(0, 10),
      startTime: item.start.slice(11, 16),
      endTime: item.end.slice(11, 16),
      link: item.link ?? "",
      hall: item.hall ?? "",
      description: item.description ?? "",
      status: item.status ?? "scheduled",
    };
  }
  const slot = getDefaultScheduleSlot(draft);
  return {
    title: "",
    classType: "online",
    moduleId: "",
    teacherId: "",
    batch: "",
    date: slot.date,
    startTime: slot.startTime,
    endTime: slot.endTime,
    link: "",
    hall: "",
    description: "",
    status: "scheduled",
  };
}

/** Computes untouched field defaults when a user selects a module in create mode. */
export function getModuleAutofillPatch(
  modules: ModuleListItem[],
  moduleId: string,
  dirtyFields: Partial<Record<keyof ClassFormValues, boolean>>,
): Partial<Pick<ClassFormValues, "teacherId" | "batch" | "title">> {
  const m = modules.find((x) => x.id === moduleId);
  if (!m) return {};
  const patch: Partial<Pick<ClassFormValues, "teacherId" | "batch" | "title">> = {};
  if (m.teacherId && !dirtyFields.teacherId) patch.teacherId = m.teacherId;
  if (!dirtyFields.batch && m.batches.length > 0) patch.batch = m.batches[0];
  if (!dirtyFields.title) patch.title = `${m.name}: Live Session`;
  return patch;
}

/** Validates that a newly chosen or modified schedule date/time is not in the past. */
export function validateClassScheduleSlot(
  values: Pick<ClassFormValues, "date" | "startTime" | "endTime">,
  item: OnlineClassItem | null,
): { field: "date" | "startTime"; message: string } | null {
  const start = `${values.date}T${values.startTime}`;
  const end = `${values.date}T${values.endTime}`;
  const timeChanged = !item || start !== item.start || end !== item.end;
  if (!timeChanged) return null;

  if (values.date < todayISO()) {
    return { field: "date", message: "Cannot schedule a class on a past date" };
  }
  if (start < toLocalDT(new Date())) {
    return { field: "startTime", message: "Cannot schedule a class in the past time" };
  }
  return null;
}

/** Checks whether an existing class has already completed or passed its end timestamp. */
export function isFinishedClass(item: Pick<OnlineClassItem, "status" | "end">): boolean {
  return item.status === "completed" || item.end < toLocalDT(new Date());
}

/** Loads module options for the class scheduling modal. */
export async function fetchClassFormModules(signal?: AbortSignal): Promise<ModuleListItem[]> {
  return listModules({}, signal);
}

/** Loads teacher options for the class scheduling modal. */
export async function fetchClassFormTeachers(): Promise<TeacherListItem[]> {
  const res = await teachersApi.list();
  return res.data ?? [];
}

/** Creates or updates a class session and dispatches non-blocking schedule notifications. */
export async function saveClassSchedule(
  values: ClassFormValues,
  item: OnlineClassItem | null,
  actorId?: string,
): Promise<{ saved: OnlineClassItem; isUpdate: boolean }> {
  const start = `${values.date}T${values.startTime}`;
  const end = `${values.date}T${values.endTime}`;
  const desc = values.description.trim();
  const basePayload = {
    title: values.title.trim(),
    classType: values.classType,
    moduleId: values.moduleId,
    teacherId: values.teacherId,
    batch: values.batch.trim(),
    start,
    end,
    link: values.classType === "online" ? values.link.trim() : undefined,
    hall: values.classType === "physical" ? values.hall.trim() : undefined,
    status: values.status,
  };

  if (item) {
    const payload: UpdateOnlineClassDto = { ...basePayload, description: desc };
    const saved = await updateOnlineClass(item.id, payload);
    const hallInfo = values.classType === "physical" && saved.hall ? ` · ${saved.hall}` : "";

    try {
      await createNotification({
        type: "class",
        title: "Class Schedule Updated",
        subtitle: `${saved.title} updated for ${values.date} at ${values.startTime} (${saved.batch}${hallInfo}).`,
        link: "/dashboard/classes",
        targetRoles: ["teacher", "student"],
        targetBatch: saved.batch,
        targetUserIds: [saved.teacherId],
        actorId,
        metadata: { classId: saved.id },
      });
    } catch {
      // non-blocking
    }

    return { saved, isUpdate: true };
  }

  const payload: CreateOnlineClassDto = {
    ...basePayload,
    ...(desc ? { description: desc } : {}),
  };
  const saved = await createOnlineClass(payload);
  const hallInfo = values.classType === "physical" && saved.hall ? ` · ${saved.hall}` : "";

  try {
    await createNotification({
      type: "class",
      title: "New Class Scheduled",
      subtitle: `${saved.title} has been scheduled for ${values.date} at ${values.startTime} (${saved.batch}${hallInfo}).`,
      link: "/dashboard/classes",
      targetRoles: ["teacher"],
      targetUserIds: [saved.teacherId],
      actorId,
      metadata: { classId: saved.id, moduleId: saved.moduleId, batch: saved.batch },
    });

    await createNotification({
      type: "class",
      title: "New Class Added to Your Schedule",
      subtitle: `${saved.title} on ${values.date} at ${values.startTime}. Tap to view details.`,
      link: "/dashboard/classes",
      targetRoles: ["student"],
      targetBatch: saved.batch,
      actorId,
      metadata: { classId: saved.id, batch: saved.batch },
    });
  } catch {
    // non-blocking
  }

  return { saved, isUpdate: false };
}

/** Maps backend validation errors onto react-hook-form fields and extracts the error message. */
export function mapClassFormApiErrors(
  err: unknown,
  setError: UseFormSetError<ClassFormValues>,
): { mapped: boolean; message: string } {
  const mapped = applyApiValidationErrors(err, setError);
  const msg = err instanceof Error ? err.message : "Failed to save class";
  return {
    mapped,
    message: mapped ? `Please check the highlighted fields: ${msg}` : msg,
  };
}

/** Scrolls to and focuses the first invalid form field, returning its validation message if present. */
export function focusFirstFormError(fieldErrors: FieldErrors<ClassFormValues>): string | undefined {
  const firstKey = Object.keys(fieldErrors)[0];
  if (firstKey) {
    const el = document.querySelector(`[name="${firstKey}"]`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      if ("focus" in el && typeof (el as HTMLElement).focus === "function") {
        (el as HTMLElement).focus();
      }
    }
  }
  const first = Object.values(fieldErrors)[0];
  return first?.message;
}
