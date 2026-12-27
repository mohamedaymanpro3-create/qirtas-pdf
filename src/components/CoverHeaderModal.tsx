import React, { useRef, useState } from 'react';
import { X, BookMarked, Type, Upload, Loader2 } from 'lucide-react';
import type { CoverConfig, HeaderFooterConfig } from '../types';

interface CoverHeaderModalProps {
  initialTab?: 'cover' | 'header';
  docName: string;
  onClose: () => void;
  onApplyCover: (cover: CoverConfig) => Promise<void>;
  onApplyHeaderFooter: (cfg: HeaderFooterConfig) => Promise<void>;
}

export const CoverHeaderModal: React.FC<CoverHeaderModalProps> = ({
  initialTab = 'cover',
  docName,
  onClose,
  onApplyCover,
  onApplyHeaderFooter,
}) => {
  const [tab, setTab] = useState<'cover' | 'header'>(initialTab);
  const [busy, setBusy] = useState(false);
  const imgRef = useRef<HTMLInputElement>(null);

  const [cover, setCover] = useState<CoverConfig>({
    mode: 'styled',
    action: 'prepend',
    title: docName.replace(/\.pdf$/i, ''),
    subtitle: 'وثيقة معدّة ومنسّقة عبر قِرْطَاس',
    author: 'إعداد: أ/ محمد أيمن',
    bgColor: '#0f2925',
    accentColor: '#2db8a2',
    textColor: '#ffffff',
  });

  const [hf, setHf] = useState<HeaderFooterConfig>({
    headerRight: '',
    headerCenter: '',
    headerLeft: '',
    footerRight: '',
    footerCenter: '',
    footerLeft: '',
    pageNumberFormat: 'arabic-of-total',
    pageNumberPosition: 'footer-center',
    fontSize: 10,
    color: '#475569',
    startNumber: 1,
    skipFirstPage: false,
  });

  const submit = async () => {
    setBusy(true);
    try {
      if (tab === 'cover') {
        await onApplyCover(cover);
      } else {
        await onApplyHeaderFooter(hf);
      }
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="الغلاف والرأس والتذييل">
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            {tab === 'cover' ? <BookMarked size={18} /> : <Type size={18} />}
            {tab === 'cover' ? 'تغيير أو إضافة الغلاف' : 'الرأس والتذييل وترقيم الصفحات'}
          </h2>
          <button className="icon-btn" onClick={onClose} aria-label="إغلاق">
            <X size={18} />
          </button>
        </div>

        <div style={{ padding: '10px 20px 0' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <button
              className={`seg-btn ${tab === 'cover' ? 'active' : ''}`}
              onClick={() => setTab('cover')}
              style={{ flexDirection: 'row', justifyContent: 'center' }}
            >
              <BookMarked size={15} />
              الغلاف
            </button>
            <button
              className={`seg-btn ${tab === 'header' ? 'active' : ''}`}
              onClick={() => setTab('header')}
              style={{ flexDirection: 'row', justifyContent: 'center' }}
            >
              <Type size={15} />
              رأس وتذييل وترقيم
            </button>
          </div>
        </div>

        <div className="modal-body">
          {tab === 'cover' ? (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <button
                  className={`btn btn-sm ${cover.action === 'prepend' ? 'btn-soft' : 'btn-secondary'}`}
                  onClick={() => setCover({ ...cover, action: 'prepend' })}
                >
                  إضافة كغلاف جديد (ص 1)
                </button>
                <button
                  className={`btn btn-sm ${cover.action === 'replace-first' ? 'btn-soft' : 'btn-secondary'}`}
                  onClick={() => setCover({ ...cover, action: 'replace-first' })}
                >
                  استبدال الصفحة الأولى
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <button
                  className={`btn btn-sm ${cover.mode === 'styled' ? 'btn-soft' : 'btn-secondary'}`}
                  onClick={() => setCover({ ...cover, mode: 'styled' })}
                >
                  غلاف مصمم عربي
                </button>
                <button
                  className={`btn btn-sm ${cover.mode === 'image' ? 'btn-soft' : 'btn-secondary'}`}
                  onClick={() => setCover({ ...cover, mode: 'image' })}
                >
                  صورة غلاف من الجهاز
                </button>
              </div>

              {cover.mode === 'styled' ? (
                <>
                  <div>
                    <label className="field-label">العنوان الرئيسي</label>
                    <input
                      className="input"
                      value={cover.title}
                      onChange={(e) => setCover({ ...cover, title: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="field-label">العنوان الفرعي</label>
                    <input
                      className="input"
                      value={cover.subtitle}
                      onChange={(e) => setCover({ ...cover, subtitle: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="field-label">اسم المؤلف / المُعدّ</label>
                    <input
                      className="input"
                      value={cover.author}
                      onChange={(e) => setCover({ ...cover, author: e.target.value })}
                    />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
                    <label style={{ fontSize: 12 }}>
                      الخلفية
                      <input type="color" value={cover.bgColor} onChange={(e) => setCover({ ...cover, bgColor: e.target.value })} style={{ width: '100%', height: 34, marginTop: 4, border: 'none', borderRadius: 6 }} />
                    </label>
                    <label style={{ fontSize: 12 }}>
                      اللون المميز
                      <input type="color" value={cover.accentColor} onChange={(e) => setCover({ ...cover, accentColor: e.target.value })} style={{ width: '100%', height: 34, marginTop: 4, border: 'none', borderRadius: 6 }} />
                    </label>
                    <label style={{ fontSize: 12 }}>
                      لون النص
                      <input type="color" value={cover.textColor} onChange={(e) => setCover({ ...cover, textColor: e.target.value })} style={{ width: '100%', height: 34, marginTop: 4, border: 'none', borderRadius: 6 }} />
                    </label>
                  </div>
                </>
              ) : (
                <div style={{ textAlign: 'center', padding: 16, border: '1.5px dashed var(--border-strong)', borderRadius: 12 }}>
                  {cover.imageDataUrl && (
                    <img src={cover.imageDataUrl} alt="غلاف" style={{ maxHeight: 160, borderRadius: 8, marginBottom: 10 }} />
                  )}
                  <div>
                    <button className="btn btn-soft btn-sm" onClick={() => imgRef.current?.click()}>
                      <Upload size={15} />
                      {cover.imageDataUrl ? 'تغيير الصورة' : 'اختر صورة الغلاف'}
                    </button>
                  </div>
                  <input
                    ref={imgRef}
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const reader = new FileReader();
                      reader.onload = () => setCover({ ...cover, imageDataUrl: String(reader.result) });
                      reader.readAsDataURL(f);
                    }}
                  />
                </div>
              )}
            </>
          ) : (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                <div>
                  <label className="field-label">رأس (يمين)</label>
                  <input className="input" value={hf.headerRight} onChange={(e) => setHf({ ...hf, headerRight: e.target.value })} placeholder="اختياري" />
                </div>
                <div>
                  <label className="field-label">رأس (وسط)</label>
                  <input className="input" value={hf.headerCenter} onChange={(e) => setHf({ ...hf, headerCenter: e.target.value })} placeholder="عنوان المستند" />
                </div>
                <div>
                  <label className="field-label">رأس (يسار)</label>
                  <input className="input" value={hf.headerLeft} onChange={(e) => setHf({ ...hf, headerLeft: e.target.value })} placeholder="التاريخ" />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                <div>
                  <label className="field-label">تذييل (يمين)</label>
                  <input className="input" value={hf.footerRight} onChange={(e) => setHf({ ...hf, footerRight: e.target.value })} placeholder="إعداد: ..." />
                </div>
                <div>
                  <label className="field-label">تذييل (وسط)</label>
                  <input className="input" value={hf.footerCenter} onChange={(e) => setHf({ ...hf, footerCenter: e.target.value })} placeholder="اختياري" />
                </div>
                <div>
                  <label className="field-label">تذييل (يسار)</label>
                  <input className="input" value={hf.footerLeft} onChange={(e) => setHf({ ...hf, footerLeft: e.target.value })} placeholder="اختياري" />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label className="field-label">تنسيق الترقيم</label>
                  <select className="input" value={hf.pageNumberFormat} onChange={(e) => setHf({ ...hf, pageNumberFormat: e.target.value as HeaderFooterConfig['pageNumberFormat'] })}>
                    <option value="arabic-of-total">عربي (١ / ٤)</option>
                    <option value="arabic">عربي (١، ٢، ٣)</option>
                    <option value="western-of-total">إنجليزي (1 / 4)</option>
                    <option value="western">إنجليزي (1, 2, 3)</option>
                    <option value="none">بدون ترقيم</option>
                  </select>
                </div>
                <div>
                  <label className="field-label">موضع الترقيم</label>
                  <select className="input" value={hf.pageNumberPosition} onChange={(e) => setHf({ ...hf, pageNumberPosition: e.target.value as HeaderFooterConfig['pageNumberPosition'] })}>
                    <option value="footer-center">أسفل الوسط</option>
                    <option value="footer-right">أسفل اليمين</option>
                    <option value="footer-left">أسفل اليسار</option>
                    <option value="header-center">أعلى الوسط</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10, alignItems: 'end' }}>
                <div>
                  <label className="field-label">حجم الخط</label>
                  <input type="number" min={7} max={24} className="input" value={hf.fontSize} onChange={(e) => setHf({ ...hf, fontSize: Number(e.target.value) || 10 })} />
                </div>
                <div>
                  <label className="field-label">بدء الترقيم من</label>
                  <input type="number" min={1} max={9999} className="input" value={hf.startNumber} onChange={(e) => setHf({ ...hf, startNumber: Number(e.target.value) || 1 })} />
                </div>
                <div>
                  <label className="field-label">اللون</label>
                  <input type="color" value={hf.color} onChange={(e) => setHf({ ...hf, color: e.target.value })} style={{ width: '100%', height: 38, border: 'none', borderRadius: 8 }} />
                </div>
              </div>

              <label className="search-toggle-row">
                <input type="checkbox" checked={hf.skipFirstPage} onChange={(e) => setHf({ ...hf, skipFirstPage: e.target.checked })} />
                تخطّي الصفحة الأولى (الغلاف)
              </label>
            </>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose} disabled={busy}>
            إلغاء
          </button>
          <button
            className="btn btn-primary"
            disabled={busy || (tab === 'cover' && cover.mode === 'image' && !cover.imageDataUrl)}
            onClick={submit}
          >
            {busy && <Loader2 size={15} className="spin" />}
            {tab === 'cover' ? 'تطبيق الغلاف' : 'تطبيق على جميع الصفحات'}
          </button>
        </div>
      </div>
    </div>
  );
};
