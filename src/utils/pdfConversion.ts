import JSZip from 'jszip';
import { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType } from 'docx';
import PptxGenJS from 'pptxgenjs';
import * as XLSX from 'xlsx';
import mammoth from 'mammoth';
import { PDFDocument } from 'pdf-lib';
import { extractAllPagesText, loadPdfDocument } from './pdfEngine';
import { hasArabicChars, toStandardUnicode } from './arabicSearch';

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1200);
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  downloadBlob(blob, filename);
}

function makeReadablePageText(raw: string): string {
  // النص مستخرج بالفعل بترتيب القراءة الصحيح (RTL/LTR) من إحداثيات PDF الفعلية
  return toStandardUnicode(raw).trim();
}

export async function pdfToImagesZip(
  pdfBytes: Uint8Array,
  baseName: string,
  format: 'png' | 'jpeg' | 'webp' = 'png',
  dpi = 150,
  onProgress?: (cur: number, total: number) => void,
): Promise<Blob> {
  const pdfDoc = await loadPdfDocument(pdfBytes);
  const zip = new JSZip();
  const scale = dpi / 72;
  const mime = format === 'png' ? 'image/png' : format === 'jpeg' ? 'image/jpeg' : 'image/webp';

  for (let i = 1; i <= pdfDoc.numPages; i++) {
    const page = await pdfDoc.getPage(i);
    const vp = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(vp.width));
    canvas.height = Math.max(1, Math.floor(vp.height));
    const ctx = canvas.getContext('2d')!;
    if (format === 'jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;

    const blob = await new Promise<Blob>((resolve) =>
      canvas.toBlob((b) => resolve(b || new Blob()), mime, 0.92),
    );
    zip.file(`${baseName}-page-${String(i).padStart(2, '0')}.${format}`, blob);
    if (onProgress) onProgress(i, pdfDoc.numPages);
  }

  return zip.generateAsync({ type: 'blob' });
}

export async function pdfToTextBlob(
  pdfBytes: Uint8Array,
  onProgress?: (cur: number, total: number) => void,
): Promise<Blob> {
  const pdfDoc = await loadPdfDocument(pdfBytes);
  const pages = await extractAllPagesText(pdfDoc, onProgress);
  const out = pages
    .map((p) => `--- صفحة ${p.pageNumber} ---\n${makeReadablePageText(p.rawText)}`)
    .join('\n\n');
  return new Blob([`\uFEFF${out}`], { type: 'text/plain;charset=utf-8' });
}

export async function pdfToHtmlBlob(
  pdfBytes: Uint8Array,
  title: string,
  includeImages = true,
  onProgress?: (cur: number, total: number) => void,
): Promise<Blob> {
  const pdfDoc = await loadPdfDocument(pdfBytes);
  const pages = await extractAllPagesText(pdfDoc);
  const sections: string[] = [];

  for (let i = 1; i <= pdfDoc.numPages; i++) {
    let imgTag = '';
    if (includeImages) {
      const page = await pdfDoc.getPage(i);
      const vp = page.getViewport({ scale: 1.25 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(vp.width);
      canvas.height = Math.floor(vp.height);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
      imgTag = `<img src="${canvas.toDataURL('image/jpeg', 0.82)}" alt="صفحة ${i}" style="max-width:100%;border:1px solid #ddd;border-radius:8px;margin-bottom:12px;" />`;
    }

    const raw = makeReadablePageText(pages[i - 1]?.rawText || '');
    const escaped = raw
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    sections.push(
      `<section class="page"><h2>صفحة ${i}</h2>${imgTag}<pre>${escaped}</pre></section>`,
    );
    if (onProgress) onProgress(i, pdfDoc.numPages);
  }

  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${title.replace(/</g, '&lt;')}</title>
<style>
  body { font-family: system-ui, 'Segoe UI', sans-serif; background:#f5f4ef; color:#1c2321; margin:0; padding:24px; line-height:1.8; }
  .wrap { max-width:900px; margin:0 auto; }
  .page { background:#fff; border:1px solid #ddd9cf; border-radius:12px; padding:20px; margin-bottom:20px; }
  h2 { margin:0 0 12px; color:#0f6b5d; font-size:16px; }
  pre { white-space:pre-wrap; font-family:inherit; margin:0; font-size:14px; }
</style>
</head>
<body><div class="wrap">${sections.join('\n')}</div></body>
</html>`;

  return new Blob([html], { type: 'text/html;charset=utf-8' });
}

export async function pdfToDocxBlob(
  pdfBytes: Uint8Array,
  title: string,
  onProgress?: (cur: number, total: number) => void,
): Promise<Blob> {
  const pdfDoc = await loadPdfDocument(pdfBytes);
  const pages = await extractAllPagesText(pdfDoc, onProgress);
  const children: Paragraph[] = [
    new Paragraph({
      text: title,
      heading: HeadingLevel.TITLE,
      bidirectional: true,
      alignment: AlignmentType.RIGHT,
    }),
  ];

  for (const p of pages) {
    children.push(
      new Paragraph({
        text: `صفحة ${p.pageNumber}`,
        heading: HeadingLevel.HEADING_2,
        bidirectional: true,
        alignment: AlignmentType.RIGHT,
        spacing: { before: 280, after: 120 },
      }),
    );

    const lines = makeReadablePageText(p.rawText).split('\n').filter((l) => l.trim());
    if (lines.length === 0) {
      children.push(
        new Paragraph({
          children: [new TextRun({ text: '(صفحة بدون نص قابل للاستخراج — جرّب OCR)', italics: true })],
          bidirectional: true,
          alignment: AlignmentType.RIGHT,
        }),
      );
    } else {
      for (const line of lines) {
        children.push(
          new Paragraph({
            children: [new TextRun({ text: line, rightToLeft: hasArabicChars(line) })],
            bidirectional: hasArabicChars(line),
            alignment: hasArabicChars(line) ? AlignmentType.RIGHT : AlignmentType.LEFT,
            spacing: { after: 100 },
          }),
        );
      }
    }
  }

  const doc = new Document({
    sections: [{ properties: {}, children }],
  });
  return Packer.toBlob(doc);
}

export async function pdfToPptxBlob(
  pdfBytes: Uint8Array,
  title: string,
  onProgress?: (cur: number, total: number) => void,
): Promise<Blob> {
  const pdfDoc = await loadPdfDocument(pdfBytes);
  const pages = await extractAllPagesText(pdfDoc);
  const pptx = new PptxGenJS();
  pptx.title = title;
  pptx.rtlMode = true;

  for (let i = 1; i <= pdfDoc.numPages; i++) {
    const page = await pdfDoc.getPage(i);
    const vp = page.getViewport({ scale: 1.5 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(vp.width);
    canvas.height = Math.floor(vp.height);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;

    const slide = pptx.addSlide();
    slide.addImage({
      data: canvas.toDataURL('image/jpeg', 0.85),
      x: 0.4,
      y: 0.25,
      w: 9.2,
      h: 5.1,
      sizing: { type: 'contain', w: 9.2, h: 5.1 },
    });

    const note = makeReadablePageText(pages[i - 1]?.rawText || '');
    if (note) slide.addNotes(note.slice(0, 4000));
    if (onProgress) onProgress(i, pdfDoc.numPages);
  }

  return (await pptx.write({ outputType: 'blob' })) as Blob;
}

export async function pdfToXlsxBlob(
  pdfBytes: Uint8Array,
  onProgress?: (cur: number, total: number) => void,
): Promise<Blob> {
  const pdfDoc = await loadPdfDocument(pdfBytes);
  const pages = await extractAllPagesText(pdfDoc, onProgress);
  const wb = XLSX.utils.book_new();

  for (const p of pages) {
    const lines = makeReadablePageText(p.rawText)
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    const rows =
      lines.length > 0
        ? lines.map((line) => line.split(/\t+|\s{2,}/).map((c) => c.trim()))
        : [['(لا يوجد نص قابل للاستخراج في هذه الصفحة)']];

    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!views'] = [{ RTL: true }];
    XLSX.utils.book_append_sheet(wb, ws, `صفحة_${p.pageNumber}`);
  }

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export async function imagesToPdfBytes(
  files: File[],
  marginPt = 20,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (const file of files) {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = dataUrl;
    });

    const isLandscape = img.width > img.height;
    const pageW = isLandscape ? 841.89 : 595.28;
    const pageH = isLandscape ? 595.28 : 841.89;
    const page = doc.addPage([pageW, pageH]);

    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);
    const jpgUrl = canvas.toDataURL('image/jpeg', 0.92);
    const jpgBytes = Uint8Array.from(atob(jpgUrl.split(',')[1]), (c) => c.charCodeAt(0));
    const embedded = await doc.embedJpg(jpgBytes);

    const maxW = pageW - marginPt * 2;
    const maxH = pageH - marginPt * 2;
    const scale = Math.min(maxW / img.width, maxH / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    page.drawImage(embedded, {
      x: (pageW - dw) / 2,
      y: (pageH - dh) / 2,
      width: dw,
      height: dh,
    });
  }
  return doc.save();
}

export async function textToPdfBytes(
  text: string,
  title = '',
  fontFamily = 'IBM Plex Sans Arabic',
  fontSizePt = 14,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const pageW = 595.28;
  const pageH = 841.89;
  const scale = 2;
  const cw = Math.round(pageW * scale);
  const ch = Math.round(pageH * scale);
  const marginX = 48 * scale;
  const marginY = 54 * scale;
  const maxWidth = cw - marginX * 2;
  const fontPx = fontSizePt * scale;
  const lineH = fontPx * 1.75;

  const tempCanvas = document.createElement('canvas');
  const tctx = tempCanvas.getContext('2d')!;
  tctx.font = `400 ${fontPx}px "${fontFamily}", "IBM Plex Sans Arabic", sans-serif`;

  const lines: string[] = [];
  if (title.trim()) {
    lines.push(`__TITLE__${title.trim()}`);
    lines.push('');
  }

  for (const para of text.split('\n')) {
    if (!para.trim()) {
      lines.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let current = '';
    for (const w of words) {
      const next = current ? `${current} ${w}` : w;
      if (tctx.measureText(next).width <= maxWidth) {
        current = next;
      } else {
        if (current) lines.push(current);
        current = w;
      }
    }
    if (current) lines.push(current);
  }

  const linesPerPage = Math.max(8, Math.floor((ch - marginY * 2) / lineH));
  for (let start = 0; start < Math.max(1, lines.length); start += linesPerPage) {
    const chunk = lines.slice(start, start + linesPerPage);
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cw, ch);
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#1c2321';

    let y = marginY;
    for (const l of chunk) {
      if (l.startsWith('__TITLE__')) {
        ctx.font = `700 ${fontPx * 1.45}px "${fontFamily}", "IBM Plex Sans Arabic", sans-serif`;
        ctx.fillStyle = '#0f6b5d';
        ctx.fillText(l.replace('__TITLE__', ''), cw - marginX, y);
        ctx.font = `400 ${fontPx}px "${fontFamily}", "IBM Plex Sans Arabic", sans-serif`;
        ctx.fillStyle = '#1c2321';
        y += lineH * 1.25;
      } else {
        ctx.fillText(l, cw - marginX, y);
        y += lineH;
      }
    }

    const jpgUrl = canvas.toDataURL('image/jpeg', 0.92);
    const jpgBytes = Uint8Array.from(atob(jpgUrl.split(',')[1]), (c) => c.charCodeAt(0));
    const embedded = await doc.embedJpg(jpgBytes);
    const page = doc.addPage([pageW, pageH]);
    page.drawImage(embedded, { x: 0, y: 0, width: pageW, height: pageH });
  }

  return doc.save();
}

export async function wordToPdfBytes(file: File): Promise<Uint8Array> {
  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.extractRawText({ arrayBuffer });
  const text = result.value || '(المستند فارغ)';
  return textToPdfBytes(text, file.name.replace(/\.(docx|doc)$/i, ''));
}
