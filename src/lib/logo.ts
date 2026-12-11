export const TUDY_LOGO_SRC = "/tudy-logo.png";

const cachedLogoMap = new Map<string, Promise<string | null>>();

export function resolveLogoSrc(instituteLogo?: string | null): string {
  return instituteLogo?.trim() || TUDY_LOGO_SRC;
}

function fetchDataUrl(src: string): Promise<string | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  const existing = cachedLogoMap.get(src);
  if (existing) return existing;

  const p = new Promise<string | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth || 512;
        canvas.height = img.naturalHeight || 280;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL("image/png"));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });

  cachedLogoMap.set(src, p);
  return p;
}

/**
 * Loads the institute's custom logo (if provided and CORS-readable) or falls back
 * to `/tudy-logo.png` as a PNG data URL for jsPDF receipts and HTML5 canvas cards.
 */
export async function loadTudyLogoDataUrl(customSrc?: string | null): Promise<string | null> {
  const clean = customSrc?.trim();
  if (clean && clean !== TUDY_LOGO_SRC) {
    const customData = await fetchDataUrl(clean);
    if (customData) return customData;
  }
  return fetchDataUrl(TUDY_LOGO_SRC);
}
