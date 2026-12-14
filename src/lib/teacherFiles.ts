// Client-side file generation for the Teacher portal: Excel marks sheets, PDF salary receipts, sample downloads.
import { jsPDF } from "jspdf";
import * as XLSX from "xlsx";
import type { MarksRow, SalaryPayment, TeacherAssignment, TeacherBatch, TeacherProfile } from "@/types/teacher";
import { loadTudyLogoDataUrl } from "@/lib/logo";
import { fmtDate, fmtLKR } from "@/lib/utils";

export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
export function openLink(url: string, filename?: string) {
  const a = document.createElement("a");
  a.href = url;
  a.target = "_blank";
  a.rel = "noreferrer noopener";
  if (filename) a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
const safe = (s: string) => s.replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").toLowerCase();

/** Excel workbook: one sheet of students × assignments (+ total), with registration numbers. */
export function exportMarksXlsx(batch: TeacherBatch, assignments: TeacherAssignment[], rows: MarksRow[], published: Set<string>) {
  const header = ["#", "Registration No.", "Student Name", ...assignments.map((a) => `${a.title} (/${a.maxMarks})`), "Total"];
  const body = rows.map((r, i) => [i + 1, r.student.id, r.student.fullName, ...assignments.map((a) => r.marks[a.id] ?? ""), r.total]);
  const maxTotal = assignments.reduce((s, a) => s + a.maxMarks, 0);
  const ws = XLSX.utils.aoa_to_sheet([[`${batch.moduleName} · ${batch.batch}`], [`Exported ${new Date().toLocaleString("en-US")}`], [], header, ...body]);
  ws["!cols"] = [{ wch: 4 }, { wch: 18 }, { wch: 28 }, ...assignments.map(() => ({ wch: 24 })), { wch: 10 }];
  const meta = XLSX.utils.aoa_to_sheet([
    ["Assignment", "Max marks", "Due date", "Status"],
    ...assignments.map((a) => [a.title, a.maxMarks, a.dueDate.replace("T", " "), published.has(a.id) ? "Published" : "Not published"]),
    [],
    ["Total possible", maxTotal],
  ]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Marks");
  XLSX.utils.book_append_sheet(wb, meta, "Assignments");
  const out = XLSX.write(wb, { bookType: "xlsx", type: "array" }) as ArrayBuffer;
  saveBlob(new Blob([out], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `marks-${safe(batch.moduleCode)}-${safe(batch.batch)}.xlsx`);
}

/** Sample file for a student's submission when the real file lives behind a backend that isn't connected yet. */
export function downloadSampleSubmission(fileName: string, studentName: string, assignmentTitle: string) {
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(18);
  pdf.text(assignmentTitle, 20, 28, { maxWidth: 170 });
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(11);
  pdf.text(`Submitted by ${studentName}`, 20, 44);
  pdf.text("Sample submission. The student's real file appears here once the submission service is connected.", 20, 56, { maxWidth: 170 });
  pdf.save(fileName);
}
export function downloadSampleMaterial(name: string, description: string) {
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(20);
  pdf.text(name, 20, 30, { maxWidth: 170 });
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(11);
  pdf.text(pdf.splitTextToSize(`${description}\n\nSample document.`, 170) as string[], 20, 48);
  pdf.save(`${safe(name)}.pdf`);
}

export async function downloadSalaryReceipt(
  p: SalaryPayment & { receiptNo?: string },
  t: TeacherProfile,
  instituteName: string,
  instituteLogo?: string | null,
) {
  if (p.status !== "paid" || !p.paymentDate) throw new Error("A receipt is only available for paid salaries.");
  const logoData = await loadTudyLogoDataUrl(instituteLogo);
  const pdf = new jsPDF({ unit: "mm", format: "a5" });
  const W = pdf.internal.pageSize.getWidth();
  const H = pdf.internal.pageSize.getHeight();
  const m = 14;
  const cw = W - m * 2;
  const receiptNumber = p.receiptNo || p.reference || p.id;
  const showExtraRef = Boolean(p.reference && p.receiptNo && p.reference !== p.receiptNo);

  // Header Banner (Tudy Primary Blue)
  pdf.setFillColor(52, 91, 193);
  pdf.rect(0, 0, W, 38, "F");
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
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  pdf.setTextColor(237, 244, 255);
  pdf.text(instituteName, m, 24);

  pdf.setTextColor(255, 255, 255);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(10.5);
  pdf.text("SALARY PAYMENT RECEIPT", W - m, 14, { align: "right" });
  if (receiptNumber) {
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8.5);
    pdf.setTextColor(237, 244, 255);
    pdf.text(`No: ${receiptNumber}`, W - m, 20.5, { align: "right" });
  }

  // PAID status pill in header
  pdf.setFillColor(209, 250, 229);
  pdf.roundedRect(W - m - 22, 24.5, 22, 6.5, 2, 2, "F");
  pdf.setTextColor(4, 120, 87);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(7.5);
  pdf.text("PAID", W - m - 11, 29, { align: "center" });

  // Two-column info cards
  const cardY = 46;
  const cardGap = 4;
  const cardW = (cw - cardGap) / 2;
  const cardH = showExtraRef ? 37 : 32;

  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(226, 232, 240);
  pdf.roundedRect(m, cardY, cardW, cardH, 2.5, 2.5, "FD");
  pdf.roundedRect(m + cardW + cardGap, cardY, cardW, cardH, 2.5, 2.5, "FD");

  // Left Card: PAID TO
  const leftX = m + 4;
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(7.5);
  pdf.setTextColor(100, 116, 139);
  pdf.text("PAID TO", leftX, cardY + 6.5);

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(10.5);
  pdf.setTextColor(17, 24, 39);
  pdf.text(t.fullName, leftX, cardY + 13.5, { maxWidth: cardW - 8 });

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8.5);
  pdf.setTextColor(71, 85, 105);
  pdf.text(`Teacher ID: ${t.teacherId}`, leftX, cardY + 20.5);
  if (t.specialization) {
    pdf.setFontSize(8);
    pdf.setTextColor(100, 116, 139);
    pdf.text(t.specialization, leftX, cardY + 26.5, { maxWidth: cardW - 8 });
  }

  // Right Card: PAYMENT DETAILS
  const rightX = m + cardW + cardGap + 4;
  const rightEnd = W - m - 4;
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(7.5);
  pdf.setTextColor(100, 116, 139);
  pdf.text("PAYMENT DETAILS", rightX, cardY + 6.5);

  const detailRow = (label: string, value: string, ry: number) => {
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.setTextColor(100, 116, 139);
    pdf.text(label, rightX, ry);
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(17, 24, 39);
    pdf.text(value, rightEnd, ry, { align: "right", maxWidth: cardW - 22 });
  };

  const payPeriod = new Date(`${p.period}-01T00:00`).toLocaleDateString("en-US", { month: "long", year: "numeric" });
  detailRow("Period:", payPeriod, cardY + 13.5);
  detailRow("Paid on:", fmtDate(p.paymentDate), cardY + 19.5);
  detailRow("Method:", p.method, cardY + 25.5);
  if (showExtraRef) {
    detailRow("Ref:", p.reference, cardY + 31.5);
  }

  // Earnings & Deductions Table
  let y = cardY + cardH + 11;
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(8);
  pdf.setTextColor(100, 116, 139);
  pdf.text("EARNINGS & DEDUCTIONS", m, y);

  y += 3;
  pdf.setFillColor(241, 245, 249);
  pdf.rect(m, y, cw, 8, "F");
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(8.5);
  pdf.setTextColor(51, 65, 85);
  pdf.text("Description", m + 3.5, y + 5.3);
  pdf.text("Amount", W - m - 3.5, y + 5.3, { align: "right" });

  y += 8;
  const lineItem = (label: string, amountText: string, tone: "normal" | "deduction" = "normal") => {
    y += 8.5;
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(9.5);
    pdf.setTextColor(17, 24, 39);
    pdf.text(label, m + 3.5, y - 2.5);
    pdf.setFont("helvetica", "bold");
    if (tone === "deduction" && p.deductions > 0) {
      pdf.setTextColor(190, 18, 60);
    } else if (tone === "deduction") {
      pdf.setTextColor(100, 116, 139);
    } else {
      pdf.setTextColor(17, 24, 39);
    }
    pdf.text(amountText, W - m - 3.5, y - 2.5, { align: "right" });
    pdf.setDrawColor(226, 232, 240);
    pdf.line(m, y, W - m, y);
  };

  lineItem("Basic Salary", fmtLKR(p.basic));
  lineItem("Allowances", fmtLKR(p.allowances));
  lineItem("Deductions", `- ${fmtLKR(p.deductions)}`, "deduction");

  if (p.description) {
    y += 6.5;
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.setTextColor(100, 116, 139);
    const noteLines = pdf.splitTextToSize(`Note: ${p.description}`, cw) as string[];
    pdf.text(noteLines, m, y);
    y += (noteLines.length - 1) * 4;
  }

  // Highlighted Net Pay Summary Box
  y += 8;
  pdf.setFillColor(245, 240, 255);
  pdf.setDrawColor(216, 180, 254);
  pdf.roundedRect(m, y, cw, 14, 2.5, 2.5, "FD");
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(9.5);
  pdf.setTextColor(17, 24, 39);
  pdf.text("NET AMOUNT PAID", m + 5, y + 8.7);
  pdf.setFontSize(14);
  pdf.setTextColor(125, 65, 171);
  pdf.text(fmtLKR(p.net), W - m - 5, y + 9.2, { align: "right" });

  // Footer
  pdf.setDrawColor(226, 232, 240);
  pdf.line(m, H - 15, W - m, H - 15);
  pdf.setFont("helvetica", "normal");
  pdf.setTextColor(100, 116, 139);
  pdf.setFontSize(7.5);
  pdf.text("This is a computer-generated receipt and does not require a signature.", m, H - 9.5);
  pdf.setFont("helvetica", "bold");
  pdf.setTextColor(125, 65, 171);
  pdf.text("Tudy LMS", W - m, H - 9.5, { align: "right" });

  pdf.save(`${receiptNumber || p.id || "salary-receipt"}.pdf`);
}

export const MAX_MARKS_EXCEL_BYTES = 10 * 1024 * 1024;
export const MARKS_EXCEL_EXT_RE = /\.(xlsx?|csv)$/i;

export interface ParsedMarksExcel {
  sheetName: string;
  rowCount: number;
  columns: string[];
}

export async function parseMarksExcelFile(file: File): Promise<ParsedMarksExcel> {
  if (!MARKS_EXCEL_EXT_RE.test(file.name)) {
    throw new Error("Please choose an Excel file (.xlsx, .xls, or .csv).");
  }
  if (file.size === 0) {
    throw new Error("The selected Excel file is empty.");
  }
  if (file.size > MAX_MARKS_EXCEL_BYTES) {
    throw new Error("Excel file exceeds the 10 MB limit.");
  }

  let wb: XLSX.WorkBook;
  try {
    const buffer = await file.arrayBuffer();
    wb = XLSX.read(buffer, { type: "array" });
  } catch {
    throw new Error("Could not read this Excel file. Please verify it is a valid .xlsx or .xls spreadsheet.");
  }

  const sheetName = wb.SheetNames[0];
  if (!sheetName) {
    throw new Error("The Excel workbook does not contain any sheets.");
  }

  const sheet = wb.Sheets[sheetName];
  const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "" });
  const nonEmptyRows = rawRows.filter((row) =>
    Array.isArray(row) && row.some((cell) => String(cell ?? "").trim() !== ""),
  );
  if (nonEmptyRows.length === 0) {
    throw new Error(`Sheet "${sheetName}" is empty. Add student marks before uploading.`);
  }

  const headerIndex = Math.max(
    0,
    nonEmptyRows.findIndex((row) => row.filter((cell) => String(cell ?? "").trim() !== "").length >= 2),
  );
  const columns = nonEmptyRows[headerIndex]
    .map((cell) => String(cell ?? "").trim())
    .filter(Boolean);
  const dataRows = nonEmptyRows.slice(headerIndex + 1);

  return {
    sheetName,
    rowCount: dataRows.length,
    columns,
  };
}

export function downloadMarksTemplateXlsx(batchLabel?: string) {
  const ws = XLSX.utils.aoa_to_sheet([
    ["Registration No.", "Student Name", "Marks", "Max Marks", "Remarks"],
    ["STU-2026-001", "Nimal Perera", 84, 100, "Good progress"],
    ["STU-2026-002", "Kasun Silva", 91, 100, "Excellent"],
  ]);
  ws["!cols"] = [{ wch: 18 }, { wch: 26 }, { wch: 10 }, { wch: 12 }, { wch: 24 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Marks");
  const out = XLSX.write(wb, { bookType: "xlsx", type: "array" }) as ArrayBuffer;
  const suffix = batchLabel ? `-${safe(batchLabel)}` : "";
  saveBlob(
    new Blob([out], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    `marks-template${suffix}.xlsx`,
  );
}
