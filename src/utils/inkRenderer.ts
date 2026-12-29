import type {
  EditorTool,
  NormalizedPoint,
  PageAnnotation,
  ShapeAnnotation,
  StrokeAnnotation,
  StrokeToolType,
} from '../types';

export const STROKE_TOOLS: StrokeToolType[] = [
  'pen',
  'pencil',
  'brush',
  'marker',
  'calligraphy',
  'highlighter',
  'neon',
  'dashed',
];

export function isStrokeTool(tool: EditorTool | string): tool is StrokeToolType {
  return STROKE_TOOLS.includes(tool as StrokeToolType);
}

/**
 * رسم قلم الخط العربي المشطوف (Chiseled Nib) بزوايا حقيقية تشبه القصب
 */
export function drawCalligraphyStroke(
  ctx: CanvasRenderingContext2D,
  points: NormalizedPoint[],
  width: number,
  height: number,
  baseSize: number,
  color: string,
  nibAngleDeg = 52,
  opacity = 1,
): void {
  if (points.length === 0) return;

  const angleRad = (nibAngleDeg * Math.PI) / 180;
  const scaleFactor = width / 595;
  const nibHalf = Math.max(2, baseSize * scaleFactor * 1.45);
  const dx = Math.cos(angleRad) * nibHalf;
  const dy = -Math.sin(angleRad) * nibHalf;

  ctx.save();
  ctx.globalAlpha = Math.max(0.08, Math.min(1, opacity));
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';

  if (points.length === 1) {
    const p = points[0];
    const x = p.x * width;
    const y = p.y * height;
    const factor = 0.5 + (p.p || 0.5) * 0.8;
    ctx.beginPath();
    ctx.moveTo(x - dx * factor, y - dy * factor);
    ctx.lineTo(x + dx * factor, y + dy * factor);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    return;
  }

  for (let i = 0; i < points.length - 1; i++) {
    const p1 = points[i];
    const p2 = points[i + 1];
    const x1 = p1.x * width;
    const y1 = p1.y * height;
    const x2 = p2.x * width;
    const y2 = p2.y * height;
    const f1 = 0.45 + (p1.p || 0.5) * 0.85;
    const f2 = 0.45 + (p2.p || 0.5) * 0.85;

    ctx.beginPath();
    ctx.moveTo(x1 - dx * f1, y1 - dy * f1);
    ctx.lineTo(x1 + dx * f1, y1 + dy * f1);
    ctx.lineTo(x2 + dx * f2, y2 + dy * f2);
    ctx.lineTo(x2 - dx * f2, y2 - dy * f2);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 0.6;
    ctx.stroke();
  }

  ctx.restore();
}

function buildSmoothPath(
  ctx: CanvasRenderingContext2D,
  points: NormalizedPoint[],
  width: number,
  height: number,
): void {
  if (points.length === 0) return;
  ctx.beginPath();
  const x0 = points[0].x * width;
  const y0 = points[0].y * height;
  ctx.moveTo(x0, y0);
  if (points.length === 2) {
    ctx.lineTo(points[1].x * width, points[1].y * height);
    return;
  }
  for (let i = 1; i < points.length - 1; i++) {
    const xc = ((points[i].x + points[i + 1].x) * 0.5) * width;
    const yc = ((points[i].y + points[i + 1].y) * 0.5) * height;
    ctx.quadraticCurveTo(points[i].x * width, points[i].y * height, xc, yc);
  }
  const last = points[points.length - 1];
  ctx.lineTo(last.x * width, last.y * height);
}

export function drawPenStroke(
  ctx: CanvasRenderingContext2D,
  points: NormalizedPoint[],
  width: number,
  height: number,
  baseSize: number,
  color: string,
  style: StrokeToolType = 'pen',
  opacity = 1,
): void {
  if (points.length === 0) return;
  const scaleFactor = width / 595;
  const strokeBase = Math.max(0.8, baseSize * scaleFactor);
  const clampedOpacity = Math.max(0.08, Math.min(1, opacity));

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = style === 'highlighter' || style === 'marker' ? 'butt' : 'round';
  ctx.lineJoin = 'round';

  if (style === 'highlighter') {
    ctx.globalAlpha = Math.min(0.45, clampedOpacity * 0.36);
    ctx.globalCompositeOperation = 'multiply';
  } else if (style === 'marker') {
    ctx.globalAlpha = Math.min(0.9, clampedOpacity * 0.78);
  } else if (style === 'pencil') {
    ctx.globalAlpha = Math.min(0.75, clampedOpacity * 0.65);
  } else if (style === 'neon') {
    ctx.globalAlpha = clampedOpacity;
    ctx.shadowColor = color;
    ctx.shadowBlur = Math.max(8, strokeBase * 3.2);
  } else {
    ctx.globalAlpha = clampedOpacity;
  }

  if (style === 'dashed') {
    ctx.setLineDash([Math.max(6, strokeBase * 3), Math.max(5, strokeBase * 2.2)]);
  }

  if (points.length === 1) {
    const p = points[0];
    const r =
      style === 'highlighter'
        ? strokeBase * 1.6
        : style === 'marker'
          ? strokeBase * 1.15
          : (strokeBase * (0.6 + (p.p || 0.5) * 0.8)) / 2;
    ctx.beginPath();
    ctx.arc(p.x * width, p.y * height, Math.max(0.6, r), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (style === 'highlighter' || style === 'marker' || style === 'dashed' || style === 'neon') {
    ctx.lineWidth =
      style === 'highlighter'
        ? strokeBase * 3.2
        : style === 'marker'
          ? strokeBase * 2.1
          : style === 'neon'
            ? strokeBase * 1.35
            : strokeBase;
    buildSmoothPath(ctx, points, width, height);
    ctx.stroke();

    if (style === 'neon') {
      // قلب أبيض ساطع داخل التوهج
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = Math.min(0.9, clampedOpacity * 0.85);
      ctx.lineWidth = Math.max(0.8, strokeBase * 0.42);
      buildSmoothPath(ctx, points, width, height);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (style === 'pencil') {
    ctx.lineWidth = Math.max(0.7, strokeBase * 0.85);
    buildSmoothPath(ctx, points, width, height);
    ctx.stroke();
    // طبقة خشنة خفيفة لملمس الرصاص
    ctx.globalAlpha = Math.max(0.1, clampedOpacity * 0.28);
    ctx.lineWidth = Math.max(0.5, strokeBase * 0.55);
    ctx.translate(0.7, 0.5);
    buildSmoothPath(ctx, points, width, height);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (style === 'brush') {
    // فرشاة فنية بتدرج سماكة واضح حسب الضغط
    for (let i = 0; i < points.length - 1; i++) {
      const p1 = points[i];
      const p2 = points[i + 1];
      const taper =
        points.length > 4
          ? Math.min(1, Math.min(i + 1, points.length - i) / 3)
          : 1;
      const pressure = ((p1.p || 0.5) + (p2.p || 0.5)) / 2;
      ctx.lineWidth = Math.max(1, strokeBase * (0.4 + pressure * 2.1) * (0.45 + 0.55 * taper));
      ctx.beginPath();
      ctx.moveTo(p1.x * width, p1.y * height);
      ctx.lineTo(p2.x * width, p2.y * height);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // قلم حبر عادي مع تنعيم منحنيات
  for (let i = 0; i < points.length - 1; i++) {
    const p1 = points[i];
    const p2 = points[i + 1];
    const pressure = ((p1.p || 0.5) + (p2.p || 0.5)) / 2;
    ctx.lineWidth = Math.max(0.8, strokeBase * (0.5 + pressure * 1.0));
    ctx.beginPath();
    ctx.moveTo(p1.x * width, p1.y * height);
    ctx.lineTo(p2.x * width, p2.y * height);
    ctx.stroke();
  }

  ctx.restore();
}

export function drawShape(
  ctx: CanvasRenderingContext2D,
  ann: ShapeAnnotation,
  width: number,
  height: number,
): void {
  const scaleFactor = width / 595;
  const x1 = ann.x1 * width;
  const y1 = ann.y1 * height;
  const x2 = ann.x2 * width;
  const y2 = ann.y2 * height;

  ctx.save();
  ctx.strokeStyle = ann.color;
  ctx.lineWidth = Math.max(1.5, ann.size * scaleFactor);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (ann.fillColor) {
    ctx.fillStyle = ann.fillColor;
  }

  ctx.beginPath();
  if (ann.type === 'shape-line') {
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  } else if (ann.type === 'shape-arrow') {
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const headLen = Math.max(10, ann.size * scaleFactor * 4.5);
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
    ctx.stroke();
  } else if (ann.type === 'shape-rect') {
    const rx = Math.min(x1, x2);
    const ry = Math.min(y1, y2);
    const rw = Math.abs(x2 - x1);
    const rh = Math.abs(y2 - y1);
    if (ann.fillColor) ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeRect(rx, ry, rw, rh);
  } else if (ann.type === 'shape-circle') {
    const cx = (x1 + x2) / 2;
    const cy = (y1 + y2) / 2;
    const rx = Math.abs(x2 - x1) / 2;
    const ry = Math.abs(y2 - y1) / 2;
    ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
    if (ann.fillColor) ctx.fill();
    ctx.stroke();
  } else if (ann.type === 'shape-triangle') {
    const mx = (x1 + x2) / 2;
    const topY = Math.min(y1, y2);
    const botY = Math.max(y1, y2);
    const leftX = Math.min(x1, x2);
    const rightX = Math.max(x1, x2);
    ctx.moveTo(mx, topY);
    ctx.lineTo(rightX, botY);
    ctx.lineTo(leftX, botY);
    ctx.closePath();
    if (ann.fillColor) ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

export function drawStrokeAnnotation(
  ctx: CanvasRenderingContext2D,
  ann: StrokeAnnotation,
  width: number,
  height: number,
): void {
  const opacity = ann.opacity ?? 1;
  if (ann.type === 'calligraphy') {
    drawCalligraphyStroke(ctx, ann.points, width, height, ann.size, ann.color, ann.nibAngle ?? 52, opacity);
  } else {
    drawPenStroke(ctx, ann.points, width, height, ann.size, ann.color, ann.type, opacity);
  }
}

export function getAnnotationBounds(ann: PageAnnotation): {
  x: number;
  y: number;
  w: number;
  h: number;
} {
  if (isStrokeTool(ann.type)) {
    const s = ann as StrokeAnnotation;
    if (s.points.length === 0) return { x: 0, y: 0, w: 0, h: 0 };
    let minX = 1;
    let minY = 1;
    let maxX = 0;
    let maxY = 0;
    for (const p of s.points) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    const pad = 0.012;
    return {
      x: Math.max(0, minX - pad),
      y: Math.max(0, minY - pad),
      w: Math.max(0.02, maxX - minX + pad * 2),
      h: Math.max(0.02, maxY - minY + pad * 2),
    };
  }
  if (ann.type.startsWith('shape-')) {
    const s = ann as ShapeAnnotation;
    const minX = Math.min(s.x1, s.x2);
    const minY = Math.min(s.y1, s.y2);
    return {
      x: minX,
      y: minY,
      w: Math.max(0.02, Math.abs(s.x2 - s.x1)),
      h: Math.max(0.02, Math.abs(s.y2 - s.y1)),
    };
  }
  const box = ann as { x: number; y: number; width: number; height: number };
  return { x: box.x, y: box.y, w: box.width, h: box.height };
}

export function isPointNearAnnotation(
  nx: number,
  ny: number,
  ann: PageAnnotation,
  tolerance = 0.022,
): boolean {
  if (ann.hidden) return false;
  if (isStrokeTool(ann.type)) {
    const s = ann as StrokeAnnotation;
    for (const p of s.points) {
      if (Math.hypot(p.x - nx, p.y - ny) <= tolerance) return true;
    }
    return false;
  }
  const b = getAnnotationBounds(ann);
  return (
    nx >= b.x - tolerance * 0.5 &&
    nx <= b.x + b.w + tolerance * 0.5 &&
    ny >= b.y - tolerance * 0.5 &&
    ny <= b.y + b.h + tolerance * 0.5
  );
}

export function getAnnotationDisplayName(ann: PageAnnotation): string {
  if (ann.label) return ann.label;
  switch (ann.type) {
    case 'pen': return 'قلم حبر';
    case 'pencil': return 'قلم رصاص';
    case 'brush': return 'فرشاة';
    case 'marker': return 'ماركر';
    case 'neon': return 'قلم نيون';
    case 'dashed': return 'خط متقطع';
    case 'calligraphy': return 'خط عربي مشطوف';
    case 'highlighter': return 'تظليل';
    case 'text': return ann.text.slice(0, 18) || 'نص';
    case 'replaceText': return `تعديل: ${ann.text.slice(0, 14) || 'نص'}`;
    case 'image': return 'صورة';
    case 'signature': return 'توقيع';
    case 'link': return `رابط: ${ann.title || ann.url.slice(0, 16)}`;
    case 'redact': return 'منطقة حجب';
    case 'shape-line': return 'خط مستقيم';
    case 'shape-arrow': return 'سهم';
    case 'shape-rect': return 'مستطيل';
    case 'shape-circle': return 'دائرة / بيضاوي';
    case 'shape-triangle': return 'مثلث';
  }
}
