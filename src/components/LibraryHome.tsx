import React, { useRef, useState } from 'react';
import {
  FileUp,
  Layers,
  ShieldCheck,
  Moon,
  Sun,
  Info,
  FileText,
  Trash2,
  Pencil,
  Download,
  BookOpen,
  ArrowLeftRight,
} from 'lucide-react';
import type { PageTemplateType, StoredDocumentMeta, ThemeMode } from '../types';
import { formatBytes, formatRelativeDate } from '../utils/arabicSearch';

interface LibraryHomeProps {
  docs: StoredDocumentMeta[];
  theme: ThemeMode;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
  onToggleTheme: () => void;
  onOpenFile: (file: File) => void;
  onOpenStoredDoc: (doc: StoredDocumentMeta) => void;
  onDeleteStoredDoc: (id: string) => void;
  onRenameStoredDoc: (id: string, name: string) => void;
  onOpenMerge: () => void;
  onOpenConvert: () => void;
  onOpenNewNotebook: (template: PageTemplateType) => void;
  onOpenAbout: () => void;
}

export const LibraryHome: React.FC<LibraryHomeProps> = ({
  docs,
  theme,
  canInstallPwa,
  onInstallPwa,
  onToggleTheme,
  onOpenFile,
  onOpenStoredDoc,
  onDeleteStoredDoc,
  onRenameStoredDoc,
  onOpenMerge,
  onOpenConvert,
  onOpenNewNotebook,
  onOpenAbout,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file && (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'))) {
      onOpenFile(file);
    }
  };

  return (
    <div className="home-shell">
      <header className="home-header">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <BookOpen size={20} strokeWidth={2.2} />
          </div>
          <div className="brand-text">
            <h1>قِرْطَاس</h1>
            <span>قارئ ومنظّم PDF العربي</span>
          </div>
        </div>

        <div className="home-header-actions">
          {canInstallPwa && (
            <button className="btn btn-soft btn-sm" onClick={onInstallPwa}>
              <Download size={15} />
              <span className="hide-sm">تثبيت</span>
            </button>
          )}
          <button
            className="icon-btn"
            onClick={onToggleTheme}
            title={theme === 'dark' ? 'الوضع الفاتح' : 'الوضع الليلي'}
            aria-label={theme === 'dark' ? 'تفعيل الوضع الفاتح' : 'تفعيل الوضع الليلي'}
          >
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <button className="btn btn-ghost btn-sm" onClick={onOpenAbout}>
            <Info size={16} />
            <span className="hide-sm">حول التطبيق</span>
          </button>
        </div>
      </header>

      <main className="home-main">
        <section
          className={`drop-hero ${dragOver ? 'dragover' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
        >
          <div className="drop-hero-icon">
            <FileUp size={28} strokeWidth={1.8} />
          </div>
          <h2>افتح ملف PDF واقرأ واكتب وحوّل بحرية كاملة</h2>
          <p>
            قراءة، بحث عربي ذكي، كتابة وخط عربي مشطوف، سبورة جانبية، تعديل وطبقات، ضغط بثلاثة مستويات،
            تحويل من وإلى Word/PowerPoint/Excel/صور/نص/HTML، وOCR وحماية وحجب نهائي وقراءة صوتية.
          </p>

          <div className="hero-actions">
            <button className="btn btn-primary btn-lg" onClick={() => fileInputRef.current?.click()}>
              <FileUp size={18} />
              فتح ملف PDF من الجهاز
            </button>
            <button className="btn btn-secondary btn-lg" onClick={onOpenMerge}>
              <Layers size={18} />
              دمج عدة ملفات
            </button>
            <button className="btn btn-secondary btn-lg" onClick={onOpenConvert}>
              <ArrowLeftRight size={18} />
              تحويل الملفات
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,.pdf"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onOpenFile(f);
                if (fileInputRef.current) fileInputRef.current.value = '';
              }}
            />
          </div>

          <div className="privacy-line">
            <ShieldCheck size={15} />
            المعالجة داخل جهازك 100% — بلا رفع للملفات، بلا إعلانات، وبلا علامة مائية
          </div>
        </section>

        <section>
          <div className="section-heading">
            <h3>إنشاء دفتر جديد</h3>
          </div>
          <div className="quick-notebooks">
            <button className="notebook-card" onClick={() => onOpenNewNotebook('blank')}>
              <span className="paper-swatch" />
              <div>
                <strong>صفحات فارغة</strong>
                <span>مناسبة للرسومات والملاحظات الحرة</span>
              </div>
            </button>
            <button className="notebook-card" onClick={() => onOpenNewNotebook('lined')}>
              <span className="paper-swatch lined" />
              <div>
                <strong>صفحات مسطّرة</strong>
                <span>بهامش عربي أيمن للكتابة والتلخيص</span>
              </div>
            </button>
            <button className="notebook-card" onClick={() => onOpenNewNotebook('grid')}>
              <span className="paper-swatch grid" />
              <div>
                <strong>صفحات مربعات</strong>
                <span>مثالية للرياضيات والجداول والهندسة</span>
              </div>
            </button>
          </div>
        </section>

        <section>
          <div className="section-heading">
            <h3>الملفات المحفوظة محليًا ({docs.length})</h3>
          </div>

          {docs.length === 0 ? (
            <div className="empty-recent">
              لا توجد ملفات محفوظة على هذا الجهاز بعد. افتح أول ملف PDF أو أنشئ دفترًا جديدًا ليُحفظ تلقائيًا هنا.
            </div>
          ) : (
            <div className="docs-grid">
              {docs.map((doc) => (
                <article className="doc-card" key={doc.id}>
                  <div className="doc-card-top" onClick={() => onOpenStoredDoc(doc)}>
                    <div className="doc-icon">
                      <FileText size={22} />
                    </div>
                    <div className="doc-info">
                      <strong title={doc.name}>{doc.name}</strong>
                      <div className="doc-meta">
                        <span>{doc.pageCount} صفحة</span>
                        <span>•</span>
                        <span>{formatBytes(doc.sizeBytes)}</span>
                        <span>•</span>
                        <span>{formatRelativeDate(doc.updatedAt)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="doc-card-actions">
                    <button
                      className="btn btn-soft btn-sm"
                      onClick={() => onOpenStoredDoc(doc)}
                    >
                      متابعة من ص {doc.lastPage}
                    </button>

                    <div style={{ display: 'flex', gap: 2 }}>
                      <button
                        className="icon-btn"
                        style={{ width: 30, height: 30 }}
                        title="إعادة التسمية"
                        aria-label="إعادة التسمية"
                        onClick={() => {
                          const next = window.prompt('اسم الملف الجديد:', doc.name);
                          if (next && next.trim()) {
                            onRenameStoredDoc(doc.id, next.trim());
                          }
                        }}
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        className="icon-btn"
                        style={{ width: 30, height: 30, color: 'var(--danger)' }}
                        title="حذف من الجهاز"
                        aria-label="حذف من الجهاز"
                        onClick={() => {
                          if (window.confirm(`هل تريد حذف «${doc.name}» من الذاكرة المحلية؟`)) {
                            onDeleteStoredDoc(doc.id);
                          }
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <footer
          style={{
            marginTop: 8,
            paddingTop: 18,
            borderTop: '1px solid var(--border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 8,
            fontSize: 12.5,
            color: 'var(--text-secondary)',
          }}
        >
          <span>قِرْطَاس v2.2.0 — يعمل محليًا 100% بدون إنترنت</span>
          <span>إعداد: أ/ محمد أيمن</span>
        </footer>
      </main>
    </div>
  );
};
