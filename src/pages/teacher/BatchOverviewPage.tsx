import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarClock, ClipboardList, FolderOpen, Users } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/primitives";
import { StatCard } from "@/components/dashboard/StatCard";
import { ClassKindBadge } from "@/components/teacher/badges";
import { useBatchCtx } from "@/components/teacher/BatchLayout";
import { useTeacherPortal } from "@/hooks/useTeacherPortal";
import { listResources, type LearningResourceItem } from "@/api/resources";
import { fmtDate, fmtTime, toLocalDT } from "@/lib/utils";

export default function BatchOverviewPage() {
  const { batch, students } = useBatchCtx();
  const { actor, classes } = useTeacherPortal();
  const [resources, setResources] = useState<LearningResourceItem[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    listResources({ moduleId: batch.moduleId, batch: batch.batch }, { signal: controller.signal })
      .then(setResources)
      .catch(() => {
        /* ignore */
      });
    return () => controller.abort();
  }, [batch.moduleId, batch.batch]);

  if (!actor) return null;

  const materials = resources.filter((r) => r.category === "material");
  const assignments = resources.filter((r) => r.category === "assignment");
  const now = toLocalDT(new Date());
  const dueSoon = assignments.filter((a) => !a.dueDate || a.dueDate >= now).length;
  const upcoming = classes
    .filter((c) => c.batchId === batch.id && (c.status === "scheduled" || c.status === "postponed") && c.end >= now)
    .slice(0, 4);

  return (
    <>
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Link to="students">
          <StatCard
            index={0}
            label="Students"
            value={String(students.length)}
            icon={Users}
            gradient="from-indigo-500 to-violet-500"
            color="#6366F1"
            sub="Registered in this batch"
          />
        </Link>
        <Link to="materials">
          <StatCard
            index={1}
            label="Study materials"
            value={String(materials.length)}
            icon={FolderOpen}
            gradient="from-teal-500 to-emerald-500"
            color="#14B8A6"
            sub="Files and links"
          />
        </Link>
        <Link to="materials">
          <StatCard
            index={2}
            label="Assignments"
            value={String(assignments.length)}
            icon={ClipboardList}
            gradient="from-amber-500 to-orange-500"
            color="#F59E0B"
            sub={`${dueSoon} not yet due`}
          />
        </Link>
      </div>
      <Card>
        <CardHeader title="Upcoming classes for this batch" />
        <div className="space-y-2 p-4">
          {upcoming.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-3 rounded-2xl bg-surface-2/70 p-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold">{c.title}</p>
                <p className="num text-[11px] text-muted">
                  {fmtDate(c.start, false)} · {fmtTime(c.start)} – {fmtTime(c.end)}
                  {c.location ? ` · ${c.location}` : ""}
                </p>
              </div>
              <ClassKindBadge kind={c.kind} />
            </div>
          ))}
          {upcoming.length === 0 && (
            <p className="py-6 text-center text-sm text-muted">
              <CalendarClock className="mx-auto mb-2 h-6 w-6" />
              No upcoming classes.
            </p>
          )}
        </div>
      </Card>
    </>
  );
}
