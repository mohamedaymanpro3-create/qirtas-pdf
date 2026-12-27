import * as pdfjsLib from 'pdfjs-dist';
import type { OutlineNode, PageTextData, SearchMatch } from '../types';
import {
  buildNormalizedMap,
  hasArabicChars,
  normalizeText,
  toStandardUnicode,
} from './arabicSearch';

// استخدام العامل والخطوط وخرائط المحارف محليًا لدعم العمل دون إنترنت بالكامل
pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';

export type PDFDocProxy = pdfjsLib.PDFDocumentProxy;

const ARABIC_DIACRITIC_ONLY_RE = /^[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E4\u06E7\u06E8\u06EA-\u06ED]+$/;

interface PositionedToken {
  str: string;
  raw: string;
  x: number;
  y: number;
  w: number;
  h: number;
  right: number;
  isDiacritic: boolean;
}

/**
 * يعيد بناء نص الصفحة العربية/المختلطة بترتيب القراءة الصحيح اعتمادًا على
 * إحداثيات X وY الفعلية لكل عنصر في PDF.js بدلًا من دمج العناصر عشوائيًا.
 * يعالج:
 * - ملفات Chrome / Word / LibreOffice / Adobe التي تخزن الحروف أو الكلمات بترتيب بصري LTR
 * - أشكال العرض العربية (Presentation Forms) عبر NFKC بما فيها لام-ألف (لا / لأ / لإ)
 * - الجمل المختلطة عربي + إنجليزي + أرقام مع إبقاء الإنجليزية بترتيبها LTR الصحيح
 * - الحركات والتشكيل دون إدراج مسافات خاطئة حولها
 */
export function reconstructPageTextFromItems(items: unknown[]): string {
  const tokens: PositionedToken[] = [];

  for (const item of items) {
    if (!item || typeof item !== 'object' || !('str' in item)) continue;
    const ti = item as {
      str: string;
      transform: number[];
      width?: number;
      height?: number;
    };
    if (typeof ti.str !== 'string' || ti.str.trim() === '') continue;

    const std = toStandardUnicode(ti.str);
    const [a, b, , , e, f] = ti.transform || [1, 0, 0, 1, 0, 0];
    const h = Math.max(6, Math.hypot(a, b) || ti.height || 10);
    const w = Math.max(0, ti.width || 0);
    tokens.push({
      str: std,
      raw: ti.str,
      x: e,
      y: f,
      w,
      h,
      right: e + w,
      isDiacritic: ARABIC_DIACRITIC_ONLY_RE.test(std),
    });
  }

  if (tokens.length === 0) return '';

  // 1) تجميع العناصر في أسطر بصرية حسب الإحداثي Y
  tokens.sort((a, b) => b.y - a.y);
  const lines: Array<{ y: number; h: number; tokens: PositionedToken[] }> = [];

  for (const t of tokens) {
    let bestLine: (typeof lines)[number] | null = null;
    let bestDiff = Infinity;
    for (const line of lines) {
      const tol = Math.max(line.h, t.h) * 0.45;
      const diff = Math.abs(line.y - t.y);
      if (diff <= tol && diff < bestDiff) {
        bestDiff = diff;
        bestLine = line;
      }
    }
    if (bestLine) {
      bestLine.tokens.push(t);
    } else {
      lines.push({ y: t.y, h: t.h, tokens: [t] });
    }
  }

  // ترتيب الأسطر من الأعلى للأسفل
  lines.sort((a, b) => b.y - a.y);

  const outputLines: string[] = [];

  for (const line of lines) {
    // فصل علامات التشكيل مؤقتًا ثم إلصاقها بالحرف الأساسي الأقرب أفقيًا
    const diacritics = line.tokens.filter((t) => t.isDiacritic);
    const bases = line.tokens.filter((t) => !t.isDiacritic);
    if (bases.length === 0) continue;

    if (diacritics.length > 0) {
      for (const d of diacritics) {
        const dMid = d.x + d.w / 2;
        let nearest = bases[0];
        let minDist = Infinity;
        for (const base of bases) {
          const bMid = base.x + base.w / 2;
          const dist = Math.abs(bMid - dMid);
          if (dist < minDist) {
            minDist = dist;
            nearest = base;
          }
        }
        nearest.str += d.str;
      }
    }

    const joined = bases.map((t) => t.str).join('');
    const arCount = (joined.match(/[\u0600-\u06FF]/g) || []).length;
    const latCount = (joined.match(/[A-Za-z]/g) || []).length;
    const isRtl = arCount > 0 && arCount >= latCount * 0.35;

    if (!isRtl) {
      // سطر لاتيني / إنجليزي: ترتيب من اليسار لليمين
      bases.sort((a, b) => a.x - b.x);
      let s = '';
      let prev: PositionedToken | null = null;
      for (const t of bases) {
        if (prev) {
          const gap = t.x - prev.right;
          if (gap > Math.max(prev.h, t.h) * 0.18 && !s.endsWith(' ') && !t.str.startsWith(' ')) {
            s += ' ';
          }
        }
        s += t.str;
        prev = t;
      }
      outputLines.push(s.replace(/\s+/g, ' ').trim());
      continue;
    }

    // سطر عربي (RTL): ترتيب من اليمين لليسار حسب الحافة اليمنى
    bases.sort((a, b) => b.right - a.right);

    let result = '';
    let prev: PositionedToken | null = null;
    let i = 0;

    while (i < bases.length) {
      const t = bases[i];
      const isLatinRun = !hasArabicChars(t.str) && /[A-Za-z0-9]/.test(t.str);

      if (isLatinRun) {
        let j = i;
        const run: PositionedToken[] = [];
        while (
          j < bases.length &&
          !hasArabicChars(bases[j].str) &&
          /[A-Za-z0-9.:/\-_+]/.test(bases[j].str)
        ) {
          run.push(bases[j]);
          j++;
        }

        if (prev) {
          const gap = prev.x - run[0].right;
          if (gap > Math.max(prev.h, run[0].h) * 0.18 && !result.endsWith(' ')) {
            result += ' ';
          }
        }

        // إبقاء الكلمة/الرقم الإنجليزي بترتيب LTR الصحيح داخل السطر العربي
        run.sort((a, b) => a.x - b.x);
        let runStr = '';
        let rp: PositionedToken | null = null;
        for (const rt of run) {
          if (
            rp &&
            rt.x - rp.right > rt.h * 0.18 &&
            !runStr.endsWith(' ') &&
            !rt.str.startsWith(' ')
          ) {
            runStr += ' ';
          }
          runStr += rt.str;
          rp = rt;
        }
        result += runStr;
        prev = run[run.length - 1];
        i = j;
        continue;
      }

      if (prev) {
        const gap = prev.x - t.right;
        if (gap > Math.max(prev.h, t.h) * 0.18 && !result.endsWith(' ') && !t.str.startsWith(' ')) {
          result += ' ';
        }
      }

      result += t.str;
      prev = t;
      i++;
    }

    outputLines.push(result.replace(/\s+/g, ' ').trim());
  }

  return outputLines.filter(Boolean).join('\n');
}

export async function loadPdfDocument(bytes: Uint8Array): Promise<PDFDocProxy> {
  const safeCopy = new Uint8Array(bytes);
  const loadingTask = pdfjsLib.getDocument({
    data: safeCopy,
    cMapUrl: '/pdfjs/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: '/pdfjs/standard_fonts/',
    wasmUrl: '/pdfjs/wasm/',
    // منع إعادة تشكيل الخطوط العربية المدمجة عبر @font-face في متصفحات Android WebView
    // لضمان رسم كل حرف عربي بمساره الهندسي الدقيق كما في الملف الأصلي تمامًا
    disableFontFace: true,
    useSystemFonts: false,
  });
  return loadingTask.promise;
}

export function hasNativeAndroidPdf(): boolean {
  const bridge = (window as unknown as { QirtasAndroid?: { hasNativePdfRenderer?: () => boolean } }).QirtasAndroid;
  return Boolean(bridge && typeof bridge.hasNativePdfRenderer === 'function' && bridge.hasNativePdfRenderer());
}

export async function loadNativeAndroidPdf(bytes: Uint8Array): Promise<number> {
  if (!hasNativeAndroidPdf()) return 0;
  try {
    const res = await fetch('/__native_pdf/load', {
      method: 'POST',
      headers: { 'Content-Type': 'application/pdf' },
      body: new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }),
    });
    if (!res.ok) return 0;
    const data = (await res.json()) as { ok?: boolean; version?: number };
    return data.ok && typeof data.version === 'number' ? data.version : 0;
  } catch {
    return 0;
  }
}

export async function extractPdfOutline(pdfDoc: PDFDocProxy): Promise<OutlineNode[]> {
  try {
    const rawOutline = await pdfDoc.getOutline();
    if (!rawOutline || rawOutline.length === 0) return [];

    const resolveDestPage = async (dest: unknown): Promise<number | null> => {
      try {
        let resolvedDest = dest;
        if (typeof resolvedDest === 'string') {
          resolvedDest = await pdfDoc.getDestination(resolvedDest);
        }
        if (Array.isArray(resolvedDest) && resolvedDest[0]) {
          const index = await pdfDoc.getPageIndex(resolvedDest[0] as Parameters<PDFDocProxy['getPageIndex']>[0]);
          return index + 1;
        }
      } catch {
        return null;
      }
      return null;
    };

    const mapNodes = async (
      nodes: NonNullable<Awaited<ReturnType<PDFDocProxy['getOutline']>>>,
    ): Promise<OutlineNode[]> => {
      const result: OutlineNode[] = [];
      for (const node of nodes) {
        const pageNumber = await resolveDestPage(node.dest);
        const items = node.items && node.items.length > 0 ? await mapNodes(node.items) : [];
        result.push({
          title: node.title || 'قسم بدون عنوان',
          pageNumber,
          items,
        });
      }
      return result;
    };

    return mapNodes(rawOutline);
  } catch {
    return [];
  }
}

export async function extractAllPagesText(
  pdfDoc: PDFDocProxy,
  onProgress?: (current: number, total: number) => void,
): Promise<PageTextData[]> {
  const total = pdfDoc.numPages;
  const pages: PageTextData[] = [];

  for (let i = 1; i <= total; i++) {
    const page = await pdfDoc.getPage(i);
    const content = await page.getTextContent();
    const rawText = reconstructPageTextFromItems(content.items);

    pages.push({
      pageNumber: i,
      rawText,
      items: [],
    });

    if (onProgress && (i === total || i % 3 === 0)) {
      onProgress(i, total);
    }
  }

  return pages;
}

export function searchInPages(
  pages: PageTextData[],
  query: string,
  smartArabic: boolean,
): SearchMatch[] {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const normQuery = normalizeText(trimmed, smartArabic);
  if (!normQuery) return [];

  const matches: SearchMatch[] = [];
  const contextRadius = 28;

  for (const page of pages) {
    if (!page.rawText) continue;
    const { normalized, mapToRaw } = buildNormalizedMap(page.rawText, smartArabic);

    let startIndex = 0;
    let countOnPage = 0;
    while (startIndex <= normalized.length - normQuery.length) {
      const idx = normalized.indexOf(normQuery, startIndex);
      if (idx === -1) break;

      const rawStart = mapToRaw[idx] ?? 0;
      const lastNormIdx = idx + normQuery.length - 1;
      const rawEnd = (mapToRaw[lastNormIdx] ?? rawStart) + 1;

      const beforeStart = Math.max(0, rawStart - contextRadius);
      const afterEnd = Math.min(page.rawText.length, rawEnd + contextRadius);

      const snippetBefore = (beforeStart > 0 ? '…' : '') + page.rawText.slice(beforeStart, rawStart);
      const snippetMatch = page.rawText.slice(rawStart, rawEnd);
      const snippetAfter = page.rawText.slice(rawEnd, afterEnd) + (afterEnd < page.rawText.length ? '…' : '');

      matches.push({
        id: `m-${page.pageNumber}-${countOnPage}`,
        pageNumber: page.pageNumber,
        snippetBefore,
        snippetMatch,
        snippetAfter,
        charIndex: rawStart,
        length: rawEnd - rawStart,
      });

      countOnPage += 1;
      startIndex = idx + Math.max(1, normQuery.length);
      if (matches.length >= 500) break;
    }

    if (matches.length >= 500) break;
  }

  return matches;
}

export function triggerDownload(bytes: Uint8Array, filename: string): void {
  const safeName = filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf`;
  const copy = new Uint8Array(bytes);
  const blob = new Blob([copy], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
