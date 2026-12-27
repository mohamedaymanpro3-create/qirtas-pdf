import React, { useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  X,
  ArrowLeftRight,
  Upload,
  Loader2,
  Download,
  FileText,
  Image as ImageIcon,
  FileCode2,
  Presentation,
  Table2,
  FileType2,
} from 'lucide-react';
import {
  imagesToPdfBytes,
  pdfToDocxBlob,
  pdfToHtmlBlob,
  pdfToImagesZip,
  pdfToPptxBlob,
  pdfToTextBlob,
  pdfToXlsxBlob,
  textToPdfBytes,
  triggerBlobDownload,
  wordToPdfBytes,
} from '../utils/pdfConversion';
import { formatBytes } from '../utils/arabicSearch';

type ConvertMode = 'from-pdf' | 'to-pdf';
type PdfTarget = 'docx' | 'pptx' | 'xlsx' | 'images' | 'txt' | 'html';
type ToPdfSource = 'images' | 'text' | 'word';

interface ConvertModalProps {
  currentDoc?: { name: string; bytes: Uint8Array };
  onClose: () => void;
  onOpenGeneratedPdf: (name: string, bytes: Uint8Array) => Promise<void>;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

export const ConvertModal: React.FC<ConvertModalProps> = ({
  currentDoc,
  onClose,
  onOpenGeneratedPdf,
  onSuccess,
  onError,
}) => {
  const [mode, setMode] = useState<ConvertMode>(currentDoc ? 'from-pdf' : 'to-pdf');
  const [target, setTarget] = useState<PdfTarget>('docx');
  const [imgFormat, setImgFormat] = useState<'png' | 'jpeg' | 'webp'>('png');
  const [imgDpi, setImgDpi] = useState(150);
  const [htmlIncludeImages, setHtmlIncludeImages] = useState(true);

  const [sourceType, setSourceType] = useState<ToPdfSource>('images');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [batchPdfFiles, setBatchPdfFiles] = useState<File[]>([]);
  const [plainText, setPlainText] = useState('');
  const [textTitle, setTextTitle] = useState('مستند نصي جديد');

  const [busy, setBusy] = useState(false);
  const [statusText, setStatusText] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const batchPdfRef = useRef<HTMLInputElement>(null);

  const runFromPdf = async () => {
    const jobs: Array<{ name: string; bytes: Uint8Array }> = [];
    if (batchPdfFiles.length > 0) {
      for (const f of batchPdfFiles) {
        jobs.push({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
      }
    } else if (currentDoc) {
      jobs.push(currentDoc);
    } else {
      onError('اختر ملف PDF واحدًا أو أكثر للتحويل.');
      return;
    }

    setBusy(true);
    try {
      const convertSingle = async (job: { name: string; bytes: Uint8Array }) => {
        const base = job.name.replace(/\.pdf$/i, '');
        if (target === 'docx') {
          return { blob: await pdfToDocxBlob(job.bytes, base), filename: `${base}.docx` };
        }
        if (target === 'pptx') {
          return { blob: await pdfToPptxBlob(job.bytes, base), filename: `${base}.pptx` };
        }
        if (target === 'xlsx') {
          return { blob: await pdfToXlsxBlob(job.bytes), filename: `${base}.xlsx` };
        }
        if (target === 'images') {
          return {
            blob: await pdfToImagesZip(job.bytes, base, imgFormat, imgDpi),
            filename: `${base}-images.zip`,
          };
        }
        if (target === 'txt') {
          return { blob: await pdfToTextBlob(job.bytes), filename: `${base}.txt` };
        }
        return {
          blob: await pdfToHtmlBlob(job.bytes, base, htmlIncludeImages),
          filename: `${base}.html`,
        };
      };

      if (jobs.length === 1) {
        setStatusText(`جارٍ تحويل ${jobs[0].name}…`);
        const out = await convertSingle(jobs[0]);
        triggerBlobDownload(out.blob, out.filename);
        onSuccess(`تم تحويل وتنزيل «${out.filename}» محليًا.`);
      } else {
        const bundle = new JSZip();
        for (let i = 0; i < jobs.length; i++) {
          setStatusText(`جارٍ تحويل ملف ${i + 1} من ${jobs.length}: ${jobs[i].name}`);
          const out = await convertSingle(jobs[i]);
          bundle.file(out.filename, out.blob);
        }
        const zipBlob = await bundle.generateAsync({ type: 'blob' });
        triggerBlobDownload(zipBlob, `تحويل-دفعة-${jobs.length}-ملفات.zip`);
        onSuccess(`تم تحويل ${jobs.length} ملفات دفعة واحدة وحزمها في ملف ZIP.`);
      }
      onClose();
    } catch {
      onError('تعذّر إتمام التحويل. تأكد أن الملفات غير محمية بكلمة مرور.');
    } finally {
      setBusy(false);
      setStatusText('');
    }
  };

  const runToPdf = async () => {
    setBusy(true);
    try {
      if (sourceType === 'images') {
        if (selectedFiles.length === 0) {
          onError('اختر صورة واحدة على الأقل.');
          return;
        }
        setStatusText(`جارٍ دمج ${selectedFiles.length} صور في ملف PDF…`);
        const bytes = await imagesToPdfBytes(selectedFiles);
        const name = 'صور-إلى-PDF.pdf';
        await onOpenGeneratedPdf(name, bytes);
        onSuccess(`تم إنشاء «${name}» من الصور.`);
      } else if (sourceType === 'text') {
        if (!plainText.trim()) {
          onError('اكتب أو الصق النص المراد تحويله.');
          return;
        }
        setStatusText('جارٍ إنشاء ملف PDF عربي من النص…');
        const bytes = await textToPdfBytes(plainText, textTitle);
        const name = `${textTitle.trim() || 'نص'}.pdf`;
        await onOpenGeneratedPdf(name, bytes);
        onSuccess(`تم تحويل النص إلى «${name}».`);
      } else {
        if (selectedFiles.length === 0) {
          onError('اختر ملف Word (.docx) واحدًا أو أكثر.');
          return;
        }
        if (selectedFiles.length === 1) {
          setStatusText(`جارٍ تحويل ${selectedFiles[0].name}…`);
          const bytes = await wordToPdfBytes(selectedFiles[0]);
          const name = `${selectedFiles[0].name.replace(/\.(docx|doc)$/i, '')}.pdf`;
          await onOpenGeneratedPdf(name, bytes);
          onSuccess(`تم تحويل ملف Word إلى «${name}».`);
        } else {
          const zip = new JSZip();
          for (let i = 0; i < selectedFiles.length; i++) {
            setStatusText(`جارٍ تحويل ${i + 1} من ${selectedFiles.length}: ${selectedFiles[i].name}`);
            const bytes = await wordToPdfBytes(selectedFiles[i]);
            zip.file(`${selectedFiles[i].name.replace(/\.(docx|doc)$/i, '')}.pdf`, bytes);
          }
          const zipBlob = await zip.generateAsync({ type: 'blob' });
          triggerBlobDownload(zipBlob, `word-to-pdf-${selectedFiles.length}.zip`);
          onSuccess(`تم تحويل ${selectedFiles.length} ملفات Word دفعة واحدة.`);
        }
      }
      onClose();
    } catch {
      onError('حدث خطأ أثناء التحويل إلى PDF. ملفات Word المدعومة هي .docx الحديثة.');
    } finally {
      setBusy(false);
      setStatusText('');
    }
  };

  const targetButtons: Array<{ id: PdfTarget; label: string; icon: React.ReactNode }> = [
    { id: 'docx', label: 'Word (.docx)', icon: <FileText size={16} /> },
    { id: 'pptx', label: 'PowerPoint', icon: <Presentation size={16} /> },
    { id: 'xlsx', label: 'Excel (.xlsx)', icon: <Table2 size={16} /> },
    { id: 'images', label: 'صور (ZIP)', icon: <ImageIcon size={16} /> },
    { id: 'txt', label: 'نص (.txt)', icon: <FileType2 size={16} /> },
    { id: 'html', label: 'HTML', icon: <FileCode2 size={16} /> },
  ];

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="تحويل الملفات">
      <div className="modal-card wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            <ArrowLeftRight size={18} />
            مركز التحويل المحلي (فردي ودفعة واحدة)
          </h2>
          <button className="icon-btn" onClick={onClose} aria-label="إغلاق">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <button
              className={`seg-btn ${mode === 'from-pdf' ? 'active' : ''}`}
              onClick={() => setMode('from-pdf')}
              style={{ flexDirection: 'row', justifyContent: 'center' }}
            >
              من PDF إلى صيغة أخرى
            </button>
            <button
              className={`seg-btn ${mode === 'to-pdf' ? 'active' : ''}`}
              onClick={() => setMode('to-pdf')}
              style={{ flexDirection: 'row', justifyContent: 'center' }}
            >
              من صور / نص / Word إلى PDF
            </button>
          </div>

          {mode === 'from-pdf' ? (
            <>
              <div>
                <div className="field-label">اختر صيغة الإخراج</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(125px, 1fr))', gap: 8 }}>
                  {targetButtons.map((b) => (
                    <button
                      key={b.id}
                      className={`seg-btn ${target === b.id ? 'active' : ''}`}
                      onClick={() => setTarget(b.id)}
                    >
                      {b.icon}
                      {b.label}
                    </button>
                  ))}
                </div>
              </div>

              {target === 'images' && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div>
                    <label className="field-label">صيغة الصور</label>
                    <select className="input" value={imgFormat} onChange={(e) => setImgFormat(e.target.value as 'png' | 'jpeg' | 'webp')}>
                      <option value="png">PNG (دقة عالية)</option>
                      <option value="jpeg">JPEG (حجم أصغر)</option>
                      <option value="webp">WebP (حديث)</option>
                    </select>
                  </div>
                  <div>
                    <label className="field-label">الدقة (DPI)</label>
                    <select className="input" value={imgDpi} onChange={(e) => setImgDpi(Number(e.target.value))}>
                      <option value={96}>96 DPI (ويب)</option>
                      <option value={150}>150 DPI (متوازن)</option>
                      <option value={220}>220 DPI (طباعة)</option>
                    </select>
                  </div>
                </div>
              )}

              {target === 'html' && (
                <label className="search-toggle-row">
                  <input type="checkbox" checked={htmlIncludeImages} onChange={(e) => setHtmlIncludeImages(e.target.checked)} />
                  تضمين صور الصفحات داخل ملف HTML (مع النص القابل للتحديد)
                </label>
              )}

              <div
                style={{
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border)',
                  borderRadius: 12,
                  padding: 12,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ fontSize: 13 }}>
                  {batchPdfFiles.length > 0 ? (
                    <strong>وضع الدفعة: تم اختيار {batchPdfFiles.length} ملفات PDF</strong>
                  ) : currentDoc ? (
                    <span>الملف الحالي: <strong>{currentDoc.name}</strong> ({formatBytes(currentDoc.bytes.byteLength)})</span>
                  ) : (
                    <span>لم يتم تحديد ملفات PDF بعد.</span>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  {batchPdfFiles.length > 0 && (
                    <button className="btn btn-ghost btn-sm" onClick={() => setBatchPdfFiles([])}>
                      إلغاء الدفعة
                    </button>
                  )}
                  <button className="btn btn-soft btn-sm" onClick={() => batchPdfRef.current?.click()}>
                    <Upload size={14} />
                    تحويل عدة ملفات دفعة واحدة
                  </button>
                  <input
                    ref={batchPdfRef}
                    type="file"
                    accept="application/pdf,.pdf"
                    multiple
                    hidden
                    onChange={(e) => {
                      const files = Array.from(e.target.files || []);
                      if (files.length > 0) setBatchPdfFiles(files);
                    }}
                  />
                </div>
              </div>

              {(target === 'docx' || target === 'xlsx') && (
                <div className="field-hint" style={{ marginTop: 0 }}>
                  ملاحظة: التحويل داخل المتصفح يستخرج النصوص والجداول القابلة للقراءة. للملفات الممسوحة ضوئيًا استخدم OCR أولًا، ولا يمكن استنساخ تنسيق Microsoft Word/Excel المعقّد بنسبة 100% دون محرك سحابي.
                </div>
              )}
            </>
          ) : (
            <>
              <div className="segmented">
                <button className={`seg-btn ${sourceType === 'images' ? 'active' : ''}`} onClick={() => { setSourceType('images'); setSelectedFiles([]); }}>
                  صور → PDF
                </button>
                <button className={`seg-btn ${sourceType === 'text' ? 'active' : ''}`} onClick={() => setSourceType('text')}>
                  نص → PDF
                </button>
                <button className={`seg-btn ${sourceType === 'word' ? 'active' : ''}`} onClick={() => { setSourceType('word'); setSelectedFiles([]); }}>
                  Word (.docx) → PDF
                </button>
              </div>

              {sourceType === 'text' ? (
                <>
                  <div>
                    <label className="field-label">عنوان المستند</label>
                    <input className="input" value={textTitle} onChange={(e) => setTextTitle(e.target.value)} />
                  </div>
                  <div>
                    <label className="field-label">النص العربي أو الإنجليزي</label>
                    <textarea
                      className="input"
                      rows={8}
                      style={{ height: 'auto', padding: 12, lineHeight: 1.75 }}
                      placeholder="اكتب أو الصق النص هنا ليتم تنسيقه وتحويله إلى PDF عربي متعدد الصفحات…"
                      value={plainText}
                      onChange={(e) => setPlainText(e.target.value)}
                    />
                  </div>
                </>
              ) : (
                <div style={{ textAlign: 'center', padding: 20, border: '1.5px dashed var(--border-strong)', borderRadius: 12 }}>
                  <button className="btn btn-soft" onClick={() => fileInputRef.current?.click()}>
                    <Upload size={16} />
                    {sourceType === 'images' ? 'اختر صورة أو عدة صور' : 'اختر ملف Word (.docx) أو عدة ملفات'}
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={sourceType === 'images' ? 'image/*' : '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document'}
                    multiple
                    hidden
                    onChange={(e) => setSelectedFiles(Array.from(e.target.files || []))}
                  />
                  {selectedFiles.length > 0 && (
                    <div style={{ marginTop: 12, fontSize: 13, color: 'var(--text-secondary)' }}>
                      تم اختيار <strong>{selectedFiles.length}</strong> ملفات:{' '}
                      {selectedFiles.slice(0, 5).map((f) => f.name).join('، ')}
                      {selectedFiles.length > 5 ? '…' : ''}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {statusText && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--accent)', fontSize: 13, fontWeight: 600 }}>
              <Loader2 size={15} className="spin" />
              {statusText}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose} disabled={busy}>
            إلغاء
          </button>
          <button
            className="btn btn-primary"
            disabled={busy}
            onClick={mode === 'from-pdf' ? runFromPdf : runToPdf}
          >
            {busy ? <Loader2 size={15} className="spin" /> : <Download size={15} />}
            بدء التحويل
          </button>
        </div>
      </div>
    </div>
  );
};
