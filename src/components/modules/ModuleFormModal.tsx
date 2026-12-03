import { useEffect, useState } from "react";
import { Controller, useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import type { CreateModuleDto, ModuleDetail, ModuleListItem, UpdateModuleDto } from "@/types";
import { Modal } from "@/components/ui/overlays";
import { Button, Field, Input, MultiSelect, Select, Skeleton, Textarea } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { createModule, updateModule } from "@/api/modules";
import { listBatches } from "@/api/batches";
import { applyApiValidationErrors, teachersApi, type TeacherListItem } from "@/lib/api";

const schema = z.object({
  code: z.string().trim().min(3, "e.g. MTH-101"),
  name: z.string().trim().min(3, "Enter module name"),
  description: z.string().trim().optional().default(""),
  fee: z.number({ message: "Enter a fee" }).min(1000, "Minimum LKR 1,000"),
  duration: z.string().trim().optional().default(""),
  teacherId: z.string(),
  batches: z.array(z.string()).min(1, "Assign at least one batch"),
  status: z.enum(["active", "upcoming", "archived"]).optional().default("active"),
});
type Values = z.infer<typeof schema>;

type EditableModule = ModuleListItem | ModuleDetail;

function toFormValues(item: EditableModule | null): Values {
  if (!item) {
    return {
      code: "",
      name: "",
      description: "",
      fee: 50000,
      duration: "",
      teacherId: "",
      batches: [],
      status: "active",
    };
  }
  return {
    code: item.code ?? "",
    name: item.name ?? "",
    description: item.description ?? "",
    fee: item.fee ?? 50000,
    duration: item.duration ?? "",
    teacherId: item.teacherId ?? "",
    batches: Array.isArray(item.batches) ? [...item.batches] : [],
    status: item.status ?? "active",
  };
}

function generateModuleCode(name: string, existingCodes: Set<string>): string {
  const letters = name.replace(/[^a-zA-Z]/g, "").toUpperCase();
  if (letters.length < 2) return "";
  const prefix = letters.slice(0, 3);

  let n = 1;
  while (existingCodes.has(`${prefix}-${String(n).padStart(3, "0")}`)) {
    n++;
  }
  return `${prefix}-${String(n).padStart(3, "0")}`;
}

function Inner({
  item,
  teachersProp,
  existingCodes = [],
  onClose,
  onSaved,
  onSubmittingChange,
}: {
  item: EditableModule | null;
  teachersProp?: TeacherListItem[];
  existingCodes?: string[];
  onClose: () => void;
  onSaved?: (saved: ModuleListItem) => void;
  onSubmittingChange: (submitting: boolean) => void;
}) {
  const toast = useToast();
  const [teachers, setTeachers] = useState<TeacherListItem[]>(teachersProp ?? []);
  const [loadingTeachers, setLoadingTeachers] = useState(!teachersProp);
  const [codeManuallyEdited, setCodeManuallyEdited] = useState(Boolean(item));
  const [batchOptions, setBatchOptions] = useState<string[]>(() => {
    return Array.isArray(item?.batches) ? [...item.batches] : [];
  });

  useEffect(() => {
    let active = true;
    listBatches()
      .then((data) => {
        if (active) {
          const names = data
            .filter((b) => b.status === "active" || !b.status)
            .map((b) => b.name);
          const current = Array.isArray(item?.batches) ? item.batches : [];
          setBatchOptions(Array.from(new Set([...current, ...names])).sort((a, b) => a.localeCompare(b)));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [item?.batches]);

  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    setValue,
    watch,
    formState: { errors },
  } = useForm<Values>({
    // zod's input type differs from its output because of .default(); defaultValues supplies every field.
    resolver: zodResolver(schema) as unknown as Resolver<Values>,
    defaultValues: toFormValues(item),
  });

  useEffect(() => {
    reset(toFormValues(item));
    setCodeManuallyEdited(Boolean(item));
  }, [item, reset]);

  const watchedName = watch("name");

  useEffect(() => {
    if (item || codeManuallyEdited) return;
    const codeSet = new Set(existingCodes.map((c) => c.trim().toUpperCase()));
    const nextCode = generateModuleCode(watchedName ?? "", codeSet);
    setValue("code", nextCode, { shouldValidate: false });
  }, [item, codeManuallyEdited, watchedName, existingCodes, setValue]);

  useEffect(() => {
    if (teachersProp) {
      setTeachers(teachersProp);
      setLoadingTeachers(false);
      return;
    }
    let active = true;
    setLoadingTeachers(true);
    teachersApi
      .list()
      .then((res) => {
        if (active) setTeachers(res.data ?? []);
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

  const onSubmit = async (v: Values) => {
    const base = {
      code: v.code.trim().toUpperCase(),
      name: v.name.trim(),
      description: (v.description ?? "").trim(),
      fee: v.fee,
      duration: (v.duration ?? "").trim(),
      batches: v.batches,
      status: item?.status ?? v.status ?? "active",
    };

    onSubmittingChange(true);
    try {
      let saved: ModuleListItem;
      if (item) {
        const payload: UpdateModuleDto = {
          ...base,
          teacherId: v.teacherId || null,
        };
        saved = await updateModule(item.id, payload);
        toast.success(`${saved.name} updated`);
      } else {
        const payload: CreateModuleDto = {
          ...base,
          ...(v.teacherId ? { teacherId: v.teacherId } : {}),
        };
        saved = await createModule(payload);
        toast.success(`${saved.name} created`);
      }
      onSaved?.(saved);
      onClose();
    } catch (err: unknown) {
      const mapped = applyApiValidationErrors(err, setError);
      const msg = err instanceof Error ? err.message : "Failed to save module";
      toast.error(mapped ? `Please check the highlighted fields: ${msg}` : msg);
    } finally {
      onSubmittingChange(false);
    }
  };

  const onInvalid = (fieldErrors: typeof errors) => {
    const firstKey = Object.keys(fieldErrors)[0];
    if (firstKey) {
      const el = document.querySelector(`[name="${firstKey}"]`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        if ("focus" in el && typeof (el as HTMLElement).focus === "function") {
          (el as HTMLElement).focus();
        }
      }
      const first = Object.values(fieldErrors)[0];
      if (first?.message) {
        toast.error(first.message);
      }
    }
  };

  const codeReg = register("code");

  return (
    <form id="module-form" onSubmit={(e) => void handleSubmit(onSubmit, onInvalid)(e)} className="grid gap-4 sm:grid-cols-2">
      <Field label="Module name" error={errors.name?.message}>
        <Input {...register("name")} placeholder="e.g. Maths, Advanced Mathematics" />
      </Field>
      <Field
        label="Module code"
        hint={!item ? "Auto-generated · editable" : undefined}
        error={errors.code?.message}
      >
        <Input
          {...codeReg}
          onChange={(e) => {
            void codeReg.onChange(e);
            if (!item) {
              setCodeManuallyEdited(e.target.value.trim().length > 0);
            }
          }}
          className="num uppercase"
          placeholder="MAT-001"
        />
      </Field>
      <Field label="Description (optional)" error={errors.description?.message} className="sm:col-span-2">
        <Textarea {...register("description")} placeholder="Brief module overview or syllabus (optional)" />
      </Field>
      <Field label="Fee (LKR)" error={errors.fee?.message}>
        <Input
          type="number"
          min={0}
          step="any"
          onKeyDown={(e) => {
            if (["e", "E", "+", "-"].includes(e.key)) e.preventDefault();
          }}
          {...register("fee", { valueAsNumber: true })}
          className="num"
        />
      </Field>
      <Field label="Duration (optional)" error={errors.duration?.message}>
        <Input {...register("duration")} placeholder="e.g. 6 months" />
      </Field>
      <Field label="Teacher" error={errors.teacherId?.message} className="sm:col-span-2">
        {loadingTeachers ? (
          <Skeleton className="h-10 w-full" />
        ) : (
          <Select {...register("teacherId")}>
            <option value="">Unassigned</option>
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
      <Field label="Batches" error={errors.batches?.message} className="sm:col-span-2">
        <Controller
          control={control}
          name="batches"
          render={({ field }) => (
            <MultiSelect
              value={field.value}
              onChange={field.onChange}
              options={batchOptions.map((b) => ({ value: b, label: b }))}
            />
          )}
        />
      </Field>
    </form>
  );
}

export function ModuleFormModal({
  open,
  item,
  teachers,
  existingCodes,
  onClose,
  onSaved,
}: {
  open: boolean;
  item: EditableModule | null;
  teachers?: TeacherListItem[];
  existingCodes?: string[];
  onClose: () => void;
  onSaved?: (saved: ModuleListItem) => void;
}) {
  const [submitting, setSubmitting] = useState(false);

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      size="lg"
      title={item ? "Edit module" : "Create module"}
      description={item?.code}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" form="module-form" disabled={submitting}>
            {submitting ? "Saving…" : item ? "Save changes" : "Create module"}
          </Button>
        </>
      }
    >
      {open && (
        <Inner
          key={item?.id ?? "new"}
          item={item}
          teachersProp={teachers}
          existingCodes={existingCodes}
          onClose={onClose}
          onSaved={onSaved}
          onSubmittingChange={setSubmitting}
        />
      )}
    </Modal>
  );
}
