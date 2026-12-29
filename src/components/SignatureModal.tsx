import React, { useRef, useState } from 'react';
import { X, PenTool, Trash2, Upload, Check } from 'lucide-react';
import type { NormalizedPoint, SavedSignature } from '../types';
import { drawCalligraphyStroke, drawPenStroke } from '../utils/inkRenderer';

interface SignatureModalProps {
  savedSignatures: SavedSignature[];
  onClose: () => void;
  onSaveNewSignature: (dataUrl: string) => void;
  onDeleteSignature: (id: string) => void;
  onInsertSignature: (dataUrl: string) => void;
}

export const SignatureModal: React.FC<SignatureModalProps> = ({
  savedSignatures,
  onClose,
  onSaveNewSignature,
  onDeleteSignature,
  onInsertSignature,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const uploadRef = useRef<HTMLInputElement>(null);
  const [inkColor, setInkColor] = useState('#0f2942');
  const [style, setStyle] = useState<'calligraphy' | 'pen'>('calligraphy');
  const [hasStroke, setHasStroke] = useState(false);

  const strokesRef = useRef<NormalizedPoint[][]>([]);
  const activeStrokeRef = useRef<NormalizedPoint[] | null>(null);

  const redraw = () => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, c.width, c.height);
    for (const s of strokesRef.current) {
      if (style === 'calligraphy') {
        drawCalligraphyStroke(ctx, s, c.width, c.height, 4.2, inkColor, 50);
      } else {
        drawPenStroke(ctx, s, c.width, c.height, 4, inkColor, 'pen');
      }
    }
  };

  const getPt = (e: React.PointerEvent): NormalizedPoint => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
      p: e.pressure && e.pressure > 0 ? e.pressure : 0.6,
    };
  };

  const clearCanvas = () => {
    strokesRef.current = [];
    setHasStroke(false);
    redraw();
  };

  const exportCanvas = () => {
    const c = canvasRef.current;
    if (!c) return null;
    return c.toDataURL('image/png');
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="التوقيع الإلكتروني">
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            <PenTool size={18} />
            التوقيع الإلكتروني
          </h2>
          <button className="icon-btn" onClick={onClose} aria-label="إغلاق">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                className={`btn btn-sm ${style === 'calligraphy' ? 'btn-soft' : 'btn-secondary'}`}
                onClick={() => { setStyle('calligraphy'); setTimeout(redraw, 0); }}
              >
                خط مشطوف
              </button>
              <button
                className={`btn btn-sm ${style === 'pen' ? 'btn-soft' : 'btn-secondary'}`}
                onClick={() => { setStyle('pen'); setTimeout(redraw, 0); }}
              >
                قلم ناعم
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {['#0f2942', '#1c2321', '#0f6b5d', '#991b1b'].map((c) => (
                <button
                  key={c}
                  onClick={() => { setInkColor(c); setTimeout(redraw, 0); }}
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: '50%',
                    background: c,
                    border: inkColor === c ? '2px solid var(--amber)' : '1px solid var(--border-strong)',
                  }}
                  aria-label={`لون ${c}`}
                />
              ))}
            </div>
          </div>

          <div
            style={{
              background: '#ffffff',
              border: '1.5px dashed var(--border-strong)',
              borderRadius: 12,
              overflow: 'hidden',
              position: 'relative',
            }}
          >
            <canvas
              ref={canvasRef}
              width={640}
              height={220}
              style={{ width: '100%', height: 170, display: 'block', touchAction: 'none', cursor: 'crosshair' }}
              onPointerDown={(e) => {
                const pt = getPt(e);
                activeStrokeRef.current = [pt];
                strokesRef.current.push(activeStrokeRef.current);
                setHasStroke(true);
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                redraw();
              }}
              onPointerMove={(e) => {
                if (!activeStrokeRef.current) return;
                activeStrokeRef.current.push(getPt(e));
                redraw();
              }}
              onPointerUp={() => {
                activeStrokeRef.current = null;
              }}
            />
            {!hasStroke && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'grid',
                  placeItems: 'center',
                  pointerEvents: 'none',
                  color: '#94a3b8',
                  fontSize: 13.5,
                }}
              >
                وقّع هنا بإصبعك أو بالقلم أو بالفأرة
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn btn-secondary btn-sm" onClick={clearCanvas}>
              <Trash2 size={14} />
              مسح
            </button>
            <button className="btn btn-secondary btn-sm" onClick={() => uploadRef.current?.click()}>
              <Upload size={14} />
              رفع صورة توقيع
            </button>
            <input
              ref={uploadRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const reader = new FileReader();
                reader.onload = () => {
                  const url = String(reader.result);
                  onSaveNewSignature(url);
                  onInsertSignature(url);
                  onClose();
                };
                reader.readAsDataURL(f);
              }}
            />
          </div>

          {savedSignatures.length > 0 && (
            <div>
              <div className="field-label">توقيعاتك المحفوظة محليًا</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: 8 }}>
                {savedSignatures.map((sig) => (
                  <div
                    key={sig.id}
                    style={{
                      background: '#fff',
                      border: '1px solid var(--border)',
                      borderRadius: 8,
                      padding: 6,
                      position: 'relative',
                      cursor: 'pointer',
                    }}
                    onClick={() => {
                      onInsertSignature(sig.dataUrl);
                      onClose();
                    }}
                  >
                    <img src={sig.dataUrl} alt="توقيع" style={{ width: '100%', height: 52, objectFit: 'contain' }} />
                    <button
                      className="thumb-mini-btn danger"
                      style={{ position: 'absolute', top: 2, left: 2 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteSignature(sig.id);
                      }}
                      aria-label="حذف التوقيع"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose}>
            إلغاء
          </button>
          <button
            className="btn btn-primary"
            disabled={!hasStroke}
            onClick={() => {
              const url = exportCanvas();
              if (!url) return;
              onSaveNewSignature(url);
              onInsertSignature(url);
              onClose();
            }}
          >
            <Check size={16} />
            حفظ وإدراج التوقيع
          </button>
        </div>
      </div>
    </div>
  );
};
