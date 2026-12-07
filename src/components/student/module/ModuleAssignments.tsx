import { useMemo, useState } from "react";
import {
  CalendarClock,
  ClipboardList,
  Download,
} from "lucide-react";
import { Button, Card, EmptyState } from "@/components/ui/primitives";
import { AssignmentBadge } from "@/components/student/badges";
import { useToast } from "@/components/ui/toast";
import { downloadAssignmentFile } from "@/lib/studentFiles";
import type { Assignment, AssignmentStatus } from "@/types/student";
import { cn, fmtDate, fmtTime, toLocalDT } from "@/lib/utils";

const FILTERS: { id: "all" | AssignmentStatus; label: string }[] = [
  { id: "all", label: "All" },
  { id: "pending", label: "Pending" },
  { id: "overdue", label: "Overdue" },
];

function dueText(a: Assignment) {
  const diff = Math.round(
    (new Date(`${a.dueDate.slice(0, 10)}T00:00`).getTime() -
      new Date(new Date().toDateString()).getTime()) /
      86400000
  );
  if (a.status === "graded" || a.status === "submitted") return `Due ${fmtDate(a.dueDate)}`;
  if (diff === 0) {
    const isPast = a.dueDate < toLocalDT(new Date());
    return isPast ? "Deadline passed today" : "Due today";
  }
  if (diff > 0) return `Due in ${diff} day${diff > 1 ? "s" : ""}`;
  return `Deadline passed (${Math.abs(diff)} day${Math.abs(diff) > 1 ? "s" : ""} ago)`;
}

export function ModuleAssignments({
  assignments,
  moduleName = "Module",
}: {
  assignments: Assignment[];
  moduleName?: string;
}) {
  const toast = useToast();
  const [filter, setFilter] = useState<"all" | AssignmentStatus>("all");

  // Compute overdue status from due date
  const mergedAssignments = useMemo(() => {
    const now = toLocalDT(new Date());
    return assignments.map((a) => {
      if (a.status !== "submitted" && a.status !== "graded" && a.dueDate < now) {
        return {
          ...a,
          status: "overdue" as const,
        };
      }
      return a;
    });
  }, [assignments]);

  const sorted = useMemo(
    () => [...mergedAssignments].sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [mergedAssignments]
  );

  const shown = filter === "all" ? sorted : sorted.filter((a) => a.status === filter);

  const handleDownload = (a: Assignment) => {
    try {
      downloadAssignmentFile(a, moduleName);
      toast.success(`Downloading assignment: ${a.title}`);
    } catch {
      toast.error("Download failed. Please try again.");
    }
  };

  return (
    <div>
      {mergedAssignments.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filter assignments">
          {FILTERS.map((f) => {
            const count =
              f.id === "all"
                ? mergedAssignments.length
                : mergedAssignments.filter((a) => a.status === f.id).length;
            const isActive = filter === f.id;

            return (
              <button
                key={f.id}
                onClick={() => setFilter(f.id)}
                aria-pressed={isActive}
                className={cn(
                  "cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-semibold transition",
                  isActive
                    ? "border-primary bg-primary/10 text-brand"
                    : "border-line bg-surface text-muted hover:border-primary/40 hover:text-ink"
                )}
              >
                {f.label}{" "}
                <span className="num ml-1 opacity-70">
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div className="space-y-4">
        {shown.map((a) => (
          <Card key={a.id} className="p-5 sm:p-6 transition hover:border-line">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h3 className="font-heading text-base font-bold text-ink sm:text-lg">
                    {a.title}
                  </h3>
                </div>
                <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-muted">
                  {a.description}
                </p>
              </div>
              <AssignmentBadge status={a.status} />
            </div>

            {/* Due date */}
            <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-line/60 pt-3 text-xs">
              <span className="flex items-center gap-1.5 font-semibold text-navy dark:text-secondary">
                <CalendarClock className="h-4 w-4 text-navy dark:text-secondary shrink-0" />
                <span>
                  <span className="font-bold">{dueText(a)}</span> · {fmtDate(a.dueDate)} at{" "}
                  {fmtTime(a.dueDate)}
                </span>
              </span>
            </div>

            {/* Actions row: Download assignment and manual tuition submission note */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => handleDownload(a)}
                  aria-label={`Download assignment for ${a.title}`}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Assignment
                </Button>
              </div>

              <span className="text-xs font-medium text-muted">
                Submit manually in tuition
              </span>
            </div>
          </Card>
        ))}

        {shown.length === 0 && (
          <Card>
            <EmptyState
              icon={<ClipboardList className="h-6 w-6" />}
              title="No assignments here"
              text={
                filter === "all"
                  ? "Your teacher hasn't posted any assignments for this module yet."
                  : "No assignments match this filter."
              }
            />
          </Card>
        )}
      </div>
    </div>
  );
}
