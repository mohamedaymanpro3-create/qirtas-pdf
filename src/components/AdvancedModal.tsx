import React, { useEffect, useState } from 'react';
import {
  X,
  ScanText,
  FileCheck2,
  Lock,
  ShieldAlert,
  Volume2,
  Square,
  PenLine,
  Loader2,
  Copy,
  Download,
} from 'lucide-react';
import type { PageAnnotation, PageTextData, PdfFormFieldInfo, StrokeAnnotation } from '../types';
import {
  protectPdfWithPassword,
  readPdfFormFields,
  recognizeHandwriting,
  runPdfOcr,
  savePdfFormFields,
} from '../utils/pdfAdvanced';
import { triggerDownload } from '../utils/pdfEngine';
import { triggerBlobDownload } from '../utils/pdfConversion';
import { toStandardUnicode } from '../utils/arabicSearch';

export type AdvancedTab = 'ocr' | 'forms' | 'protect' | 'redact' | 'tts' | 'handwriting';

interface AdvancedModalProps {
  initialTab?: AdvancedTab;
  docName: string;
  docBytes: Uint8Array;
  currentPage: number;
  totalPages: number;
  pagesText: PageTextData[];
  annotations: PageAnnotation[];
  onClose: () => void;
  onApplyBytes: (bytes: Uint8Array, msg: string) => Promise<void>;
  onActivateRedactTool: () => void;
  onApplyPermanentRedaction: () => Promise<void>;
  onInsertRecognizedText: (text: string) => void;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

export const AdvancedModal: React.FC<AdvancedModalProps> = ({
  initialTab = 'ocr',
  docName,
  docBytes,
  currentPage,
  totalPages,
  pagesText,
  annotations,
  onClose,
  onApplyBytes,
  onActivateRedactTool,
  onApplyPermanentRedaction,
  onInsertRecognizedText,
  onSuccess,
  onError,
}) => {
  const [tab, setTab] = useState<AdvancedTab>(initialTab);
  const [busy, setBusy] = useState(false);

  // OCR
  const [ocrLang, setOcrLang] = useState<'ara+eng' | 'ara' | 'eng'>('ara+eng');
  const [ocrScope, setOcrScope] = useState<'current' | 'all'>('current');
  const [ocrStatus, setOcrStatus] = useState('');
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrResult, setOcrResult] = useState<{ fullText: string; avgConfidence: number } | null>(null);

  // Forms
  const [formFields, setFormFields] = useState<PdfFormFieldInfo[] | null>(null);
  const [flattenForms, setFlattenForms] = useState(false);

  // Password
  const [userPassword, setUserPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [allowPrinting, setAllowPrinting] = useState(true);
  const [allowCopying, setAllowCopying] = useState(true);
  const [allowModifying, setAllowModifying] = useState(false);

  // TTS
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoice, setSelectedVoice] = useState('');
  const [speechRate, setSpeechRate] = useState(1);
  const [isSpeaking, setIsSpeaking] = useState(false);

  // Handwriting
  const [hwText, setHwText] = useState('');
  const [hwConf, setHwConf] = useState<number | null>(null);
  const [hwLang, setHwLang] = useState<'ara+eng' | 'ara' | 'eng'>('ara+eng');

  const pageRedactions = annotations.filter((a) => a.type === 'redact' && !a.hidden);
  const pageStrokes = annotations.filter(
    (a): a is StrokeAnnotation =>
      a.pageNumber === currentPage &&
      !a.hidden &&
      (a.type === 'pen' || a.type === 'calligraphy'),
  );

  // تحميل حقول النماذج عند فتح تبويب النماذج
  useEffect(() => {
    if (tab !== 'forms' || formFields !== null) return;
    readPdfFormFields(docBytes)
      .then(setFormFields)
      .catch(() => setFormFields([]));
  }, [tab, docBytes, formFields]);

  // تحميل أصوات المتصفح لقراءة النص صوتيًا
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices();
      setVoices(list);
      const arVoice = list.find((v) => v.lang.toLowerCase().startsWith('ar'));
      if (arVoice && !selectedVoice) setSelectedVoice(arVoice.name);
      else if (list[0] && !selectedVoice) setSelectedVoice(list[0].name);
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      window.speechSynthesis.cancel();
    };
  }, [selectedVoice]);

  const handleRunOcr = async () => {
    setBusy(true);
    setOcrResult(null);
    setOcrProgress(0);
    try {
      const pages =
        ocrScope === 'all'
          ? Array.from({ length: totalPages }, (_, i) => i + 1)
          : [currentPage];
      const res = await runPdfOcr(docBytes, pages, ocrLang, (st, pr) => {
        setOcrStatus(st);
        setOcrProgress(Math.round(pr * 100));
      });
      setOcrResult({ fullText: res.fullText, avgConfidence: res.avgConfidence });
      onSuccess(`اكتمل OCR بمتوسط دقة ${res.avgConfidence}%.`);
    } catch {
      onError('تعذّر تشغيل OCR. تأكد من الاتصال أول مرة لتحميل ملفات اللغة العربية، أو استخدم الإنجليزية.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveForms = async () => {
    if (!formFields) return;
    setBusy(true);
    try {
      const out = await savePdfFormFields(docBytes, formFields, flattenForms);
      await onApplyBytes(out, flattenForms ? 'تم حفظ النموذج وتثبيته نهائيًا.' : 'تم حفظ بيانات النموذج داخل PDF.');
      onClose();
    } catch {
      onError('تعذّر حفظ حقول النموذج.');
    } finally {
      setBusy(false);
    }
  };

  const handleProtect = async () => {
    if (!userPassword) {
      onError('أدخل كلمة مرور أولًا.');
      return;
    }
    if (userPassword !== confirmPassword) {
      onError('كلمتا المرور غير متطابقتين.');
      return;
    }
    if (/[^\x20-\x7E]/.test(userPassword)) {
      onError('معيار تشفير PDF القديم يقبل أحرفًا إنجليزية وأرقامًا ورموزًا فقط في كلمة المرور.');
      return;
    }
    setBusy(true);
    try {
      const encrypted = await protectPdfWithPassword(docBytes, userPassword, {
        allowPrinting,
        allowCopying,
        allowModifying,
        allowAnnotating: true,
        allowFillingForms: true,
      });
      triggerDownload(encrypted, `${docName.replace(/\.pdf$/i, '')}-محمي.pdf`);
      onSuccess('تم تشفير الملف وحمايته بكلمة مرور حقيقية وتنزيله على جهازك.');
      onClose();
    } catch (err) {
      onError((err as Error).message || 'تعذّر تشفير الملف. ربما الملف مشفّر مسبقًا.');
    } finally {
      setBusy(false);
    }
  };

  const getSpeakableText = (scope: 'page' | 'all') => {
    // النص مستخرج بالفعل بترتيب القراءة الصحيح من إحداثيات PDF
    if (scope === 'page') {
      const p = pagesText.find((x) => x.pageNumber === currentPage);
      return toStandardUnicode(p?.rawText || '').trim();
    }
    return pagesText.map((p) => toStandardUnicode(p.rawText || '').trim()).filter(Boolean).join('\n');
  };

  const handleSpeak = (scope: 'page' | 'all') => {
    if (!('speechSynthesis' in window)) {
      onError('متصفحك لا يدعم القراءة الصوتية.');
      return;
    }
    const text = getSpeakableText(scope);
    if (!text) {
      onError('لا يوجد نص قابل للقراءة. جرّب OCR أولًا للملفات المصوّرة.');
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const v = voices.find((x) => x.name === selectedVoice);
    if (v) utter.voice = v;
    utter.lang = v?.lang || 'ar-EG';
    utter.rate = speechRate;
    utter.onstart = () => setIsSpeaking(true);
    utter.onend = () => setIsSpeaking(false);
    utter.onerror = () => setIsSpeaking(false);
    window.speechSynthesis.speak(utter);
  };

  const handleRecognizeHandwriting = async () => {
    if (pageStrokes.length === 0) {
      onError('لا توجد كتابة يدوية على الصفحة الحالية. اكتب بالقلم أولًا ثم جرّب التحويل.');
      return;
    }
    setBusy(true);
    setHwConf(null);
    try {
      const res = await recognizeHandwriting(pageStrokes, hwLang);
      setHwText(res.text);
      setHwConf(res.confidence);
      onSuccess(`تم التحويل بنسبة ثقة ${res.confidence}%. راجع النص قبل الإدراج.`);
    } catch {
      onError('تعذّر تحليل خط اليد محليًا.');
    } finally {
      setBusy(false);
    }
  };

  const tabs: Array<{ id: AdvancedTab; label: string; icon: React.ReactNode }> = [
    { id: 'ocr', label: 'OCR عربي/إنجليزي', icon: <ScanText size={15} /> },
    { id: 'forms', label: 'النماذج', icon: <FileCheck2 size={15} /> },
    { id: 'protect', label: 'حماية', icon: <Lock size={15} /> },
    { id: 'redact', label: 'حجب نهائي', icon: <ShieldAlert size={15} /> },
    { id: 'tts', label: 'قراءة صوتية', icon: <Volume2 size={15} /> },
    { id: 'handwriting', label: 'خط اليد → نص', icon: <PenLine size={15} /> },
  ];

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="أدوات متقدمة">
      <div className="modal-card wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>أدوات متقدمة (المرحلة 6)</h2>
          <button className="icon-btn" onClick={onClose} aria-label="إغلاق">
            <X size={18} />
          </button>
        </div>

        <div style={{ padding: '10px 20px 0', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {tabs.map((t) => (
            <button
              key={t.id}
              className={`btn btn-sm ${tab === t.id ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setTab(t.id)}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>

        <div className="modal-body">
          {tab === 'ocr' && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label className="field-label">لغة التعرف</label>
                  <select className="input" value={ocrLang} onChange={(e) => setOcrLang(e.target.value as 'ara+eng' | 'ara' | 'eng')}>
                    <option value="ara+eng">العربية + الإنجليزية</option>
                    <option value="ara">العربية فقط</option>
                    <option value="eng">الإنجليزية فقط</option>
                  </select>
                </div>
                <div>
                  <label className="field-label">النطاق</label>
                  <select className="input" value={ocrScope} onChange={(e) => setOcrScope(e.target.value as 'current' | 'all')}>
                    <option value="current">الصفحة الحالية فقط ({currentPage})</option>
                    <option value="all">كل الصفحات ({totalPages})</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <button className="btn btn-primary" onClick={handleRunOcr} disabled={busy}>
                  {busy ? <Loader2 size={15} className="spin" /> : <ScanText size={15} />}
                  {busy ? `${ocrStatus} ${ocrProgress}%` : 'بدء التعرف الضوئي OCR'}
                </button>
                <span className="field-hint" style={{ margin: 0 }}>
                  يعمل داخل جهازك عبر Tesseract.js (يتطلب إنترنت أول مرة فقط لتحميل حزمة اللغة).
                </span>
              </div>

              {ocrResult && (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <strong>النص المستخرج (متوسط الدقة: {ocrResult.avgConfidence}%)</strong>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        className="btn btn-soft btn-sm"
                        onClick={() => {
                          navigator.clipboard.writeText(ocrResult.fullText);
                          onSuccess('تم نسخ النص المستخرج.');
                        }}
                      >
                        <Copy size={14} />
                        نسخ
                      </button>
                      <button
                        className="btn btn-secondary btn-sm"
                        onClick={() =>
                          triggerBlobDownload(
                            new Blob([`\uFEFF${ocrResult.fullText}`], { type: 'text/plain;charset=utf-8' }),
                            `${docName.replace(/\.pdf$/i, '')}-ocr.txt`,
                          )
                        }
                      >
                        <Download size={14} />
                        تنزيل TXT
                      </button>
                    </div>
                  </div>
                  <textarea
                    className="input"
                    rows={8}
                    style={{ height: 'auto', padding: 12, lineHeight: 1.75 }}
                    value={ocrResult.fullText}
                    onChange={(e) => setOcrResult({ ...ocrResult, fullText: e.target.value })}
                  />
                </div>
              )}
            </>
          )}

          {tab === 'forms' && (
            <>
              {formFields === null ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Loader2 size={16} className="spin" />
                  جارٍ فحص حقول النموذج داخل الملف…
                </div>
              ) : formFields.length === 0 ? (
                <div className="empty-recent">
                  لا يحتوي هذا الملف على حقول نماذج تفاعلية (AcroForm).
                  يمكنك مع ذلك الكتابة مباشرة فوق النموذج باستخدام أداة «إضافة نص» أو «التوقيع» من شريط الكتابة.
                </div>
              ) : (
                <>
                  {formFields.map((f, idx) => (
                    <div key={f.name} style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: 10, padding: 12 }}>
                      <label className="field-label">{f.name}</label>
                      {f.type === 'checkbox' ? (
                        <label className="search-toggle-row">
                          <input
                            type="checkbox"
                            checked={Boolean(f.value)}
                            disabled={f.readOnly}
                            onChange={(e) => {
                              const next = [...formFields];
                              next[idx] = { ...f, value: e.target.checked };
                              setFormFields(next);
                            }}
                          />
                          مفعّل
                        </label>
                      ) : f.type === 'dropdown' || f.type === 'radio' ? (
                        <select
                          className="input"
                          value={String(f.value)}
                          disabled={f.readOnly}
                          onChange={(e) => {
                            const next = [...formFields];
                            next[idx] = { ...f, value: e.target.value };
                            setFormFields(next);
                          }}
                        >
                          <option value="">— اختر —</option>
                          {(f.options || []).map((o) => (
                            <option key={o} value={o}>{o}</option>
                          ))}
                        </select>
                      ) : (
                        <input
                          className="input"
                          value={String(f.value)}
                          disabled={f.readOnly}
                          onChange={(e) => {
                            const next = [...formFields];
                            next[idx] = { ...f, value: e.target.value };
                            setFormFields(next);
                          }}
                        />
                      )}
                    </div>
                  ))}

                  <label className="search-toggle-row">
                    <input type="checkbox" checked={flattenForms} onChange={(e) => setFlattenForms(e.target.checked)} />
                    تثبيت الحقول نهائيًا (Flatten) لمنع تعديلها بعد الحفظ
                  </label>

                  <button className="btn btn-primary" onClick={handleSaveForms} disabled={busy}>
                    {busy && <Loader2 size={15} className="spin" />}
                    حفظ بيانات النموذج
                  </button>
                </>
              )}
            </>
          )}

          {tab === 'protect' && (
            <>
              <div className="field-hint" style={{ marginTop: 0 }}>
                تشفير PDF قياسي حقيقي (RC4 128-bit) يعمل بالكامل داخل جهازك ويُفتح في Adobe Acrobat والمتصفحات بكلمة المرور.
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label className="field-label">كلمة المرور (أحرف إنجليزية وأرقام)</label>
                  <input className="input" type="password" value={userPassword} onChange={(e) => setUserPassword(e.target.value)} />
                </div>
                <div>
                  <label className="field-label">تأكيد كلمة المرور</label>
                  <input className="input" type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
                </div>
              </div>
              <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                <label className="search-toggle-row">
                  <input type="checkbox" checked={allowPrinting} onChange={(e) => setAllowPrinting(e.target.checked)} />
                  السماح بالطباعة
                </label>
                <label className="search-toggle-row">
                  <input type="checkbox" checked={allowCopying} onChange={(e) => setAllowCopying(e.target.checked)} />
                  السماح بنسخ النص
                </label>
                <label className="search-toggle-row">
                  <input type="checkbox" checked={allowModifying} onChange={(e) => setAllowModifying(e.target.checked)} />
                  السماح بالتعديل
                </label>
              </div>
              <div>
                <button className="btn btn-primary" onClick={handleProtect} disabled={busy}>
                  {busy ? <Loader2 size={15} className="spin" /> : <Lock size={15} />}
                  تشفير وتنزيل الملف المحمي
                </button>
              </div>
            </>
          )}

          {tab === 'redact' && (
            <>
              <div style={{ background: 'var(--danger-soft)', color: 'var(--danger)', padding: 14, borderRadius: 12, fontSize: 13.5, lineHeight: 1.7 }}>
                <strong>تنبيه: الحجب نهائي ولا يمكن استرجاعه!</strong><br />
                عند تطبيق الحجب، يتم تحويل الصفحات التي تحتوي على مربعات حجب إلى صور نقطية سوداء دائمة وحذف طبقة النص الأصلية من تلك الصفحات تمامًا.
              </div>
              <div style={{ fontSize: 13.5 }}>
                عدد مناطق الحجب المحددة حاليًا: <strong>{pageRedactions.length}</strong>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button className="btn btn-secondary" onClick={() => { onActivateRedactTool(); onClose(); }}>
                  تفعيل أداة رسم مربعات الحجب
                </button>
                <button
                  className="btn btn-danger"
                  disabled={pageRedactions.length === 0 || busy}
                  onClick={async () => {
                    if (!window.confirm('هل أنت متأكد من تطبيق الحجب النهائي وحذف النص الأصلي من الصفحات المحجوبة؟')) return;
                    setBusy(true);
                    try {
                      await onApplyPermanentRedaction();
                      onClose();
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <ShieldAlert size={15} />
                  تطبيق الحجب النهائي الآن
                </button>
              </div>
            </>
          )}

          {tab === 'tts' && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 12 }}>
                <div>
                  <label className="field-label">الصوت</label>
                  <select className="input" value={selectedVoice} onChange={(e) => setSelectedVoice(e.target.value)}>
                    {voices.length === 0 ? (
                      <option value="">لا توجد أصوات متاحة في هذا المتصفح</option>
                    ) : (
                      voices.map((v) => (
                        <option key={v.name} value={v.name}>
                          {v.name} ({v.lang})
                        </option>
                      ))
                    )}
                  </select>
                </div>
                <div className="crop-slider-row" style={{ justifyContent: 'center' }}>
                  <header>
                    <span>السرعة</span>
                    <span>{speechRate.toFixed(1)}×</span>
                  </header>
                  <input type="range" min={0.6} max={2} step={0.1} value={speechRate} onChange={(e) => setSpeechRate(Number(e.target.value))} />
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button className="btn btn-primary" onClick={() => handleSpeak('page')}>
                  <Volume2 size={15} />
                  قراءة الصفحة الحالية
                </button>
                <button className="btn btn-soft" onClick={() => handleSpeak('all')}>
                  قراءة المستند كاملًا
                </button>
                {isSpeaking && (
                  <button className="btn btn-danger-soft" onClick={() => { window.speechSynthesis.cancel(); setIsSpeaking(false); }}>
                    <Square size={14} />
                    إيقاف
                  </button>
                )}
              </div>
              <div className="field-hint">
                تعتمد جودة الصوت العربي على أصوات نظام التشغيل/المتصفح المثبّتة على جهازك (Edge وChrome وiOS/macOS تدعم العربية مباشرة).
              </div>
            </>
          )}

          {tab === 'handwriting' && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 10, alignItems: 'end' }}>
                <div>
                  <label className="field-label">لغة الكتابة اليدوية (عدد ضربات الصفحة الحالية: {pageStrokes.length})</label>
                  <select className="input" value={hwLang} onChange={(e) => setHwLang(e.target.value as 'ara+eng' | 'ara' | 'eng')}>
                    <option value="ara+eng">العربية + الإنجليزية</option>
                    <option value="ara">العربية فقط</option>
                    <option value="eng">الإنجليزية فقط</option>
                  </select>
                </div>
                <button className="btn btn-primary" onClick={handleRecognizeHandwriting} disabled={busy || pageStrokes.length === 0}>
                  {busy ? <Loader2 size={15} className="spin" /> : <PenLine size={15} />}
                  اختبار وتحويل خط اليد
                </button>
              </div>
              {hwConf !== null && (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <strong>نسبة الدقة المتوقعة: {hwConf}%</strong>
                    <button
                      className="btn btn-soft btn-sm"
                      disabled={!hwText.trim()}
                      onClick={() => {
                        onInsertRecognizedText(hwText.trim());
                        onClose();
                      }}
                    >
                      إدراج كنص في الصفحة
                    </button>
                  </div>
                  <textarea
                    className="input"
                    rows={5}
                    style={{ height: 'auto', padding: 12, lineHeight: 1.75 }}
                    value={hwText}
                    onChange={(e) => setHwText(e.target.value)}
                  />
                  <div className="field-hint">
                    ملاحظة شفافة: دقة OCR المحلي (Tesseract) ممتازة للكتابة الواضحة والمنفصلة وتنخفض مع الخط العربي المتصل السريع؛ لذلك نوفر لك اختبار الدقة وتعديل النص قبل الإدراج.
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose}>
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
};
