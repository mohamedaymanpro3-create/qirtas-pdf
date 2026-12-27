import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { loadPdfDocument } from './pdfEngine';

export type CompressionPreset = 'high' | 'balanced' | 'smallest';

export interface CompressionOptions {
  preset: CompressionPreset;
  dpi: number; // 72..200
  jpegQuality: number; // 0.35..0.95
  preserveSelectableText: boolean;
}

export const COMPRESSION_PRESETS: Record<
  CompressionPreset,
  { label: string; desc: string; dpi: number; jpegQuality: number }
> = {
  high: {
    label: 'جودة عالية',
    desc: 'أفضل وضوح للصور والخطوط مع تقليص خفيف للحجم.',
    dpi: 150,
    jpegQuality: 0.85,
  },
  balanced: {
    label: 'متوازنة',
    desc: 'توازن مثالي بين وضوح القراءة وحجم ملف مناسب للمشاركة.',
    dpi: 110,
    jpegQuality: 0.68,
  },
  smallest: {
    label: 'أصغر حجم',
    desc: 'أقصى ضغط لتقليل الحجم لإرساله عبر الموبايل والبريد.',
    dpi: 80,
    jpegQuality: 0.46,
  },
};

/**
 * ضغط PDF داخل الجهاز:
 * - عند تفعيل "الحفاظ على النص قابلًا للتحديد": يضغط البيانات الوصفية وتدفقات الكائنات،
 *   ويعيد ضغط الصور النقطية المضمنة (DCTDecode JPEG) داخل الملف مع إبقاء النصوص المتجهة سليمة 100%.
 * - عند إيقافه (أو للملفات الممسوحة ضوئيًا): يعيد بناء الصفحات بدقة DPI وجودة JPEG المحددة.
 */
export async function compressPdf(
  sourceBytes: Uint8Array,
  opts: CompressionOptions,
  onProgress?: (current: number, total: number) => void,
): Promise<{
  bytes: Uint8Array;
  originalSize: number;
  compressedSize: number;
  previewDataUrl?: string;
  imagesRecompressed: number;
}> {
  const originalSize = sourceBytes.byteLength;

  if (opts.preserveSelectableText) {
    const doc = await PDFDocument.load(sourceBytes, { ignoreEncryption: true });
    // تنظيف البيانات الوصفية غير الضرورية
    doc.setTitle('');
    doc.setAuthor('');
    doc.setSubject('');
    doc.setKeywords([]);
    doc.setProducer('Qirtas PDF');
    doc.setCreator('Qirtas PDF');

    // محاولة إعادة ضغط صور JPEG المضمنة مباشرة دون المساس بالنص المتجه
    let imagesRecompressed = 0;
    const indirectObjects = doc.context.enumerateIndirectObjects();
    const total = indirectObjects.length;

    for (let i = 0; i < total; i++) {
      const [, obj] = indirectObjects[i];
      if (obj instanceof PDFRawStream) {
        const dict = obj.dict;
        const subtype = dict.lookup(PDFName.of('Subtype'));
        const filter = dict.lookup(PDFName.of('Filter'));

        if (
          subtype?.toString() === '/Image' &&
          filter?.toString() === '/DCTDecode' &&
          obj.contents.byteLength > 15000
        ) {
          try {
            const copy = new Uint8Array(obj.contents);
            const blob = new Blob([copy], { type: 'image/jpeg' });
            const url = URL.createObjectURL(blob);
            const img = await new Promise<HTMLImageElement>((res, rej) => {
              const el = new Image();
              el.onload = () => res(el);
              el.onerror = rej;
              el.src = url;
            });
            URL.revokeObjectURL(url);

            const maxDim = Math.round((opts.dpi / 72) * 595);
            const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(img.width * scale));
            canvas.height = Math.max(1, Math.round(img.height * scale));
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
              const dataUrl = canvas.toDataURL('image/jpeg', opts.jpegQuality);
              const nextBytes = Uint8Array.from(atob(dataUrl.split(',')[1]), (c) => c.charCodeAt(0));
              if (nextBytes.byteLength < obj.contents.byteLength) {
                (obj as unknown as { contents: Uint8Array }).contents = nextBytes;
                dict.set(PDFName.of('Width'), doc.context.obj(canvas.width));
                dict.set(PDFName.of('Height'), doc.context.obj(canvas.height));
                dict.set(PDFName.of('Length'), doc.context.obj(nextBytes.byteLength));
                imagesRecompressed += 1;
              }
            }
          } catch {
            // keep original image stream safely
          }
        }
      }
      if (onProgress && (i === total - 1 || i % 10 === 0)) {
        onProgress(i + 1, total);
      }
    }

    const bytes = await doc.save({ useObjectStreams: true });
    // إنشاء صورة معاينة للصفحة الأولى
    let previewDataUrl: string | undefined;
    try {
      const previewDoc = await loadPdfDocument(bytes);
      const p1 = await previewDoc.getPage(1);
      const vp = p1.getViewport({ scale: 0.7 });
      const c = document.createElement('canvas');
      c.width = Math.floor(vp.width);
      c.height = Math.floor(vp.height);
      const ctx = c.getContext('2d');
      if (ctx) {
        await p1.render({ canvasContext: ctx, viewport: vp, canvas: c }).promise;
        previewDataUrl = c.toDataURL('image/jpeg', 0.8);
      }
    } catch {
      // ignore preview error
    }

    return {
      bytes,
      originalSize,
      compressedSize: bytes.byteLength,
      previewDataUrl,
      imagesRecompressed,
    };
  }

  // الوضع الثاني: ضغط كامل بإعادة تصيير الصفحات بدقة DPI وجودة JPEG المختارة
  const pdfJsDoc = await loadPdfDocument(sourceBytes);
  const outDoc = await PDFDocument.create();
  const scale = opts.dpi / 72;
  let previewDataUrl: string | undefined;

  for (let pNum = 1; pNum <= pdfJsDoc.numPages; pNum++) {
    const page = await pdfJsDoc.getPage(pNum);
    const ptVp = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(vp.width));
    canvas.height = Math.max(1, Math.floor(vp.height));
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;

    const dataUrl = canvas.toDataURL('image/jpeg', opts.jpegQuality);
    if (pNum === 1) previewDataUrl = dataUrl;

    const jpgBytes = Uint8Array.from(atob(dataUrl.split(',')[1]), (c) => c.charCodeAt(0));
    const embedded = await outDoc.embedJpg(jpgBytes);
    const outPage = outDoc.addPage([ptVp.width, ptVp.height]);
    outPage.drawImage(embedded, { x: 0, y: 0, width: ptVp.width, height: ptVp.height });

    if (onProgress) onProgress(pNum, pdfJsDoc.numPages);
  }

  const bytes = await outDoc.save({ useObjectStreams: true });
  return {
    bytes,
    originalSize,
    compressedSize: bytes.byteLength,
    previewDataUrl,
    imagesRecompressed: pdfJsDoc.numPages,
  };
}
