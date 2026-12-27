import React, { useEffect, useRef, useState } from 'react';
import { X, Crop, RotateCcw, Loader2 } from 'lucide-react';
import type { PDFDocProxy } from '../utils/pdfEngine';
import type { CropMargins } from '../types';

interface CropModalProps {
  pdfDoc: PDFDocProxy;
  currentPage: number;
  totalPages: number;
  onClose: () => void;
  onApply: (margins: CropMargins, scope: 'current' | 'all') => Promise<void>;
}

export const CropModal: React.FC<CropModalProps> = ({
  pdfDoc,
  currentPage,
  totalPages,
  onClose,
  onApply,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [margins, setMargins] = useState<CropMargins>({
    top: 4,
    bottom: 4,
    left: 4,
    right: 4,
  });
  const [scope, setScope] = useState<'current' | 'all'>('current');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const page = await pdfDoc.getPage(currentPage);
        const baseViewport = page.getViewport({ scale: 1 });
        const scale = Math.min(1.2, 420 / baseViewport.width, 360 / baseViewport.height);
        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      } catch {
        // ignore render cancellation
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, currentPage]);

  const update = (key: keyof CropMargins, value: number) => {
    setMargins((prev) => ({
      ...prev,
      [key]: Math.max(0, Math.min(40, value)),
    }));
  };

  const handleApply = async () => {
    setBusy(true);
    try {
      await onApply(margins, scope);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="قص الصفحات">
      <div className="modal-card wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            <Crop size={18} />
            قص هوامش الصفحة
          </h2>
          <button className="icon-btn" onClick={onClose} aria-label="إغلاق">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="crop-layout">
            <div className="crop-stage">
              <div className="crop-preview-box">
                <canvas ref={canvasRef} />
                {/* الأقنعة المظللة لمناطق القص */}
                <div
                  className="crop-overlay-mask"
                  style={{ top: 0, left: 0, right: 0, height: `${margins.top}%` }}
                />
                <div
                  className="crop-overlay-mask"
                  style={{ bottom: 0, left: 0, right: 0, height: `${margins.bottom}%` }}
                />
                <div
                  className="crop-overlay-mask"
                  style={{
                    top: `${margins.top}%`,
                    bottom: `${margins.bottom}%`,
                    left: 0,
                    width: `${margins.left}%`,
                  }}
                />
                <div
                  className="crop-overlay-mask"
                  style={{
                    top: `${margins.top}%`,
                    bottom: `${margins.bottom}%`,
                    right: 0,
                    width: `${margins.right}%`,
                  }}
                />
                <div
                  className="crop-guide-frame"
                  style={{
                    top: `${margins.top}%`,
                    bottom: `${margins.bottom}%`,
                    left: `${margins.left}%`,
                    right: `${margins.right}%`,
                  }}
                />
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  className="btn btn-soft btn-sm"
                  onClick={() => setMargins({ top: 6, bottom: 6, left: 6, right: 6 })}
                >
                  إزالة هوامش متوازنة (6%)
                </button>
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() => setMargins({ top: 10, bottom: 10, left: 8, right: 8 })}
                >
                  قص أعمق
                </button>
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => setMargins({ top: 0, bottom: 0, left: 0, right: 0 })}
                >
                  <RotateCcw size={14} />
                  إعادة تعيين
                </button>
              </div>

              <div className="crop-slider-row">
                <header>
                  <span>الهامش العلوي</span>
                  <span>{margins.top}%</span>
                </header>
                <input
                  type="range"
                  min={0}
                  max={40}
                  value={margins.top}
                  onChange={(e) => update('top', Number(e.target.value))}
                />
              </div>

              <div className="crop-slider-row">
                <header>
                  <span>الهامش السفلي</span>
                  <span>{margins.bottom}%</span>
                </header>
                <input
                  type="range"
                  min={0}
                  max={40}
                  value={margins.bottom}
                  onChange={(e) => update('bottom', Number(e.target.value))}
                />
              </div>

              <div className="crop-slider-row">
                <header>
                  <span>الهامش الأيمن</span>
                  <span>{margins.right}%</span>
                </header>
                <input
                  type="range"
                  min={0}
                  max={40}
                  value={margins.right}
                  onChange={(e) => update('right', Number(e.target.value))}
                />
              </div>

              <div className="crop-slider-row">
                <header>
                  <span>الهامش الأيسر</span>
                  <span>{margins.left}%</span>
                </header>
                <input
                  type="range"
                  min={0}
                  max={40}
                  value={margins.left}
                  onChange={(e) => update('left', Number(e.target.value))}
                />
              </div>

              <div>
                <div className="field-label">نطاق التطبيق</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <button
                    type="button"
                    className={`seg-btn ${scope === 'current' ? 'active' : ''}`}
                    onClick={() => setScope('current')}
                  >
                    الصفحة الحالية ({currentPage})
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${scope === 'all' ? 'active' : ''}`}
                    onClick={() => setScope('all')}
                  >
                    كل الصفحات ({totalPages})
                  </button>
                </div>
              </div>

              <div className="field-hint">
                القص يغيّر حدود العرض الفعلية داخل ملف الـ PDF (CropBox) مع الحفاظ على دقة النص والصورة كاملة.
              </div>
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose} disabled={busy}>
            إلغاء
          </button>
          <button className="btn btn-primary" onClick={handleApply} disabled={busy}>
            {busy ? <Loader2 size={15} className="spin" /> : <Crop size={15} />}
            تطبيق القص
          </button>
        </div>
      </div>
    </div>
  );
};
