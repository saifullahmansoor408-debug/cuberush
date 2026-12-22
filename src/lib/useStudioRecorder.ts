import { useCallback, useEffect, useRef } from 'react';
import { cubeAudio } from './audio';
import { LOGO_URL } from '../cube/types';

export type StudioAspect = '16:9' | '9:16';

export interface StudioOverlayState {
  phase: 'intro' | 'performing' | 'outro';
  title: string;
  hook: string;
  subtitle: string;
  badge: string;
  accentColor: string;
  moves: string[];
  activeIdx: number | null;
  completedCount: number;
  phaseStartedAt: number;
}

export interface StudioRecordedAsset {
  blob: Blob;
  url: string;
  filename: string;
  mimeType: string;
  durationSec: number;
  width: number;
  height: number;
  aspect: StudioAspect;
}

export interface StudioThumbnailAsset {
  blob: Blob;
  url: string;
  dataUrl: string;
  filename: string;
  width: number;
  height: number;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function pickSupportedMime(hasAudio: boolean): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return undefined;
  }
  const candidates = hasAudio
    ? [
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/mp4',
        'video/webm',
      ]
    : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/mp4', 'video/webm'];
  for (const m of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(m)) return m;
    } catch {
      // ignore unsupported
    }
  }
  return undefined;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const word of words) {
    const test = cur ? `${cur} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      cur = test;
    } else {
      if (cur) lines.push(cur);
      cur = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (cur && lines.length < maxLines) {
    lines.push(cur);
  }
  return lines;
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  src: HTMLCanvasElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  zoom = 1
) {
  const sw = src.width || 1;
  const sh = src.height || 1;
  const scale = Math.min(dw / sw, dh / sh) * zoom;
  const rw = sw * scale;
  const rh = sh * scale;
  const ox = dx + (dw - rw) / 2;
  const oy = dy + (dh - rh) / 2;
  ctx.drawImage(src, 0, 0, sw, sh, ox, oy, rw, rh);
}

function stampFilename(prefix: string, ext: string): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(
    now.getHours()
  )}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return `${prefix}-${stamp}.${ext}`;
}

export function triggerStudioDownload(url: string, filename: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  window.setTimeout(() => {
    a.parentNode?.removeChild(a);
  }, 150);
}

/**
 * Built-in browser video editor & compositor:
 * Burns the starting intro title screen, live algorithm bar (highlighting current move),
 * move counter, outro callout, and CubeRush watermark directly into the recorded video frames.
 */
export function useStudioRecorder() {
  const compositeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const rafRef = useRef<number | null>(null);
  const tracksRef = useRef<MediaStreamTrack[]>([]);
  const chunksRef = useRef<BlobPart[]>([]);
  const startedAtRef = useRef<number>(0);
  const overlayRef = useRef<StudioOverlayState>({
    phase: 'intro',
    title: 'CubeRush Showcase',
    hook: '',
    subtitle: '',
    badge: '3D CUBE STUDIO',
    accentColor: '#F59E0B',
    moves: [],
    activeIdx: null,
    completedCount: 0,
    phaseStartedAt: 0,
  });
  const logoImgRef = useRef<HTMLImageElement | null>(null);
  const sizeRef = useRef<{ width: number; height: number; aspect: StudioAspect }>({
    width: 1280,
    height: 720,
    aspect: '16:9',
  });
  const resolveStopRef = useRef<((asset: StudioRecordedAsset | null) => void) | null>(null);

  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = LOGO_URL;
    img.onload = () => {
      logoImgRef.current = img;
    };
  }, []);

  const stopTracks = useCallback(() => {
    tracksRef.current.forEach((t) => {
      try {
        t.stop();
      } catch {
        // ignore
      }
    });
    tracksRef.current = [];
  }, []);

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const drawFrame = useCallback((ctx: CanvasRenderingContext2D, srcCanvas: HTMLCanvasElement) => {
    const { width: W, height: H, aspect } = sizeRef.current;
    const isPortrait = aspect === '9:16';
    const ov = overlayRef.current;
    const now = performance.now();
    const phaseElapsed = Math.max(0, (now - ov.phaseStartedAt) / 1000);

    // 1. Clean studio radial gradient backdrop
    const bgGrad = ctx.createRadialGradient(W * 0.5, H * 0.44, W * 0.06, W * 0.5, H * 0.5, Math.max(W, H) * 0.72);
    bgGrad.addColorStop(0, '#F5F8FD');
    bgGrad.addColorStop(0.55, '#E7ECF5');
    bgGrad.addColorStop(1, '#D5DFEE');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Subtle soft accent glow aura behind the cube
    const glowGrad = ctx.createRadialGradient(W * 0.5, H * 0.52, 20, W * 0.5, H * 0.52, W * 0.38);
    glowGrad.addColorStop(0, `${ov.accentColor}22`);
    glowGrad.addColorStop(1, `${ov.accentColor}00`);
    ctx.fillStyle = glowGrad;
    ctx.fillRect(0, 0, W, H);

    // 2. Live 3D Cube frame
    const cubeZoom = isPortrait ? 1.18 : 1.06;
    const cubeOffsetY = ov.phase === 'performing' ? (isPortrait ? 52 : 34) : 0;
    drawCoverImage(ctx, srcCanvas, 0, cubeOffsetY, W, H, cubeZoom);

    // 3. Phase-specific editor overlays
    const padX = isPortrait ? 56 : 56;
    const fontDisplay = '"Outfit", system-ui, -apple-system, sans-serif';
    const fontSans = '"DM Sans", system-ui, -apple-system, sans-serif';
    const fontMono = '"JetBrains Mono", ui-monospace, monospace';

    if (ov.phase === 'intro') {
      const enter = Math.min(1, phaseElapsed / 0.38);
      const ease = 1 - Math.pow(1 - enter, 3);
      const barH = isPortrait ? 310 : 196;
      const barY = isPortrait ? 120 - (1 - ease) * 28 : 42 - (1 - ease) * 22;
      const barW = W - padX * 2;

      ctx.save();
      ctx.globalAlpha = ease;

      // Translucent top starting title card (leaves cube drop-in visible!)
      ctx.shadowColor = 'rgba(15, 23, 42, 0.22)';
      ctx.shadowBlur = 32;
      ctx.shadowOffsetY = 12;
      roundRectPath(ctx, padX, barY, barW, barH, 28);
      const cardGrad = ctx.createLinearGradient(padX, barY, padX + barW, barY + barH);
      cardGrad.addColorStop(0, 'rgba(17, 24, 39, 0.90)');
      cardGrad.addColorStop(1, 'rgba(30, 41, 59, 0.84)');
      ctx.fillStyle = cardGrad;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;

      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Accent pill badge
      ctx.font = `700 ${isPortrait ? 22 : 17}px ${fontSans}`;
      const badgeLabel = ov.badge || '3D CUBE STUDIO';
      const badgeW = ctx.measureText(badgeLabel).width + 34;
      roundRectPath(ctx, padX + 30, barY + 26, badgeW, isPortrait ? 40 : 32, 999);
      ctx.fillStyle = ov.accentColor;
      ctx.fill();
      ctx.fillStyle = '#1F1300';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeLabel, padX + 47, barY + 26 + (isPortrait ? 20 : 16));

      // Main Title
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${isPortrait ? 58 : 48}px ${fontDisplay}`;
      ctx.textBaseline = 'top';
      const titleLines = wrapTextLines(ctx, ov.title, barW - 64, isPortrait ? 2 : 1);
      titleLines.forEach((ln, i) => {
        ctx.fillText(ln, padX + 30, barY + (isPortrait ? 86 : 72) + i * (isPortrait ? 64 : 52));
      });

      // Hook line
      if (ov.hook) {
        ctx.fillStyle = '#CBD5E1';
        ctx.font = `500 ${isPortrait ? 28 : 22}px ${fontSans}`;
        const hookY = barY + (isPortrait ? 86 + titleLines.length * 64 + 10 : 132);
        const hookLines = wrapTextLines(ctx, ov.hook, barW - 64, 1);
        if (hookLines[0]) ctx.fillText(hookLines[0], padX + 30, hookY);
      }

      // Animated intro progress track
      const trackY = barY + barH - 22;
      const trackW = barW - 60;
      const prog = Math.min(1, phaseElapsed / 2.6);
      roundRectPath(ctx, padX + 30, trackY, trackW, 6, 3);
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fill();
      roundRectPath(ctx, padX + 30, trackY, Math.max(18, trackW * prog), 6, 3);
      ctx.fillStyle = ov.accentColor;
      ctx.fill();

      ctx.restore();
    } else if (ov.phase === 'performing' && ov.moves.length > 0) {
      // Live Algorithm Strip burned directly at top of video!
      const stripY = isPortrait ? 92 : 28;
      const stripW = W - padX * 2;
      const stripH = isPortrait ? 190 : 112;

      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.24)';
      ctx.shadowBlur = 24;
      ctx.shadowOffsetY = 8;
      roundRectPath(ctx, padX, stripY, stripW, stripH, 24);
      ctx.fillStyle = 'rgba(17, 24, 39, 0.88)';
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Header row: video title + move counter
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.font = `700 ${isPortrait ? 24 : 17}px ${fontSans}`;
      ctx.fillText(ov.title.slice(0, 38), padX + 24, stripY + (isPortrait ? 38 : 28));

      const counterText = `MOVE ${Math.min(ov.moves.length, ov.completedCount + (ov.activeIdx !== null ? 1 : 0))} / ${ov.moves.length}`;
      ctx.font = `700 ${isPortrait ? 24 : 17}px ${fontMono}`;
      const cw = ctx.measureText(counterText).width + 26;
      roundRectPath(ctx, padX + stripW - cw - 20, stripY + (isPortrait ? 18 : 12), cw, isPortrait ? 40 : 30, 12);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fill();
      ctx.fillStyle = ov.accentColor;
      ctx.fillText(counterText, padX + stripW - cw - 7, stripY + (isPortrait ? 38 : 27));

      // Algorithm tokens row (scrolling window centered around activeIdx)
      const tokens = ov.moves;
      const focusIdx = ov.activeIdx !== null ? ov.activeIdx : Math.min(tokens.length - 1, ov.completedCount);
      const maxVisible = isPortrait ? 7 : 11;
      let start = Math.max(0, focusIdx - Math.floor(maxVisible / 2));
      if (start + maxVisible > tokens.length) {
        start = Math.max(0, tokens.length - maxVisible);
      }
      const visible = tokens.slice(start, start + maxVisible);

      const tokY = stripY + (isPortrait ? 116 : 74);
      const tokH = isPortrait ? 72 : 48;
      const tokGap = isPortrait ? 14 : 12;
      ctx.font = `800 ${isPortrait ? 36 : 26}px ${fontMono}`;
      const widths = visible.map((t) => Math.max(isPortrait ? 76 : 56, ctx.measureText(t).width + 28));
      const totalRowW = widths.reduce((a, b) => a + b, 0) + tokGap * Math.max(0, visible.length - 1);
      let cursorX = padX + (stripW - totalRowW) / 2;

      visible.forEach((tok, localIdx) => {
        const idx = start + localIdx;
        const w = widths[localIdx];
        const isActive = idx === ov.activeIdx;
        const isDone = idx < ov.completedCount;

        roundRectPath(ctx, cursorX, tokY - tokH / 2, w, tokH, 14);
        if (isActive) {
          ctx.fillStyle = ov.accentColor;
          ctx.shadowColor = ov.accentColor;
          ctx.shadowBlur = 18;
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.fillStyle = '#1F1300';
        } else if (isDone) {
          ctx.fillStyle = 'rgba(255,255,255,0.08)';
          ctx.fill();
          ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
        } else {
          ctx.fillStyle = 'rgba(255,255,255,0.14)';
          ctx.fill();
          ctx.fillStyle = '#F8FAFC';
        }
        ctx.textAlign = 'center';
        ctx.fillText(tok, cursorX + w / 2, tokY + 1);
        ctx.textAlign = 'left';
        cursorX += w + tokGap;
      });

      ctx.restore();
    } else if (ov.phase === 'outro') {
      const enter = Math.min(1, phaseElapsed / 0.35);
      const cardW = isPortrait ? W - 120 : 620;
      const cardH = isPortrait ? 200 : 120;
      const cx = (W - cardW) / 2;
      const cy = H - cardH - (isPortrait ? 180 : 68);

      ctx.save();
      ctx.globalAlpha = enter;
      ctx.shadowColor = 'rgba(15, 23, 42, 0.28)';
      ctx.shadowBlur = 28;
      roundRectPath(ctx, cx, cy, cardW, cardH, 26);
      ctx.fillStyle = 'rgba(17, 24, 39, 0.90)';
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = `${ov.accentColor}99`;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = ov.accentColor;
      ctx.font = `800 ${isPortrait ? 38 : 28}px ${fontDisplay}`;
      ctx.fillText('Follow for Daily Cube Algs!', W / 2, cy + (isPortrait ? 72 : 44));
      ctx.fillStyle = '#E2E8F0';
      ctx.font = `600 ${isPortrait ? 24 : 18}px ${fontMono}`;
      ctx.fillText(ov.title.slice(0, 42), W / 2, cy + (isPortrait ? 132 : 82));
      ctx.textAlign = 'left';
      ctx.restore();
    }

    // 4. Crisp subtle brand watermark bottom-right
    const wmY = H - (isPortrait ? 78 : 44);
    const wmH = isPortrait ? 48 : 34;
    ctx.save();
    ctx.font = `700 ${isPortrait ? 24 : 18}px ${fontDisplay}`;
    const wmText = 'CubeRush';
    const wmW = ctx.measureText(wmText).width + (logoImgRef.current ? wmH + 18 : 26);
    const wmX = W - padX - wmW;
    roundRectPath(ctx, wmX, wmY - wmH / 2, wmW, wmH, 999);
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.fill();
    if (logoImgRef.current) {
      ctx.drawImage(logoImgRef.current, wmX + 6, wmY - (wmH - 10) / 2, wmH - 10, wmH - 10);
    }
    ctx.fillStyle = '#1F2937';
    ctx.textBaseline = 'middle';
    ctx.fillText(wmText, wmX + (logoImgRef.current ? wmH + 4 : 14), wmY + 1);
    ctx.restore();
  }, []);

  const startStudioRecording = useCallback(
    (
      srcCanvas: HTMLCanvasElement,
      aspect: StudioAspect,
      initialOverlay: Omit<StudioOverlayState, 'phaseStartedAt'>
    ): { ok: true } | { ok: false; error: string } => {
      if (typeof MediaRecorder === 'undefined') {
        return { ok: false, error: 'Video recording is not supported in this browser.' };
      }

      const width = aspect === '9:16' ? 720 : 1280;
      const height = aspect === '9:16' ? 1280 : 720;
      sizeRef.current = { width, height, aspect };

      const comp = compositeCanvasRef.current ?? document.createElement('canvas');
      comp.width = width;
      comp.height = height;
      compositeCanvasRef.current = comp;
      const ctx = comp.getContext('2d');
      if (!ctx) {
        return { ok: false, error: 'Could not initialize video editor canvas.' };
      }

      overlayRef.current = { ...initialOverlay, phaseStartedAt: performance.now() };
      drawFrame(ctx, srcCanvas);

      let videoStream: MediaStream;
      try {
        videoStream = comp.captureStream(30);
      } catch {
        return { ok: false, error: 'Could not capture composited video stream.' };
      }

      const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
      const combinedTracks: MediaStreamTrack[] = [...tracks];

      const audioStream = cubeAudio.getRecordingStream();
      let hasAudio = false;
      if (audioStream) {
        const audioTracks = audioStream.getAudioTracks();
        if (audioTracks.length > 0) {
          const cloned = audioTracks[0].clone();
          tracks.push(cloned);
          combinedTracks.push(cloned);
          hasAudio = true;
        }
      }

      tracksRef.current = tracks;
      const stream = new MediaStream(combinedTracks);
      const mimeType = pickSupportedMime(hasAudio);

      let recorder: MediaRecorder;
      try {
        recorder = mimeType
          ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 })
          : new MediaRecorder(stream, { videoBitsPerSecond: 6_000_000 });
      } catch {
        try {
          recorder = new MediaRecorder(stream);
        } catch {
          stopTracks();
          return { ok: false, error: 'MediaRecorder could not start in this browser.' };
        }
      }

      chunksRef.current = [];
      startedAtRef.current = Date.now();
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        stopLoop();
        stopTracks();
        recorderRef.current = null;
        const durationSec = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
        const finalMime = recorder.mimeType || mimeType || 'video/webm';
        const blob = new Blob(chunksRef.current, { type: finalMime });
        chunksRef.current = [];
        const resolver = resolveStopRef.current;
        resolveStopRef.current = null;
        if (!blob.size) {
          resolver?.(null);
          return;
        }
        const url = URL.createObjectURL(blob);
        const ext = finalMime.toLowerCase().includes('mp4') ? 'mp4' : 'webm';
        resolver?.({
          blob,
          url,
          filename: stampFilename('cuberush-ai', ext),
          mimeType: finalMime,
          durationSec,
          width,
          height,
          aspect,
        });
      };

      recorderRef.current = recorder;
      recorder.start(200);

      const tick = () => {
        drawFrame(ctx, srcCanvas);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);

      return { ok: true };
    },
    [drawFrame, stopLoop, stopTracks]
  );

  const updateOverlay = useCallback((patch: Partial<StudioOverlayState>) => {
    const prev = overlayRef.current;
    const phaseChanged = patch.phase && patch.phase !== prev.phase;
    overlayRef.current = {
      ...prev,
      ...patch,
      phaseStartedAt: phaseChanged ? performance.now() : prev.phaseStartedAt,
    };
  }, []);

  const stopStudioRecording = useCallback((): Promise<StudioRecordedAsset | null> => {
    return new Promise((resolve) => {
      const rec = recorderRef.current;
      if (!rec || rec.state === 'inactive') {
        stopLoop();
        stopTracks();
        resolve(null);
        return;
      }
      resolveStopRef.current = resolve;
      try {
        if (typeof rec.requestData === 'function' && rec.state === 'recording') {
          try {
            rec.requestData();
          } catch {
            // ignore
          }
        }
        rec.stop();
      } catch {
        stopLoop();
        stopTracks();
        recorderRef.current = null;
        resolveStopRef.current = null;
        resolve(null);
      }
    });
  }, [stopLoop, stopTracks]);

  const abortStudioRecording = useCallback(() => {
    stopLoop();
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.onstop = null;
        rec.stop();
      } catch {
        // ignore
      }
    }
    recorderRef.current = null;
    resolveStopRef.current = null;
    stopTracks();
    chunksRef.current = [];
  }, [stopLoop, stopTracks]);

  const generateStudioThumbnail = useCallback(
    async (
      srcCanvas: HTMLCanvasElement,
      opts: {
        title: string;
        hook: string;
        badge: string;
        moveCount: number;
        accentColor: string;
        aspect: StudioAspect;
      }
    ): Promise<StudioThumbnailAsset | null> => {
      const isPortrait = opts.aspect === '9:16';
      const W = isPortrait ? 1080 : 1280;
      const H = isPortrait ? 1920 : 720;
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const ctx = c.getContext('2d');
      if (!ctx) return null;

      const fontDisplay = '"Outfit", system-ui, -apple-system, sans-serif';
      const fontSans = '"DM Sans", system-ui, -apple-system, sans-serif';
      const fontMono = '"JetBrains Mono", ui-monospace, monospace';

      // Dramatic dark-meets-studio split gradient for high click-through rate
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#0F172A');
      bg.addColorStop(0.52, '#1E293B');
      bg.addColorStop(1, '#111827');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Glowing radial accent spotlight behind cube
      const spotX = isPortrait ? W * 0.5 : W * 0.72;
      const spotY = isPortrait ? H * 0.58 : H * 0.5;
      const spot = ctx.createRadialGradient(spotX, spotY, 30, spotX, spotY, isPortrait ? 520 : 440);
      spot.addColorStop(0, `${opts.accentColor}66`);
      spot.addColorStop(0.48, '#F8FAFC33');
      spot.addColorStop(1, '#0F172A00');
      ctx.fillStyle = spot;
      ctx.fillRect(0, 0, W, H);

      // Draw crisp cube hero frame
      if (isPortrait) {
        drawCoverImage(ctx, srcCanvas, 40, H * 0.34, W - 80, H * 0.54, 1.18);
      } else {
        drawCoverImage(ctx, srcCanvas, W * 0.42, 16, W * 0.58, H - 32, 1.24);
      }

      // Soft edge vignette on text side so headline pops cleanly
      if (!isPortrait) {
        const leftMask = ctx.createLinearGradient(0, 0, W * 0.62, 0);
        leftMask.addColorStop(0, 'rgba(15, 23, 42, 0.94)');
        leftMask.addColorStop(0.7, 'rgba(15, 23, 42, 0.72)');
        leftMask.addColorStop(1, 'rgba(15, 23, 42, 0)');
        ctx.fillStyle = leftMask;
        ctx.fillRect(0, 0, W * 0.65, H);
      }

      // Top accent stripe
      ctx.fillStyle = opts.accentColor;
      ctx.fillRect(0, 0, W, 12);

      // Brand pill
      const tx = isPortrait ? 72 : 68;
      let ty = isPortrait ? 130 : 120;
      ctx.font = `800 ${isPortrait ? 30 : 22}px ${fontSans}`;
      const bText = opts.badge || 'CUBERUSH 3D';
      const bW = ctx.measureText(bText).width + 44;
      roundRectPath(ctx, tx, ty, bW, isPortrait ? 58 : 44, 16);
      ctx.fillStyle = opts.accentColor;
      ctx.fill();
      ctx.fillStyle = '#1F1300';
      ctx.textBaseline = 'middle';
      ctx.fillText(bText, tx + 22, ty + (isPortrait ? 29 : 22));

      ty += isPortrait ? 92 : 74;
      ctx.fillStyle = '#FFFFFF';
      ctx.textBaseline = 'top';
      ctx.font = `800 ${isPortrait ? 94 : 74}px ${fontDisplay}`;
      const lines = wrapTextLines(ctx, opts.title, isPortrait ? W - 144 : W * 0.50, 3);
      lines.forEach((ln, i) => {
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = 18;
        ctx.fillText(ln, tx, ty + i * (isPortrait ? 104 : 84));
        ctx.shadowBlur = 0;
      });

      ty += lines.length * (isPortrait ? 104 : 84) + (isPortrait ? 28 : 22);
      if (opts.hook) {
        ctx.fillStyle = '#CBD5E1';
        ctx.font = `600 ${isPortrait ? 38 : 28}px ${fontSans}`;
        const hookLines = wrapTextLines(ctx, opts.hook, isPortrait ? W - 144 : W * 0.48, 2);
        hookLines.forEach((ln, i) => {
          ctx.fillText(ln, tx, ty + i * (isPortrait ? 48 : 36));
        });
        ty += hookLines.length * (isPortrait ? 48 : 36) + 28;
      }

      // Move count badge
      const mcText = `${opts.moveCount} MOVES • HD`;
      ctx.font = `700 ${isPortrait ? 30 : 22}px ${fontMono}`;
      const mcW = ctx.measureText(mcText).width + 42;
      const mcY = isPortrait ? H - 210 : H - 122;
      roundRectPath(ctx, tx, mcY, mcW, isPortrait ? 64 : 50, 16);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = opts.accentColor;
      ctx.textBaseline = 'middle';
      ctx.fillText(mcText, tx + 21, mcY + (isPortrait ? 32 : 25));

      // Corner CubeRush logo
      if (logoImgRef.current) {
        const size = isPortrait ? 72 : 52;
        roundRectPath(ctx, W - tx - size - 16, mcY - 4, size + 16, size + 16, 18);
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.fill();
        ctx.drawImage(logoImgRef.current, W - tx - size - 8, mcY + 4, size, size);
      }

      const dataUrl = c.toDataURL('image/png');
      const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/png'));
      if (!blob) return null;
      const url = URL.createObjectURL(blob);
      return {
        blob,
        url,
        dataUrl,
        filename: stampFilename('cuberush-thumb', 'png'),
        width: W,
        height: H,
      };
    },
    []
  );

  useEffect(() => {
    return () => {
      abortStudioRecording();
    };
  }, [abortStudioRecording]);

  return {
    startStudioRecording,
    updateOverlay,
    stopStudioRecording,
    abortStudioRecording,
    generateStudioThumbnail,
  };
}
