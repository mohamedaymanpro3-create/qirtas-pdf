import React, { useState } from 'react';
import {
  X,
  Sparkles,
  Copy,
  ExternalLink,
  KeyRound,
  Loader2,
  Quote,
  Trash2,
  Check,
  Cpu,
} from 'lucide-react';
import { loadAiApiKey, saveAiApiKey } from '../utils/storage';

interface AiAssistantModalProps {
  pageNumber: number;
  pageText: string;
  initialPrompt?: string;
  onClose: () => void;
  onSaveAsQuote?: (text: string, note: string) => void;
}

const QUICK_ACTIONS = [
  { id: 'explain', label: 'اشرح ببساطة', prompt: 'اشرح هذه الفقرة بأسلوب عربي مبسط وواضح مع مثال عملي:' },
  { id: 'summarize', label: 'لخّص النقاط', prompt: 'لخّص أهم النقاط في هذا النص على شكل نقاط قصيرة ومنظمة:' },
  { id: 'questions', label: 'استخرج أسئلة', prompt: 'أنشئ 5 أسئلة مراجعة مع إجاباتها المختصرة من هذا النص:' },
  { id: 'translate', label: 'ترجم للعربية', prompt: 'ترجم هذا النص إلى عربية سليمة وواضحة:' },
  { id: 'terms', label: 'فسّر المصطلحات', prompt: 'استخرج المصطلحات الصعبة في هذا النص واشرح معنى كل مصطلح:' },
];

/**
 * محرك تحليل محلي فوري يعمل 100% داخل الجهاز بدون إنترنت وبدون أي مفتاح API
 */
function runLocalOfflineAnalyzer(question: string, text: string, pageNumber: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) {
    return 'لا يوجد نص مقروء في هذه الصفحة بعد. إذا كانت الصفحة صورة ممسوحة ضوئيًا، شغّل أداة OCR أولًا أو الصق النص يدويًا.';
  }

  const sentences = clean
    .split(/(?<=[.!؟\n])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 12);

  const qLower = question.toLowerCase();

  if (qLower.includes('أسئلة') || qLower.includes('سؤال')) {
    const picked = sentences.slice(0, 5);
    if (picked.length === 0) return `• ما الفكرة الرئيسية في صفحة ${pageNumber}؟\nالإجابة: ${clean.slice(0, 220)}`;
    return (
      `أسئلة مراجعة مقترحة من صفحة ${pageNumber} (تحليل محلي بدون إنترنت):\n\n` +
      picked
        .map((s, i) => {
          const words = s.split(' ');
          const topic = words.slice(0, Math.min(5, words.length)).join(' ');
          return `${i + 1}. وضّح المقصود بـ: «${topic}…»؟\n   ↳ الإجابة من النص: ${s}`;
        })
        .join('\n\n')
    );
  }

  if (qLower.includes('مصطلح') || qLower.includes('كلمات')) {
    const stop = new Set(['من', 'في', 'على', 'إلى', 'عن', 'أن', 'إن', 'هذا', 'هذه', 'التي', 'الذي', 'مع', 'كما', 'أو', 'ثم', 'كان', 'يكون', 'كل', 'بين', 'the', 'and', 'for', 'with', 'that', 'this']);
    const freq = new Map<string, number>();
    for (const raw of clean.split(/[\s،؛,.!?()«»":/]+/)) {
      const w = raw.trim();
      if (w.length >= 4 && !stop.has(w.toLowerCase())) {
        freq.set(w, (freq.get(w) || 0) + 1);
      }
    }
    const topTerms = [...freq.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([w, c]) => `• ${w} (وردت ${c} مرة)`);
    return `أبرز المصطلحات والكلمات المفتاحية في صفحة ${pageNumber} (تحليل محلي):\n\n${topTerms.join('\n')}`;
  }

  // تلخيص وشرح النقاط الرئيسية بالترتيب
  const scored = sentences.map((s, idx) => {
    let score = Math.min(s.length, 160) / 40;
    if (idx === 0 || idx === sentences.length - 1) score += 1.5;
    if (/[:：]|يعني|يُقصد|أهم|الهدف|النتيجة|أولًا|ثانيًا/.test(s)) score += 2;
    return { s, idx, score };
  });
  const top = scored
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.min(5, Math.max(2, scored.length)))
    .sort((a, b) => a.idx - b.idx);

  return (
    `ملخص ونقاط صفحة ${pageNumber} (محرك محلي 100% بدون إنترنت أو مفتاح):\n\n` +
    (top.length > 0 ? top.map((item) => `• ${item.s}`).join('\n') : `• ${clean.slice(0, 450)}`)
  );
}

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
  const [answerSource, setAnswerSource] = useState('');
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

  const handleRunFreeAuto = async () => {
    if (!contextText.trim() && !question.trim()) return;
    setLoading(true);
    setError('');
    setAnswer('');

    // 1) إذا كان المستخدم قد أدخل مفتاح Gemini الشخصي نستخدمه أولًا
    if (apiKey.trim()) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey.trim())}`,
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
        };
        const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
        if (res.ok && text) {
          setAnswer(text);
          setAnswerSource('Gemini API الشخصي');
          setLoading(false);
          return;
        }
      } catch {
        // انتقل للمحرك المجاني التلقائي
      }
    }

    // 2) محرك ذكاء اصطناعي مجاني تلقائي بدون مفتاح (عند توفر الإنترنت)
    if (navigator.onLine) {
      try {
        const ctrl = new AbortController();
        const timer = window.setTimeout(() => ctrl.abort(), 16000);
        const res = await fetch('https://text.pollinations.ai/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: ctrl.signal,
          body: JSON.stringify({
            messages: [
              {
                role: 'system',
                content: 'أنت مساعد تعليمي عربي دقيق ومختصر. أجب بالعربية الواضحة والمنظمة.',
              },
              { role: 'user', content: fullPrompt },
            ],
            model: 'openai',
          }),
        });
        window.clearTimeout(timer);
        if (res.ok) {
          const text = (await res.text()).trim();
          if (text && !text.startsWith('<!DOCTYPE')) {
            setAnswer(text);
            setAnswerSource('محرك ذكاء اصطناعي مجاني تلقائي (بدون مفتاح)');
            setLoading(false);
            return;
          }
        }
      } catch {
        // سقوط تلقائي للمحرك المحلي
      }
    }

    // 3) المحرك المحلي المدمج داخل الجهاز (يعمل دائمًا بدون إنترنت وبدون مفتاح)
    const localOut = runLocalOfflineAnalyzer(question, contextText, pageNumber);
    setAnswer(localOut);
    setAnswerSource('المحرك المحلي المدمج (بدون إنترنت أو مفتاح)');
    setLoading(false);
  };

  const handleRunLocalOnly = () => {
    setError('');
    setAnswer(runLocalOfflineAnalyzer(question, contextText, pageNumber));
    setAnswerSource('تحليل محلي فوري داخل الجهاز');
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="المساعد الذكي">
      <div className="modal-card wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            <Sparkles size={18} color="var(--accent)" />
            المساعد الذكي (تلقائي بدون مفتاح)
          </h2>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => setShowKeyBox((v) => !v)}
              title="اختياري: ربط مفتاح Gemini API"
            >
              <KeyRound size={14} />
              {apiKey ? 'مفتاح مخصص' : 'مفتاح اختياري'}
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
                يعمل التطبيق تلقائيًا بدون أي مفتاح عبر المحرك المجاني والمحرك المحلي.
                وإذا رغبت في ربط مفتاح <strong>Gemini API</strong> خاص بك لسرعة أو قدرات إضافية يمكنك حفظه هنا (يُحفظ على جهازك فقط):
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input"
                  type="password"
                  dir="ltr"
                  placeholder="AIza... (اختياري)"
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
                key={qa.id}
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
            <button className="btn btn-primary btn-sm" onClick={handleRunFreeAuto} disabled={loading}>
              {loading ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />}
              {loading ? 'جارٍ التفسير…' : 'تشغيل تلقائي مجاني (بدون مفتاح)'}
            </button>

            <button className="btn btn-secondary btn-sm" onClick={handleRunLocalOnly}>
              <Cpu size={14} />
              تحليل محلي (بدون نت)
            </button>

            <button className="btn btn-ghost btn-sm" onClick={copyPrompt}>
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? 'تم النسخ!' : 'نسخ'}
            </button>

            <button className="btn btn-ghost btn-sm" onClick={() => openExternal('https://gemini.google.com/app')}>
              <ExternalLink size={14} /> Gemini
            </button>
            <button className="btn btn-ghost btn-sm" onClick={() => openExternal('https://chatgpt.com/')}>
              <ExternalLink size={14} /> ChatGPT
            </button>
            <button className="btn btn-ghost btn-sm" onClick={() => openExternal('https://chat.deepseek.com/')}>
              <ExternalLink size={14} /> DeepSeek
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
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 6 }}>
                <div>
                  <strong style={{ color: 'var(--accent)' }}>النتيجة</strong>
                  {answerSource && (
                    <span style={{ fontSize: 11, color: 'var(--text-secondary)', marginRight: 8 }}>
                      ({answerSource})
                    </span>
                  )}
                </div>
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
