import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { PDFDocument } from 'pdf-lib';
import type {
  AppPreferences,
  BookmarkItem,
  CoverConfig,
  CropMargins,
  HeaderFooterConfig,
  ImageAnnotation,
  InsertPosition,
  LinkAnnotation,
  OutlineNode,
  PageAnnotation,
  PageTemplateType,
  PageTextData,
  PaperColorType,
  PaperSizeType,
  QuoteItem,
  RedactAnnotation,
  SavedSignature,
  StoredDocumentMeta,
  StrokeAnnotation,
  TextAnnotation,
  ToastMessage,
  ToolSettings,
  WhiteboardPage,
} from './types';
import {
  DEFAULT_PREFS,
  deleteDocumentFromStorage,
  getLastOpenDocId,
  listDocuments,
  loadAnnotations,
  loadBookmarks,
  loadDocumentBytes,
  loadFileHandle,
  loadPreferences,
  loadQuotes,
  loadSignatures,
  loadWhiteboard,
  loadWhiteboardPages,
  saveAnnotations,
  saveBookmarks,
  saveDocumentToStorage,
  saveLinkedDocumentMeta,
  savePreferences,
  saveQuotes,
  saveSignatures,
  saveWhiteboardPages,
  setLastOpenDocId,
  updateDocumentMeta,
} from './utils/storage';
import {
  type PDFDocProxy,
  extractAllPagesText,
  extractPdfOutline,
  loadNativeAndroidPdf,
  loadPdfDocument,
  triggerDownload,
} from './utils/pdfEngine';
import {
  createNewNotebookPdf,
  cropPdfPages,
  deletePdfPages,
  duplicatePdfPage,
  extractPagesFromPdf,
  insertTemplatePage,
  reorderPdfPages,
  rotatePdfPages,
} from './utils/pdfOperations';
import {
  applyCoverPage,
  applyHeaderFooter,
  applyPermanentRedaction,
  exportAnnotatedPdf,
} from './utils/pdfExportEngine';
import { LibraryHome } from './components/LibraryHome';
import { PdfReader } from './components/PdfReader';
import { AboutModal } from './components/AboutModal';
import { InsertPageModal } from './components/InsertPageModal';
import { MergeModal } from './components/MergeModal';
import { SplitModal } from './components/SplitModal';
import { CropModal } from './components/CropModal';
import { OrganizeModal } from './components/OrganizeModal';
import { SignatureModal } from './components/SignatureModal';
import { CoverHeaderModal } from './components/CoverHeaderModal';
import { CompressModal } from './components/CompressModal';
import { ConvertModal } from './components/ConvertModal';
import { AdvancedModal, type AdvancedTab } from './components/AdvancedModal';
import { AiAssistantModal } from './components/AiAssistantModal';
import { ProToolsModal } from './components/ProToolsModal';
import { ScannerModal } from './components/ScannerModal';
import { ToastStack } from './components/Toast';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DEFAULT_TOOL_SETTINGS: ToolSettings = {
  tool: 'read',
  color: '#0f6b5d',
  size: 3.2,
  opacity: 1,
  nibAngle: 52,
  fontSize: 16,
  fontFamily: 'IBM Plex Sans Arabic',
  palmRejection: false,
  pressureSensitivity: true,
};

const TOOL_SETTINGS_STORAGE_KEY = 'qirtas_tool_settings_v1';

function loadSavedToolSettings(): ToolSettings {
  try {
    const raw = localStorage.getItem(TOOL_SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_TOOL_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<ToolSettings>;
    return {
      ...DEFAULT_TOOL_SETTINGS,
      ...parsed,
      tool: 'read',
      size: typeof parsed.size === 'number' && parsed.size >= 0.5 && parsed.size <= 30 ? parsed.size : DEFAULT_TOOL_SETTINGS.size,
    };
  } catch {
    return DEFAULT_TOOL_SETTINGS;
  }
}

export function App() {
  const [prefs, setPrefs] = useState<AppPreferences>(DEFAULT_PREFS);
  const [docs, setDocs] = useState<StoredDocumentMeta[]>([]);
  const [activeMeta, setActiveMeta] = useState<StoredDocumentMeta | null>(null);
  const [activeBytes, setActiveBytes] = useState<Uint8Array | null>(null);
  const [pdfDoc, setPdfDoc] = useState<PDFDocProxy | null>(null);
  const [nativePdfVersion, setNativePdfVersion] = useState<number>(0);
  const [outline, setOutline] = useState<OutlineNode[]>([]);
  const [pagesText, setPagesText] = useState<PageTextData[]>([]);
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);
  const [undoBytes, setUndoBytes] = useState<Uint8Array | null>(null);

  // Phase 2 & 3 Annotations, Undo/Redo, Signatures, Whiteboard
  const [annotations, setAnnotations] = useState<PageAnnotation[]>([]);
  const [annHistory, setAnnHistory] = useState<{ past: PageAnnotation[][]; future: PageAnnotation[][] }>({
    past: [],
    future: [],
  });
  const [selectedAnnId, setSelectedAnnId] = useState<string | null>(null);
  const [toolSettings, setToolSettings] = useState<ToolSettings>(loadSavedToolSettings);
  const [savedSignatures, setSavedSignatures] = useState<SavedSignature[]>([]);
  const [whiteboardPages, setWhiteboardPages] = useState<WhiteboardPage[]>([]);
  const [quotes, setQuotes] = useState<QuoteItem[]>([]);

  const [loadingText, setLoadingText] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Modals
  const [showAbout, setShowAbout] = useState(false);
  const [showMerge, setShowMerge] = useState(false);
  const [showSplit, setShowSplit] = useState(false);
  const [showCrop, setShowCrop] = useState(false);
  const [showOrganize, setShowOrganize] = useState(false);
  const [showSignature, setShowSignature] = useState(false);
  const [coverHeaderTab, setCoverHeaderTab] = useState<'cover' | 'header' | null>(null);
  const [showCompress, setShowCompress] = useState(false);
  const [showConvert, setShowConvert] = useState(false);
  const [advancedTab, setAdvancedTab] = useState<AdvancedTab | null>(null);
  const [aiModal, setAiModal] = useState<{ pageNumber: number; selectedText?: string } | null>(null);
  const [showProTools, setShowProTools] = useState(false);
  const [proToolsMinimized, setProToolsMinimized] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [insertModal, setInsertModal] = useState<{
    mode: 'insert' | 'new-notebook';
    template: PageTemplateType;
  } | null>(null);

  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  const pdfDocRef = useRef<PDFDocProxy | null>(null);
  const pageSaveTimer = useRef<number | null>(null);
  const annSaveTimer = useRef<number | null>(null);

  const pushToast = useCallback((text: string, type: ToastMessage['type'] = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, text, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', prefs.theme);
  }, [prefs.theme]);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      pushToast('تم تثبيت تطبيق قِرْطَاس على جهازك.', 'success');
    }
    setInstallPrompt(null);
  };

  useEffect(() => {
    try {
      navigator.storage?.persist?.().catch(() => {});
    } catch {
      // ignore
    }
    (async () => {
      const [loadedPrefs, loadedDocs, loadedSigs, loadedQuotes] = await Promise.all([
        loadPreferences(),
        listDocuments(),
        loadSignatures<SavedSignature>(),
        loadQuotes<QuoteItem>(),
      ]);
      setPrefs(loadedPrefs);
      setDocs(loadedDocs);
      setSavedSignatures(loadedSigs);
      setQuotes(loadedQuotes);

      let incomingInFlight = false;
      // فحص إن كان هناك ملف PDF قادم من النظام (أندرويد أو ويندوز عبر Open With / Double Click)
      const openIncomingIfAny = async (): Promise<boolean> => {
        if (incomingInFlight) return false;
        const w = window as unknown as {
          QirtasAndroid?: {
            hasNativePdfRenderer?: () => boolean;
            readIncomingPdfMeta?: () => string;
          };
          QirtasDesktop?: {
            isDesktop?: boolean;
            readIncomingPdf?: () => Promise<{ hasFile?: boolean; name?: string; bytes?: Uint8Array }>;
            onOpenPdf?: (cb: () => void) => () => void;
          } | boolean;
        };
        if (!w.QirtasAndroid && !w.QirtasDesktop) return false;
        incomingInFlight = true;
        try {
          if (w.QirtasDesktop && typeof w.QirtasDesktop === 'object' && w.QirtasDesktop.readIncomingPdf) {
            const ipcRes = await w.QirtasDesktop.readIncomingPdf();
            if (ipcRes?.hasFile && ipcRes.bytes) {
              const bytes = ipcRes.bytes instanceof Uint8Array ? ipcRes.bytes : new Uint8Array(ipcRes.bytes);
              await persistNewDocument(ipcRes.name || 'ملف مستورد.pdf', bytes);
              pushToast(`تم فتح «${ipcRes.name || 'ملف مستورد.pdf'}» وحفظه محليًا.`, 'success');
              return true;
            }
          }
          if (w.QirtasAndroid?.readIncomingPdfMeta) {
            try {
              const androidMeta = JSON.parse(w.QirtasAndroid.readIncomingPdfMeta()) as { hasFile?: boolean; name?: string };
              if (!androidMeta?.hasFile) return false;
            } catch {
              // fallback to HTTP meta check
            }
          }
          const bust = Date.now();
          const metaRes = await fetch(`/__incoming_pdf/meta?t=${bust}`, { cache: 'no-store' });
          if (!metaRes.ok) return false;
          const info = (await metaRes.json()) as { hasFile?: boolean; name?: string };
          if (!info.hasFile) return false;
          const dataRes = await fetch(`/__incoming_pdf/data?t=${bust}`, { cache: 'no-store' });
          if (!dataRes.ok) return false;
          const bytes = new Uint8Array(await dataRes.arrayBuffer());
          await persistNewDocument(info.name || 'ملف مستورد.pdf', bytes);
          pushToast(`تم فتح «${info.name || 'ملف مستورد.pdf'}» وحفظه محليًا.`, 'success');
          return true;
        } catch {
          return false;
        } finally {
          incomingInFlight = false;
        }
      };

      (window as unknown as { __qirtasOpenIncomingPdf?: () => void }).__qirtasOpenIncomingPdf = () => {
        openIncomingIfAny().catch(() => {});
      };

      const desktopObj = (window as unknown as {
        QirtasDesktop?: { onOpenPdf?: (cb: () => void) => () => void };
      }).QirtasDesktop;
      if (desktopObj && typeof desktopObj === 'object' && desktopObj.onOpenPdf) {
        desktopObj.onOpenPdf(() => {
          openIncomingIfAny().catch(() => {});
        });
      }

      if ((window as unknown as { QirtasAndroid?: unknown }).QirtasAndroid) {
        const recheckAndroidIncoming = () => {
          if (document.visibilityState === 'visible') {
            openIncomingIfAny().catch(() => {});
          }
        };
        document.addEventListener('visibilitychange', recheckAndroidIncoming);
        window.addEventListener('focus', () => {
          openIncomingIfAny().catch(() => {});
        });
      }

      const openedIncoming = await openIncomingIfAny();
      if (openedIncoming) return;

      const lastId = await getLastOpenDocId();
      if (lastId) {
        const lastMeta = loadedDocs.find((d) => d.id === lastId);
        if (lastMeta) {
          const bytes = await resolveDocBytes(lastMeta, false);
          if (bytes) {
            await openDocumentInternal(lastMeta, bytes, false);
          }
        }
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updatePrefs = useCallback((patch: Partial<AppPreferences>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      savePreferences(next);
      return next;
    });
  }, []);

  const commitAnnotations = useCallback(
    (next: PageAnnotation[], pushHistory = true) => {
      if (pushHistory) {
        setAnnHistory((h) => ({
          past: [...h.past.slice(-49), annotations],
          future: [],
        }));
      }
      setAnnotations(next);
      if (activeMeta) {
        if (annSaveTimer.current) window.clearTimeout(annSaveTimer.current);
        saveAnnotations(activeMeta.id, next).catch(() => {});
      }
    },
    [annotations, activeMeta],
  );

  const handleAddAnnotation = useCallback(
    (ann: PageAnnotation) => commitAnnotations([...annotations, ann]),
    [annotations, commitAnnotations],
  );

  const handleUpdateAnnotation = useCallback(
    (id: string, patch: Partial<PageAnnotation>) => {
      const next = annotations.map((a) =>
        a.id === id ? ({ ...a, ...patch } as PageAnnotation) : a,
      );
      commitAnnotations(next, false);
    },
    [annotations, commitAnnotations],
  );

  const handleDeleteAnnotation = useCallback(
    (id: string) => {
      commitAnnotations(annotations.filter((a) => a.id !== id));
      if (selectedAnnId === id) setSelectedAnnId(null);
    },
    [annotations, commitAnnotations, selectedAnnId],
  );

  const handleReorderAnnotationLayer = useCallback(
    (id: string, dir: 'up' | 'down') => {
      const target = annotations.find((a) => a.id === id);
      if (!target) return;
      const delta = dir === 'up' ? 1 : -1;
      commitAnnotations(
        annotations.map((a) =>
          a.id === id ? { ...a, zIndex: (a.zIndex ?? 0) + delta } : a,
        ),
      );
    },
    [annotations, commitAnnotations],
  );

  const handleUndoAnn = useCallback(() => {
    setAnnHistory((h) => {
      if (h.past.length === 0) return h;
      const prev = h.past[h.past.length - 1];
      setAnnotations(prev);
      if (activeMeta) saveAnnotations(activeMeta.id, prev).catch(() => {});
      return { past: h.past.slice(0, -1), future: [annotations, ...h.future.slice(0, 49)] };
    });
  }, [annotations, activeMeta]);

  const handleRedoAnn = useCallback(() => {
    setAnnHistory((h) => {
      if (h.future.length === 0) return h;
      const next = h.future[0];
      setAnnotations(next);
      if (activeMeta) saveAnnotations(activeMeta.id, next).catch(() => {});
      return { past: [...h.past.slice(-49), annotations], future: h.future.slice(1) };
    });
  }, [annotations, activeMeta]);

  const openDocumentInternal = useCallback(
    async (meta: StoredDocumentMeta, bytes: Uint8Array, resetUndo = true) => {
      setLoadingText('جارٍ فتح الملف محليًا…');
      try {
        const doc = await loadPdfDocument(bytes);
        if (pdfDocRef.current && pdfDocRef.current !== doc) {
          try { await pdfDocRef.current.cleanup(); } catch { /* ignore */ }
        }
        pdfDocRef.current = doc;

        const updatedMeta: StoredDocumentMeta = {
          ...meta,
          pageCount: doc.numPages,
          sizeBytes: bytes.byteLength,
          lastPage: Math.max(1, Math.min(doc.numPages, meta.lastPage || 1)),
          updatedAt: Date.now(),
        };

        setActiveMeta(updatedMeta);
        setActiveBytes(new Uint8Array(bytes));
        setPdfDoc(doc);
        const nativeVer = await loadNativeAndroidPdf(bytes);
        setNativePdfVersion(nativeVer);
        setSelectedAnnId(null);
        setAnnHistory({ past: [], future: [] });
        if (resetUndo) setUndoBytes(null);

        const [loadedBookmarks, loadedOutline, loadedAnns, loadedWbPages, legacyWb] = await Promise.all([
          loadBookmarks(updatedMeta.id),
          extractPdfOutline(doc),
          loadAnnotations<PageAnnotation>(updatedMeta.id),
          loadWhiteboardPages<WhiteboardPage>(updatedMeta.id),
          loadWhiteboard<StrokeAnnotation>(updatedMeta.id),
        ]);
        setBookmarks(loadedBookmarks);
        setOutline(loadedOutline);
        setAnnotations(loadedAnns);
        if (loadedWbPages.length > 0) {
          setWhiteboardPages(loadedWbPages);
        } else {
          setWhiteboardPages([
            {
              id: `wbp-initial-${updatedMeta.id}`,
              title: 'لوحة 1',
              bgStyle: 'paper',
              pattern: 'lined',
              strokes: legacyWb || [],
              shapes: [],
              texts: [],
            },
          ]);
        }
        setLastOpenDocId(updatedMeta.id);

        setPagesText([]);
        window.setTimeout(() => {
          if (pdfDocRef.current !== doc) return;
          extractAllPagesText(doc)
            .then((textData) => {
              if (pdfDocRef.current === doc) setPagesText(textData);
            })
            .catch(() => {});
        }, 700);
      } catch {
        pushToast('تعذّر فتح ملف PDF. تأكد أنه ملف صالح وغير تالف.', 'error');
      } finally {
        setLoadingText(null);
      }
    },
    [pushToast],
  );

  const persistNewDocument = useCallback(
    async (name: string, bytes: Uint8Array) => {
      setLoadingText('جارٍ حفظ الملف على جهازك…');
      try {
        const doc = await loadPdfDocument(bytes);
        const id = `doc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const meta: StoredDocumentMeta = {
          id,
          name: name.toLowerCase().endsWith('.pdf') ? name : `${name}.pdf`,
          pageCount: doc.numPages,
          sizeBytes: bytes.byteLength,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          lastPage: 1,
          lastZoom: window.innerWidth <= 560 ? 0.85 : 1.1,
        };
        await saveDocumentToStorage(meta, bytes);
        setDocs(await listDocuments());
        await openDocumentInternal(meta, bytes, true);
      } catch {
        pushToast('تعذّر قراءة ملف PDF المحدد.', 'error');
      } finally {
        setLoadingText(null);
      }
    },
    [openDocumentInternal, pushToast],
  );

  const handleOpenFile = useCallback(
    async (file: File) => {
      try {
        const buffer = await file.arrayBuffer();
        await persistNewDocument(file.name, new Uint8Array(buffer));
        pushToast(`تم فتح «${file.name}» وحفظه تلقائيًا داخل جهازك.`, 'success');
      } catch {
        pushToast('تعذّر قراءة الملف من الجهاز.', 'error');
      }
    },
    [persistNewDocument, pushToast],
  );

  const resolveDocBytes = useCallback(
    async (meta: StoredDocumentMeta, interactive = true): Promise<Uint8Array | null> => {
      if (meta.linkKind === 'handle') {
        const handle = await loadFileHandle(meta.id);
        if (!handle) return null;
        try {
          const hAny = handle as unknown as {
            queryPermission?: (opts: { mode: string }) => Promise<string>;
            requestPermission?: (opts: { mode: string }) => Promise<string>;
          };
          if (hAny.queryPermission) {
            const perm = await hAny.queryPermission({ mode: 'read' });
            if (perm !== 'granted') {
              if (!interactive || !hAny.requestPermission) return null;
              const req = await hAny.requestPermission({ mode: 'read' });
              if (req !== 'granted') return null;
            }
          }
          const file = await handle.getFile();
          return new Uint8Array(await file.arrayBuffer());
        } catch {
          return null;
        }
      }
      if (meta.linkKind === 'android-uri' && meta.externalUri) {
        try {
          const res = await fetch(`/__linked_pdf/data?uri=${encodeURIComponent(meta.externalUri)}`);
          if (!res.ok) return null;
          return new Uint8Array(await res.arrayBuffer());
        } catch {
          return null;
        }
      }
      return loadDocumentBytes(meta.id);
    },
    [],
  );

  const handleOpenSmartPicker = useCallback(async (): Promise<boolean> => {
    const bridge = (window as unknown as {
      QirtasAndroid?: { pickLinkedPdf?: () => void };
    }).QirtasAndroid;

    if (bridge?.pickLinkedPdf) {
      (window as unknown as { __qirtasOnLinkedPdfPicked?: (name: string, uri: string) => void }).__qirtasOnLinkedPdfPicked = async (
        name: string,
        uri: string,
      ) => {
        setLoadingText('جارٍ ربط الملف من جهازك بدون استنساخ…');
        try {
          const res = await fetch(`/__linked_pdf/data?uri=${encodeURIComponent(uri)}`);
          if (!res.ok) throw new Error('fetch failed');
          const bytes = new Uint8Array(await res.arrayBuffer());
          const doc = await loadPdfDocument(bytes);
          const id = `lnk-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
          const meta: StoredDocumentMeta = {
            id,
            name: name.toLowerCase().endsWith('.pdf') ? name : `${name}.pdf`,
            pageCount: doc.numPages,
            sizeBytes: bytes.byteLength,
            createdAt: Date.now(),
            updatedAt: Date.now(),
            lastPage: 1,
            lastZoom: window.innerWidth <= 560 ? 0.85 : 1.1,
            linkKind: 'android-uri',
            externalUri: uri,
          };
          await saveLinkedDocumentMeta(meta);
          setDocs(await listDocuments());
          await openDocumentInternal(meta, bytes, true);
          pushToast(`تم ربط «${meta.name}» مباشرةً من جهازك دون استنساخ المساحة.`, 'success');
        } catch {
          pushToast('تعذّر ربط ملف PDF المحدد.', 'error');
        } finally {
          setLoadingText(null);
        }
      };
      bridge.pickLinkedPdf();
      return true;
    }

    const wPicker = (window as unknown as {
      showOpenFilePicker?: (opts: unknown) => Promise<FileSystemFileHandle[]>;
    }).showOpenFilePicker;
    if (wPicker) {
      try {
        const [handle] = await wPicker({
          multiple: false,
          types: [{ description: 'PDF Files', accept: { 'application/pdf': ['.pdf'] } }],
        });
        if (!handle) return true;
        setLoadingText('جارٍ ربط الملف من جهازك بدون استنساخ…');
        const file = await handle.getFile();
        const bytes = new Uint8Array(await file.arrayBuffer());
        const doc = await loadPdfDocument(bytes);
        const id = `lnk-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const meta: StoredDocumentMeta = {
          id,
          name: file.name.toLowerCase().endsWith('.pdf') ? file.name : `${file.name}.pdf`,
          pageCount: doc.numPages,
          sizeBytes: bytes.byteLength,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          lastPage: 1,
          lastZoom: window.innerWidth <= 560 ? 0.85 : 1.1,
          linkKind: 'handle',
        };
        await saveLinkedDocumentMeta(meta, handle);
        setDocs(await listDocuments());
        await openDocumentInternal(meta, bytes, true);
        pushToast(`تم ربط «${meta.name}» مباشرةً دون نسخ أو استهلاك مساحة إضافية.`, 'success');
      } catch (err) {
        if ((err as Error)?.name !== 'AbortError') {
          pushToast('تعذّر فتح الملف من الجهاز.', 'error');
        }
      } finally {
        setLoadingText(null);
      }
      return true;
    }

    return false;
  }, [openDocumentInternal, pushToast]);

  const handleOpenStoredDoc = useCallback(
    async (meta: StoredDocumentMeta) => {
      const bytes = await resolveDocBytes(meta, true);
      if (!bytes) {
        pushToast('تعذّر الوصول إلى الملف المرتبط (ربما نُقل أو حُذف من الجهاز).', 'error');
        return;
      }
      await openDocumentInternal(meta, bytes, true);
    },
    [openDocumentInternal, pushToast, resolveDocBytes],
  );

  const handleDeleteStoredDoc = useCallback(
    async (id: string) => {
      await deleteDocumentFromStorage(id);
      setDocs(await listDocuments());
      pushToast('تم حذف الملف من الذاكرة المحلية.', 'info');
    },
    [pushToast],
  );

  const handleRenameDoc = useCallback(
    async (id: string, nextName: string) => {
      const finalName = nextName.toLowerCase().endsWith('.pdf') ? nextName : `${nextName}.pdf`;
      const updated = await updateDocumentMeta(id, { name: finalName });
      if (updated) {
        setDocs(await listDocuments());
        if (activeMeta?.id === id) setActiveMeta(updated);
        pushToast('تم تغيير اسم الملف.', 'success');
      }
    },
    [activeMeta, pushToast],
  );

  const handleToggleFavorite = useCallback(
    async (id: string) => {
      const target = docs.find((d) => d.id === id) || (activeMeta?.id === id ? activeMeta : null);
      if (!target) return;
      const nextFav = !target.isFavorite;
      const updated = await updateDocumentMeta(id, { isFavorite: nextFav });
      if (updated) {
        setDocs(await listDocuments());
        if (activeMeta?.id === id) setActiveMeta(updated);
        pushToast(nextFav ? 'تمت إضافة الكتاب إلى المفضلة ⭐' : 'تمت إزالة الكتاب من المفضلة.', 'info');
      }
    },
    [docs, activeMeta, pushToast],
  );

  const applyBytesMutation = useCallback(
    async (nextBytes: Uint8Array, successMsg: string, preferredPage?: number) => {
      if (!activeMeta || !activeBytes) return;
      setIsSaving(true);
      setUndoBytes(new Uint8Array(activeBytes));
      try {
        const doc = await loadPdfDocument(nextBytes);
        const nextMeta: StoredDocumentMeta = {
          ...activeMeta,
          pageCount: doc.numPages,
          sizeBytes: nextBytes.byteLength,
          lastPage: preferredPage
            ? Math.max(1, Math.min(doc.numPages, preferredPage))
            : Math.max(1, Math.min(doc.numPages, activeMeta.lastPage)),
          updatedAt: Date.now(),
        };
        await saveDocumentToStorage(nextMeta, nextBytes);
        setDocs(await listDocuments());
        if (pdfDocRef.current && pdfDocRef.current !== doc) {
          try { await pdfDocRef.current.cleanup(); } catch { /* ignore */ }
        }
        pdfDocRef.current = doc;
        setPdfDoc(doc);
        setActiveBytes(new Uint8Array(nextBytes));
        setActiveMeta(nextMeta);
        const nativeVer = await loadNativeAndroidPdf(nextBytes);
        setNativePdfVersion(nativeVer);
        extractAllPagesText(doc)
          .then((textData) => {
            if (pdfDocRef.current === doc) setPagesText(textData);
          })
          .catch(() => {});
        pushToast(successMsg, 'success');
      } catch {
        pushToast('حدث خطأ أثناء تعديل المستند.', 'error');
      } finally {
        setIsSaving(false);
      }
    },
    [activeMeta, activeBytes, pushToast],
  );

  const handleExportPdf = useCallback(async () => {
    if (!activeBytes || !activeMeta) return;
    setLoadingText('جارٍ دمج التعديلات وتجهيز PDF…');
    try {
      const exported = await exportAnnotatedPdf(activeBytes, annotations);
      triggerDownload(exported, activeMeta.name);
      pushToast('تم تنزيل ملف PDF مع جميع التعديلات والرسوم.', 'success');
    } catch {
      pushToast('تعذّر تصدير الملف.', 'error');
    } finally {
      setLoadingText(null);
    }
  }, [activeBytes, activeMeta, annotations, pushToast]);

  const handleUndoPage = useCallback(async () => {
    if (!undoBytes || !activeMeta) return;
    const restore = undoBytes;
    setUndoBytes(null);
    setIsSaving(true);
    try {
      const doc = await loadPdfDocument(restore);
      const nextMeta: StoredDocumentMeta = {
        ...activeMeta,
        pageCount: doc.numPages,
        sizeBytes: restore.byteLength,
        lastPage: Math.max(1, Math.min(doc.numPages, activeMeta.lastPage)),
        updatedAt: Date.now(),
      };
      await saveDocumentToStorage(nextMeta, restore);
      setDocs(await listDocuments());
      pdfDocRef.current = doc;
      setPdfDoc(doc);
      setActiveBytes(new Uint8Array(restore));
      setActiveMeta(nextMeta);
      extractAllPagesText(doc).then((t) => {
        if (pdfDocRef.current === doc) setPagesText(t);
      });
      pushToast('تم التراجع عن آخر تعديل على الصفحات.', 'info');
    } finally {
      setIsSaving(false);
    }
  }, [undoBytes, activeMeta, pushToast]);

  const scheduleMetaSave = useCallback(
    (patch: Partial<StoredDocumentMeta>) => {
      if (!activeMeta) return;
      setActiveMeta((prev) => (prev ? { ...prev, ...patch } : prev));
      setDocs((prev) => prev.map((d) => (d.id === activeMeta.id ? { ...d, ...patch } : d)));
      if (pageSaveTimer.current) window.clearTimeout(pageSaveTimer.current);
      updateDocumentMeta(activeMeta.id, patch).catch(() => {});
    },
    [activeMeta],
  );

  const handleAddBookmark = useCallback(
    async (pageNumber: number, title: string) => {
      if (!activeMeta) return;
      const item: BookmarkItem = {
        id: `bm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        docId: activeMeta.id,
        pageNumber,
        title,
        createdAt: Date.now(),
      };
      const next = [...bookmarks, item].sort((a, b) => a.pageNumber - b.pageNumber);
      setBookmarks(next);
      await saveBookmarks(activeMeta.id, next);
      pushToast(`تمت إضافة علامة مرجعية لصفحة ${pageNumber}.`, 'success');
    },
    [activeMeta, bookmarks, pushToast],
  );

  const handleRemoveBookmark = useCallback(
    async (id: string) => {
      if (!activeMeta) return;
      const next = bookmarks.filter((b) => b.id !== id);
      setBookmarks(next);
      await saveBookmarks(activeMeta.id, next);
      pushToast('تمت إزالة العلامة المرجعية.', 'info');
    },
    [activeMeta, bookmarks, pushToast],
  );

  const handleInsertImageFile = useCallback(
    (file: File, pageNumber: number) => {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result);
        const ann: ImageAnnotation = {
          id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          pageNumber,
          type: 'image',
          x: 0.25,
          y: 0.25,
          width: 0.42,
          height: 0.28,
          dataUrl,
          zIndex: annotations.length + 1,
        };
        handleAddAnnotation(ann);
        setSelectedAnnId(ann.id);
        setToolSettings((prev) => ({ ...prev, tool: 'select' }));
        pushToast('تم إدراج الصورة — يمكنك تحريكها بأداة التحديد.', 'success');
      };
      reader.readAsDataURL(file);
    },
    [annotations.length, handleAddAnnotation, pushToast],
  );

  const handleInsertSignature = useCallback(
    (dataUrl: string) => {
      const pageNumber = activeMeta?.lastPage || 1;
      const ann: ImageAnnotation = {
        id: `sig-${Date.now()}`,
        pageNumber,
        type: 'signature',
        x: 0.3,
        y: 0.65,
        width: 0.32,
        height: 0.11,
        dataUrl,
        zIndex: annotations.length + 1,
      };
      handleAddAnnotation(ann);
      setSelectedAnnId(ann.id);
      setToolSettings((prev) => ({ ...prev, tool: 'select' }));
      pushToast('تم إدراج التوقيع على الصفحة.', 'success');
    },
    [activeMeta, annotations.length, handleAddAnnotation, pushToast],
  );

  const handleRequestLinkUrl = useCallback(
    (pageNumber: number, rect: { x: number; y: number; width: number; height: number }) => {
      const rawUrl = window.prompt('أدخل الرابط (مثال: https://example.com):', 'https://');
      if (!rawUrl || !rawUrl.trim()) return;
      const url = /^https?:\/\//i.test(rawUrl.trim()) ? rawUrl.trim() : `https://${rawUrl.trim()}`;
      const ann: LinkAnnotation = {
        id: `lnk-${Date.now()}`,
        pageNumber,
        type: 'link',
        ...rect,
        url,
        zIndex: annotations.length + 1,
      };
      handleAddAnnotation(ann);
      pushToast('تمت إضافة الرابط القابل للنقر.', 'success');
    },
    [annotations.length, handleAddAnnotation, pushToast],
  );

  const handleApplyPermanentRedaction = useCallback(async () => {
    if (!activeBytes) return;
    const redactions = annotations.filter((a): a is RedactAnnotation => a.type === 'redact');
    const out = await applyPermanentRedaction(activeBytes, redactions);
    const remaining = annotations.filter((a) => a.type !== 'redact');
    commitAnnotations(remaining, false);
    await applyBytesMutation(out, 'تم تطبيق الحجب النهائي وحذف النص الأصلي من الصفحات المحجوبة.');
  }, [activeBytes, annotations, commitAnnotations, applyBytesMutation]);

  const handleAddQuote = useCallback(
    (pageNumber: number, text: string, note: string, color: string) => {
      if (!activeMeta) return;
      const item: QuoteItem = {
        id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        docId: activeMeta.id,
        docName: activeMeta.name,
        pageNumber,
        text,
        note: note || undefined,
        color,
        createdAt: Date.now(),
      };
      setQuotes((prev) => {
        const next = [item, ...prev];
        saveQuotes(next).catch(() => {});
        return next;
      });
      pushToast('تم حفظ الاقتباس بنجاح.', 'success');
    },
    [activeMeta, pushToast],
  );

  const handleDeleteQuote = useCallback((id: string) => {
    setQuotes((prev) => {
      const next = prev.filter((q) => q.id !== id);
      saveQuotes(next).catch(() => {});
      return next;
    });
  }, []);

  const handleInsertBoardAsPage = useCallback(
    async (dataUrl: string) => {
      if (!activeBytes || !activeMeta) return;
      setLoadingText('جارٍ إدراج السبورة كصفحة داخل PDF…');
      try {
        const doc = await PDFDocument.load(activeBytes, { ignoreEncryption: true });
        const resp = await fetch(dataUrl);
        const imgBytes = new Uint8Array(await resp.arrayBuffer());
        const png = await doc.embedPng(imgBytes);
        const insertAt = Math.min(doc.getPageCount(), Math.max(1, activeMeta.lastPage || 1));
        const page = doc.insertPage(insertAt, [595.28, 841.89]);
        const scale = Math.min(595.28 / png.width, 841.89 / png.height);
        const dw = png.width * scale;
        const dh = png.height * scale;
        page.drawImage(png, { x: (595.28 - dw) / 2, y: (841.89 - dh) / 2, width: dw, height: dh });
        const out = await doc.save();
        await applyBytesMutation(out, `تم إدراج السبورة كصفحة رقم ${insertAt + 1}.`, insertAt + 1);
      } catch {
        pushToast('تعذّر إدراج السبورة كصفحة.', 'error');
      } finally {
        setLoadingText(null);
      }
    },
    [activeBytes, activeMeta, applyBytesMutation, pushToast],
  );

  const handleBackHome = useCallback(async () => {
    setActiveMeta(null);
    setActiveBytes(null);
    setPdfDoc(null);
    setUndoBytes(null);
    await setLastOpenDocId(null);
    setDocs(await listDocuments());
  }, []);

  return (
    <>
      {activeMeta && activeBytes && pdfDoc ? (
        <PdfReader
          meta={activeMeta}
          pdfDoc={pdfDoc}
          nativePdfVersion={nativePdfVersion}
          outline={outline}
          pagesText={pagesText}
          bookmarks={bookmarks}
          prefs={prefs}
          annotations={annotations}
          whiteboardPages={whiteboardPages}
          quotes={quotes.filter((q) => q.docId === activeMeta.id)}
          toolSettings={toolSettings}
          selectedAnnotationId={selectedAnnId}
          canUndoPage={Boolean(undoBytes)}
          canUndoAnn={annHistory.past.length > 0}
          canRedoAnn={annHistory.future.length > 0}
          isSaving={isSaving}
          onBackHome={handleBackHome}
          onRename={(name) => handleRenameDoc(activeMeta.id, name)}
          onToggleFavorite={() => handleToggleFavorite(activeMeta.id)}
          onUndoPage={handleUndoPage}
          onUndoAnn={handleUndoAnn}
          onRedoAnn={handleRedoAnn}
          onExportPdf={handleExportPdf}
          onPageChange={(lastPage) => scheduleMetaSave({ lastPage })}
          onZoomChange={(lastZoom) => scheduleMetaSave({ lastZoom })}
          onUpdatePrefs={updatePrefs}
          onUpdateToolSettings={(patch) =>
            setToolSettings((prev) => {
              const next = { ...prev, ...patch };
              try {
                localStorage.setItem(
                  TOOL_SETTINGS_STORAGE_KEY,
                  JSON.stringify({ ...next, tool: 'read' }),
                );
              } catch {
                // ignore quota errors
              }
              return next;
            })
          }
          onSelectAnnotation={setSelectedAnnId}
          onAddAnnotation={handleAddAnnotation}
          onUpdateAnnotation={handleUpdateAnnotation}
          onDeleteAnnotation={handleDeleteAnnotation}
          onReorderAnnotationLayer={handleReorderAnnotationLayer}
          onChangeWhiteboardPages={(next) => {
            setWhiteboardPages(next);
            saveWhiteboardPages(activeMeta.id, next).catch(() => {});
          }}
          onInsertBoardAsPage={handleInsertBoardAsPage}
          onAddQuote={handleAddQuote}
          onDeleteQuote={handleDeleteQuote}
          onInsertImageFile={handleInsertImageFile}
          onRequestLinkUrl={handleRequestLinkUrl}
          onAddBookmark={handleAddBookmark}
          onRemoveBookmark={handleRemoveBookmark}
          onRotatePages={async (pages, delta) => {
            const out = await rotatePdfPages(activeBytes, pages, delta);
            await applyBytesMutation(out, pages.length === 1 ? `تم تدوير صفحة ${pages[0]}.` : `تم تدوير ${pages.length} صفحات.`);
          }}
          onDuplicatePage={async (page) => {
            const { bytes: out, duplicatedPageNumber } = await duplicatePdfPage(activeBytes, page);
            await applyBytesMutation(out, `تم نسخ صفحة ${page}.`, duplicatedPageNumber);
          }}
          onDeletePages={async (pages) => {
            try {
              const out = await deletePdfPages(activeBytes, pages);
              await applyBytesMutation(out, pages.length === 1 ? `تم حذف صفحة ${pages[0]}.` : `تم حذف ${pages.length} صفحات.`);
            } catch (err) {
              pushToast((err as Error).message || 'تعذّر حذف الصفحة.', 'error');
            }
          }}
          onReorderPages={async (newOrder) => {
            const out = await reorderPdfPages(activeBytes, newOrder);
            await applyBytesMutation(out, 'تم تحديث ترتيب الصفحات وحفظه تلقائيًا.');
          }}
          onOpenInsert={() => setInsertModal({ mode: 'insert', template: 'lined' })}
          onOpenOrganize={() => setShowOrganize(true)}
          onOpenMerge={() => setShowMerge(true)}
          onOpenSplit={() => setShowSplit(true)}
          onOpenCrop={() => setShowCrop(true)}
          onOpenSignature={() => setShowSignature(true)}
          onOpenCoverHeader={(tab) => setCoverHeaderTab(tab)}
          onOpenCompress={() => setShowCompress(true)}
          onOpenConvert={() => setShowConvert(true)}
          onOpenAdvanced={(tab) => setAdvancedTab(tab)}
          onOpenAi={(pageNumber, selectedText) => setAiModal({ pageNumber, selectedText })}
          onOpenProTools={() => {
            setProToolsMinimized(false);
            setShowProTools(true);
          }}
          onOpenScanner={() => setShowScanner(true)}
          onOpenAbout={() => setShowAbout(true)}
        />
      ) : (
        <LibraryHome
          docs={docs}
          theme={prefs.theme}
          canInstallPwa={Boolean(installPrompt)}
          onInstallPwa={handleInstallPwa}
          onToggleTheme={() => updatePrefs({ theme: prefs.theme === 'dark' ? 'light' : 'dark' })}
          onOpenFile={handleOpenFile}
          onOpenSmartPicker={handleOpenSmartPicker}
          onOpenStoredDoc={handleOpenStoredDoc}
          onDeleteStoredDoc={handleDeleteStoredDoc}
          onRenameStoredDoc={handleRenameDoc}
          onToggleFavorite={handleToggleFavorite}
          onOpenMerge={() => setShowMerge(true)}
          onOpenConvert={() => setShowConvert(true)}
          onOpenScanner={() => setShowScanner(true)}
          onOpenNewNotebook={(template) => setInsertModal({ mode: 'new-notebook', template })}
          onOpenAbout={() => setShowAbout(true)}
        />
      )}

      {showAbout && (
        <AboutModal
          onClose={() => setShowAbout(false)}
          canInstallPwa={Boolean(installPrompt)}
          onInstallPwa={handleInstallPwa}
        />
      )}

      {insertModal && (
        <InsertPageModal
          currentPage={activeMeta?.lastPage || 1}
          totalPages={pdfDoc?.numPages || 1}
          mode={insertModal.mode}
          initialTemplate={insertModal.template}
          onClose={() => setInsertModal(null)}
          onConfirm={async (opts: {
            template: PageTemplateType;
            color: PaperColorType;
            size: PaperSizeType;
            position: InsertPosition;
            count: number;
            title?: string;
          }) => {
            setInsertModal(null);
            if (opts.title) {
              const bytes = await createNewNotebookPdf(opts.template, opts.color, opts.count);
              await persistNewDocument(opts.title, bytes);
              pushToast(`تم إنشاء الدفتر «${opts.title}» (${opts.count} صفحة).`, 'success');
            } else if (activeBytes && activeMeta) {
              const { bytes: out, insertedPageNumber } = await insertTemplatePage(
                activeBytes,
                opts.template,
                opts.color,
                opts.size,
                opts.position,
                activeMeta.lastPage || 1,
              );
              const label = opts.template === 'blank' ? 'فارغة' : opts.template === 'lined' ? 'مسطّرة' : 'مربعات';
              await applyBytesMutation(out, `تمت إضافة صفحة ${label} في الموضع ${insertedPageNumber}.`, insertedPageNumber);
            }
          }}
        />
      )}

      {showMerge && (
        <MergeModal
          currentDoc={
            activeMeta && activeBytes && pdfDoc
              ? { name: activeMeta.name, bytes: activeBytes, pageCount: pdfDoc.numPages }
              : undefined
          }
          onClose={() => setShowMerge(false)}
          onMergedOpen={async (name, mergedBytes) => {
            setShowMerge(false);
            await persistNewDocument(name, mergedBytes);
            pushToast(`تم دمج الملفات وحفظ «${name}» محليًا.`, 'success');
          }}
          onError={(msg) => pushToast(msg, 'error')}
        />
      )}

      {showSplit && activeMeta && activeBytes && pdfDoc && (
        <SplitModal
          docName={activeMeta.name}
          docBytes={activeBytes}
          totalPages={pdfDoc.numPages}
          currentPage={activeMeta.lastPage || 1}
          onClose={() => setShowSplit(false)}
          onExtractedOpen={async (name, outBytes) => {
            setShowSplit(false);
            await persistNewDocument(name, outBytes);
            pushToast(`تم استخراج الصفحات وفتح «${name}».`, 'success');
          }}
          onSuccess={(msg) => pushToast(msg, 'success')}
          onError={(msg) => pushToast(msg, 'error')}
        />
      )}

      {showCrop && pdfDoc && activeMeta && activeBytes && (
        <CropModal
          pdfDoc={pdfDoc}
          currentPage={activeMeta.lastPage || 1}
          totalPages={pdfDoc.numPages}
          onClose={() => setShowCrop(false)}
          onApply={async (margins: CropMargins, scope: 'current' | 'all') => {
            const pages =
              scope === 'all'
                ? Array.from({ length: pdfDoc.numPages }, (_, i) => i + 1)
                : [activeMeta.lastPage || 1];
            const out = await cropPdfPages(activeBytes, pages, margins);
            await applyBytesMutation(out, scope === 'all' ? 'تم تطبيق القص على جميع الصفحات.' : `تم قص صفحة ${pages[0]}.`);
          }}
        />
      )}

      {showOrganize && pdfDoc && activeBytes && activeMeta && (
        <OrganizeModal
          pdfDoc={pdfDoc}
          totalPages={pdfDoc.numPages}
          onClose={() => setShowOrganize(false)}
          onRotatePages={async (pages, delta) => {
            const out = await rotatePdfPages(activeBytes, pages, delta);
            await applyBytesMutation(out, `تم تدوير ${pages.length} صفحات.`);
          }}
          onDeletePages={async (pages) => {
            const out = await deletePdfPages(activeBytes, pages);
            await applyBytesMutation(out, `تم حذف ${pages.length} صفحات.`);
          }}
          onDuplicatePage={async (page) => {
            const { bytes: out, duplicatedPageNumber } = await duplicatePdfPage(activeBytes, page);
            await applyBytesMutation(out, `تم نسخ صفحة ${page}.`, duplicatedPageNumber);
          }}
          onReorderPages={async (newOrder) => {
            const out = await reorderPdfPages(activeBytes, newOrder);
            await applyBytesMutation(out, 'تم تحديث ترتيب الصفحات.');
          }}
          onExtractPages={async (pages) => {
            const out = await extractPagesFromPdf(activeBytes, pages);
            triggerDownload(out, `${activeMeta.name.replace(/\.pdf$/i, '')}-مقتطف.pdf`);
            pushToast(`تم استخراج وتنزيل ${pages.length} صفحة.`, 'success');
          }}
          onOpenInsert={() => {
            setShowOrganize(false);
            setInsertModal({ mode: 'insert', template: 'lined' });
          }}
        />
      )}

      {showSignature && (
        <SignatureModal
          savedSignatures={savedSignatures}
          onClose={() => setShowSignature(false)}
          onSaveNewSignature={async (dataUrl) => {
            const item: SavedSignature = { id: `s-${Date.now()}`, dataUrl, createdAt: Date.now() };
            const next = [item, ...savedSignatures];
            setSavedSignatures(next);
            await saveSignatures(next);
          }}
          onDeleteSignature={async (id) => {
            const next = savedSignatures.filter((s) => s.id !== id);
            setSavedSignatures(next);
            await saveSignatures(next);
          }}
          onInsertSignature={handleInsertSignature}
        />
      )}

      {coverHeaderTab && activeMeta && activeBytes && (
        <CoverHeaderModal
          initialTab={coverHeaderTab}
          docName={activeMeta.name}
          onClose={() => setCoverHeaderTab(null)}
          onApplyCover={async (cover: CoverConfig) => {
            const out = await applyCoverPage(activeBytes, cover);
            await applyBytesMutation(out, 'تم تطبيق الغلاف بنجاح.', 1);
          }}
          onApplyHeaderFooter={async (cfg: HeaderFooterConfig) => {
            const out = await applyHeaderFooter(activeBytes, cfg);
            await applyBytesMutation(out, 'تم تطبيق الرأس والتذييل وترقيم الصفحات.');
          }}
        />
      )}

      {showCompress && activeMeta && activeBytes && (
        <CompressModal
          docName={activeMeta.name}
          docBytes={activeBytes}
          onClose={() => setShowCompress(false)}
          onApplyCompressed={async (bytes, msg) => {
            await applyBytesMutation(bytes, msg);
          }}
        />
      )}

      {showConvert && (
        <ConvertModal
          currentDoc={activeMeta && activeBytes ? { name: activeMeta.name, bytes: activeBytes } : undefined}
          onClose={() => setShowConvert(false)}
          onOpenGeneratedPdf={async (name, bytes) => {
            await persistNewDocument(name, bytes);
          }}
          onSuccess={(msg) => pushToast(msg, 'success')}
          onError={(msg) => pushToast(msg, 'error')}
        />
      )}

      {advancedTab && activeMeta && activeBytes && pdfDoc && (
        <AdvancedModal
          initialTab={advancedTab}
          docName={activeMeta.name}
          docBytes={activeBytes}
          currentPage={activeMeta.lastPage || 1}
          totalPages={pdfDoc.numPages}
          pagesText={pagesText}
          annotations={annotations}
          onClose={() => setAdvancedTab(null)}
          onApplyBytes={applyBytesMutation}
          onActivateRedactTool={() => {
            setToolSettings((prev) => ({ ...prev, tool: 'redact' }));
            pushToast('اسحب بالفأرة أو القلم لرسم مربعات الحجب، ثم افتح «حجب نهائي» للتطبيق.', 'info');
          }}
          onApplyPermanentRedaction={handleApplyPermanentRedaction}
          onInsertRecognizedText={(text) => {
            const ann: TextAnnotation = {
              id: `hwtxt-${Date.now()}`,
              pageNumber: activeMeta.lastPage || 1,
              type: 'text',
              x: 0.15,
              y: 0.15,
              width: 0.7,
              height: 0.14,
              text,
              color: '#1c2321',
              fontSize: 15,
              fontFamily: 'IBM Plex Sans Arabic',
              align: 'right',
              zIndex: annotations.length + 1,
            };
            handleAddAnnotation(ann);
            setToolSettings((prev) => ({ ...prev, tool: 'select' }));
            pushToast('تم إدراج النص المحوّل في الصفحة.', 'success');
          }}
          onSuccess={(msg) => pushToast(msg, 'success')}
          onError={(msg) => pushToast(msg, 'error')}
        />
      )}

      {aiModal && activeMeta && (
        <AiAssistantModal
          pageNumber={aiModal.pageNumber}
          pageText={
            aiModal.selectedText?.trim() ||
            pagesText.find((p) => p.pageNumber === aiModal.pageNumber)?.rawText ||
            ''
          }
          onClose={() => setAiModal(null)}
          onSaveAsQuote={(text, note) => handleAddQuote(aiModal.pageNumber, text, note, '#0f6b5d')}
        />
      )}

      {showProTools && (
        <ProToolsModal
          minimized={proToolsMinimized}
          onMinimize={() => setProToolsMinimized(true)}
          onRestore={() => setProToolsMinimized(false)}
          onClose={() => {
            setProToolsMinimized(false);
            setShowProTools(false);
          }}
          onStartPresentation={() => {
            setToolSettings((prev) => ({ ...prev, tool: 'laser' }));
            updatePrefs({ viewMode: 'single' });
            try {
              document.documentElement.requestFullscreen?.();
            } catch {
              // ignore
            }
            pushToast('تم تفعيل وضع العرض مع مؤشر الليزر. اضغط Esc للخروج.', 'info');
          }}
        />
      )}

      {showScanner && (
        <ScannerModal
          hasActiveDoc={Boolean(activeBytes && activeMeta)}
          onClose={() => setShowScanner(false)}
          onSaveAsNewPdf={async (name, bytes) => {
            await persistNewDocument(name, bytes);
            pushToast(`تم حفظ المستند الممسوح «${name}.pdf» وفتحه.`, 'success');
          }}
          onInsertIntoActivePdf={
            activeBytes && activeMeta
              ? async (imageDataUrls) => {
                  const doc = await PDFDocument.load(activeBytes, { ignoreEncryption: true });
                  let insertAt = Math.min(doc.getPageCount(), Math.max(1, activeMeta.lastPage || 1));
                  for (const url of imageDataUrls) {
                    const resp = await fetch(url);
                    const imgBytes = new Uint8Array(await resp.arrayBuffer());
                    const jpg = await doc.embedJpg(imgBytes);
                    const page = doc.insertPage(insertAt, [595.28, 841.89]);
                    const scale = Math.min(575.28 / jpg.width, 821.89 / jpg.height);
                    const dw = jpg.width * scale;
                    const dh = jpg.height * scale;
                    page.drawImage(jpg, { x: (595.28 - dw) / 2, y: (841.89 - dh) / 2, width: dw, height: dh });
                    insertAt++;
                  }
                  const out = await doc.save();
                  await applyBytesMutation(out, `تم إدراج ${imageDataUrls.length} صفحات ممسوحة في الملف.`);
                }
              : undefined
          }
          onRunOcrOnText={(text) => {
            setShowScanner(false);
            setAiModal({ pageNumber: activeMeta?.lastPage || 1, selectedText: text });
          }}
          onError={(msg) => pushToast(msg, 'error')}
        />
      )}

      {loadingText && (
        <div className="loading-pill" role="status">
          <Loader2 size={15} className="spin" color="var(--accent)" />
          {loadingText}
        </div>
      )}

      <ToastStack toasts={toasts} />
    </>
  );
}

export default App;
