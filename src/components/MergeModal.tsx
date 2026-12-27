import React, { useRef, useState } from 'react';
import {
  X,
  Layers,
  Plus,
  ArrowUp,
  ArrowDown,
  Trash2,
  Loader2,
  Download,
  FolderOpen,
} from 'lucide-react';
import { formatBytes } from '../utils/arabicSearch';
import { getPdfPageCount, mergePdfBytesList } from '../utils/pdfOperations';
import { triggerDownload } from '../utils/pdfEngine';

interface MergeItem {
  id: string;
  name: string;
  bytes: Uint8Array;
  pageCount: number;
  sizeBytes: number;
}

interface MergeModalProps {
  currentDoc?: { name: string; bytes: Uint8Array; pageCount: number };
  onClose: () => void;
  onMergedOpen: (name: string, bytes: Uint8Array, pageCount: number) => void;
  onError: (msg: string) => void;
}

export const MergeModal: React.FC<MergeModalProps> = ({
  currentDoc,
  onClose,
  onMergedOpen,
  onError,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<MergeItem[]>(() =>
    currentDoc
      ? [
          {
            id: `current-${Date.now()}`,
            name: currentDoc.name,
            bytes: new Uint8Array(currentDoc.bytes),
            pageCount: currentDoc.pageCount,
            sizeBytes: currentDoc.bytes.byteLength,
          },
        ]
      : [],
  );
  const [outputName, setOutputName] = useState(
    currentDoc ? `${currentDoc.name.replace(/\.pdf$/i, '')} - مدمج.pdf` : 'ملف مدمج.pdf',
  );
  const [busy, setBusy] = useState(false);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setBusy(true);
    try {
      const added: MergeItem[] = [];
      for (const file of Array.from(fileList)) {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        const pageCount = await getPdfPageCount(bytes);
        added.push({
          id: `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: file.name,
          bytes,
          pageCount,
          sizeBytes: bytes.byteLength,
        });
      }
      setItems((prev) => [...prev, ...added]);
    } catch {
      onError('تعذّر قراءة أحد ملفات PDF المحددة.');
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const move = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    setItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const totalPages = items.reduce((acc, i) => acc + i.pageCount, 0);

  const executeMerge = async (action: 'open' | 'download') => {
    if (items.length < 2) {
      onError('اختر ملفين على الأقل لإتمام الدمج.');
      return;
    }
    setBusy(true);
    try {
      const merged = await mergePdfBytesList(items.map((i) => i.bytes));
      const cleanName = outputName.trim() || 'ملف مدمج.pdf';
      const finalName = cleanName.toLowerCase().endsWith('.pdf') ? cleanName : `${cleanName}.pdf`;
      if (action === 'download') {
        triggerDownload(merged, finalName);
      }
      onMergedOpen(finalName, merged, totalPages);
    } catch {
      onError('حدث خطأ أثناء دمج الملفات. تأكد أن الملفات غير محمية بكلمة مرور.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="دمج ملفات PDF">
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            <Layers size={18} />
            دمج ملفات PDF
          </h2>
          <button className="icon-btn" onClick={onClose} aria-label="إغلاق">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              {items.length > 0
                ? `${items.length} ملفات — إجمالي ${totalPages} صفحة`
                : 'أضف ملفين أو أكثر لدمجها بالترتيب الذي تختاره.'}
            </div>
            <button
              className="btn btn-soft btn-sm"
              onClick={() => inputRef.current?.click()}
              disabled={busy}
            >
              <Plus size={15} />
              إضافة ملفات PDF
            </button>
            <input
              ref={inputRef}
              type="file"
              accept="application/pdf,.pdf"
              multiple
              hidden
              onChange={(e) => handleFiles(e.target.files)}
            />
          </div>

          <div className="merge-list">
            {items.length === 0 ? (
              <div className="empty-recent" style={{ padding: '24px 16px' }}>
                لم تتم إضافة ملفات بعد. اضغط «إضافة ملفات PDF» للبدء.
              </div>
            ) : (
              items.map((item, idx) => (
                <div className="merge-row" key={item.id}>
                  <div
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: 7,
                      background: 'var(--accent-soft)',
                      color: 'var(--accent)',
                      display: 'grid',
                      placeItems: 'center',
                      fontSize: 12,
                      fontWeight: 700,
                      flexShrink: 0,
                    }}
                  >
                    {idx + 1}
                  </div>
                  <div className="merge-row-info">
                    <strong title={item.name}>{item.name}</strong>
                    <span>
                      {item.pageCount} صفحة • {formatBytes(item.sizeBytes)}
                    </span>
                  </div>
                  <button
                    className="thumb-mini-btn"
                    onClick={() => move(idx, -1)}
                    disabled={idx === 0 || busy}
                    title="تحريك لأعلى"
                    aria-label="تحريك لأعلى"
                  >
                    <ArrowUp size={15} />
                  </button>
                  <button
                    className="thumb-mini-btn"
                    onClick={() => move(idx, 1)}
                    disabled={idx === items.length - 1 || busy}
                    title="تحريك لأسفل"
                    aria-label="تحريك لأسفل"
                  >
                    <ArrowDown size={15} />
                  </button>
                  <button
                    className="thumb-mini-btn danger"
                    onClick={() => setItems((prev) => prev.filter((x) => x.id !== item.id))}
                    disabled={busy}
                    title="إزالة"
                    aria-label="إزالة"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))
            )}
          </div>

          <div>
            <label className="field-label" htmlFor="merge-name">اسم الملف الناتج</label>
            <input
              id="merge-name"
              className="input"
              value={outputName}
              onChange={(e) => setOutputName(e.target.value)}
            />
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose} disabled={busy}>
            إلغاء
          </button>
          <button
            className="btn btn-soft"
            onClick={() => executeMerge('download')}
            disabled={busy || items.length < 2}
          >
            {busy ? <Loader2 size={15} className="spin" /> : <Download size={15} />}
            دمج وتنزيل
          </button>
          <button
            className="btn btn-primary"
            onClick={() => executeMerge('open')}
            disabled={busy || items.length < 2}
          >
            {busy ? <Loader2 size={15} className="spin" /> : <FolderOpen size={15} />}
            دمج وفتح في التطبيق
          </button>
        </div>
      </div>
    </div>
  );
};
