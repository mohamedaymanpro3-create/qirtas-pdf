import React, { useEffect, useRef, useState } from 'react';
import type { PDFDocProxy } from '../utils/pdfEngine';
import type { PageAnnotation, PdfReadingFilter, ToolSettings } from '../types';
import { normalizeText } from '../utils/arabicSearch';
import { AnnotationLayer } from './AnnotationLayer';

interface PdfPageCanvasProps {
  pdfDoc: PDFDocProxy;
  nativePdfVersion?: number;
  pageNumber: number; // 1-based
  zoom: number;
  pdfFilter: PdfReadingFilter;
  searchQuery: string;
  smartArabic: boolean;
  isActiveSearchPage: boolean;
  isPriority?: boolean;
  annotations: PageAnnotation[];
  toolSettings: ToolSettings;
  selectedAnnotationId: string | null;
  onSelectAnnotation: (id: string | null) => void;
  onAddAnnotation: (ann: PageAnnotation) => void;
  onUpdateAnnotation: (id: string, patch: Partial<PageAnnotation>) => void;
  onDeleteAnnotation: (id: string) => void;
  onRequestLinkUrl: (pageNumber: number, rect: { x: number; y: number; width: number; height: number }) => void;
  onVisible?: (pageNumber: number) => void;
  registerRef?: (pageNumber: number, el: HTMLDivElement | null) => void;
}

const PdfPageCanvasInner: React.FC<PdfPageCanvasProps> = ({
  pdfDoc,
  nativePdfVersion = 0,
  pageNumber,
  zoom,
  pdfFilter,
  searchQuery,
  smartArabic,
  isActiveSearchPage,
  isPriority = false,
  annotations,
  toolSettings,
  selectedAnnotationId,
  onSelectAnnotation,
  onAddAnnotation,
  onUpdateAnnotation,
  onDeleteAnnotation,
  onRequestLinkUrl,
  onVisible,
  registerRef,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);
  const cachedTextItemsRef = useRef<unknown[] | null>(null);

  const [inView, setInView] = useState(isPriority);
  const [size, setSize] = useState<{ width: number; height: number }>({
    width: Math.round(595 * zoom),
    height: Math.round(842 * zoom),
  });

  const useNativeImg = nativePdfVersion > 0;
  // دقة متوازنة وفائقة الوضوح لصور Android PdfRenderer (مع تحديد سقف للسرعة)
  const nativeScale = Math.max(1.2, Math.min(2.2, zoom * 1.6));
  const nativeImgUrl =
    useNativeImg && (inView || isPriority)
      ? `/__native_pdf/page?num=${pageNumber}&scale=${nativeScale.toFixed(2)}&v=${nativePdfVersion}`
      : null;

  useEffect(() => {
    cachedTextItemsRef.current = null;
  }, [pdfDoc, pageNumber]);

  useEffect(() => {
    if (registerRef) {
      registerRef(pageNumber, containerRef.current);
      return () => registerRef(pageNumber, null);
    }
  }, [pageNumber, registerRef]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setInView(true);
            if (entry.intersectionRatio >= 0.35 && onVisible) {
              onVisible(pageNumber);
            }
          }
        }
      },
      {
        rootMargin: '320px 0px',
        threshold: [0.01, 0.35],
      },
    );

    io.observe(el);
    return () => io.disconnect();
  }, [pageNumber, onVisible]);

  // حساب أبعاد الصفحة + رسم PDF.js عند عدم توفر Android PdfRenderer الأصلي
  useEffect(() => {
    if (!inView && !isPriority) return;
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;
    let idleTimer: number | null = null;

    (async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        const viewport = page.getViewport({ scale: zoom });
        const cssW = Math.floor(viewport.width);
        const cssH = Math.floor(viewport.height);
        setSize((prev) => (prev.width === cssW && prev.height === cssH ? prev : { width: cssW, height: cssH }));

        // في تطبيق الأندرويد الأصلي: نعرض الصورة مباشرة من PdfRenderer بدون أي رسم PDF.js على الكانفس!
        if (!useNativeImg) {
          const canvas = canvasRef.current;
          if (!canvas) return;

          const rawDpr = window.devicePixelRatio || 1;
          const dprCap = window.innerWidth <= 768 ? 1.5 : 2;
          const dpr = Math.min(rawDpr, dprCap);

          canvas.width = Math.floor(cssW * dpr);
          canvas.height = Math.floor(cssH * dpr);
          canvas.style.width = `${cssW}px`;
          canvas.style.height = `${cssH}px`;

          const ctx = canvas.getContext('2d', { alpha: false });
          if (!ctx) return;
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, cssW, cssH);

          renderTask = page.render({
            canvasContext: ctx,
            viewport,
            canvas,
          });
          await renderTask.promise;
          if (cancelled) return;
        }

        // نبني طبقة تظليل البحث فقط عند وجود كلمة بحث نشطة (أسرع بكثير ولا تشوّه العرض!)
        const textLayer = textLayerRef.current;
        if (!textLayer) return;
        const trimmedQuery = searchQuery.trim();
        if (!trimmedQuery) {
          textLayer.innerHTML = '';
          return;
        }

        const buildHighlights = async () => {
          if (cancelled) return;
          let items = cachedTextItemsRef.current;
          if (!items) {
            const content = await page.getTextContent();
            if (cancelled) return;
            items = content.items;
            cachedTextItemsRef.current = items;
          }

          const normQuery = normalizeText(trimmedQuery, smartArabic);
          const frag = document.createDocumentFragment();
          for (const rawItem of items) {
            const item = rawItem as { str?: string; transform: number[]; width?: number };
            if (!item.str) continue;
            const cleanStr = item.str.normalize('NFKC');
            const normItem = normalizeText(cleanStr, smartArabic);
            if (!normItem.includes(normQuery)) continue;

            const [a, b, , , e, f] = item.transform;
            const fontHeight = Math.hypot(a, b) * zoom;
            const viewPoint = viewport.convertToViewportPoint(e, f);

            const span = document.createElement('span');
            span.textContent = cleanStr;
            span.style.left = `${viewPoint[0]}px`;
            span.style.top = `${viewPoint[1] - fontHeight * 0.85}px`;
            span.style.fontSize = `${Math.max(4, fontHeight)}px`;
            span.className = isActiveSearchPage ? 'search-hit-active' : 'search-hit';
            frag.appendChild(span);
          }
          textLayer.innerHTML = '';
          textLayer.appendChild(frag);
        };

        idleTimer = window.setTimeout(() => {
          buildHighlights().catch(() => {});
        }, 0);
      } catch (err) {
        if ((err as { name?: string })?.name !== 'RenderingCancelledException') {
          // ignore transient cancellations
        }
      }
    })();

    return () => {
      cancelled = true;
      if (idleTimer !== null) window.clearTimeout(idleTimer);
      if (renderTask) {
        try { renderTask.cancel(); } catch { /* ignore */ }
      }
    };
  }, [pdfDoc, useNativeImg, pageNumber, zoom, inView, isPriority, searchQuery, smartArabic, isActiveSearchPage]);

  const filterClass =
    pdfFilter === 'night'
      ? 'filter-night'
      : pdfFilter === 'sepia'
        ? 'filter-sepia'
        : '';

  return (
    <div
      ref={containerRef}
      className={`pdf-page-shell ${filterClass}`}
      style={{ width: size.width, height: size.height }}
      data-page-number={pageNumber}
    >
      {useNativeImg ? (
        nativeImgUrl && (
          <img
            src={nativeImgUrl}
            alt={`صفحة ${pageNumber}`}
            draggable={false}
            style={{ width: '100%', height: '100%', display: 'block', objectFit: 'fill' }}
          />
        )
      ) : (
        <canvas ref={canvasRef} />
      )}
      <div ref={textLayerRef} className="pdf-text-layer" aria-hidden="true" />
      <AnnotationLayer
        pageNumber={pageNumber}
        width={size.width}
        height={size.height}
        annotations={annotations}
        toolSettings={toolSettings}
        selectedId={selectedAnnotationId}
        onSelect={onSelectAnnotation}
        onAddAnnotation={onAddAnnotation}
        onUpdateAnnotation={onUpdateAnnotation}
        onDeleteAnnotation={onDeleteAnnotation}
        onRequestLinkUrl={(rect) => onRequestLinkUrl(pageNumber, rect)}
      />
      <div className="pdf-page-label">صفحة {pageNumber}</div>
    </div>
  );
};

export const PdfPageCanvas = React.memo(PdfPageCanvasInner);
