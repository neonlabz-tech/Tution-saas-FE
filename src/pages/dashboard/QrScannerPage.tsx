import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";
import {
  AlertCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  Flashlight,
  History,
  Keyboard,
  RefreshCw,
  ScanLine,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { AttendanceRecord, Student, StudentPaymentStatus } from "@/types";
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  Input,
  PageHeader,
  Select,
  StatusBadge,
  Switch,
} from "@/components/ui/primitives";
import { ScanResult } from "@/components/qr/ScanResult";
import { useToast } from "@/components/ui/toast";
import { useAppData, formatModuleName } from "@/hooks/useAppData";
import { attendanceApi, type VerifyQrResponse } from "@/lib/api";
import { parseQrPayload, playScanFeedback, todayISO } from "@/lib/utils";

const READER_ID = "eduflow-qr-reader";

interface RecentScan {
  id: string;
  name: string;
  status: "Present" | "Duplicate" | "Verified" | "Not Enrolled" | "Failed";
  ok: boolean;
  at: string;
}

export default function QrScannerPage() {
  const { students, modules, classes, attendance, getModule, markAttendance, refreshStudents } = useAppData();
  const toast = useToast();

  useEffect(() => {
    void refreshStudents();
  }, [refreshStudents]);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const runningRef = useRef(false);

  const [scanning, setScanning] = useState(false);
  const [starting, setStarting] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [cameras, setCameras] = useState<Array<{ id: string; label: string }>>([]);
  const [selectedCameraId, setSelectedCameraId] = useState("");
  const [soundEnabled, setSoundEnabled] = useState(() => {
    try {
      return localStorage.getItem("tudy_qr_sound") !== "0";
    } catch {
      return true;
    }
  });
  const [autoStart, setAutoStart] = useState(() => {
    try {
      return localStorage.getItem("tudy_qr_autostart") === "1";
    } catch {
      return false;
    }
  });
  const [torchOn, setTorchOn] = useState(false);
  const [scanFlash, setScanFlash] = useState<"success" | "error" | null>(null);
  const qrFileInputRef = useRef<HTMLInputElement | null>(null);

  const triggerFeedback = useCallback(
    (kind: "success" | "warning" | "error") => {
      if (soundEnabled) playScanFeedback(kind);
      setScanFlash(kind === "success" ? "success" : "error");
      window.setTimeout(() => setScanFlash(null), 900);
    },
    [soundEnabled],
  );

  const toggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("tudy_qr_sound", next ? "1" : "0");
      } catch {}
      return next;
    });
  };

  const toggleAutoStart = (next: boolean) => {
    setAutoStart(next);
    try {
      localStorage.setItem("tudy_qr_autostart", next ? "1" : "0");
    } catch {}
  };

  const toggleTorch = async () => {
    try {
      const video = document.querySelector(`#${READER_ID} video`) as HTMLVideoElement | null;
      const stream = video?.srcObject as MediaStream | null;
      const track = stream?.getVideoTracks()[0];
      if (!track) return;
      const next = !torchOn;
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorchOn(next);
    } catch {
      toast.info("Flashlight is not supported on this camera.");
    }
  };

  // Require manual module selection before marking present (prevent automatic mark on scan)
  const [autoMark] = useState(false);

  type ScannedStudent = Student & {
    feeTotal?: number;
    paidTotal?: number;
    outstanding?: number;
    paymentStatus?: StudentPaymentStatus;
    paymentMonth?: string;
    currentMonthFee?: number;
    currentMonthPaid?: number;
    currentMonthPending?: number;
    lastMonth?: string;
    previousMonthFee?: number;
    lastMonthPaid?: number;
    lastMonthPending?: number;
    enrolledLastMonth?: boolean;
    totalMonthlyOutstanding?: number;
  };

  const [result, setResult] = useState<ScannedStudent | null>(null);
  const [verifyData, setVerifyData] = useState<VerifyQrResponse | null>(null);
  const [error, setError] = useState("");
  const [manual, setManual] = useState("");
  const [recent, setRecent] = useState<RecentScan[]>([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  // Suggestions matching the typed query (min 2 characters)
  const suggestions = useMemo(() => {
    const q = manual.trim().toLowerCase();
    if (q.length < 2) return [];
    return students
      .filter((s) => s.status === "active")
      .filter((s) => {
        return (
          s.fullName.toLowerCase().includes(q) ||
          s.id.toLowerCase().includes(q) ||
          (s.phone && s.phone.includes(q)) ||
          (s.email && s.email.toLowerCase().includes(q)) ||
          (s.batch && s.batch.toLowerCase().includes(q))
        );
      })
      .slice(0, 6);
  }, [students, manual]);

  // Close dropdown on outside click
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  // Camera list is populated only on user-initiated start
  const stop = useCallback(async () => {
    const sc = scannerRef.current;
    if (sc && runningRef.current) {
      runningRef.current = false;
      try {
        await sc.stop();
        sc.clear();
      } catch {
        /* already stopped */
      }
    }
    setScanning(false);
  }, []);

  const resolve = useCallback(
    async (raw: string) => {
      const code = parseQrPayload(raw);
      const at = new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
      const today = todayISO();

      // Find local student if possible to check enrollments
      const local = students.find(
        (s) => s.ref === code || s.id.toLowerCase() === code.toLowerCase(),
      );

      const studentMids = local?.moduleIds ?? [];
      const validStudentMids = studentMids.filter(
        (mid) => Boolean(getModule(mid)) || !/^[0-9a-f]{6,}$/i.test(mid.replace(/^mod_/i, "")),
      );

      // Determine target subject for multi-subject students:
      let targetModule: string | undefined = undefined;

      if (validStudentMids.length > 0) {
        // Multi-subject student handling:
        // 1. Check if an active/scheduled class exists today for one of the student's enrolled modules
        const todayClass = classes.find((c) => {
          if (c.status === "cancelled") return false;
          const cDate = c.start.slice(0, 10);
          return (
            cDate === today &&
            validStudentMids.some(
              (mid) =>
                mid.toLowerCase() === c.moduleId.toLowerCase() ||
                getModule(mid)?.code?.toLowerCase() === c.moduleId.toLowerCase(),
            )
          );
        });

        // 2. Check today's attendance records to find which enrolled modules are already marked
        const markedMidsToday = new Set(
          attendance
            .filter(
              (a) =>
                (a.studentId === local?.id || a.studentId.toLowerCase() === code.toLowerCase()) &&
                a.date === today &&
                a.status === "present",
            )
            .map((a) => a.moduleId.toLowerCase()),
        );

        const unmarkedMids = validStudentMids.filter(
          (mid) =>
            !markedMidsToday.has(mid.toLowerCase()) &&
            !markedMidsToday.has(getModule(mid)?.id?.toLowerCase() ?? ""),
        );

        if (
          todayClass &&
          unmarkedMids.some(
            (mid) =>
              mid.toLowerCase() === todayClass.moduleId.toLowerCase() ||
              getModule(mid)?.id?.toLowerCase() === todayClass.moduleId.toLowerCase(),
          )
        ) {
          targetModule = todayClass.moduleId;
        } else if (unmarkedMids.length > 0) {
          targetModule = unmarkedMids[0];
        } else {
          targetModule = validStudentMids[0];
        }
      }

      try {
        const verifyRes = await attendanceApi.verifyQr({
          code,
          moduleId: targetModule,
          date: today,
        });

        setVerifyData(verifyRes);

        // Find or build student object
        const baseStudent: Student = local ?? {
          id: verifyRes.student.id,
          ref: verifyRes.student.ref,
          fullName: verifyRes.student.fullName,
          email: verifyRes.student.email ?? "",
          phone: verifyRes.student.phone ?? "",
          dob: "2006-01-01",
          address: "Colombo, Sri Lanka",
          guardianName: "Guardian",
          guardianPhone: verifyRes.student.phone ?? "",
          batch: verifyRes.student.batch ?? "2026",
          status: (verifyRes.student.status as Student["status"]) ?? "active",
          moduleIds: verifyRes.student.moduleIds ?? [],
          enrollmentDate: today,
        };

        const currentStudent: ScannedStudent = {
          ...baseStudent,
          feeTotal: verifyRes.student.feeTotal,
          paidTotal: verifyRes.student.paidTotal,
          outstanding: verifyRes.student.outstanding,
          paymentStatus: verifyRes.student.paymentStatus,
          paymentMonth: verifyRes.student.paymentMonth,
          currentMonthFee: verifyRes.student.currentMonthFee,
          currentMonthPaid: verifyRes.student.currentMonthPaid,
          currentMonthPending: verifyRes.student.currentMonthPending,
          lastMonth: verifyRes.student.lastMonth,
          previousMonthFee: verifyRes.student.previousMonthFee,
          lastMonthPaid: verifyRes.student.lastMonthPaid,
          lastMonthPending: verifyRes.student.lastMonthPending,
          enrolledLastMonth: verifyRes.student.enrolledLastMonth,
          totalMonthlyOutstanding: verifyRes.student.totalMonthlyOutstanding,
        };

        if (currentStudent.status !== "active") {
          triggerFeedback("error");
          toast.error(`${currentStudent.fullName} is ${currentStudent.status}. QR attendance is rejected.`);
          setError(`${currentStudent.fullName} is ${currentStudent.status}. Attendance can only be recorded for active students.`);
          setResult(null);
          setVerifyData(null);
          const entry: RecentScan = {
            id: currentStudent.id,
            name: currentStudent.fullName,
            status: "Failed",
            ok: false,
            at,
          };
          setRecent((r) => [entry, ...r].slice(0, 10));
          return false;
        }

        setResult(currentStudent);
        setError("");

        // Check enrollment if module selected
        if (targetModule && verifyRes.enrolledInModule === false) {
          triggerFeedback("warning");
          const modName = formatModuleName(targetModule, modules);
          toast.error(
            `${currentStudent.fullName} is not enrolled in ${modName}`,
          );
          const entry: RecentScan = {
            id: currentStudent.id,
            name: currentStudent.fullName,
            status: "Not Enrolled",
            ok: false,
            at,
          };
          setRecent((r) => [entry, ...r].slice(0, 10));
          return false;
        }

        // Check if student was already marked today in this module
        if (verifyRes.alreadyMarked) {
          triggerFeedback("warning");
          const modName = formatModuleName(targetModule, modules);
          const method = verifyRes.existingAttendance?.method ?? "manual";
          toast.info(
            `${currentStudent.fullName} is already marked for today in ${modName} (via ${method})`,
          );
          const entry: RecentScan = {
            id: currentStudent.id,
            name: currentStudent.fullName,
            status: "Duplicate",
            ok: true,
            at,
          };
          setRecent((r) => [entry, ...r].slice(0, 10));
          return true;
        }

        // Auto-mark present if enabled
        const moduleToMark = targetModule ?? currentStudent.moduleIds[0];
        if (autoMark && moduleToMark) {
          const modName = formatModuleName(moduleToMark, modules);
          try {
            await attendanceApi.markQr({
              code: currentStudent.id,
              moduleId: moduleToMark,
              date: today,
              status: "present",
            });
            await markAttendance(currentStudent.id, moduleToMark, today, "present", "qr").catch(() => {});
            triggerFeedback("success");
            toast.success(
              `Marked ${currentStudent.fullName} present in ${modName}`,
            );
            const entry: RecentScan = {
              id: currentStudent.id,
              name: currentStudent.fullName,
              status: "Present",
              ok: true,
              at,
            };
            setRecent((r) => [entry, ...r].slice(0, 10));
          } catch (markErr) {
            triggerFeedback("error");
            toast.error(
              `Attendance for ${currentStudent.fullName} was not saved: ${markErr instanceof Error ? markErr.message : "server error"}`,
            );
            setRecent((r) => [{ id: currentStudent.id, name: currentStudent.fullName, status: "Failed" as const, ok: false, at }, ...r].slice(0, 10));
            return false;
          }
        } else {
          triggerFeedback("success");
          toast.success(`Verified ${currentStudent.fullName}. Select module to mark attendance.`);
          const entry: RecentScan = {
            id: currentStudent.id,
            name: currentStudent.fullName,
            status: "Verified",
            ok: true,
            at,
          };
          setRecent((r) => [entry, ...r].slice(0, 10));
        }

        return true;
      } catch (err) {
        // Fallback to local students search if offline
        const local = students.find(
          (s) => s.ref === code || s.id.toLowerCase() === code.toLowerCase(),
        );

        if (local) {
          setResult(local);
          setVerifyData(null);
          setError("");

          const moduleToMark = targetModule ?? local.moduleIds[0];
          if (autoMark && moduleToMark) {
            try {
              await markAttendance(local.id, moduleToMark, todayISO(), "present", "qr");
            } catch {
              triggerFeedback("error");
              toast.error(`Attendance for ${local.fullName} was not saved. Check the connection and scan again.`);
              setRecent((r) => [{ id: local.id, name: local.fullName, status: "Failed" as const, ok: false, at }, ...r].slice(0, 10));
              return false;
            }
            triggerFeedback("success");
            toast.success(`Marked ${local.fullName} present`);
            const entry: RecentScan = {
              id: local.id,
              name: local.fullName,
              status: "Present",
              ok: true,
              at,
            };
            setRecent((r) => [entry, ...r].slice(0, 10));
          } else {
            triggerFeedback("success");
            toast.success(`Verified ${local.fullName}. Select module to mark attendance.`);
            const entry: RecentScan = {
              id: local.id,
              name: local.fullName,
              status: "Verified",
              ok: true,
              at,
            };
            setRecent((r) => [entry, ...r].slice(0, 10));
          }
          return true;
        }

        const msg = err instanceof Error ? err.message : "Unrecognised QR code";
        triggerFeedback("error");
        setResult(null);
        setVerifyData(null);
        setError(msg || "This QR code or query does not match any student record.");
        const failedEntry: RecentScan = {
          id: code.slice(0, 12),
          name: "Unknown code",
          status: "Failed",
          ok: false,
          at,
        };
        setRecent((r) => [failedEntry, ...r].slice(0, 10));
        toast.error(msg);
        return false;
      }
    },
    [students, modules, classes, attendance, getModule, autoMark, markAttendance, toast],
  );

  const handleSelectStudent = useCallback(
    (student: Student) => {
      setManual("");
      setDropdownOpen(false);
      setSelectedIndex(-1);
      void resolve(student.id);
    },
    [resolve],
  );

  const start = async () => {
    setCameraError("");
    setError("");
    setResult(null);
    setVerifyData(null);
    setStarting(true);

    try {
      let targetCamId = selectedCameraId;
      if (cameras.length === 0) {
        try {
          const devs = await Html5Qrcode.getCameras();
          if (devs && devs.length > 0) {
            setCameras(devs.map((d) => ({ id: d.id, label: d.label || `Camera ${d.id.slice(0, 4)}` })));
            if (!targetCamId) {
              const back = devs.find((d) => /back|rear|environment/i.test(d.label));
              targetCamId = back ? back.id : devs[0].id;
              setSelectedCameraId(targetCamId);
            }
          }
        } catch {
          /* Fall back to standard environment camera */
        }
      }

      const sc = scannerRef.current ?? new Html5Qrcode(READER_ID);
      scannerRef.current = sc;

      const cameraConfig = targetCamId
        ? { deviceId: { exact: targetCamId } }
        : { facingMode: "environment" };

      await sc.start(
        cameraConfig,
        { fps: 15, qrbox: { width: 250, height: 250 } },
        (text) => {
          void resolve(text);
          void stop();
        },
        () => undefined,
      );

      runningRef.current = true;
      setScanning(true);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/permission|denied|notallowed/i.test(msg)) {
        setCameraError(
          "Camera permission was denied. Please allow camera permissions in your browser's site settings or address bar, then click Retry.",
        );
      } else if (/notfound|device/i.test(msg)) {
        setCameraError("No camera device was detected on your system. Use manual ID entry below to look up students.");
      } else {
        setCameraError("Could not access the camera. Ensure no other application is using it and click Retry.");
      }
      triggerFeedback("error");
      toast.error("Could not start camera scanner");
    } finally {
      setStarting(false);
    }
  };

  useEffect(() => {
    if (autoStart && !runningRef.current) {
      void start();
    }
    return () => {
      const sc = scannerRef.current;
      if (sc && runningRef.current) {
        runningRef.current = false;
        sc.stop().then(() => sc.clear()).catch(() => undefined);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleQrImageUpload = async (file: File | undefined) => {
    if (!file) return;
    try {
      const sc = scannerRef.current ?? new Html5Qrcode(READER_ID);
      scannerRef.current = sc;
      const text = await sc.scanFile(file, true);
      triggerFeedback("success");
      await resolve(text);
    } catch {
      triggerFeedback("error");
      toast.error("No valid QR code found in the selected image.");
    } finally {
      if (qrFileInputRef.current) qrFileInputRef.current.value = "";
    }
  };

  return (
    <>
      <PageHeader
        title="QR Scanner"
        description="Fast contactless attendance marking & student verification using high-speed QR camera scanning."
      />

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Left Column: Camera Viewfinder & Manual Entry */}
        <div className="space-y-6">
          <Card className="overflow-hidden border border-line">
            <CardHeader
              title={
                <span className="flex items-center gap-2">
                  <Camera className="h-4 w-4 text-brand" />
                  Camera scanner
                  {scanning && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 animate-pulse">
                      ● Live
                    </span>
                  )}
                </span>
              }
              subtitle="Align student QR code within the frame or upload a QR image"
              action={
                <div className="flex flex-wrap items-center gap-2">
                  {cameras.length > 1 && (
                    <div className="w-36 sm:w-40">
                      <Select
                        value={selectedCameraId}
                        onChange={(e) => setSelectedCameraId(e.target.value)}
                        aria-label="Select camera"
                      >
                        {cameras.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label}
                          </option>
                        ))}
                      </Select>
                    </div>
                  )}
                  <Button
                    size="icon"
                    variant="secondary"
                    onClick={toggleSound}
                    aria-label={soundEnabled ? "Mute scan sound" : "Unmute scan sound"}
                    title={soundEnabled ? "Sound On" : "Sound Muted"}
                  >
                    {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4 text-muted" />}
                  </Button>
                  {scanning && (
                    <>
                      <Button
                        size="icon"
                        variant={torchOn ? "primary" : "secondary"}
                        onClick={() => void toggleTorch()}
                        aria-label="Toggle flashlight"
                        title="Toggle flashlight"
                      >
                        <Flashlight className="h-4 w-4" />
                      </Button>
                      <Button size="sm" variant="dangerSoft" onClick={stop}>
                        <CameraOff className="h-3.5 w-3.5" /> Stop
                      </Button>
                    </>
                  )}
                </div>
              }
            />

            <div className="p-4 sm:p-5">
              <div className="relative mx-auto aspect-[4/3] max-h-[340px] w-full overflow-hidden rounded-2xl border-2 border-dashed border-line bg-surface-2/60">
                <div id={READER_ID} className="h-full w-full [&_video]:h-full [&_video]:w-full [&_video]:object-cover" />

                <input
                  ref={qrFileInputRef}
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => void handleQrImageUpload(e.target.files?.[0])}
                />

                {!scanning && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3.5 bg-surface-2/80 p-5 text-center backdrop-blur-xs">
                    <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-line bg-surface shadow-sm">
                      <ScanLine className="h-7 w-7 text-brand" />
                    </div>

                    <p className="max-w-[280px] text-xs leading-relaxed text-muted">
                      {cameraError || "Point your camera at a student's Tudy QR card, or upload a QR screenshot."}
                    </p>

                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <Button onClick={start} disabled={starting}>
                        <Camera className="h-4 w-4" /> {starting ? "Starting…" : "Start camera"}
                      </Button>
                      {cameraError && (
                        <Button variant="ghost" onClick={start} disabled={starting}>
                          <RefreshCw className="h-3.5 w-3.5" /> Retry
                        </Button>
                      )}
                    </div>

                    <div className="mt-1 flex items-center gap-2 text-[11px] text-muted">
                      <Switch checked={autoStart} onChange={toggleAutoStart} label="Auto-start camera" />
                      <span>Auto-start camera on page open</span>
                    </div>
                  </div>
                )}

                {/* Laser scan animation when camera is live */}
                {scanning && (
                  <>
                    <div className="pointer-events-none absolute inset-x-10 top-1/2 h-0.5 animate-pulse bg-gradient-to-r from-transparent via-primary to-transparent shadow-[0_0_12px_var(--color-primary)]" />
                    <div className="pointer-events-none absolute inset-8 rounded-2xl border-2 border-primary/40" />
                  </>
                )}

                {/* Scan flash feedback overlay */}
                {scanFlash && (
                  <div
                    className={`pointer-events-none absolute inset-0 flex items-center justify-center transition-opacity ${
                      scanFlash === "success"
                        ? "border-4 border-emerald-500 bg-emerald-500/15 text-emerald-500"
                        : "border-4 border-rose-500 bg-rose-500/15 text-rose-500"
                    }`}
                  >
                    {scanFlash === "success" ? (
                      <CheckCircle2 className="h-14 w-14 drop-shadow" />
                    ) : (
                      <AlertCircle className="h-14 w-14 drop-shadow" />
                    )}
                  </div>
                )}
              </div>
            </div>
          </Card>
        </div>

        {/* Right Column: Manual Entry, Verification Results & Feed */}
        <div className="space-y-6">
          {/* Manual Entry Fallback */}
          <Card className="overflow-visible relative">
            <CardHeader
              title={
                <span className="flex items-center gap-2">
                  <Keyboard className="h-4 w-4 text-brand" /> Manual Entry & Handheld Reader
                </span>
              }
              subtitle="Type student name, Student ID, or phone number to see live suggestions"
            />
            <form
              ref={dropdownRef as any}
              className="p-5 pt-1"
              onSubmit={(e) => {
                e.preventDefault();
                if (selectedIndex >= 0 && selectedIndex < suggestions.length) {
                  handleSelectStudent(suggestions[selectedIndex]);
                  return;
                }
                const trimmed = manual.trim();
                if (!trimmed) return;
                if (suggestions.length === 1) {
                  handleSelectStudent(suggestions[0]);
                  return;
                }
                if (trimmed.length < 3 && !trimmed.toUpperCase().startsWith("STU-")) {
                  toast.error("Please enter at least 3 characters to search by student name.");
                  return;
                }
                setDropdownOpen(false);
                void resolve(trimmed);
                setManual("");
              }}
            >
              <div className="flex flex-col sm:flex-row gap-2 relative">
                <div className="relative flex-1">
                  <Input
                    value={manual}
                    onChange={(e) => {
                      setManual(e.target.value);
                      setDropdownOpen(true);
                      setSelectedIndex(-1);
                    }}
                    onFocus={() => {
                      if (manual.trim().length >= 2) setDropdownOpen(true);
                    }}
                    onKeyDown={(e) => {
                      if (!dropdownOpen || suggestions.length === 0) return;
                      if (e.key === "ArrowDown") {
                        e.preventDefault();
                        setSelectedIndex((prev) => (prev + 1) % suggestions.length);
                      } else if (e.key === "ArrowUp") {
                        e.preventDefault();
                        setSelectedIndex((prev) => (prev - 1 + suggestions.length) % suggestions.length);
                      } else if (e.key === "Enter") {
                        if (selectedIndex >= 0 && selectedIndex < suggestions.length) {
                          e.preventDefault();
                          handleSelectStudent(suggestions[selectedIndex]);
                        }
                      } else if (e.key === "Escape") {
                        setDropdownOpen(false);
                      }
                    }}
                    placeholder="Type student name, STU-2026-001, or phone…"
                    className="font-medium"
                    autoComplete="off"
                  />

                  {/* Floating Dropdown suggestions */}
                  {dropdownOpen && manual.trim().length >= 2 && (
                    <div className="absolute left-0 right-0 top-full z-50 mt-1.5 max-h-72 overflow-y-auto rounded-2xl border border-line bg-surface/95 backdrop-blur-md shadow-2xl divide-y divide-line/30">
                      {suggestions.length > 0 ? (
                        suggestions.map((s, idx) => {
                          const isSelected = idx === selectedIndex;
                          return (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => handleSelectStudent(s)}
                              onMouseEnter={() => setSelectedIndex(idx)}
                              className={`flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                                isSelected
                                  ? "bg-primary/15 text-foreground"
                                  : "hover:bg-surface-elevated text-foreground"
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <Avatar name={s.fullName} size="sm" />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <p className="truncate font-heading text-sm font-bold text-foreground">
                                      {s.fullName}
                                    </p>
                                    <span className="shrink-0 rounded-md bg-muted/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-muted">
                                      {s.id}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-2 text-xs text-muted">
                                    {s.batch && <span>{s.batch}</span>}
                                    {s.batch && s.phone && <span>•</span>}
                                    {s.phone && <span>{s.phone}</span>}
                                  </div>
                                </div>
                              </div>
                              <div className="shrink-0 flex items-center gap-2">
                                <StatusBadge status={s.status} />
                                <span className="text-[11px] font-bold text-primary opacity-0 group-hover:opacity-100 sm:inline-block hidden">
                                  Select ↵
                                </span>
                              </div>
                            </button>
                          );
                        })
                      ) : (
                        <div className="px-4 py-3 text-center text-xs text-muted">
                          No student matching &ldquo;{manual.trim()}&rdquo;. Press{" "}
                          <span className="font-semibold text-foreground">Verify</span> to search via backend.
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <Button type="submit" disabled={!manual.trim()} className="w-full sm:w-auto">
                  Verify
                </Button>
              </div>
            </form>
          </Card>

          {error && (
            <div className="flex gap-3 rounded-3xl border border-navy/25 bg-navy/10 p-5 shadow-sm dark:border-secondary/30 dark:bg-white/10">
              <AlertCircle className="h-5 w-5 shrink-0 text-navy dark:text-secondary" />
              <div>
                <p className="font-heading text-sm font-bold text-navy dark:text-secondary">Scan Failed</p>
                <p className="mt-1 text-xs text-muted">{error}</p>
              </div>
            </div>
          )}

          {result ? (
            <ScanResult
              student={result}
              initialModuleId={
                verifyData?.existingAttendance?.moduleId ?? result.moduleIds[0]
              }
              alreadyMarked={verifyData?.alreadyMarked}
              existingRecord={verifyData?.existingAttendance}
              verificationMessage={verifyData?.message}
              onDismiss={() => {
                setResult(null);
                setVerifyData(null);
                if (!scanning) void start();
              }}
              onMarkSuccess={(rec: AttendanceRecord) => {
                const markEntry: RecentScan = {
                  id: rec.studentId,
                  name: result.fullName,
                  status: "Present",
                  ok: true,
                  at: new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }),
                };
                setRecent((r) => [
                  markEntry,
                  ...r.filter((x) => x.id !== rec.studentId),
                ].slice(0, 10));
              }}
            />
          ) : (
            !error && (
              <Card className="flex min-h-[220px] flex-col items-center justify-center p-8 text-center border-dashed">
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-brand">
                  <ScanLine className="h-7 w-7" />
                </div>
                <h3 className="font-heading text-base font-bold">Waiting for student scan</h3>
                <p className="mt-1 max-w-xs text-xs text-muted">
                  Point the camera at a Tudy student QR code or type an ID. Verification, duplicate check, and attendance marking happen instantly.
                </p>
              </Card>
            )
          )}

          {/* Session Scan History */}
          {recent.length > 0 && (
            <Card>
              <CardHeader
                title={
                  <span className="flex items-center gap-2">
                    <History className="h-4 w-4 text-brand" /> Recent scans
                  </span>
                }
                subtitle="This scanning session"
              />
              <ul className="divide-y divide-line/70 p-3">
                {recent.map((r, i) => (
                  <li key={i} className="flex items-center justify-between px-3 py-2.5 text-xs">
                    <span className="flex items-center gap-2.5">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          r.status === "Present"
                            ? "bg-primary"
                            : r.status === "Duplicate"
                            ? "bg-secondary"
                            : r.status === "Verified"
                            ? "bg-navy"
                            : "bg-navy dark:bg-slate-400"
                        }`}
                      />
                      <b className="font-semibold">{r.name}</b>
                      <span className="num font-mono text-muted">{r.id}</span>
                    </span>
                    <div className="flex items-center gap-3">
                      <Badge
                        tone={
                          r.status === "Present"
                            ? "teal"
                            : r.status === "Duplicate"
                            ? "amber"
                            : r.status === "Verified"
                            ? "primary"
                            : "rose"
                        }
                      >
                        {r.status}
                      </Badge>
                      <span className="num text-muted">{r.at}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
