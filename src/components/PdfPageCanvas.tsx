import React, { useEffect, useRef, useState } from 'react';
import type { PDFDocProxy } from '../utils/pdfEngine';
import type { PageAnnotation, PdfReadingFilter, ToolSettings } from '../types';
import { normalizeText } from '../utils/arabicSearch';
import { AnnotationLayer } from './AnnotationLayer';

interface PdfPageCanvasProps {
  pdfDoc: PDFDocProxy;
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
        rootMargin: '260px 0px',
        threshold: [0.01, 0.35],
      },
    );

    io.observe(el);
    return () => io.disconnect();
  }, [pageNumber, onVisible]);

  // رسم الصفحة دفعة واحدة (بدون استدعاء getPage مرتين) مع تحديد DPR ذكي للأندرويد والموبايل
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

        const canvas = canvasRef.current;
        if (!canvas) return;

        // تقليل استهلاك الذاكرة وGPU على الشاشات الصغيرة مع إبقاء الوضوح عاليًا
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

        // تأجيل بناء طبقة النص حتى بعد ظهور الصورة فورًا + استخدام DocumentFragment لمنع البطء
        const buildTextLayer = async () => {
          if (cancelled) return;
          const textLayer = textLayerRef.current;
          if (!textLayer) return;

          const trimmedQuery = searchQuery.trim();
          // إذا لم يكن هناك بحث نشط وكانت أداة الكتابة مفعّلة لا نحتاج لبناء آلاف عناصر DOM
          if (!trimmedQuery && toolSettings.tool !== 'read') {
            textLayer.innerHTML = '';
            return;
          }

          let items = cachedTextItemsRef.current;
          if (!items) {
            const content = await page.getTextContent();
            if (cancelled) return;
            items = content.items;
            cachedTextItemsRef.current = items;
          }

          const normQuery = trimmedQuery ? normalizeText(trimmedQuery, smartArabic) : '';
          const frag = document.createDocumentFragment();
          const maxSpans = normQuery ? 2500 : 1200;
          let added = 0;

          for (const rawItem of items) {
            if (added >= maxSpans) break;
            const item = rawItem as { str?: string; transform: number[]; width?: number };
            if (!item.str) continue;

            const cleanStr = item.str.normalize('NFKC');
            if (normQuery) {
              const normItem = normalizeText(cleanStr, smartArabic);
              if (!normItem.includes(normQuery)) continue;
            }

            const [a, b, , , e, f] = item.transform;
            const fontHeight = Math.hypot(a, b) * zoom;
            const viewPoint = viewport.convertToViewportPoint(e, f);

            const span = document.createElement('span');
            span.textContent = cleanStr;
            span.style.left = `${viewPoint[0]}px`;
            span.style.top = `${viewPoint[1] - fontHeight * 0.85}px`;
            span.style.fontSize = `${Math.max(4, fontHeight)}px`;

            if (/[\u0600-\u06FF]/.test(cleanStr)) {
              span.dir = 'rtl';
            }
            if (normQuery) {
              span.className = isActiveSearchPage ? 'search-hit-active' : 'search-hit';
            }

            frag.appendChild(span);
            added++;
          }

          textLayer.innerHTML = '';
          textLayer.appendChild(frag);
        };

        idleTimer = window.setTimeout(() => {
          buildTextLayer().catch(() => {});
        }, searchQuery.trim() ? 0 : 180);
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
        try {
          renderTask.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, [pdfDoc, pageNumber, zoom, inView, isPriority, searchQuery, smartArabic, isActiveSearchPage, toolSettings.tool]);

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
      <canvas ref={canvasRef} />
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
