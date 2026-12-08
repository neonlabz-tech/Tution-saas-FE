import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import * as XLSX from "xlsx";
import { Bar, BarChart, CartesianGrid, Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  Calendar,
  CheckCheck,
  CheckCircle2,
  Download,
  RotateCcw,
  ScanLine,
  Trash2,
  X,
} from "lucide-react";
import type { AttendanceRecord, AttendanceStatus, Module, OnlineClassItem, Student } from "@/types";
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  Field,
  Input,
  PageHeader,
  SearchInput,
  Select,
  StatusBadge,
  Tabs,
} from "@/components/ui/primitives";
import { DataTable, type Columns } from "@/components/ui/data-table";
import { ConfirmDialog, Modal } from "@/components/ui/overlays";
import { useToast } from "@/components/ui/toast";
import { useAppData, formatModuleName, resolveModule } from "@/hooks/useAppData";
import { useAuth } from "@/hooks/useAuth";
import { createNotification } from "@/api/notifications";
import { listOnlineClasses } from "@/api/onlineClasses";
import { useBatches } from "@/hooks/useBatches";
import { ChartLegend, ChartTooltip, axisTick, cursorStyle, gridProps } from "@/components/analytics/chartParts";
import { attendanceCounts, attendanceRate, attendanceSeries } from "@/lib/stats";
import {
  attendanceApi,
  type DailyRosterEntry,
  type StudentHistoryResponse,
} from "@/lib/api";
import { addDays, cn, formatShortDate, parseISO, startOfWeek, toISO, todayISO } from "@/lib/utils";

function toWeekInput(iso: string): string {
  const monday = parseISO(startOfWeek(iso));
  const thu = new Date(monday);
  thu.setDate(monday.getDate() + 3);
  const year = thu.getFullYear();
  const jan4 = parseISO(`${year}-01-04`);
  const week1Monday = parseISO(startOfWeek(toISO(jan4)));
  const diffDays = Math.round((monday.getTime() - week1Monday.getTime()) / 86_400_000);
  const week = Math.floor(diffDays / 7) + 1;
  return `${year}-W${String(week).padStart(2, "0")}`;
}

function fromWeekInput(weekVal: string): string {
  const m = /^(\d{4})-W(\d{2})$/.exec(weekVal);
  if (!m) return todayISO();
  const year = Number(m[1]);
  const week = Number(m[2]);
  const week1Monday = startOfWeek(`${year}-01-04`);
  return toISO(addDays(week1Monday, (week - 1) * 7));
}

const ONE_HOUR_MS = 3_600_000;

function isClassActiveInWindow(c: OnlineClassItem, targetDate: string, nowMs: number): boolean {
  if (c.status === "cancelled") return false;
  const startDt = new Date(c.start);
  const startDate = Number.isNaN(startDt.getTime()) ? (c.start ?? "").slice(0, 10) : toISO(startDt);
  if (startDate !== targetDate) return false;
  if (targetDate !== todayISO()) return true;
  const startMs = startDt.getTime();
  const endMs = new Date(c.end).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) return false;
  return nowMs >= startMs - ONE_HOUR_MS && nowMs <= endMs;
}

function fmtClock(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

type View = "daily" | "weekly" | "monthly" | "records";
const STATUSES: AttendanceStatus[] = ["present", "absent", "late", "excused"];
const ST_COLOR: Record<AttendanceStatus, string> = {
  present: "#345BC1",
  late: "#79C8FA",
  absent: "#172D66",
  excused: "#172D66",
};
const ST_ACTIVE: Record<AttendanceStatus, string> = {
  present: "bg-primary text-white shadow-sm shadow-primary/30",
  absent: "bg-navy text-white shadow-sm shadow-navy/30 dark:bg-navy",
  late: "bg-secondary text-navy shadow-sm shadow-secondary/30",
  excused: "bg-navy text-white shadow-sm shadow-navy/30",
};

interface Row {
  key: string;
  student: Student;
  module: Module;
  record?: AttendanceRecord;
}

function HistoryModal({ student, onClose }: { student: Student; onClose: () => void }) {
  const { attendance, modules } = useAppData();
  const [historyData, setHistoryData] = useState<StudentHistoryResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    attendanceApi
      .getStudentHistory(student.id)
      .then((res) => {
        if (active) {
          setHistoryData(res);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [student.id]);

  // Fallback to local records if server call is pending or offline
  const localRecs = useMemo(
    () => attendance.filter((a) => a.studentId === student.id).sort((a, b) => b.date.localeCompare(a.date)),
    [attendance, student.id],
  );
  const localCounts = useMemo(() => attendanceCounts(localRecs), [localRecs]);
  const counts = historyData?.counts ?? localCounts;
  const rate = historyData?.overallRate ?? attendanceRate(localRecs);
  const records = historyData?.records ?? localRecs;

  return (
    <Modal
      open
      onClose={onClose}
      title={`${student.fullName} — Attendance History`}
      description={`${student.id} · Batch ${student.batch} · Overall Attendance ${rate}%`}
    >
      <div className="mb-4 grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
        {STATUSES.map((s) => (
          <div key={s} className="rounded-xl bg-surface-2 p-2.5 border border-line">
            <p className="num text-xl font-bold" style={{ color: ST_COLOR[s] }}>
              {counts[s] ?? 0}
            </p>
            <p className="text-[11px] capitalize text-muted font-medium">{s}</p>
          </div>
        ))}
      </div>

      <div className="mb-2 flex items-center justify-between text-xs text-muted">
        <span>Timeline of records ({records.length})</span>
        {loading && <span className="animate-pulse text-brand">Syncing history…</span>}
      </div>

      <div className="max-h-[48vh] divide-y divide-line/70 overflow-y-auto rounded-2xl border border-line">
        {records.length === 0 ? (
          <div className="p-6 text-center text-xs text-muted">No attendance entries recorded for this student yet.</div>
        ) : (
          records.slice(0, 80).map((r) => {
            const modName = formatModuleName(
              "module" in r && r.module && typeof r.module === "object" && "name" in r.module
                ? String((r.module as { name: string }).name)
                : r.moduleId,
              modules,
            );
            const remarks = "remarks" in r ? String((r as { remarks?: string }).remarks ?? "") : "";
            return (
              <div key={r.id} className="flex items-center justify-between px-4 py-2.5 hover:bg-surface-2/40 transition">
                <div>
                  <p className="text-sm font-semibold">{modName}</p>
                  <p className="text-[11px] text-muted flex items-center gap-1.5">
                    <span>{formatShortDate(r.date)}</span>
                    <span>·</span>
                    <span className="capitalize">{r.method}</span>
                    {remarks && <span className="italic opacity-80">({remarks})</span>}
                  </p>
                </div>
                <StatusBadge status={r.status} />
              </div>
            );
          })
        )}
      </div>
    </Modal>
  );
}

export default function AttendancePage() {
  const {
    students,
    modules,
    attendance,
    markAttendance,
    bulkMarkAttendance,
    undoBulkAttendance,
    deleteAttendanceRecord,
    getModule,
    getStudent,
    refreshStudents,
    refreshAttendance,
    refreshModules,
  } = useAppData();
  const toast = useToast();
  const { user } = useAuth();
  const { batches: batchOptions } = useBatches();

  const [view, setView] = useState<View>("daily");
  const [date, setDate] = useState(todayISO());
  const [customPeriodOpen, setCustomPeriodOpen] = useState(false);
  const [useCustomRange, setUseCustomRange] = useState(false);
  const [customRange, setCustomRange] = useState<{ from: string; to: string }>({
    from: `${todayISO().slice(0, 7)}-01`,
    to: todayISO(),
  });
  const [batch, setBatch] = useState("all");
  const [moduleId, setModuleId] = useState("all");
  const [q, setQ] = useState("");

  const [historyId, setHistoryId] = useState<string | null>(null);

  const [bulkActing, setBulkActing] = useState(false);
  const [confirmBulkOpen, setConfirmBulkOpen] = useState(false);
  const [recentBulkRecords, setRecentBulkRecords] = useState<AttendanceRecord[]>([]);
  const [undoing, setUndoing] = useState(false);
  const [delTarget, setDelTarget] = useState<AttendanceRecord | null>(null);

  // Server state sync
  const [serverRoster, setServerRoster] = useState<DailyRosterEntry[] | null>(null);
  const [serverRecords, setServerRecords] = useState<AttendanceRecord[] | null>(null);
  const [dayClasses, setDayClasses] = useState<OnlineClassItem[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (view !== "daily") return;
    const controller = new AbortController();
    listOnlineClasses({ from: date, to: toISO(addDays(date, 1)) }, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) {
          setDayClasses(items.filter((c) => c.status !== "cancelled"));
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setDayClasses([]);
      });
    return () => controller.abort();
  }, [view, date]);

  const activeClasses = useMemo(
    () => dayClasses.filter((c) => isClassActiveInWindow(c, date, nowMs)),
    [dayClasses, date, nowMs],
  );

  // Only use valid modules defined in the database
  const availableModules = useMemo(() => {
    return modules
      .map((m) => ({ id: m.id, name: formatModuleName(m.name || m.id, modules), code: m.code }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [modules]);

  const matchesSelectedModule = useCallback(
    (candidate?: string) => {
      if (moduleId === "all") return true;
      if (!candidate) return false;
      const clean = candidate.trim().toLowerCase();
      const targetLower = moduleId.toLowerCase();
      if (clean === targetLower) return true;
      const selected = getModule(moduleId);
      if (selected?.code && clean === selected.code.toLowerCase()) return true;
      const resolved = resolveModule(candidate, modules);
      return Boolean(resolved && resolved.id.toLowerCase() === targetLower);
    },
    [moduleId, getModule, modules],
  );

  const range = useMemo(() => {
    if (view === "records" && useCustomRange) {
      const [a, b] =
        customRange.from <= customRange.to
          ? [customRange.from, customRange.to]
          : [customRange.to, customRange.from];
      return { from: a, to: b };
    }
    if (view === "daily") return { from: date, to: date };
    if (view === "weekly") {
      const s = startOfWeek(date);
      return { from: s, to: toISO(addDays(s, 6)) };
    }
    const y = Number(date.slice(0, 4)),
      m = Number(date.slice(5, 7));
    return { from: `${date.slice(0, 7)}-01`, to: toISO(new Date(y, m, 0)) };
  }, [view, date, useCustomRange, customRange]);

  // Refresh students, modules, and attendance from MongoDB on mount
  useEffect(() => {
    void Promise.allSettled([refreshStudents(), refreshAttendance(), refreshModules()]);
  }, [refreshStudents, refreshAttendance, refreshModules]);

  // Sync Daily Roster from server when date/filters change
  useEffect(() => {
    if (view !== "daily") return;
    let active = true;
    attendanceApi
      .getDailyRoster({
        date,
        moduleId: moduleId !== "all" ? moduleId : undefined,
        batch: batch !== "all" ? batch : undefined,
        search: q.trim() || undefined,
      })
      .then((res) => {
        if (active && res?.rows) {
          setServerRoster(res.rows);
        }
      })
      .catch(() => {
        if (active) setServerRoster(null);
      });
    return () => {
      active = false;
    };
  }, [view, date, moduleId, batch, q]);

  // Sync Attendance Records from server for charts & All Records tab
  useEffect(() => {
    if (view === "daily") return;
    let active = true;
    setServerRecords(null);
    attendanceApi
      .listRecords({
        from: range.from,
        to: range.to,
        moduleId: moduleId !== "all" ? moduleId : undefined,
        limit: 500,
      })
      .then((rows) => {
        if (active && Array.isArray(rows)) {
          setServerRecords(rows);
        }
      })
      .catch(() => {
        if (active) setServerRecords(null);
      });
    return () => {
      active = false;
    };
  }, [view, range.from, range.to, moduleId, attendance]);

  const scope = useMemo(() => {
    const s = q.trim().toLowerCase();
    return students.filter((x) => {
      if (batch !== "all" && x.batch !== batch) return false;
      if (moduleId !== "all" && !x.moduleIds.some((mid) => matchesSelectedModule(mid))) return false;
      if (!s) return true;
      const matchesStudent = x.fullName.toLowerCase().includes(s) || x.id.toLowerCase().includes(s);
      if (matchesStudent) return true;
      return x.moduleIds.some((mid) => {
        const m = resolveModule(mid, modules);
        return m && (m.name.toLowerCase().includes(s) || m.code.toLowerCase().includes(s));
      });
    });
  }, [students, batch, moduleId, matchesSelectedModule, q, modules]);
  const scopeIds = useMemo(() => new Set(scope.map((s) => s.id)), [scope]);

  const recs = useMemo(() => {
    const source = view === "daily" ? attendance : (serverRecords ?? attendance);
    return source.filter((a) => {
      const recDate = (a.date ?? "").slice(0, 10);
      if (recDate < range.from || recDate > range.to) return false;
      if (moduleId !== "all" && !matchesSelectedModule(a.moduleId)) return false;
      if (!scopeIds.has(a.studentId)) return false;
      const query = q.trim().toLowerCase();
      if (!query) return true;
      const student = getStudent(a.studentId);
      const mod = getModule(a.moduleId);
      const matchStudent =
        student?.fullName?.toLowerCase().includes(query) ||
        student?.id?.toLowerCase().includes(query) ||
        a.studentId.toLowerCase().includes(query);
      const matchMod =
        mod?.name?.toLowerCase().includes(query) ||
        mod?.code?.toLowerCase().includes(query) ||
        a.moduleId.toLowerCase().includes(query);
      return matchStudent || matchMod;
    });
  }, [view, serverRecords, attendance, range, scopeIds, moduleId, matchesSelectedModule, q, getStudent, getModule]);

  /* Daily roster rows (scoped to active scheduled class ±1h windows) */
  const rows = useMemo<Row[]>(() => {
    if (view !== "daily" || activeClasses.length === 0) return [];
    const map = new Map(attendance.filter((a) => (a.date ?? "").slice(0, 10) === date).map((a) => [a.id, a]));
    const raw: Row[] = [];
    const seenKeys = new Set<string>();

    const matchesActiveClass = (studentBatch: string | undefined, mod: Module): boolean => {
      const normBatch = (studentBatch ?? "").trim().toLowerCase();
      const modIdLower = mod.id.toLowerCase();
      const modCodeLower = (mod.code ?? "").toLowerCase();
      return activeClasses.some((c) => {
        const clsBatch = (c.batch ?? "").trim().toLowerCase();
        if (clsBatch && normBatch !== clsBatch) return false;
        const clsMod = (c.moduleId ?? "").trim().toLowerCase();
        if (!clsMod) return false;
        if (clsMod === modIdLower || (modCodeLower && clsMod === modCodeLower)) return true;
        const resolved = resolveModule(c.moduleId, modules);
        return Boolean(resolved && resolved.id.toLowerCase() === modIdLower);
      });
    };

    // Use server roster entries if available
    if (serverRoster !== null) {
      serverRoster.forEach((entry) => {
        if (
          moduleId !== "all" &&
          !matchesSelectedModule(entry.module.id) &&
          !matchesSelectedModule(entry.module.code)
        ) {
          return;
        }
        if (batch !== "all" && entry.student.batch && entry.student.batch !== batch) {
          return;
        }

        const studentObj = students.find((s) => s.id === entry.student.id) ?? {
          id: entry.student.id,
          fullName: entry.student.fullName,
          batch: entry.student.batch ?? "2026",
          email: entry.student.email ?? "",
          phone: entry.student.phone ?? "",
          dob: "2006-01-01",
          address: "Colombo",
          guardianName: "Parent",
          guardianPhone: "",
          ref: entry.student.id,
          moduleIds: [entry.module.id],
          enrollmentDate: date,
          status: "active" as const,
        };

        let moduleObj = resolveModule(entry.module.id, modules) ?? {
          id: entry.module.id,
          code: entry.module.code || entry.module.id,
          name: formatModuleName(entry.module.name || entry.module.id, modules),
          description: "",
          fee: 0,
          duration: "",
          teacherId: "",
          batches: [],
          status: "active" as const,
        };

        if (!moduleObj.name || moduleObj.name.startsWith("Mod_") || moduleObj.name.startsWith("mod_")) {
          moduleObj = { ...moduleObj, name: formatModuleName(moduleObj.name || moduleObj.id, modules) };
        }

        if (!matchesActiveClass(studentObj.batch, moduleObj)) {
          return;
        }

        const rowKey = `${studentObj.id}_${moduleObj.id}`;
        if (seenKeys.has(rowKey)) return;
        seenKeys.add(rowKey);

        const rec = map.get(`att_${studentObj.id}_${moduleObj.id}_${date}`) ?? (entry.record ?? undefined);
        raw.push({
          key: rowKey,
          student: studentObj,
          module: moduleObj,
          record: rec,
        });
      });
    } else {
      // Local calculation fallback
      scope.forEach((s) => {
        if (s.status !== "active") return;

        const studentModules = s.moduleIds
          .map((mid) => resolveModule(mid, modules))
          .filter((m): m is Module => {
            if (!m) return false;
            const isReal = modules.some((mod) => mod.id.toLowerCase() === m.id.toLowerCase());
            return isReal || !/^[0-9a-f]{6,}$/i.test(m.id.replace(/^mod_/i, ""));
          });

        const targetModules =
          studentModules.length > 0
            ? studentModules
            : s.moduleIds.map((mid) => resolveModule(mid, modules)).filter((m): m is Module => !!m);

        for (const module of targetModules) {
          if (moduleId !== "all" && !matchesSelectedModule(module.id) && !matchesSelectedModule(module.code)) continue;
          if (!matchesActiveClass(s.batch, module)) continue;

          const rowKey = `${s.id}_${module.id}`;
          if (seenKeys.has(rowKey)) continue;
          seenKeys.add(rowKey);

          raw.push({
            key: rowKey,
            student: s,
            module,
            record: map.get(`att_${s.id}_${module.id}_${date}`),
          });
        }
      });
    }

    const query = q.trim().toLowerCase();
    if (!query) return raw;

    return raw.filter((r) => {
      const matchName = r.student.fullName?.toLowerCase().includes(query);
      const matchId = r.student.id?.toLowerCase().includes(query);
      const matchEmail = r.student.email?.toLowerCase().includes(query);
      const matchBatch = r.student.batch?.toLowerCase().includes(query);
      const matchModuleName = r.module.name?.toLowerCase().includes(query);
      const matchModuleCode = r.module.code?.toLowerCase().includes(query);
      return matchName || matchId || matchEmail || matchBatch || matchModuleName || matchModuleCode;
    });
  }, [view, activeClasses, attendance, date, batch, serverRoster, students, modules, scope, moduleId, matchesSelectedModule, q]);

  const unmarked = rows.filter((r) => !r.record).length;

  /* Mark single attendance */
  const mark = async (s: Student, mid: string, status: AttendanceStatus, method: "manual" | "qr" = "manual") => {
    let res: "created" | "updated";
    try {
      res = await markAttendance(s.id, mid, date, status, method);
    } catch (err) {
      toast.error(`Attendance for ${s.fullName} was not saved: ${err instanceof Error ? err.message : "server error"}`);
      return;
    }
    const modCode = getModule(mid)?.code ?? "module";

    if (status === "absent") {
      createNotification({
        type: "attendance",
        title: "Student Marked Absent",
        subtitle: `${s.fullName} was marked absent for ${modCode} on ${date} by ${user?.fullName || "Staff"}.`,
        link: "/dashboard/attendance",
        targetRoles: ["super_admin", "student"],
        targetUserIds: [s.id],
        actorId: user?.id,
        metadata: { studentId: s.id, moduleId: mid, date, status },
      }).catch(() => {});
    }

    toast.success(
      `${s.fullName} marked ${status} in ${modCode} (${
        res === "created" ? "new record" : "updated"
      })`,
    );
  };

  /* Bulk mark all unmarked present (single bulk request with confirmation, error rollback, and undo) */
  const executeMarkAllUnmarked = async () => {
    setBulkActing(true);
    const prevServerRoster = serverRoster ? [...serverRoster] : null;
    try {
      const targetPairs = new Map<string, { moduleId: string; batch: string }>();
      rows
        .filter((r) => !r.record)
        .forEach((r) => {
          const pairKey = `${r.module.id}::${r.student.batch}`;
          if (!targetPairs.has(pairKey)) {
            targetPairs.set(pairKey, { moduleId: r.module.id, batch: r.student.batch });
          }
        });

      let count = 0;
      const records: AttendanceRecord[] = [];
      for (const pair of targetPairs.values()) {
        const res = await bulkMarkAttendance(date, pair.moduleId, pair.batch, "present");
        count += res?.count ?? 0;
        if (res?.records?.length) records.push(...res.records);
      }

      if (!count && records.length === 0) {
        throw new Error("No unmarked students were updated on the server");
      }

      setRecentBulkRecords(records);
      setConfirmBulkOpen(false);

      toast.success(
        `Marked ${count} unmarked student${count === 1 ? "" : "s"} present for ${formatShortDate(date)}`,
        records.length > 0
          ? {
              label: "Undo",
              onClick: () => handleUndoBulkMark(records),
            }
          : undefined,
      );

      // Re-sync server roster
      attendanceApi
        .getDailyRoster({
          date,
          moduleId: moduleId !== "all" ? moduleId : undefined,
          batch: batch !== "all" ? batch : undefined,
          search: q.trim() || undefined,
        })
        .then((r) => {
          if (r?.rows) setServerRoster(r.rows);
        })
        .catch(() => {});
    } catch (err) {
      // Rollback and preserve original state
      setConfirmBulkOpen(false);
      setRecentBulkRecords([]);
      setServerRoster(prevServerRoster);
      void refreshAttendance();

      const errorMsg =
        err instanceof Error && err.message
          ? err.message
          : "Failed to mark attendance. The server could not process the request.";
      toast.error(errorMsg);
    } finally {
      setBulkActing(false);
    }
  };

  const handleUndoBulkMark = async (recordsToUndo: AttendanceRecord[]) => {
    if (!recordsToUndo.length || undoing) return;
    setUndoing(true);
    const prevServerRoster = serverRoster ? [...serverRoster] : null;
    try {
      await undoBulkAttendance(recordsToUndo);
      setRecentBulkRecords([]);
      toast.info(`Undid bulk attendance for ${recordsToUndo.length} student${recordsToUndo.length === 1 ? "" : "s"}`);
      // Re-sync server roster
      attendanceApi
        .getDailyRoster({
          date,
          moduleId: moduleId !== "all" ? moduleId : undefined,
          batch: batch !== "all" ? batch : undefined,
          search: q.trim() || undefined,
        })
        .then((r) => {
          if (r?.rows) setServerRoster(r.rows);
        })
        .catch(() => {});
    } catch (err) {
      setServerRoster(prevServerRoster);
      void refreshAttendance();
      const errorMsg =
        err instanceof Error && err.message ? err.message : "Failed to undo bulk attendance";
      toast.error(errorMsg);
    } finally {
      setUndoing(false);
    }
  };

  /* Charts */
  const dayChart = useMemo(() => {
    if (view === "weekly") {
      return Array.from({ length: 7 }, (_, i) => {
        const d = toISO(addDays(range.from, i));
        const c = attendanceCounts(recs.filter((r) => (r.date ?? "").slice(0, 10) === d));
        return {
          label: addDays(range.from, i).toLocaleDateString("en-US", { weekday: "short", day: "numeric" }),
          ...c,
        };
      });
    }

    // In daily view, aggregate attendance statuses directly from active daily roster rows
    const map = new Map<string, { label: string; present: number; absent: number; late: number; excused: number }>();

    rows.forEach((r) => {
      if (!r.record?.status) return;
      const label = r.module.code ? r.module.code.split("-")[0] : r.module.name;
      const key = r.module.id || label;
      let entry = map.get(key);
      if (!entry) {
        entry = { label, present: 0, absent: 0, late: 0, excused: 0 };
        map.set(key, entry);
      }
      const st = r.record.status;
      if (st in entry) {
        entry[st as AttendanceStatus] += 1;
      }
    });

    return Array.from(map.values()).filter((x) => x.present + x.absent + x.late + x.excused > 0);
  }, [view, range, recs, rows]);

  const trend = useMemo(() => attendanceSeries(recs, range), [recs, range]);

  /* Daily Table Columns */
  const dailyCols = useMemo<Columns<Row>>(
    () => [
      {
        id: "student",
        header: "Student",
        accessorFn: (r) => r.student.fullName,
        cell: ({ row }) => (
          <div className="flex items-center gap-3">
            <Avatar name={row.original.student.fullName} size="sm" />
            <div className="min-w-0">
              <p className="truncate font-semibold">{row.original.student.fullName}</p>
              <p className="num text-[11px] text-muted">{row.original.student.id}</p>
            </div>
          </div>
        ),
      },
      {
        id: "batch",
        header: "Batch",
        accessorFn: (r) => r.student.batch || "—",
        cell: ({ row }) => (
          <span className="text-xs font-medium text-ink whitespace-nowrap">
            {row.original.student.batch || "—"}
          </span>
        ),
      },
      {
        id: "module",
        header: "Module",
        accessorFn: (r) => formatModuleName(r.module.name || r.module.id, modules),
        cell: ({ row }) => {
          const modName = formatModuleName(row.original.module.name || row.original.module.id, modules);
          const modCode = row.original.module.code;
          return (
            <div className="flex flex-col">
              <span className="font-semibold text-xs text-ink truncate max-w-[190px]">
                {modName}
              </span>
              {modCode && modCode !== modName && !modCode.startsWith("Mod_") && !modCode.startsWith("mod_") && (
                <span className="text-[10px] text-muted font-mono">{modCode}</span>
              )}
            </div>
          );
        },
      },
      {
        id: "date",
        header: "Date",
        cell: () => (
          <span className="num font-semibold text-xs text-ink/80 whitespace-nowrap bg-surface-2 px-2.5 py-1 rounded-md border border-line">
            {formatShortDate(date)}
          </span>
        ),
      },
      {
        id: "status",
        header: "Status",
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex flex-wrap gap-1">
            {STATUSES.map((s) => (
              <button
                key={s}
                onClick={() => mark(row.original.student, row.original.module.id, s)}
                className={cn(
                  "cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-semibold capitalize transition active:scale-95 select-none",
                  row.original.record?.status === s ? ST_ACTIVE[s] : "bg-surface-2 text-muted hover:text-ink hover:bg-surface-3",
                )}
              >
                {s}
              </button>
            ))}
          </div>
        ),
      },
      {
        id: "method",
        header: "Source",
        accessorFn: (r) => r.record?.method ?? "—",
        cell: ({ row }) => {
          const method = row.original.record?.method;
          if (!method) return <span className="text-xs text-muted">—</span>;
          return (
            <span className="inline-flex items-center gap-1 text-xs capitalize text-muted bg-surface-2 px-2 py-0.5 rounded-md">
              {method === "qr" && <ScanLine className="h-3 w-3 text-brand" />}
              {method}
            </span>
          );
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [date, attendance, rows],
  );

  /* Records Table Columns */
  const recordCols = useMemo<Columns<AttendanceRecord>>(
    () => [
      {
        accessorKey: "date",
        header: "Date",
        cell: (c) => <span className="text-sm font-medium">{formatShortDate(c.getValue() as string)}</span>,
      },
      {
        id: "student",
        header: "Student",
        accessorFn: (r) => getStudent(r.studentId)?.fullName ?? r.studentId,
        cell: ({ row }) => (
          <div>
            <p className="font-semibold">{getStudent(row.original.studentId)?.fullName ?? row.original.studentId}</p>
            <p className="num text-[11px] text-muted">{row.original.studentId}</p>
          </div>
        ),
      },
      {
        id: "batch",
        header: "Batch",
        accessorFn: (r) => getStudent(r.studentId)?.batch ?? "—",
        cell: ({ row }) => (
          <span className="text-xs font-medium text-ink whitespace-nowrap">
            {getStudent(row.original.studentId)?.batch ?? "—"}
          </span>
        ),
      },
      {
        id: "module",
        header: "Module",
        accessorFn: (r) => formatModuleName(r.moduleId, modules),
        cell: ({ row }) => (
          <Badge tone="primary">{formatModuleName(row.original.moduleId, modules)}</Badge>
        ),
      },
      {
        accessorKey: "method",
        header: "Source",
        cell: (c) => (
          <span className="inline-flex items-center gap-1 text-xs capitalize text-muted bg-surface-2 px-2 py-0.5 rounded-md">
            {(c.getValue() as string) === "qr" && <ScanLine className="h-3 w-3 text-brand" />}
            {c.getValue() as string}
          </span>
        ),
      },
      {
        id: "status",
        header: "Status",
        accessorFn: (r) => r.status,
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
      {
        id: "actions",
        header: "",
        enableSorting: false,
        cell: ({ row }) => (
          <button
            onClick={() => setDelTarget(row.original)}
            aria-label="Delete attendance record"
            className="rounded-lg p-1 text-muted hover:text-navy dark:hover:text-secondary transition"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [students, modules],
  );

  const sortedRecs = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    const sorted = [...recs].sort((a, b) => b.date.localeCompare(a.date));
    for (const r of sorted) {
      const key = `${r.studentId}_${r.moduleId}_${r.date}`;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, r);
      } else {
        const isExistingReal = modules.some((m) => m.id.toLowerCase() === existing.moduleId.toLowerCase());
        const isCurrentReal = modules.some((m) => m.id.toLowerCase() === r.moduleId.toLowerCase());
        const isExistingOrphan =
          !isExistingReal && /^[0-9a-f]{6,}$/i.test(existing.moduleId.replace(/^mod_/i, ""));
        const isCurrentOrphan =
          !isCurrentReal && /^[0-9a-f]{6,}$/i.test(r.moduleId.replace(/^mod_/i, ""));
        if (isExistingOrphan && !isCurrentOrphan) {
          map.set(key, r);
        }
      }
    }
    return Array.from(map.values());
  }, [recs]);

  /* Export XLSX */
  const exportXlsx = () => {
    const data = sortedRecs.map((r) => {
      const s = getStudent(r.studentId);
      return {
        Date: r.date,
        "Student ID": r.studentId,
        Student: s?.fullName,
        Batch: s?.batch,
        Module: formatModuleName(r.moduleId, modules),
        Status: r.status,
        Source: r.method,
      };
    });
    if (!data.length) return toast.error("No attendance records to export for this selection");
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Attendance");
    XLSX.writeFile(wb, `attendance_${range.from}_to_${range.to}.xlsx`);
    toast.success(`Exported ${data.length} attendance records`);
  };

  const historyStudent = historyId ? getStudent(historyId) : undefined;

  const filterSuffix = `${batch !== "all" ? ` · Batch: ${batch}` : ""}${
    moduleId !== "all"
      ? ` · Module: ${availableModules.find((m) => m.id === moduleId)?.name ?? formatModuleName(moduleId, modules)}`
      : ""
  }`;

  return (
    <>
      <PageHeader
        title="Attendance"
        description="Daily roster, batch marking, student verification and real-time attendance analytics."
        actions={
          <Link to={moduleId !== "all" ? `/dashboard/qr-scanner?moduleId=${moduleId}` : "/dashboard/qr-scanner"}>
            <Button variant="secondary">
              <ScanLine className="h-4 w-4" /> QR Scanner
            </Button>
          </Link>
        }
      />

      {/* Tabs & View switcher */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={view}
          onChange={setView}
          items={[
            { id: "daily", label: "Daily Roster" },
            { id: "weekly", label: "Weekly Summary" },
            { id: "monthly", label: "Monthly Trends" },
            { id: "records", label: "All Records" },
          ]}
        />
        <p className="text-xs font-semibold text-muted bg-surface-2 px-3 py-1 rounded-xl border border-line">
          {view === "daily"
            ? formatShortDate(date)
            : `${formatShortDate(range.from)} – ${formatShortDate(range.to)}`}
        </p>
      </div>

      {/* Charts */}
      {view !== "records" && (
        <div className="mb-6">
          <Card>
            <CardHeader
              title={
                view === "monthly"
                  ? "Daily attendance rate"
                  : view === "weekly"
                  ? "Attendance by day"
                  : "Attendance by module"
              }
              subtitle={
                view === "monthly"
                  ? "Present + late share of marked students"
                  : "Stacked by status across active modules"
              }
              action={
                view !== "monthly" ? (
                  <ChartLegend items={STATUSES.map((s) => ({ label: s, color: ST_COLOR[s] }))} />
                ) : undefined
              }
            />
            <div className="h-64 p-4 pt-2">
              {(view === "monthly" ? recs.length === 0 : dayChart.length === 0) ? (
                <div className="flex h-full items-center justify-center text-sm text-muted">
                  No attendance data for this selection
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  {view === "monthly" ? (
                    <AreaChart data={trend} margin={{ left: -15, right: 8, top: 8 }}>
                      <defs>
                        <linearGradient id="rateFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#345BC1" stopOpacity={0.4} />
                          <stop offset="100%" stopColor="#79C8FA" stopOpacity={0.05} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid {...gridProps} />
                      <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={false} minTickGap={16} />
                      <YAxis domain={[0, 100]} tick={axisTick} tickLine={false} axisLine={false} unit="%" />
                      <Tooltip content={<ChartTooltip suffix="%" />} />
                      <Area
                        type="monotone"
                        dataKey="rate"
                        name="Rate"
                        stroke="#345BC1"
                        strokeWidth={2.5}
                        fill="url(#rateFill)"
                      />
                    </AreaChart>
                  ) : (
                    <BarChart data={dayChart} margin={{ left: -15, right: 8, top: 8 }}>
                      <CartesianGrid {...gridProps} />
                      <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={false} />
                      <YAxis tick={axisTick} tickLine={false} axisLine={false} allowDecimals={false} />
                      <Tooltip content={<ChartTooltip />} cursor={cursorStyle} />
                      {STATUSES.map((s, i) => (
                        <Bar
                          key={s}
                          dataKey={s}
                          name={s}
                          stackId="a"
                          fill={ST_COLOR[s]}
                          radius={i === STATUSES.length - 1 ? [6, 6, 0, 0] : 0}
                        />
                      ))}
                    </BarChart>
                  )}
                </ResponsiveContainer>
              )}
            </div>
          </Card>
        </div>
      )}

      {/* Date Navigation & Filters Toolbar */}
      <Card className="mb-6 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end">
          <Field
            label={view === "weekly" ? "Week" : view === "monthly" ? "Month" : "Date"}
          >
            {view === "records" ? (
              <Button
                type="button"
                variant={customPeriodOpen || useCustomRange ? "primary" : "secondary"}
                onClick={() => setCustomPeriodOpen((v) => !v)}
                className="w-full justify-between font-mono text-xs"
              >
                <span className="flex items-center gap-2 truncate">
                  <Calendar className="h-3.5 w-3.5 shrink-0" />
                  {useCustomRange
                    ? `${formatShortDate(range.from)} – ${formatShortDate(range.to)}`
                    : "Custom"}
                </span>
              </Button>
            ) : view === "weekly" ? (
              <Input
                type="week"
                value={toWeekInput(date)}
                max={toWeekInput(todayISO())}
                onChange={(e) => e.target.value && setDate(fromWeekInput(e.target.value))}
                className="w-full text-center font-mono text-xs"
              />
            ) : view === "monthly" ? (
              <Input
                type="month"
                value={date.slice(0, 7)}
                max={todayISO().slice(0, 7)}
                onChange={(e) => e.target.value && setDate(`${e.target.value}-01`)}
                className="w-full text-center font-mono text-xs"
              />
            ) : (
              <Input
                type="date"
                value={date}
                max={todayISO()}
                onChange={(e) => e.target.value && setDate(e.target.value)}
                className="w-full text-center font-mono text-xs"
              />
            )}
          </Field>

          <Field label="Batch">
            <Select value={batch} onChange={(e) => setBatch(e.target.value)}>
              <option value="all">All batches</option>
              {batchOptions.map((b) => (
                <option key={b}>{b}</option>
              ))}
            </Select>
          </Field>

          <Field label="Module / class">
            <Select value={moduleId} onChange={(e) => setModuleId(e.target.value)}>
              <option value="all">All modules</option>
              {availableModules.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} {m.code && m.code !== m.name ? `(${m.code})` : ""}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Search" className="sm:col-span-2 lg:col-span-2">
            <SearchInput placeholder="Name, ID, or subject…" value={q} onChange={(e) => setQ(e.target.value)} />
          </Field>
        </div>

        {view === "records" && customPeriodOpen && (
          <div className="mt-3 flex flex-wrap items-end gap-3 border-t border-line pt-3">
            <Field label="From date">
              <Input
                type="date"
                value={customRange.from}
                max={todayISO()}
                onChange={(e) => {
                  if (!e.target.value) return;
                  setCustomRange((prev) => ({ ...prev, from: e.target.value }));
                  setUseCustomRange(true);
                }}
                className="w-40 font-mono text-xs"
              />
            </Field>
            <Field label="To date">
              <Input
                type="date"
                value={customRange.to}
                max={todayISO()}
                onChange={(e) => {
                  if (!e.target.value) return;
                  setCustomRange((prev) => ({ ...prev, to: e.target.value }));
                  setUseCustomRange(true);
                }}
                className="w-40 font-mono text-xs"
              />
            </Field>
            {useCustomRange && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setUseCustomRange(false)}
              >
                Reset period
              </Button>
            )}
          </div>
        )}
      </Card>

      {/* Main Table Card */}
      <Card>
        <CardHeader
          title={view === "daily" ? "Mark attendance" : "Attendance records"}
          subtitle={
            view === "daily"
              ? `${rows.length} class entries · ${unmarked} unmarked · Target date: ${formatShortDate(date)}${filterSuffix}`
              : `${sortedRecs.length} total records · ${formatShortDate(range.from)} – ${formatShortDate(range.to)}${filterSuffix}`
          }
          action={
            <div className="flex flex-wrap items-center gap-2">
              {view === "daily" && unmarked > 0 && (
                <Button size="sm" variant="soft" onClick={() => setConfirmBulkOpen(true)} disabled={bulkActing}>
                  <CheckCheck className="h-3.5 w-3.5" />
                  {bulkActing ? "Marking…" : `Mark ${unmarked} unmarked present`}
                </Button>
              )}
              <Button size="sm" onClick={exportXlsx}>
                <Download className="h-3.5 w-3.5" /> Export Report
              </Button>
            </div>
          }
          className="pb-4"
        />

        {/* Undo / Recovery Banner for recent bulk mark action */}
        {recentBulkRecords.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-primary/20 bg-primary/5 px-5 py-2.5 text-xs sm:text-sm">
            <div className="flex items-center gap-2 text-ink">
              <CheckCircle2 className="h-4 w-4 text-primary dark:text-secondary shrink-0" />
              <span>
                Marked <strong>{recentBulkRecords.length}</strong> unmarked students present for {formatShortDate(date)}.
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => handleUndoBulkMark(recentBulkRecords)}
                disabled={undoing}
                className="h-7 px-2.5 text-xs"
              >
                <RotateCcw className="mr-1 h-3 w-3" />
                {undoing ? "Undoing…" : "Undo"}
              </Button>
              <button
                onClick={() => setRecentBulkRecords([])}
                className="rounded p-1 text-muted hover:text-ink"
                aria-label="Dismiss"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {view === "daily" && (
          <>
            {dayClasses.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface-2/40 px-5 py-2.5 text-xs">
                <span className="font-semibold text-muted">
                  {activeClasses.length > 0 ? "Active class window:" : "Scheduled today:"}
                </span>
                {(activeClasses.length > 0 ? activeClasses : dayClasses).map((c) => {
                  const sMs = new Date(c.start).getTime();
                  const eMs = new Date(c.end).getTime();
                  const winLabel =
                    !Number.isNaN(sMs) && !Number.isNaN(eMs)
                      ? `${fmtClock(sMs - ONE_HOUR_MS)} – ${fmtClock(eMs)}`
                      : "";
                  return (
                    <Badge key={c.id} tone={activeClasses.includes(c) ? "primary" : "neutral"}>
                      {c.batch} · {formatModuleName(c.moduleId, modules)}
                      {winLabel ? ` (${winLabel})` : ""}
                    </Badge>
                  );
                })}
              </div>
            )}
            <DataTable
              data={rows}
              columns={dailyCols}
              pageSize={10}
              emptyTitle={activeClasses.length === 0 ? "No active class in this time window" : "No class entries"}
              emptyText={
                activeClasses.length === 0
                  ? dayClasses.length === 0
                    ? "No classes are scheduled for this date."
                    : "Attendance opens 1 hour before class start until class end."
                  : "No active students are registered for this class."
              }
            />
          </>
        )}

        {(view === "weekly" || view === "monthly" || view === "records") && (
          <DataTable data={sortedRecs} columns={recordCols} pageSize={10} emptyTitle="No attendance records" />
        )}
      </Card>

      {/* Student History Modal */}
      {historyStudent && (
        <HistoryModal key={historyStudent.id} student={historyStudent} onClose={() => setHistoryId(null)} />
      )}

      {/* Delete Record Confirmation */}
      <ConfirmDialog
        open={!!delTarget}
        title="Delete attendance record?"
        text={`This will undo the ${delTarget?.status} record for student ${delTarget?.studentId} on ${delTarget?.date}.`}
        confirmLabel="Delete record"
        confirmVariant="danger"
        onConfirm={async () => {
          if (delTarget) {
            try {
              await deleteAttendanceRecord(delTarget.id);
              toast.success("Attendance record removed");
            } catch {
              toast.error("Could not remove the record. Please try again.");
            }
            setDelTarget(null);
          }
        }}
        onClose={() => setDelTarget(null)}
      />

      {/* Bulk Mark Unmarked Confirmation Dialog */}
      <ConfirmDialog
        open={confirmBulkOpen}
        title="Mark All Unmarked Present?"
        text={`Are you sure you want to mark ${unmarked} unmarked student${
          unmarked === 1 ? "" : "s"
        } as present for ${formatShortDate(date)}${
          moduleId !== "all"
            ? ` in ${availableModules.find((m) => m.id === moduleId)?.name ?? moduleId}`
            : ""
        }? You can undo this action immediately after.`}
        confirmLabel={`Mark ${unmarked} Present`}
        confirmLoadingLabel="Marking…"
        confirmVariant="primary"
        loading={bulkActing}
        onConfirm={executeMarkAllUnmarked}
        onClose={() => setConfirmBulkOpen(false)}
      />
    </>
  );
}
