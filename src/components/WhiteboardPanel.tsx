import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Pen,
  Feather,
  Highlighter,
  Eraser,
  Trash2,
  Download,
  NotebookPen,
  Maximize2,
  Minimize2,
  Plus,
  ChevronRight,
  ChevronLeft,
  Undo2,
  Redo2,
  Type,
  Square,
  Circle,
  Minus,
  ArrowUpRight,
  Sparkles,
  Brush,
  Pencil,
  FilePlus2,
} from 'lucide-react';
import type {
  NormalizedPoint,
  ShapeAnnotation,
  StrokeToolType,
  WhiteboardBgStyle,
  WhiteboardPage,
  WhiteboardPattern,
} from '../types';
import { drawShape, drawStrokeAnnotation } from '../utils/inkRenderer';

type WbTool =
  | StrokeToolType
  | 'eraser'
  | 'laser'
  | 'shape-line'
  | 'shape-arrow'
  | 'shape-rect'
  | 'shape-circle'
  | 'text';

interface WhiteboardPanelProps {
  open: boolean;
  pages: WhiteboardPage[];
  onChangePages: (next: WhiteboardPage[]) => void;
  onToggle: () => void;
  onInsertBoardAsPage?: (dataUrl: string) => void;
}

const BG_MAP: Record<WhiteboardBgStyle, { bg: string; line: string; margin: string; label: string; ink: string }> = {
  paper: { bg: '#fffdf8', line: '#dde4e9', margin: '#e6a49d', label: 'أبيض', ink: '#1c2321' },
  cream: { bg: '#fbf3e2', line: '#e3d5b8', margin: '#d9988f', label: 'كريمي', ink: '#2b2218' },
  dark: { bg: '#161b19', line: '#29332f', margin: '#4c5f57', label: 'سبورة سوداء', ink: '#f2f5f3' },
  green: { bg: '#1a3b2e', line: '#285241', margin: '#5c8574', label: 'سبورة خضراء', ink: '#f8faf8' },
};

const WB_COLORS = ['#1c2321', '#0f6b5d', '#1d4ed8', '#b42318', '#eab308', '#ffffff', '#22d3ee', '#f43f5e'];

function makeBlankPage(index: number, bgStyle: WhiteboardBgStyle = 'paper', pattern: WhiteboardPattern = 'lined'): WhiteboardPage {
  return {
    id: `wbp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: `لوحة ${index}`,
    bgStyle,
    pattern,
    strokes: [],
    shapes: [],
    texts: [],
  };
}

export const WhiteboardPanel: React.FC<WhiteboardPanelProps> = ({
  open,
  pages,
  onChangePages,
  onToggle,
  onInsertBoardAsPage,
}) => {
  const committedRef = useRef<HTMLCanvasElement>(null);
  const liveRef = useRef<HTMLCanvasElement>(null);
  const laserRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number | null>(null);
  const laserTrailRef = useRef<Array<{ x: number; y: number; t: number }>>([]);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pageIdx, setPageIdx] = useState(0);
  const [wbTool, setWbTool] = useState<WbTool>('calligraphy');
  const [wbColor, setWbColor] = useState('#1c2321');
  const [wbSize, setWbSize] = useState(3.5);
  const [history, setHistory] = useState<{ past: WhiteboardPage[][]; future: WhiteboardPage[][] }>({ past: [], future: [] });

  const activeStrokeRef = useRef<NormalizedPoint[] | null>(null);
  const activeShapeRef = useRef<{ x1: number; y1: number; x2: number; y2: number } | null>(null);

  const safeIdx = Math.max(0, Math.min(Math.max(0, pages.length - 1), pageIdx));
  const current: WhiteboardPage = pages[safeIdx] || makeBlankPage(1);
  const palette = BG_MAP[current.bgStyle || 'paper'];

  const canvasW = isFullscreen ? 1280 : 640;
  const canvasH = isFullscreen ? 780 : 960;

  const updateCurrentPage = (updater: (p: WhiteboardPage) => WhiteboardPage, pushHist = true) => {
    const base = pages.length > 0 ? pages : [makeBlankPage(1)];
    if (pushHist) {
      setHistory((h) => ({ past: [...h.past.slice(-29), base], future: [] }));
    }
    const next = base.map((p, i) => (i === safeIdx ? updater(p) : p));
    onChangePages(next);
  };

  const handleUndo = () => {
    setHistory((h) => {
      if (h.past.length === 0) return h;
      const prev = h.past[h.past.length - 1];
      onChangePages(prev);
      return { past: h.past.slice(0, -1), future: [pages, ...h.future.slice(0, 29)] };
    });
  };

  const handleRedo = () => {
    setHistory((h) => {
      if (h.future.length === 0) return h;
      const next = h.future[0];
      onChangePages(next);
      return { past: [...h.past.slice(-29), pages], future: h.future.slice(1) };
    });
  };

  const addNewPage = () => {
    const base = pages.length > 0 ? pages : [current];
    const nextPage = makeBlankPage(base.length + 1, current.bgStyle, current.pattern);
    setHistory((h) => ({ past: [...h.past.slice(-29), base], future: [] }));
    onChangePages([...base, nextPage]);
    setPageIdx(base.length);
  };

  const deleteCurrentPage = () => {
    if (pages.length <= 1) {
      updateCurrentPage((p) => ({ ...p, strokes: [], shapes: [], texts: [] }));
      return;
    }
    if (!window.confirm(`هل تريد حذف «${current.title}»؟`)) return;
    setHistory((h) => ({ past: [...h.past.slice(-29), pages], future: [] }));
    const next = pages.filter((_, i) => i !== safeIdx);
    onChangePages(next);
    setPageIdx(Math.max(0, safeIdx - 1));
  };

  // رسم الخلفية والعناصر المحفوظة
  useEffect(() => {
    const c = committedRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, c.width, c.height);

    const pat = current.pattern || 'lined';
    if (pat === 'lined') {
      ctx.strokeStyle = palette.line;
      ctx.lineWidth = 1;
      for (let y = 44; y < c.height; y += 34) {
        ctx.beginPath();
        ctx.moveTo(18, y);
        ctx.lineTo(c.width - 18, y);
        ctx.stroke();
      }
      ctx.strokeStyle = palette.margin;
      ctx.beginPath();
      ctx.moveTo(c.width - 46, 16);
      ctx.lineTo(c.width - 46, c.height - 16);
      ctx.stroke();
    } else if (pat === 'grid') {
      ctx.strokeStyle = palette.line;
      ctx.lineWidth = 1;
      for (let x = 30; x < c.width; x += 30) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, c.height);
        ctx.stroke();
      }
      for (let y = 30; y < c.height; y += 30) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(c.width, y);
        ctx.stroke();
      }
    } else if (pat === 'dotted') {
      ctx.fillStyle = palette.line;
      for (let x = 24; x < c.width; x += 26) {
        for (let y = 24; y < c.height; y += 26) {
          ctx.beginPath();
          ctx.arc(x, y, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    for (const s of current.shapes || []) {
      drawShape(ctx, s, c.width, c.height);
    }
    for (const st of current.strokes || []) {
      drawStrokeAnnotation(ctx, st, c.width, c.height);
    }
    for (const t of current.texts || []) {
      ctx.save();
      ctx.fillStyle = t.color;
      ctx.font = `600 ${Math.round(t.fontSize * (c.width / 595))}px "IBM Plex Sans Arabic", sans-serif`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.direction = 'rtl';
      const lines = t.text.split('\n');
      lines.forEach((line, idx) => {
        ctx.fillText(line, t.x * c.width, t.y * c.height + idx * t.fontSize * 1.45 * (c.width / 595));
      });
      ctx.restore();
    }
  }, [current, palette, canvasW, canvasH]);

  // مؤشر الليزر على السبورة
  useEffect(() => {
    if (!open || wbTool !== 'laser') return;
    let raf = 0;
    const render = () => {
      const lc = laserRef.current;
      if (lc) {
        const ctx = lc.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, lc.width, lc.height);
          const now = Date.now();
          laserTrailRef.current = laserTrailRef.current.filter((p) => now - p.t < 700);
          const pts = laserTrailRef.current;
          for (let i = 1; i < pts.length; i++) {
            const age = 1 - (now - pts[i].t) / 700;
            ctx.beginPath();
            ctx.moveTo(pts[i - 1].x * lc.width, pts[i - 1].y * lc.height);
            ctx.lineTo(pts[i].x * lc.width, pts[i].y * lc.height);
            ctx.strokeStyle = `rgba(239, 68, 68, ${Math.max(0, age * 0.9)})`;
            ctx.lineWidth = Math.max(2, age * 8);
            ctx.lineCap = 'round';
            ctx.stroke();
          }
          if (pts.length > 0) {
            const head = pts[pts.length - 1];
            ctx.beginPath();
            ctx.arc(head.x * lc.width, head.y * lc.height, 6, 0, Math.PI * 2);
            ctx.fillStyle = '#ef4444';
            ctx.fill();
          }
        }
      }
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [open, wbTool]);

  const scheduleLive = () => {
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      const c = liveRef.current;
      if (!c) return;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, c.width, c.height);

      if (activeShapeRef.current && wbTool.startsWith('shape-')) {
        const sh = activeShapeRef.current;
        drawShape(
          ctx,
          {
            id: 'live-shape',
            pageNumber: 1,
            type: wbTool as ShapeAnnotation['type'],
            color: wbColor,
            size: wbSize,
            x1: sh.x1,
            y1: sh.y1,
            x2: sh.x2,
            y2: sh.y2,
          },
          c.width,
          c.height,
        );
      } else if (activeStrokeRef.current && activeStrokeRef.current.length > 0 && wbTool !== 'eraser' && wbTool !== 'laser' && wbTool !== 'text' && !wbTool.startsWith('shape-')) {
        drawStrokeAnnotation(
          ctx,
          {
            id: 'live',
            pageNumber: 1,
            type: wbTool as StrokeToolType,
            color: wbColor,
            size: wbSize,
            nibAngle: 52,
            opacity: 1,
            points: activeStrokeRef.current,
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
    const nextStrokes = (current.strokes || []).filter(
      (s) => !s.points.some((p) => Math.hypot(p.x - pt.x, p.y - pt.y) < 0.032),
    );
    const nextShapes = (current.shapes || []).filter((sh) => {
      const mx = (sh.x1 + sh.x2) / 2;
      const my = (sh.y1 + sh.y2) / 2;
      return Math.hypot(mx - pt.x, my - pt.y) > 0.05;
    });
    if (nextStrokes.length !== (current.strokes || []).length || nextShapes.length !== (current.shapes || []).length) {
      updateCurrentPage((p) => ({ ...p, strokes: nextStrokes, shapes: nextShapes }), false);
    }
  };

  const exportBoardPng = () => {
    const c = committedRef.current;
    if (!c) return;
    const a = document.createElement('a');
    a.href = c.toDataURL('image/png');
    a.download = `سبورة-قرطاس-${safeIdx + 1}.png`;
    a.click();
  };

  const penTools: Array<{ id: WbTool; icon: React.ReactNode; label: string }> = [
    { id: 'calligraphy', icon: <Feather size={15} />, label: 'خط مشطوف' },
    { id: 'pen', icon: <Pen size={15} />, label: 'قلم' },
    { id: 'pencil', icon: <Pencil size={15} />, label: 'رصاص' },
    { id: 'brush', icon: <Brush size={15} />, label: 'فرشاة' },
    { id: 'highlighter', icon: <Highlighter size={15} />, label: 'تظليل' },
    { id: 'eraser', icon: <Eraser size={15} />, label: 'ممحاة' },
    { id: 'laser', icon: <Sparkles size={15} />, label: 'ليزر' },
    { id: 'text', icon: <Type size={15} />, label: 'نص' },
    { id: 'shape-line', icon: <Minus size={15} />, label: 'خط' },
    { id: 'shape-arrow', icon: <ArrowUpRight size={15} />, label: 'سهم' },
    { id: 'shape-rect', icon: <Square size={15} />, label: 'مستطيل' },
    { id: 'shape-circle', icon: <Circle size={15} />, label: 'دائرة' },
  ];

  return (
    <>
      {open && !isFullscreen && <div className="curtain-backdrop" onClick={onToggle} />}
      <div className={`wb-curtain-wrap ${open ? 'open' : ''} ${isFullscreen && open ? 'fullscreen' : ''}`}>
        {!isFullscreen && (
          <button
            className="wb-pull-tab"
            onClick={onToggle}
            title={open ? 'إخفاء السبورة' : 'فتح السبورة'}
            aria-label={open ? 'إخفاء السبورة' : 'فتح السبورة'}
          >
            <NotebookPen size={15} />
            <span>السبورة</span>
          </button>
        )}

        <aside className="whiteboard-panel" aria-label="السبورة الذكية">
          <div className="wb-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <strong>السبورة</strong>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                <button className="icon-btn" style={{ width: 26, height: 26 }} disabled={safeIdx <= 0} onClick={() => setPageIdx(safeIdx - 1)} title="اللوحة السابقة">
                  <ChevronRight size={14} />
                </button>
                <span style={{ fontSize: 11.5, fontWeight: 700, minWidth: 36, textAlign: 'center' }}>
                  {safeIdx + 1} / {Math.max(1, pages.length)}
                </span>
                <button className="icon-btn" style={{ width: 26, height: 26 }} disabled={safeIdx >= pages.length - 1} onClick={() => setPageIdx(safeIdx + 1)} title="اللوحة التالية">
                  <ChevronLeft size={14} />
                </button>
                <button className="icon-btn" style={{ width: 26, height: 26 }} onClick={addNewPage} title="لوحة جديدة">
                  <Plus size={14} />
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 3 }}>
              <button className="icon-btn" style={{ width: 28, height: 28 }} disabled={history.past.length === 0} onClick={handleUndo} title="تراجع">
                <Undo2 size={14} />
              </button>
              <button className="icon-btn" style={{ width: 28, height: 28 }} disabled={history.future.length === 0} onClick={handleRedo} title="إعادة">
                <Redo2 size={14} />
              </button>
              {onInsertBoardAsPage && (
                <button
                  className="icon-btn"
                  style={{ width: 28, height: 28 }}
                  title="إدراج السبورة كصفحة داخل PDF"
                  onClick={() => {
                    const c = committedRef.current;
                    if (c) onInsertBoardAsPage(c.toDataURL('image/png'));
                  }}
                >
                  <FilePlus2 size={14} />
                </button>
              )}
              <button className="icon-btn" style={{ width: 28, height: 28 }} title="تنزيل PNG" onClick={exportBoardPng}>
                <Download size={14} />
              </button>
              <button
                className="icon-btn"
                style={{ width: 28, height: 28 }}
                title={isFullscreen ? 'تصغير السبورة' : 'توسيع السبورة لكامل الشاشة'}
                onClick={() => setIsFullscreen((v) => !v)}
              >
                {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
              </button>
              <button
                className="icon-btn"
                style={{ width: 28, height: 28 }}
                onClick={() => {
                  setIsFullscreen(false);
                  onToggle();
                }}
                aria-label="إغلاق السبورة"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div className="wb-tools" style={{ flexWrap: 'wrap', gap: 3 }}>
            {penTools.map((t) => (
              <button
                key={t.id}
                className={`icon-btn ${wbTool === t.id ? 'active' : ''}`}
                style={{ width: 28, height: 28 }}
                title={t.label}
                onClick={() => setWbTool(t.id)}
              >
                {t.icon}
              </button>
            ))}
            <div className="toolbar-divider" />
            {WB_COLORS.map((c) => (
              <button
                key={c}
                onClick={() => setWbColor(c)}
                style={{
                  width: 17,
                  height: 17,
                  borderRadius: '50%',
                  background: c,
                  border: wbColor === c ? '2px solid var(--accent)' : '1px solid var(--border-strong)',
                }}
                aria-label={`لون ${c}`}
              />
            ))}
            <input
              type="color"
              value={wbColor}
              onChange={(e) => setWbColor(e.target.value)}
              title="لون مخصص"
              style={{ width: 22, height: 22, padding: 0, border: 'none', background: 'none', cursor: 'pointer' }}
            />
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 10.5, color: 'var(--text-secondary)' }}>
              <span>{wbSize}</span>
              <input
                type="range"
                min={1}
                max={20}
                step={0.5}
                value={wbSize}
                onChange={(e) => setWbSize(Number(e.target.value))}
                style={{ width: 64 }}
              />
            </label>
            <div style={{ flex: 1 }} />
            <button
              className="icon-btn"
              style={{ width: 28, height: 28, color: 'var(--danger)' }}
              title="مسح / حذف اللوحة"
              onClick={deleteCurrentPage}
            >
              <Trash2 size={14} />
            </button>
          </div>

          <div className="wb-patterns" style={{ flexWrap: 'wrap', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {(['lined', 'grid', 'dotted', 'blank'] as WhiteboardPattern[]).map((p) => (
                <button
                  key={p}
                  className={`btn btn-sm ${current.pattern === p ? 'btn-soft' : 'btn-ghost'}`}
                  style={{ height: 24, fontSize: 11, padding: '0 8px' }}
                  onClick={() => updateCurrentPage((pg) => ({ ...pg, pattern: p }), false)}
                >
                  {p === 'lined' ? 'مسطّر' : p === 'grid' ? 'مربعات' : p === 'dotted' ? 'منقّط' : 'فارغ'}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {(['paper', 'cream', 'dark', 'green'] as WhiteboardBgStyle[]).map((bg) => (
                <button
                  key={bg}
                  className={`btn btn-sm ${current.bgStyle === bg ? 'btn-soft' : 'btn-ghost'}`}
                  style={{ height: 24, fontSize: 11, padding: '0 8px' }}
                  onClick={() => {
                    updateCurrentPage((pg) => ({ ...pg, bgStyle: bg }), false);
                    setWbColor(BG_MAP[bg].ink);
                  }}
                >
                  {BG_MAP[bg].label}
                </button>
              ))}
            </div>
          </div>

          <div className="wb-canvas-wrap" style={{ position: 'relative' }}>
            <div style={{ position: 'relative', width: '100%', height: '100%', borderRadius: 8, overflow: 'hidden', border: '1px solid var(--border)' }}>
              <canvas
                ref={committedRef}
                width={canvasW}
                height={canvasH}
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', pointerEvents: 'none' }}
              />
              <canvas
                ref={liveRef}
                width={canvasW}
                height={canvasH}
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  display: 'block',
                  touchAction: 'none',
                  cursor: wbTool === 'eraser' ? 'cell' : wbTool === 'text' ? 'text' : wbTool === 'laser' ? 'none' : 'crosshair',
                }}
                onPointerDown={(e) => {
                  const pt = toPt(e);
                  if (wbTool === 'laser') {
                    laserTrailRef.current.push({ x: pt.x, y: pt.y, t: Date.now() });
                    activeStrokeRef.current = [pt];
                  } else if (wbTool === 'text') {
                    const txt = window.prompt('اكتب النص على السبورة:');
                    if (txt && txt.trim()) {
                      updateCurrentPage((p) => ({
                        ...p,
                        texts: [
                          ...(p.texts || []),
                          {
                            id: `wbt-${Date.now()}`,
                            x: pt.x,
                            y: pt.y,
                            text: txt.trim(),
                            color: wbColor,
                            fontSize: Math.max(14, wbSize * 4.5),
                          },
                        ],
                      }));
                    }
                    return;
                  } else if (wbTool === 'eraser') {
                    eraseAt(pt);
                    activeStrokeRef.current = [];
                  } else if (wbTool.startsWith('shape-')) {
                    activeShapeRef.current = { x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y };
                  } else {
                    activeStrokeRef.current = [pt];
                  }
                  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                  scheduleLive();
                }}
                onPointerMove={(e) => {
                  const pt = toPt(e);
                  if (wbTool === 'laser') {
                    if (activeStrokeRef.current) laserTrailRef.current.push({ x: pt.x, y: pt.y, t: Date.now() });
                    return;
                  }
                  if (wbTool === 'eraser') {
                    if (activeStrokeRef.current) eraseAt(pt);
                    return;
                  }
                  if (activeShapeRef.current) {
                    activeShapeRef.current.x2 = pt.x;
                    activeShapeRef.current.y2 = pt.y;
                    scheduleLive();
                    return;
                  }
                  if (activeStrokeRef.current) {
                    activeStrokeRef.current.push(pt);
                    scheduleLive();
                  }
                }}
                onPointerUp={() => {
                  if (activeShapeRef.current && wbTool.startsWith('shape-')) {
                    const sh = activeShapeRef.current;
                    if (Math.hypot(sh.x2 - sh.x1, sh.y2 - sh.y1) > 0.015) {
                      updateCurrentPage((p) => ({
                        ...p,
                        shapes: [
                          ...(p.shapes || []),
                          {
                            id: `wbs-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                            pageNumber: 1,
                            type: wbTool as ShapeAnnotation['type'],
                            color: wbColor,
                            size: wbSize,
                            x1: sh.x1,
                            y1: sh.y1,
                            x2: sh.x2,
                            y2: sh.y2,
                          },
                        ],
                      }));
                    }
                    activeShapeRef.current = null;
                  } else if (activeStrokeRef.current && wbTool !== 'eraser' && wbTool !== 'laser' && wbTool !== 'text' && activeStrokeRef.current.length > 0) {
                    const pts = activeStrokeRef.current;
                    updateCurrentPage((p) => ({
                      ...p,
                      strokes: [
                        ...(p.strokes || []),
                        {
                          id: `wb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                          pageNumber: 1,
                          type: wbTool as StrokeToolType,
                          color: wbColor,
                          size: wbSize,
                          nibAngle: 52,
                          opacity: 1,
                          points: pts,
                        },
                      ],
                    }));
                  }
                  activeStrokeRef.current = null;
                  const c = liveRef.current;
                  if (c) {
                    const ctx = c.getContext('2d');
                    if (ctx) ctx.clearRect(0, 0, c.width, c.height);
                  }
                }}
              />
              {wbTool === 'laser' && (
                <canvas
                  ref={laserRef}
                  width={canvasW}
                  height={canvasH}
                  style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
                />
              )}
            </div>
          </div>
        </aside>
      </div>
    </>
  );
};
