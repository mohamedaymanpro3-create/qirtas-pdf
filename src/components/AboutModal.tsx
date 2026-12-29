import React from 'react';
import { X, ShieldCheck, Info, Download, WifiOff } from 'lucide-react';

interface AboutModalProps {
  onClose: () => void;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
}

const ROADMAP = [
  { label: 'المرحلة 1: القراءة والبحث والصفحات والدمج والتقسيم والقص', done: true },
  { label: 'المرحلة 2: الكتابة والأقلام (الخط المشطوف) والتوقيع والسبورة الجانبية', done: true },
  { label: 'المرحلة 3: تعديل النصوص والصور والروابط والطبقات والغلاف والترقيم', done: true },
  { label: 'المرحلة 4: ضغط الملفات بثلاثة مستويات مع المعاينة', done: true },
  { label: 'المرحلة 5: التحويل بين PDF وWord وPowerPoint وExcel والصور والنص وHTML', done: true },
  { label: 'المرحلة 6: OCR عربي/إنجليزي، نماذج، حماية، حجب نهائي، قراءة صوتية، خط اليد → نص', done: true },
];

export const AboutModal: React.FC<AboutModalProps> = ({
  onClose,
  canInstallPwa,
  onInstallPwa,
}) => {
  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="حول التطبيق">
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            <Info size={18} />
            حول تطبيق قِرْطَاس
          </h2>
          <button className="icon-btn" onClick={onClose} aria-label="إغلاق">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="about-credit-box">
            <div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 2 }}>
                الإشراف والإعداد
              </div>
              <strong>إعداد: أ/ محمد أيمن</strong>
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 600 }}>
              الإصدار الكامل 2.6.0 (واجهة مبسطة، مفضلات، 6 وضعيات قراءة مريحة، شريط تكبير سفلي)
            </div>
          </div>

          <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.75, color: 'var(--text-secondary)' }}>
            تطبيق عربي مجاني لقراءة وكتابة وتحرير وتحويل وتنظيم ملفات PDF، يعمل بالكامل داخل جهازك
            على الكمبيوتر والتابلت والموبايل، بدون اشتراكات أو إعلانات أو علامات مائية مفروضة.
          </p>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: 10,
            }}
          >
            <div
              style={{
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                borderRadius: 12,
                padding: 12,
                fontSize: 12.5,
                lineHeight: 1.6,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, marginBottom: 4 }}>
                <ShieldCheck size={15} color="var(--accent)" />
                خصوصية محلية 100%
              </div>
              كل عمليات القراءة والكتابة والضغط والتحويل والتشفير والحجب تتم داخل جهازك فقط ولا يتم رفع أي ملف لأي خادم.
            </div>

            <div
              style={{
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                borderRadius: 12,
                padding: 12,
                fontSize: 12.5,
                lineHeight: 1.6,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, marginBottom: 4 }}>
                <WifiOff size={15} color="var(--accent)" />
                يعمل دون إنترنت (PWA)
              </div>
              التطبيق قابل للتثبيت والعمل دون اتصال، مع حفظ تلقائي للملفات والتعديلات والتوقيعات محليًا في IndexedDB.
              (تحميل حزم لغات OCR عبر Tesseract.js يحتاج إنترنت أول مرة فقط).
            </div>
          </div>

          <div>
            <div className="field-label">جميع المراحل المنفّذة</div>
            <ul className="roadmap-list">
              {ROADMAP.map((item) => (
                <li key={item.label}>
                  <span>{item.label}</span>
                  <span className="badge badge-done">متاح الآن</span>
                </li>
              ))}
            </ul>
          </div>

          <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.7 }}>
            <strong>المكتبات مفتوحة المصدر:</strong>{' '}
            PDF.js (Apache-2.0)، pdf-lib (MIT)، @pdfsmaller/pdf-encrypt-lite (MIT)،
            Tesseract.js (Apache-2.0)، docx (MIT)، PptxGenJS (MIT)، SheetJS xlsx (Apache-2.0)،
            mammoth (BSD-2)، JSZip (MIT)، React (MIT)، Lucide Icons (ISC)، idb-keyval (Apache-2.0)،
            وخطوط IBM Plex Sans Arabic / Amiri / Cairo / Tajawal (OFL-1.1).
          </div>
        </div>

        <div className="modal-footer">
          {canInstallPwa && (
            <button className="btn btn-soft" onClick={onInstallPwa}>
              <Download size={16} />
              تثبيت التطبيق على الجهاز
            </button>
          )}
          <button className="btn btn-primary" onClick={onClose}>
            حسنًا
          </button>
        </div>
      </div>
    </div>
  );
};
