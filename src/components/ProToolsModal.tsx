import React, { useEffect, useRef, useState } from 'react';
import { X, Video, Square, Keyboard, Presentation, Clock } from 'lucide-react';

interface ProToolsModalProps {
  onClose: () => void;
  onStartPresentation: () => void;
}

const SHORTCUTS = [
  { key: 'Ctrl + F', desc: 'البحث الذكي داخل الملف' },
  { key: 'Ctrl + Z / Ctrl + Shift + Z', desc: 'تراجع / إعادة في الكتابة والرسم' },
  { key: 'Ctrl + S', desc: 'تصدير PDF النهائي مع التعديلات' },
  { key: '← / → أو PageUp / PageDown', desc: 'التقليب بين الصفحات بسلاسة' },
  { key: 'Space / Home / End', desc: 'الصفحة التالية / الأولى / الأخيرة' },
  { key: 'Ctrl + عجلة الفأرة', desc: 'تكبير وتصغير فائق السرعة' },
  { key: 'إصبعان على الموبايل', desc: 'تكبير/تصغير بسلاسة حتى أثناء الكتابة' },
  { key: 'نقر مزدوج على الصفحة', desc: 'تكبير سريع والرجوع للحجم الطبيعي' },
  { key: 'Delete', desc: 'حذف العنصر المحدد' },
  { key: 'F11 أو زر ملء الشاشة', desc: 'وضع القراءة / العرض الكامل' },
];

export const ProToolsModal: React.FC<ProToolsModalProps> = ({
  onClose,
  onStartPresentation,
}) => {
  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [recordError, setRecordError] = useState('');
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    if (!recording) return;
    const t = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [recording]);

  const canRecord =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && 'getDisplayMedia' in navigator.mediaDevices) &&
    typeof MediaRecorder !== 'undefined';

  const startRecording = async () => {
    setRecordError('');
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 30 },
        audio: true,
      });
      streamRef.current = stream;
      chunksRef.current = [];

      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
      const rec = new MediaRecorder(stream, { mimeType: mime });
      recorderRef.current = rec;

      rec.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `شرح-قرطاس-${Date.now()}.webm`;
        a.click();
        URL.revokeObjectURL(url);
        stream.getTracks().forEach((tr) => tr.stop());
        setRecording(false);
        setElapsedSec(0);
      };

      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (rec.state !== 'inactive') rec.stop();
      });

      rec.start(1000);
      setRecording(true);
    } catch {
      setRecordError('تم إلغاء التسجيل أو أن المتصفح الحالي لا يدعم تسجيل الشاشة.');
    }
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  const fmtTime = (sec: number) => {
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="أدوات العرض والتسجيل والاختصارات">
      <div className="modal-card wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            <Presentation size={18} color="var(--accent)" />
            وضع العرض والتسجيل (بأسلوب OBS) والاختصارات
          </h2>
          <button className="icon-btn" onClick={onClose} aria-label="إغلاق">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ gap: 16 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
            <div style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: 12, padding: 14 }}>
              <h3 style={{ margin: '0 0 6px', fontSize: 14.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Presentation size={16} color="var(--accent)" />
                وضع العرض التقديمي
              </h3>
              <p style={{ margin: '0 0 12px', fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                يعرض الصفحة بملء الشاشة مع إخفاء الأشرطة ومؤشر ليزر جاهز للشرح والتقليب بأسهم لوحة المفاتيح.
              </p>
              <button
                className="btn btn-primary btn-sm"
                onClick={() => {
                  onClose();
                  onStartPresentation();
                }}
              >
                <Presentation size={14} /> بدء العرض الآن
              </button>
            </div>

            <div style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: 12, padding: 14 }}>
              <h3 style={{ margin: '0 0 6px', fontSize: 14.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Video size={16} color="var(--danger)" />
                تسجيل الشاشة والشرح (فيديو WebM)
              </h3>
              <p style={{ margin: '0 0 10px', fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                سجّل شرحك مباشرةً على الكمبيوتر مع الصوت واحفظ الفيديو محليًا بدون برامج إضافية.
              </p>
              {canRecord ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  {!recording ? (
                    <button className="btn btn-secondary btn-sm" onClick={startRecording}>
                      <Video size={14} /> بدء التسجيل
                    </button>
                  ) : (
                    <>
                      <button className="btn btn-sm" style={{ background: 'var(--danger)', color: '#fff' }} onClick={stopRecording}>
                        <Square size={13} /> إيقاف وحفظ
                      </button>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12.5, fontWeight: 700, color: 'var(--danger)' }}>
                        <Clock size={13} /> {fmtTime(elapsedSec)}
                      </span>
                    </>
                  )}
                </div>
              ) : (
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', background: 'var(--bg-subtle)', padding: '6px 10px', borderRadius: 8 }}>
                  تسجيل الشاشة المباشر متاح على الكمبيوتر ومتصفحات سطح المكتب (Chrome / Edge / Electron). على الموبايل استخدم مسجّل الشاشة المدمج في النظام.
                </div>
              )}
              {recordError && (
                <div style={{ fontSize: 12, color: 'var(--danger)', marginTop: 6 }}>{recordError}</div>
              )}
            </div>
          </div>

          <div style={{ fontSize: 12, color: 'var(--text-secondary)', background: 'var(--bg-subtle)', padding: '8px 12px', borderRadius: 8, lineHeight: 1.6 }}>
            ملاحظة: البث المباشر المتعدد المشاهد (RTMP Streaming مثل OBS الكامل) يتطلب برنامج سطح مكتب مخصصًا للشبكة، بينما يوفّر لك قِرْطَاس هنا تسجيل الشرح محليًا + وضع العرض + مؤشر الليزر + السبورة كاملة الشاشة.
          </div>

          <div>
            <h3 style={{ margin: '0 0 8px', fontSize: 14.5, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Keyboard size={16} color="var(--accent)" />
              اختصارات لوحة المفاتيح
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 6 }}>
              {SHORTCUTS.map((s) => (
                <div
                  key={s.key}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    padding: '7px 10px',
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border)',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                >
                  <span>{s.desc}</span>
                  <kbd
                    dir="ltr"
                    style={{
                      background: 'var(--bg-subtle)',
                      border: '1px solid var(--border-strong)',
                      borderRadius: 5,
                      padding: '2px 6px',
                      fontSize: 10.5,
                      fontWeight: 700,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {s.key}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
