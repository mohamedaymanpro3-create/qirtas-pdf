import React, { useMemo, useState } from 'react';
import { X, Scissors, Download, Loader2, FolderOpen } from 'lucide-react';
import { parsePageRange, toWesternDigits } from '../utils/arabicSearch';
import { extractPagesFromPdf, splitPdfEveryN } from '../utils/pdfOperations';
import { triggerDownload } from '../utils/pdfEngine';

interface SplitModalProps {
  docName: string;
  docBytes: Uint8Array;
  totalPages: number;
  currentPage: number;
  onClose: () => void;
  onExtractedOpen: (name: string, bytes: Uint8Array, pageCount: number) => void;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

export const SplitModal: React.FC<SplitModalProps> = ({
  docName,
  docBytes,
  totalPages,
  currentPage,
  onClose,
  onExtractedOpen,
  onSuccess,
  onError,
}) => {
  const [mode, setMode] = useState<'range' | 'every' | 'current'>('range');
  const [rangeText, setRangeText] = useState(
    totalPages >= 2 ? `1-${Math.min(2, totalPages)}` : '1',
  );
  const [everyN, setEveryN] = useState(Math.max(1, Math.min(2, totalPages)));
  const [busy, setBusy] = useState(false);

  const baseName = useMemo(() => docName.replace(/\.pdf$/i, ''), [docName]);

  const parsedRange = useMemo(
    () => parsePageRange(rangeText, totalPages),
    [rangeText, totalPages],
  );

  const chunkCount = useMemo(
    () => Math.ceil(totalPages / Math.max(1, everyN)),
    [totalPages, everyN],
  );

  const handleExtract = async (openInApp: boolean) => {
    const pages = mode === 'current' ? [currentPage] : parsedRange;
    if (pages.length === 0) {
      onError('أدخل نطاق صفحات صحيحًا مثل: 1, 3, 5-8');
      return;
    }
    setBusy(true);
    try {
      const outBytes = await extractPagesFromPdf(docBytes, pages);
      const outName =
        mode === 'current'
          ? `${baseName} - صفحة ${currentPage}.pdf`
          : `${baseName} - مقتطف (${pages.length} ص).pdf`;
      triggerDownload(outBytes, outName);
      if (openInApp) {
        onExtractedOpen(outName, outBytes, pages.length);
      } else {
        onSuccess(`تم استخراج وتنزيل ${pages.length} صفحة بنجاح.`);
        onClose();
      }
    } catch {
      onError('تعذّر تقسيم الملف.');
    } finally {
      setBusy(false);
    }
  };

  const handleSplitEvery = async () => {
    setBusy(true);
    try {
      const parts = await splitPdfEveryN(docBytes, everyN);
      parts.forEach((part, idx) => {
        setTimeout(() => {
          triggerDownload(part.bytes, `${baseName} - جزء ${idx + 1} (${part.label}).pdf`);
        }, idx * 220);
      });
      onSuccess(`جارٍ تنزيل ${parts.length} ملفات مقسّمة داخل جهازك.`);
      onClose();
    } catch {
      onError('تعذّر تقسيم الملف إلى أجزاء.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="تقسيم واستخراج صفحات">
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            <Scissors size={18} />
            تقسيم واستخراج الصفحات
          </h2>
          <button className="icon-btn" onClick={onClose} aria-label="إغلاق">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="segmented">
            <button
              type="button"
              className={`seg-btn ${mode === 'range' ? 'active' : ''}`}
              onClick={() => setMode('range')}
            >
              نطاق مخصص
            </button>
            <button
              type="button"
              className={`seg-btn ${mode === 'every' ? 'active' : ''}`}
              onClick={() => setMode('every')}
            >
              كل N صفحة
            </button>
            <button
              type="button"
              className={`seg-btn ${mode === 'current' ? 'active' : ''}`}
              onClick={() => setMode('current')}
            >
              الصفحة الحالية
            </button>
          </div>

          {mode === 'range' && (
            <div>
              <label className="field-label" htmlFor="split-range">
                أرقام الصفحات المراد استخراجها (من 1 إلى {totalPages})
              </label>
              <input
                id="split-range"
                className="input"
                dir="ltr"
                value={rangeText}
                onChange={(e) => setRangeText(e.target.value)}
                placeholder="مثال: 1, 3, 5-8"
              />
              <div className="field-hint">
                يدعم الأرقام العربية والإنجليزية والفواصل.{' '}
                {parsedRange.length > 0 ? (
                  <strong style={{ color: 'var(--accent)' }}>
                    سيتم استخراج {parsedRange.length} صفحة: {parsedRange.slice(0, 12).join('، ')}
                    {parsedRange.length > 12 ? '…' : ''}
                  </strong>
                ) : (
                  <span style={{ color: 'var(--danger)' }}>لم يتم التعرف على صفحات صالحة.</span>
                )}
              </div>
            </div>
          )}

          {mode === 'every' && (
            <div>
              <label className="field-label" htmlFor="split-every">
                عدد الصفحات في كل جزء
              </label>
              <input
                id="split-every"
                type="number"
                min={1}
                max={totalPages}
                className="input"
                value={everyN}
                onChange={(e) => {
                  const n = parseInt(toWesternDigits(e.target.value), 10);
                  setEveryN(Number.isNaN(n) ? 1 : Math.max(1, Math.min(totalPages, n)));
                }}
              />
              <div className="field-hint">
                سيتم إنشاء <strong style={{ color: 'var(--accent)' }}>{chunkCount} ملفات</strong>{' '}
                وتنزيلها مباشرة على جهازك.
              </div>
            </div>
          )}

          {mode === 'current' && (
            <div
              style={{
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                borderRadius: 12,
                padding: 14,
                fontSize: 13.5,
              }}
            >
              سيتم حفظ الصفحة الحالية رقم <strong>{currentPage}</strong> كملف PDF مستقل.
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose} disabled={busy}>
            إلغاء
          </button>

          {mode === 'every' ? (
            <button className="btn btn-primary" onClick={handleSplitEvery} disabled={busy}>
              {busy ? <Loader2 size={15} className="spin" /> : <Download size={15} />}
              تقسيم وتنزيل ({chunkCount} ملفات)
            </button>
          ) : (
            <>
              <button
                className="btn btn-soft"
                onClick={() => handleExtract(false)}
                disabled={busy || (mode === 'range' && parsedRange.length === 0)}
              >
                {busy ? <Loader2 size={15} className="spin" /> : <Download size={15} />}
                استخراج وتنزيل
              </button>
              <button
                className="btn btn-primary"
                onClick={() => handleExtract(true)}
                disabled={busy || (mode === 'range' && parsedRange.length === 0)}
              >
                {busy ? <Loader2 size={15} className="spin" /> : <FolderOpen size={15} />}
                استخراج وفتح
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
