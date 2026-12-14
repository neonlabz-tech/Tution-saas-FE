import { jsPDF } from "jspdf";
import type { Student } from "@/types";
import { loadTudyLogoDataUrl } from "@/lib/logo";
import { downloadDataUrl } from "@/lib/utils";

const W = 1070;
const H = 675;

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function renderCardCanvas(
  student: Student,
  qr: HTMLCanvasElement,
  instituteName?: string,
  instituteLogo?: string | null,
): Promise<HTMLCanvasElement> {
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  const rr = (x: number, y: number, w: number, h: number, r: number) => {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  };
  const grad = g.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, "#172D66");
  grad.addColorStop(0.55, "#345BC1");
  grad.addColorStop(1, "#79C8FA");
  rr(0, 0, W, H, 44);
  g.fillStyle = grad;
  g.fill();
  g.save();
  g.globalAlpha = 0.12;
  g.fillStyle = "#fff";
  g.beginPath();
  g.arc(W - 40, 20, 260, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(60, H + 20, 200, 0, Math.PI * 2);
  g.fill();
  g.restore();

  const sans = "'Plus Jakarta Sans','DM Sans',Arial,sans-serif";
  const logoData = await loadTudyLogoDataUrl(instituteLogo);
  const logoImg = logoData ? await loadImage(logoData) : null;
  if (logoImg) {
    rr(64, 48, 152, 62, 16);
    g.fillStyle = "#fff";
    g.fill();
    g.drawImage(logoImg, 78, 54, 124, 50);
  } else {
    g.fillStyle = "#fff";
    g.font = `800 38px ${sans}`;
    g.fillText("Tudy", 64, 96);
  }
  g.fillStyle = "#fff";
  g.font = `500 22px ${sans}`;
  g.globalAlpha = 0.75;
  const cardSubtitle = instituteName?.trim()
    ? `${instituteName.trim()} · Student Card`
    : (import.meta.env.VITE_INSTITUTE_NAME ? `${import.meta.env.VITE_INSTITUTE_NAME} · Student Card` : "Student Card");
  g.fillText(cardSubtitle, 64, 144);
  g.globalAlpha = 1;

  g.font = `800 50px ${sans}`;
  const name = student.fullName.length > 20 ? student.fullName.slice(0, 19) + "…" : student.fullName;
  g.fillText(name, 64, 330);
  g.font = `600 30px 'JetBrains Mono',monospace`;
  g.fillText(student.id, 64, 386);
  g.font = `500 26px ${sans}`;
  g.globalAlpha = 0.85;
  g.fillText(`Batch · ${student.batch}`, 64, 440);
  g.font = `500 21px ${sans}`;
  g.globalAlpha = 0.7;
  g.fillText("Scan this code at the front desk", 64, 575);
  g.fillText("to mark attendance.", 64, 606);
  g.globalAlpha = 1;

  const size = 400;
  const x = W - size - 70;
  const y = (H - size) / 2;
  rr(x - 24, y - 24, size + 48, size + 48, 36);
  g.fillStyle = "#fff";
  g.fill();
  g.imageSmoothingEnabled = false;
  g.drawImage(qr, x, y, size, size);
  return c;
}

export async function downloadCardPng(
  student: Student,
  qr: HTMLCanvasElement,
  instituteName?: string,
  instituteLogo?: string | null,
) {
  const canvas = await renderCardCanvas(student, qr, instituteName, instituteLogo);
  downloadDataUrl(canvas.toDataURL("image/png"), `${student.id}-qr-card.png`);
}

export async function downloadCardPdf(
  student: Student,
  qr: HTMLCanvasElement,
  instituteName?: string,
  instituteLogo?: string | null,
) {
  const canvas = await renderCardCanvas(student, qr, instituteName, instituteLogo);
  const url = canvas.toDataURL("image/png");
  const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: [85.6, 54] });
  pdf.addImage(url, "PNG", 0, 0, 85.6, 54);
  pdf.save(`${student.id}-qr-card.pdf`);
}

export async function printCard(
  student: Student,
  qr: HTMLCanvasElement,
  instituteName?: string,
  instituteLogo?: string | null,
) {
  const canvas = await renderCardCanvas(student, qr, instituteName, instituteLogo);
  const url = canvas.toDataURL("image/png");
  const iframe = document.createElement("iframe");
  iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow!.document;
  doc.open();
  doc.write(`<html><head><title>${student.id} QR card</title><style>@page{size:85.6mm 54mm;margin:0}body{margin:0}img{width:85.6mm;height:54mm;display:block}</style></head><body><img src="${url}" /></body></html>`);
  doc.close();
  const img = doc.querySelector("img")!;
  const go = () => {
    iframe.contentWindow!.focus();
    iframe.contentWindow!.print();
    setTimeout(() => iframe.remove(), 1500);
  };
  if (img.complete) go();
  else img.onload = go;
}
