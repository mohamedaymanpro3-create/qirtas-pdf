import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  LayoutGrid,
  RotateCw,
  RotateCcw,
  Copy,
  Trash2,
  FilePlus2,
  ArrowRight,
  ArrowLeft,
  Scissors,
  Check,
} from 'lucide-react';
import type { PDFDocProxy } from '../utils/pdfEngine';

interface OrganizeModalProps {
  pdfDoc: PDFDocProxy;
  totalPages: number;
  onClose: () => void;
  onRotatePages: (pages: number[], delta: 90 | -90) => Promise<void>;
  onDeletePages: (pages: number[]) => Promise<void>;
  onDuplicatePage: (page: number) => Promise<void>;
  onReorderPages: (newOrder: number[]) => Promise<void>;
  onExtractPages: (pages: number[]) => Promise<void>;
  onOpenInsert: () => void;
}

const OrgThumbCanvas: React.FC<{ pdfDoc: PDFDocProxy; pageNumber: number }> = ({
  pdfDoc,
  pageNumber,
}) => {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        const vp1 = page.getViewport({ scale: 1 });
        const scale = Math.min(0.45, 160 / vp1.width);
        const viewport = page.getViewport({ scale });
        const canvas = ref.current;
        if (!canvas || cancelled) return;
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pageNumber]);

  return <canvas ref={ref} />;
};

export const OrganizeModal: React.FC<OrganizeModalProps> = ({
  pdfDoc,
  totalPages,
  onClose,
  onRotatePages,
  onDeletePages,
  onDuplicatePage,
  onReorderPages,
  onExtractPages,
  onOpenInsert,
}) => {
  const [selected, setSelected] = useState<number[]>([]);
  const [order, setOrder] = useState<number[]>(() =>
    Array.from({ length: totalPages }, (_, i) => i + 1),
  );
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setOrder(Array.from({ length: totalPages }, (_, i) => i + 1));
    setSelected([]);
  }, [totalPages, pdfDoc]);

  const toggleSelect = (p: number) => {
    setSelected((prev) =>
      prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p].sort((a, b) => a - b),
    );
  };

  const commitReorder = async (next: number[]) => {
    setOrder(next);
    setBusy(true);
    try {
      await onReorderPages(next);
    } finally {
      setBusy(false);
    }
  };

  const moveIndex = async (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= order.length || busy) return;
    const next = [...order];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    await commitReorder(next);
  };

  const handleDrop = async (targetIdx: number) => {
    if (dragIdx === null || dragIdx === targetIdx || busy) {
      setDragIdx(null);
      setOverIdx(null);
      return;
    }
    const next = [...order];
    const [moved] = next.splice(dragIdx, 1);
    next.splice(targetIdx, 0, moved);
    setDragIdx(null);
    setOverIdx(null);
    await commitReorder(next);
  };

  const activeSelection = selected;

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="تنظيم الصفحات">
      <div className="modal-card wide" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 1040 }}>
        <div className="modal-header">
          <h2>
            <LayoutGrid size={18} />
            تنظيم الصفحات ({totalPages})
          </h2>
          <button className="icon-btn" onClick={onClose} aria-label="إغلاق">
            <X size={18} />
          </button>
        </div>

        <div
          style={{
            padding: '10px 20px',
            borderBottom: '1px solid var(--border)',
            background: 'var(--bg-subtle)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <button
            className="btn btn-secondary btn-sm"
            onClick={() =>
              setSelected(selected.length === totalPages ? [] : Array.from({ length: totalPages }, (_, i) => i + 1))
            }
          >
            {selected.length === totalPages ? 'إلغاء التحديد' : 'تحديد الكل'}
          </button>

          <button
            className="btn btn-secondary btn-sm"
            disabled={activeSelection.length === 0 || busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onRotatePages(activeSelection, 90);
              } finally {
                setBusy(false);
              }
            }}
          >
            <RotateCw size={14} />
            تدوير يمين
          </button>

          <button
            className="btn btn-secondary btn-sm"
            disabled={activeSelection.length === 0 || busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onRotatePages(activeSelection, -90);
              } finally {
                setBusy(false);
              }
            }}
          >
            <RotateCcw size={14} />
            تدوير يسار
          </button>

          <button
            className="btn btn-secondary btn-sm"
            disabled={activeSelection.length !== 1 || busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onDuplicatePage(activeSelection[0]);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Copy size={14} />
            نسخ
          </button>

          <button
            className="btn btn-secondary btn-sm"
            disabled={activeSelection.length === 0 || busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onExtractPages(activeSelection);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Scissors size={14} />
            استخراج المحدد
          </button>

          <button
            className="btn btn-danger-soft btn-sm"
            disabled={activeSelection.length === 0 || activeSelection.length >= totalPages || busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onDeletePages(activeSelection);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Trash2 size={14} />
            حذف ({activeSelection.length})
          </button>

          <div style={{ flex: 1 }} />

          <button className="btn btn-soft btn-sm" onClick={onOpenInsert} disabled={busy}>
            <FilePlus2 size={14} />
            إضافة صفحة
          </button>
        </div>

        <div className="modal-body" style={{ minHeight: 320 }}>
          <div className="field-hint" style={{ marginTop: 0 }}>
            اضغط لتحديد صفحة أو أكثر، أو اسحب وأفلت لإعادة الترتيب، أو استخدم الأسهم للتبديل على الموبايل والتابلت.
          </div>

          <div className="organize-grid">
            {order.map((pageNum, idx) => {
              const isSelected = selected.includes(pageNum);
              return (
                <div
                  key={`${pageNum}-${idx}`}
                  className={`org-card ${isSelected ? 'selected' : ''} ${overIdx === idx ? 'drag-target' : ''}`}
                  draggable={!busy}
                  onDragStart={() => setDragIdx(idx)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (overIdx !== idx) setOverIdx(idx);
                  }}
                  onDragLeave={() => setOverIdx(null)}
                  onDrop={() => handleDrop(idx)}
                  onClick={() => toggleSelect(pageNum)}
                >
                  <div className="org-thumb">
                    <OrgThumbCanvas pdfDoc={pdfDoc} pageNumber={pageNum} />
                  </div>
                  <div className="org-meta">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <span
                        style={{
                          width: 16,
                          height: 16,
                          borderRadius: 4,
                          border: `1.5px solid ${isSelected ? 'var(--accent)' : 'var(--border-strong)'}`,
                          background: isSelected ? 'var(--accent)' : 'transparent',
                          color: '#fff',
                          display: 'grid',
                          placeItems: 'center',
                        }}
                      >
                        {isSelected && <Check size={11} strokeWidth={3} />}
                      </span>
                      صفحة {pageNum}
                    </span>

                    <span style={{ display: 'inline-flex', gap: 2 }} onClick={(e) => e.stopPropagation()}>
                      <button
                        className="thumb-mini-btn"
                        disabled={idx === 0 || busy}
                        onClick={() => moveIndex(idx, -1)}
                        title="تقديم"
                        aria-label="تقديم الصفحة"
                      >
                        <ArrowRight size={13} />
                      </button>
                      <button
                        className="thumb-mini-btn"
                        disabled={idx === order.length - 1 || busy}
                        onClick={() => moveIndex(idx, 1)}
                        title="تأخير"
                        aria-label="تأخير الصفحة"
                      >
                        <ArrowLeft size={13} />
                      </button>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn btn-primary" onClick={onClose}>
            تم
          </button>
        </div>
      </div>
    </div>
  );
};
