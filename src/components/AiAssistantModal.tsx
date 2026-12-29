import React, { useState } from 'react';
import { X, Sparkles, Copy, ExternalLink, KeyRound, Loader2, Quote, Trash2, Check } from 'lucide-react';
import { loadAiApiKey, saveAiApiKey } from '../utils/storage';

interface AiAssistantModalProps {
  pageNumber: number;
  pageText: string;
  initialPrompt?: string;
  onClose: () => void;
  onSaveAsQuote?: (text: string, note: string) => void;
}

const QUICK_ACTIONS = [
  { label: 'اشرح ببساطة', prompt: 'اشرح هذه الفقرة بأسلوب عربي مبسط وواضح مع مثال عملي:' },
  { label: 'لخّص النقاط', prompt: 'لخّص أهم النقاط في هذا النص على شكل نقاط قصيرة ومنظمة:' },
  { label: 'استخرج أسئلة', prompt: 'أنشئ 5 أسئلة مراجعة مع إجاباتها المختصرة من هذا النص:' },
  { label: 'ترجم للعربية', prompt: 'ترجم هذا النص إلى عربية سليمة وواضحة:' },
  { label: 'فسّر المصطلحات', prompt: 'استخرج المصطلحات الصعبة في هذا النص واشرح معنى كل مصطلح:' },
];

export const AiAssistantModal: React.FC<AiAssistantModalProps> = ({
  pageNumber,
  pageText,
  initialPrompt = '',
  onClose,
  onSaveAsQuote,
}) => {
  const [question, setQuestion] = useState(initialPrompt || 'اشرح هذه الصفحة ببساطة:');
  const [contextText, setContextText] = useState(pageText.slice(0, 4000));
  const [apiKey, setApiKey] = useState(() => loadAiApiKey());
  const [showKeyBox, setShowKeyBox] = useState(false);
  const [loading, setLoading] = useState(false);
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const fullPrompt = `${question.trim()}\n\n---\nالنص المرجعي (صفحة ${pageNumber}):\n${contextText.trim()}`.trim();

  const copyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(fullPrompt);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // fallback
    }
  };

  const openExternal = async (url: string) => {
    await copyPrompt();
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleAskGemini = async () => {
    const key = apiKey.trim();
    if (!key) {
      setShowKeyBox(true);
      setError('أدخل مفتاح Gemini API الخاص بك أولًا، أو استخدم أزرار فتح ChatGPT / Gemini في الأسفل بعد نسخ السؤال.');
      return;
    }
    saveAiApiKey(key);
    setLoading(true);
    setError('');
    setAnswer('');
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(key)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: fullPrompt }] }],
          }),
        },
      );
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        error?: { message?: string };
      };
      if (!res.ok) {
        setError(data?.error?.message || `خطأ من الخادم (${res.status})`);
      } else {
        const text =
          data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
        setAnswer(text || 'لم يصل رد نصي.');
      }
    } catch {
      setError('تعذّر الاتصال بالإنترنت أو بخدمة الذكاء الاصطناعي.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="المساعد الذكي">
      <div className="modal-card wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            <Sparkles size={18} color="var(--accent)" />
            المساعد الذكي للتفسير والتلخيص
          </h2>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => setShowKeyBox((v) => !v)}
              title="إعداد مفتاح Gemini API"
            >
              <KeyRound size={14} />
              {apiKey ? 'المفتاح محفوظ' : 'ربط API'}
            </button>
            <button className="icon-btn" onClick={onClose} aria-label="إغلاق">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="modal-body" style={{ gap: 12 }}>
          {showKeyBox && (
            <div
              style={{
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                borderRadius: 10,
                padding: 12,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                للحفاظ على مجانية التطبيق وخصوصيتك، لا يحتوي التطبيق على مفتاح سحابي مدمج.
                يمكنك إدخال مفتاح <strong>Gemini API</strong> المجاني الخاص بك (يُحفظ داخل جهازك فقط).
                أو استخدم أزرار فتح Gemini / ChatGPT بالأسفل مباشرةً بدون مفتاح!
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input"
                  type="password"
                  dir="ltr"
                  placeholder="AIza..."
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                />
                <button
                  className="btn btn-soft btn-sm"
                  onClick={() => {
                    saveAiApiKey(apiKey);
                    setShowKeyBox(false);
                  }}
                >
                  حفظ
                </button>
                {apiKey && (
                  <button
                    className="btn btn-ghost btn-sm"
                    style={{ color: 'var(--danger)' }}
                    onClick={() => {
                      setApiKey('');
                      saveAiApiKey('');
                    }}
                    title="مسح المفتاح"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {QUICK_ACTIONS.map((qa) => (
              <button
                key={qa.label}
                className="btn btn-soft btn-sm"
                onClick={() => setQuestion(qa.prompt)}
              >
                {qa.label}
              </button>
            ))}
          </div>

          <div>
            <label className="field-label">سؤالك أو طلبك</label>
            <input
              className="input"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="مثال: اشرح هذا التعريف كأني طالب مبتدئ"
            />
          </div>

          <div>
            <label className="field-label">النص المرجعي (من صفحة {pageNumber} — يمكنك التعديل أو اللصق)</label>
            <textarea
              className="input"
              rows={4}
              value={contextText}
              onChange={(e) => setContextText(e.target.value)}
              placeholder="إذا كانت الصفحة ممسوحة ضوئيًا (صورة)، استخدم أداة OCR أولًا أو الصق النص هنا…"
              style={{ resize: 'vertical', paddingTop: 8, paddingBottom: 8, lineHeight: 1.6 }}
            />
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button className="btn btn-primary btn-sm" onClick={handleAskGemini} disabled={loading}>
              {loading ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />}
              {loading ? 'جارٍ التفسير…' : 'إرسال للمساعد (Gemini API)'}
            </button>

            <button className="btn btn-secondary btn-sm" onClick={copyPrompt}>
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? 'تم النسخ!' : 'نسخ السؤال والنص'}
            </button>

            <button
              className="btn btn-ghost btn-sm"
              onClick={() => openExternal('https://gemini.google.com/app')}
            >
              <ExternalLink size={14} />
              فتح Gemini
            </button>
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => openExternal('https://chatgpt.com/')}
            >
              <ExternalLink size={14} />
              فتح ChatGPT
            </button>
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => openExternal('https://claude.ai/new')}
            >
              <ExternalLink size={14} />
              فتح Claude
            </button>
          </div>

          {error && (
            <div style={{ color: 'var(--danger)', fontSize: 12.5, background: 'var(--danger-soft)', padding: '8px 12px', borderRadius: 8 }}>
              {error}
            </div>
          )}

          {answer && (
            <div
              style={{
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                borderRadius: 10,
                padding: 14,
                fontSize: 13.5,
                lineHeight: 1.8,
                whiteSpace: 'pre-wrap',
                maxHeight: 260,
                overflowY: 'auto',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <strong style={{ color: 'var(--accent)' }}>الرد الذكي</strong>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() => navigator.clipboard.writeText(answer)}
                  >
                    <Copy size={13} /> نسخ
                  </button>
                  {onSaveAsQuote && (
                    <button
                      className="btn btn-soft btn-sm"
                      onClick={() => onSaveAsQuote(answer.slice(0, 600), `تفسير ذكي — ص ${pageNumber}`)}
                    >
                      <Quote size={13} /> حفظ كاقتباس
                    </button>
                  )}
                </div>
              </div>
              {answer}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
