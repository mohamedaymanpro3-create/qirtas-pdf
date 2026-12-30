import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Video,
  Square,
  Keyboard,
  Presentation,
  Clock,
  Download,
  Trash2,
  Camera,
  Mic,
  MicOff,
  Sliders,
  Sparkles,
  Image as ImageIcon,
  Monitor,
  RefreshCw,
  Minimize2,
  Maximize2,
  Pause,
  Play,
  FolderOpen,
} from 'lucide-react';
import {
  deleteRecording,
  listRecordings,
  loadRecordingBlob,
  saveRecording,
  type SavedRecordingMeta,
} from '../utils/storage';
import { formatBytes, formatRelativeDate } from '../utils/arabicSearch';

interface ProToolsModalProps {
  minimized: boolean;
  onMinimize: () => void;
  onRestore: () => void;
  onClose: () => void;
  onStartPresentation: () => void;
}

type RecordMode = 'screen' | 'camera';
type BgMode =
  | 'none'
  | 'blur'
  | 'chalkboard'
  | 'studio'
  | 'warm'
  | 'minimal-light'
  | 'night-sky'
  | 'quran-wood'
  | 'green'
  | 'custom';
type PipPos = 'bottom-left' | 'bottom-right' | 'top-left' | 'top-right';
type PipShape = 'circle' | 'rounded';
type QualityTier = 'compact' | 'balanced' | 'hd' | 'ultra';

interface CaptureSourceItem {
  id: string;
  name: string;
  kind: 'window' | 'screen';
}

interface DesktopBridge {
  isDesktop?: boolean;
  getCaptureSources?: () => Promise<CaptureSourceItem[]>;
  setCaptureSource?: (sourceId: string) => Promise<boolean>;
  getRecordingsDir?: () => Promise<string>;
  saveRecording?: (name: string, bytes: Uint8Array) => Promise<{ ok: boolean; filePath: string; dirPath: string }>;
  openRecordingsFolder?: (filePath?: string) => Promise<boolean>;
}

const SHORTCUTS = [
  { key: 'Ctrl + F', desc: 'البحث الذكي داخل الملف' },
  { key: 'Ctrl + Z / Ctrl + Shift + Z', desc: 'تراجع / إعادة في الكتابة والرسم' },
  { key: 'Ctrl + S', desc: 'تصدير PDF النهائي مع التعديلات' },
  { key: '← / → أو PageUp / PageDown', desc: 'التقليب بين الصفحات بسلاسة' },
  { key: 'Space / Home / End', desc: 'الصفحة التالية / الأولى / الأخيرة' },
  { key: 'Ctrl + عجلة الفأرة', desc: 'تكبير وتصغير فائق السرعة' },
  { key: 'إصبعان على الموبايل', desc: 'تكبير/تصغير بسلاسة حتى أثناء الكتابة' },
  { key: 'نقر مزدوج على الصفحة', desc: 'تكبير سريع والرجوع للحجم الطبيعي' },
  { key: 'Delete', desc: 'حذف العنصر المحدد' },
  { key: 'F11 أو زر ملء الشاشة', desc: 'وضع القراءة / العرض الكامل' },
];

const BG_LABELS: Record<BgMode, string> = {
  none: 'الأصلية',
  blur: 'عزل وضبابية',
  chalkboard: 'سبورة خضراء',
  studio: 'استوديو أزرق',
  warm: 'مكتب دافئ',
  'minimal-light': 'أبيض احترافي',
  'night-sky': 'ليلي هادئ',
  'quran-wood': 'خشبي كلاسيكي',
  green: 'كروما خضراء',
  custom: 'صورة مخصصة',
};

const QUALITY_TIERS: Record<
  QualityTier,
  { label: string; w: number; h: number; mbps: number; fps: 24 | 30 | 60; approxPerMin: string }
> = {
  compact: {
    label: 'حجم صغير جدًا (480p — مناسب للواتساب)',
    w: 854,
    h: 480,
    mbps: 0.7,
    fps: 24,
    approxPerMin: '~5 ميجا / دقيقة',
  },
  balanced: {
    label: 'حجم اقتصادي متوازن (720p HD)',
    w: 1280,
    h: 720,
    mbps: 1.5,
    fps: 30,
    approxPerMin: '~11 ميجا / دقيقة',
  },
  hd: {
    label: 'جودة عالية (1080p Full HD)',
    w: 1920,
    h: 1080,
    mbps: 3.5,
    fps: 30,
    approxPerMin: '~26 ميجا / دقيقة',
  },
  ultra: {
    label: 'جودة فائقة (1080p 60FPS)',
    w: 1920,
    h: 1080,
    mbps: 7,
    fps: 60,
    approxPerMin: '~52 ميجا / دقيقة',
  },
};

export const ProToolsModal: React.FC<ProToolsModalProps> = ({
  minimized,
  onMinimize,
  onRestore,
  onClose,
  onStartPresentation,
}) => {
  const [recording, setRecording] = useState(false);
  const [paused, setPaused] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [recordError, setRecordError] = useState('');
  const [lastSavedPath, setLastSavedPath] = useState('');
  const [recordingsDir, setRecordingsDir] = useState('');
  const [savedRecordings, setSavedRecordings] = useState<SavedRecordingMeta[]>([]);
  const [previewVideoUrl, setPreviewVideoUrl] = useState<string>('');

  // وضع التسجيل ومصادر الشاشة
  const [recordMode, setRecordMode] = useState<RecordMode>('screen');
  const [captureSources, setCaptureSources] = useState<CaptureSourceItem[]>([]);
  const [selectedSourceId, setSelectedSourceId] = useState<string>('');
  const [camEnabled, setCamEnabled] = useState(true);
  const [micEnabled, setMicEnabled] = useState(true);
  const [systemAudio, setSystemAudio] = useState(true);

  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedCamId, setSelectedCamId] = useState<string>('');
  const [selectedMicId, setSelectedMicId] = useState<string>('');

  // إعدادات الكاميرا والخلفية وتحسين الصورة
  const [bgMode, setBgMode] = useState<BgMode>('none');
  const [bgBlurAmount, setBgBlurAmount] = useState(14);
  const [customBgUrl, setCustomBgUrl] = useState<string>('');
  const [mirrorCam, setMirrorCam] = useState(true);
  const [pipPos, setPipPos] = useState<PipPos>('bottom-left');
  const [pipShape, setPipShape] = useState<PipShape>('circle');
  const [pipScale, setPipScale] = useState(0.24);
  const [brightness, setBrightness] = useState(105);
  const [contrast, setContrast] = useState(105);
  const [saturation, setSaturation] = useState(105);
  const [aiSegReady, setAiSegReady] = useState(false);

  // إعدادات الصوت والجودة والحجم
  const [micGain, setMicGain] = useState(1.2);
  const [noiseSuppression, setNoiseSuppression] = useState(true);
  const [echoCancellation, setEchoCancellation] = useState(true);
  const [autoGainControl, setAutoGainControl] = useState(true);
  const [micLevel, setMicLevel] = useState(0);
  const [qualityTier, setQualityTier] = useState<QualityTier>('balanced');

  const recorderRef = useRef<MediaRecorder | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const elapsedRef = useRef(0);
  const pausedRef = useRef(false);
  pausedRef.current = paused;

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const camVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const customBgImgRef = useRef<HTMLImageElement | null>(null);
  const segMaskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const personCutCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const segBusyRef = useRef(false);
  const animRef = useRef<number>(0);

  const liveCfgRef = useRef({
    recordMode,
    camEnabled,
    bgMode,
    bgBlurAmount,
    mirrorCam,
    pipPos,
    pipShape,
    pipScale,
    brightness,
    contrast,
    saturation,
  });
  liveCfgRef.current = {
    recordMode,
    camEnabled,
    bgMode,
    bgBlurAmount,
    mirrorCam,
    pipPos,
    pipShape,
    pipScale,
    brightness,
    contrast,
    saturation,
  };

  const desktopBridge = (window as unknown as { QirtasDesktop?: DesktopBridge }).QirtasDesktop;
  const isDesktop = Boolean(desktopBridge?.isDesktop);

  const canDisplayCapture =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && 'getDisplayMedia' in navigator.mediaDevices) &&
    typeof MediaRecorder !== 'undefined';

  const canCameraCapture =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && 'getUserMedia' in navigator.mediaDevices) &&
    typeof MediaRecorder !== 'undefined';

  const refreshDevices = async () => {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) return;
      const list = await navigator.mediaDevices.enumerateDevices();
      const vids = list.filter((d) => d.kind === 'videoinput');
      const auds = list.filter((d) => d.kind === 'audioinput');
      setVideoDevices(vids);
      setAudioDevices(auds);
      if (!selectedCamId && vids[0]) setSelectedCamId(vids[0].deviceId);
      if (!selectedMicId && auds[0]) setSelectedMicId(auds[0].deviceId);
    } catch {
      // ignore
    }
  };

  const refreshCaptureSources = async () => {
    if (!desktopBridge?.getCaptureSources) return;
    try {
      const sources = await desktopBridge.getCaptureSources();
      setCaptureSources(sources);
      if (!selectedSourceId && sources.length > 0) {
        const qirtasWin = sources.find((s) => s.name.includes('قِرْطَاس')) || sources[0];
        setSelectedSourceId(qirtasWin.id);
        await desktopBridge.setCaptureSource?.(qirtasWin.id);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    listRecordings().then(setSavedRecordings).catch(() => {});
    refreshDevices();
    refreshCaptureSources();
    if (desktopBridge?.getRecordingsDir) {
      desktopBridge.getRecordingsDir().then(setRecordingsDir).catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (!customBgUrl) {
      customBgImgRef.current = null;
      return;
    }
    const img = new Image();
    img.onload = () => {
      customBgImgRef.current = img;
    };
    img.src = customBgUrl;
  }, [customBgUrl]);

  // تهيئة العزل الذكي الحقيقي بالذكاء الاصطناعي (MediaPipe SelfieSegmentation محليًا بدون إنترنت)
  useEffect(() => {
    if (!camEnabled || bgMode === 'none') return;
    let cancelled = false;
    type SegInstance = {
      setOptions: (opts: { modelSelection: number }) => void;
      onResults: (cb: (res: { segmentationMask?: CanvasImageSource }) => void) => void;
      send: (input: { image: HTMLVideoElement }) => Promise<void>;
      close: () => Promise<void>;
    };
    type SegCtor = new (cfg: { locateFile: (file: string) => string }) => SegInstance;
    let seg: SegInstance | null = null;
    let timer = 0;

    const loadScript = (): Promise<SegCtor | null> =>
      new Promise((resolve) => {
        const w = window as unknown as { SelfieSegmentation?: SegCtor };
        if (w.SelfieSegmentation) return resolve(w.SelfieSegmentation);
        const existing = document.querySelector('script[data-qirtas-mediapipe]') as HTMLScriptElement | null;
        if (existing) {
          existing.addEventListener('load', () => resolve((window as unknown as { SelfieSegmentation?: SegCtor }).SelfieSegmentation || null));
          return;
        }
        const s = document.createElement('script');
        s.src = '/mediapipe/selfie_segmentation/selfie_segmentation.js';
        s.async = true;
        s.setAttribute('data-qirtas-mediapipe', '1');
        s.onload = () => resolve((window as unknown as { SelfieSegmentation?: SegCtor }).SelfieSegmentation || null);
        s.onerror = () => resolve(null);
        document.head.appendChild(s);
      });

    (async () => {
      const Ctor = await loadScript();
      if (cancelled || !Ctor) return;
      try {
        seg = new Ctor({
          locateFile: (file) => `/mediapipe/selfie_segmentation/${file}`,
        });
        seg.setOptions({ modelSelection: 1 });
        seg.onResults((results) => {
          if (cancelled || !results.segmentationMask) return;
          const maskImg = results.segmentationMask;
          if (!segMaskCanvasRef.current) segMaskCanvasRef.current = document.createElement('canvas');
          const mc = segMaskCanvasRef.current;
          if (mc.width !== 320 || mc.height !== 180) {
            mc.width = 320;
            mc.height = 180;
          }
          const mctx = mc.getContext('2d');
          if (mctx) {
            mctx.clearRect(0, 0, mc.width, mc.height);
            mctx.drawImage(maskImg, 0, 0, mc.width, mc.height);
            setAiSegReady(true);
          }
        });

        timer = window.setInterval(async () => {
          if (cancelled || !seg || segBusyRef.current) return;
          const vid = camVideoRef.current;
          if (!vid || vid.readyState < 2) return;
          segBusyRef.current = true;
          try {
            await seg.send({ image: vid });
          } catch {
            // ignore frame error
          } finally {
            segBusyRef.current = false;
          }
        }, 55);
      } catch {
        // fallback if WASM blocked
      }
    })();

    return () => {
      cancelled = true;
      if (timer) window.clearInterval(timer);
      seg?.close().catch(() => {});
    };
  }, [camEnabled, bgMode]);

  // تشغيل/تحديث معاينة الكاميرا
  useEffect(() => {
    let cancelled = false;
    const stopCam = () => {
      camStreamRef.current?.getTracks().forEach((t) => t.stop());
      camStreamRef.current = null;
      if (camVideoRef.current) camVideoRef.current.srcObject = null;
    };

    if (!camEnabled && recordMode !== 'camera') {
      stopCam();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) return;

    (async () => {
      try {
        stopCam();
        const stream = await navigator.mediaDevices.getUserMedia({
          video: selectedCamId
            ? { deviceId: { exact: selectedCamId }, width: { ideal: 1280 }, height: { ideal: 720 } }
            : { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        camStreamRef.current = stream;
        if (!camVideoRef.current) {
          camVideoRef.current = document.createElement('video');
          camVideoRef.current.muted = true;
          camVideoRef.current.playsInline = true;
        }
        camVideoRef.current.srcObject = stream;
        await camVideoRef.current.play().catch(() => {});
        refreshDevices();
      } catch {
        if (!cancelled) setCamEnabled(false);
      }
    })();

    return () => {
      cancelled = true;
      stopCam();
    };
  }, [camEnabled, selectedCamId, recordMode]);

  // تشغيل/تحديث المايك ومؤشر الصوت الحي
  useEffect(() => {
    let cancelled = false;
    let levelRaf = 0;
    let ctx: AudioContext | null = null;

    const cleanupMic = () => {
      cancelAnimationFrame(levelRaf);
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
      setMicLevel(0);
      if (ctx) {
        ctx.close().catch(() => {});
        ctx = null;
      }
    };

    if (!micEnabled || !navigator.mediaDevices?.getUserMedia) {
      cleanupMic();
      return;
    }

    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            deviceId: selectedMicId ? { exact: selectedMicId } : undefined,
            noiseSuppression,
            echoCancellation,
            autoGainControl,
          },
          video: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        micStreamRef.current = stream;
        refreshDevices();

        const AudioCtx =
          window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          ctx = new AudioCtx();
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          src.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);
          const tick = () => {
            if (cancelled) return;
            analyser.getByteFrequencyData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i++) sum += data[i];
            const avg = sum / data.length / 128;
            setMicLevel(Math.min(1, avg * micGain));
            levelRaf = requestAnimationFrame(tick);
          };
          tick();
        }
      } catch {
        if (!cancelled) setMicEnabled(false);
      }
    })();

    return () => {
      cancelled = true;
      cleanupMic();
    };
  }, [micEnabled, selectedMicId, noiseSuppression, echoCancellation, autoGainControl, micGain]);

  // حلقة تركيب الفيديو الحي (الشاشة + الكاميرا + العزل الحقيقي + الخلفيات)
  useEffect(() => {
    let active = true;

    const drawBackground = (ctx: CanvasRenderingContext2D, w: number, h: number, mode: BgMode) => {
      if (mode === 'chalkboard') {
        const g = ctx.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, '#0f291e');
        g.addColorStop(1, '#081711');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      } else if (mode === 'studio') {
        const g = ctx.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, '#0f172a');
        g.addColorStop(1, '#1e3a8a');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      } else if (mode === 'warm') {
        const g = ctx.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, '#451a03');
        g.addColorStop(1, '#92400e');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      } else if (mode === 'minimal-light') {
        const g = ctx.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, '#f8fafc');
        g.addColorStop(1, '#e2e8f0');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      } else if (mode === 'night-sky') {
        const g = ctx.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, '#090d16');
        g.addColorStop(1, '#312e81');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      } else if (mode === 'quran-wood') {
        const g = ctx.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, '#2c1810');
        g.addColorStop(0.5, '#4a2c1d');
        g.addColorStop(1, '#1e100a');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      } else if (mode === 'green') {
        ctx.fillStyle = '#00b140';
        ctx.fillRect(0, 0, w, h);
      } else if (mode === 'custom' && customBgImgRef.current) {
        ctx.drawImage(customBgImgRef.current, 0, 0, w, h);
      } else {
        ctx.fillStyle = '#111827';
        ctx.fillRect(0, 0, w, h);
      }
    };

    const renderCamProcessed = (targetCtx: CanvasRenderingContext2D, dx: number, dy: number, dw: number, dh: number) => {
      const vid = camVideoRef.current;
      if (!vid || vid.readyState < 2) return;
      const cfg = liveCfgRef.current;

      const drawMirroredVideo = (ctx: CanvasRenderingContext2D, w: number, h: number, extraFilter = '') => {
        ctx.save();
        ctx.filter = `${extraFilter} brightness(${cfg.brightness}%) contrast(${cfg.contrast}%) saturate(${cfg.saturation}%)`.trim();
        if (cfg.mirrorCam) {
          ctx.translate(w, 0);
          ctx.scale(-1, 1);
        }
        ctx.drawImage(vid, 0, 0, w, h);
        ctx.restore();
      };

      if (cfg.bgMode === 'none') {
        targetCtx.save();
        targetCtx.translate(dx, dy);
        drawMirroredVideo(targetCtx, dw, dh);
        targetCtx.restore();
        return;
      }

      const maskCanvas = segMaskCanvasRef.current;
      if (maskCanvas) {
        if (!personCutCanvasRef.current) personCutCanvasRef.current = document.createElement('canvas');
        const pc = personCutCanvasRef.current;
        if (pc.width !== 320 || pc.height !== 180) {
          pc.width = 320;
          pc.height = 180;
        }
        const pctx = pc.getContext('2d');
        if (pctx) {
          pctx.clearRect(0, 0, pc.width, pc.height);
          drawMirroredVideo(pctx, pc.width, pc.height);
          pctx.save();
          pctx.globalCompositeOperation = 'destination-in';
          if (cfg.mirrorCam) {
            pctx.translate(pc.width, 0);
            pctx.scale(-1, 1);
          }
          pctx.drawImage(maskCanvas, 0, 0, pc.width, pc.height);
          pctx.restore();
        }

        // 1) رسم الخلفية (ضبابية أو خلفية بديلة)
        if (cfg.bgMode === 'blur') {
          targetCtx.save();
          targetCtx.translate(dx, dy);
          drawMirroredVideo(targetCtx, dw, dh, `blur(${cfg.bgBlurAmount}px)`);
          targetCtx.restore();
        } else {
          targetCtx.save();
          targetCtx.translate(dx, dy);
          drawBackground(targetCtx, dw, dh, cfg.bgMode);
          targetCtx.restore();
        }

        // 2) رسم الشخص المعزول بدقة فوق الخلفية
        targetCtx.drawImage(pc, dx, dy, dw, dh);
        return;
      }

      // احتياط أثناء تحميل النموذج
      targetCtx.save();
      targetCtx.translate(dx, dy);
      drawMirroredVideo(targetCtx, dw, dh);
      targetCtx.restore();
    };

    const loop = () => {
      if (!active) return;
      const canvas = previewCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const cfg = liveCfgRef.current;
          const w = canvas.width;
          const h = canvas.height;
          ctx.clearRect(0, 0, w, h);

          const scr = screenVideoRef.current;
          if (cfg.recordMode === 'screen' && scr && scr.readyState >= 2) {
            ctx.drawImage(scr, 0, 0, w, h);
          } else if (cfg.recordMode === 'camera' && cfg.camEnabled) {
            renderCamProcessed(ctx, 0, 0, w, h);
          } else {
            drawBackground(ctx, w, h, cfg.bgMode === 'none' || cfg.bgMode === 'blur' ? 'studio' : cfg.bgMode);
            ctx.fillStyle = 'rgba(255,255,255,0.9)';
            ctx.font = 'bold 24px system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('استوديو تسجيل قِرْطَاس — جاهز للشرح', w / 2, h / 2 - 12);
            ctx.font = '16px system-ui, sans-serif';
            ctx.fillStyle = 'rgba(255,255,255,0.7)';
            ctx.fillText(
              cfg.recordMode === 'screen'
                ? 'اضغط «بدء التسجيل» وسيتم تصغير هذه النافذة تلقائيًا لتشرح على الكتاب والسبورة بحرية'
                : 'فعّل الكاميرا للمعاينة والتسجيل المباشر',
              w / 2,
              h / 2 + 22,
            );
          }

          // الكاميرا العائمة (PiP) أثناء تسجيل الشاشة
          if (cfg.recordMode === 'screen' && cfg.camEnabled && camVideoRef.current?.readyState && camVideoRef.current.readyState >= 2) {
            const margin = Math.round(w * 0.024);
            const pipW = Math.round(w * cfg.pipScale);
            const pipH = cfg.pipShape === 'circle' ? pipW : Math.round(pipW * 0.68);
            const px = cfg.pipPos.includes('left') ? margin : w - pipW - margin;
            const py = cfg.pipPos.includes('top') ? margin : h - pipH - margin;

            ctx.save();
            ctx.beginPath();
            if (cfg.pipShape === 'circle') {
              ctx.arc(px + pipW / 2, py + pipH / 2, pipW / 2, 0, Math.PI * 2);
            } else {
              ctx.roundRect(px, py, pipW, pipH, 16);
            }
            ctx.clip();
            renderCamProcessed(ctx, px, py, pipW, pipH);
            ctx.restore();

            ctx.save();
            ctx.strokeStyle = 'rgba(255,255,255,0.92)';
            ctx.lineWidth = 3;
            ctx.beginPath();
            if (cfg.pipShape === 'circle') {
              ctx.arc(px + pipW / 2, py + pipH / 2, pipW / 2, 0, Math.PI * 2);
            } else {
              ctx.roundRect(px, py, pipW, pipH, 16);
            }
            ctx.stroke();
            ctx.restore();
          }
        }
      }
      animRef.current = requestAnimationFrame(loop);
    };

    animRef.current = requestAnimationFrame(loop);
    return () => {
      active = false;
      cancelAnimationFrame(animRef.current);
    };
  }, []);

  useEffect(() => {
    if (!recording) return;
    const t = window.setInterval(() => {
      if (pausedRef.current) return;
      setElapsedSec((s) => {
        elapsedRef.current = s + 1;
        return s + 1;
      });
    }, 1000);
    return () => window.clearInterval(t);
  }, [recording]);

  const startRecording = async () => {
    setRecordError('');
    setLastSavedPath('');
    const tier = QUALITY_TIERS[qualityTier];
    try {
      const canvas = previewCanvasRef.current;
      if (!canvas) {
        setRecordError('تعذّر تهيئة لوحة التسجيل.');
        return;
      }

      if (recordMode === 'screen') {
        if (!canDisplayCapture) {
          setRecordError('التقاط الشاشة غير متاح على هذا المتصفح؛ جرّب وضع «كاميرا المعلم» أو استخدم نسخة الكمبيوتر.');
          return;
        }
        if (desktopBridge?.setCaptureSource && selectedSourceId) {
          await desktopBridge.setCaptureSource(selectedSourceId);
        }
        const screenStream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: tier.fps },
          audio: systemAudio,
        });
        screenStreamRef.current = screenStream;
        if (!screenVideoRef.current) {
          screenVideoRef.current = document.createElement('video');
          screenVideoRef.current.muted = true;
          screenVideoRef.current.playsInline = true;
        }
        screenVideoRef.current.srcObject = screenStream;
        await screenVideoRef.current.play().catch(() => {});
      } else if (!camEnabled || !camStreamRef.current) {
        setRecordError('يرجى تفعيل الكاميرا أولًا للتسجيل في وضع الكاميرا.');
        return;
      }

      const canvasStream = canvas.captureStream(tier.fps);
      const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx && (micStreamRef.current || screenStreamRef.current?.getAudioTracks().length)) {
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const dest = ctx.createMediaStreamDestination();
        if (micEnabled && micStreamRef.current && micStreamRef.current.getAudioTracks().length > 0) {
          const micSrc = ctx.createMediaStreamSource(micStreamRef.current);
          const gainNode = ctx.createGain();
          gainNode.gain.value = micGain;
          micSrc.connect(gainNode);
          gainNode.connect(dest);
        }
        if (systemAudio && screenStreamRef.current && screenStreamRef.current.getAudioTracks().length > 0) {
          const sysSrc = ctx.createMediaStreamSource(screenStreamRef.current);
          sysSrc.connect(dest);
        }
        dest.stream.getAudioTracks().forEach((t) => tracks.push(t));
      } else if (micEnabled && micStreamRef.current) {
        micStreamRef.current.getAudioTracks().forEach((t) => tracks.push(t));
      }

      const combined = new MediaStream(tracks);
      chunksRef.current = [];
      elapsedRef.current = 0;

      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
          ? 'video/webm;codecs=vp8,opus'
          : 'video/webm';

      const rec = new MediaRecorder(combined, {
        mimeType: mime,
        videoBitsPerSecond: Math.round(tier.mbps * 1_000_000),
      });
      recorderRef.current = rec;

      rec.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: 'video/webm' });
        const name = `شرح-قرطاس-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.webm`;
        const meta: SavedRecordingMeta = {
          id: `rec-${Date.now()}`,
          name,
          sizeBytes: blob.size,
          durationSec: elapsedRef.current,
          createdAt: Date.now(),
        };
        await saveRecording(meta, blob).catch(() => {});
        setSavedRecordings(await listRecordings().catch(() => []));

        if (desktopBridge?.saveRecording) {
          try {
            const arr = new Uint8Array(await blob.arrayBuffer());
            const saved = await desktopBridge.saveRecording(name, arr);
            if (saved?.filePath) setLastSavedPath(saved.filePath);
          } catch {
            // fallback to browser download
          }
        } else {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = name;
          a.click();
          URL.revokeObjectURL(url);
        }

        screenStreamRef.current?.getTracks().forEach((tr) => tr.stop());
        screenStreamRef.current = null;
        if (screenVideoRef.current) screenVideoRef.current.srcObject = null;
        audioCtxRef.current?.close().catch(() => {});
        audioCtxRef.current = null;

        setRecording(false);
        setPaused(false);
        setElapsedSec(0);
        onRestore();
      };

      screenStreamRef.current?.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (rec.state !== 'inactive') rec.stop();
      });

      rec.start(1000);
      setRecording(true);
      setPaused(false);

      // تصغير الاستوديو تلقائيًا في وضع الشاشة لتتمكن من الشرح والكتابة بحرية دون إيقاف التسجيل
      if (recordMode === 'screen') {
        window.setTimeout(() => onMinimize(), 350);
      }
    } catch {
      setRecordError('تم إلغاء التسجيل أو تعذّر الوصول إلى الشاشة/الكاميرا.');
    }
  };

  const togglePause = () => {
    const rec = recorderRef.current;
    if (!rec) return;
    if (rec.state === 'recording') {
      rec.pause();
      setPaused(true);
    } else if (rec.state === 'paused') {
      rec.resume();
      setPaused(false);
    }
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  const fmtTime = (sec: number) => {
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
  };

  const tierCfg = QUALITY_TIERS[qualityTier];

  return (
    <>
      {/* شريط عائم للتسجيل عند تصغير الاستوديو حتى تشرح على الكتاب والسبورة بحرية */}
      {minimized && (
        <div
          style={{
            position: 'fixed',
            bottom: 18,
            left: 18,
            zIndex: 600,
            background: 'var(--bg-elevated)',
            border: '2px solid var(--danger)',
            borderRadius: 999,
            padding: '7px 14px',
            boxShadow: '0 10px 30px rgba(0,0,0,0.28)',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: '50%',
              background: paused ? 'var(--amber)' : 'var(--danger)',
              display: 'inline-block',
            }}
          />
          <span style={{ fontWeight: 800, fontSize: 13, minWidth: 46 }}>
            {recording ? fmtTime(elapsedSec) : 'جاهز'}
          </span>
          {recording && (
            <>
              <button
                type="button"
                className="btn btn-soft btn-sm"
                onClick={togglePause}
                title={paused ? 'استئناف التسجيل' : 'إيقاف مؤقت'}
              >
                {paused ? <Play size={13} /> : <Pause size={13} />}
                {paused ? 'استئناف' : 'مؤقت'}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                style={{ background: 'var(--danger)', color: '#fff' }}
                onClick={stopRecording}
                title="إنهاء وحفظ الفيديو"
              >
                <Square size={13} /> إيقاف وحفظ
              </button>
            </>
          )}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onRestore}
            title="فتح نافذة الاستوديو"
          >
            <Maximize2 size={13} /> الاستوديو
          </button>
        </div>
      )}

      {/* نافذة الاستوديو (تبقى مركّبة في الخلفية عند التصغير حتى لا ينقطع التسجيل!) */}
      <div
        className="modal-backdrop"
        style={{ display: minimized ? 'none' : 'flex' }}
        onClick={() => (recording ? onMinimize() : onClose())}
        role="dialog"
        aria-modal="true"
        aria-label="استوديو التسجيل والعرض والكاميرا"
      >
        <div className="modal-card wide" style={{ maxWidth: 940 }} onClick={(e) => e.stopPropagation()}>
          <div className="modal-header">
            <h2>
              <Presentation size={18} color="var(--accent)" />
              استوديو تسجيل الفيديو والكاميرا والعرض (OBS)
            </h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {recording && (
                <button
                  type="button"
                  className="btn btn-soft btn-sm"
                  onClick={onMinimize}
                  title="تصغير النافذة ومواصلة الشرح والتسجيل على الكتاب والسبورة"
                >
                  <Minimize2 size={14} /> تصغير ومواصلة الشرح
                </button>
              )}
              <button
                className="icon-btn"
                onClick={() => (recording ? onMinimize() : onClose())}
                aria-label={recording ? 'تصغير' : 'إغلاق'}
                title={recording ? 'تصغير بدون إيقاف التسجيل' : 'إغلاق'}
              >
                <X size={18} />
              </button>
            </div>
          </div>

          <div className="modal-body" style={{ gap: 14 }}>
            {/* مسار الحفظ الواضح */}
            <div
              style={{
                background: 'var(--accent-soft)',
                border: '1px solid var(--border)',
                borderRadius: 10,
                padding: '8px 12px',
                fontSize: 12.5,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <div>
                <strong>مكان حفظ الفيديوهات: </strong>
                <span dir="ltr" style={{ fontFamily: 'monospace', fontSize: 11.5 }}>
                  {isDesktop
                    ? recordingsDir || 'Videos\\قِرْطَاس - التسجيلات'
                    : 'داخل مكتبة تسجيلات قِرْطَاس + مجلد التنزيلات (Downloads)'}
                </span>
                {lastSavedPath && (
                  <div style={{ color: 'var(--accent)', fontWeight: 700, marginTop: 2 }}>
                    تم حفظ آخر تسجيل في: <span dir="ltr">{lastSavedPath}</span>
                  </div>
                )}
              </div>
              {isDesktop && desktopBridge?.openRecordingsFolder && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => desktopBridge.openRecordingsFolder?.(lastSavedPath || undefined)}
                >
                  <FolderOpen size={14} /> فتح مجلد التسجيلات
                </button>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 12 }}>
              {/* المعاينة وأزرار التحكم */}
              <div style={{ background: '#0b101b', borderRadius: 12, overflow: 'hidden', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column' }}>
                <canvas
                  ref={previewCanvasRef}
                  width={tierCfg.w}
                  height={tierCfg.h}
                  style={{ width: '100%', aspectRatio: '16 / 9', display: 'block', background: '#0b101b' }}
                />
                <div style={{ padding: '10px 12px', background: 'var(--bg-elevated)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {!recording ? (
                      <button
                        className="btn btn-primary btn-sm"
                        disabled={!canDisplayCapture && !canCameraCapture}
                        onClick={startRecording}
                      >
                        <Video size={14} /> بدء التسجيل المباشر
                      </button>
                    ) : (
                      <>
                        <button type="button" className="btn btn-soft btn-sm" onClick={togglePause}>
                          {paused ? <Play size={13} /> : <Pause size={13} />}
                          {paused ? 'استئناف' : 'إيقاف مؤقت'}
                        </button>
                        <button className="btn btn-sm" style={{ background: 'var(--danger)', color: '#fff' }} onClick={stopRecording}>
                          <Square size={13} /> إيقاف وحفظ ({fmtTime(elapsedSec)})
                        </button>
                      </>
                    )}
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        if (recording) onMinimize();
                        else onClose();
                        onStartPresentation();
                      }}
                    >
                      <Presentation size={14} /> وضع العرض
                    </button>
                  </div>
                  {recording && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5, fontWeight: 700, color: 'var(--danger)' }}>
                      <Clock size={13} /> {fmtTime(elapsedSec)}
                    </span>
                  )}
                </div>
                {recordError && (
                  <div style={{ fontSize: 12, color: 'var(--danger)', padding: '6px 12px', background: 'var(--bg-elevated)' }}>
                    {recordError}
                  </div>
                )}
              </div>

              {/* لوحة التحكم: مصدر الشاشة + الكاميرا + الخلفيات + المايك */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {/* اختيار وضع التسجيل والشاشة الداخلية أو الخارجية */}
                <div style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: 10, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Monitor size={14} color="var(--accent)" /> وضع التسجيل والشاشة
                    </span>
                    {isDesktop && (
                      <button type="button" className="btn btn-soft btn-sm" onClick={refreshCaptureSources} title="تحديث قائمة النوافذ والشاشات">
                        <RefreshCw size={12} /> تحديث
                      </button>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${recordMode === 'screen' ? 'btn-primary' : 'btn-soft'}`}
                      onClick={() => setRecordMode('screen')}
                    >
                      <Monitor size={13} /> مشاركة الشاشة / التطبيق
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${recordMode === 'camera' ? 'btn-primary' : 'btn-soft'}`}
                      onClick={() => {
                        setRecordMode('camera');
                        setCamEnabled(true);
                      }}
                    >
                      <Camera size={13} /> كاميرا المعلم فقط
                    </button>
                  </div>

                  {recordMode === 'screen' && isDesktop && captureSources.length > 0 && (
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11.5 }}>
                      <span>اختر الشاشة (الداخلية أو الخارجية / نافذة أخرى):</span>
                      <select
                        className="input"
                        style={{ height: 32, fontSize: 12 }}
                        value={selectedSourceId}
                        onChange={async (e) => {
                          const id = e.target.value;
                          setSelectedSourceId(id);
                          await desktopBridge?.setCaptureSource?.(id);
                        }}
                      >
                        {captureSources.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.kind === 'screen' ? '🖥️ شاشة كاملة: ' : '🪟 نافذة: '}
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>

                {/* الكاميرا والعزل الحقيقي والخلفيات */}
                <div style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: 10, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ fontSize: 12.5, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Camera size={14} color="var(--accent)" /> الكاميرا والعزل والخلفيات
                      {bgMode !== 'none' && aiSegReady && (
                        <span style={{ fontSize: 10.5, color: 'var(--accent)', background: 'var(--accent-soft)', padding: '2px 6px', borderRadius: 99 }}>
                          عزل ذكي نشط
                        </span>
                      )}
                    </span>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className={`btn btn-sm ${camEnabled ? 'btn-primary' : 'btn-soft'}`}
                        onClick={() => setCamEnabled((v) => !v)}
                      >
                        {camEnabled ? 'مفعّلة' : 'تشغيل'}
                      </button>
                      <button
                        type="button"
                        className={`btn btn-sm ${mirrorCam ? 'btn-secondary' : 'btn-soft'}`}
                        onClick={() => setMirrorCam((v) => !v)}
                      >
                        عكس
                      </button>
                    </div>
                  </div>

                  {videoDevices.length > 0 && (
                    <select
                      className="input"
                      style={{ height: 32, fontSize: 12 }}
                      value={selectedCamId}
                      onChange={(e) => setSelectedCamId(e.target.value)}
                    >
                      {videoDevices.map((d, i) => (
                        <option key={d.deviceId || i} value={d.deviceId}>
                          {d.label || `كاميرا ${i + 1}`}
                        </option>
                      ))}
                    </select>
                  )}

                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    {(Object.keys(BG_LABELS) as BgMode[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        className={`pen-preset-btn ${bgMode === m ? 'active' : ''}`}
                        onClick={() => setBgMode(m)}
                      >
                        {BG_LABELS[m]}
                      </button>
                    ))}
                    <label className="pen-preset-btn" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                      <ImageIcon size={12} /> صورة من جهازك
                      <input
                        type="file"
                        accept="image/*"
                        hidden
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          setCustomBgUrl(URL.createObjectURL(f));
                          setBgMode('custom');
                        }}
                      />
                    </label>
                  </div>

                  {bgMode === 'blur' && (
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11.5 }}>
                      <span>درجة العزل والضبابية ({bgBlurAmount}px):</span>
                      <input type="range" min={4} max={24} value={bgBlurAmount} onChange={(e) => setBgBlurAmount(Number(e.target.value))} style={{ flex: 1 }} />
                    </label>
                  )}

                  {recordMode === 'screen' && camEnabled && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 11.5 }}>
                      <select className="input" style={{ width: 'auto', height: 28, fontSize: 11.5 }} value={pipPos} onChange={(e) => setPipPos(e.target.value as PipPos)}>
                        <option value="bottom-left">أسفل يسار</option>
                        <option value="bottom-right">أسفل يمين</option>
                        <option value="top-left">أعلى يسار</option>
                        <option value="top-right">أعلى يمين</option>
                      </select>
                      <select className="input" style={{ width: 'auto', height: 28, fontSize: 11.5 }} value={pipShape} onChange={(e) => setPipShape(e.target.value as PipShape)}>
                        <option value="circle">دائرية</option>
                        <option value="rounded">مستطيلة</option>
                      </select>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <span>الحجم:</span>
                        <input type="range" min={0.14} max={0.38} step={0.02} value={pipScale} onChange={(e) => setPipScale(Number(e.target.value))} style={{ width: 65 }} />
                      </label>
                    </div>
                  )}
                </div>

                {/* الصوت والمايك */}
                <div style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: 10, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ fontSize: 12.5, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                      {micEnabled ? <Mic size={14} color="var(--accent)" /> : <MicOff size={14} color="var(--danger)" />}
                      الصوت والميكروفون
                    </span>
                    <button
                      type="button"
                      className={`btn btn-sm ${micEnabled ? 'btn-primary' : 'btn-soft'}`}
                      onClick={() => setMicEnabled((v) => !v)}
                    >
                      {micEnabled ? 'المايك مفعّل' : 'المايك مكتوم'}
                    </button>
                  </div>

                  {audioDevices.length > 0 && (
                    <select
                      className="input"
                      style={{ height: 32, fontSize: 12 }}
                      value={selectedMicId}
                      onChange={(e) => setSelectedMicId(e.target.value)}
                    >
                      {audioDevices.map((d, i) => (
                        <option key={d.deviceId || i} value={d.deviceId}>
                          {d.label || `ميكروفون ${i + 1}`}
                        </option>
                      ))}
                    </select>
                  )}

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11.5 }}>
                    <span>قوة المايك ({Math.round(micGain * 100)}%):</span>
                    <input type="range" min={0} max={2} step={0.1} value={micGain} onChange={(e) => setMicGain(Number(e.target.value))} style={{ flex: 1 }} />
                  </div>

                  <div style={{ height: 6, background: 'var(--bg-subtle)', borderRadius: 99, overflow: 'hidden' }}>
                    <div style={{ width: `${Math.round(micLevel * 100)}%`, height: '100%', background: micLevel > 0.85 ? 'var(--danger)' : 'var(--accent)', transition: 'width 60ms linear' }} />
                  </div>

                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: 11.5 }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <input type="checkbox" checked={noiseSuppression} onChange={(e) => setNoiseSuppression(e.target.checked)} />
                      عزل الضوضاء
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <input type="checkbox" checked={echoCancellation} onChange={(e) => setEchoCancellation(e.target.checked)} />
                      منع الصدى
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <input type="checkbox" checked={autoGainControl} onChange={(e) => setAutoGainControl(e.target.checked)} />
                      توازن تلقائي
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <input type="checkbox" checked={systemAudio} onChange={(e) => setSystemAudio(e.target.checked)} />
                      صوت الجهاز
                    </label>
                  </div>
                </div>
              </div>
            </div>

            {/* التحكم في جودة وحجم الفيديو وتحسين الصورة */}
            <div style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: 10, padding: 10, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', fontSize: 12 }}>
              <span style={{ fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Sliders size={14} color="var(--accent)" /> الجودة وحجم الملف:
              </span>
              <select
                className="input"
                style={{ width: 'auto', height: 30, fontSize: 12 }}
                value={qualityTier}
                onChange={(e) => setQualityTier(e.target.value as QualityTier)}
              >
                {(Object.keys(QUALITY_TIERS) as QualityTier[]).map((k) => (
                  <option key={k} value={k}>
                    {QUALITY_TIERS[k].label} — {QUALITY_TIERS[k].approxPerMin}
                  </option>
                ))}
              </select>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Sparkles size={12} color="var(--accent)" /> سطوع ({brightness}%):
                <input type="range" min={80} max={140} value={brightness} onChange={(e) => setBrightness(Number(e.target.value))} style={{ width: 65 }} />
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                تباين ({contrast}%):
                <input type="range" min={85} max={140} value={contrast} onChange={(e) => setContrast(Number(e.target.value))} style={{ width: 65 }} />
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                تشبع ({saturation}%):
                <input type="range" min={80} max={140} value={saturation} onChange={(e) => setSaturation(Number(e.target.value))} style={{ width: 65 }} />
              </label>
            </div>

            {previewVideoUrl && (
              <div style={{ background: '#0b101b', borderRadius: 10, padding: 8, border: '1px solid var(--border)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, color: '#fff', fontSize: 12 }}>
                  <span>معاينة التسجيل المحفوظ</span>
                  <button
                    type="button"
                    className="btn btn-soft btn-sm"
                    onClick={() => {
                      URL.revokeObjectURL(previewVideoUrl);
                      setPreviewVideoUrl('');
                    }}
                  >
                    إغلاق المعاينة
                  </button>
                </div>
                <video src={previewVideoUrl} controls autoPlay style={{ width: '100%', maxHeight: 280, borderRadius: 8 }} />
              </div>
            )}

            {savedRecordings.length > 0 && (
              <div>
                <h3 style={{ margin: '0 0 8px', fontSize: 14.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Video size={16} color="var(--accent)" />
                  التسجيلات المحفوظة على جهازك ({savedRecordings.length})
                </h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {savedRecordings.map((rec) => (
                    <div
                      key={rec.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        padding: '8px 12px',
                        background: 'var(--bg-elevated)',
                        border: '1px solid var(--border)',
                        borderRadius: 8,
                        fontSize: 12.5,
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <strong style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {rec.name}
                        </strong>
                        <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                          {fmtTime(rec.durationSec)} • {formatBytes(rec.sizeBytes)} • {formatRelativeDate(rec.createdAt)}
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button
                          className="btn btn-soft btn-sm"
                          onClick={async () => {
                            const blob = await loadRecordingBlob(rec.id);
                            if (!blob) return;
                            if (previewVideoUrl) URL.revokeObjectURL(previewVideoUrl);
                            setPreviewVideoUrl(URL.createObjectURL(blob));
                          }}
                          title="تشغيل ومعاينة الفيديو"
                        >
                          <Play size={13} /> تشغيل
                        </button>
                        <button
                          className="btn btn-soft btn-sm"
                          onClick={async () => {
                            const blob = await loadRecordingBlob(rec.id);
                            if (!blob) return;
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = rec.name;
                            a.click();
                            URL.revokeObjectURL(url);
                          }}
                          title="تنزيل الفيديو"
                        >
                          <Download size={13} /> تنزيل
                        </button>
                        <button
                          className="icon-btn"
                          style={{ width: 28, height: 28, color: 'var(--danger)' }}
                          onClick={async () => {
                            await deleteRecording(rec.id);
                            setSavedRecordings(await listRecordings());
                          }}
                          title="حذف التسجيل"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div>
              <h3 style={{ margin: '0 0 8px', fontSize: 14.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Keyboard size={16} color="var(--accent)" />
                اختصارات لوحة المفاتيح
              </h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 6 }}>
                {SHORTCUTS.map((s) => (
                  <div
                    key={s.key}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      padding: '6px 10px',
                      background: 'var(--bg-elevated)',
                      border: '1px solid var(--border)',
                      borderRadius: 8,
                      fontSize: 12,
                    }}
                  >
                    <span style={{ color: 'var(--text-secondary)' }}>{s.desc}</span>
                    <kbd
                      style={{
                        background: 'var(--bg-subtle)',
                        border: '1px solid var(--border)',
                        borderRadius: 5,
                        padding: '2px 6px',
                        fontSize: 11,
                        fontWeight: 600,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {s.key}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
