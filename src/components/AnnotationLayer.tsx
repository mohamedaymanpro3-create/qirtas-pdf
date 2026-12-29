import React, { useEffect, useRef, useState } from 'react';
import type {
  ImageAnnotation,
  LinkAnnotation,
  NormalizedPoint,
  PageAnnotation,
  RedactAnnotation,
  ShapeAnnotation,
  StrokeAnnotation,
  TextAnnotation,
  ToolSettings,
} from '../types';
import {
  drawShape,
  drawStrokeAnnotation,
  getAnnotationBounds,
  isPointNearAnnotation,
  isStrokeTool,
} from '../utils/inkRenderer';

interface AnnotationLayerProps {
  pageNumber: number;
  width: number;
  height: number;
  annotations: PageAnnotation[];
  toolSettings: ToolSettings;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onAddAnnotation: (ann: PageAnnotation) => void;
  onUpdateAnnotation: (id: string, patch: Partial<PageAnnotation>) => void;
  onDeleteAnnotation: (id: string) => void;
  onRequestLinkUrl: (rect: { x: number; y: number; width: number; height: number }) => void;
}

export const AnnotationLayer: React.FC<AnnotationLayerProps> = ({
  pageNumber,
  width,
  height,
  annotations,
  toolSettings,
  selectedId,
  onSelect,
  onAddAnnotation,
  onUpdateAnnotation,
  onDeleteAnnotation,
  onRequestLinkUrl,
}) => {
  // طبقتا كانفس منفصلتان للسرعة الفائقة (60fps):
  // 1) طبقة العناصر المحفوظة (تُعاد رسمها فقط عند تعديل العناصر)
  const committedCanvasRef = useRef<HTMLCanvasElement>(null);
  // 2) طبقة الرسم المباشر الحالية (تُرسم فيها الضربة النشطة فقط!)
  const liveCanvasRef = useRef<HTMLCanvasElement>(null);
  const laserCanvasRef = useRef<HTMLCanvasElement>(null);

  const drawingRef = useRef<{
    active: boolean;
    points: NormalizedPoint[];
    startX: number;
    startY: number;
    currX: number;
    currY: number;
    moveId?: string;
    moveStart?: { x: number; y: number };
    origAnn?: PageAnnotation;
  }>({ active: false, points: [], startX: 0, startY: 0, currX: 0, currY: 0 });

  const liveRafRef = useRef<number | null>(null);
  const activeTouchPointersRef = useRef<Set<number>>(new Set());
  const laserTrailRef = useRef<Array<{ x: number; y: number; t: number }>>([]);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [imgCacheVersion, setImgCacheVersion] = useState(0);
  const imgCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());

  const { tool, color, size, opacity = 1, nibAngle, fontSize, fontFamily, palmRejection, pressureSensitivity } =
    toolSettings;

  useEffect(() => {
    for (const ann of annotations) {
      if ((ann.type === 'image' || ann.type === 'signature') && !imgCacheRef.current.has(ann.dataUrl)) {
        const img = new Image();
        img.onload = () => {
          imgCacheRef.current.set(ann.dataUrl, img);
          setImgCacheVersion((v) => v + 1);
        };
        img.src = ann.dataUrl;
      }
    }
  }, [annotations]);

  // إعادة رسم العناصر المحفوظة فقط عند تغيّر القائمة أو الأبعاد
  useEffect(() => {
    const canvas = committedCanvasRef.current;
    if (!canvas || width <= 0 || height <= 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, window.innerWidth <= 768 ? 1.5 : 2);
    const targetW = Math.floor(width * dpr);
    const targetH = Math.floor(height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const sorted = [...annotations]
      .filter((a) => !a.hidden)
      .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));

    for (const ann of sorted) {
      if (isStrokeTool(ann.type)) {
        drawStrokeAnnotation(ctx, ann as StrokeAnnotation, width, height);
      } else if (ann.type.startsWith('shape-')) {
        drawShape(ctx, ann as ShapeAnnotation, width, height);
      } else if (ann.type === 'image' || ann.type === 'signature') {
        const img = imgCacheRef.current.get((ann as ImageAnnotation).dataUrl);
        if (img) {
          const ia = ann as ImageAnnotation;
          ctx.drawImage(img, ia.x * width, ia.y * height, ia.width * width, ia.height * height);
        }
      } else if (ann.type === 'link') {
        const lk = ann as LinkAnnotation;
        ctx.save();
        ctx.fillStyle = 'rgba(15, 107, 93, 0.08)';
        ctx.strokeStyle = '#0f6b5d';
        ctx.setLineDash([5, 4]);
        ctx.lineWidth = 1.4;
        ctx.fillRect(lk.x * width, lk.y * height, lk.width * width, lk.height * height);
        ctx.strokeRect(lk.x * width, lk.y * height, lk.width * width, lk.height * height);
        ctx.restore();
      } else if (ann.type === 'redact') {
        const rd = ann as RedactAnnotation;
        ctx.save();
        ctx.fillStyle = 'rgba(18, 22, 25, 0.85)';
        ctx.strokeStyle = '#b42318';
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 1.5;
        ctx.fillRect(rd.x * width, rd.y * height, rd.width * width, rd.height * height);
        ctx.strokeRect(rd.x * width, rd.y * height, rd.width * width, rd.height * height);
        ctx.restore();
      }
    }

    if (selectedId && tool === 'select') {
      const sel = annotations.find((a) => a.id === selectedId && !a.hidden);
      if (sel) {
        const b = getAnnotationBounds(sel);
        ctx.save();
        ctx.strokeStyle = sel.locked ? '#c26d06' : '#0f6b5d';
        ctx.lineWidth = 1.8;
        ctx.setLineDash(sel.locked ? [3, 3] : [6, 3]);
        ctx.strokeRect(b.x * width, b.y * height, b.w * width, b.h * height);
        ctx.restore();
      }
    }
  }, [annotations, width, height, selectedId, tool, imgCacheVersion]);

  // رسم الضربة الحية فقط بسرعة 60fps بدون إعادة رسم الصفحة كلها
  const scheduleLiveDraw = React.useCallback(() => {
    if (liveRafRef.current !== null) return;
    liveRafRef.current = requestAnimationFrame(() => {
      liveRafRef.current = null;
      const canvas = liveCanvasRef.current;
      if (!canvas || width <= 0 || height <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, window.innerWidth <= 768 ? 1.5 : 2);
      const targetW = Math.floor(width * dpr);
      const targetH = Math.floor(height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const dr = drawingRef.current;
      if (!dr.active) return;

      if (isStrokeTool(tool)) {
        drawStrokeAnnotation(
          ctx,
          { id: 'live', pageNumber, type: tool, color, size, opacity, nibAngle, points: dr.points },
          width,
          height,
        );
      } else if (tool.startsWith('shape-')) {
        drawShape(
          ctx,
          {
            id: 'live',
            pageNumber,
            type: tool as ShapeAnnotation['type'],
            color,
            size,
            x1: dr.startX,
            y1: dr.startY,
            x2: dr.currX,
            y2: dr.currY,
          },
          width,
          height,
        );
      } else if (tool === 'link' || tool === 'redact') {
        const rx = Math.min(dr.startX, dr.currX) * width;
        const ry = Math.min(dr.startY, dr.currY) * height;
        const rw = Math.abs(dr.currX - dr.startX) * width;
        const rh = Math.abs(dr.currY - dr.startY) * height;
        ctx.save();
        ctx.fillStyle = tool === 'redact' ? 'rgba(18, 22, 25, 0.72)' : 'rgba(15, 107, 93, 0.14)';
        ctx.strokeStyle = tool === 'redact' ? '#b42318' : '#0f6b5d';
        ctx.setLineDash([5, 3]);
        ctx.lineWidth = 1.6;
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeRect(rx, ry, rw, rh);
        ctx.restore();
      }
    });
  }, [width, height, pageNumber, tool, color, size, opacity, nibAngle]);

  const clearLiveCanvas = () => {
    const c = liveCanvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, c.width, c.height);
  };

  useEffect(() => {
    if (tool !== 'laser') return;
    let raf = 0;
    const renderLaser = () => {
      const lc = laserCanvasRef.current;
      if (lc && width > 0 && height > 0) {
        if (lc.width !== width || lc.height !== height) {
          lc.width = width;
          lc.height = height;
        }
        const ctx = lc.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, width, height);
          const now = Date.now();
          laserTrailRef.current = laserTrailRef.current.filter((p) => now - p.t < 700);
          const pts = laserTrailRef.current;
          for (let i = 1; i < pts.length; i++) {
            const age = 1 - (now - pts[i].t) / 700;
            ctx.beginPath();
            ctx.moveTo(pts[i - 1].x * width, pts[i - 1].y * height);
            ctx.lineTo(pts[i].x * width, pts[i].y * height);
            ctx.strokeStyle = `rgba(239, 68, 68, ${Math.max(0, age * 0.9)})`;
            ctx.lineWidth = Math.max(1.5, age * 7);
            ctx.lineCap = 'round';
            ctx.stroke();
          }
          if (pts.length > 0) {
            const head = pts[pts.length - 1];
            ctx.beginPath();
            ctx.arc(head.x * width, head.y * height, 5, 0, Math.PI * 2);
            ctx.fillStyle = '#ef4444';
            ctx.fill();
          }
        }
      }
      raf = requestAnimationFrame(renderLaser);
    };
    raf = requestAnimationFrame(renderLaser);
    return () => cancelAnimationFrame(raf);
  }, [tool, width, height]);

  const toNorm = (e: React.PointerEvent): NormalizedPoint => {
    const rect = liveCanvasRef.current!.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const rawP = e.pressure && e.pressure > 0 ? e.pressure : 0.5;
    return { x, y, p: pressureSensitivity ? rawP : 0.5 };
  };

  const shouldIgnorePalm = (e: React.PointerEvent) =>
    palmRejection && e.pointerType === 'touch' && tool !== 'read';

  const cancelActiveStroke = () => {
    drawingRef.current = { active: false, points: [], startX: 0, startY: 0, currX: 0, currY: 0 };
    clearLiveCanvas();
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') {
      activeTouchPointersRef.current.add(e.pointerId);
      if (activeTouchPointersRef.current.size >= 2) {
        // إصبعان أو أكثر: ألغِ الرسم واترك التكبير/التقليب بكلتا اليدين يعمل بسلاسة
        cancelActiveStroke();
        return;
      }
    }
    if (tool === 'read' || shouldIgnorePalm(e)) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const pt = toNorm(e);

    if (tool === 'laser') {
      laserTrailRef.current.push({ x: pt.x, y: pt.y, t: Date.now() });
      drawingRef.current.active = true;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }

    if (tool === 'eraser') {
      drawingRef.current.active = true;
      const hit = [...annotations]
        .reverse()
        .find((a) => !a.locked && isPointNearAnnotation(pt.x, pt.y, a, 0.025));
      if (hit) onDeleteAnnotation(hit.id);
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }

    if (tool === 'text' || tool === 'replaceText') {
      const id = `txt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const ann: TextAnnotation = {
        id,
        pageNumber,
        type: tool,
        x: Math.min(0.68, pt.x),
        y: Math.min(0.9, pt.y),
        width: 0.28,
        height: 0.065,
        text: tool === 'replaceText' ? 'نص بديل' : 'اكتب هنا…',
        color,
        bgColor: tool === 'replaceText' ? '#ffffff' : undefined,
        fontSize,
        fontFamily,
        align: 'right',
        zIndex: annotations.length + 1,
      };
      onAddAnnotation(ann);
      onSelect(id);
      setEditingTextId(id);
      return;
    }

    if (tool === 'select') {
      const hit = [...annotations]
        .reverse()
        .find((a) => !a.hidden && isPointNearAnnotation(pt.x, pt.y, a, 0.02));
      if (hit) {
        onSelect(hit.id);
        if (!hit.locked) {
          drawingRef.current = {
            active: true,
            points: [],
            startX: pt.x,
            startY: pt.y,
            currX: pt.x,
            currY: pt.y,
            moveId: hit.id,
            moveStart: { x: pt.x, y: pt.y },
            origAnn: hit,
          };
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        }
      } else {
        onSelect(null);
        setEditingTextId(null);
      }
      return;
    }

    drawingRef.current = {
      active: true,
      points: [pt],
      startX: pt.x,
      startY: pt.y,
      currX: pt.x,
      currY: pt.y,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    scheduleLiveDraw();
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch' && activeTouchPointersRef.current.size >= 2) {
      cancelActiveStroke();
      return;
    }
    if (!drawingRef.current.active || shouldIgnorePalm(e)) return;
    const pt = toNorm(e);

    if (tool === 'laser') {
      laserTrailRef.current.push({ x: pt.x, y: pt.y, t: Date.now() });
      return;
    }

    if (tool === 'eraser') {
      const hit = [...annotations]
        .reverse()
        .find((a) => !a.locked && isPointNearAnnotation(pt.x, pt.y, a, 0.025));
      if (hit) onDeleteAnnotation(hit.id);
      return;
    }

    if (tool === 'select' && drawingRef.current.moveId && drawingRef.current.origAnn && drawingRef.current.moveStart) {
      const dx = pt.x - drawingRef.current.moveStart.x;
      const dy = pt.y - drawingRef.current.moveStart.y;
      const orig = drawingRef.current.origAnn;
      if (isStrokeTool(orig.type)) {
        const st = orig as StrokeAnnotation;
        onUpdateAnnotation(orig.id, {
          points: st.points.map((p) => ({
            x: Math.max(0, Math.min(1, p.x + dx)),
            y: Math.max(0, Math.min(1, p.y + dy)),
            p: p.p,
          })),
        } as Partial<StrokeAnnotation>);
      } else if (orig.type.startsWith('shape-')) {
        const s = orig as ShapeAnnotation;
        onUpdateAnnotation(orig.id, {
          x1: Math.max(0, Math.min(1, s.x1 + dx)),
          y1: Math.max(0, Math.min(1, s.y1 + dy)),
          x2: Math.max(0, Math.min(1, s.x2 + dx)),
          y2: Math.max(0, Math.min(1, s.y2 + dy)),
        } as Partial<ShapeAnnotation>);
      } else {
        const b = orig as { x: number; y: number };
        onUpdateAnnotation(orig.id, {
          x: Math.max(0, Math.min(0.96, b.x + dx)),
          y: Math.max(0, Math.min(0.96, b.y + dy)),
        } as Partial<TextAnnotation>);
      }
      return;
    }

    if (isStrokeTool(tool)) {
      drawingRef.current.points.push(pt);
    } else {
      drawingRef.current.currX = pt.x;
      drawingRef.current.currY = pt.y;
    }
    scheduleLiveDraw();
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') {
      activeTouchPointersRef.current.delete(e.pointerId);
    }
    const dr = drawingRef.current;
    if (!dr.active) return;
    dr.active = false;
    clearLiveCanvas();

    if (isStrokeTool(tool)) {
      if (dr.points.length >= 1) {
        onAddAnnotation({
          id: `stk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          pageNumber,
          type: tool,
          color,
          size,
          opacity,
          nibAngle: tool === 'calligraphy' ? nibAngle : undefined,
          points: dr.points,
          zIndex: annotations.length + 1,
        });
      }
    } else if (tool.startsWith('shape-')) {
      if (Math.hypot(dr.currX - dr.startX, dr.currY - dr.startY) > 0.012) {
        onAddAnnotation({
          id: `shp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          pageNumber,
          type: tool as ShapeAnnotation['type'],
          color,
          size,
          x1: dr.startX,
          y1: dr.startY,
          x2: dr.currX,
          y2: dr.currY,
          zIndex: annotations.length + 1,
        });
      }
    } else if (tool === 'link') {
      const rw = Math.abs(dr.currX - dr.startX);
      const rh = Math.abs(dr.currY - dr.startY);
      if (rw > 0.015 && rh > 0.015) {
        onRequestLinkUrl({
          x: Math.min(dr.startX, dr.currX),
          y: Math.min(dr.startY, dr.currY),
          width: rw,
          height: rh,
        });
      }
    } else if (tool === 'redact') {
      const rw = Math.abs(dr.currX - dr.startX);
      const rh = Math.abs(dr.currY - dr.startY);
      if (rw > 0.012 && rh > 0.012) {
        onAddAnnotation({
          id: `red-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          pageNumber,
          type: 'redact',
          x: Math.min(dr.startX, dr.currX),
          y: Math.min(dr.startY, dr.currY),
          width: rw,
          height: rh,
          zIndex: annotations.length + 1,
        });
      }
    }

    drawingRef.current = { active: false, points: [], startX: 0, startY: 0, currX: 0, currY: 0 };
  };

  const isInteractive = tool !== 'read';
  const cursor =
    tool === 'read'
      ? 'default'
      : tool === 'select'
        ? 'move'
        : tool === 'text' || tool === 'replaceText'
          ? 'text'
          : tool === 'eraser'
            ? 'cell'
            : tool === 'laser'
              ? 'none'
              : 'crosshair';

  const textAnnotations = annotations.filter(
    (a): a is TextAnnotation => !a.hidden && (a.type === 'text' || a.type === 'replaceText'),
  );
  const linkAnnotations = annotations.filter(
    (a): a is LinkAnnotation => !a.hidden && a.type === 'link',
  );

  return (
    <div
      className="annotation-layer-root"
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: isInteractive ? 'auto' : 'none',
        touchAction: isInteractive ? 'none' : 'auto',
        cursor,
      }}
    >
      <canvas
        ref={committedCanvasRef}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
      />
      <canvas
        ref={liveCanvasRef}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      />
      {tool === 'laser' && (
        <canvas
          ref={laserCanvasRef}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
        />
      )}

      {textAnnotations.map((t) => {
        const isEditing = editingTextId === t.id && !t.locked;
        const scaledFont = t.fontSize * (width / 595);
        return (
          <div
            key={t.id}
            style={{
              position: 'absolute',
              left: `${t.x * 100}%`,
              top: `${t.y * 100}%`,
              width: `${t.width * 100}%`,
              minHeight: `${t.height * 100}%`,
              background: t.type === 'replaceText' ? t.bgColor || '#ffffff' : 'transparent',
              border:
                selectedId === t.id || isEditing
                  ? '1.5px dashed var(--accent)'
                  : '1px solid transparent',
              borderRadius: 4,
              pointerEvents: isInteractive ? 'auto' : 'none',
              padding: 4,
            }}
            onDoubleClick={(e) => {
              e.stopPropagation();
              if (!t.locked) {
                onSelect(t.id);
                setEditingTextId(t.id);
              }
            }}
            onClick={(e) => {
              if (tool === 'select') {
                e.stopPropagation();
                onSelect(t.id);
              }
            }}
          >
            {isEditing ? (
              <textarea
                autoFocus
                value={t.text}
                dir="rtl"
                onChange={(e) => onUpdateAnnotation(t.id, { text: e.target.value })}
                onBlur={() => setEditingTextId(null)}
                style={{
                  width: '100%',
                  minHeight: 46,
                  border: 'none',
                  outline: 'none',
                  background: 'transparent',
                  resize: 'both',
                  fontFamily: `"${t.fontFamily}", "IBM Plex Sans Arabic", sans-serif`,
                  fontSize: `${scaledFont}px`,
                  fontWeight: t.bold ? 700 : 400,
                  color: t.color,
                  textAlign: t.align || 'right',
                  lineHeight: 1.45,
                }}
              />
            ) : (
              <div
                dir="rtl"
                style={{
                  fontFamily: `"${t.fontFamily}", "IBM Plex Sans Arabic", sans-serif`,
                  fontSize: `${scaledFont}px`,
                  fontWeight: t.bold ? 700 : 400,
                  color: t.color,
                  textAlign: t.align || 'right',
                  lineHeight: 1.45,
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                }}
              >
                {t.text}
              </div>
            )}
          </div>
        );
      })}

      {tool === 'read' &&
        linkAnnotations.map((lk) => (
          <a
            key={lk.id}
            href={lk.url}
            target="_blank"
            rel="noopener noreferrer"
            title={lk.title || lk.url}
            style={{
              position: 'absolute',
              left: `${lk.x * 100}%`,
              top: `${lk.y * 100}%`,
              width: `${lk.width * 100}%`,
              height: `${lk.height * 100}%`,
              pointerEvents: 'auto',
              cursor: 'pointer',
            }}
          />
        ))}
    </div>
  );
};
