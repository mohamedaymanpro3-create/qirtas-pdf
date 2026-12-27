import { PDFDocument, PDFName, PDFString } from 'pdf-lib';
import type {
  CoverConfig,
  HeaderFooterConfig,
  ImageAnnotation,
  LinkAnnotation,
  PageAnnotation,
  RedactAnnotation,
  ShapeAnnotation,
  StrokeAnnotation,
  TextAnnotation,
} from '../types';
import { drawShape, drawStrokeAnnotation } from './inkRenderer';
import { loadPdfDocument } from './pdfEngine';

function toArabicIndicDigits(n: number): string {
  const map = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return String(n).replace(/\d/g, (d) => map[Number(d)]);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function wrapRtlText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    if (!para.trim()) {
      lines.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

/**
 * تصدير الملف مع دمج كل الرسوم والخط المشطوف والصور والتواقيع والنصوص العربية
 * مع إضافة روابط PDF قابلة للنقر (URI Annotations) وحفظ شفافية الخلفية بدقة عالية.
 */
export async function exportAnnotatedPdf(
  sourceBytes: Uint8Array,
  annotations: PageAnnotation[],
): Promise<Uint8Array> {
  const visible = annotations.filter((a) => !a.hidden && a.type !== 'redact');
  if (visible.length === 0) {
    return new Uint8Array(sourceBytes);
  }

  const doc = await PDFDocument.load(sourceBytes, { ignoreEncryption: true });
  const total = doc.getPageCount();

  for (let pNum = 1; pNum <= total; pNum++) {
    const pageAnns = visible
      .filter((a) => a.pageNumber === pNum)
      .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));
    if (pageAnns.length === 0) continue;

    const page = doc.getPage(pNum - 1);
    const { width: ptW, height: ptH } = page.getSize();
    const scale = 2.0; // دقة ممتازة مع حجم ملف متوازن
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(ptW * scale);
    canvas.height = Math.round(ptH * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    let drewVisual = false;

    for (const ann of pageAnns) {
      if (ann.type === 'link') {
        const link = ann as LinkAnnotation;
        // إضافة رابط PDF حقيقي قابل للنقر
        const lx = link.x * ptW;
        const ly = ptH - (link.y + link.height) * ptH;
        const lw = link.width * ptW;
        const lh = link.height * ptH;

        const linkAnnot = doc.context.obj({
          Type: 'Annot',
          Subtype: 'Link',
          Rect: [lx, ly, lx + lw, ly + lh],
          Border: [0, 0, 0],
          A: {
            Type: 'Action',
            S: 'URI',
            URI: PDFString.of(link.url),
          },
        });
        const existing = page.node.lookup(PDFName.of('Annots'));
        if (existing && 'push' in existing && typeof existing.push === 'function') {
          existing.push(doc.context.register(linkAnnot));
        } else {
          page.node.set(
            PDFName.of('Annots'),
            doc.context.obj([doc.context.register(linkAnnot)]),
          );
        }

        // مؤشر بصري خفيف للرابط
        ctx.save();
        ctx.strokeStyle = '#0f6b5d';
        ctx.lineWidth = 1.5 * scale;
        ctx.setLineDash([5 * scale, 4 * scale]);
        ctx.strokeRect(
          link.x * canvas.width,
          link.y * canvas.height,
          link.width * canvas.width,
          link.height * canvas.height,
        );
        ctx.restore();
        drewVisual = true;
        continue;
      }

      if (ann.type === 'pen' || ann.type === 'calligraphy' || ann.type === 'highlighter') {
        drawStrokeAnnotation(ctx, ann as StrokeAnnotation, canvas.width, canvas.height);
        drewVisual = true;
      } else if (ann.type.startsWith('shape-')) {
        drawShape(ctx, ann as ShapeAnnotation, canvas.width, canvas.height);
        drewVisual = true;
      } else if (ann.type === 'image' || ann.type === 'signature') {
        const imgAnn = ann as ImageAnnotation;
        try {
          const img = await loadImage(imgAnn.dataUrl);
          ctx.drawImage(
            img,
            imgAnn.x * canvas.width,
            imgAnn.y * canvas.height,
            imgAnn.width * canvas.width,
            imgAnn.height * canvas.height,
          );
          drewVisual = true;
        } catch {
          // skip unreadable image
        }
      } else if (ann.type === 'text' || ann.type === 'replaceText') {
        const tAnn = ann as TextAnnotation;
        const rx = tAnn.x * canvas.width;
        const ry = tAnn.y * canvas.height;
        const rw = tAnn.width * canvas.width;
        const rh = tAnn.height * canvas.height;

        ctx.save();
        if (tAnn.type === 'replaceText' || tAnn.bgColor) {
          ctx.fillStyle = tAnn.bgColor || '#ffffff';
          ctx.fillRect(rx, ry, rw, rh);
        }

        const fontPx = tAnn.fontSize * (canvas.width / 595);
        ctx.font = `${tAnn.bold ? '700' : '400'} ${fontPx}px "${tAnn.fontFamily}", "IBM Plex Sans Arabic", sans-serif`;
        ctx.fillStyle = tAnn.color;
        ctx.textBaseline = 'top';
        ctx.direction = 'rtl';

        const align = tAnn.align || 'right';
        ctx.textAlign = align;
        const pad = 6 * scale;
        const lines = wrapRtlText(ctx, tAnn.text, Math.max(20, rw - pad * 2));
        const lineHeight = fontPx * 1.45;
        let anchorX = rx + rw - pad;
        if (align === 'center') anchorX = rx + rw / 2;
        if (align === 'left') anchorX = rx + pad;

        lines.forEach((line, idx) => {
          ctx.fillText(line, anchorX, ry + pad + idx * lineHeight);
        });
        ctx.restore();
        drewVisual = true;
      }
    }

    if (drewVisual) {
      const pngDataUrl = canvas.toDataURL('image/png');
      const pngBytes = Uint8Array.from(atob(pngDataUrl.split(',')[1]), (c) => c.charCodeAt(0));
      const embedded = await doc.embedPng(pngBytes);
      page.drawImage(embedded, { x: 0, y: 0, width: ptW, height: ptH });
    }
  }

  return doc.save();
}

/**
 * تغيير أو إضافة غلاف للمستند (المرحلة 3)
 */
export async function applyCoverPage(
  sourceBytes: Uint8Array,
  cover: CoverConfig,
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(sourceBytes, { ignoreEncryption: true });
  const refSize = doc.getPageCount() > 0 ? doc.getPage(0).getSize() : { width: 595.28, height: 841.89 };
  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(refSize.width * scale);
  canvas.height = Math.round(refSize.height * scale);
  const ctx = canvas.getContext('2d')!;

  if (cover.mode === 'image' && cover.imageDataUrl) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const img = await loadImage(cover.imageDataUrl);
    const ratio = Math.min(canvas.width / img.width, canvas.height / img.height);
    const dw = img.width * ratio;
    const dh = img.height * ratio;
    ctx.drawImage(img, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = cover.bgColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // شريط جانبي أنيق
    ctx.fillStyle = cover.accentColor;
    ctx.fillRect(canvas.width - 36 * scale, 0, 36 * scale, canvas.height);
    ctx.fillRect(60 * scale, canvas.height * 0.62, canvas.width - 150 * scale, 6 * scale);

    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillStyle = cover.textColor;

    ctx.font = `700 ${42 * scale}px "Cairo", "IBM Plex Sans Arabic", sans-serif`;
    const titleLines = wrapRtlText(ctx, cover.title || 'عنوان المستند', canvas.width - 160 * scale);
    titleLines.slice(0, 4).forEach((line, i) => {
      ctx.fillText(line, canvas.width - 80 * scale, canvas.height * 0.3 + i * 58 * scale);
    });

    if (cover.subtitle) {
      ctx.font = `400 ${20 * scale}px "IBM Plex Sans Arabic", sans-serif`;
      ctx.globalAlpha = 0.85;
      ctx.fillText(cover.subtitle, canvas.width - 80 * scale, canvas.height * 0.54);
      ctx.globalAlpha = 1;
    }

    if (cover.author) {
      ctx.font = `600 ${18 * scale}px "IBM Plex Sans Arabic", sans-serif`;
      ctx.fillStyle = cover.accentColor;
      ctx.fillText(cover.author, canvas.width - 80 * scale, canvas.height * 0.69);
    }
  }

  const dataUrl = canvas.toDataURL('image/png');
  const pngBytes = Uint8Array.from(atob(dataUrl.split(',')[1]), (c) => c.charCodeAt(0));
  const img = await doc.embedPng(pngBytes);

  if (cover.action === 'replace-first' && doc.getPageCount() > 0) {
    doc.removePage(0);
  }
  const page = doc.insertPage(0, [refSize.width, refSize.height]);
  page.drawImage(img, { x: 0, y: 0, width: refSize.width, height: refSize.height });

  return doc.save();
}

/**
 * إضافة رأس وتذييل وترقيم صفحات عربي/إنجليزي (المرحلة 3)
 */
export async function applyHeaderFooter(
  sourceBytes: Uint8Array,
  cfg: HeaderFooterConfig,
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(sourceBytes, { ignoreEncryption: true });
  const total = doc.getPageCount();

  for (let i = 0; i < total; i++) {
    if (cfg.skipFirstPage && i === 0) continue;
    const page = doc.getPage(i);
    const { width: ptW, height: ptH } = page.getSize();
    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(ptW * scale);
    canvas.height = Math.round(ptH * scale);
    const ctx = canvas.getContext('2d')!;

    const numVal = cfg.startNumber + i;
    const totalVal = cfg.startNumber + total - 1;
    let pageNumStr = '';
    if (cfg.pageNumberFormat === 'arabic') {
      pageNumStr = toArabicIndicDigits(numVal);
    } else if (cfg.pageNumberFormat === 'western') {
      pageNumStr = String(numVal);
    } else if (cfg.pageNumberFormat === 'arabic-of-total') {
      pageNumStr = `${toArabicIndicDigits(numVal)} / ${toArabicIndicDigits(totalVal)}`;
    } else if (cfg.pageNumberFormat === 'western-of-total') {
      pageNumStr = `${numVal} / ${totalVal}`;
    }

    const headerR = cfg.headerRight;
    const headerC = cfg.pageNumberPosition === 'header-center' && pageNumStr ? pageNumStr : cfg.headerCenter;
    const headerL = cfg.headerLeft;

    const footerR = cfg.pageNumberPosition === 'footer-right' && pageNumStr ? pageNumStr : cfg.footerRight;
    const footerC = cfg.pageNumberPosition === 'footer-center' && pageNumStr ? pageNumStr : cfg.footerCenter;
    const footerL = cfg.pageNumberPosition === 'footer-left' && pageNumStr ? pageNumStr : cfg.footerLeft;

    const fontPx = cfg.fontSize * (canvas.width / 595);
    ctx.font = `500 ${fontPx}px "IBM Plex Sans Arabic", sans-serif`;
    ctx.fillStyle = cfg.color;
    ctx.direction = 'rtl';
    ctx.textBaseline = 'middle';

    const marginX = 32 * scale;
    const headerY = 26 * scale;
    const footerY = canvas.height - 26 * scale;

    if (headerR) { ctx.textAlign = 'right'; ctx.fillText(headerR, canvas.width - marginX, headerY); }
    if (headerC) { ctx.textAlign = 'center'; ctx.fillText(headerC, canvas.width / 2, headerY); }
    if (headerL) { ctx.textAlign = 'left'; ctx.fillText(headerL, marginX, headerY); }

    if (footerR) { ctx.textAlign = 'right'; ctx.fillText(footerR, canvas.width - marginX, footerY); }
    if (footerC) { ctx.textAlign = 'center'; ctx.fillText(footerC, canvas.width / 2, footerY); }
    if (footerL) { ctx.textAlign = 'left'; ctx.fillText(footerL, marginX, footerY); }

    const dataUrl = canvas.toDataURL('image/png');
    const pngBytes = Uint8Array.from(atob(dataUrl.split(',')[1]), (c) => c.charCodeAt(0));
    const embedded = await doc.embedPng(pngBytes);
    page.drawImage(embedded, { x: 0, y: 0, width: ptW, height: ptH });
  }

  return doc.save();
}

/**
 * الحجب النهائي (المرحلة 6):
 * يحوّل الصفحات التي تحتوي على مربعات حجب إلى صور نقطية مع إتلاف النص الأصلي تمامًا
 * بحيث لا يمكن استرجاع المعلومات المحجوبة بأي أداة.
 */
export async function applyPermanentRedaction(
  sourceBytes: Uint8Array,
  redactions: RedactAnnotation[],
): Promise<Uint8Array> {
  if (redactions.length === 0) return new Uint8Array(sourceBytes);

  const pdfJsDoc = await loadPdfDocument(sourceBytes);
  const outDoc = await PDFDocument.create();
  const srcDoc = await PDFDocument.load(sourceBytes, { ignoreEncryption: true });

  for (let pNum = 1; pNum <= pdfJsDoc.numPages; pNum++) {
    const pageRedactions = redactions.filter((r) => r.pageNumber === pNum && !r.hidden);
    if (pageRedactions.length === 0) {
      const [copied] = await outDoc.copyPages(srcDoc, [pNum - 1]);
      outDoc.addPage(copied);
      continue;
    }

    const jsPage = await pdfJsDoc.getPage(pNum);
    const ptVp = jsPage.getViewport({ scale: 1 });
    const renderVp = jsPage.getViewport({ scale: 2.0 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(renderVp.width);
    canvas.height = Math.floor(renderVp.height);
    const ctx = canvas.getContext('2d')!;
    await jsPage.render({ canvasContext: ctx, viewport: renderVp, canvas }).promise;

    // رسم مربعات سوداء دائمة فوق المناطق المحجوبة
    ctx.fillStyle = '#000000';
    for (const r of pageRedactions) {
      ctx.fillRect(
        r.x * canvas.width,
        r.y * canvas.height,
        r.width * canvas.width,
        r.height * canvas.height,
      );
    }

    const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.92);
    const jpegBytes = Uint8Array.from(atob(jpegDataUrl.split(',')[1]), (c) => c.charCodeAt(0));
    const embedded = await outDoc.embedJpg(jpegBytes);
    const outPage = outDoc.addPage([ptVp.width, ptVp.height]);
    outPage.drawImage(embedded, { x: 0, y: 0, width: ptVp.width, height: ptVp.height });
  }

  return outDoc.save();
}
