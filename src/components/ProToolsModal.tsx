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
  onClose: () => void;
  onStartPresentation: () => void;
}

type RecordMode = 'screen' | 'camera';
type BgMode = 'none' | 'blur' | 'chalkboard' | 'studio' | 'warm' | 'green' | 'custom';
type PipPos = 'bottom-left' | 'bottom-right' | 'top-left' | 'top-right';
type PipShape = 'circle' | 'rounded';
type QualityPreset = '720p' | '1080p';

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
  warm: 'خلفية دافئة',
  green: 'كروما خضراء',
  custom: 'صورة مخصصة',
};

export const ProToolsModal: React.FC<ProToolsModalProps> = ({
  onClose,
  onStartPresentation,
}) => {
  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [recordError, setRecordError] = useState('');
  const [savedRecordings, setSavedRecordings] = useState<SavedRecordingMeta[]>([]);

  // وضع التسجيل والكاميرا والمايك
  const [recordMode, setRecordMode] = useState<RecordMode>('screen');
  const [camEnabled, setCamEnabled] = useState(true);
  const [micEnabled, setMicEnabled] = useState(true);
  const [systemAudio, setSystemAudio] = useState(true);

  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedCamId, setSelectedCamId] = useState<string>('');
  const [selectedMicId, setSelectedMicId] = useState<string>('');

  // إعدادات الكاميرا والخلفية وتحسين الصورة
  const [bgMode, setBgMode] = useState<BgMode>('none');
  const [bgSensitivity, setBgSensitivity] = useState(34);
  const [customBgUrl, setCustomBgUrl] = useState<string>('');
  const [mirrorCam, setMirrorCam] = useState(true);
  const [pipPos, setPipPos] = useState<PipPos>('bottom-left');
  const [pipShape, setPipShape] = useState<PipShape>('circle');
  const [pipScale, setPipScale] = useState(0.24);
  const [brightness, setBrightness] = useState(105);
  const [contrast, setContrast] = useState(105);
  const [saturation, setSaturation] = useState(105);

  // إعدادات الصوت والجودة
  const [micGain, setMicGain] = useState(1.2);
  const [noiseSuppression, setNoiseSuppression] = useState(true);
  const [echoCancellation, setEchoCancellation] = useState(true);
  const [autoGainControl, setAutoGainControl] = useState(true);
  const [micLevel, setMicLevel] = useState(0);
  const [quality, setQuality] = useState<QualityPreset>('1080p');
  const [fps, setFps] = useState<30 | 60>(30);
  const [bitrateMbps, setBitrateMbps] = useState<number>(5);
  const [hasBgRef, setHasBgRef] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const elapsedRef = useRef(0);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const camVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const bgRefPixelsRef = useRef<Uint8ClampedArray | null>(null);
  const bgRefSizeRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 });
  const customBgImgRef = useRef<HTMLImageElement | null>(null);
  const offscreenCamRef = useRef<HTMLCanvasElement | null>(null);
  const animRef = useRef<number>(0);

  // إعدادات متغيرة يقرأها حلقة الرسم في كل إطار
  const liveCfgRef = useRef({
    recordMode,
    camEnabled,
    bgMode,
    bgSensitivity,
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
    bgSensitivity,
    mirrorCam,
    pipPos,
    pipShape,
    pipScale,
    brightness,
    contrast,
    saturation,
  };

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

  useEffect(() => {
    listRecordings().then(setSavedRecordings).catch(() => {});
    refreshDevices();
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

        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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

  // حلقة تركيب الفيديو الحي (الشاشة + الكاميرا + الخلفية + تحسين الصورة)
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
        g.addColorStop(1, '#78350f');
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

      if (!offscreenCamRef.current) offscreenCamRef.current = document.createElement('canvas');
      const oc = offscreenCamRef.current;
      const procW = 320;
      const procH = 180;
      if (oc.width !== procW || oc.height !== procH) {
        oc.width = procW;
        oc.height = procH;
      }
      const octx = oc.getContext('2d', { willReadFrequently: true });
      if (!octx) return;

      octx.save();
      octx.filter = `brightness(${cfg.brightness}%) contrast(${cfg.contrast}%) saturate(${cfg.saturation}%)`;
      if (cfg.mirrorCam) {
        octx.translate(procW, 0);
        octx.scale(-1, 1);
      }
      octx.drawImage(vid, 0, 0, procW, procH);
      octx.restore();

      if (cfg.bgMode === 'none') {
        targetCtx.drawImage(oc, dx, dy, dw, dh);
        return;
      }

      if (cfg.bgMode === 'blur') {
        // خلفية ضبابية ناعمة + إبقاء الوسط حادًا
        targetCtx.save();
        targetCtx.filter = 'blur(12px)';
        targetCtx.drawImage(oc, dx, dy, dw, dh);
        targetCtx.filter = 'none';
        targetCtx.beginPath();
        targetCtx.ellipse(dx + dw * 0.5, dy + dh * 0.52, dw * 0.34, dh * 0.44, 0, 0, Math.PI * 2);
        targetCtx.clip();
        targetCtx.drawImage(oc, dx, dy, dw, dh);
        targetCtx.restore();
        return;
      }

      // استبدال الخلفية (باستخدام إطار مرجعي إن التقطه المستخدم، أو قناع ذكي للوسط)
      const bgCanvas = document.createElement('canvas');
      bgCanvas.width = procW;
      bgCanvas.height = procH;
      const bctx = bgCanvas.getContext('2d');
      if (!bctx) return;
      drawBackground(bctx, procW, procH, cfg.bgMode);

      const ref = bgRefPixelsRef.current;
      const refSz = bgRefSizeRef.current;
      if (ref && refSz.w === procW && refSz.h === procH) {
        const frame = octx.getImageData(0, 0, procW, procH);
        const bgImg = bctx.getImageData(0, 0, procW, procH);
        const d = frame.data;
        const b = bgImg.data;
        const thresh = cfg.bgSensitivity * 2.2;
        for (let i = 0; i < d.length; i += 4) {
          const dr = Math.abs(d[i] - ref[i]);
          const dg = Math.abs(d[i + 1] - ref[i + 1]);
          const db = Math.abs(d[i + 2] - ref[i + 2]);
          const diff = (dr + dg + db) / 3;
          if (diff < thresh) {
            d[i] = b[i];
            d[i + 1] = b[i + 1];
            d[i + 2] = b[i + 2];
          }
        }
        octx.putImageData(frame, 0, 0);
        targetCtx.drawImage(oc, dx, dy, dw, dh);
      } else {
        targetCtx.drawImage(bgCanvas, dx, dy, dw, dh);
        targetCtx.save();
        targetCtx.beginPath();
        targetCtx.ellipse(dx + dw * 0.5, dy + dh * 0.54, dw * 0.36, dh * 0.46, 0, 0, Math.PI * 2);
        targetCtx.clip();
        targetCtx.drawImage(oc, dx, dy, dw, dh);
        targetCtx.restore();
      }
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
            ctx.fillStyle = 'rgba(255,255,255,0.88)';
            ctx.font = 'bold 26px system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('معاينة استوديو قِرْطَاس — جاهز للتسجيل', w / 2, h / 2 - 10);
            ctx.font = '18px system-ui, sans-serif';
            ctx.fillStyle = 'rgba(255,255,255,0.65)';
            ctx.fillText(
              cfg.recordMode === 'screen'
                ? 'اضغط «بدء التسجيل» لاختيار الشاشة أو نافذة الكتاب'
                : 'فعّل الكاميرا للمعاينة والتسجيل المباشر',
              w / 2,
              h / 2 + 24,
            );
          }

          // رسم الكاميرا العائمة (PiP) أثناء وضع الشاشة
          if (cfg.recordMode === 'screen' && cfg.camEnabled && camVideoRef.current?.readyState && camVideoRef.current.readyState >= 2) {
            const margin = Math.round(w * 0.025);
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
            ctx.strokeStyle = 'rgba(255,255,255,0.9)';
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

  const captureBackgroundReference = () => {
    const vid = camVideoRef.current;
    if (!vid || vid.readyState < 2) {
      setRecordError('شغّل الكاميرا أولًا لالتقاط الخلفية الفارغة.');
      return;
    }
    const c = document.createElement('canvas');
    c.width = 320;
    c.height = 180;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    if (mirrorCam) {
      ctx.translate(c.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(vid, 0, 0, c.width, c.height);
    bgRefPixelsRef.current = ctx.getImageData(0, 0, c.width, c.height).data;
    bgRefSizeRef.current = { w: c.width, h: c.height };
    setHasBgRef(true);
    setRecordError('');
  };

  useEffect(() => {
    if (!recording) return;
    const t = window.setInterval(() => {
      setElapsedSec((s) => {
        elapsedRef.current = s + 1;
        return s + 1;
      });
    }, 1000);
    return () => window.clearInterval(t);
  }, [recording]);

  const startRecording = async () => {
    setRecordError('');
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
        const screenStream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: fps },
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

      // دمج الفيديو من Canvas + الصوت من المايك وصوت الشاشة
      const canvasStream = canvas.captureStream(fps);
      const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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
        videoBitsPerSecond: bitrateMbps * 1_000_000,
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

        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        a.click();
        URL.revokeObjectURL(url);

        screenStreamRef.current?.getTracks().forEach((tr) => tr.stop());
        screenStreamRef.current = null;
        if (screenVideoRef.current) screenVideoRef.current.srcObject = null;
        audioCtxRef.current?.close().catch(() => {});
        audioCtxRef.current = null;

        setRecording(false);
        setElapsedSec(0);
      };

      screenStreamRef.current?.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (rec.state !== 'inactive') rec.stop();
      });

      rec.start(1000);
      setRecording(true);
    } catch {
      setRecordError('تم إلغاء التسجيل أو تعذّر الوصول إلى الشاشة/الكاميرا.');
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

  const canvasW = quality === '1080p' ? 1920 : 1280;
  const canvasH = quality === '1080p' ? 1080 : 720;

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="استوديو التسجيل والعرض والكاميرا">
      <div className="modal-card wide" style={{ maxWidth: 920 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            <Presentation size={18} color="var(--accent)" />
            استوديو تسجيل الفيديو والكاميرا والعرض (OBS)
          </h2>
          <button className="icon-btn" onClick={onClose} aria-label="إغلاق">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ gap: 14 }}>
          {/* معاينة البث والتسجيل */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12 }}>
            <div style={{ background: '#0b101b', borderRadius: 12, overflow: 'hidden', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column' }}>
              <canvas
                ref={previewCanvasRef}
                width={canvasW}
                height={canvasH}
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
                    <button className="btn btn-sm" style={{ background: 'var(--danger)', color: '#fff' }} onClick={stopRecording}>
                      <Square size={13} /> إيقاف وحفظ ({fmtTime(elapsedSec)})
                    </button>
                  )}
                  <button
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      onClose();
                      onStartPresentation();
                    }}
                  >
                    <Presentation size={14} /> وضع العرض
                  </button>
                </div>
                {recording && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5, fontWeight: 700, color: 'var(--danger)' }}>
                    <Clock size={13} /> جارٍ التسجيل {fmtTime(elapsedSec)}
                  </span>
                )}
              </div>
              {recordError && (
                <div style={{ fontSize: 12, color: 'var(--danger)', padding: '6px 12px', background: 'var(--bg-elevated)' }}>
                  {recordError}
                </div>
              )}
            </div>

            {/* لوحة التحكم في الكاميرا والخلفية والصوت */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {/* وضع التسجيل */}
              <div style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: 10, padding: 10 }}>
                <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Monitor size={14} color="var(--accent)" /> وضع التسجيل
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${recordMode === 'screen' ? 'btn-primary' : 'btn-soft'}`}
                    onClick={() => setRecordMode('screen')}
                  >
                    <Monitor size={13} /> شاشة + كاميرا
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
              </div>

              {/* إعدادات الكاميرا والخلفية */}
              <div style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: 10, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ fontSize: 12.5, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Camera size={14} color="var(--accent)" /> الكاميرا والخلفية
                  </span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${camEnabled ? 'btn-primary' : 'btn-soft'}`}
                      onClick={() => setCamEnabled((v) => !v)}
                    >
                      {camEnabled ? 'الكاميرا مفعّلة' : 'تشغيل الكاميرا'}
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${mirrorCam ? 'btn-secondary' : 'btn-soft'}`}
                      onClick={() => setMirrorCam((v) => !v)}
                      title="عكس الصورة أفقيًا"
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
                    <ImageIcon size={12} /> رفع صورة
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

                {bgMode !== 'none' && bgMode !== 'blur' && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 11.5 }}>
                    <button type="button" className="btn btn-soft btn-sm" onClick={captureBackgroundReference}>
                      <RefreshCw size={12} /> {hasBgRef ? 'تحديث الخلفية الفارغة' : 'التقاط الخلفية الفارغة للعزل'}
                    </button>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <span>حساسية العزل:</span>
                      <input
                        type="range"
                        min={15}
                        max={75}
                        value={bgSensitivity}
                        onChange={(e) => setBgSensitivity(Number(e.target.value))}
                        style={{ width: 70 }}
                      />
                    </label>
                  </div>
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
                      <option value="circle">إطار دائري</option>
                      <option value="rounded">إطار مستطيل</option>
                    </select>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <span>الحجم:</span>
                      <input type="range" min={0.14} max={0.38} step={0.02} value={pipScale} onChange={(e) => setPipScale(Number(e.target.value))} style={{ width: 65 }} />
                    </label>
                  </div>
                )}
              </div>

              {/* إعدادات الصوت والمايك */}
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

                <div style={{ height: 6, background: 'var(--bg-subtle)', borderRadius: 99, overflow: 'hidden' }} title="مؤشر مستوى الصوت الحي">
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

          {/* تحسين جودة الصورة والفيديو */}
          <div style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: 10, padding: 10, display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', fontSize: 12 }}>
            <span style={{ fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Sliders size={14} color="var(--accent)" /> تحسين الجودة والصورة:
            </span>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              الدقة:
              <select className="input" style={{ width: 'auto', height: 28, fontSize: 11.5 }} value={quality} onChange={(e) => setQuality(e.target.value as QualityPreset)}>
                <option value="720p">720p HD</option>
                <option value="1080p">1080p Full HD</option>
              </select>
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              الإطارات:
              <select className="input" style={{ width: 'auto', height: 28, fontSize: 11.5 }} value={fps} onChange={(e) => setFps(Number(e.target.value) as 30 | 60)}>
                <option value={30}>30 FPS</option>
                <option value={60}>60 FPS</option>
              </select>
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              معدل البت:
              <select className="input" style={{ width: 'auto', height: 28, fontSize: 11.5 }} value={bitrateMbps} onChange={(e) => setBitrateMbps(Number(e.target.value))}>
                <option value={2.5}>متوسط (2.5 Mbps)</option>
                <option value={5}>عالي (5 Mbps)</option>
                <option value={8}>فائق (8 Mbps)</option>
              </select>
            </label>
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
  );
};
