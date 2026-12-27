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

export const PdfPageCanvas: React.FC<PdfPageCanvasProps> = ({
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

  const [inView, setInView] = useState(isPriority);
  const [size, setSize] = useState<{ width: number; height: number }>({
    width: Math.round(595 * zoom),
    height: Math.round(842 * zoom),
  });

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
        rootMargin: '420px 0px',
        threshold: [0.01, 0.35, 0.65],
      },
    );

    io.observe(el);
    return () => io.disconnect();
  }, [pageNumber, onVisible]);

  // حساب الأبعاد الدقيقة للصفحة عند تغيير التكبير أو المستند
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        const vp = page.getViewport({ scale: zoom });
        if (!cancelled) {
          setSize({
            width: Math.floor(vp.width),
            height: Math.floor(vp.height),
          });
        }
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pageNumber, zoom]);

  // رسم الصفحة + طبقة النص القابلة للتحديد والبحث
  useEffect(() => {
    if (!inView && !isPriority) return;
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

    (async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale: zoom });
        const canvas = canvasRef.current;
        if (!canvas) return;

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        renderTask = page.render({
          canvasContext: ctx,
          viewport,
          canvas,
        });

        await renderTask.promise;
        if (cancelled) return;

        // بناء طبقة النص للنسخ والتحديد والتظليل عند البحث
        const textLayer = textLayerRef.current;
        if (!textLayer) return;
        textLayer.innerHTML = '';

        const content = await page.getTextContent();
        if (cancelled) return;

        const normQuery = searchQuery.trim()
          ? normalizeText(searchQuery.trim(), smartArabic)
          : '';

        for (const item of content.items) {
          if (!('str' in item) || !item.str) continue;

          const tx = item.transform;
          // تطبيق تحويل viewport
          const [a, b, , , e, f] = tx;
          const fontHeight = Math.hypot(a, b) * zoom;
          const viewPoint = viewport.convertToViewportPoint(e, f);

          const cleanStr = item.str.normalize('NFKC');
          const span = document.createElement('span');
          span.textContent = cleanStr;
          span.style.left = `${viewPoint[0]}px`;
          span.style.top = `${viewPoint[1] - fontHeight * 0.85}px`;
          span.style.fontSize = `${Math.max(4, fontHeight)}px`;

          if (/[\u0600-\u06FF]/.test(cleanStr)) {
            span.dir = 'rtl';
          }

          if (item.width > 0) {
            span.style.minWidth = `${item.width * zoom}px`;
          }

          if (normQuery) {
            const normItem = normalizeText(cleanStr, smartArabic);
            if (normItem.includes(normQuery)) {
              span.className = isActiveSearchPage ? 'search-hit-active' : 'search-hit';
            }
          }

          textLayer.appendChild(span);
        }
      } catch (err) {
        if ((err as { name?: string })?.name !== 'RenderingCancelledException') {
          // ignore transient cancellations
        }
      }
    })();

    return () => {
      cancelled = true;
      if (renderTask) {
        try {
          renderTask.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, [pdfDoc, pageNumber, zoom, inView, isPriority, searchQuery, smartArabic, isActiveSearchPage]);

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
