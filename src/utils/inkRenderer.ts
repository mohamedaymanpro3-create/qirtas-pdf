import type {
  NormalizedPoint,
  PageAnnotation,
  ShapeAnnotation,
  StrokeAnnotation,
} from '../types';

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
): void {
  if (points.length === 0) return;

  const angleRad = (nibAngleDeg * Math.PI) / 180;
  const scaleFactor = width / 595;
  const nibHalf = Math.max(2, (baseSize * scaleFactor) * 1.45);
  const dx = Math.cos(angleRad) * nibHalf;
  const dy = -Math.sin(angleRad) * nibHalf;

  ctx.save();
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

  // رسم شريط مضلّع متواصل بين كل نقطتين متتاليتين بزاوية السن المشطوف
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
    // وصل رفيع جدًا لتفادي أي فراغات بكسلية عند المنحنيات الحادة
    ctx.lineWidth = 0.6;
    ctx.stroke();
  }

  ctx.restore();
}

export function drawPenStroke(
  ctx: CanvasRenderingContext2D,
  points: NormalizedPoint[],
  width: number,
  height: number,
  baseSize: number,
  color: string,
  isHighlighter = false,
): void {
  if (points.length === 0) return;
  const scaleFactor = width / 595;
  const strokeBase = Math.max(1, baseSize * scaleFactor);

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = isHighlighter ? 'butt' : 'round';
  ctx.lineJoin = 'round';
  if (isHighlighter) {
    ctx.globalAlpha = 0.34;
    ctx.globalCompositeOperation = 'multiply';
  }

  if (points.length === 1) {
    const p = points[0];
    ctx.beginPath();
    ctx.arc(p.x * width, p.y * height, (strokeBase * (0.6 + (p.p || 0.5) * 0.8)) / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  for (let i = 0; i < points.length - 1; i++) {
    const p1 = points[i];
    const p2 = points[i + 1];
    const pressure = ((p1.p || 0.5) + (p2.p || 0.5)) / 2;
    ctx.lineWidth = isHighlighter ? strokeBase * 3.2 : Math.max(0.8, strokeBase * (0.45 + pressure * 1.1));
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
  if (ann.type === 'calligraphy') {
    drawCalligraphyStroke(ctx, ann.points, width, height, ann.size, ann.color, ann.nibAngle ?? 52);
  } else {
    drawPenStroke(ctx, ann.points, width, height, ann.size, ann.color, ann.type === 'highlighter');
  }
}

export function getAnnotationBounds(ann: PageAnnotation): {
  x: number;
  y: number;
  w: number;
  h: number;
} {
  if (ann.type === 'pen' || ann.type === 'calligraphy' || ann.type === 'highlighter') {
    if (ann.points.length === 0) return { x: 0, y: 0, w: 0, h: 0 };
    let minX = 1;
    let minY = 1;
    let maxX = 0;
    let maxY = 0;
    for (const p of ann.points) {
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
  if (ann.type === 'pen' || ann.type === 'calligraphy' || ann.type === 'highlighter') {
    for (const p of ann.points) {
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
