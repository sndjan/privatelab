import { sheetLayout } from "./sheet-svg";
import type { Sheet } from "./data";

// Print data for a print shop (e.g. a glued pad, "Block mit Leimbindung",
// DIN A5 landscape): the end format plus 3 mm bleed on every side, the card
// colour and background running to the outer edge, and everything else kept
// 3 mm inside the cut. One page, the same for every sheet of the pad.
export const printShop = {
  trim: { w: 210, h: 148 }, // end format (mm)
  bleed: 3, // added on every side, cut away by the print shop
  safety: 3, // distance of the content from the cut
  dpi: 300,
};

export const printShopSize = {
  w: printShop.trim.w + 2 * printShop.bleed,
  h: printShop.trim.h + 2 * printShop.bleed,
};

// The sheet fitted into the safe area, and the page around it, in the
// sheet's own units (viewBox of SheetSvg).
export function printShopBox(sheet: Sheet) {
  const L = sheetLayout(sheet);
  const safeW = printShop.trim.w - 2 * printShop.safety;
  const safeH = printShop.trim.h - 2 * printShop.safety;
  const mmPerUnit = Math.min(safeW / L.width, safeH / L.height);
  const width = printShopSize.w / mmPerUnit;
  const height = printShopSize.h / mmPerUnit;
  return { x: (L.width - width) / 2, y: (L.height - height) / 2, width, height };
}

// Turns the rendered sheet (an <svg> with bleed) into a one-page PDF at
// 300 dpi and saves it. Fonts and pictures are put into the SVG first, as an
// SVG drawn as an image cannot load anything itself.
export async function downloadPrintShopPdf(svg: SVGSVGElement, fileName: string) {
  const markup = await selfContained(svg);
  const pxW = Math.round((printShopSize.w / 25.4) * printShop.dpi);
  const pxH = Math.round((printShopSize.h / 25.4) * printShop.dpi);

  const image = new Image();
  const url = URL.createObjectURL(new Blob([markup], { type: "image/svg+xml" }));
  try {
    image.src = url;
    await image.decode();
    // Safari sometimes draws the fonts only on the second paint.
    await new Promise((resolve) => setTimeout(resolve, 150));
    const canvas = document.createElement("canvas");
    canvas.width = pxW;
    canvas.height = pxH;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, pxW, pxH);
    ctx.drawImage(image, 0, 0, pxW, pxH);
    const jpeg = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Bild konnte nicht erstellt werden"))), "image/jpeg", 0.95),
    );
    const pdf = jpegPdf(new Uint8Array(await jpeg.arrayBuffer()), pxW, pxH);
    save(new Blob([pdf as BlobPart], { type: "application/pdf" }), fileName);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function save(blob: Blob, fileName: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

async function selfContained(svg: SVGSVGElement) {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("width", `${printShopSize.w}mm`);
  clone.setAttribute("height", `${printShopSize.h}mm`);
  clone.removeAttribute("class");
  clone.removeAttribute("style");

  // Pictures (own symbols, background, stickers) as data URLs.
  await Promise.all(
    Array.from(clone.querySelectorAll("image")).map(async (node) => {
      const href = node.getAttribute("href") ?? node.getAttribute("xlink:href");
      if (!href || href.startsWith("data:")) return;
      node.setAttribute("href", await dataUrl(await (await fetch(href, { mode: "cors" })).blob()));
    }),
  );

  // The display font: the page's own @font-face rules (next/font), with the
  // font files inlined, under the same family name.
  const family = getComputedStyle(svg).getPropertyValue("--font-display").trim();
  const faces = await fontFaces(family);
  let markup = new XMLSerializer().serializeToString(clone);
  if (family) markup = markup.replaceAll("var(--font-display)", family.replaceAll('"', "'"));
  if (faces) markup = markup.replace(/<svg([^>]*)>/, `<svg$1><style>${faces}</style>`);
  return markup;
}

async function fontFaces(family: string) {
  const names = family
    .split(",")
    .map((name) => name.trim().replace(/^['"]|['"]$/g, ""))
    .filter(Boolean);
  const rules: CSSFontFaceRule[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    let list: CSSRuleList;
    try {
      list = sheet.cssRules;
    } catch {
      continue; // stylesheet of another origin
    }
    for (const rule of Array.from(list)) {
      if (rule instanceof CSSFontFaceRule && names.includes(rule.style.getPropertyValue("font-family").trim().replace(/^['"]|['"]$/g, ""))) rules.push(rule);
    }
  }
  const css = await Promise.all(
    rules.map(async (rule) => {
      const src = rule.style.getPropertyValue("src");
      const match = src.match(/url\(["']?([^"')]+)["']?\)/);
      if (!match) return "";
      try {
        const file = new URL(match[1], rule.parentStyleSheet?.href ?? location.href).href;
        const data = await dataUrl(await (await fetch(file)).blob());
        return rule.cssText.replace(match[0], `url("${data}")`);
      } catch {
        return ""; // without it the sheet falls back to a system font
      }
    }),
  );
  return css.join("\n");
}

function dataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

// A minimal PDF: one page of the full size (with bleed) holding the JPEG,
// with TrimBox / BleedBox so print software knows where the cut is.
function jpegPdf(jpeg: Uint8Array, pxW: number, pxH: number) {
  const pt = (mm: number) => +((mm / 25.4) * 72).toFixed(3);
  const w = pt(printShopSize.w);
  const h = pt(printShopSize.h);
  const b = pt(printShop.bleed);
  const content = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (part: string | Uint8Array) => {
    const bytes = typeof part === "string" ? encoder.encode(part) : part;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (body: (string | Uint8Array)[]) => {
    offsets.push(length);
    push(`${offsets.length} 0 obj\n`);
    body.forEach(push);
    push("\nendobj\n");
  };

  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  object(["<< /Type /Catalog /Pages 2 0 R >>"]);
  object(["<< /Type /Pages /Kids [3 0 R] /Count 1 >>"]);
  object([
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /BleedBox [0 0 ${w} ${h}] /TrimBox [${b} ${b} ${+(w - b).toFixed(3)} ${+(h - b).toFixed(3)}]`,
    ` /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`,
  ]);
  object([
    `<< /Type /XObject /Subtype /Image /Width ${pxW} /Height ${pxH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
    jpeg,
    "\nendstream",
  ]);
  object([`<< /Length ${content.length} >>\nstream\n${content}\nendstream`]);

  const xref = length;
  push(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n`);
  offsets.forEach((offset) => push(`${String(offset).padStart(10, "0")} 00000 n \n`));
  push(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
