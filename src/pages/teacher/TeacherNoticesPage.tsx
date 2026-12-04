import { useCallback, useEffect, useRef, useState } from "react";
import { Download, FileSpreadsheet, FileText, Megaphone, Pencil, Plus, Trash2, UploadCloud } from "lucide-react";
import { Badge, Button, Card, EmptyState, Field, Input, Select, Textarea } from "@/components/ui/primitives";
import { ConfirmDialog, Modal } from "@/components/ui/overlays";
import { useToast } from "@/components/ui/toast";
import { ErrorState, PageSkeleton } from "@/components/student/states";
import { useReport } from "@/components/teacher/bits";
import { useTeacherPortal } from "@/hooks/useTeacherPortal";
import { noticesApi } from "@/lib/api";
import { createNotice, deleteNotice, listNotices, setNoticeAttachment, updateNotice, type TeacherNoticeView } from "@/lib/teacherApi";
import { downloadMarksTemplateXlsx, parseMarksExcelFile, type ParsedMarksExcel } from "@/lib/teacherFiles";
import { addDays, fmtDate, formatBytes, toISO } from "@/lib/utils";

const PRIORITY_TONE = { high: "rose", medium: "amber", low: "neutral" } as const;
const EXCEL_EXT_RE = /\.(xlsx?|csv)$/i;

export default function TeacherNoticesPage() {
  const { actor, batches, profile } = useTeacherPortal();
  const toast = useToast();
  const report = useReport();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const autoFilledRef = useRef<{ title: string | null; description: string | null }>({
    title: null,
    description: null,
  });
  const [items, setItems] = useState<TeacherNoticeView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"all" | "mine" | "admin">("all");
  const [form, setForm] = useState<{ open: boolean; item: TeacherNoticeView | null }>({ open: false, item: null });
  const [del, setDel] = useState<TeacherNoticeView | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [batchNames, setBatchNames] = useState<string[]>([]);
  const [priority, setPriority] = useState<"low" | "medium" | "high">("medium");
  const [expiry, setExpiry] = useState("");
  const [marksFile, setMarksFile] = useState<File | null>(null);
  const [marksPreview, setMarksPreview] = useState<ParsedMarksExcel | null>(null);
  const [removeExistingAttachment, setRemoveExistingAttachment] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [fErr, setFErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    if (!actor) return;
    setError(null);
    listNotices(actor).then(setItems).catch((e) => setError(e instanceof Error ? e.message : "Could not load notices."));
  }, [actor]);
  useEffect(load, [load]);

  const assignedProfileBatches = (profile?.batches ?? []).map((b) => b.trim()).filter(Boolean);
  const myBatchNames = [...new Set(assignedProfileBatches.length ? assignedProfileBatches : batches.map((b) => b.batch))];
  const openForm = (item: TeacherNoticeView | null) => {
    setForm({ open: true, item });
    setTitle(item?.notice.title ?? "");
    setDescription(item?.notice.description ?? "");
    setBatchNames(item?.notice.batches ?? myBatchNames.slice(0, 1));
    setPriority(item?.notice.priority ?? "medium");
    setExpiry(item?.notice.expiryDate ?? toISO(addDays(new Date(), 14)));
    setMarksFile(null);
    setMarksPreview(null);
    setRemoveExistingAttachment(false);
    setFileError(null);
    setFErr(null);
    autoFilledRef.current = { title: null, description: null };
  };

  const handleExcelSelect = async (selected: File | undefined) => {
    if (!selected) return;
    setFileError(null);
    try {
      const parsed = await parseMarksExcelFile(selected);
      setMarksFile(selected);
      setMarksPreview(parsed);
      setRemoveExistingAttachment(false);
      const cleanName = selected.name.replace(EXCEL_EXT_RE, "").replace(/[-_]+/g, " ").trim();
      if (!title.trim() || title === autoFilledRef.current.title) {
        const nextTitle = cleanName.length >= 4 ? `Marks sheet: ${cleanName}` : "";
        setTitle(nextTitle);
        autoFilledRef.current.title = nextTitle || null;
      }
      if (!description.trim() || description === autoFilledRef.current.description) {
        const nextDescription = "Please find the attached Excel marks sheet for your batch.";
        setDescription(nextDescription);
        autoFilledRef.current.description = nextDescription;
      }
    } catch (err) {
      setMarksFile(null);
      setMarksPreview(null);
      setFileError(err instanceof Error ? err.message : "Invalid Excel file.");
    }
  };

  const handleRemoveMarksFile = () => {
    setMarksFile(null);
    setMarksPreview(null);
    setFileError(null);
    if (!form.item) {
      setTitle("");
      setDescription("");
    } else {
      if (title === autoFilledRef.current.title) setTitle("");
      if (description === autoFilledRef.current.description) setDescription("");
    }
    autoFilledRef.current = { title: null, description: null };
  };

  const handleDownloadAttachment = async (v: TeacherNoticeView) => {
    if (!v.notice.attachment || downloadingId) return;
    setDownloadingId(v.notice.id);
    try {
      await noticesApi.downloadAttachment(v.notice.id, v.notice.attachment.fileName);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to download attachment");
    } finally {
      setDownloadingId(null);
    }
  };

  const save = async () => {
    if (!actor || fileError) return;
    setBusy(true);
    setFErr(null);
    let savedNotice = form.item?.notice ?? null;
    const targetKind = marksFile || form.item?.kind === "result" ? "result" : "academic";
    try {
      const input = {
        title,
        description,
        batches: batchNames,
        priority,
        expiryDate: expiry,
      };
      if (savedNotice) {
        savedNotice = await updateNotice(actor, savedNotice.id, input);
      } else {
        savedNotice = await createNotice(actor, input, targetKind);
        setForm({
          open: true,
          item: { notice: savedNotice, owned: true, kind: targetKind },
        });
      }
    } catch (e) {
      setFErr(e instanceof Error ? e.message : "Could not save the notice.");
      setBusy(false);
      return;
    }

    try {
      if (marksFile || removeExistingAttachment) {
        await setNoticeAttachment(actor, savedNotice.id, marksFile, removeExistingAttachment);
      }
      toast.success(
        form.item
          ? "Notice updated"
          : marksFile
            ? "Marks notice published with Excel attachment"
            : "Notice published",
      );
      setForm({ open: false, item: null });
      load();
    } catch (e) {
      load();
      setFErr(
        `Notice saved, but attachment upload failed: ${e instanceof Error ? e.message : "Unknown error"}`,
      );
    } finally {
      setBusy(false);
    }
  };

  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!items) return <PageSkeleton />;
  const shown = items.filter((n) => tab === "all" || (tab === "mine" ? n.owned : !n.owned));
  const existingAttachment =
    form.item?.notice.attachment && !form.item.notice.attachmentExpired && !removeExistingAttachment
      ? form.item.notice.attachment
      : null;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex gap-1 rounded-2xl bg-surface-2 p-1">
          {([["all", "All"], ["mine", "My notices"], ["admin", "From admin"]] as const).map(([k, l]) => (<button key={k} onClick={() => setTab(k)} className={`cursor-pointer rounded-xl px-3.5 py-1.5 text-sm font-semibold ${tab === k ? "bg-surface text-ink shadow-sm" : "text-muted"}`}>{l}</button>))}
        </div>
        <Button
          onClick={() => openForm(null)}
          disabled={!myBatchNames.length}
          title={!myBatchNames.length ? "No batches or modules are assigned to your teacher profile yet" : undefined}
        >
          <Plus className="h-4 w-4" /> New notice
        </Button>
      </div>
      {myBatchNames.length === 0 && (
        <p className="mb-4 rounded-2xl border border-[#345BC1]/20 bg-[#EDF4FF] px-4 py-3 text-xs text-[#172D66] dark:border-[#374FA7]/40 dark:bg-[#182235] dark:text-[#93B4FF]">
          No batches or modules are assigned to your teacher profile yet. Ask an administrator to assign batches or modules to your account before publishing batch notices.
        </p>
      )}
      {shown.length === 0 ? (
        <Card><EmptyState icon={<Megaphone className="h-6 w-6" />} title="No notices here" text="Admin announcements and the notices you publish for your batches appear here." /></Card>
      ) : (
        <div className="space-y-3">
          {shown.map((v) => {
            const att = v.notice.attachment;
            const isExcelAtt = att ? EXCEL_EXT_RE.test(att.fileName) : false;
            return (
              <Card key={v.notice.id} className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold">{v.notice.title}</h3>
                      <Badge tone={PRIORITY_TONE[v.notice.priority]}>{v.notice.priority}</Badge>
                      {v.kind === "admin" ? <Badge tone="neutral">Admin</Badge> : v.kind === "result" || isExcelAtt ? <Badge tone="green">Results</Badge> : <Badge tone="primary">Academic</Badge>}
                    </div>
                    <p className="mt-1.5 whitespace-pre-line text-sm text-muted">{v.notice.description}</p>
                    {att && !v.notice.attachmentExpired && (
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <div className="inline-flex max-w-full items-center gap-1.5 rounded-xl bg-primary/10 px-2.5 py-1 text-xs font-semibold text-brand">
                          {isExcelAtt ? <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" /> : <FileText className="h-3.5 w-3.5 shrink-0" />}
                          <span className="truncate">{att.fileName}</span>
                          <span className="num shrink-0 opacity-75">· {formatBytes(att.size)}</span>
                        </div>
                        <Button
                          size="sm"
                          variant="soft"
                          disabled={downloadingId === v.notice.id}
                          onClick={() => void handleDownloadAttachment(v)}
                        >
                          <Download className="h-3.5 w-3.5" />
                          {downloadingId === v.notice.id ? "Downloading…" : "Download"}
                        </Button>
                      </div>
                    )}
                    {v.notice.attachmentExpired && (
                      <p className="mt-2 text-xs text-muted">Attachment expired</p>
                    )}
                    <p className="mt-2 text-[11px] text-muted">{v.notice.allBatches || !v.notice.batches.length ? "All batches" : v.notice.batches.join(", ")} · Published {fmtDate(v.notice.publishDate)} · Expires {fmtDate(v.notice.expiryDate)}</p>
                  </div>
                  {v.owned ? (
                    <div className="flex gap-1.5"><Button size="sm" variant="secondary" onClick={() => openForm(v)} aria-label={`Edit ${v.notice.title}`}><Pencil className="h-3.5 w-3.5" /> Edit</Button><Button size="sm" variant="secondary" onClick={() => setDel(v)} aria-label={`Delete ${v.notice.title}`}><Trash2 className="h-3.5 w-3.5 text-[#172D66] dark:text-[#79C8FA]" /></Button></div>
                  ) : <span className="text-[11px] text-muted">Read-only</span>}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal open={form.open} onClose={() => !busy && setForm({ open: false, item: null })} title={form.item ? "Edit notice" : "New notice"} description="Visible to students in the batches you choose."
        footer={<><Button variant="secondary" disabled={busy} onClick={() => setForm({ open: false, item: null })}>Cancel</Button><Button loading={busy} onClick={() => void save()}>{form.item ? "Save changes" : "Publish notice"}</Button></>}>
        <div className="space-y-4">
          {fErr && <p role="alert" className="rounded-xl bg-[#172D66]/10 px-3 py-2 text-sm text-[#172D66] dark:bg-white/10 dark:text-[#79C8FA]">{fErr}</p>}
          <Field label="Title"><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Term 1 Exam Marks - Mathematics" aria-label="Title" /></Field>
          <Field label="Message"><Textarea rows={4} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe the notice or exam results summary…" aria-label="Message" /></Field>
          <Field label="Batches">
            <div className="flex flex-wrap gap-2">
              {myBatchNames.map((b) => { const on = batchNames.includes(b); return (<button type="button" key={b} aria-pressed={on} onClick={() => setBatchNames(on ? batchNames.filter((x) => x !== b) : [...batchNames, b])} className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold ${on ? "border-primary bg-primary/10 text-brand" : "border-line text-muted"}`}>{b}</button>); })}
            </div>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Priority"><Select value={priority} onChange={(e) => setPriority(e.target.value as "low" | "medium" | "high")} aria-label="Priority"><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></Select></Field>
            <Field label="Expires on"><Input type="date" value={expiry} min={toISO(new Date())} onChange={(e) => setExpiry(e.target.value)} aria-label="Expiry date" /></Field>
          </div>
          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-ink/80">
                Upload Marks Excel File <span className="font-normal text-muted">(optional · .xlsx, .xls · max 10 MB)</span>
              </span>
              <button
                type="button"
                onClick={() => downloadMarksTemplateXlsx(batchNames[0])}
                className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-brand hover:underline"
              >
                <Download className="h-3.5 w-3.5" /> Download template (.xlsx)
              </button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
              aria-label="Marks Excel file"
              className="hidden"
              onChange={(e) => {
                void handleExcelSelect(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            {marksFile ? (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-primary/40 bg-primary/5 px-4 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#345BC1]/15 text-[#345BC1] dark:text-[#79C8FA]">
                    <FileSpreadsheet className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{marksFile.name}</p>
                    <p className="num text-[11px] text-muted">
                      {formatBytes(marksFile.size)}
                      {marksPreview ? ` · Sheet "${marksPreview.sheetName}" · ${marksPreview.rowCount} row${marksPreview.rowCount === 1 ? "" : "s"}` : ""}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button type="button" size="sm" variant="soft" onClick={() => fileInputRef.current?.click()}>
                    Replace
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Remove marks file"
                    onClick={handleRemoveMarksFile}
                  >
                    <Trash2 className="h-4 w-4 text-[#172D66] dark:text-[#79C8FA]" />
                  </Button>
                </div>
              </div>
            ) : existingAttachment ? (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface-2/60 px-4 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#345BC1]/15 text-[#345BC1] dark:text-[#79C8FA]">
                    {EXCEL_EXT_RE.test(existingAttachment.fileName) ? <FileSpreadsheet className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{existingAttachment.fileName}</p>
                    <p className="num text-[11px] text-muted">{formatBytes(existingAttachment.size)}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button type="button" size="sm" variant="soft" onClick={() => fileInputRef.current?.click()}>
                    Replace
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Remove existing attachment"
                    onClick={() => setRemoveExistingAttachment(true)}
                  >
                    <Trash2 className="h-4 w-4 text-[#172D66] dark:text-[#79C8FA]" />
                  </Button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full cursor-pointer items-center justify-center gap-3 rounded-2xl border border-dashed border-line bg-surface-2/50 px-4 py-4 text-sm text-muted transition hover:border-primary/50 hover:text-ink"
              >
                <UploadCloud className="h-5 w-5 text-brand" />
                <span>Choose an Excel marks sheet (<b className="text-ink">.xlsx</b>, <b className="text-ink">.xls</b>)</span>
              </button>
            )}
            {fileError && <p role="alert" className="mt-1.5 text-xs font-medium text-[#172D66] dark:text-[#79C8FA]">{fileError}</p>}
          </div>
        </div>
      </Modal>
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} title="Delete this notice?" text={<>“{del?.notice.title}” will be removed for students. This can’t be undone.</>} confirmLabel="Delete"
        onConfirm={async () => { if (!del || !actor) return; try { await deleteNotice(actor, del.notice.id); toast.success("Notice deleted"); load(); } catch (e) { report(e); } setDel(null); }} />
    </>
  );
}
