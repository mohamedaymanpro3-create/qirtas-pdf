import { get, set, del } from 'idb-keyval';
import type { AppPreferences, BookmarkItem, StoredDocumentMeta } from '../types';

const DOCS_INDEX_KEY = 'qirtas:docs_index';
const DOC_BYTES_PREFIX = 'qirtas:doc_bytes:';
const FILE_HANDLES_PREFIX = 'qirtas:handle:';
const BOOKMARKS_PREFIX = 'qirtas:bookmarks:';
const PREFS_KEY = 'qirtas:prefs';
const LAST_DOC_KEY = 'qirtas:last_doc';

export const DEFAULT_PREFS: AppPreferences = {
  theme: 'light',
  pdfFilter: 'normal',
  viewMode: 'continuous',
  normalizeArabicSearch: true,
};

export async function loadPreferences(): Promise<AppPreferences> {
  try {
    const saved = await get<Partial<AppPreferences>>(PREFS_KEY);
    return { ...DEFAULT_PREFS, ...(saved || {}) };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export async function savePreferences(prefs: AppPreferences): Promise<void> {
  try {
    await set(PREFS_KEY, prefs);
  } catch {
    // ignore storage errors gracefully
  }
}

export async function listDocuments(): Promise<StoredDocumentMeta[]> {
  try {
    const list = await get<StoredDocumentMeta[]>(DOCS_INDEX_KEY);
    if (!Array.isArray(list)) return [];
    return [...list].sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export async function saveDocumentToStorage(
  meta: StoredDocumentMeta,
  bytes: Uint8Array,
): Promise<void> {
  const copy = new Uint8Array(bytes);
  await set(`${DOC_BYTES_PREFIX}${meta.id}`, copy);

  const list = await listDocuments();
  const idx = list.findIndex((item) => item.id === meta.id);
  if (idx >= 0) {
    list[idx] = meta;
  } else {
    list.unshift(meta);
  }
  await set(DOCS_INDEX_KEY, list);
}

/**
 * ربط ملف PDF من الجهاز دون استنساخ بياناته أو تكبير مساحة التخزين
 */
export async function saveLinkedDocumentMeta(
  meta: StoredDocumentMeta,
  handle?: FileSystemFileHandle,
): Promise<void> {
  if (handle) {
    await set(`${FILE_HANDLES_PREFIX}${meta.id}`, handle);
  }
  const list = await listDocuments();
  const idx = list.findIndex((item) => item.id === meta.id);
  if (idx >= 0) {
    list[idx] = meta;
  } else {
    list.unshift(meta);
  }
  await set(DOCS_INDEX_KEY, list);
}

export async function loadFileHandle(id: string): Promise<FileSystemFileHandle | null> {
  try {
    return (await get<FileSystemFileHandle>(`${FILE_HANDLES_PREFIX}${id}`)) || null;
  } catch {
    return null;
  }
}

export async function updateDocumentMeta(
  id: string,
  patch: Partial<StoredDocumentMeta>,
): Promise<StoredDocumentMeta | null> {
  const list = await listDocuments();
  const idx = list.findIndex((item) => item.id === id);
  if (idx < 0) return null;
  const updated: StoredDocumentMeta = {
    ...list[idx],
    ...patch,
    updatedAt: Date.now(),
  };
  list[idx] = updated;
  await set(DOCS_INDEX_KEY, list);
  return updated;
}

export async function loadDocumentBytes(id: string): Promise<Uint8Array | null> {
  try {
    const data = await get<Uint8Array | ArrayBuffer>(`${DOC_BYTES_PREFIX}${id}`);
    if (!data) return null;
    if (data instanceof Uint8Array) return new Uint8Array(data);
    return new Uint8Array(data);
  } catch {
    return null;
  }
}

export async function deleteDocumentFromStorage(id: string): Promise<void> {
  await del(`${DOC_BYTES_PREFIX}${id}`);
  await del(`${FILE_HANDLES_PREFIX}${id}`);
  await del(`${BOOKMARKS_PREFIX}${id}`);
  const list = await listDocuments();
  await set(
    DOCS_INDEX_KEY,
    list.filter((item) => item.id !== id),
  );
  const lastId = await getLastOpenDocId();
  if (lastId === id) {
    await del(LAST_DOC_KEY);
  }
}

export async function getLastOpenDocId(): Promise<string | null> {
  try {
    return (await get<string>(LAST_DOC_KEY)) || null;
  } catch {
    return null;
  }
}

export async function setLastOpenDocId(id: string | null): Promise<void> {
  if (id) {
    await set(LAST_DOC_KEY, id);
  } else {
    await del(LAST_DOC_KEY);
  }
}

export async function loadBookmarks(docId: string): Promise<BookmarkItem[]> {
  try {
    const items = await get<BookmarkItem[]>(`${BOOKMARKS_PREFIX}${docId}`);
    if (!Array.isArray(items)) return [];
    return [...items].sort((a, b) => a.pageNumber - b.pageNumber);
  } catch {
    return [];
  }
}

export async function saveBookmarks(docId: string, items: BookmarkItem[]): Promise<void> {
  await set(`${BOOKMARKS_PREFIX}${docId}`, items);
}

const ANNOTATIONS_PREFIX = 'qirtas:annotations:';
const SIGNATURES_KEY = 'qirtas:signatures';
const WHITEBOARD_PREFIX = 'qirtas:whiteboard:';

export async function loadAnnotations<T>(docId: string): Promise<T[]> {
  try {
    const items = await get<T[]>(`${ANNOTATIONS_PREFIX}${docId}`);
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

export async function saveAnnotations<T>(docId: string, items: T[]): Promise<void> {
  await set(`${ANNOTATIONS_PREFIX}${docId}`, items);
}

export async function loadSignatures<T>(): Promise<T[]> {
  try {
    const items = await get<T[]>(SIGNATURES_KEY);
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

export async function saveSignatures<T>(items: T[]): Promise<void> {
  await set(SIGNATURES_KEY, items);
}

export async function loadWhiteboard<T>(docId: string): Promise<T[]> {
  try {
    const items = await get<T[]>(`${WHITEBOARD_PREFIX}${docId}`);
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

export async function saveWhiteboard<T>(docId: string, items: T[]): Promise<void> {
  await set(`${WHITEBOARD_PREFIX}${docId}`, items);
}

const WHITEBOARD_PAGES_PREFIX = 'qirtas:wb_pages:';
const QUOTES_KEY = 'qirtas:quotes';
const SAVED_PENS_KEY = 'qirtas:saved_pens';
const AI_KEY_STORAGE = 'qirtas:gemini_api_key';

export async function loadWhiteboardPages<T>(docId: string): Promise<T[]> {
  try {
    const items = await get<T[]>(`${WHITEBOARD_PAGES_PREFIX}${docId}`);
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

export async function saveWhiteboardPages<T>(docId: string, items: T[]): Promise<void> {
  await set(`${WHITEBOARD_PAGES_PREFIX}${docId}`, items);
}

export async function loadQuotes<T>(): Promise<T[]> {
  try {
    const items = await get<T[]>(QUOTES_KEY);
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

export async function saveQuotes<T>(items: T[]): Promise<void> {
  await set(QUOTES_KEY, items);
}

export async function loadSavedPens<T>(): Promise<T[]> {
  try {
    const items = await get<T[]>(SAVED_PENS_KEY);
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

export async function saveSavedPens<T>(items: T[]): Promise<void> {
  await set(SAVED_PENS_KEY, items);
}

export function loadAiApiKey(): string {
  try {
    return localStorage.getItem(AI_KEY_STORAGE) || '';
  } catch {
    return '';
  }
}

export function saveAiApiKey(key: string): void {
  try {
    if (key.trim()) localStorage.setItem(AI_KEY_STORAGE, key.trim());
    else localStorage.removeItem(AI_KEY_STORAGE);
  } catch {
    // ignore
  }
}

export interface SavedRecordingMeta {
  id: string;
  name: string;
  sizeBytes: number;
  durationSec: number;
  createdAt: number;
}

const RECORDINGS_INDEX_KEY = 'qirtas:recordings_index';
const RECORDING_BLOB_PREFIX = 'qirtas:rec_blob:';

export async function listRecordings(): Promise<SavedRecordingMeta[]> {
  try {
    const list = await get<SavedRecordingMeta[]>(RECORDINGS_INDEX_KEY);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export async function saveRecording(meta: SavedRecordingMeta, blob: Blob): Promise<void> {
  await set(`${RECORDING_BLOB_PREFIX}${meta.id}`, blob);
  const list = await listRecordings();
  await set(RECORDINGS_INDEX_KEY, [meta, ...list.filter((r) => r.id !== meta.id)]);
}

export async function loadRecordingBlob(id: string): Promise<Blob | null> {
  try {
    return (await get<Blob>(`${RECORDING_BLOB_PREFIX}${id}`)) || null;
  } catch {
    return null;
  }
}

export async function deleteRecording(id: string): Promise<void> {
  await del(`${RECORDING_BLOB_PREFIX}${id}`);
  const list = await listRecordings();
  await set(RECORDINGS_INDEX_KEY, list.filter((r) => r.id !== id));
}

