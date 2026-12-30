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
  Brush,
  Pencil,
  Quote,
  Presentation,
  Columns2,
  GalleryHorizontal,
  FlipHorizontal2,
  Smartphone,
  Camera,
  Star,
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
  QuoteItem,
  SearchMatch,
  SidebarTab,
  StoredDocumentMeta,
  ToolSettings,
  ViewMode,
  WhiteboardPage,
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
  whiteboardPages: WhiteboardPage[];
  quotes: QuoteItem[];
  toolSettings: ToolSettings;
  selectedAnnotationId: string | null;
  canUndoPage: boolean;
  canUndoAnn: boolean;
  canRedoAnn: boolean;
  isSaving: boolean;
  onBackHome: () => void;
  onRename: (name: string) => void;
  onToggleFavorite: () => void;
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
  onChangeWhiteboardPages: (pages: WhiteboardPage[]) => void;
  onInsertBoardAsPage: (dataUrl: string) => void;
  onAddQuote: (pageNumber: number, text: string, note: string, color: string) => void;
  onDeleteQuote: (id: string) => void;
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
  onOpenAi: (pageNumber: number, selectedText?: string) => void;
  onOpenProTools: () => void;
  onOpenScanner: () => void;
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
  whiteboardPages,
  quotes,
  toolSettings,
  selectedAnnotationId,
  canUndoPage,
  canUndoAnn,
  canRedoAnn,
  isSaving,
  onBackHome,
  onRename,
  onToggleFavorite,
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
  onChangeWhiteboardPages,
  onInsertBoardAsPage,
  onAddQuote,
  onDeleteQuote,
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
  onOpenAi,
  onOpenProTools,
  onOpenScanner,
  onOpenAbout,
}) => {
  const totalPages = pdfDoc.numPages;
  const [currentPage, setCurrentPage] = useState(
    Math.max(1, Math.min(totalPages, meta.lastPage || 1)),
  );
  const [pageInput, setPageInput] = useState(String(currentPage));
  const [zoom, setZoom] = useState(meta.lastZoom || 1.1);
  const [pinchPreviewScale, setPinchPreviewScale] = useState(1);
  const [viewRotation, setViewRotation] = useState<0 | 90 | 180 | 270>(0);
  const [orientationMode, setOrientationMode] = useState<'auto' | 'portrait' | 'landscape'>('auto');

  const cycleOrientation = () => {
    const next: 'auto' | 'portrait' | 'landscape' =
      orientationMode === 'auto' ? 'portrait' : orientationMode === 'portrait' ? 'landscape' : 'auto';
    setOrientationMode(next);
    const bridge = (window as unknown as { QirtasAndroid?: { setOrientation?: (m: string) => void } }).QirtasAndroid;
    if (bridge?.setOrientation) {
      bridge.setOrientation(next);
    } else {
      const so = (screen as unknown as { orientation?: { lock?: (m: string) => Promise<void>; unlock?: () => void } }).orientation;
      if (so) {
        if (next === 'auto') {
          try { so.unlock?.(); } catch { /* ignore */ }
        } else {
          so.lock?.(next).catch(() => {});
        }
      }
    }
  };
  const [sidebarOpen, setSidebarOpen] = useState(window.innerWidth > 900);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('thumbnails');
  const [showWhiteboard, setShowWhiteboard] = useState(false);
  const [inkToolbarOpen, setInkToolbarOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const [shapeMenuOpen, setShapeMenuOpen] = useState(false);
  const [penMenuOpen, setPenMenuOpen] = useState(false);
  const [viewModeMenuOpen, setViewModeMenuOpen] = useState(false);
  const [bookmarkTitle, setBookmarkTitle] = useState('');
  const [quoteText, setQuoteText] = useState('');
  const [quoteNote, setQuoteNote] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);

  const [dragPageIdx, setDragPageIdx] = useState<number | null>(null);
  const [overPageIdx, setOverPageIdx] = useState<number | null>(null);

  const viewportRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const pinchRef = useRef<{ dist: number; startZoom: number; lastScale: number } | null>(null);
  const swipeRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const lastTapRef = useRef<number>(0);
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
      const vp = viewportRef.current;
      const ratioY =
        vp && vp.scrollHeight > vp.clientHeight
          ? (vp.scrollTop + vp.clientHeight * 0.5) / vp.scrollHeight
          : 0;
      const ratioX =
        vp && vp.scrollWidth > vp.clientWidth
          ? (vp.scrollLeft + vp.clientWidth * 0.5) / vp.scrollWidth
          : 0.5;

      setZoom(clamped);
      onZoomChange(clamped);

      if (vp) {
        requestAnimationFrame(() => {
          if (vp.scrollHeight > vp.clientHeight) {
            vp.scrollTop = Math.max(0, ratioY * vp.scrollHeight - vp.clientHeight * 0.5);
          }
          if (vp.scrollWidth > vp.clientWidth) {
            vp.scrollLeft = Math.max(0, ratioX * vp.scrollWidth - vp.clientWidth * 0.5);
          }
        });
      }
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
      } else if (e.key === 'Home') {
        e.preventDefault();
        goToPage(1);
      } else if (e.key === 'End') {
        e.preventDefault();
        goToPage(totalPages);
      } else if (e.key === ' ' && prefs.viewMode !== 'continuous') {
        e.preventDefault();
        goToPage(currentPage + (prefs.viewMode === 'spread' ? 2 : 1));
      } else if (e.key === 'ArrowLeft') {
        if (prefs.viewMode !== 'continuous') {
          e.preventDefault();
          // في الواجهة العربية RTL: السهم الأيسر يتقدم للصفحة التالية
          goToPage(currentPage + (prefs.viewMode === 'spread' ? 2 : 1));
        }
      } else if (e.key === 'ArrowRight') {
        if (prefs.viewMode !== 'continuous') {
          e.preventDefault();
          goToPage(currentPage - (prefs.viewMode === 'spread' ? 2 : 1));
        }
      } else if (e.key === 'ArrowDown' || e.key === 'PageDown') {
        if (prefs.viewMode !== 'continuous') {
          e.preventDefault();
          goToPage(currentPage + (prefs.viewMode === 'spread' ? 2 : 1));
        }
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        if (prefs.viewMode !== 'continuous') {
          e.preventDefault();
          goToPage(currentPage - (prefs.viewMode === 'spread' ? 2 : 1));
        }
      } else if (e.key === 'Escape' && focusMode) {
        setFocusMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canUndoAnn, onUndoAnn, onRedoAnn, onExportPdf, selectedAnnotationId, onDeleteAnnotation, onSelectAnnotation, prefs.viewMode, currentPage, totalPages, goToPage, focusMode]);

  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      setZoomSafe(zoom + (e.deltaY < 0 ? 0.12 : -0.12));
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      swipeRef.current = null;
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY,
      );
      pinchRef.current = { dist, startZoom: zoom, lastScale: 1 };
      return;
    }
    if (e.touches.length === 1 && toolSettings.tool === 'read') {
      const t = e.touches[0];
      swipeRef.current = { x: t.clientX, y: t.clientY, t: Date.now() };
      const now = Date.now();
      if (now - lastTapRef.current < 270) {
        // نقر مزدوج للتكبير السريع
        lastTapRef.current = 0;
        setZoomSafe(zoom < 1.35 ? 1.75 : window.innerWidth <= 560 ? 0.85 : 1.05);
      } else {
        lastTapRef.current = now;
      }
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchRef.current && pinchRef.current.dist > 10) {
      e.preventDefault();
      const nextDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY,
      );
      const rawRatio = nextDist / pinchRef.current.dist;
      const clampedScale = Math.max(0.5 / pinchRef.current.startZoom, Math.min(3.0 / pinchRef.current.startZoom, rawRatio));
      pinchRef.current.lastScale = clampedScale;
      // معاينة CSS سريعة جدًا 60fps بدون إعادة رسم الصفحات أثناء الحركة!
      setPinchPreviewScale(clampedScale);
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (pinchRef.current && e.touches.length < 2) {
      const finalZoom = pinchRef.current.startZoom * pinchRef.current.lastScale;
      pinchRef.current = null;
      setPinchPreviewScale(1);
      if (Math.abs(finalZoom - zoom) > 0.02) {
        setZoomSafe(finalZoom);
      }
      return;
    }

    if (swipeRef.current && e.changedTouches.length === 1 && prefs.viewMode === 'single' && toolSettings.tool === 'read') {
      const dx = e.changedTouches[0].clientX - swipeRef.current.x;
      const dy = e.changedTouches[0].clientY - swipeRef.current.y;
      const dt = Date.now() - swipeRef.current.t;
      swipeRef.current = null;
      if (dt < 450 && Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        // تقليب بالسحب RTL: سحب لليمين = الصفحة التالية، سحب لليسار = السابقة
        if (dx > 0) goToPage(currentPage + 1);
        else goToPage(currentPage - 1);
      }
    } else if (e.touches.length === 0) {
      swipeRef.current = null;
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
    warm: 'ورق دافئ مريح',
    sepia: 'سيبيا كلاسيكي',
    green: 'أخضر لحماية العين',
    'dark-gray': 'داكن ناعم',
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
        setPenMenuOpen(false);
        setViewModeMenuOpen(false);
      }}
    >
      {/* الشريط العلوي الموحّد والبسيط */}
      <header className="reader-toolbar">
        <div className="toolbar-group">
          <button className="icon-btn" onClick={onBackHome} title="العودة للمكتبة (يظل الكتاب محفوظًا)" aria-label="العودة للمكتبة">
            <ArrowRight size={19} />
          </button>
          <button
            className={`icon-btn ${sidebarOpen ? 'active' : ''}`}
            onClick={() => {
              setSidebarOpen((v) => !v);
              if (window.innerWidth <= 900) setShowWhiteboard(false);
            }}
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
            {isSaving ? 'جارٍ الحفظ…' : 'محفوظ'}
          </span>
        </div>

        <div className="toolbar-group toolbar-group-actions">
          {inkToolbarOpen && (
            <>
              <button className="icon-btn" disabled={!canUndoAnn && !canUndoPage} onClick={() => (canUndoAnn ? onUndoAnn() : onUndoPage())} title="تراجع (Ctrl+Z)" aria-label="تراجع">
                <Undo2 size={17} />
              </button>
              <button className="icon-btn" disabled={!canRedoAnn} onClick={onRedoAnn} title="إعادة (Ctrl+Shift+Z)" aria-label="إعادة">
                <Redo2 size={17} />
              </button>
            </>
          )}

          <button
            className={`btn btn-sm ${inkToolbarOpen ? 'btn-primary' : 'btn-soft'}`}
            onClick={() => {
              const next = !inkToolbarOpen;
              setInkToolbarOpen(next);
              if (!next) pickTool('read');
              else if (toolSettings.tool === 'read') pickTool('pen');
            }}
            title="إظهار / إخفاء أدوات الكتابة والرسم"
          >
            <Pen size={14} />
            <span className="hide-sm">{inkToolbarOpen ? 'وضع القراءة' : 'كتابة'}</span>
          </button>

          <button
            className={`icon-btn ${showWhiteboard ? 'active' : ''}`}
            onClick={() => {
              setShowWhiteboard((v) => !v);
              if (window.innerWidth <= 900) setSidebarOpen(false);
            }}
            title="السبورة الجانبية / كاملة الشاشة"
            aria-label="السبورة"
          >
            <NotebookPen size={17} />
          </button>

          <div className="menu-wrap" onClick={(e) => e.stopPropagation()}>
            <button
              className={`icon-btn ${prefs.pdfFilter !== 'normal' ? 'active' : ''}`}
              onClick={() => {
                setFilterMenuOpen((v) => !v);
                setMoreMenuOpen(false);
                setViewModeMenuOpen(false);
              }}
              title="وضعيات القراءة المريحة والسطوع"
              aria-label="وضعيات القراءة"
            >
              <Eye size={17} />
            </button>
            {filterMenuOpen && (
              <div className="dropdown-menu" style={{ minWidth: 210, padding: 10 }}>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 4 }}>
                  وضعية القراءة المريحة
                </div>
                {(['normal', 'warm', 'sepia', 'green', 'dark-gray', 'night'] as PdfReadingFilter[]).map((f) => (
                  <button
                    key={f}
                    className={`dropdown-item ${prefs.pdfFilter === f ? 'active' : ''}`}
                    onClick={() => onUpdatePrefs({ pdfFilter: f })}
                  >
                    {filterLabels[f]}
                  </button>
                ))}
                <div className="dropdown-sep" />
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11.5, padding: '4px 6px' }}>
                  <span>السطوع المريح: {Math.round((prefs.readingDimmer ?? 1) * 100)}%</span>
                  <input
                    type="range"
                    min={0.45}
                    max={1}
                    step={0.05}
                    value={prefs.readingDimmer ?? 1}
                    onChange={(e) => onUpdatePrefs({ readingDimmer: Number(e.target.value) })}
                  />
                </label>
              </div>
            )}
          </div>

          <button
            className="icon-btn"
            onClick={onToggleFavorite}
            title={meta.isFavorite ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}
            aria-label="المفضلة"
          >
            <Star
              size={17}
              fill={meta.isFavorite ? 'var(--amber)' : 'none'}
              color={meta.isFavorite ? 'var(--amber)' : 'currentColor'}
            />
          </button>

          <button className="icon-btn" onClick={() => { setSidebarOpen(true); setSidebarTab('search'); }} title="بحث (Ctrl+F)" aria-label="بحث">
            <Search size={18} />
          </button>

          <button
            className="icon-btn"
            onClick={() => onOpenAi(currentPage, window.getSelection()?.toString() || '')}
            title="المساعد الذكي (تفسير وتلخيص بدون مفتاح)"
            aria-label="المساعد الذكي"
          >
            <Sparkles size={17} color="var(--accent)" />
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

          <button
            className="icon-btn hide-sm"
            onClick={() => {
              setFocusMode(true);
              setSidebarOpen(false);
              setShowWhiteboard(false);
            }}
            title="عرض PDF على كامل الشاشة"
            aria-label="ملء الشاشة"
          >
            <Maximize2 size={16} />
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
                <button className="dropdown-item" onClick={() => { setMoreMenuOpen(false); onOpenAi(currentPage, window.getSelection()?.toString() || ''); }}>
                  <Sparkles size={15} color="var(--accent)" /> المساعد الذكي (تفسير / تلخيص)
                </button>
                <button className="dropdown-item" onClick={() => { setMoreMenuOpen(false); setSidebarOpen(true); setSidebarTab('quotes'); }}>
                  <Quote size={15} /> الاقتباسات والملاحظات
                </button>
                <button className="dropdown-item" onClick={() => { setMoreMenuOpen(false); onOpenProTools(); }}>
                  <Presentation size={15} /> العرض التقديمي والتسجيل (OBS)
                </button>
                <button className="dropdown-item" onClick={() => { setMoreMenuOpen(false); onOpenScanner(); }}>
                  <Camera size={15} color="var(--accent)" /> الماسح الضوئي بالكاميرا (Scan)
                </button>
                <div className="dropdown-sep" />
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

      {/* شريط الكتابة والتعديل (يظهر عند الضغط على زر كتابة فقط لتخفيف التزاحم) */}
      {inkToolbarOpen && (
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
        <div className="menu-wrap">
          <button
            className={`tool-chip ${['pencil', 'brush', 'marker', 'neon', 'dashed'].includes(toolSettings.tool) ? 'active' : ''}`}
            onClick={() => setPenMenuOpen((v) => !v)}
            title="أقلام إضافية (رصاص، فرشاة، ماركر، نيون، متقطع)"
          >
            <Brush size={14} /> أقلام+
          </button>
          {penMenuOpen && (
            <div className="dropdown-menu" style={{ minWidth: 165, position: 'fixed', top: 102 }}>
              <button className="dropdown-item" onClick={() => { pickTool('pencil'); setPenMenuOpen(false); }}>
                <Pencil size={14} /> قلم رصاص
              </button>
              <button className="dropdown-item" onClick={() => { pickTool('brush'); setPenMenuOpen(false); }}>
                <Brush size={14} /> فرشاة فنية
              </button>
              <button className="dropdown-item" onClick={() => { pickTool('marker'); setPenMenuOpen(false); }}>
                <Pen size={14} /> ماركر عريض
              </button>
              <button className="dropdown-item" onClick={() => { pickTool('neon'); setPenMenuOpen(false); }}>
                <Sparkles size={14} /> قلم نيون مضيء
              </button>
              <button className="dropdown-item" onClick={() => { pickTool('dashed'); setPenMenuOpen(false); }}>
                <Minus size={14} /> خط متقطع
              </button>
            </div>
          )}
        </div>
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
          <input
            type="color"
            value={toolSettings.color}
            onChange={(e) => onUpdateToolSettings({ color: e.target.value })}
            title="اختيار أي لون مخصص"
            style={{ width: 22, height: 22, padding: 0, border: 'none', background: 'none', cursor: 'pointer' }}
          />
        </div>

        <div className="pen-size-stepper" title="حجم القلم الثابت (محفوظ تلقائيًا)">
          <button
            type="button"
            className="pen-step-btn"
            onClick={() => {
              const step = toolSettings.size <= 3 ? 0.5 : 1;
              const next = Math.max(0.5, Number((toolSettings.size - step).toFixed(1)));
              onUpdateToolSettings({ size: next });
            }}
            title="تصغير حجم القلم"
            aria-label="تصغير حجم القلم"
          >
            −
          </button>
          <span className="pen-size-badge">{toolSettings.size}px</span>
          <button
            type="button"
            className="pen-step-btn"
            onClick={() => {
              const step = toolSettings.size < 3 ? 0.5 : 1;
              const next = Math.min(30, Number((toolSettings.size + step).toFixed(1)));
              onUpdateToolSettings({ size: next });
            }}
            title="تكبير حجم القلم"
            aria-label="تكبير حجم القلم"
          >
            +
          </button>
          {[1, 2, 4, 8].map((preset) => (
            <button
              key={preset}
              type="button"
              className={`pen-preset-btn ${toolSettings.size === preset ? 'active' : ''}`}
              onClick={() => onUpdateToolSettings({ size: preset })}
              title={`تثبيت حجم القلم على ${preset}`}
            >
              {preset}
            </button>
          ))}
          <input
            type="range"
            min={0.5}
            max={30}
            step={0.5}
            value={toolSettings.size}
            onChange={(e) => onUpdateToolSettings({ size: Number(e.target.value) })}
            style={{ width: 92 }}
            aria-label="شريط حجم القلم"
          />
        </div>

        <label className="hide-sm" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }} title="شفافية الحبر">
          <span>{Math.round((toolSettings.opacity ?? 1) * 100)}%</span>
          <input
            type="range"
            min={0.15}
            max={1}
            step={0.05}
            value={toolSettings.opacity ?? 1}
            onChange={(e) => onUpdateToolSettings({ opacity: Number(e.target.value) })}
            style={{ width: 52 }}
          />
        </label>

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
      )}

      {/* مساحة العمل */}
      <div className="reader-body">
        {sidebarOpen && <div className="curtain-backdrop" onClick={() => setSidebarOpen(false)} />}
        <div className={`sidebar-curtain-wrap ${sidebarOpen && !focusMode ? 'open' : ''}`}>
          <aside className="reader-sidebar" aria-label="اللوحة الجانبية">
              <div className="sidebar-tabs" style={{ gridTemplateColumns: 'repeat(5, 1fr)' }}>
                <button className={`sidebar-tab ${sidebarTab === 'thumbnails' ? 'active' : ''}`} onClick={() => setSidebarTab('thumbnails')} style={{ fontSize: 10.5 }}>
                  الصفحات
                </button>
                <button className={`sidebar-tab ${sidebarTab === 'bookmarks' ? 'active' : ''}`} onClick={() => setSidebarTab('bookmarks')} style={{ fontSize: 10.5 }}>
                  العلامات
                </button>
                <button className={`sidebar-tab ${sidebarTab === 'quotes' ? 'active' : ''}`} onClick={() => setSidebarTab('quotes')} style={{ fontSize: 10.5 }}>
                  اقتباسات
                </button>
                <button className={`sidebar-tab ${sidebarTab === 'search' ? 'active' : ''}`} onClick={() => setSidebarTab('search')} style={{ fontSize: 10.5 }}>
                  بحث
                </button>
                <button className={`sidebar-tab ${sidebarTab === 'layers' ? 'active' : ''}`} onClick={() => setSidebarTab('layers')} style={{ fontSize: 10.5 }}>
                  طبقات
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

                {sidebarTab === 'quotes' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>
                      إضافة اقتباس من صفحة {currentPage}
                    </div>
                    <textarea
                      className="input"
                      rows={3}
                      placeholder="الصق النص المقتبس أو اكتبه هنا…"
                      value={quoteText}
                      onChange={(e) => setQuoteText(e.target.value)}
                      style={{ paddingTop: 6, paddingBottom: 6, fontSize: 12.5, resize: 'vertical' }}
                    />
                    <input
                      className="input"
                      style={{ height: 32, fontSize: 12 }}
                      placeholder="ملاحظة أو تعليق (اختياري)…"
                      value={quoteNote}
                      onChange={(e) => setQuoteNote(e.target.value)}
                    />
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        className="btn btn-primary btn-sm"
                        style={{ flex: 1 }}
                        onClick={() => {
                          const txt = quoteText.trim() || (window.getSelection()?.toString() || '').trim();
                          if (!txt) return;
                          onAddQuote(currentPage, txt, quoteNote.trim(), '#0f6b5d');
                          setQuoteText('');
                          setQuoteNote('');
                        }}
                      >
                        <Quote size={13} /> حفظ الاقتباس
                      </button>
                      {quotes.length > 0 && (
                        <button
                          className="btn btn-soft btn-sm"
                          title="تصدير الاقتباسات كملف نصي"
                          onClick={() => {
                            const content = quotes
                              .map((q) => `[صفحة ${q.pageNumber} — ${q.docName}]\n"${q.text}"${q.note ? `\nملاحظة: ${q.note}` : ''}\n`)
                              .join('\n---\n\n');
                            const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = `اقتباسات-${meta.name.replace(/\.pdf$/i, '')}.txt`;
                            a.click();
                            URL.revokeObjectURL(url);
                          }}
                        >
                          <Download size={13} />
                        </button>
                      )}
                    </div>

                    <div className="outline-section-title">اقتباساتي ({quotes.length})</div>
                    {quotes.length === 0 ? (
                      <div className="empty-recent" style={{ padding: 12, fontSize: 12 }}>
                        لا توجد اقتباسات محفوظة بعد. يمكنك نسخ أي جملة وحفظها هنا أو استخدام المساعد الذكي.
                      </div>
                    ) : (
                      quotes.map((q) => (
                        <div
                          key={q.id}
                          style={{
                            background: 'var(--bg-elevated)',
                            border: '1px solid var(--border)',
                            borderRight: `3px solid ${q.color || 'var(--accent)'}`,
                            borderRadius: 8,
                            padding: 9,
                            fontSize: 12,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 4,
                            cursor: 'pointer',
                          }}
                          onClick={() => goToPage(q.pageNumber)}
                        >
                          <div style={{ lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>«{q.text}»</div>
                          {q.note && (
                            <div style={{ color: 'var(--text-secondary)', fontSize: 11.5 }}>{q.note}</div>
                          )}
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 2 }}>
                            <span style={{ fontSize: 10.5, color: 'var(--accent)', fontWeight: 700 }}>
                              ص {q.pageNumber}
                            </span>
                            <div style={{ display: 'flex', gap: 2 }} onClick={(e) => e.stopPropagation()}>
                              <button
                                className="thumb-mini-btn"
                                title="نسخ"
                                onClick={() => navigator.clipboard.writeText(q.text)}
                              >
                                <Copy size={12} />
                              </button>
                              <button
                                className="thumb-mini-btn"
                                title="شرح بالذكاء الاصطناعي"
                                onClick={() => onOpenAi(q.pageNumber, q.text)}
                              >
                                <Sparkles size={12} color="var(--accent)" />
                              </button>
                              <button
                                className="thumb-mini-btn danger"
                                title="حذف"
                                onClick={() => onDeleteQuote(q.id)}
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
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
          className={`pdf-viewport view-${prefs.viewMode}`}
          style={{
            filter: (prefs.readingDimmer ?? 1) < 0.99 ? `brightness(${prefs.readingDimmer})` : undefined,
          }}
          onWheel={handleWheel}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchEnd}
        >
          <div
            className={`pdf-pages-stage stage-${prefs.viewMode}`}
            style={{
              transform: `${pinchPreviewScale !== 1 ? `scale(${pinchPreviewScale}) ` : ''}${viewRotation !== 0 ? `rotate(${viewRotation}deg)` : ''}`.trim() || undefined,
              transformOrigin: 'center center',
              transition: pinchPreviewScale !== 1 ? 'none' : 'transform 160ms ease',
            }}
          >
            {prefs.viewMode === 'single' ? (
              <div className="single-page-wrap">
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
                {toolSettings.tool === 'read' && (
                  <>
                    <button
                      className="page-tap-zone right"
                      onClick={() => goToPage(currentPage - 1)}
                      disabled={currentPage <= 1}
                      aria-label="الصفحة السابقة"
                    />
                    <button
                      className="page-tap-zone left"
                      onClick={() => goToPage(currentPage + 1)}
                      disabled={currentPage >= totalPages}
                      aria-label="الصفحة التالية"
                    />
                  </>
                )}
              </div>
            ) : prefs.viewMode === 'spread' ? (
              <div className="spread-page-wrap">
                {[currentPage, currentPage + 1]
                  .filter((p) => p <= totalPages)
                  .map((pNum) => (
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
                      isPriority
                      annotations={annotationsByPage.get(pNum) || []}
                      toolSettings={toolSettings}
                      selectedAnnotationId={selectedAnnotationId}
                      onSelectAnnotation={onSelectAnnotation}
                      onAddAnnotation={onAddAnnotation}
                      onUpdateAnnotation={onUpdateAnnotation}
                      onDeleteAnnotation={onDeleteAnnotation}
                      onRequestLinkUrl={onRequestLinkUrl}
                      registerRef={registerRef}
                    />
                  ))}
              </div>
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
          </div>
        </main>

        {/* شريط التكبير والتقليب المنفصل أسفل الشاشة (على غرار Adobe / Chrome) */}
        {!focusMode && (
          <div className="floating-zoom-nav" onClick={(e) => e.stopPropagation()}>
            <button
              className="icon-btn"
              style={{ width: 30, height: 30 }}
              disabled={currentPage <= 1}
              onClick={() => goToPage(currentPage - (prefs.viewMode === 'spread' ? 2 : 1))}
              title="الصفحة السابقة"
              aria-label="السابقة"
            >
              <ChevronRight size={17} />
            </button>
            <input
              className="page-input"
              style={{ width: 42, height: 28 }}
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
            <span className="page-total" style={{ fontSize: 12 }}>/ {totalPages}</span>
            <button
              className="icon-btn"
              style={{ width: 30, height: 30 }}
              disabled={currentPage >= totalPages}
              onClick={() => goToPage(currentPage + (prefs.viewMode === 'spread' ? 2 : 1))}
              title="الصفحة التالية"
              aria-label="التالية"
            >
              <ChevronLeft size={17} />
            </button>

            <div className="toolbar-divider" />

            <button className="icon-btn" style={{ width: 30, height: 30 }} onClick={() => setZoomSafe(zoom - 0.15)} title="تصغير" aria-label="تصغير">
              <ZoomOut size={16} />
            </button>
            <button className="zoom-label" style={{ minWidth: 46 }} onClick={() => setZoomSafe(1)} title="العودة إلى 100%">
              {Math.round(zoom * 100)}%
            </button>
            <button className="icon-btn" style={{ width: 30, height: 30 }} onClick={() => setZoomSafe(zoom + 0.15)} title="تكبير" aria-label="تكبير">
              <ZoomIn size={16} />
            </button>
            <button className="btn btn-ghost btn-sm hide-sm" style={{ height: 28, padding: '0 8px' }} onClick={fitWidth} title="ملاءمة العرض">
              عرض
            </button>
            <button className="btn btn-ghost btn-sm hide-md" style={{ height: 28, padding: '0 8px' }} onClick={fitPage} title="ملاءمة الصفحة">
              صفحة
            </button>

            <div className="toolbar-divider" />

            <div className="menu-wrap" onClick={(e) => e.stopPropagation()}>
              <button
                className="icon-btn"
                style={{ width: 30, height: 30 }}
                onClick={() => {
                  setViewModeMenuOpen((v) => !v);
                  setFilterMenuOpen(false);
                }}
                title="نمط العرض والتقليب"
                aria-label="نمط العرض والتقليب"
              >
                {prefs.viewMode === 'continuous' ? (
                  <ScrollText size={16} />
                ) : prefs.viewMode === 'horizontal' ? (
                  <GalleryHorizontal size={16} />
                ) : prefs.viewMode === 'spread' ? (
                  <Columns2 size={16} />
                ) : (
                  <FileIcon size={16} />
                )}
              </button>
              {viewModeMenuOpen && (
                <div className="dropdown-menu" style={{ minWidth: 195, bottom: 'calc(100% + 8px)', top: 'auto' }}>
                  {([
                    { id: 'continuous', label: 'عمودي متصل', icon: <ScrollText size={14} /> },
                    { id: 'single', label: 'صفحة واحدة (سحب/نقر)', icon: <FileIcon size={14} /> },
                    { id: 'horizontal', label: 'تقليب أفقي متتابع', icon: <GalleryHorizontal size={14} /> },
                    { id: 'spread', label: 'صفحتان (وضع الكتاب)', icon: <Columns2 size={14} /> },
                  ] as Array<{ id: ViewMode; label: string; icon: React.ReactNode }>).map((vm) => (
                    <button
                      key={vm.id}
                      className={`dropdown-item ${prefs.viewMode === vm.id ? 'active' : ''}`}
                      onClick={() => {
                        onUpdatePrefs({ viewMode: vm.id });
                        setViewModeMenuOpen(false);
                      }}
                    >
                      {vm.icon} {vm.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              className={`icon-btn ${viewRotation !== 0 ? 'active' : ''}`}
              style={{ width: 30, height: 30 }}
              onClick={() => setViewRotation((r) => (((r + 90) % 360) as 0 | 90 | 180 | 270))}
              title={`تدوير الشاشة (${viewRotation}°)`}
              aria-label="تدوير الشاشة"
            >
              <FlipHorizontal2 size={15} />
            </button>

            <button
              className={`icon-btn ${orientationMode !== 'auto' ? 'active' : ''}`}
              style={{ width: 30, height: 30 }}
              onClick={cycleOrientation}
              title={`اتجاه الهاتف: ${orientationMode === 'portrait' ? 'رأسي' : orientationMode === 'landscape' ? 'أفقي' : 'تلقائي'}`}
              aria-label="اتجاه الهاتف"
            >
              <Smartphone size={15} />
            </button>
          </div>
        )}

        {!focusMode && (
          <WhiteboardPanel
            open={showWhiteboard}
            pages={whiteboardPages}
            onChangePages={onChangeWhiteboardPages}
            onToggle={() => setShowWhiteboard((v) => !v)}
            onInsertBoardAsPage={onInsertBoardAsPage}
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
