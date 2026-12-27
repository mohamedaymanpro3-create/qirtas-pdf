import {
  PDFDocument,
  PDFTextField,
  PDFCheckBox,
  PDFDropdown,
  PDFRadioGroup,
} from 'pdf-lib';
import { encryptPDF, type EncryptPDFOptions } from '@pdfsmaller/pdf-encrypt-lite';
import type { PdfFormFieldInfo, StrokeAnnotation } from '../types';
import { loadPdfDocument } from './pdfEngine';
import { drawStrokeAnnotation } from './inkRenderer';

/**
 * قراءة حقول النماذج التفاعلية (AcroForm) الموجودة داخل ملف PDF
 */
export async function readPdfFormFields(bytes: Uint8Array): Promise<PdfFormFieldInfo[]> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const form = doc.getForm();
  const fields = form.getFields();
  const result: PdfFormFieldInfo[] = [];

  for (const field of fields) {
    const name = field.getName();
    if (field instanceof PDFTextField) {
      result.push({
        name,
        type: 'text',
        value: field.getText() || '',
        readOnly: field.isReadOnly(),
      });
    } else if (field instanceof PDFCheckBox) {
      result.push({
        name,
        type: 'checkbox',
        value: field.isChecked(),
        readOnly: field.isReadOnly(),
      });
    } else if (field instanceof PDFDropdown) {
      result.push({
        name,
        type: 'dropdown',
        value: field.getSelected()[0] || '',
        options: field.getOptions(),
        readOnly: field.isReadOnly(),
      });
    } else if (field instanceof PDFRadioGroup) {
      result.push({
        name,
        type: 'radio',
        value: field.getSelected() || '',
        options: field.getOptions(),
        readOnly: field.isReadOnly(),
      });
    }
  }

  return result;
}

/**
 * حفظ القيم المعدّلة داخل حقول النماذج في ملف PDF
 */
export async function savePdfFormFields(
  bytes: Uint8Array,
  updates: PdfFormFieldInfo[],
  flatten = false,
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const form = doc.getForm();

  for (const item of updates) {
    if (item.readOnly) continue;
    try {
      const field = form.getField(item.name);
      if (field instanceof PDFTextField && typeof item.value === 'string') {
        field.setText(item.value);
      } else if (field instanceof PDFCheckBox && typeof item.value === 'boolean') {
        if (item.value) field.check();
        else field.uncheck();
      } else if (field instanceof PDFDropdown && typeof item.value === 'string') {
        if (item.value) field.select(item.value);
      } else if (field instanceof PDFRadioGroup && typeof item.value === 'string') {
        if (item.value) field.select(item.value);
      }
    } catch {
      // skip incompatible field
    }
  }

  if (flatten) {
    form.flatten();
  }

  return doc.save();
}

/**
 * حماية ملف PDF بكلمة مرور حقيقية (RC4 128-bit) عبر مكتبة @pdfsmaller/pdf-encrypt-lite
 * ملاحظة: معيار PDF القديم يدعم حروف PDFDocEncoding (الإنجليزية والأرقام والرموز).
 */
export async function protectPdfWithPassword(
  bytes: Uint8Array,
  userPassword: string,
  options: EncryptPDFOptions,
): Promise<Uint8Array> {
  return encryptPDF(bytes, userPassword, options);
}

/**
 * OCR عربي وإنجليزي داخل المتصفح عبر Tesseract.js (تحميل كسول عند الطلب فقط)
 */
export async function runPdfOcr(
  pdfBytes: Uint8Array,
  pageNumbers: number[],
  lang: 'ara+eng' | 'ara' | 'eng',
  onProgress: (status: string, progress: number) => void,
): Promise<{ fullText: string; avgConfidence: number; perPage: Array<{ page: number; text: string; confidence: number }> }> {
  onProgress('جارٍ تهيئة محرك OCR…', 0.05);
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker(lang, 1, {
    logger: (m) => {
      if (typeof m.progress === 'number') {
        onProgress(
          m.status === 'recognizing text' ? 'جارٍ التعرف على النص…' : 'جارٍ تحميل حزمة اللغة…',
          Math.min(0.95, m.progress),
        );
      }
    },
  });

  const pdfDoc = await loadPdfDocument(pdfBytes);
  const perPage: Array<{ page: number; text: string; confidence: number }> = [];
  let confSum = 0;

  try {
    for (let idx = 0; idx < pageNumbers.length; idx++) {
      const pNum = pageNumbers[idx];
      onProgress(`جارٍ معالجة صفحة ${pNum} (${idx + 1} من ${pageNumbers.length})…`, idx / pageNumbers.length);
      const page = await pdfDoc.getPage(pNum);
      const vp = page.getViewport({ scale: 2.0 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(vp.width);
      canvas.height = Math.floor(vp.height);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;

      const { data } = await worker.recognize(canvas);
      perPage.push({
        page: pNum,
        text: (data.text || '').trim(),
        confidence: Math.round(data.confidence || 0),
      });
      confSum += data.confidence || 0;
    }
  } finally {
    await worker.terminate();
  }

  onProgress('اكتمل التعرف على النص!', 1);
  return {
    fullText: perPage.map((p) => `--- صفحة ${p.page} (دقة ${p.confidence}%) ---\n${p.text}`).join('\n\n'),
    avgConfidence: perPage.length > 0 ? Math.round(confSum / perPage.length) : 0,
    perPage,
  };
}

/**
 * تحويل خط اليد (الضربات المرسومة) إلى نص باستخدام Tesseract.js
 * مع إرجاع نسبة الثقة ليختبر المستخدم الدقة بنفسه قبل الإدراج.
 */
export async function recognizeHandwriting(
  strokes: StrokeAnnotation[],
  lang: 'ara+eng' | 'ara' | 'eng',
  onProgress?: (progress: number) => void,
): Promise<{ text: string; confidence: number }> {
  if (strokes.length === 0) {
    return { text: '', confidence: 0 };
  }

  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 1600;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (const s of strokes) {
    drawStrokeAnnotation(
      ctx,
      { ...s, color: '#000000' },
      canvas.width,
      canvas.height,
    );
  }

  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker(lang, 1, {
    logger: (m) => {
      if (onProgress && typeof m.progress === 'number') onProgress(m.progress);
    },
  });

  try {
    const { data } = await worker.recognize(canvas);
    return {
      text: (data.text || '').trim(),
      confidence: Math.round(data.confidence || 0),
    };
  } finally {
    await worker.terminate();
  }
}
