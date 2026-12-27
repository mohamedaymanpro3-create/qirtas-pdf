/**
 * أدوات تطبيع والبحث الذكي في النصوص العربية:
 * - تحويل أشكال العرض العربية (Presentation Forms) عبر NFKC إلى حروف قياسية
 * - تجاهل التشكيل والتطويل (اختياري)
 * - توحيد الهمزات (أ، إ، آ، ٱ -> ا)، (ى -> ي)، (ة -> ه)
 * - دعم الأرقام العربية/الهندية والبحث في الملفات ذات الترتيب البصري المعكوس
 */

const ARABIC_TASHKEEL_RE = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E4\u06E7\u06E8\u06EA-\u06ED]/g;
const TATWEEL_RE = /\u0640/g;

export function toWesternDigits(input: string): string {
  return input
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

export function normalizeArabicChar(ch: string): string {
  if (ch === 'أ' || ch === 'إ' || ch === 'آ' || ch === 'ٱ') return 'ا';
  if (ch === 'ى') return 'ي';
  if (ch === 'ة') return 'ه';
  if (ch === 'ؤ') return 'و';
  if (ch === 'ئ') return 'ي';
  return ch.toLowerCase();
}

export function toStandardUnicode(text: string): string {
  return text.normalize('NFKC');
}

export function reverseString(text: string): string {
  return Array.from(text).reverse().join('');
}

export function hasArabicChars(text: string): boolean {
  return /[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(text);
}

export function normalizeText(text: string, smartArabic = true): string {
  const std = toStandardUnicode(text);
  if (!smartArabic) {
    return std.toLowerCase();
  }
  return std
    .replace(ARABIC_TASHKEEL_RE, '')
    .replace(TATWEEL_RE, '')
    .split('')
    .map(normalizeArabicChar)
    .join('');
}

/**
 * يبني خريطة تربط كل حرف في النص المطبّع بموقعه الأصلي في النص
 * مع دعم تحويل Presentation Forms (NFKC) مثل لا (U+FEFB -> ل + ا)
 */
export function buildNormalizedMap(raw: string, smartArabic = true): {
  normalized: string;
  mapToRaw: number[];
} {
  let normalized = '';
  const mapToRaw: number[] = [];

  for (let i = 0; i < raw.length; i++) {
    const expanded = toStandardUnicode(raw[i]);
    for (let j = 0; j < expanded.length; j++) {
      const ch = expanded[j];
      if (smartArabic) {
        if (ARABIC_TASHKEEL_RE.test(ch) || TATWEEL_RE.test(ch)) {
          ARABIC_TASHKEEL_RE.lastIndex = 0;
          TATWEEL_RE.lastIndex = 0;
          continue;
        }
        normalized += normalizeArabicChar(ch);
        mapToRaw.push(i);
      } else {
        normalized += ch.toLowerCase();
        mapToRaw.push(i);
      }
    }
  }
  return { normalized, mapToRaw };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} بايت`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb < 10 ? 1 : 0)} ك.ب`;
  const mb = kb / 1024;
  return `${mb.toFixed(mb < 10 ? 2 : 1)} م.ب`;
}

export function formatRelativeDate(timestamp: number): string {
  const diffMs = Date.now() - timestamp;
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'الآن';
  if (mins < 60) return `منذ ${mins} د`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `منذ ${hours} س`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'أمس';
  if (days < 7) return `منذ ${days} أيام`;
  return new Date(timestamp).toLocaleDateString('ar-EG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * تحليل نطاق الصفحات مثل "1, 3, 5-8" مع دعم الأرقام العربية (١، ٣، ٥-٨)
 */
export function parsePageRange(input: string, maxPages: number): number[] {
  const cleaned = toWesternDigits(input)
    .replace(/[،;؛]/g, ',')
    .replace(/[–—]/g, '-')
    .trim();

  if (!cleaned) return [];

  const result = new Set<number>();
  const parts = cleaned.split(',').map((p) => p.trim()).filter(Boolean);

  for (const part of parts) {
    if (part.includes('-')) {
      const [startStr, endStr] = part.split('-').map((s) => s.trim());
      const start = parseInt(startStr, 10);
      const end = parseInt(endStr, 10);
      if (Number.isNaN(start) || Number.isNaN(end)) continue;
      const from = Math.max(1, Math.min(start, end));
      const to = Math.min(maxPages, Math.max(start, end));
      for (let p = from; p <= to; p++) {
        result.add(p);
      }
    } else {
      const num = parseInt(part, 10);
      if (!Number.isNaN(num) && num >= 1 && num <= maxPages) {
        result.add(num);
      }
    }
  }

  return Array.from(result).sort((a, b) => a - b);
}
