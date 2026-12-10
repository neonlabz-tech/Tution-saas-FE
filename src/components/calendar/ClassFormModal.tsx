import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ExternalLink, MapPin, Trash2, Video } from "lucide-react";
import type { ModuleListItem, OnlineClassItem } from "@/types";
import { Modal } from "@/components/ui/overlays";
import { Button, Field, Input, Select, Skeleton, Textarea } from "@/components/ui/primitives";
import { TimePickerInput } from "@/components/ui/TimePickerInput";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/hooks/useAuth";
import type { TeacherListItem } from "@/lib/api";
import {
  classFormSchema,
  fetchClassFormModules,
  fetchClassFormTeachers,
  focusFirstFormError,
  getModuleAutofillPatch,
  isFinishedClass,
  isValidClassHref,
  mapClassFormApiErrors,
  saveClassSchedule,
  toClassFormValues,
  validateClassScheduleSlot,
  type ClassDraft,
  type ClassFormValues,
} from "@/lib/classSchedule";
import { useBatches } from "@/hooks/useBatches";
import { cn, todayISO } from "@/lib/utils";

export type { ClassDraft };

function Inner({
  item,
  draft,
  modulesProp,
  teachersProp,
  onClose,
  onDelete,
  onSaved,
  onSubmittingChange,
}: {
  item: OnlineClassItem | null;
  draft: ClassDraft;
  modulesProp?: ModuleListItem[];
  teachersProp?: TeacherListItem[];
  onClose: () => void;
  onDelete: (target: { id: string; title: string }) => void;
  onSaved?: (saved: OnlineClassItem) => void;
  onSubmittingChange: (submitting: boolean) => void;
}) {
  const toast = useToast();
  const { user } = useAuth();
  const [modules, setModules] = useState<ModuleListItem[]>(modulesProp ?? []);
  const [teachers, setTeachers] = useState<TeacherListItem[]>(teachersProp ?? []);
  const { batches: batchOptions } = useBatches([
    ...(item?.batch ? [item.batch] : []),
    ...modules.flatMap((m) => m.batches ?? []),
  ]);
  const [loadingModules, setLoadingModules] = useState(!modulesProp);
  const [loadingTeachers, setLoadingTeachers] = useState(!teachersProp);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    setError,
    formState: { errors, dirtyFields },
  } = useForm<ClassFormValues>({
    resolver: zodResolver(classFormSchema),
    defaultValues: toClassFormValues(item, draft),
  });

  useEffect(() => {
    reset(toClassFormValues(item, draft));
  }, [item, draft, reset]);

  useEffect(() => {
    if (modulesProp) {
      setModules(modulesProp);
      setLoadingModules(false);
      return;
    }
    const controller = new AbortController();
    setLoadingModules(true);
    fetchClassFormModules(controller.signal)
      .then(setModules)
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        toast.error(err instanceof Error ? err.message : "Failed to load modules");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingModules(false);
      });
    return () => controller.abort();
  }, [modulesProp, toast]);

  useEffect(() => {
    if (teachersProp) {
      setTeachers(teachersProp);
      setLoadingTeachers(false);
      return;
    }
    let active = true;
    setLoadingTeachers(true);
    fetchClassFormTeachers()
      .then((list) => {
        if (active) setTeachers(list);
      })
      .catch((err: unknown) => {
        if (active) toast.error(err instanceof Error ? err.message : "Failed to load teachers");
      })
      .finally(() => {
        if (active) setLoadingTeachers(false);
      });
    return () => {
      active = false;
    };
  }, [teachersProp, toast]);

  const moduleId = watch("moduleId");
  useEffect(() => {
    if (item || !moduleId) return;
    const patch = getModuleAutofillPatch(modules, moduleId, dirtyFields);
    if (patch.teacherId) setValue("teacherId", patch.teacherId);
    if (patch.batch) setValue("batch", patch.batch);
    if (patch.title) setValue("title", patch.title);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moduleId, item, modules]);

  const onSubmit = async (v: ClassFormValues) => {
    if (!v.batch.trim()) {
      setError("batch", { message: "Select or enter a batch" });
      return;
    }
    const scheduleError = validateClassScheduleSlot(v, item);
    if (scheduleError) {
      setError(scheduleError.field, { message: scheduleError.message });
      toast.error(scheduleError.message);
      return;
    }
    if (item && isFinishedClass(item)) {
      toast.error("Finished classes cannot be edited");
      return;
    }

    onSubmittingChange(true);
    try {
      const { saved, isUpdate } = await saveClassSchedule(v, item, user?.id);
      toast.success(isUpdate ? "Class updated" : "Class scheduled");
      onSaved?.(saved);
      onClose();
    } catch (err: unknown) {
      const { message } = mapClassFormApiErrors(err, setError);
      toast.error(message);
    } finally {
      onSubmittingChange(false);
    }
  };

  const classType = watch("classType");
  const link = watch("link");
  const validHref = isValidClassHref(link);

  const onInvalid = (fieldErrors: typeof errors) => {
    const message = focusFirstFormError(fieldErrors);
    if (message) {
      toast.error(message);
    }
  };

  return (
    <form id="class-form" onSubmit={(e) => void handleSubmit(onSubmit, onInvalid)(e)} className="grid gap-4 sm:grid-cols-2">
      <Field label="Class title" error={errors.title?.message} className="sm:col-span-2">
        <Input {...register("title")} placeholder="e.g. Physics: Revision Session" />
      </Field>
      <Field label="Module" error={errors.moduleId?.message}>
        {loadingModules ? (
          <Skeleton className="h-10 w-full" />
        ) : (
          <Select {...register("moduleId")}>
            <option value="">Select module…</option>
            {modules
              .filter((m) => m.status !== "archived" || m.id === watch("moduleId"))
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                  {m.status === "archived" ? " (Archived)" : ""}
                </option>
              ))}
          </Select>
        )}
      </Field>
      <Field label="Teacher" error={errors.teacherId?.message}>
        {loadingTeachers ? (
          <Skeleton className="h-10 w-full" />
        ) : (
          <Select {...register("teacherId")}>
            <option value="">Select teacher…</option>
            {teachers
              .filter((t) => t.status === "active" || t.id === watch("teacherId"))
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.fullName}
                  {t.status === "inactive" ? " (Inactive)" : ""}
                </option>
              ))}
          </Select>
        )}
      </Field>
      <Field label="Batch" error={errors.batch?.message}>
        <Select {...register("batch")}>
          <option value="">Select batch…</option>
          {batchOptions.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Status" error={errors.status?.message}>
        <Select {...register("status")}>
          <option value="scheduled">Scheduled</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </Select>
      </Field>
      <Field label="Start date" error={errors.date?.message}>
        <Input type="date" min={todayISO()} {...register("date")} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Start time" error={errors.startTime?.message}>
          <TimePickerInput
            aria-label="Start time"
            value={watch("startTime")}
            onChange={(val) =>
              setValue("startTime", val, { shouldValidate: true, shouldDirty: true })
            }
          />
        </Field>
        <Field label="End time" error={errors.endTime?.message}>
          <TimePickerInput
            aria-label="End time"
            align="right"
            value={watch("endTime")}
            onChange={(val) =>
              setValue("endTime", val, { shouldValidate: true, shouldDirty: true })
            }
          />
        </Field>
      </div>

      <div className="sm:col-span-2">
        <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-muted">
          Class type
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label
            className={cn(
              "flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm font-medium transition",
              classType === "online"
                ? "border-brand/40 bg-brand/5 text-ink shadow-sm"
                : "border-line bg-surface-2/40 text-muted hover:border-line hover:text-ink",
            )}
          >
            <input
              type="checkbox"
              checked={classType === "online"}
              onChange={() => {
                setValue("classType", "online", { shouldValidate: true, shouldDirty: true });
              }}
              className="h-4 w-4 rounded border-line text-brand accent-brand focus:ring-brand"
            />
            <span className="flex items-center gap-2">
              <Video className="h-4 w-4 text-brand" />
              Online class
            </span>
          </label>

          <label
            className={cn(
              "flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm font-medium transition",
              classType === "physical"
                ? "border-primary/40 bg-primary/5 text-ink shadow-sm"
                : "border-line bg-surface-2/40 text-muted hover:border-line hover:text-ink",
            )}
          >
            <input
              type="checkbox"
              checked={classType === "physical"}
              onChange={() => {
                setValue("classType", "physical", { shouldValidate: true, shouldDirty: true });
              }}
              className="h-4 w-4 rounded border-line text-brand accent-brand focus:ring-brand"
            />
            <span className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-primary dark:text-secondary" />
              Physical class
            </span>
          </label>
        </div>
      </div>

      {classType === "online" ? (
        <Field label="Meeting link (optional)" error={errors.link?.message} className="sm:col-span-2">
          <div className="flex gap-2">
            <Input {...register("link")} placeholder="https://meet.google.com/... (optional)" />
            {validHref ? (
              <a
                href={(link || "").trim()}
                target="_blank"
                rel="noreferrer"
                aria-label="Open link"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line text-muted hover:text-ink"
              >
                <ExternalLink className="h-4 w-4" />
              </a>
            ) : (
              <span
                aria-disabled="true"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line text-muted opacity-40"
              >
                <ExternalLink className="h-4 w-4" />
              </span>
            )}
          </div>
        </Field>
      ) : (
        <Field label="Hall" error={errors.hall?.message} className="sm:col-span-2">
          <div className="relative">
            <Input {...register("hall")} placeholder="e.g. Hall A, Main Auditorium, Lab 2" />
            <div className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-muted">
              <MapPin className="h-4 w-4" />
            </div>
          </div>
        </Field>
      )}

      <Field label="Description" error={errors.description?.message} className="sm:col-span-2">
        <Textarea {...register("description")} className="min-h-[70px]" />
      </Field>
      {item && (
        <div className="sm:col-span-2">
          <Button
            variant="dangerSoft"
            size="sm"
            onClick={() => onDelete({ id: item.id, title: item.title })}
          >
            <Trash2 className="h-3.5 w-3.5" /> Delete this class
          </Button>
        </div>
      )}
    </form>
  );
}

export function ClassFormModal({
  open,
  item,
  draft,
  modules,
  teachers,
  onClose,
  onDelete,
  onSaved,
}: {
  open: boolean;
  item: OnlineClassItem | null;
  draft: ClassDraft;
  modules?: ModuleListItem[];
  teachers?: TeacherListItem[];
  onClose: () => void;
  onDelete: (target: { id: string; title: string }) => void;
  onSaved?: (saved: OnlineClassItem) => void;
}) {
  const [submitting, setSubmitting] = useState(false);

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      size="lg"
      title={item ? "Edit class" : "Schedule class"}
      description="Drag events on the calendar to reschedule, or resize to change duration"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" form="class-form" disabled={submitting}>
            {submitting ? "Saving…" : item ? "Save changes" : "Schedule class"}
          </Button>
        </>
      }
    >
      {open && (
        <Inner
          key={item?.id ?? `new-${draft.date ?? ""}-${draft.startTime ?? ""}`}
          item={item}
          draft={draft}
          modulesProp={modules}
          teachersProp={teachers}
          onClose={onClose}
          onDelete={onDelete}
          onSaved={onSaved}
          onSubmittingChange={setSubmitting}
        />
      )}
    </Modal>
  );
}
