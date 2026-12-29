export type ThemeMode = 'light' | 'dark';
export type PdfReadingFilter = 'normal' | 'warm' | 'sepia' | 'green' | 'dark-gray' | 'night';
export type ViewMode = 'continuous' | 'single' | 'horizontal' | 'spread';
export type SidebarTab = 'thumbnails' | 'bookmarks' | 'quotes' | 'search' | 'layers';
export type PageTemplateType = 'blank' | 'lined' | 'grid';
export type PaperColorType = 'white' | 'cream' | 'night';
export type PaperSizeType = 'match' | 'a4' | 'letter';
export type InsertPosition = 'after' | 'before' | 'end';

// Phase 2, 3 & v2.4.0 Tooling
export type StrokeToolType =
  | 'pen'
  | 'pencil'
  | 'brush'
  | 'marker'
  | 'calligraphy'
  | 'highlighter'
  | 'neon'
  | 'dashed';

export type EditorTool =
  | 'read'
  | 'select'
  | StrokeToolType
  | 'eraser'
  | 'laser'
  | 'text'
  | 'replaceText'
  | 'shape-line'
  | 'shape-arrow'
  | 'shape-rect'
  | 'shape-circle'
  | 'shape-triangle'
  | 'link'
  | 'redact';

export type ArabicFontFamily =
  | 'IBM Plex Sans Arabic'
  | 'Cairo'
  | 'Tajawal'
  | 'Amiri';

export interface NormalizedPoint {
  x: number; // 0..1 relative to page width
  y: number; // 0..1 relative to page height
  p: number; // pressure 0..1
}

export interface BaseAnnotation {
  id: string;
  pageNumber: number; // 1-based
  locked?: boolean;
  hidden?: boolean;
  groupId?: string;
  opacity?: number;
  zIndex?: number;
  label?: string;
}

export interface StrokeAnnotation extends BaseAnnotation {
  type: StrokeToolType;
  color: string;
  size: number; // relative base width in px at 595pt page width
  nibAngle?: number; // degrees for Arabic chiseled calligraphy nib (e.g. 52)
  opacity?: number; // 0.1..1
  points: NormalizedPoint[];
}

export interface ShapeAnnotation extends BaseAnnotation {
  type: 'shape-line' | 'shape-arrow' | 'shape-rect' | 'shape-circle' | 'shape-triangle';
  color: string;
  fillColor?: string;
  size: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface TextAnnotation extends BaseAnnotation {
  type: 'text' | 'replaceText';
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  color: string;
  bgColor?: string; // used for replaceText (whiteout-and-replace)
  fontSize: number; // in pt at 595pt base
  fontFamily: ArabicFontFamily;
  bold?: boolean;
  align?: 'right' | 'center' | 'left';
}

export interface ImageAnnotation extends BaseAnnotation {
  type: 'image' | 'signature';
  x: number;
  y: number;
  width: number;
  height: number;
  dataUrl: string;
}

export interface LinkAnnotation extends BaseAnnotation {
  type: 'link';
  x: number;
  y: number;
  width: number;
  height: number;
  url: string;
  title?: string;
}

export interface RedactAnnotation extends BaseAnnotation {
  type: 'redact';
  x: number;
  y: number;
  width: number;
  height: number;
}

export type PageAnnotation =
  | StrokeAnnotation
  | ShapeAnnotation
  | TextAnnotation
  | ImageAnnotation
  | LinkAnnotation
  | RedactAnnotation;

export interface SavedSignature {
  id: string;
  dataUrl: string;
  createdAt: number;
}

export interface SavedPenPreset {
  id: string;
  label: string;
  tool: StrokeToolType;
  color: string;
  size: number;
  opacity: number;
  nibAngle?: number;
}

export interface ToolSettings {
  tool: EditorTool;
  color: string;
  size: number;
  opacity: number;
  nibAngle: number;
  fontSize: number;
  fontFamily: ArabicFontFamily;
  palmRejection: boolean;
  pressureSensitivity: boolean;
  savedPens?: SavedPenPreset[];
}

export interface QuoteItem {
  id: string;
  docId: string;
  docName: string;
  pageNumber: number;
  text: string;
  note?: string;
  color: string;
  createdAt: number;
}

export type WhiteboardBgStyle = 'paper' | 'cream' | 'dark' | 'green';
export type WhiteboardPattern = 'lined' | 'grid' | 'dotted' | 'blank';

export interface WhiteboardTextItem {
  id: string;
  x: number;
  y: number;
  text: string;
  color: string;
  fontSize: number;
}

export interface WhiteboardPage {
  id: string;
  title: string;
  bgStyle: WhiteboardBgStyle;
  pattern: WhiteboardPattern;
  strokes: StrokeAnnotation[];
  shapes: ShapeAnnotation[];
  texts: WhiteboardTextItem[];
}

export interface StoredDocumentMeta {
  id: string;
  name: string;
  pageCount: number;
  sizeBytes: number;
  createdAt: number;
  updatedAt: number;
  lastPage: number;
  lastZoom: number;
  linkKind?: 'stored' | 'handle' | 'android-uri';
  externalUri?: string;
  isFavorite?: boolean;
}

export interface BookmarkItem {
  id: string;
  docId: string;
  pageNumber: number; // 1-based
  title: string;
  createdAt: number;
}

export interface OutlineNode {
  title: string;
  pageNumber: number | null; // 1-based if resolvable
  items: OutlineNode[];
}

export interface CropMargins {
  top: number; // percentage 0..45
  bottom: number; // percentage 0..45
  left: number; // percentage 0..45
  right: number; // percentage 0..45
}

export interface SearchMatch {
  id: string;
  pageNumber: number; // 1-based
  snippetBefore: string;
  snippetMatch: string;
  snippetAfter: string;
  charIndex: number;
  length: number;
}

export interface PageTextData {
  pageNumber: number;
  rawText: string;
  items: Array<{
    str: string;
    normalizedStart: number;
    normalizedEnd: number;
  }>;
}

export interface AppPreferences {
  theme: ThemeMode;
  pdfFilter: PdfReadingFilter;
  viewMode: ViewMode;
  normalizeArabicSearch: boolean;
  readingDimmer?: number;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}

// Phase 3 Cover & Header/Footer
export interface CoverConfig {
  mode: 'styled' | 'image';
  action: 'prepend' | 'replace-first';
  title: string;
  subtitle: string;
  author: string;
  bgColor: string;
  accentColor: string;
  textColor: string;
  imageDataUrl?: string;
}

export interface HeaderFooterConfig {
  headerRight: string;
  headerCenter: string;
  headerLeft: string;
  footerRight: string;
  footerCenter: string;
  footerLeft: string;
  pageNumberFormat: 'none' | 'arabic' | 'western' | 'arabic-of-total' | 'western-of-total';
  pageNumberPosition: 'footer-center' | 'footer-right' | 'footer-left' | 'header-center';
  fontSize: number;
  color: string;
  startNumber: number;
  skipFirstPage: boolean;
}

// Phase 6 Form Fields
export interface PdfFormFieldInfo {
  name: string;
  type: 'text' | 'checkbox' | 'dropdown' | 'radio';
  value: string | boolean;
  options?: string[];
  readOnly?: boolean;
}
