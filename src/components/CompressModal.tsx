import React, { useState } from 'react';
import { X, Minimize2, Download, Loader2, Sparkles, CheckCircle2 } from 'lucide-react';
import {
  COMPRESSION_PRESETS,
  type CompressionPreset,
  compressPdf,
} from '../utils/pdfCompression';
import { formatBytes } from '../utils/arabicSearch';
import { triggerDownload } from '../utils/pdfEngine';

interface CompressModalProps {
  docName: string;
  docBytes: Uint8Array;
  onClose: () => void;
  onApplyCompressed: (bytes: Uint8Array, msg: string) => Promise<void>;
}

export const CompressModal: React.FC<CompressModalProps> = ({
  docName,
  docBytes,
  onClose,
  onApplyCompressed,
}) => {
  const [preset, setPreset] = useState<CompressionPreset>('balanced');
  const [dpi, setDpi] = useState(COMPRESSION_PRESETS.balanced.dpi);
  const [jpegQuality, setJpegQuality] = useState(COMPRESSION_PRESETS.balanced.jpegQuality);
  const [preserveText, setPreserveText] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<{
    bytes: Uint8Array;
    originalSize: number;
    compressedSize: number;
    previewDataUrl?: string;
    imagesRecompressed: number;
  } | null>(null);

  const pickPreset = (p: CompressionPreset) => {
    setPreset(p);
    setDpi(COMPRESSION_PRESETS[p].dpi);
    setJpegQuality(COMPRESSION_PRESETS[p].jpegQuality);
    setResult(null);
  };

  const runPreview = async () => {
    setBusy(true);
    setProgress(0);
    try {
      const res = await compressPdf(
        docBytes,
        {
          preset,
          dpi,
          jpegQuality,
          preserveSelectableText: preserveText,
        },
        (cur, total) => setProgress(Math.round((cur / Math.max(1, total)) * 100)),
      );
      setResult(res);
    } finally {
      setBusy(false);
    }
  };

  const savedPercent = result
    ? Math.max(0, Math.round(((result.originalSize - result.compressedSize) / result.originalSize) * 100))
    : 0;

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="ضغط ملف PDF">
      <div className="modal-card wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            <Minimize2 size={18} />
            ضغط ملف PDF
          </h2>
          <button className="icon-btn" onClick={onClose} aria-label="إغلاق">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="segmented">
            {(['high', 'balanced', 'smallest'] as CompressionPreset[]).map((p) => (
              <button
                key={p}
                className={`seg-btn ${preset === p ? 'active' : ''}`}
                onClick={() => pickPreset(p)}
              >
                <strong>{COMPRESSION_PRESETS[p].label}</strong>
                <span style={{ fontSize: 11, fontWeight: 400, color: 'var(--text-secondary)', textAlign: 'center' }}>
                  {COMPRESSION_PRESETS[p].dpi} DPI
                </span>
              </button>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            <div className="crop-slider-row">
              <header>
                <span>دقة الصور (DPI)</span>
                <span>{dpi}</span>
              </header>
              <input
                type="range"
                min={72}
                max={200}
                step={2}
                value={dpi}
                onChange={(e) => { setDpi(Number(e.target.value)); setResult(null); }}
              />
            </div>

            <div className="crop-slider-row">
              <header>
                <span>جودة الصور (JPEG)</span>
                <span>{Math.round(jpegQuality * 100)}%</span>
              </header>
              <input
                type="range"
                min={0.35}
                max={0.95}
                step={0.01}
                value={jpegQuality}
                onChange={(e) => { setJpegQuality(Number(e.target.value)); setResult(null); }}
              />
            </div>
          </div>

          <label className="search-toggle-row">
            <input
              type="checkbox"
              checked={preserveText}
              onChange={(e) => { setPreserveText(e.target.checked); setResult(null); }}
            />
            <strong>الحفاظ على النص قابلًا للتحديد والبحث</strong> (يعيد ضغط الصور المضمنة وينظّف بنية الملف فقط)
          </label>

          {!preserveText && (
            <div style={{ fontSize: 12.5, background: 'var(--amber-soft)', color: 'var(--text-primary)', padding: '8px 12px', borderRadius: 8 }}>
              الوضع الكامل يعطي أصغر حجم ممكن، لكنه يحوّل الصفحات إلى صور (يمكنك استخراج النص لاحقًا عبر OCR).
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <button className="btn btn-soft" onClick={runPreview} disabled={busy}>
              {busy ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />}
              {busy ? `جارٍ الضغط… ${progress}%` : 'معاينة الحجم والجودة'}
            </button>
            <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              الحجم الأصلي: <strong>{formatBytes(docBytes.byteLength)}</strong>
            </span>
          </div>

          {result && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 16,
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                borderRadius: 12,
                padding: 14,
                alignItems: 'center',
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--accent)', fontWeight: 700 }}>
                  <CheckCircle2 size={17} />
                  اكتملت المعاينة بنجاح
                </div>
                <div style={{ fontSize: 13.5 }}>
                  الحجم الأصلي: <strong>{formatBytes(result.originalSize)}</strong>
                </div>
                <div style={{ fontSize: 13.5 }}>
                  الحجم بعد الضغط: <strong style={{ color: 'var(--accent)' }}>{formatBytes(result.compressedSize)}</strong>
                </div>
                <div style={{ fontSize: 13.5 }}>
                  نسبة التوفير: <strong>{savedPercent}%</strong>
                  {result.compressedSize >= result.originalSize && (
                    <span style={{ color: 'var(--text-secondary)', fontSize: 12 }}>
                      {' '} (الملف مضغوط بالفعل أو يعتمد على نصوص خفيفة)
                    </span>
                  )}
                </div>
                {preserveText && (
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    تم إعادة ضغط {result.imagesRecompressed} صورة مضمّنة مع إبقاء النص قابلًا للتحديد.
                  </div>
                )}
              </div>

              {result.previewDataUrl && (
                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginBottom: 6 }}>
                    معاينة الصفحة الأولى بعد الضغط
                  </div>
                  <img
                    src={result.previewDataUrl}
                    alt="معاينة بعد الضغط"
                    style={{ maxHeight: 200, maxWidth: '100%', borderRadius: 6, border: '1px solid var(--border)' }}
                  />
                </div>
              )}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose} disabled={busy}>
            إغلاق
          </button>
          <button
            className="btn btn-soft"
            disabled={!result || busy}
            onClick={() => {
              if (!result) return;
              triggerDownload(result.bytes, `${docName.replace(/\.pdf$/i, '')}-مضغوط.pdf`);
            }}
          >
            <Download size={15} />
            تنزيل النسخة المضغوطة
          </button>
          <button
            className="btn btn-primary"
            disabled={!result || busy}
            onClick={async () => {
              if (!result) return;
              await onApplyCompressed(result.bytes, `تم تطبيق الضغط وحفظ النسخة (${formatBytes(result.compressedSize)}).`);
              onClose();
            }}
          >
            استبدال الملف المفتوح
          </button>
        </div>
      </div>
    </div>
  );
};
