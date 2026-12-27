import React, { useEffect, useRef, useState } from 'react';
import { X, Pen, Feather, Highlighter, Eraser, Trash2, Download, NotebookPen } from 'lucide-react';
import type { NormalizedPoint, StrokeAnnotation } from '../types';
import { drawStrokeAnnotation } from '../utils/inkRenderer';

interface WhiteboardPanelProps {
  open: boolean;
  strokes: StrokeAnnotation[];
  onChangeStrokes: (next: StrokeAnnotation[]) => void;
  onToggle: () => void;
}

export const WhiteboardPanel: React.FC<WhiteboardPanelProps> = ({
  open,
  strokes,
  onChangeStrokes,
  onToggle,
}) => {
  const committedRef = useRef<HTMLCanvasElement>(null);
  const liveRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number | null>(null);

  const [wbTool, setWbTool] = useState<'pen' | 'calligraphy' | 'highlighter' | 'eraser'>('calligraphy');
  const [wbColor, setWbColor] = useState('#1c2321');
  const [pattern, setPattern] = useState<'lined' | 'grid' | 'blank'>('lined');
  const activeRef = useRef<NormalizedPoint[] | null>(null);

  // طبقة الخلفية + الضربات المحفوظة
  useEffect(() => {
    const c = committedRef.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, c.width, c.height);

    ctx.fillStyle = '#fffdf8';
    ctx.fillRect(0, 0, c.width, c.height);

    if (pattern === 'lined') {
      ctx.strokeStyle = '#dde4e9';
      ctx.lineWidth = 1;
      for (let y = 40; y < c.height; y += 28) {
        ctx.beginPath();
        ctx.moveTo(16, y);
        ctx.lineTo(c.width - 16, y);
        ctx.stroke();
      }
      ctx.strokeStyle = '#e6a49d';
      ctx.beginPath();
      ctx.moveTo(c.width - 38, 16);
      ctx.lineTo(c.width - 38, c.height - 16);
      ctx.stroke();
    } else if (pattern === 'grid') {
      ctx.strokeStyle = '#e2e8ec';
      ctx.lineWidth = 1;
      for (let x = 24; x < c.width; x += 24) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, c.height);
        ctx.stroke();
      }
      for (let y = 24; y < c.height; y += 24) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(c.width, y);
        ctx.stroke();
      }
    }

    for (const s of strokes) {
      drawStrokeAnnotation(ctx, s, c.width, c.height);
    }
  }, [strokes, pattern]);

  // طبقة الضربة الحية فقط (60fps)
  const scheduleLive = () => {
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      const c = liveRef.current;
      if (!c) return;
      const ctx = c.getContext('2d')!;
      ctx.clearRect(0, 0, c.width, c.height);
      if (activeRef.current && wbTool !== 'eraser') {
        drawStrokeAnnotation(
          ctx,
          {
            id: 'live',
            pageNumber: 1,
            type: wbTool,
            color: wbColor,
            size: wbTool === 'highlighter' ? 6 : 3.2,
            nibAngle: 52,
            points: activeRef.current,
          },
          c.width,
          c.height,
        );
      }
    });
  };

  const toPt = (e: React.PointerEvent): NormalizedPoint => {
    const r = liveRef.current!.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)),
      y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)),
      p: e.pressure && e.pressure > 0 ? e.pressure : 0.55,
    };
  };

  const eraseAt = (pt: NormalizedPoint) => {
    const next = strokes.filter(
      (s) => !s.points.some((p) => Math.hypot(p.x - pt.x, p.y - pt.y) < 0.035),
    );
    if (next.length !== strokes.length) onChangeStrokes(next);
  };

  return (
    <>
      {open && <div className="curtain-backdrop" onClick={onToggle} />}
      <div className={`wb-curtain-wrap ${open ? 'open' : ''}`}>
        {/* مقبض الستارة الجانبي الظاهر دائمًا للسحب/الإظهار بسلاسة */}
        <button
          className="wb-pull-tab"
          onClick={onToggle}
          title={open ? 'إخفاء السبورة' : 'فتح السبورة الجانبية'}
          aria-label={open ? 'إخفاء السبورة' : 'فتح السبورة الجانبية'}
        >
          <NotebookPen size={15} />
          <span>السبورة</span>
        </button>

        <aside className="whiteboard-panel" aria-label="السبورة الجانبية">
          <div className="wb-header">
            <strong>السبورة / الهامش الجانبي</strong>
            <div style={{ display: 'flex', gap: 4 }}>
              <button
                className="icon-btn"
                style={{ width: 28, height: 28 }}
                title="تنزيل كصورة PNG"
                onClick={() => {
                  const c = committedRef.current;
                  if (!c) return;
                  const a = document.createElement('a');
                  a.href = c.toDataURL('image/png');
                  a.download = 'سبورة-قرطاس.png';
                  a.click();
                }}
              >
                <Download size={15} />
              </button>
              <button className="icon-btn" style={{ width: 28, height: 28 }} onClick={onToggle} aria-label="إغلاق السبورة">
                <X size={16} />
              </button>
            </div>
          </div>

          <div className="wb-tools">
            <button className={`icon-btn ${wbTool === 'calligraphy' ? 'active' : ''}`} title="خط عربي مشطوف" onClick={() => setWbTool('calligraphy')}>
              <Feather size={16} />
            </button>
            <button className={`icon-btn ${wbTool === 'pen' ? 'active' : ''}`} title="قلم" onClick={() => setWbTool('pen')}>
              <Pen size={16} />
            </button>
            <button className={`icon-btn ${wbTool === 'highlighter' ? 'active' : ''}`} title="تظليل" onClick={() => setWbTool('highlighter')}>
              <Highlighter size={16} />
            </button>
            <button className={`icon-btn ${wbTool === 'eraser' ? 'active' : ''}`} title="ممحاة" onClick={() => setWbTool('eraser')}>
              <Eraser size={16} />
            </button>
            <div className="toolbar-divider" />
            {['#1c2321', '#0f6b5d', '#1d4ed8', '#b42318', '#eab308'].map((c) => (
              <button
                key={c}
                onClick={() => setWbColor(c)}
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: '50%',
                  background: c,
                  border: wbColor === c ? '2px solid var(--accent)' : '1px solid var(--border-strong)',
                }}
                aria-label={`لون ${c}`}
              />
            ))}
            <div style={{ flex: 1 }} />
            <button
              className="icon-btn"
              style={{ width: 28, height: 28, color: 'var(--danger)' }}
              title="مسح السبورة"
              onClick={() => {
                if (window.confirm('هل تريد مسح جميع كتابات السبورة؟')) onChangeStrokes([]);
              }}
            >
              <Trash2 size={14} />
            </button>
          </div>

          <div className="wb-patterns">
            {(['lined', 'grid', 'blank'] as const).map((p) => (
              <button
                key={p}
                className={`btn btn-sm ${pattern === p ? 'btn-soft' : 'btn-ghost'}`}
                style={{ height: 26, fontSize: 11.5 }}
                onClick={() => setPattern(p)}
              >
                {p === 'lined' ? 'مسطّر' : p === 'grid' ? 'مربعات' : 'فارغ'}
              </button>
            ))}
          </div>

          <div className="wb-canvas-wrap" style={{ position: 'relative' }}>
            <div style={{ position: 'relative', width: '100%', height: '100%', borderRadius: 8, overflow: 'hidden' }}>
              <canvas
                ref={committedRef}
                width={520}
                height={860}
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', pointerEvents: 'none' }}
              />
              <canvas
                ref={liveRef}
                width={520}
                height={860}
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  display: 'block',
                  touchAction: 'none',
                  cursor: wbTool === 'eraser' ? 'cell' : 'crosshair',
                }}
                onPointerDown={(e) => {
                  const pt = toPt(e);
                  if (wbTool === 'eraser') {
                    eraseAt(pt);
                    activeRef.current = [];
                  } else {
                    activeRef.current = [pt];
                  }
                  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                  scheduleLive();
                }}
                onPointerMove={(e) => {
                  if (!activeRef.current) return;
                  const pt = toPt(e);
                  if (wbTool === 'eraser') eraseAt(pt);
                  else {
                    activeRef.current.push(pt);
                    scheduleLive();
                  }
                }}
                onPointerUp={() => {
                  if (activeRef.current && wbTool !== 'eraser' && activeRef.current.length > 0) {
                    onChangeStrokes([
                      ...strokes,
                      {
                        id: `wb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                        pageNumber: 1,
                        type: wbTool,
                        color: wbColor,
                        size: wbTool === 'highlighter' ? 6 : 3.2,
                        nibAngle: 52,
                        points: activeRef.current,
                      },
                    ]);
                  }
                  activeRef.current = null;
                  const c = liveRef.current;
                  if (c) {
                    const ctx = c.getContext('2d');
                    if (ctx) ctx.clearRect(0, 0, c.width, c.height);
                  }
                }}
              />
            </div>
          </div>
        </aside>
      </div>
    </>
  );
};
