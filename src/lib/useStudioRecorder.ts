import { useCallback, useEffect, useRef } from 'react';
import { cubeAudio } from './audio';
import { LOGO_URL } from '../cube/types';
import {
  drawContainedVisual,
  renderStudioCompositeFrame,
  roundRectPath,
  STUDIO_THEME_PRESETS,
  wrapTextLines,
  type RecordedMoveTiming,
  type StudioAspect,
  type StudioColorThemeId,
  type VideoEditorProject,
} from './studioOverlays';

export type { StudioAspect };

export interface StudioOverlayState {
  phase: 'intro' | 'performing' | 'outro';
  title: string;
  hook: string;
  subtitle: string;
  badge: string;
  accentColor: string;
  themeId?: StudioColorThemeId;
  moves: string[];
  activeIdx: number | null;
  completedCount: number;
  phaseStartedAt: number;
}

export interface StudioRecordedAsset {
  blob: Blob;
  url: string;
  rawBlob?: Blob;
  rawUrl?: string;
  filename: string;
  mimeType: string;
  durationSec: number;
  exactDurationSec?: number;
  width: number;
  height: number;
  aspect: StudioAspect;
  editorProject?: VideoEditorProject;
}

export interface StudioThumbnailAsset {
  blob: Blob;
  url: string;
  dataUrl: string;
  filename: string;
  width: number;
  height: number;
}

export function pickSupportedVideoMime(hasAudio: boolean): string | undefined {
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

export function stampStudioFilename(prefix: string, ext: string): string {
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
 * Dual-stream browser video recorder & compositor:
 * 1. Burns refined non-overlapping safe-zone overlays (title, frosted bottom algorithm dock, outro, watermark)
 *    directly into the final ready-to-share video.
 * 2. Simultaneously records a clean overlay-free cube layer + exact move timestamps so clicking
 *    "Open in Editor" opens all layers separately in the CapCut-style editor.
 */
export function useStudioRecorder() {
  const compositeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rawCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const rawRecorderRef = useRef<MediaRecorder | null>(null);
  const rafRef = useRef<number | null>(null);
  const tracksRef = useRef<MediaStreamTrack[]>([]);
  const chunksRef = useRef<BlobPart[]>([]);
  const rawChunksRef = useRef<BlobPart[]>([]);
  const startedAtRef = useRef<number>(0);

  // Timeline tracking for multi-layer CapCut-style editor
  const timelineMetaRef = useRef<{
    introEndSec: number | null;
    movesStartSec: number | null;
    movesEndSec: number | null;
    outroStartSec: number | null;
    moveTimings: RecordedMoveTiming[];
    openMoveStart: { idx: number; startSec: number } | null;
  }>({
    introEndSec: null,
    movesStartSec: null,
    movesEndSec: null,
    outroStartSec: null,
    moveTimings: [],
    openMoveStart: null,
  });

  const overlayRef = useRef<StudioOverlayState>({
    phase: 'intro',
    title: 'CubeRush Showcase',
    hook: '',
    subtitle: '',
    badge: '3D CUBE STUDIO',
    accentColor: '#F59E0B',
    themeId: 'frost-pearl',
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

  const drawFrame = useCallback(
    (
      compCtx: CanvasRenderingContext2D,
      rawCtx: CanvasRenderingContext2D | null,
      srcCanvas: HTMLCanvasElement
    ) => {
      const { width: W, height: H, aspect } = sizeRef.current;
      const ov = overlayRef.current;
      const now = performance.now();
      const timeSec = Math.max(0, (now - startedAtRef.current) / 1000);
      const phaseElapsedSec = Math.max(0, (now - ov.phaseStartedAt) / 1000);
      const themeId: StudioColorThemeId = ov.themeId ?? 'frost-pearl';

      // 1. Composited ready-to-share frame
      renderStudioCompositeFrame(compCtx, srcCanvas, {
        width: W,
        height: H,
        aspect,
        timeSec,
        phase: ov.phase,
        phaseElapsedSec,
        themeId,
        accentColor: ov.accentColor,
        titleLayer: {
          enabled: true,
          badge: ov.badge,
          title: ov.title,
          hook: ov.hook,
          showHook: ov.phase === 'intro',
          position: 'top',
          scale: 1,
        },
        algLayer: {
          enabled: true,
          position: 'bottom',
          showCounter: true,
          showProgress: true,
          moves: ov.moves,
          activeIdx: ov.activeIdx,
          completedCount: ov.completedCount,
        },
        outroLayer: {
          enabled: true,
          headline: 'Follow for Daily Cube Algs!',
          subtext: ov.title,
        },
        watermarkLayer: {
          enabled: true,
          label: 'CubeRush',
        },
        logoImg: logoImgRef.current,
      });

      // 2. Clean overlay-free raw cube layer for CapCut-style editor
      if (rawCtx) {
        renderStudioCompositeFrame(rawCtx, srcCanvas, {
          width: W,
          height: H,
          aspect,
          timeSec,
          phase: ov.phase,
          phaseElapsedSec,
          themeId,
          accentColor: ov.accentColor,
          titleLayer: {
            enabled: false,
            badge: '',
            title: '',
            hook: '',
            showHook: false,
            position: 'top',
          },
          algLayer: {
            enabled: false,
            position: 'bottom',
            showCounter: false,
            showProgress: false,
            moves: [],
            activeIdx: null,
            completedCount: 0,
          },
          outroLayer: {
            enabled: false,
            headline: '',
            subtext: '',
          },
          watermarkLayer: {
            enabled: false,
            label: '',
          },
        });
      }
    },
    []
  );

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
      const compCtx = comp.getContext('2d');
      if (!compCtx) {
        return { ok: false, error: 'Could not initialize video studio canvas.' };
      }

      const rawCanvas = rawCanvasRef.current ?? document.createElement('canvas');
      rawCanvas.width = width;
      rawCanvas.height = height;
      rawCanvasRef.current = rawCanvas;
      const rawCtx = rawCanvas.getContext('2d');

      const nowPerf = performance.now();
      startedAtRef.current = nowPerf;
      timelineMetaRef.current = {
        introEndSec: null,
        movesStartSec: null,
        movesEndSec: null,
        outroStartSec: null,
        moveTimings: [],
        openMoveStart: null,
      };
      overlayRef.current = {
        ...initialOverlay,
        themeId: initialOverlay.themeId ?? 'frost-pearl',
        phaseStartedAt: nowPerf,
      };
      drawFrame(compCtx, rawCtx, srcCanvas);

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
      let sharedAudioTrack: MediaStreamTrack | null = null;
      if (audioStream) {
        const audioTracks = audioStream.getAudioTracks();
        if (audioTracks.length > 0) {
          const cloned = audioTracks[0].clone();
          tracks.push(cloned);
          combinedTracks.push(cloned);
          sharedAudioTrack = audioTracks[0].clone();
          tracks.push(sharedAudioTrack);
          hasAudio = true;
        }
      }

      const mimeType = pickSupportedVideoMime(hasAudio);
      let recorder: MediaRecorder;
      try {
        recorder = mimeType
          ? new MediaRecorder(new MediaStream(combinedTracks), {
              mimeType,
              videoBitsPerSecond: 6_000_000,
            })
          : new MediaRecorder(new MediaStream(combinedTracks), { videoBitsPerSecond: 6_000_000 });
      } catch {
        try {
          recorder = new MediaRecorder(new MediaStream(combinedTracks));
        } catch {
          stopTracks();
          return { ok: false, error: 'MediaRecorder could not start in this browser.' };
        }
      }

      // Parallel raw recorder (clean 3D cube layer for CapCut-style editor)
      let rawRecorder: MediaRecorder | null = null;
      rawChunksRef.current = [];
      if (rawCtx) {
        try {
          const rawVidStream = rawCanvas.captureStream(30);
          const rawVideoTrack = rawVidStream.getVideoTracks()[0];
          if (rawVideoTrack) {
            tracks.push(rawVideoTrack);
            const rawTracks = sharedAudioTrack ? [rawVideoTrack, sharedAudioTrack] : [rawVideoTrack];
            const rawStream = new MediaStream(rawTracks);
            rawRecorder = mimeType
              ? new MediaRecorder(rawStream, { mimeType, videoBitsPerSecond: 5_000_000 })
              : new MediaRecorder(rawStream, { videoBitsPerSecond: 5_000_000 });
            rawRecorder.ondataavailable = (ev) => {
              if (ev.data && ev.data.size > 0) rawChunksRef.current.push(ev.data);
            };
          }
        } catch {
          rawRecorder = null;
        }
      }

      tracksRef.current = tracks;
      chunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      const finishBoth = (mainBlob: Blob, rawBlob: Blob | null) => {
        stopLoop();
        stopTracks();
        recorderRef.current = null;
        rawRecorderRef.current = null;

        const exactDurationSec = Math.max(1, (performance.now() - startedAtRef.current) / 1000);
        const durationSec = Math.max(1, Math.round(exactDurationSec));
        const resolver = resolveStopRef.current;
        resolveStopRef.current = null;
        if (!mainBlob.size) {
          resolver?.(null);
          return;
        }

        const finalMime = recorder.mimeType || mimeType || 'video/webm';
        const url = URL.createObjectURL(mainBlob);
        const validRaw = rawBlob && rawBlob.size > 0 ? rawBlob : undefined;
        const rawUrl = validRaw ? URL.createObjectURL(validRaw) : undefined;
        const ext = finalMime.toLowerCase().includes('mp4') ? 'mp4' : 'webm';

        const ov = overlayRef.current;
        const meta = timelineMetaRef.current;
        const movesStart = meta.movesStartSec ?? meta.introEndSec ?? Math.min(2.5, exactDurationSec * 0.2);
        const outroStart = meta.outroStartSec ?? Math.max(movesStart + 0.5, exactDurationSec - 2.6);
        const movesEnd = meta.movesEndSec ?? outroStart;

        const editorProject: VideoEditorProject = {
          durationSec: Number(exactDurationSec.toFixed(2)),
          trimStart: 0,
          trimEnd: Number(exactDurationSec.toFixed(2)),
          speed: 1,
          themeId: ov.themeId ?? 'frost-pearl',
          accentColor: ov.accentColor,
          brightness: 100,
          contrast: 100,
          saturation: 105,
          cubeZoom: 1,
          titleLayer: {
            enabled: true,
            badge: ov.badge,
            title: ov.title,
            hook: ov.hook,
            showHook: true,
            position: 'top',
            startSec: 0,
            endSec: Number(exactDurationSec.toFixed(2)),
            scale: 1,
          },
          algLayer: {
            enabled: ov.moves.length > 0,
            position: 'bottom',
            startSec: Number(movesStart.toFixed(2)),
            endSec: Number(outroStart.toFixed(2)),
            showCounter: true,
            showProgress: true,
            moves: [...ov.moves],
            moveTimings: [...meta.moveTimings],
          },
          outroLayer: {
            enabled: true,
            headline: 'Follow for Daily Cube Algs!',
            subtext: ov.title,
            startSec: Number(outroStart.toFixed(2)),
            endSec: Number(exactDurationSec.toFixed(2)),
          },
          watermarkLayer: {
            enabled: true,
            label: 'CubeRush',
          },
          customTexts: [],
        };

        void movesEnd;

        resolver?.({
          blob: mainBlob,
          url,
          rawBlob: validRaw,
          rawUrl,
          filename: stampStudioFilename('cuberush-ai', ext),
          mimeType: finalMime,
          durationSec,
          exactDurationSec: Number(exactDurationSec.toFixed(2)),
          width,
          height,
          aspect,
          editorProject,
        });
      };

      recorder.onstop = () => {
        const finalMime = recorder.mimeType || mimeType || 'video/webm';
        const mainBlob = new Blob(chunksRef.current, { type: finalMime });
        chunksRef.current = [];

        const rr = rawRecorderRef.current;
        if (rr && rr.state !== 'inactive') {
          let settled = false;
          const finishWithRaw = () => {
            if (settled) return;
            settled = true;
            const rMime = rr.mimeType || finalMime;
            const rBlob = new Blob(rawChunksRef.current, { type: rMime });
            rawChunksRef.current = [];
            finishBoth(mainBlob, rBlob);
          };
          rr.onstop = finishWithRaw;
          try {
            if (typeof rr.requestData === 'function' && rr.state === 'recording') {
              rr.requestData();
            }
            rr.stop();
          } catch {
            finishWithRaw();
          }
          window.setTimeout(finishWithRaw, 700);
        } else {
          const rBlob = rawChunksRef.current.length
            ? new Blob(rawChunksRef.current, { type: finalMime })
            : null;
          rawChunksRef.current = [];
          finishBoth(mainBlob, rBlob);
        }
      };

      recorderRef.current = recorder;
      rawRecorderRef.current = rawRecorder;
      recorder.start(200);
      if (rawRecorder) {
        try {
          rawRecorder.start(200);
        } catch {
          rawRecorderRef.current = null;
        }
      }

      const tick = () => {
        drawFrame(compCtx, rawCtx, srcCanvas);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);

      return { ok: true };
    },
    [drawFrame, stopLoop, stopTracks]
  );

  const updateOverlay = useCallback((patch: Partial<StudioOverlayState>) => {
    const prev = overlayRef.current;
    const now = performance.now();
    const relSec = Math.max(0, (now - startedAtRef.current) / 1000);
    const meta = timelineMetaRef.current;
    const phaseChanged = patch.phase && patch.phase !== prev.phase;

    if (phaseChanged) {
      if (patch.phase === 'performing') {
        meta.introEndSec = relSec;
        meta.movesStartSec = relSec;
      } else if (patch.phase === 'outro') {
        if (meta.openMoveStart) {
          meta.moveTimings.push({
            idx: meta.openMoveStart.idx,
            move: prev.moves[meta.openMoveStart.idx] ?? '',
            startSec: meta.openMoveStart.startSec,
            endSec: relSec,
          });
          meta.openMoveStart = null;
        }
        if (meta.movesEndSec === null) meta.movesEndSec = relSec;
        meta.outroStartSec = relSec;
      }
    }

    if (patch.activeIdx !== undefined && patch.activeIdx !== prev.activeIdx) {
      if (meta.openMoveStart) {
        meta.moveTimings.push({
          idx: meta.openMoveStart.idx,
          move: prev.moves[meta.openMoveStart.idx] ?? '',
          startSec: meta.openMoveStart.startSec,
          endSec: relSec,
        });
        meta.openMoveStart = null;
      }
      if (patch.activeIdx !== null) {
        meta.openMoveStart = { idx: patch.activeIdx, startSec: relSec };
      }
    }

    if (
      patch.completedCount !== undefined &&
      patch.completedCount >= prev.moves.length &&
      prev.moves.length > 0 &&
      meta.movesEndSec === null
    ) {
      meta.movesEndSec = relSec;
    }

    overlayRef.current = {
      ...prev,
      ...patch,
      phaseStartedAt: phaseChanged ? now : prev.phaseStartedAt,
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
        rawRecorderRef.current = null;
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
    const rawRec = rawRecorderRef.current;
    if (rawRec && rawRec.state !== 'inactive') {
      try {
        rawRec.onstop = null;
        rawRec.stop();
      } catch {
        // ignore
      }
    }
    recorderRef.current = null;
    rawRecorderRef.current = null;
    resolveStopRef.current = null;
    stopTracks();
    chunksRef.current = [];
    rawChunksRef.current = [];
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
        themeId?: StudioColorThemeId;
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

      const theme = STUDIO_THEME_PRESETS[opts.themeId ?? 'midnight-pro'];
      const accent = /^#[0-9a-fA-F]{6}$/.test(opts.accentColor)
        ? opts.accentColor
        : theme.defaultAccent;

      const fontDisplay = '"Outfit", system-ui, -apple-system, sans-serif';
      const fontSans = '"DM Sans", system-ui, -apple-system, sans-serif';
      const fontMono = '"JetBrains Mono", ui-monospace, monospace';

      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#0B1120');
      bg.addColorStop(0.55, '#131D33');
      bg.addColorStop(1, '#1A2742');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      const spotX = isPortrait ? W * 0.5 : W * 0.74;
      const spotY = isPortrait ? H * 0.62 : H * 0.52;
      const spot = ctx.createRadialGradient(spotX, spotY, 30, spotX, spotY, isPortrait ? 520 : 440);
      spot.addColorStop(0, `${accent}55`);
      spot.addColorStop(0.55, 'rgba(248, 250, 252, 0.14)');
      spot.addColorStop(1, 'rgba(11, 17, 32, 0)');
      ctx.fillStyle = spot;
      ctx.fillRect(0, 0, W, H);

      // Keep cube in its own non-overlapping showcase box
      if (isPortrait) {
        drawContainedVisual(ctx, srcCanvas, 60, H * 0.36, W - 120, H * 0.50, 1.04);
      } else {
        drawContainedVisual(ctx, srcCanvas, W * 0.48, 40, W * 0.50, H - 80, 1.05);
      }

      // Top accent strip
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, W, 10);

      const tx = isPortrait ? 72 : 64;
      let ty = isPortrait ? 110 : 104;
      ctx.font = `800 ${isPortrait ? 28 : 20}px ${fontSans}`;
      const bText = (opts.badge || 'CUBERUSH 3D').toUpperCase();
      const bW = ctx.measureText(bText).width + 42;
      roundRectPath(ctx, tx, ty, bW, isPortrait ? 54 : 40, 999);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.fillStyle = '#1E1100';
      ctx.textBaseline = 'middle';
      ctx.fillText(bText, tx + 21, ty + (isPortrait ? 27 : 20));

      ty += isPortrait ? 86 : 68;
      ctx.fillStyle = '#FFFFFF';
      ctx.textBaseline = 'top';
      ctx.font = `800 ${isPortrait ? 84 : 64}px ${fontDisplay}`;
      const lines = wrapTextLines(ctx, opts.title, isPortrait ? W - 144 : W * 0.44, 3);
      lines.forEach((ln, i) => {
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = 16;
        ctx.fillText(ln, tx, ty + i * (isPortrait ? 94 : 74));
        ctx.shadowBlur = 0;
      });

      ty += lines.length * (isPortrait ? 94 : 74) + (isPortrait ? 24 : 20);
      if (opts.hook) {
        ctx.fillStyle = '#CBD5E1';
        ctx.font = `600 ${isPortrait ? 34 : 24}px ${fontSans}`;
        const hookLines = wrapTextLines(ctx, opts.hook, isPortrait ? W - 144 : W * 0.44, 2);
        hookLines.forEach((ln, i) => {
          ctx.fillText(ln, tx, ty + i * (isPortrait ? 44 : 32));
        });
      }

      const mcText = `${opts.moveCount} MOVES • HD`;
      ctx.font = `700 ${isPortrait ? 28 : 20}px ${fontMono}`;
      const mcW = ctx.measureText(mcText).width + 40;
      const mcY = isPortrait ? H - 170 : H - 108;
      roundRectPath(ctx, tx, mcY, mcW, isPortrait ? 60 : 46, 16);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.24)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = accent;
      ctx.textBaseline = 'middle';
      ctx.fillText(mcText, tx + 20, mcY + (isPortrait ? 30 : 23));

      if (logoImgRef.current) {
        const size = isPortrait ? 66 : 48;
        roundRectPath(ctx, W - tx - size - 16, mcY - 4, size + 16, size + 16, 18);
        ctx.fillStyle = 'rgba(255,255,255,0.94)';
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
        filename: stampStudioFilename('cuberush-thumb', 'png'),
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
