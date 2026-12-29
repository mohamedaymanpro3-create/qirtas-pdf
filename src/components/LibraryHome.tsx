import React, { useMemo, useRef, useState } from 'react';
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
  Search,
  ChevronDown,
  ChevronUp,
  Plus,
  Camera,
  Link2,
  Star,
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
  onOpenSmartPicker: () => Promise<boolean>;
  onOpenStoredDoc: (doc: StoredDocumentMeta) => void;
  onDeleteStoredDoc: (id: string) => void;
  onRenameStoredDoc: (id: string, name: string) => void;
  onToggleFavorite: (id: string) => void;
  onOpenMerge: () => void;
  onOpenConvert: () => void;
  onOpenScanner: () => void;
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
  onOpenSmartPicker,
  onOpenStoredDoc,
  onDeleteStoredDoc,
  onRenameStoredDoc,
  onToggleFavorite,
  onOpenMerge,
  onOpenConvert,
  onOpenScanner,
  onOpenNewNotebook,
  onOpenAbout,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [query, setQuery] = useState('');
  const [docFilter, setDocFilter] = useState<'all' | 'favorites'>('all');
  const [showTools, setShowTools] = useState(false);

  const favCount = useMemo(() => docs.filter((d) => d.isFavorite).length, [docs]);

  const filteredDocs = useMemo(() => {
    const base = docFilter === 'favorites' ? docs.filter((d) => d.isFavorite) : docs;
    const q = query.trim().toLowerCase();
    if (!q) return base;
    return base.filter((d) => d.name.toLowerCase().includes(q));
  }, [docs, docFilter, query]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file && (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'))) {
      onOpenFile(file);
    }
  };

  const handlePickPdf = async () => {
    const handled = await onOpenSmartPicker();
    if (!handled) {
      fileInputRef.current?.click();
    }
  };

  return (
    <div
      className={`home-shell ${dragOver ? 'dragover-page' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
    >
      <header className="home-header">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <BookOpen size={20} strokeWidth={2.2} />
          </div>
          <div className="brand-text">
            <h1>قِرْطَاس</h1>
            <span>ملفات PDF المحلية</span>
          </div>
        </div>

        <div className="home-header-actions">
          <button
            className="btn btn-primary btn-sm"
            onClick={handlePickPdf}
          >
            <FileUp size={15} />
            فتح / ربط PDF
          </button>
          <button
            className="btn btn-soft btn-sm"
            onClick={onOpenScanner}
            title="الماسح الضوئي بالكاميرا والصور"
          >
            <Camera size={15} />
            <span className="hide-sm">مسح ضوئي</span>
          </button>
          {canInstallPwa && (
            <button className="btn btn-soft btn-sm hide-sm" onClick={onInstallPwa}>
              <Download size={15} />
              تثبيت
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
          <button className="icon-btn" onClick={onOpenAbout} title="حول التطبيق" aria-label="حول التطبيق">
            <Info size={18} />
          </button>
        </div>
      </header>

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

      <main className="home-main home-main-compact">
        {/* القسم الرئيسي الأول: الملفات المفتوحة والمحفوظة محليًا فورًا */}
        <section>
          <div className="section-heading" style={{ flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <button
                className={`btn btn-sm ${docFilter === 'all' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setDocFilter('all')}
              >
                ملفاتي ({docs.length})
              </button>
              <button
                className={`btn btn-sm ${docFilter === 'favorites' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setDocFilter('favorites')}
              >
                <Star size={14} fill={docFilter === 'favorites' ? 'currentColor' : 'var(--amber)'} color={docFilter === 'favorites' ? 'currentColor' : 'var(--amber)'} />
                المفضلة ({favCount})
              </button>
            </div>

            {docs.length > 0 && (
              <div style={{ position: 'relative', minWidth: 200, flex: '0 1 280px' }}>
                <Search
                  size={15}
                  style={{
                    position: 'absolute',
                    right: 10,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--text-muted)',
                    pointerEvents: 'none',
                  }}
                />
                <input
                  className="input"
                  style={{ height: 34, paddingRight: 32, fontSize: 13 }}
                  placeholder="ابحث في ملفاتك…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
            )}
          </div>

          {filteredDocs.length === 0 ? (
            <div className="drop-hero" style={{ padding: '28px 18px' }}>
              <div className="drop-hero-icon" style={{ width: 48, height: 48, marginBottom: 10 }}>
                <FileUp size={24} strokeWidth={1.8} />
              </div>
              <h2 style={{ fontSize: 19, marginBottom: 6 }}>
                {docFilter === 'favorites'
                  ? 'لا توجد ملفات في المفضلة بعد'
                  : docs.length === 0
                    ? 'افتح أول ملف PDF الآن'
                    : 'لا توجد ملفات مطابقة'}
              </h2>
              <p style={{ fontSize: 13.5, marginBottom: 16 }}>
                {docFilter === 'favorites'
                  ? 'اضغط على أيقونة النجمة ⭐ بجانب أي كتاب لإضافته إلى المفضلة.'
                  : docs.length === 0
                    ? 'اضغط فتح / ربط PDF أو اسحب الملف إلى هنا ليظل محفوظًا في مكتبتك.'
                    : 'جرّب البحث باسم مختلف.'}
              </p>
              {docFilter !== 'favorites' && (
                <button
                  className="btn btn-primary btn-lg"
                  onClick={handlePickPdf}
                >
                  <FileUp size={18} />
                  فتح / ربط ملف PDF من الجهاز
                </button>
              )}
            </div>
          ) : (
            <div className="docs-grid">
              {filteredDocs.map((doc) => (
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
                      {(doc.linkKind === 'handle' || doc.linkKind === 'android-uri') && (
                        <div style={{ marginTop: 4, display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 10.5, color: 'var(--accent)', fontWeight: 700 }}>
                          <Link2 size={11} /> مرتبط بالجهاز (بدون استنساخ)
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="doc-card-actions">
                    <button
                      className="btn btn-soft btn-sm"
                      onClick={() => onOpenStoredDoc(doc)}
                    >
                      متابعة (ص {doc.lastPage})
                    </button>

                    <div style={{ display: 'flex', gap: 2 }}>
                      <button
                        className="icon-btn"
                        style={{ width: 30, height: 30 }}
                        title={doc.isFavorite ? 'إزالة من المفضلة' : 'إضافة للمفضلة'}
                        aria-label="المفضلة"
                        onClick={() => onToggleFavorite(doc.id)}
                      >
                        <Star
                          size={15}
                          fill={doc.isFavorite ? 'var(--amber)' : 'none'}
                          color={doc.isFavorite ? 'var(--amber)' : 'currentColor'}
                        />
                      </button>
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

        {/* شريط أدوات فرعي قابل للطي (دمج، تحويل، دفاتر جديدة) */}
        <section className="tools-drawer-section">
          <button
            className="tools-drawer-toggle"
            onClick={() => setShowTools((v) => !v)}
            aria-expanded={showTools}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 13.5 }}>
              أدوات إضافية (دمج، تحويل، دفاتر جديدة)
            </span>
            {showTools ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
          </button>

          {showTools && (
            <div className="tools-drawer-body">
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button className="btn btn-secondary btn-sm" onClick={onOpenScanner}>
                  <Camera size={15} />
                  الماسح الضوئي (كاميرا ← PDF)
                </button>
                <button className="btn btn-secondary btn-sm" onClick={onOpenMerge}>
                  <Layers size={15} />
                  دمج عدة ملفات PDF
                </button>
                <button className="btn btn-secondary btn-sm" onClick={onOpenConvert}>
                  <ArrowLeftRight size={15} />
                  تحويل (Word / صور / نص / HTML)
                </button>
              </div>

              <div className="quick-notebooks">
                <button className="notebook-card" onClick={() => onOpenNewNotebook('blank')}>
                  <span className="paper-swatch" />
                  <div>
                    <strong>دفتر فارغ</strong>
                    <span>للرسم والملاحظات الحرة</span>
                  </div>
                </button>
                <button className="notebook-card" onClick={() => onOpenNewNotebook('lined')}>
                  <span className="paper-swatch lined" />
                  <div>
                    <strong>دفتر مسطّر</strong>
                    <span>بهامش عربي أيمن</span>
                  </div>
                </button>
                <button className="notebook-card" onClick={() => onOpenNewNotebook('grid')}>
                  <span className="paper-swatch grid" />
                  <div>
                    <strong>دفتر مربعات</strong>
                    <span>للرياضيات والجداول</span>
                  </div>
                </button>
              </div>
            </div>
          )}
        </section>

        <div className="privacy-line" style={{ alignSelf: 'center' }}>
          <ShieldCheck size={14} />
          معالجة محلية 100% داخل جهازك — ربط ملفاتك دون استنساخ المساحة
        </div>

        <footer
          style={{
            marginTop: 4,
            paddingTop: 14,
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
          <span>قِرْطَاس v2.6.1 — يعمل محليًا 100% بدون إنترنت</span>
          <span>إعداد: أ/ محمد أيمن</span>
        </footer>
      </main>

      {/* زر عائم سريع على الموبايل لفتح PDF بيد واحدة */}
      <button
        className="mobile-fab"
        onClick={handlePickPdf}
        title="فتح / ربط ملف PDF"
        aria-label="فتح / ربط ملف PDF"
      >
        <Plus size={24} />
      </button>
    </div>
  );
};
