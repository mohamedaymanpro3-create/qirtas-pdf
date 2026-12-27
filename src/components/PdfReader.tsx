import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  PanelRight,
  Search,
  Bookmark,
  BookmarkPlus,
  LayoutGrid,
  FilePlus2,
  MoreVertical,
  Download,
  Moon,
  Sun,
  Info,
  ChevronRight,
  ChevronLeft,
  ZoomIn,
  ZoomOut,
  RotateCw,
  RotateCcw,
  Copy,
  Trash2,
  Scissors,
  Layers,
  Crop,
  Undo2,
  Redo2,
  CheckCircle2,
  ArrowUp,
  ArrowDown,
  ScrollText,
  File as FileIcon,
  Eye,
  EyeOff,
  X,
  MousePointer2,
  Pen,
  Feather,
  Highlighter,
  Eraser,
  Type,
  ImagePlus,
  PenTool,
  Link2,
  Sparkles,
  Square,
  Circle,
  Minus,
  Triangle,
  ArrowUpRight,
  ShieldAlert,
  Minimize2,
  ArrowLeftRight,
  BookMarked,
  ScanText,
  Volume2,
  Lock,
  Unlock,
  Hand,
  NotebookPen,
  Replace,
  Maximize2,
} from 'lucide-react';
import type {
  AppPreferences,
  ArabicFontFamily,
  BookmarkItem,
  EditorTool,
  OutlineNode,
  PageAnnotation,
  PageTextData,
  PdfReadingFilter,
  SearchMatch,
  SidebarTab,
  StoredDocumentMeta,
  StrokeAnnotation,
  ToolSettings,
} from '../types';
import { type PDFDocProxy, searchInPages } from '../utils/pdfEngine';
import { PdfPageCanvas } from './PdfPageCanvas';
import { WhiteboardPanel } from './WhiteboardPanel';
import { toWesternDigits } from '../utils/arabicSearch';
import { getAnnotationDisplayName } from '../utils/inkRenderer';
import type { AdvancedTab } from './AdvancedModal';

interface SidebarThumbProps {
  pdfDoc: PDFDocProxy;
  nativePdfVersion?: number;
  pageNumber: number;
  isActive: boolean;
  isBookmarked: boolean;
  isDragTarget: boolean;
  totalPages: number;
  onSelect: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRotate: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onDragStart: () => void;
  onDragOver: (e: React.DragEvent) => void;
  onDragLeave: () => void;
  onDrop: () => void;
}

const SidebarThumb: React.FC<SidebarThumbProps> = React.memo(({
  pdfDoc,
  nativePdfVersion = 0,
  pageNumber,
  isActive,
  isBookmarked,
  isDragTarget,
  totalPages,
  onSelect,
  onMoveUp,
  onMoveDown,
  onRotate,
  onDuplicate,
  onDelete,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
}) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(pageNumber <= 4);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || visible) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: '180px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!visible || nativePdfVersion > 0) return;
    let cancelled = false;
    (async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        const vp1 = page.getViewport({ scale: 1 });
        const scale = Math.min(0.32, 160 / vp1.width);
        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        const ctx = canvas.getContext('2d', { alpha: false });
        if (!ctx) return;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, nativePdfVersion, pageNumber, visible]);

  return (
    <div
      ref={wrapRef}
      className={`thumb-item ${isActive ? 'active' : ''} ${isDragTarget ? 'drag-target' : ''}`}
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onClick={onSelect}
    >
      <div className="thumb-canvas-wrap">
        {nativePdfVersion > 0 ? (
          visible && (
            <img
              src={`/__native_pdf/page?num=${pageNumber}&scale=0.45&v=${nativePdfVersion}`}
              alt={`مصغرة ${pageNumber}`}
              style={{ width: '100%', height: 'auto', display: 'block' }}
              draggable={false}
            />
          )
        ) : (
          <canvas ref={canvasRef} />
        )}
      </div>
      <div className="thumb-footer">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          {pageNumber}
          {isBookmarked && <Bookmark size={12} fill="var(--amber)" color="var(--amber)" />}
        </span>
        <div className="thumb-mini-actions" onClick={(e) => e.stopPropagation()}>
          <button className="thumb-mini-btn" onClick={onMoveUp} disabled={pageNumber === 1} title="نقل لأعلى" aria-label="نقل لأعلى">
            <ArrowUp size={13} />
          </button>
          <button className="thumb-mini-btn" onClick={onMoveDown} disabled={pageNumber === totalPages} title="نقل لأسفل" aria-label="نقل لأسفل">
            <ArrowDown size={13} />
          </button>
          <button className="thumb-mini-btn" onClick={onRotate} title="تدوير 90°" aria-label="تدوير الصفحة">
            <RotateCw size={13} />
          </button>
          <button className="thumb-mini-btn" onClick={onDuplicate} title="نسخ الصفحة" aria-label="نسخ الصفحة">
            <Copy size={13} />
          </button>
          <button className="thumb-mini-btn danger" onClick={onDelete} disabled={totalPages <= 1} title="حذف الصفحة" aria-label="حذف الصفحة">
            <Trash2 size={13} />
          </button>
        </div>
      </div>
    </div>
  );
});

interface PdfReaderProps {
  meta: StoredDocumentMeta;
  pdfDoc: PDFDocProxy;
  nativePdfVersion?: number;
  outline: OutlineNode[];
  pagesText: PageTextData[];
  bookmarks: BookmarkItem[];
  prefs: AppPreferences;
  annotations: PageAnnotation[];
  whiteboardStrokes: StrokeAnnotation[];
  toolSettings: ToolSettings;
  selectedAnnotationId: string | null;
  canUndoPage: boolean;
  canUndoAnn: boolean;
  canRedoAnn: boolean;
  isSaving: boolean;
  onBackHome: () => void;
  onRename: (name: string) => void;
  onUndoPage: () => void;
  onUndoAnn: () => void;
  onRedoAnn: () => void;
  onExportPdf: () => Promise<void>;
  onPageChange: (page: number) => void;
  onZoomChange: (zoom: number) => void;
  onUpdatePrefs: (patch: Partial<AppPreferences>) => void;
  onUpdateToolSettings: (patch: Partial<ToolSettings>) => void;
  onSelectAnnotation: (id: string | null) => void;
  onAddAnnotation: (ann: PageAnnotation) => void;
  onUpdateAnnotation: (id: string, patch: Partial<PageAnnotation>) => void;
  onDeleteAnnotation: (id: string) => void;
  onReorderAnnotationLayer: (id: string, dir: 'up' | 'down') => void;
  onChangeWhiteboard: (strokes: StrokeAnnotation[]) => void;
  onInsertImageFile: (file: File, pageNumber: number) => void;
  onRequestLinkUrl: (pageNumber: number, rect: { x: number; y: number; width: number; height: number }) => void;
  onAddBookmark: (page: number, title: string) => void;
  onRemoveBookmark: (id: string) => void;
  onRotatePages: (pages: number[], delta: 90 | -90) => Promise<void>;
  onDuplicatePage: (page: number) => Promise<void>;
  onDeletePages: (pages: number[]) => Promise<void>;
  onReorderPages: (newOrder: number[]) => Promise<void>;
  onOpenInsert: () => void;
  onOpenOrganize: () => void;
  onOpenMerge: () => void;
  onOpenSplit: () => void;
  onOpenCrop: () => void;
  onOpenSignature: () => void;
  onOpenCoverHeader: (tab: 'cover' | 'header') => void;
  onOpenCompress: () => void;
  onOpenConvert: () => void;
  onOpenAdvanced: (tab: AdvancedTab) => void;
  onOpenAbout: () => void;
}

const INK_COLORS = ['#1c2321', '#0f6b5d', '#1d4ed8', '#b42318', '#eab308', '#7c3aed'];
const ARABIC_FONTS: ArabicFontFamily[] = [
  'IBM Plex Sans Arabic',
  'Cairo',
  'Tajawal',
  'Amiri',
];

export const PdfReader: React.FC<PdfReaderProps> = ({
  meta,
  pdfDoc,
  nativePdfVersion = 0,
  outline,
  pagesText,
  bookmarks,
  prefs,
  annotations,
  whiteboardStrokes,
  toolSettings,
  selectedAnnotationId,
  canUndoPage,
  canUndoAnn,
  canRedoAnn,
  isSaving,
  onBackHome,
  onRename,
  onUndoPage,
  onUndoAnn,
  onRedoAnn,
  onExportPdf,
  onPageChange,
  onZoomChange,
  onUpdatePrefs,
  onUpdateToolSettings,
  onSelectAnnotation,
  onAddAnnotation,
  onUpdateAnnotation,
  onDeleteAnnotation,
  onReorderAnnotationLayer,
  onChangeWhiteboard,
  onInsertImageFile,
  onRequestLinkUrl,
  onAddBookmark,
  onRemoveBookmark,
  onRotatePages,
  onDuplicatePage,
  onDeletePages,
  onReorderPages,
  onOpenInsert,
  onOpenOrganize,
  onOpenMerge,
  onOpenSplit,
  onOpenCrop,
  onOpenSignature,
  onOpenCoverHeader,
  onOpenCompress,
  onOpenConvert,
  onOpenAdvanced,
  onOpenAbout,
}) => {
  const totalPages = pdfDoc.numPages;
  const [currentPage, setCurrentPage] = useState(
    Math.max(1, Math.min(totalPages, meta.lastPage || 1)),
  );
  const [pageInput, setPageInput] = useState(String(currentPage));
  const [zoom, setZoom] = useState(meta.lastZoom || 1.1);
  const [sidebarOpen, setSidebarOpen] = useState(window.innerWidth > 900);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('thumbnails');
  const [showWhiteboard, setShowWhiteboard] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const [shapeMenuOpen, setShapeMenuOpen] = useState(false);
  const [bookmarkTitle, setBookmarkTitle] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);

  const [dragPageIdx, setDragPageIdx] = useState<number | null>(null);
  const [overPageIdx, setOverPageIdx] = useState<number | null>(null);

  const viewportRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const pinchRef = useRef<{ dist: number; zoom: number } | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const clamped = Math.max(1, Math.min(totalPages, currentPage));
    if (clamped !== currentPage) setCurrentPage(clamped);
    setPageInput(String(clamped));
  }, [totalPages, currentPage]);

  const registerRef = useCallback((pageNum: number, el: HTMLDivElement | null) => {
    if (el) pageRefs.current.set(pageNum, el);
    else pageRefs.current.delete(pageNum);
  }, []);

  const goToPage = useCallback(
    (pageNum: number) => {
      const target = Math.max(1, Math.min(totalPages, pageNum));
      setCurrentPage(target);
      setPageInput(String(target));
      onPageChange(target);

      if (prefs.viewMode === 'continuous') {
        const el = pageRefs.current.get(target);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else if (viewportRef.current) {
        viewportRef.current.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [totalPages, onPageChange, prefs.viewMode],
  );

  const handleVisible = useCallback(
    (pageNum: number) => {
      if (prefs.viewMode !== 'continuous') return;
      setCurrentPage(pageNum);
      setPageInput(String(pageNum));
      onPageChange(pageNum);
    },
    [prefs.viewMode, onPageChange],
  );

  const setZoomSafe = useCallback(
    (next: number) => {
      const clamped = Math.round(Math.max(0.5, Math.min(3.0, next)) * 100) / 100;
      setZoom(clamped);
      onZoomChange(clamped);
    },
    [onZoomChange],
  );

  const fitWidth = useCallback(async () => {
    const vp = viewportRef.current;
    if (!vp) return;
    try {
      const page = await pdfDoc.getPage(currentPage);
      const base = page.getViewport({ scale: 1 });
      setZoomSafe(Math.max(240, vp.clientWidth - 40) / base.width);
    } catch {
      // ignore
    }
  }, [pdfDoc, currentPage, setZoomSafe]);

  const fitPage = useCallback(async () => {
    const vp = viewportRef.current;
    if (!vp) return;
    try {
      const page = await pdfDoc.getPage(currentPage);
      const base = page.getViewport({ scale: 1 });
      const scaleW = Math.max(220, vp.clientWidth - 40) / base.width;
      const scaleH = Math.max(240, vp.clientHeight - 48) / base.height;
      setZoomSafe(Math.min(scaleW, scaleH));
    } catch {
      // ignore
    }
  }, [pdfDoc, currentPage, setZoomSafe]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setSidebarOpen(true);
        setSidebarTab('search');
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !inInput) {
        if (e.shiftKey) {
          e.preventDefault();
          onRedoAnn();
        } else if (canUndoAnn) {
          e.preventDefault();
          onUndoAnn();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        onExportPdf();
        return;
      }
      if (inInput) return;

      if (e.key === 'Delete' && selectedAnnotationId) {
        onDeleteAnnotation(selectedAnnotationId);
        onSelectAnnotation(null);
      } else if (e.key === 'ArrowDown' || e.key === 'PageDown') {
        if (prefs.viewMode === 'single') {
          e.preventDefault();
          goToPage(currentPage + 1);
        }
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        if (prefs.viewMode === 'single') {
          e.preventDefault();
          goToPage(currentPage - 1);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canUndoAnn, onUndoAnn, onRedoAnn, onExportPdf, selectedAnnotationId, onDeleteAnnotation, onSelectAnnotation, prefs.viewMode, currentPage, goToPage]);

  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      setZoomSafe(zoom + (e.deltaY < 0 ? 0.1 : -0.1));
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      pinchRef.current = {
        dist: Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY,
        ),
        zoom,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchRef.current && pinchRef.current.dist > 10) {
      const nextDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY,
      );
      setZoomSafe(pinchRef.current.zoom * (nextDist / pinchRef.current.dist));
    }
  };

  const searchMatches: SearchMatch[] = useMemo(
    () => searchInPages(pagesText, searchQuery, prefs.normalizeArabicSearch),
    [pagesText, searchQuery, prefs.normalizeArabicSearch],
  );

  useEffect(() => {
    setActiveMatchIdx(0);
    if (searchMatches.length > 0 && searchQuery.trim()) {
      goToPage(searchMatches[0].pageNumber);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery, prefs.normalizeArabicSearch]);

  const jumpToMatch = (idx: number) => {
    if (searchMatches.length === 0) return;
    const wrapped = (idx + searchMatches.length) % searchMatches.length;
    setActiveMatchIdx(wrapped);
    goToPage(searchMatches[wrapped].pageNumber);
  };

  const activeSearchPage = searchMatches[activeMatchIdx]?.pageNumber ?? -1;
  const isCurrentBookmarked = bookmarks.some((b) => b.pageNumber === currentPage);
  const bookmarkedPages = useMemo(() => new Set(bookmarks.map((b) => b.pageNumber)), [bookmarks]);
  const pagesArray = useMemo(() => Array.from({ length: totalPages }, (_, i) => i + 1), [totalPages]);

  const annotationsByPage = useMemo(() => {
    const map = new Map<number, PageAnnotation[]>();
    for (const ann of annotations) {
      const list = map.get(ann.pageNumber);
      if (list) list.push(ann);
      else map.set(ann.pageNumber, [ann]);
    }
    return map;
  }, [annotations]);

  const currentPageAnnotations = useMemo(
    () =>
      [...(annotationsByPage.get(currentPage) || [])].sort(
        (a, b) => (b.zIndex ?? 0) - (a.zIndex ?? 0),
      ),
    [annotationsByPage, currentPage],
  );

  const handleThumbDrop = async (targetIdx: number) => {
    if (dragPageIdx === null || dragPageIdx === targetIdx) {
      setDragPageIdx(null);
      setOverPageIdx(null);
      return;
    }
    const order = [...pagesArray];
    const [moved] = order.splice(dragPageIdx, 1);
    order.splice(targetIdx, 0, moved);
    setDragPageIdx(null);
    setOverPageIdx(null);
    await onReorderPages(order);
  };

  const moveSinglePage = async (pageIndex: number, delta: -1 | 1) => {
    const target = pageIndex + delta;
    if (target < 0 || target >= totalPages) return;
    const order = [...pagesArray];
    const [moved] = order.splice(pageIndex, 1);
    order.splice(target, 0, moved);
    await onReorderPages(order);
  };

  const renderOutline = (nodes: OutlineNode[], depth = 0) => (
    <div>
      {nodes.map((node, i) => (
        <div key={`${node.title}-${i}-${depth}`}>
          <button
            className="outline-item"
            style={{ paddingRight: 8 + depth * 14 }}
            disabled={!node.pageNumber}
            onClick={() => node.pageNumber && goToPage(node.pageNumber)}
          >
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {node.title}
            </span>
            {node.pageNumber && <span>{node.pageNumber}</span>}
          </button>
          {node.items.length > 0 && renderOutline(node.items, depth + 1)}
        </div>
      ))}
    </div>
  );

  const filterLabels: Record<PdfReadingFilter, string> = {
    normal: 'ورق أصلي',
    sepia: 'دافئ (سيبيا)',
    night: 'قراءة ليلية',
  };

  const pickTool = (tool: EditorTool) => onUpdateToolSettings({ tool });

  return (
    <div
      className={`reader-shell ${focusMode ? 'focus-mode' : ''}`}
      onClick={() => {
        setMoreMenuOpen(false);
        setFilterMenuOpen(false);
        setShapeMenuOpen(false);
      }}
    >
      {/* الشريط العلوي */}
      <header className="reader-toolbar">
        <div className="toolbar-group">
          <button className="icon-btn" onClick={onBackHome} title="العودة للمكتبة" aria-label="العودة للمكتبة">
            <ArrowRight size={19} />
          </button>
          <button
            className={`icon-btn ${sidebarOpen ? 'active' : ''}`}
            onClick={() => setSidebarOpen((v) => !v)}
            title="اللوحة الجانبية"
            aria-label="اللوحة الجانبية"
          >
            <PanelRight size={18} />
          </button>
          <div className="toolbar-divider hide-sm" />
          <button
            className="doc-title-btn"
            title="اضغط لإعادة التسمية"
            onClick={() => {
              const next = window.prompt('اسم المستند:', meta.name);
              if (next && next.trim()) onRename(next.trim());
            }}
          >
            {meta.name}
          </button>
          <span className="save-badge hide-md">
            <CheckCircle2 size={12} />
            {isSaving ? 'جارٍ الحفظ…' : 'محفوظ تلقائيًا'}
          </span>
        </div>

        <div className="toolbar-group">
          <button className="icon-btn" disabled={!canUndoAnn && !canUndoPage} onClick={() => (canUndoAnn ? onUndoAnn() : onUndoPage())} title="تراجع (Ctrl+Z)" aria-label="تراجع">
            <Undo2 size={17} />
          </button>
          <button className="icon-btn" disabled={!canRedoAnn} onClick={onRedoAnn} title="إعادة (Ctrl+Shift+Z)" aria-label="إعادة">
            <Redo2 size={17} />
          </button>

          <button className="icon-btn" onClick={() => { setSidebarOpen(true); setSidebarTab('search'); }} title="بحث (Ctrl+F)" aria-label="بحث">
            <Search size={18} />
          </button>

          <button
            className={`icon-btn ${isCurrentBookmarked ? 'active' : ''}`}
            onClick={() => {
              if (isCurrentBookmarked) {
                const existing = bookmarks.find((b) => b.pageNumber === currentPage);
                if (existing) onRemoveBookmark(existing.id);
              } else {
                onAddBookmark(currentPage, `صفحة ${currentPage}`);
              }
            }}
            title={isCurrentBookmarked ? 'إزالة العلامة' : 'إضافة علامة مرجعية'}
            aria-label="علامة مرجعية"
          >
            <Bookmark size={18} fill={isCurrentBookmarked ? 'currentColor' : 'none'} />
          </button>

          <button className="btn btn-secondary btn-sm hide-md" onClick={onOpenOrganize}>
            <LayoutGrid size={14} />
            الصفحات
          </button>
          <button className="btn btn-secondary btn-sm hide-md" onClick={onOpenCompress}>
            <Minimize2 size={14} />
            ضغط
          </button>
          <button className="btn btn-secondary btn-sm hide-md" onClick={onOpenConvert}>
            <ArrowLeftRight size={14} />
            تحويل
          </button>

          <div className="menu-wrap" onClick={(e) => e.stopPropagation()}>
            <button
              className="icon-btn"
              onClick={() => {
                setMoreMenuOpen((v) => !v);
                setFilterMenuOpen(false);
              }}
              title="المزيد من الأدوات"
              aria-label="المزيد من الأدوات"
            >
              <MoreVertical size={18} />
            </button>
            {moreMenuOpen && (
              <div className="dropdown-menu" style={{ minWidth: 230 }}>
                <button className="dropdown-item" onClick={() => { setMoreMenuOpen(false); onOpenOrganize(); }}>
                  <LayoutGrid size={15} /> تنظيم الصفحات
                </button>
                <button className="dropdown-item" onClick={() => { setMoreMenuOpen(false); onOpenInsert(); }}>
                  <FilePlus2 size={15} /> إضافة صفحة (فارغة/مسطرة/مربعات)
                </button>
                <button className="dropdown-item" onClick={() => { setMoreMenuOpen(false); onOpenMerge(); }}>
                  <Layers size={15} /> دمج ملفات PDF
                </button>
                <button className="dropdown-item" onClick={() => { setMoreMenuOpen(false); onOpenSplit(); }}>
                  <Scissors size={15} /> تقسيم / استخراج صفحات
                </button>
                <button className="dropdown-item" onClick={() => { setMoreMenuOpen(false); onOpenCrop(); }}>
                  <Crop size={15} /> قص هوامش الصفحة
                </button>
                <div className="dropdown-sep" />
                <button className="dropdown-item" onClick={() => { setMoreMenuOpen(false); onOpenCoverHeader('cover'); }}>
                  <BookMarked size={15} /> تغيير / إضافة الغلاف
                </button>
                <button className="dropdown-item" onClick={() => { setMoreMenuOpen(false); onOpenCoverHeader('header'); }}>
                  <Type size={15} /> رأس وتذييل وترقيم
                </button>
                <button className="dropdown-item" onClick={() => { setMoreMenuOpen(false); onOpenCompress(); }}>
                  <Minimize2 size={15} /> ضغط ملف PDF (3 مستويات)
                </button>
                <button className="dropdown-item" onClick={() => { setMoreMenuOpen(false); onOpenConvert(); }}>
                  <ArrowLeftRight size={15} /> تحويل (Word/PPT/Excel/صور/HTML)
                </button>
                <div className="dropdown-sep" />
                <button className="dropdown-item" onClick={() => { setMoreMenuOpen(false); onOpenAdvanced('ocr'); }}>
                  <ScanText size={15} /> OCR عربي وإنجليزي
                </button>
                <button className="dropdown-item" onClick={() => { setMoreMenuOpen(false); onOpenAdvanced('forms'); }}>
                  <FileIcon size={15} /> ملء النماذج (AcroForm)
                </button>
                <button className="dropdown-item" onClick={() => { setMoreMenuOpen(false); onOpenAdvanced('protect'); }}>
                  <Lock size={15} /> حماية بكلمة مرور
                </button>
                <button className="dropdown-item" onClick={() => { setMoreMenuOpen(false); onOpenAdvanced('redact'); }}>
                  <ShieldAlert size={15} /> حجب المعلومات نهائيًا
                </button>
                <button className="dropdown-item" onClick={() => { setMoreMenuOpen(false); onOpenAdvanced('tts'); }}>
                  <Volume2 size={15} /> قراءة النص صوتيًا
                </button>
                <button className="dropdown-item" onClick={() => { setMoreMenuOpen(false); onOpenAdvanced('handwriting'); }}>
                  <Feather size={15} /> تحويل خط اليد إلى نص
                </button>
                <div className="dropdown-sep" />
                <button className="dropdown-item" onClick={() => { setMoreMenuOpen(false); onRotatePages([currentPage], 90); }}>
                  <RotateCw size={15} /> تدوير يمينًا
                </button>
                <button className="dropdown-item" onClick={() => { setMoreMenuOpen(false); onRotatePages([currentPage], -90); }}>
                  <RotateCcw size={15} /> تدوير يسارًا
                </button>
                <button className="dropdown-item" onClick={() => { setMoreMenuOpen(false); onDuplicatePage(currentPage); }}>
                  <Copy size={15} /> نسخ الصفحة
                </button>
                <button className="dropdown-item danger" disabled={totalPages <= 1} onClick={() => { setMoreMenuOpen(false); onDeletePages([currentPage]); }}>
                  <Trash2 size={15} /> حذف الصفحة
                </button>
                <div className="dropdown-sep" />
                <button className="dropdown-item" onClick={() => { setMoreMenuOpen(false); onOpenAbout(); }}>
                  <Info size={15} /> حول التطبيق
                </button>
              </div>
            )}
          </div>

          <button className="btn btn-primary btn-sm" onClick={onExportPdf} title="تنزيل PDF النهائي مع دمج التعديلات">
            <Download size={15} />
            <span className="hide-sm">تنزيل</span>
          </button>
        </div>
      </header>

      {/* شريط الكتابة والتعديل (المرحلة 2 و3) */}
      <div className="ink-toolbar" onClick={(e) => e.stopPropagation()}>
        <button className={`tool-chip ${toolSettings.tool === 'read' ? 'active' : ''}`} onClick={() => pickTool('read')} title="وضع القراءة والتحديد">
          <ScrollText size={14} /> قراءة
        </button>
        <button className={`tool-chip ${toolSettings.tool === 'select' ? 'active' : ''}`} onClick={() => pickTool('select')} title="تحديد وتحريك العناصر">
          <MousePointer2 size={14} /> تحديد
        </button>
        <div className="toolbar-divider" />
        <button className={`tool-chip ${toolSettings.tool === 'calligraphy' ? 'active' : ''}`} onClick={() => pickTool('calligraphy')} title="قلم خط عربي مشطوف">
          <Feather size={14} /> مشطوف
        </button>
        <button className={`tool-chip ${toolSettings.tool === 'pen' ? 'active' : ''}`} onClick={() => pickTool('pen')} title="قلم حبر">
          <Pen size={14} /> قلم
        </button>
        <button className={`tool-chip ${toolSettings.tool === 'highlighter' ? 'active' : ''}`} onClick={() => pickTool('highlighter')} title="تظليل">
          <Highlighter size={14} /> تظليل
        </button>
        <button className={`tool-chip ${toolSettings.tool === 'eraser' ? 'active' : ''}`} onClick={() => pickTool('eraser')} title="ممحاة">
          <Eraser size={14} /> ممحاة
        </button>
        <button className={`tool-chip ${toolSettings.tool === 'laser' ? 'active' : ''}`} onClick={() => pickTool('laser')} title="مؤشر ليزر للعرض">
          <Sparkles size={14} /> ليزر
        </button>

        <div className="menu-wrap">
          <button
            className={`tool-chip ${toolSettings.tool.startsWith('shape-') ? 'active' : ''}`}
            onClick={() => setShapeMenuOpen((v) => !v)}
            title="أشكال هندسية"
          >
            <Square size={14} /> أشكال
          </button>
          {shapeMenuOpen && (
            <div className="dropdown-menu" style={{ minWidth: 160, position: 'fixed', top: 102 }}>
              <button className="dropdown-item" onClick={() => { pickTool('shape-line'); setShapeMenuOpen(false); }}>
                <Minus size={14} /> خط مستقيم
              </button>
              <button className="dropdown-item" onClick={() => { pickTool('shape-arrow'); setShapeMenuOpen(false); }}>
                <ArrowUpRight size={14} /> سهم
              </button>
              <button className="dropdown-item" onClick={() => { pickTool('shape-rect'); setShapeMenuOpen(false); }}>
                <Square size={14} /> مستطيل
              </button>
              <button className="dropdown-item" onClick={() => { pickTool('shape-circle'); setShapeMenuOpen(false); }}>
                <Circle size={14} /> دائرة
              </button>
              <button className="dropdown-item" onClick={() => { pickTool('shape-triangle'); setShapeMenuOpen(false); }}>
                <Triangle size={14} /> مثلث
              </button>
            </div>
          )}
        </div>

        <button className={`tool-chip ${toolSettings.tool === 'text' ? 'active' : ''}`} onClick={() => pickTool('text')} title="إضافة نص عربي">
          <Type size={14} /> نص
        </button>
        <button className={`tool-chip ${toolSettings.tool === 'replaceText' ? 'active' : ''}`} onClick={() => pickTool('replaceText')} title="تغطية واستبدال النص الأصلي">
          <Replace size={14} /> استبدال
        </button>
        <button className="tool-chip" onClick={() => imageInputRef.current?.click()} title="إدراج صورة">
          <ImagePlus size={14} /> صورة
        </button>
        <input
          ref={imageInputRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onInsertImageFile(f, currentPage);
            if (imageInputRef.current) imageInputRef.current.value = '';
          }}
        />
        <button className="tool-chip" onClick={onOpenSignature} title="التوقيع الإلكتروني">
          <PenTool size={14} /> توقيع
        </button>
        <button className={`tool-chip ${toolSettings.tool === 'link' ? 'active' : ''}`} onClick={() => pickTool('link')} title="إضافة رابط">
          <Link2 size={14} /> رابط
        </button>

        <div className="toolbar-divider" />
        {/* ألوان الحبر */}
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          {INK_COLORS.map((c) => (
            <button
              key={c}
              className={`color-dot ${toolSettings.color === c ? 'active' : ''}`}
              style={{ background: c }}
              onClick={() => onUpdateToolSettings({ color: c })}
              aria-label={`لون ${c}`}
            />
          ))}
        </div>

        <select
          className="input"
          style={{ width: 'auto', height: 28, fontSize: 11.5, padding: '0 6px' }}
          value={toolSettings.size}
          onChange={(e) => onUpdateToolSettings({ size: Number(e.target.value) })}
          title="سماكة القلم"
        >
          <option value={2}>رفيع</option>
          <option value={3.2}>متوسط</option>
          <option value={5.2}>عريض</option>
          <option value={8.5}>سميك</option>
        </select>

        {(toolSettings.tool === 'text' || toolSettings.tool === 'replaceText') && (
          <select
            className="input"
            style={{ width: 'auto', height: 28, fontSize: 11.5, padding: '0 6px' }}
            value={toolSettings.fontFamily}
            onChange={(e) => onUpdateToolSettings({ fontFamily: e.target.value as ArabicFontFamily })}
            title="الخط العربي"
          >
            {ARABIC_FONTS.map((f) => (
              <option key={f} value={f}>{f}</option>
            ))}
          </select>
        )}

        <div className="toolbar-divider" />
        <button
          className={`tool-chip ${toolSettings.palmRejection ? 'active' : ''}`}
          onClick={() => onUpdateToolSettings({ palmRejection: !toolSettings.palmRejection })}
          title="رفض لمسة الكف (للقلم الإلكتروني)"
        >
          <Hand size={14} /> رفض الكف
        </button>
        <button
          className={`tool-chip ${showWhiteboard ? 'active' : ''}`}
          onClick={() => setShowWhiteboard((v) => !v)}
          title="إظهار/إخفاء السبورة الجانبية"
        >
          <NotebookPen size={14} /> سبورة
        </button>
      </div>

      {/* شريط التنقل والتكبير والمظهر */}
      <div className="page-nav-subbar">
        <div className="toolbar-group">
          <button className="icon-btn" style={{ width: 30, height: 30 }} disabled={currentPage <= 1} onClick={() => goToPage(currentPage - 1)} title="السابقة" aria-label="السابقة">
            <ChevronRight size={17} />
          </button>
          <input
            className="page-input"
            value={pageInput}
            aria-label="رقم الصفحة"
            onChange={(e) => setPageInput(e.target.value)}
            onBlur={() => {
              const n = parseInt(toWesternDigits(pageInput), 10);
              if (!Number.isNaN(n)) goToPage(n);
              else setPageInput(String(currentPage));
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                const n = parseInt(toWesternDigits(pageInput), 10);
                if (!Number.isNaN(n)) goToPage(n);
              }
            }}
          />
          <span className="page-total">من {totalPages}</span>
          {nativePdfVersion > 0 && (
            <span className="badge badge-done" style={{ marginRight: 6, fontSize: 10 }}>
              صورة أصلية
            </span>
          )}
          <button className="icon-btn" style={{ width: 30, height: 30 }} disabled={currentPage >= totalPages} onClick={() => goToPage(currentPage + 1)} title="التالية" aria-label="التالية">
            <ChevronLeft size={17} />
          </button>
        </div>

        <div className="toolbar-group">
          <button className="icon-btn" style={{ width: 30, height: 30 }} onClick={() => setZoomSafe(zoom - 0.15)} title="تصغير" aria-label="تصغير">
            <ZoomOut size={16} />
          </button>
          <button className="zoom-label" onClick={() => setZoomSafe(1)}>{Math.round(zoom * 100)}%</button>
          <button className="icon-btn" style={{ width: 30, height: 30 }} onClick={() => setZoomSafe(zoom + 0.15)} title="تكبير" aria-label="تكبير">
            <ZoomIn size={16} />
          </button>
          <button className="btn btn-ghost btn-sm hide-sm" onClick={fitWidth}>ملاءمة العرض</button>
          <button className="btn btn-ghost btn-sm hide-md" onClick={fitPage}>ملاءمة الصفحة</button>
        </div>

        <div className="toolbar-group">
          <button
            className="icon-btn"
            style={{ width: 30, height: 30 }}
            onClick={() => onUpdatePrefs({ viewMode: prefs.viewMode === 'continuous' ? 'single' : 'continuous' })}
            title="نمط العرض"
            aria-label="نمط العرض"
          >
            {prefs.viewMode === 'continuous' ? <ScrollText size={16} /> : <FileIcon size={16} />}
          </button>

          <div className="menu-wrap" onClick={(e) => e.stopPropagation()}>
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setFilterMenuOpen((v) => !v);
                setMoreMenuOpen(false);
              }}
            >
              <Eye size={15} />
              <span className="hide-sm">{filterLabels[prefs.pdfFilter]}</span>
            </button>
            {filterMenuOpen && (
              <div className="dropdown-menu" style={{ minWidth: 165 }}>
                {(['normal', 'sepia', 'night'] as PdfReadingFilter[]).map((f) => (
                  <button
                    key={f}
                    className={`dropdown-item ${prefs.pdfFilter === f ? 'active' : ''}`}
                    onClick={() => {
                      onUpdatePrefs({ pdfFilter: f });
                      setFilterMenuOpen(false);
                    }}
                  >
                    {filterLabels[f]}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            className="icon-btn"
            style={{ width: 30, height: 30 }}
            onClick={() => {
              setFocusMode(true);
              setSidebarOpen(false);
              setShowWhiteboard(false);
            }}
            title="عرض PDF على كامل الشاشة"
            aria-label="ملء الشاشة"
          >
            <Maximize2 size={15} />
          </button>

          <button
            className="icon-btn"
            style={{ width: 30, height: 30 }}
            onClick={() => onUpdatePrefs({ theme: prefs.theme === 'dark' ? 'light' : 'dark' })}
            aria-label="تبديل الوضع الليلي"
          >
            {prefs.theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </div>
      </div>

      {/* مساحة العمل */}
      <div className="reader-body">
        {sidebarOpen && <div className="curtain-backdrop" onClick={() => setSidebarOpen(false)} />}
        <div className={`sidebar-curtain-wrap ${sidebarOpen && !focusMode ? 'open' : ''}`}>
          <aside className="reader-sidebar" aria-label="اللوحة الجانبية">
              <div className="sidebar-tabs" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
                <button className={`sidebar-tab ${sidebarTab === 'thumbnails' ? 'active' : ''}`} onClick={() => setSidebarTab('thumbnails')} style={{ fontSize: 11.5 }}>
                  المصغرات
                </button>
                <button className={`sidebar-tab ${sidebarTab === 'bookmarks' ? 'active' : ''}`} onClick={() => setSidebarTab('bookmarks')} style={{ fontSize: 11.5 }}>
                  العلامات
                </button>
                <button className={`sidebar-tab ${sidebarTab === 'search' ? 'active' : ''}`} onClick={() => setSidebarTab('search')} style={{ fontSize: 11.5 }}>
                  بحث
                </button>
                <button className={`sidebar-tab ${sidebarTab === 'layers' ? 'active' : ''}`} onClick={() => setSidebarTab('layers')} style={{ fontSize: 11.5 }}>
                  الطبقات
                </button>
              </div>

              <div className="sidebar-content">
                {sidebarTab === 'thumbnails' &&
                  pagesArray.map((pNum, idx) => (
                    <SidebarThumb
                      key={`${pNum}-${pdfDoc.numPages}`}
                      pdfDoc={pdfDoc}
                      nativePdfVersion={nativePdfVersion}
                      pageNumber={pNum}
                      isActive={pNum === currentPage}
                      isBookmarked={bookmarkedPages.has(pNum)}
                      isDragTarget={overPageIdx === idx}
                      totalPages={totalPages}
                      onSelect={() => { goToPage(pNum); if (window.innerWidth <= 900) setSidebarOpen(false); }}
                      onMoveUp={() => moveSinglePage(idx, -1)}
                      onMoveDown={() => moveSinglePage(idx, 1)}
                      onRotate={() => onRotatePages([pNum], 90)}
                      onDuplicate={() => onDuplicatePage(pNum)}
                      onDelete={() => onDeletePages([pNum])}
                      onDragStart={() => setDragPageIdx(idx)}
                      onDragOver={(e) => { e.preventDefault(); if (overPageIdx !== idx) setOverPageIdx(idx); }}
                      onDragLeave={() => setOverPageIdx(null)}
                      onDrop={() => handleThumbDrop(idx)}
                    />
                  ))}

                {sidebarTab === 'bookmarks' && (
                  <>
                    <div className="bookmark-add-box">
                      <input
                        className="input"
                        style={{ height: 34, fontSize: 12.5 }}
                        placeholder={`اسم العلامة لصفحة ${currentPage}`}
                        value={bookmarkTitle}
                        onChange={(e) => setBookmarkTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            onAddBookmark(currentPage, bookmarkTitle.trim() || `صفحة ${currentPage}`);
                            setBookmarkTitle('');
                          }
                        }}
                      />
                      <button
                        className="btn btn-primary btn-sm"
                        style={{ height: 34 }}
                        onClick={() => {
                          onAddBookmark(currentPage, bookmarkTitle.trim() || `صفحة ${currentPage}`);
                          setBookmarkTitle('');
                        }}
                      >
                        <BookmarkPlus size={15} />
                      </button>
                    </div>
                    <div className="outline-section-title">علاماتي ({bookmarks.length})</div>
                    {bookmarks.length === 0 ? (
                      <div className="empty-recent" style={{ padding: 14, fontSize: 12.5 }}>لا توجد علامات مرجعية بعد.</div>
                    ) : (
                      bookmarks.map((bm) => (
                        <div key={bm.id} className="bookmark-row" onClick={() => goToPage(bm.pageNumber)}>
                          <Bookmark size={15} fill="var(--amber)" color="var(--amber)" />
                          <div className="bm-meta">
                            <strong>{bm.title}</strong>
                            <span>صفحة {bm.pageNumber}</span>
                          </div>
                          <button className="thumb-mini-btn danger" onClick={(e) => { e.stopPropagation(); onRemoveBookmark(bm.id); }}>
                            <X size={14} />
                          </button>
                        </div>
                      ))
                    )}
                    {outline.length > 0 && (
                      <>
                        <div className="outline-section-title">فهرس الملف</div>
                        {renderOutline(outline)}
                      </>
                    )}
                  </>
                )}

                {sidebarTab === 'search' && (
                  <div className="search-box">
                    <div style={{ position: 'relative' }}>
                      <input
                        className="input"
                        style={{ paddingLeft: 32 }}
                        placeholder="ابحث داخل المستند…"
                        value={searchQuery}
                        autoFocus
                        onChange={(e) => setSearchQuery(e.target.value)}
                      />
                      {searchQuery && (
                        <button className="icon-btn" style={{ position: 'absolute', left: 2, top: 2, width: 34, height: 34 }} onClick={() => setSearchQuery('')}>
                          <X size={15} />
                        </button>
                      )}
                    </div>
                    <label className="search-toggle-row">
                      <input
                        type="checkbox"
                        checked={prefs.normalizeArabicSearch}
                        onChange={(e) => onUpdatePrefs({ normalizeArabicSearch: e.target.checked })}
                      />
                      بحث عربي ذكي (تجاهل التشكيل وتوحيد أ/إ/آ، ي/ى، ة/ه)
                    </label>
                    {searchQuery.trim() && (
                      <div className="search-nav-bar">
                        <span>{searchMatches.length === 0 ? 'لا توجد نتائج' : `نتيجة ${activeMatchIdx + 1} من ${searchMatches.length}`}</span>
                        {searchMatches.length > 0 && (
                          <div style={{ display: 'flex', gap: 2 }}>
                            <button className="thumb-mini-btn" onClick={() => jumpToMatch(activeMatchIdx - 1)}><ArrowUp size={14} /></button>
                            <button className="thumb-mini-btn" onClick={() => jumpToMatch(activeMatchIdx + 1)}><ArrowDown size={14} /></button>
                          </div>
                        )}
                      </div>
                    )}
                    {searchMatches.map((m, idx) => (
                      <button
                        key={m.id}
                        className={`search-result-card ${idx === activeMatchIdx ? 'active' : ''}`}
                        onClick={() => { setActiveMatchIdx(idx); goToPage(m.pageNumber); }}
                      >
                        <span className="search-result-page">صفحة {m.pageNumber}</span>
                        <span>{m.snippetBefore}<mark>{m.snippetMatch}</mark>{m.snippetAfter}</span>
                      </button>
                    ))}
                  </div>
                )}

                {sidebarTab === 'layers' && (
                  <>
                    <div className="outline-section-title" style={{ marginTop: 0 }}>
                      طبقات صفحة {currentPage} ({currentPageAnnotations.length})
                    </div>
                    {currentPageAnnotations.length === 0 ? (
                      <div className="empty-recent" style={{ padding: 14, fontSize: 12.5 }}>
                        لا توجد رسوم أو نصوص أو صور مضافة على هذه الصفحة بعد.
                      </div>
                    ) : (
                      currentPageAnnotations.map((ann) => (
                        <div
                          key={ann.id}
                          className={`layer-row ${selectedAnnotationId === ann.id ? 'active' : ''}`}
                          onClick={() => {
                            onSelectAnnotation(ann.id);
                            pickTool('select');
                          }}
                        >
                          <span className="layer-row-title">{getAnnotationDisplayName(ann)}</span>
                          <button className="thumb-mini-btn" onClick={(e) => { e.stopPropagation(); onReorderAnnotationLayer(ann.id, 'up'); }} title="للأمام">
                            <ArrowUp size={12} />
                          </button>
                          <button className="thumb-mini-btn" onClick={(e) => { e.stopPropagation(); onReorderAnnotationLayer(ann.id, 'down'); }} title="للخلف">
                            <ArrowDown size={12} />
                          </button>
                          <button
                            className="thumb-mini-btn"
                            onClick={(e) => { e.stopPropagation(); onUpdateAnnotation(ann.id, { hidden: !ann.hidden }); }}
                            title={ann.hidden ? 'إظهار' : 'إخفاء'}
                          >
                            {ann.hidden ? <EyeOff size={12} /> : <Eye size={12} />}
                          </button>
                          <button
                            className="thumb-mini-btn"
                            onClick={(e) => { e.stopPropagation(); onUpdateAnnotation(ann.id, { locked: !ann.locked }); }}
                            title={ann.locked ? 'فك القفل' : 'قفل'}
                          >
                            {ann.locked ? <Lock size={12} /> : <Unlock size={12} />}
                          </button>
                          <button
                            className="thumb-mini-btn danger"
                            onClick={(e) => { e.stopPropagation(); onDeleteAnnotation(ann.id); }}
                            title="حذف"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      ))
                    )}
                  </>
                )}
              </div>
            </aside>
            <button
              className="sidebar-pull-tab"
              onClick={() => setSidebarOpen((v) => !v)}
              title={sidebarOpen ? 'إخفاء القائمة الجانبية' : 'إظهار القائمة الجانبية'}
              aria-label={sidebarOpen ? 'إخفاء القائمة الجانبية' : 'إظهار القائمة الجانبية'}
            >
              {sidebarOpen ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
            </button>
        </div>

        <main
          ref={viewportRef}
          className="pdf-viewport"
          onWheel={handleWheel}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={() => { pinchRef.current = null; }}
        >
          {prefs.viewMode === 'single' ? (
            <PdfPageCanvas
              pdfDoc={pdfDoc}
              nativePdfVersion={nativePdfVersion}
              pageNumber={currentPage}
              zoom={zoom}
              pdfFilter={prefs.pdfFilter}
              searchQuery={searchQuery}
              smartArabic={prefs.normalizeArabicSearch}
              isActiveSearchPage={currentPage === activeSearchPage}
              isPriority
              annotations={annotationsByPage.get(currentPage) || []}
              toolSettings={toolSettings}
              selectedAnnotationId={selectedAnnotationId}
              onSelectAnnotation={onSelectAnnotation}
              onAddAnnotation={onAddAnnotation}
              onUpdateAnnotation={onUpdateAnnotation}
              onDeleteAnnotation={onDeleteAnnotation}
              onRequestLinkUrl={onRequestLinkUrl}
              registerRef={registerRef}
            />
          ) : (
            pagesArray.map((pNum) => (
              <PdfPageCanvas
                key={pNum}
                pdfDoc={pdfDoc}
                nativePdfVersion={nativePdfVersion}
                pageNumber={pNum}
                zoom={zoom}
                pdfFilter={prefs.pdfFilter}
                searchQuery={searchQuery}
                smartArabic={prefs.normalizeArabicSearch}
                isActiveSearchPage={pNum === activeSearchPage}
                isPriority={Math.abs(pNum - currentPage) <= 1}
                annotations={annotationsByPage.get(pNum) || []}
                toolSettings={toolSettings}
                selectedAnnotationId={selectedAnnotationId}
                onSelectAnnotation={onSelectAnnotation}
                onAddAnnotation={onAddAnnotation}
                onUpdateAnnotation={onUpdateAnnotation}
                onDeleteAnnotation={onDeleteAnnotation}
                onRequestLinkUrl={onRequestLinkUrl}
                onVisible={handleVisible}
                registerRef={registerRef}
              />
            ))
          )}
        </main>

        {!focusMode && (
          <WhiteboardPanel
            open={showWhiteboard}
            strokes={whiteboardStrokes}
            onChangeStrokes={onChangeWhiteboard}
            onToggle={() => setShowWhiteboard((v) => !v)}
          />
        )}

        {focusMode && (
          <button
            className="fullscreen-exit-btn"
            onClick={() => setFocusMode(false)}
            title="إنهاء ملء الشاشة"
          >
            <X size={16} />
            إظهار الأشرطة
          </button>
        )}
      </div>
    </div>
  );
};
