import { useCallback, useEffect, useState } from "react";
import {
  CalendarClock,
  ClipboardList,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  Link2,
  Pencil,
  Plus,
  Trash2,
  Upload,
  Users,
} from "lucide-react";
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Select,
  Skeleton,
  Switch,
  Textarea,
} from "@/components/ui/primitives";
import { ConfirmDialog, Drawer, Modal } from "@/components/ui/overlays";
import { useToast } from "@/components/ui/toast";
import { useBatchCtx } from "@/components/teacher/BatchLayout";
import { fmtSize, useReport } from "@/components/teacher/bits";
import { useTeacherPortal } from "@/hooks/useTeacherPortal";
import {
  createResource,
  deleteResource,
  listResources,
  listResourceSubmissions,
  updateResource,
  uploadResourceFileToR2,
  type LearningResourceItem,
  type ResourceCategory,
  type ResourceSubmissionItem,
} from "@/api/resources";
import { ALLOWED_MATERIAL_EXT, MAX_UPLOAD_BYTES, validateUpload, validateUrl } from "@/lib/teacherPolicy";
import { downloadSampleMaterial, openLink } from "@/lib/teacherFiles";
import { addDays, fmtDate, fmtDateTime, toISO, toLocalDT } from "@/lib/utils";

function defaultDueDate(): { date: string; time: string } {
  return { date: toISO(addDays(new Date(), 7)), time: "23:59" };
}

function splitDueDate(dueDate?: string): { date: string; time: string } {
  if (!dueDate) return defaultDueDate();
  const [datePart, timePart] = dueDate.split("T");
  return {
    date: datePart || defaultDueDate().date,
    time: timePart ? timePart.slice(0, 5) : "23:59",
  };
}

export default function BatchMaterialsPage() {
  const { batch } = useBatchCtx();
  const { actor } = useTeacherPortal();
  const toast = useToast();
  const report = useReport();

  const [items, setItems] = useState<LearningResourceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Add / Edit modal state
  const [form, setForm] = useState<{ open: boolean; item: LearningResourceItem | null }>({ open: false, item: null });
  const [category, setCategory] = useState<ResourceCategory>("material");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState(() => defaultDueDate().date);
  const [dueTime, setDueTime] = useState(() => defaultDueDate().time);
  const [allowLate, setAllowLate] = useState(true);
  const [kind, setKind] = useState<"file" | "link">("file");
  const [url, setUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Delete confirmation state
  const [del, setDel] = useState<LearningResourceItem | null>(null);

  // Submissions drawer state
  const [subTarget, setSubTarget] = useState<LearningResourceItem | null>(null);
  const [submissions, setSubmissions] = useState<ResourceSubmissionItem[]>([]);
  const [subsLoading, setSubsLoading] = useState(false);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setLoadError(null);
      try {
        const data = await listResources({ moduleId: batch.moduleId, batch: batch.batch }, { signal });
        setItems(data);
      } catch (e) {
        if ((e as { name?: string })?.name === "AbortError") return;
        setLoadError(e instanceof Error ? e.message : "Could not load study materials and assignments.");
      } finally {
        setLoading(false);
      }
    },
    [batch.moduleId, batch.batch],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  if (!actor) return null;

  const assignments = items.filter((i) => i.category === "assignment");
  const materials = items.filter((i) => i.category === "material");
  const nowDT = toLocalDT(new Date());

  const openForm = (item: LearningResourceItem | null, presetCategory?: ResourceCategory) => {
    setForm({ open: true, item });
    setCategory(item?.category ?? presetCategory ?? "material");
    setTitle(item?.title ?? "");
    setDescription(item?.description ?? "");
    const parsedDue = splitDueDate(item?.dueDate);
    setDueDate(parsedDue.date);
    setDueTime(parsedDue.time);
    setAllowLate(item?.allowLateSubmission ?? true);
    setKind(item?.kind === "link" ? "link" : "file");
    setUrl(item?.kind === "link" ? item.url : "");
    setFile(null);
    setError(null);
  };

  const openSubmissions = async (assignment: LearningResourceItem) => {
    setSubTarget(assignment);
    setSubsLoading(true);
    try {
      const list = await listResourceSubmissions(assignment.id);
      setSubmissions(list);
    } catch (e) {
      report(e);
      setSubmissions([]);
    } finally {
      setSubsLoading(false);
    }
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const trimmedTitle = title.trim();
      if (trimmedTitle.length < 3) throw new Error("Title must be at least 3 characters.");
      if (trimmedTitle.length > 120) throw new Error("Title is too long (max 120 characters).");

      let computedDueDate = "";
      if (category === "assignment") {
        if (!dueDate) throw new Error("Please select a deadline date for the assignment.");
        computedDueDate = `${dueDate}T${dueTime || "23:59"}`;
      }

      let resolvedKind: "file" | "link" | "none" = kind;
      let resolvedUrl = form.item?.url ?? "";
      let resolvedKey = form.item?.storageKey;
      let resolvedFileName = form.item?.fileName;
      let resolvedMimeType = form.item?.mimeType;
      let resolvedSizeBytes = form.item?.sizeBytes;

      if (kind === "link") {
        if (url.trim()) {
          resolvedUrl = validateUrl(url);
          resolvedKey = undefined;
          resolvedFileName = undefined;
          resolvedMimeType = undefined;
          resolvedSizeBytes = undefined;
        } else if (category === "material") {
          throw new Error("Please enter a valid external link.");
        } else {
          resolvedKind = "none";
          resolvedUrl = "";
          resolvedKey = undefined;
          resolvedFileName = undefined;
        }
      } else if (file) {
        validateUpload(file, ALLOWED_MATERIAL_EXT);
        const uploaded = await uploadResourceFileToR2(file, category, batch.moduleId, batch.batch);
        resolvedKind = "file";
        resolvedUrl = uploaded.url;
        resolvedKey = uploaded.key;
        resolvedFileName = uploaded.fileName;
        resolvedMimeType = uploaded.mimeType;
        resolvedSizeBytes = uploaded.sizeBytes;
      } else if (form.item && form.item.kind === "file" && form.item.url) {
        // Keep existing uploaded file when editing
        resolvedKind = "file";
      } else if (category === "material") {
        throw new Error("Choose a file to upload.");
      } else {
        // Assignment without a file is allowed (instructions-only)
        resolvedKind = "none";
        resolvedUrl = "";
      }

      if (form.item) {
        await updateResource(form.item.id, {
          category,
          title: trimmedTitle,
          description: description.trim(),
          kind: resolvedKind,
          url: resolvedUrl,
          storageKey: resolvedKey,
          fileName: resolvedFileName,
          mimeType: resolvedMimeType,
          sizeBytes: resolvedSizeBytes,
          dueDate: category === "assignment" ? computedDueDate : "",
          allowLateSubmission: category === "assignment" ? allowLate : true,
        });
        toast.success(category === "assignment" ? "Assignment updated" : "Study material updated");
      } else {
        await createResource({
          category,
          moduleId: batch.moduleId,
          batch: batch.batch,
          teacherId: actor.teacherId,
          title: trimmedTitle,
          description: description.trim(),
          kind: resolvedKind,
          url: resolvedUrl,
          storageKey: resolvedKey,
          fileName: resolvedFileName,
          mimeType: resolvedMimeType,
          sizeBytes: resolvedSizeBytes,
          dueDate: category === "assignment" ? computedDueDate : "",
          allowLateSubmission: category === "assignment" ? allowLate : true,
        });
        toast.success(
          category === "assignment"
            ? "Assignment added and published to students"
            : "Study material added to Cloudflare R2",
        );
      }

      setForm({ open: false, item: null });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save item.");
    } finally {
      setBusy(false);
    }
  };

  const openAttachment = (m: LearningResourceItem) => {
    if (m.url) {
      openLink(m.url, m.kind === "file" ? m.fileName : undefined);
    } else {
      downloadSampleMaterial(m.title, m.description);
    }
  };

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          {assignments.length} assignment{assignments.length === 1 ? "" : "s"} · {materials.length} study material
          {materials.length === 1 ? "" : "s"} visible to students in this batch.
        </p>
        <Button onClick={() => openForm(null)}>
          <Plus className="h-4 w-4" /> Add material / assignment
        </Button>
      </div>

      {loadError && (
        <Card className="mb-5 border-[#172D66]/25 bg-[#172D66]/10 p-4 text-sm text-[#172D66] dark:border-[#79C8FA]/30 dark:bg-white/10 dark:text-[#79C8FA]">
          {loadError}
        </Card>
      )}

      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : (
        <div className="space-y-8">
          {/* ---------------- Section 1: Assignments ---------------- */}
          <section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#EDF4FF] text-[#172D66] dark:bg-[#1E2B45] dark:text-[#79C8FA]">
                  <ClipboardList className="h-4 w-4" />
                </span>
                <h2 className="font-heading text-lg font-bold">Assignments</h2>
                <Badge tone="amber">{assignments.length}</Badge>
              </div>
            </div>

            {assignments.length === 0 ? (
              <Card>
                <EmptyState
                  icon={<ClipboardList className="h-6 w-6" />}
                  title="No assignments yet"
                  text="Create an assignment with a deadline and optional question file so students can submit their work."
                  action={
                    <Button size="sm" onClick={() => openForm(null, "assignment")}>
                      <Plus className="h-4 w-4" /> Add assignment
                    </Button>
                  }
                />
              </Card>
            ) : (
              <div className="space-y-3">
                {assignments.map((a) => {
                  const isPastDue = Boolean(a.dueDate && a.dueDate < nowDT);
                  return (
                    <Card key={a.id} className="flex flex-wrap items-center gap-4 p-4">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#EDF4FF] text-[#172D66] dark:bg-[#1E2B45] dark:text-[#79C8FA]">
                        <ClipboardList className="h-5 w-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate font-semibold">{a.title}</p>
                          {a.dueDate && (
                            <Badge tone={isPastDue ? "rose" : "amber"}>
                              <CalendarClock className="h-3 w-3" />
                              {isPastDue ? "Closed · " : "Due "}
                              {fmtDateTime(a.dueDate)}
                            </Badge>
                          )}
                        </div>
                        {a.description && <p className="mt-0.5 truncate text-xs text-muted">{a.description}</p>}
                        <p className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted">
                          {a.kind !== "none" && (
                            <Badge tone="neutral" className="uppercase">
                              {a.kind === "link" ? "link" : (a.fileName?.split(".").pop() ?? "file")}
                            </Badge>
                          )}
                          {a.sizeBytes ? <span>{fmtSize(a.sizeBytes)}</span> : null}
                          <span>Added {fmtDate(a.createdAt.slice(0, 10))}</span>
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <Button size="sm" variant="soft" onClick={() => void openSubmissions(a)}>
                          <Users className="h-3.5 w-3.5" /> Submissions
                          {typeof a.submissionCount === "number" ? ` (${a.submissionCount})` : ""}
                        </Button>
                        {a.kind !== "none" && a.url && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => openAttachment(a)}
                            aria-label={`${a.kind === "link" ? "Open" : "Download"} ${a.title}`}
                          >
                            {a.kind === "link" ? (
                              <>
                                <ExternalLink className="h-3.5 w-3.5" /> Open
                              </>
                            ) : (
                              <>
                                <Download className="h-3.5 w-3.5" /> File
                              </>
                            )}
                          </Button>
                        )}
                        <Button size="sm" variant="secondary" onClick={() => openForm(a)} aria-label={`Edit ${a.title}`}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => setDel(a)} aria-label={`Remove ${a.title}`}>
                          <Trash2 className="h-3.5 w-3.5 text-[#172D66] dark:text-[#79C8FA]" />
                        </Button>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </section>

          {/* ---------------- Section 2: Study Materials ---------------- */}
          <section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary/10 text-brand">
                  <FolderOpen className="h-4 w-4" />
                </span>
                <h2 className="font-heading text-lg font-bold">Study Materials</h2>
                <Badge tone="primary">{materials.length}</Badge>
              </div>
            </div>

            {materials.length === 0 ? (
              <Card>
                <EmptyState
                  icon={<FolderOpen className="h-6 w-6" />}
                  title="No study materials yet"
                  text="Upload lecture notes, past papers, and documents to Cloudflare R2, or share an external link."
                  action={
                    <Button size="sm" onClick={() => openForm(null, "material")}>
                      <Plus className="h-4 w-4" /> Add material
                    </Button>
                  }
                />
              </Card>
            ) : (
              <div className="space-y-3">
                {materials.map((m) => (
                  <Card key={m.id} className="flex flex-wrap items-center gap-4 p-4">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-brand">
                      {m.kind === "link" ? <Link2 className="h-5 w-5" /> : <FileText className="h-5 w-5" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{m.title}</p>
                      <p className="truncate text-xs text-muted">
                        {m.description || (m.kind === "link" ? m.url : m.fileName)}
                      </p>
                      <p className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted">
                        <Badge tone="neutral" className="uppercase">
                          {m.kind === "link" ? "link" : (m.fileName?.split(".").pop() ?? "file")}
                        </Badge>
                        {m.sizeBytes ? <span>{fmtSize(m.sizeBytes)}</span> : null}
                        <span>Uploaded {fmtDate(m.createdAt.slice(0, 10))}</span>
                      </p>
                    </div>
                    <div className="flex gap-1.5">
                      <Button
                        size="sm"
                        variant="soft"
                        onClick={() => openAttachment(m)}
                        aria-label={`${m.kind === "link" ? "Open" : "Download"} ${m.title}`}
                      >
                        {m.kind === "link" ? (
                          <>
                            <ExternalLink className="h-3.5 w-3.5" /> Open
                          </>
                        ) : (
                          <>
                            <Download className="h-3.5 w-3.5" /> Download
                          </>
                        )}
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => openForm(m)} aria-label={`Edit ${m.title}`}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => setDel(m)} aria-label={`Remove ${m.title}`}>
                        <Trash2 className="h-3.5 w-3.5 text-[#172D66] dark:text-[#79C8FA]" />
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ---------------- Add / Edit Modal ---------------- */}
      <Modal
        open={form.open}
        onClose={() => !busy && setForm({ open: false, item: null })}
        title={
          form.item
            ? category === "assignment"
              ? "Edit assignment"
              : "Edit study material"
            : category === "assignment"
              ? "Add assignment"
              : "Add study material"
        }
        description={`${batch.moduleName} · ${batch.batch}`}
        footer={
          <>
            <Button variant="secondary" disabled={busy} onClick={() => setForm({ open: false, item: null })}>
              Cancel
            </Button>
            <Button loading={busy} onClick={() => void save()}>
              {form.item ? "Save changes" : category === "assignment" ? "Add assignment" : "Add material"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {error && (
            <p role="alert" className="rounded-xl bg-[#172D66]/10 px-3 py-2 text-sm text-[#172D66] dark:bg-white/10 dark:text-[#79C8FA]">
              {error}
            </p>
          )}
          <Field label="Title">
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={category === "assignment" ? "e.g. Essay 1 — Grammar Analysis" : "e.g. Chapter 3 lecture notes"}
              aria-label="Title"
            />
          </Field>
          <Field label="Description (optional)">
            <Textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                category === "assignment"
                  ? "Instructions, submission guidelines, or notes for students…"
                  : "Brief summary of this study material…"
              }
              aria-label="Description"
            />
          </Field>

          {/* Category Select Box (placed between Description and Upload/Link toggle) */}
          <Field
            label="Category"
            hint={
              category === "assignment"
                ? "Appears in students' Assignments tab with deadline & submission upload."
                : "Appears in students' Study Materials tab for download/viewing."
            }
          >
            <Select
              value={category}
              onChange={(e) => setCategory(e.target.value as ResourceCategory)}
              aria-label="Category"
            >
              <option value="material">Study Material</option>
              <option value="assignment">Assignment</option>
            </Select>
          </Field>

          {/* Assignment-only Deadline & Late Submission settings */}
          {category === "assignment" && (
            <div className="space-y-3 rounded-2xl border border-line bg-surface-2/50 p-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Deadline date">
                  <Input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    aria-label="Deadline date"
                  />
                </Field>
                <Field label="Deadline time">
                  <Input
                    type="time"
                    value={dueTime}
                    onChange={(e) => setDueTime(e.target.value)}
                    aria-label="Deadline time"
                  />
                </Field>
              </div>
              <div className="flex items-center justify-between gap-3 pt-1">
                <div>
                  <p className="text-xs font-semibold text-ink">Allow late submissions</p>
                  <p className="text-[11px] text-muted">If off, students cannot upload after the deadline passes.</p>
                </div>
                <Switch checked={allowLate} onChange={setAllowLate} label="Allow late submissions" />
              </div>
            </div>
          )}

          {/* Upload file / External link toggle */}
          <div className="inline-flex gap-1 rounded-2xl bg-surface-2 p-1">
            {(["file", "link"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                className={`cursor-pointer rounded-xl px-3.5 py-1.5 text-sm font-semibold ${
                  kind === k ? "bg-surface text-ink shadow-sm" : "text-muted"
                }`}
              >
                {k === "file" ? "Upload file" : "External link"}
              </button>
            ))}
          </div>

          {kind === "file" ? (
            <Field
              label={
                form.item?.fileName
                  ? "Replace file (optional)"
                  : category === "assignment"
                    ? "Question file (optional · uploaded to Cloudflare R2)"
                    : "File (uploaded to Cloudflare R2)"
              }
              hint={`${ALLOWED_MATERIAL_EXT.join(", ")} · max ${Math.round(MAX_UPLOAD_BYTES / 1048576)} MB`}
            >
              <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-line bg-surface-2/50 px-4 py-3 text-sm hover:border-primary/50">
                <Upload className="h-4 w-4 shrink-0 text-muted" />
                <span className="truncate">{file ? file.name : (form.item?.fileName ?? "Choose a file…")}</span>
                <input
                  type="file"
                  accept={ALLOWED_MATERIAL_EXT.map((ext) => `.${ext}`).join(",")}
                  aria-label="Resource file"
                  className="sr-only"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                />
              </label>
            </Field>
          ) : (
            <Field label={category === "assignment" ? "External link (optional)" : "Link"}>
              <Input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://…"
                aria-label="Link"
              />
            </Field>
          )}
        </div>
      </Modal>

      {/* ---------------- Delete Confirmation ---------------- */}
      <ConfirmDialog
        open={!!del}
        onClose={() => setDel(null)}
        title={del?.category === "assignment" ? "Remove this assignment?" : "Remove this study material?"}
        text={
          <>
            “{del?.title}” will no longer be available to students in {batch.batch}
            {del?.category === "assignment" ? " and all student submissions for it will be removed" : ""}.
          </>
        }
        confirmLabel="Remove"
        onConfirm={async () => {
          if (!del) return;
          try {
            await deleteResource(del.id, del.storageKey);
            toast.success(del.category === "assignment" ? "Assignment removed" : "Material removed");
            await load();
          } catch (e) {
            report(e);
          }
          setDel(null);
        }}
      />

      {/* ---------------- Student Submissions Drawer ---------------- */}
      <Drawer
        open={!!subTarget}
        onClose={() => setSubTarget(null)}
        title={subTarget ? `Submissions · ${subTarget.title}` : "Submissions"}
        description={
          subTarget?.dueDate
            ? `Deadline: ${fmtDateTime(subTarget.dueDate)} · ${batch.batch}`
            : `${batch.moduleName} · ${batch.batch}`
        }
      >
        {subsLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : submissions.length === 0 ? (
          <EmptyState
            icon={<Users className="h-6 w-6" />}
            title="No submissions yet"
            text="Student uploads for this assignment will appear here as soon as they submit."
          />
        ) : (
          <div className="space-y-3">
            {submissions.map((s) => (
              <Card key={s.id} className="flex flex-wrap items-center justify-between gap-3 p-3.5">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={s.studentName || s.studentId} size="sm" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-sm font-semibold">{s.studentName || s.studentId}</p>
                      {s.late ? <Badge tone="rose">Late</Badge> : <Badge tone="green">On time</Badge>}
                    </div>
                    <p className="num text-[11px] text-muted">
                      Submitted {fmtDateTime(s.submittedAt.slice(0, 16))}
                      {s.fileName ? ` · ${s.fileName}` : ""}
                    </p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="soft"
                  onClick={() => openLink(s.submissionUrl, s.submissionType === "file" ? s.fileName : undefined)}
                >
                  {s.submissionType === "drive" ? (
                    <>
                      <ExternalLink className="h-3.5 w-3.5" /> Open Drive
                    </>
                  ) : (
                    <>
                      <Download className="h-3.5 w-3.5" /> Download
                    </>
                  )}
                </Button>
              </Card>
            ))}
          </div>
        )}
      </Drawer>
    </>
  );
}
