// Client-side file generation for e-receipts and (mock) study materials.
import { jsPDF } from "jspdf";
import type { Assignment, StudentAccount, StudentPayment, StudyMaterial } from "@/types/student";
import { loadTudyLogoDataUrl } from "@/lib/logo";
import { fmtDate, fmtLKR, fmtTime } from "@/lib/utils";

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function downloadReceipt(
  payment: StudentPayment,
  account: StudentAccount,
  studentId: string | null,
  instituteName: string,
  instituteLogo?: string | null,
) {
  const logoData = await loadTudyLogoDataUrl(instituteLogo);
  const pdf = new jsPDF({ unit: "mm", format: "a5" });
  const W = pdf.internal.pageSize.getWidth();
  const m = 14;

  pdf.setFillColor(79, 70, 229);
  pdf.rect(0, 0, W, 36, "F");
  if (logoData) {
    pdf.setFillColor(255, 255, 255);
    pdf.roundedRect(m, 6, 26, 11.5, 2.5, 2.5, "F");
    pdf.addImage(logoData, "PNG", m + 2, 7, 22, 9.5);
  } else {
    pdf.setTextColor(255, 255, 255);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(18);
    pdf.text("Tudy", m, 15);
  }
  pdf.setTextColor(255, 255, 255);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  pdf.text(instituteName, m, 24);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(11);
  pdf.text("PAYMENT RECEIPT", W - m, 15, { align: "right" });
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  pdf.text(payment.receiptNo, W - m, 21, { align: "right" });

  pdf.setTextColor(17, 24, 39);
  const row = (label: string, value: string, y: number, bold = false) => {
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(9);
    pdf.setTextColor(100, 116, 139);
    pdf.text(label, m, y);
    pdf.setTextColor(17, 24, 39);
    pdf.setFont("helvetica", bold ? "bold" : "normal");
    pdf.text(value, W - m, y, { align: "right", maxWidth: W - m * 2 - 38 });
  };
  let y = 48;
  row("Received from", account.fullName, y);
  row("Student ID", studentId ?? "—", (y += 8));
  row("Payment date", fmtDate(payment.date), (y += 8));
  row("Payment method", payment.method, (y += 8));
  row("Category", payment.category, (y += 8));
  const lines = pdf.splitTextToSize(payment.description, W - m * 2 - 38) as string[];
  row("Description", lines[0] ?? "", (y += 8));
  lines.slice(1).forEach((l) => pdf.text(l, W - m, (y += 5), { align: "right" }));

  y += 8;
  pdf.setDrawColor(226, 232, 240);
  pdf.line(m, y, W - m, y);
  y += 12;
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(11);
  pdf.setTextColor(17, 24, 39);
  pdf.text("Amount paid", m, y);
  pdf.setFontSize(16);
  pdf.setTextColor(79, 70, 229);
  pdf.text(fmtLKR(payment.amount), W - m, y, { align: "right" });

  y += 12;
  pdf.setFillColor(209, 250, 229);
  pdf.roundedRect(m, y - 5, 30, 8, 2, 2, "F");
  pdf.setTextColor(4, 120, 87);
  pdf.setFontSize(9);
  pdf.text("PAID", m + 15, y, { align: "center" });

  pdf.setFont("helvetica", "normal");
  pdf.setTextColor(100, 116, 139);
  pdf.setFontSize(8);
  pdf.text("This is a computer-generated receipt and does not require a signature.", W / 2, pdf.internal.pageSize.getHeight() - 12, { align: "center" });
  pdf.save(`${payment.receiptNo}.pdf`);
}

const slug = (s: string) => s.replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").toLowerCase();

/** Real materials are fetched from `url`; until a backend provides them a small sample file is generated instead. */
export function downloadMaterial(mat: StudyMaterial, moduleName: string) {
  const filename = `${slug(mat.name)}.${mat.fileType}`;
  if (mat.url) {
    const a = document.createElement("a");
    a.href = mat.url;
    a.download = filename;
    a.target = "_blank";
    a.rel = "noreferrer";
    document.body.appendChild(a);
    a.click();
    a.remove();
    return;
  }
  if (mat.fileType === "pdf") {
    const pdf = new jsPDF({ unit: "mm", format: "a4" });
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(20);
    pdf.text(mat.name, 20, 30, { maxWidth: 170 });
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(11);
    pdf.setTextColor(100, 116, 139);
    pdf.text(`${moduleName} · uploaded ${fmtDate(mat.uploadedAt)}`, 20, 48);
    pdf.setTextColor(17, 24, 39);
    pdf.text(pdf.splitTextToSize(`${mat.description}\n\nSample study material. Your teacher's real file replaces this once the document service is connected.`, 170) as string[], 20, 64);
    pdf.save(filename);
  } else if (mat.fileType === "csv") {
    const rows = ["week,topic,exercises_done,score_pct", ...Array.from({ length: 8 }, (_, i) => `${i + 1},Unit ${i + 1},${10 + i * 2},${60 + ((i * 7) % 35)}`)];
    saveBlob(new Blob([rows.join("\n")], { type: "text/csv" }), filename);
  } else {
    saveBlob(new Blob([`${mat.name}\n${moduleName}\n\n${mat.description}\n\n1. Textbook, Unit 1–4\n2. Past paper archive (front desk)\n3. Teacher handouts (this portal)\n`], { type: "text/plain" }), filename);
  }
}

/** Downloads the assignment task file from Cloudflare R2 (or generates a branded brief PDF if running offline). */
export function downloadAssignmentFile(
  assignment: Assignment,
  moduleName = "Module",
  instituteName?: string,
) {
  const filename = `${slug(assignment.title)}-assignment.pdf`;
  if (assignment.fileUrl) {
    const a = document.createElement("a");
    a.href = assignment.fileUrl;
    a.download = filename;
    a.target = "_blank";
    a.rel = "noreferrer";
    document.body.appendChild(a);
    a.click();
    a.remove();
    return;
  }
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  pdf.setFillColor(79, 70, 229);
  pdf.rect(0, 0, 210, 28, "F");
  pdf.setTextColor(255, 255, 255);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(16);
  const headerTitle =
    instituteName?.trim() ||
    import.meta.env.VITE_INSTITUTE_NAME ||
    "Tuition Institute";
  pdf.text(headerTitle, 15, 13);
  pdf.setFontSize(10);
  pdf.setFont("helvetica", "normal");
  pdf.text(`${moduleName} · Assignment Brief`, 15, 21);

  pdf.setTextColor(17, 24, 39);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(15);
  pdf.text(assignment.title, 15, 42);

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(10);
  pdf.setTextColor(220, 38, 38);
  pdf.text(`Due Date: ${fmtDate(assignment.dueDate)} at ${fmtTime(assignment.dueDate)}`, 15, 50);

  pdf.setTextColor(30, 41, 59);
  pdf.setFontSize(11);
  const descLines = pdf.splitTextToSize(assignment.description, 180) as string[];
  pdf.text(descLines, 15, 62);

  pdf.setTextColor(17, 24, 39);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(11);
  pdf.text("Submission Guidelines:", 15, 82);

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(10);
  pdf.setTextColor(71, 85, 105);
  pdf.text(
    pdf.splitTextToSize(
      "1. Submit your completed assignment as a Google Drive link or by uploading your document.\n2. Ensure Google Drive link sharing permissions are set to 'Anyone with the link can view'.\n3. File storage and attachments are powered by Cloudflare R2.\n4. Late submissions will be flagged as overdue.",
      180
    ) as string[],
    15,
    90
  );

  pdf.save(filename);
}

export interface CalendarSessionExportItem {
  id: string;
  title: string;
  start: string;
  end: string;
  kind: "online" | "physical";
  location?: string;
  link?: string;
  description?: string;
}

export function exportCalendarIcs(sessions: CalendarSessionExportItem[], calendarTitle = "Tudy Class Schedule") {
  const pad = (n: number) => String(n).padStart(2, "0");
  const now = new Date();
  const dtStamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;

  const formatIcsDate = (dateStr: string) => {
    const clean = dateStr.replace(/[-:]/g, "");
    if (clean.includes("T")) {
      const [d, t] = clean.split("T");
      const timePad = (t + "000000").slice(0, 6);
      return `${d}T${timePad}`;
    }
    return clean;
  };

  const escapeIcs = (str?: string) =>
    (str || "").replace(/[\\;,]/g, (m) => "\\" + m).replace(/\r?\n/g, "\\n");

  const events = sessions.map((s) => {
    const isOnline = s.kind === "online";
    const cleanTitle = s.title.replace(/\s\(on-site\)$/, "");
    const summary = `${isOnline ? "[Online] " : "[On-site] "}${cleanTitle}`;
    const dtStart = formatIcsDate(s.start);
    const dtEnd = formatIcsDate(s.end);
    const location = isOnline ? (s.link || "Online Meeting") : (s.location || "Campus Hall");
    const desc = isOnline
      ? `Online session\\nMeeting link: ${s.link || "Available in portal"}`
      : `Physical session\\nLocation: ${s.location || "Institute Hall"}`;

    return [
      "BEGIN:VEVENT",
      `UID:class-${s.id}@tudy.lk`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART:${dtStart}`,
      `DTEND:${dtEnd}`,
      `SUMMARY:${escapeIcs(summary)}`,
      `DESCRIPTION:${escapeIcs(desc)}`,
      `LOCATION:${escapeIcs(location)}`,
      "STATUS:CONFIRMED",
      "END:VEVENT",
    ].join("\r\n");
  });

  const icsLines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Tudy//Student Portal Timetable//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcs(calendarTitle)}`,
    ...events,
    "END:VCALENDAR",
  ].join("\r\n");

  const blob = new Blob([icsLines], { type: "text/calendar;charset=utf-8" });
  saveBlob(blob, `${calendarTitle.toLowerCase().replace(/[^a-z0-9]/g, "-")}.ics`);
}

