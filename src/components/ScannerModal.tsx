import React, { useRef, useState } from 'react';
import {
  X,
  Camera,
  ImagePlus,
  RotateCw,
  Trash2,
  FilePlus2,
  ScanText,
  Download,
  Loader2,
  Check,
} from 'lucide-react';
import { PDFDocument } from 'pdf-lib';

export type ScanFilter = 'scan' | 'magic' | 'gray' | 'original';

interface ScannedPage {
  id: string;
  rawUrl: string;
  processedUrl: string;
  filter: ScanFilter;
  rotation: number;
}

interface ScannerModalProps {
  hasActiveDoc: boolean;
  onClose: () => void;
  onSaveAsNewPdf: (name: string, bytes: Uint8Array) => Promise<void>;
  onInsertIntoActivePdf?: (imageDataUrls: string[]) => Promise<void>;
  onRunOcrOnText?: (text: string) => void;
  onError: (msg: string) => void;
}

function loadImg(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

async function processImageCanvas(
  rawUrl: string,
  filter: ScanFilter,
  rotation: number,
): Promise<string> {
  const img = await loadImg(rawUrl);
  const maxDim = 1800;
  let w = img.naturalWidth || img.width;
  let h = img.naturalHeight || img.height;
  if (w > maxDim || h > maxDim) {
    const s = maxDim / Math.max(w, h);
    w = Math.round(w * s);
    h = Math.round(h * s);
  }

  const swap = rotation % 180 !== 0;
  const cw = swap ? h : w;
  const ch = swap ? w : h;

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) return rawUrl;

  ctx.save();
  ctx.translate(cw / 2, ch / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  ctx.restore();

  if (filter !== 'original') {
    const imgData = ctx.getImageData(0, 0, cw, ch);
    const d = imgData.data;

    if (filter === 'scan') {
      // تصفية المستند (تبييض الورق وتوضيح الحبر العربي الأسود)
      for (let i = 0; i < d.length; i += 4) {
        const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        // رفع التباين وتبييض الخلفية
        let v = (lum - 128) * 1.9 + 150;
        if (v > 205) v = 255;
        else if (v < 45) v = 0;
        v = Math.max(0, Math.min(255, v));
        d[i] = v;
        d[i + 1] = v;
        d[i + 2] = v;
      }
    } else if (filter === 'gray') {
      for (let i = 0; i < d.length; i += 4) {
        const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        const v = Math.max(0, Math.min(255, (lum - 128) * 1.3 + 135));
        d[i] = v;
        d[i + 1] = v;
        d[i + 2] = v;
      }
    } else if (filter === 'magic') {
      for (let i = 0; i < d.length; i += 4) {
        for (let c = 0; c < 3; c++) {
          const val = (d[i + c] - 128) * 1.35 + 140;
          d[i + c] = Math.max(0, Math.min(255, val));
        }
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }

  return canvas.toDataURL('image/jpeg', 0.9);
}

export const ScannerModal: React.FC<ScannerModalProps> = ({
  hasActiveDoc,
  onClose,
  onSaveAsNewPdf,
  onInsertIntoActivePdf,
  onRunOcrOnText,
  onError,
}) => {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  const [pages, setPages] = useState<ScannedPage[]>([]);
  const [activeFilter, setActiveFilter] = useState<ScanFilter>('scan');
  const [docName, setDocName] = useState(() => `مستند-ممسوح-${new Date().toISOString().slice(0, 10)}`);
  const [busyText, setBusyText] = useState<string | null>(null);
  const [ocrResult, setOcrResult] = useState('');

  const addFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusyText('جارٍ معالجة الصور وتحسينها…');
    try {
      const added: ScannedPage[] = [];
      for (const file of Array.from(files)) {
        const rawUrl = await new Promise<string>((res, rej) => {
          const r = new FileReader();
          r.onload = () => res(String(r.result));
          r.onerror = rej;
          r.readAsDataURL(file);
        });
        const processedUrl = await processImageCanvas(rawUrl, activeFilter, 0);
        added.push({
          id: `sc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          rawUrl,
          processedUrl,
          filter: activeFilter,
          rotation: 0,
        });
      }
      setPages((prev) => [...prev, ...added]);
    } catch {
      onError('تعذّر قراءة الصورة المحددة.');
    } finally {
      setBusyText(null);
    }
  };

  const applyFilterToAll = async (nextFilter: ScanFilter) => {
    setActiveFilter(nextFilter);
    if (pages.length === 0) return;
    setBusyText('جارٍ تطبيق الفلتر…');
    try {
      const updated = await Promise.all(
        pages.map(async (p) => ({
          ...p,
          filter: nextFilter,
          processedUrl: await processImageCanvas(p.rawUrl, nextFilter, p.rotation),
        })),
      );
      setPages(updated);
    } finally {
      setBusyText(null);
    }
  };

  const rotatePage = async (id: string) => {
    const target = pages.find((p) => p.id === id);
    if (!target) return;
    const nextRot = (target.rotation + 90) % 360;
    const processedUrl = await processImageCanvas(target.rawUrl, target.filter, nextRot);
    setPages((prev) => prev.map((p) => (p.id === id ? { ...p, rotation: nextRot, processedUrl } : p)));
  };

  const buildPdfBytes = async (): Promise<Uint8Array> => {
    const doc = await PDFDocument.create();
    for (const p of pages) {
      const resp = await fetch(p.processedUrl);
      const bytes = new Uint8Array(await resp.arrayBuffer());
      const jpg = await doc.embedJpg(bytes);
      const page = doc.addPage([595.28, 841.89]);
      const scale = Math.min(575.28 / jpg.width, 821.89 / jpg.height);
      const dw = jpg.width * scale;
      const dh = jpg.height * scale;
      page.drawImage(jpg, {
        x: (595.28 - dw) / 2,
        y: (841.89 - dh) / 2,
        width: dw,
        height: dh,
      });
    }
    return doc.save();
  };

  const handleSavePdf = async () => {
    if (pages.length === 0) return;
    setBusyText('جارٍ إنشاء ملف PDF من المسح الضوئي…');
    try {
      const bytes = await buildPdfBytes();
      await onSaveAsNewPdf(docName.trim() || 'مستند-ممسوح', bytes);
      onClose();
    } catch {
      onError('تعذّر إنشاء ملف PDF.');
    } finally {
      setBusyText(null);
    }
  };

  const handleInsertIntoCurrent = async () => {
    if (pages.length === 0 || !onInsertIntoActivePdf) return;
    setBusyText('جارٍ إدراج الصفحات الممسوحة في الملف الحالي…');
    try {
      await onInsertIntoActivePdf(pages.map((p) => p.processedUrl));
      onClose();
    } catch {
      onError('تعذّر إدراج الصفحات.');
    } finally {
      setBusyText(null);
    }
  };

  const handleOcr = async () => {
    if (pages.length === 0) return;
    setBusyText('جارٍ استخراج النص العربي والإنجليزي (OCR)…');
    try {
      const { createWorker } = await import('tesseract.js');
      const worker = await createWorker('ara+eng');
      const parts: string[] = [];
      for (let i = 0; i < pages.length; i++) {
        const { data } = await worker.recognize(pages[i].processedUrl);
        if (data.text?.trim()) parts.push(`--- صفحة ${i + 1} ---\n${data.text.trim()}`);
      }
      await worker.terminate();
      setOcrResult(parts.join('\n\n') || 'لم يتم العثور على نص واضح.');
    } catch {
      onError('تعذّر تشغيل OCR (تأكد من الاتصال بالإنترنت أول مرة لتحميل حزمة اللغة العربية).');
    } finally {
      setBusyText(null);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="الماسح الضوئي للمستندات">
      <div className="modal-card wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            <Camera size={18} color="var(--accent)" />
            الماسح الضوئي الذكي (كاميرا / صور ← PDF)
          </h2>
          <button className="icon-btn" onClick={onClose} aria-label="إغلاق">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ gap: 14 }}>
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={(e) => {
              addFiles(e.target.files);
              if (cameraInputRef.current) cameraInputRef.current.value = '';
            }}
          />
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              addFiles(e.target.files);
              if (galleryInputRef.current) galleryInputRef.current.value = '';
            }}
          />

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button className="btn btn-primary btn-sm" onClick={() => cameraInputRef.current?.click()}>
              <Camera size={15} /> تصوير بالكاميرا
            </button>
            <button className="btn btn-secondary btn-sm" onClick={() => galleryInputRef.current?.click()}>
              <ImagePlus size={15} /> اختيار صور من الجهاز
            </button>

            <div style={{ flex: 1 }} />

            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {([
                { id: 'scan', label: 'مسح حاد (أبيض وأسود)' },
                { id: 'magic', label: 'تحسين الألوان' },
                { id: 'gray', label: 'رمادي' },
                { id: 'original', label: 'أصلي' },
              ] as Array<{ id: ScanFilter; label: string }>).map((f) => (
                <button
                  key={f.id}
                  className={`btn btn-sm ${activeFilter === f.id ? 'btn-soft' : 'btn-ghost'}`}
                  onClick={() => applyFilterToAll(f.id)}
                >
                  {activeFilter === f.id && <Check size={13} />}
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {pages.length === 0 ? (
            <div className="drop-hero" style={{ padding: '32px 16px' }}>
              <Camera size={36} color="var(--accent)" style={{ marginBottom: 10 }} />
              <strong style={{ fontSize: 15, display: 'block', marginBottom: 4 }}>
                صوّر الورق أو الكتب وحوّلها لملف PDF صافي فورًا
              </strong>
              <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                يقوم قِرْطَاس بتبييض الخلفية وتوضيح النص العربي تلقائيًا مع دعم استخراج النص (OCR).
              </span>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10, maxHeight: 280, overflowY: 'auto' }}>
              {pages.map((p, idx) => (
                <div
                  key={p.id}
                  style={{
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border)',
                    borderRadius: 10,
                    padding: 6,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <img
                    src={p.processedUrl}
                    alt={`صفحة ممسوحة ${idx + 1}`}
                    style={{ width: '100%', height: 170, objectFit: 'contain', borderRadius: 6, background: '#f5f5f5' }}
                  />
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: 11.5, fontWeight: 700 }}>صفحة {idx + 1}</span>
                    <div style={{ display: 'flex', gap: 2 }}>
                      <button className="thumb-mini-btn" onClick={() => rotatePage(p.id)} title="تدوير 90°">
                        <RotateCw size={13} />
                      </button>
                      <button
                        className="thumb-mini-btn danger"
                        onClick={() => setPages((prev) => prev.filter((x) => x.id !== p.id))}
                        title="حذف"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {pages.length > 0 && (
            <div>
              <label className="field-label">اسم ملف PDF الناتج</label>
              <input className="input" value={docName} onChange={(e) => setDocName(e.target.value)} />
            </div>
          )}

          {ocrResult && (
            <div style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: 10, padding: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <strong style={{ fontSize: 12.5 }}>النص المستخرج (OCR)</strong>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button className="btn btn-ghost btn-sm" onClick={() => navigator.clipboard.writeText(ocrResult)}>
                    نسخ النص
                  </button>
                  {onRunOcrOnText && (
                    <button className="btn btn-soft btn-sm" onClick={() => onRunOcrOnText(ocrResult)}>
                      إرسال للمساعد الذكي
                    </button>
                  )}
                </div>
              </div>
              <textarea
                className="input"
                rows={4}
                value={ocrResult}
                onChange={(e) => setOcrResult(e.target.value)}
                style={{ fontSize: 12.5, lineHeight: 1.6 }}
              />
            </div>
          )}

          {busyText && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--accent)', fontWeight: 600 }}>
              <Loader2 size={16} className="spin" /> {busyText}
            </div>
          )}
        </div>

        <div className="modal-footer">
          {pages.length > 0 && (
            <>
              <button className="btn btn-secondary btn-sm" onClick={handleOcr} disabled={Boolean(busyText)}>
                <ScanText size={15} /> استخراج النص (OCR)
              </button>
              {hasActiveDoc && onInsertIntoActivePdf && (
                <button className="btn btn-soft btn-sm" onClick={handleInsertIntoCurrent} disabled={Boolean(busyText)}>
                  <FilePlus2 size={15} /> إدراج في الملف الحالي
                </button>
              )}
              <button className="btn btn-primary btn-sm" onClick={handleSavePdf} disabled={Boolean(busyText)}>
                <Download size={15} /> حفظ وفتح كـ PDF ({pages.length})
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
