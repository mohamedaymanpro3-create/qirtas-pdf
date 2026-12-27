import { PDFDocument, rgb, degrees, type PDFPage } from 'pdf-lib';
import type {
  CropMargins,
  InsertPosition,
  PageTemplateType,
  PaperColorType,
  PaperSizeType,
} from '../types';

const PAPER_SIZES = {
  a4: { width: 595.28, height: 841.89 },
  letter: { width: 612, height: 792 },
};

const PAPER_THEMES: Record<
  PaperColorType,
  { bg: [number, number, number]; line: [number, number, number]; margin: [number, number, number] }
> = {
  white: {
    bg: [1, 1, 1],
    line: [0.81, 0.85, 0.89],
    margin: [0.91, 0.65, 0.62],
  },
  cream: {
    bg: [0.985, 0.968, 0.922],
    line: [0.83, 0.79, 0.71],
    margin: [0.86, 0.58, 0.52],
  },
  night: {
    bg: [0.11, 0.13, 0.16],
    line: [0.22, 0.27, 0.32],
    margin: [0.55, 0.32, 0.34],
  },
};

function drawTemplateOnPage(
  page: PDFPage,
  template: PageTemplateType,
  colorType: PaperColorType,
): void {
  const { width, height } = page.getSize();
  const theme = PAPER_THEMES[colorType];

  // خلفية الصفحة
  page.drawRectangle({
    x: 0,
    y: 0,
    width,
    height,
    color: rgb(...theme.bg),
  });

  if (template === 'blank') return;

  if (template === 'lined') {
    const lineSpacing = 24;
    const topMargin = 62;
    const bottomMargin = 42;
    const sidePadding = 32;

    // خط هامش رأسي خفيف جهة اليمين (مناسب للكتابة العربية RTL)
    page.drawLine({
      start: { x: width - 56, y: bottomMargin },
      end: { x: width - 56, y: height - topMargin + 14 },
      thickness: 0.9,
      color: rgb(...theme.margin),
      opacity: 0.75,
    });

    for (let y = height - topMargin; y >= bottomMargin; y -= lineSpacing) {
      page.drawLine({
        start: { x: sidePadding, y },
        end: { x: width - sidePadding, y },
        thickness: 0.6,
        color: rgb(...theme.line),
      });
    }
    return;
  }

  if (template === 'grid') {
    const cell = 20;
    const pad = 28;
    const maxX = width - pad;
    const maxY = height - pad;

    for (let x = pad; x <= maxX; x += cell) {
      const isMajor = Math.round((x - pad) / cell) % 5 === 0;
      page.drawLine({
        start: { x, y: pad },
        end: { x, y: maxY },
        thickness: isMajor ? 0.8 : 0.45,
        color: rgb(...theme.line),
        opacity: isMajor ? 0.95 : 0.7,
      });
    }

    for (let y = pad; y <= maxY; y += cell) {
      const isMajor = Math.round((y - pad) / cell) % 5 === 0;
      page.drawLine({
        start: { x: pad, y },
        end: { x: maxX, y },
        thickness: isMajor ? 0.8 : 0.45,
        color: rgb(...theme.line),
        opacity: isMajor ? 0.95 : 0.7,
      });
    }
  }
}

export async function createNewNotebookPdf(
  template: PageTemplateType,
  colorType: PaperColorType,
  pageCount = 1,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const { width, height } = PAPER_SIZES.a4;
  const count = Math.max(1, Math.min(50, pageCount));

  for (let i = 0; i < count; i++) {
    const page = doc.addPage([width, height]);
    drawTemplateOnPage(page, template, colorType);
  }

  return doc.save();
}

export async function insertTemplatePage(
  sourceBytes: Uint8Array,
  template: PageTemplateType,
  colorType: PaperColorType,
  sizeType: PaperSizeType,
  position: InsertPosition,
  currentPageNumber: number, // 1-based
): Promise<{ bytes: Uint8Array; insertedPageNumber: number }> {
  const doc = await PDFDocument.load(sourceBytes, { ignoreEncryption: true });
  const total = doc.getPageCount();

  let width = PAPER_SIZES.a4.width;
  let height = PAPER_SIZES.a4.height;

  if (sizeType === 'letter') {
    width = PAPER_SIZES.letter.width;
    height = PAPER_SIZES.letter.height;
  } else if (sizeType === 'match' && total > 0) {
    const refIdx = Math.max(0, Math.min(total - 1, currentPageNumber - 1));
    const refSize = doc.getPage(refIdx).getSize();
    width = refSize.width;
    height = refSize.height;
  }

  let insertIndex = total;
  if (position === 'before') {
    insertIndex = Math.max(0, Math.min(total, currentPageNumber - 1));
  } else if (position === 'after') {
    insertIndex = Math.max(0, Math.min(total, currentPageNumber));
  }

  const page = doc.insertPage(insertIndex, [width, height]);
  drawTemplateOnPage(page, template, colorType);

  const bytes = await doc.save();
  return { bytes, insertedPageNumber: insertIndex + 1 };
}

export async function mergePdfBytesList(filesBytes: Uint8Array[]): Promise<Uint8Array> {
  const merged = await PDFDocument.create();
  for (const bytes of filesBytes) {
    const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const indices = src.getPageIndices();
    const copied = await merged.copyPages(src, indices);
    for (const p of copied) {
      merged.addPage(p);
    }
  }
  return merged.save();
}

export async function extractPagesFromPdf(
  sourceBytes: Uint8Array,
  pageNumbers: number[], // 1-based
): Promise<Uint8Array> {
  const src = await PDFDocument.load(sourceBytes, { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const validIndices = pageNumbers
    .map((p) => p - 1)
    .filter((i) => i >= 0 && i < src.getPageCount());

  if (validIndices.length === 0) {
    throw new Error('لا توجد صفحات صالحة للاستخراج.');
  }

  const copied = await out.copyPages(src, validIndices);
  for (const p of copied) {
    out.addPage(p);
  }
  return out.save();
}

export async function splitPdfEveryN(
  sourceBytes: Uint8Array,
  chunkSize: number,
): Promise<Array<{ label: string; from: number; to: number; bytes: Uint8Array }>> {
  const src = await PDFDocument.load(sourceBytes, { ignoreEncryption: true });
  const total = src.getPageCount();
  const step = Math.max(1, Math.min(total, chunkSize));
  const parts: Array<{ label: string; from: number; to: number; bytes: Uint8Array }> = [];

  for (let start = 0; start < total; start += step) {
    const end = Math.min(total, start + step);
    const out = await PDFDocument.create();
    const indices: number[] = [];
    for (let i = start; i < end; i++) indices.push(i);
    const copied = await out.copyPages(src, indices);
    for (const p of copied) out.addPage(p);
    const bytes = await out.save();
    parts.push({
      label: start + 1 === end ? `صفحة ${start + 1}` : `صفحات ${start + 1}-${end}`,
      from: start + 1,
      to: end,
      bytes,
    });
  }

  return parts;
}

export async function rotatePdfPages(
  sourceBytes: Uint8Array,
  pageNumbers: number[], // 1-based
  deltaDegrees: 90 | -90 | 180,
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(sourceBytes, { ignoreEncryption: true });
  const total = doc.getPageCount();

  for (const pNum of pageNumbers) {
    if (pNum < 1 || pNum > total) continue;
    const page = doc.getPage(pNum - 1);
    const current = page.getRotation().angle;
    const next = (((current + deltaDegrees) % 360) + 360) % 360;
    page.setRotation(degrees(next));
  }

  return doc.save();
}

export async function duplicatePdfPage(
  sourceBytes: Uint8Array,
  pageNumber: number, // 1-based
): Promise<{ bytes: Uint8Array; duplicatedPageNumber: number }> {
  const doc = await PDFDocument.load(sourceBytes, { ignoreEncryption: true });
  const total = doc.getPageCount();
  const idx = Math.max(0, Math.min(total - 1, pageNumber - 1));
  const [copied] = await doc.copyPages(doc, [idx]);
  doc.insertPage(idx + 1, copied);
  return {
    bytes: await doc.save(),
    duplicatedPageNumber: idx + 2,
  };
}

export async function deletePdfPages(
  sourceBytes: Uint8Array,
  pageNumbers: number[], // 1-based
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(sourceBytes, { ignoreEncryption: true });
  const total = doc.getPageCount();
  const toDelete = Array.from(new Set(pageNumbers))
    .map((p) => p - 1)
    .filter((i) => i >= 0 && i < total)
    .sort((a, b) => b - a); // حذف من الأكبر للأصغر للحفاظ على الفهارس

  if (toDelete.length >= total) {
    throw new Error('لا يمكن حذف جميع الصفحات؛ يجب أن تبقى صفحة واحدة على الأقل.');
  }

  for (const idx of toDelete) {
    doc.removePage(idx);
  }

  return doc.save();
}

export async function reorderPdfPages(
  sourceBytes: Uint8Array,
  newOrder: number[], // مصفوفة أرقام الصفحات 1-based بالترتيب الجديد
): Promise<Uint8Array> {
  const src = await PDFDocument.load(sourceBytes, { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const total = src.getPageCount();
  const validIndices = newOrder
    .map((p) => p - 1)
    .filter((i) => i >= 0 && i < total);

  const copied = await out.copyPages(src, validIndices);
  for (const p of copied) {
    out.addPage(p);
  }

  return out.save();
}

export async function cropPdfPages(
  sourceBytes: Uint8Array,
  pageNumbers: number[], // 1-based
  margins: CropMargins,
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(sourceBytes, { ignoreEncryption: true });
  const total = doc.getPageCount();

  for (const pNum of pageNumbers) {
    if (pNum < 1 || pNum > total) continue;
    const page = doc.getPage(pNum - 1);
    const box = page.getMediaBox();

    const cutLeft = (box.width * Math.min(45, Math.max(0, margins.left))) / 100;
    const cutRight = (box.width * Math.min(45, Math.max(0, margins.right))) / 100;
    const cutTop = (box.height * Math.min(45, Math.max(0, margins.top))) / 100;
    const cutBottom = (box.height * Math.min(45, Math.max(0, margins.bottom))) / 100;

    const newX = box.x + cutLeft;
    const newY = box.y + cutBottom;
    const newW = Math.max(72, box.width - cutLeft - cutRight);
    const newH = Math.max(72, box.height - cutTop - cutBottom);

    page.setCropBox(newX, newY, newW, newH);
    page.setTrimBox(newX, newY, newW, newH);
  }

  return doc.save();
}

export async function getPdfPageCount(bytes: Uint8Array): Promise<number> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  return doc.getPageCount();
}
