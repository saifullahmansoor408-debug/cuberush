import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Download,
  Eye,
  EyeOff,
  Film,
  Layers,
  Loader2,
  Palette,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Scissors,
  Sliders,
  Sparkles,
  Trash2,
  Type,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { LOGO_URL } from '../cube/types';
import {
  renderStudioCompositeFrame,
  resolveAlgStateAtTime,
  STUDIO_THEME_PRESETS,
  type CustomTextLayer,
  type StudioColorThemeId,
  type VideoEditorProject,
} from '../lib/studioOverlays';
import {
  pickSupportedVideoMime,
  stampStudioFilename,
  type StudioRecordedAsset,
} from '../lib/useStudioRecorder';

type EditorTab = 'theme' | 'title' | 'algorithm' | 'trim' | 'filters' | 'text' | 'outro';

interface VideoEditorModalProps {
  asset: StudioRecordedAsset;
  onClose: () => void;
  onExportDone: (updatedAsset: StudioRecordedAsset) => void;
}

function buildFallbackProject(asset: StudioRecordedAsset): VideoEditorProject {
  const dur = Math.max(2, asset.exactDurationSec ?? asset.durationSec ?? 10);
  const movesStart = Math.min(2.4, dur * 0.2);
  const outroStart = Math.max(movesStart + 0.8, dur - 2.6);
  return {
    durationSec: dur,
    trimStart: 0,
    trimEnd: dur,
    speed: 1,
    themeId: 'frost-pearl',
    accentColor: '#F59E0B',
    brightness: 100,
    contrast: 100,
    saturation: 105,
    cubeZoom: 1,
    titleLayer: {
      enabled: true,
      badge: '3D CUBE STUDIO',
      title: 'CubeRush Showcase',
      hook: '',
      showHook: true,
      position: 'top',
      startSec: 0,
      endSec: dur,
      scale: 1,
    },
    algLayer: {
      enabled: false,
      position: 'bottom',
      startSec: movesStart,
      endSec: outroStart,
      showCounter: true,
      showProgress: true,
      moves: [],
      moveTimings: [],
    },
    outroLayer: {
      enabled: true,
      headline: 'Follow for Daily Cube Algs!',
      subtext: 'CubeRush 3D Studio',
      startSec: outroStart,
      endSec: dur,
    },
    watermarkLayer: {
      enabled: true,
      label: 'CubeRush',
    },
    customTexts: [],
  };
}

function formatClock(sec: number): string {
  const clamped = Math.max(0, sec);
  const m = Math.floor(clamped / 60);
  const s = Math.floor(clamped % 60);
  const d = Math.floor((clamped % 1) * 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${d}`;
}

export function VideoEditorModal({ asset, onClose, onExportDone }: VideoEditorModalProps) {
  const initialProject = useMemo(
    () =>
      asset.editorProject
        ? JSON.parse(JSON.stringify(asset.editorProject)) as VideoEditorProject
        : buildFallbackProject(asset),
    [asset]
  );

  const [project, setProject] = useState<VideoEditorProject>(initialProject);
  const [activeTab, setActiveTab] = useState<EditorTab>('theme');
  const [selectedCustomId, setSelectedCustomId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [muted, setMuted] = useState(false);
  const [playheadSec, setPlayheadSec] = useState<number>(initialProject.trimStart);
  const [videoDuration, setVideoDuration] = useState<number>(initialProject.durationSec);
  const [exporting, setExporting] = useState(false);
  const [exportPct, setExportPct] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const logoImgRef = useRef<HTMLImageElement | null>(null);
  const projectRef = useRef(project);
  projectRef.current = project;
  const playheadRef = useRef(playheadSec);
  playheadRef.current = playheadSec;

  const hasRawTrack = Boolean(asset.rawUrl);
  const sourceVideoUrl = asset.rawUrl || asset.url;

  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = LOGO_URL;
    img.onload = () => {
      logoImgRef.current = img;
    };
  }, []);

  const drawPreviewFrame = useCallback(() => {
    const canvas = previewCanvasRef.current;
    const vid = videoRef.current;
    if (!canvas || !vid || vid.readyState < 2) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const p = projectRef.current;
    const t = vid.currentTime || playheadRef.current;
    const dur = Math.max(0.5, videoDuration || p.durationSec);

    const titleVisible =
      p.titleLayer.enabled && t >= p.titleLayer.startSec && t <= p.titleLayer.endSec;
    const algActiveWindow =
      p.algLayer.enabled && t >= p.algLayer.startSec && t <= p.algLayer.endSec;
    const outroWindow =
      p.outroLayer.enabled && t >= p.outroLayer.startSec && t <= p.outroLayer.endSec;

    const phase: 'intro' | 'performing' | 'outro' = outroWindow
      ? 'outro'
      : algActiveWindow || t >= p.algLayer.startSec
      ? 'performing'
      : 'intro';

    const algState = resolveAlgStateAtTime(
      t,
      p.algLayer.startSec,
      p.algLayer.endSec,
      p.algLayer.moves,
      p.algLayer.moveTimings
    );

    const phaseElapsedSec =
      phase === 'outro'
        ? Math.max(0, t - p.outroLayer.startSec)
        : phase === 'performing'
        ? Math.max(0, t - p.algLayer.startSec)
        : t;

    const filterCss = `brightness(${p.brightness}%) contrast(${p.contrast}%) saturate(${p.saturation}%)`;

    renderStudioCompositeFrame(
      ctx,
      vid,
      {
        width: asset.width,
        height: asset.height,
        aspect: asset.aspect,
        timeSec: t,
        phase,
        phaseElapsedSec,
        themeId: p.themeId,
        accentColor: p.accentColor,
        titleLayer: {
          ...p.titleLayer,
          enabled: titleVisible,
          showHook: p.titleLayer.showHook && t < Math.max(2.6, p.algLayer.startSec),
        },
        algLayer: {
          ...p.algLayer,
          enabled: algActiveWindow,
          activeIdx: algState.activeIdx,
          completedCount: algState.completedCount,
        },
        outroLayer: {
          ...p.outroLayer,
          enabled: outroWindow,
        },
        watermarkLayer: p.watermarkLayer,
        customTexts: p.customTexts,
        logoImg: logoImgRef.current,
        cubeZoom: p.cubeZoom,
        filterCss,
      },
      { visualAlreadyHasBackdrop: true }
    );
    void dur;
  }, [asset.aspect, asset.height, asset.width, videoDuration]);

  // Keep animation loop updating preview canvas while playing or scrubbing
  useEffect(() => {
    let rafId = 0;
    const loop = () => {
      const vid = videoRef.current;
      const p = projectRef.current;
      if (vid && !exporting) {
        if (isPlaying && !vid.paused) {
          const cur = vid.currentTime;
          if (cur >= p.trimEnd) {
            vid.currentTime = p.trimStart;
          }
          setPlayheadSec(vid.currentTime);
        }
        drawPreviewFrame();
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [drawPreviewFrame, exporting, isPlaying]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.playbackRate = project.speed;
  }, [project.speed]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.muted = muted;
  }, [muted]);

  const seekTo = useCallback((sec: number) => {
    const vid = videoRef.current;
    const clamped = Math.max(0, Math.min(videoDuration, sec));
    setPlayheadSec(clamped);
    if (vid) {
      vid.currentTime = clamped;
    }
  }, [videoDuration]);

  const togglePlay = useCallback(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      if (vid.currentTime < project.trimStart || vid.currentTime >= project.trimEnd) {
        vid.currentTime = project.trimStart;
      }
      void vid.play().catch(() => {});
      setIsPlaying(true);
    } else {
      vid.pause();
      setIsPlaying(false);
    }
  }, [project.trimEnd, project.trimStart]);

  const handleAddCustomText = () => {
    const newId = `txt-${Date.now()}`;
    const start = Math.max(project.trimStart, Math.min(playheadSec, Math.max(0, videoDuration - 2)));
    const end = Math.min(videoDuration, start + 3);
    const nextLayer: CustomTextLayer = {
      id: newId,
      text: 'Subscribe for More!',
      startSec: Number(start.toFixed(1)),
      endSec: Number(end.toFixed(1)),
      positionY: 'lower-mid',
      color: '#FFFFFF',
      bgColor: 'rgba(15, 23, 42, 0.85)',
      fontSize: 32,
      bold: true,
    };
    setProject((prev) => ({
      ...prev,
      customTexts: [...prev.customTexts, nextLayer],
    }));
    setSelectedCustomId(newId);
    setActiveTab('text');
  };

  const handleResetEdits = () => {
    setProject(initialProject);
    setSelectedCustomId(null);
    seekTo(initialProject.trimStart);
  };

  const handleExportVideo = async () => {
    const vid = videoRef.current;
    if (!vid || exporting) return;
    setExportError(null);
    setExporting(true);
    setExportPct(0);
    setIsPlaying(false);
    vid.pause();

    const p = projectRef.current;
    const W = asset.width;
    const H = asset.height;
    const expCanvas = document.createElement('canvas');
    expCanvas.width = W;
    expCanvas.height = H;
    const expCtx = expCanvas.getContext('2d');
    if (!expCtx) {
      setExportError('Could not create export renderer.');
      setExporting(false);
      return;
    }

    try {
      const stream = expCanvas.captureStream(30);
      const mimeType = pickSupportedVideoMime(false);
      const rec = mimeType
        ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_500_000 })
        : new MediaRecorder(stream, { videoBitsPerSecond: 6_500_000 });

      const chunks: BlobPart[] = [];
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const startSec = Math.max(0, Math.min(videoDuration - 0.3, p.trimStart));
      const endSec = Math.max(startSec + 0.3, Math.min(videoDuration, p.trimEnd));
      const span = Math.max(0.3, endSec - startSec);

      vid.muted = true;
      vid.currentTime = startSec;
      vid.playbackRate = p.speed;

      await new Promise<void>((res) => {
        const onSeeked = () => {
          vid.removeEventListener('seeked', onSeeked);
          res();
        };
        vid.addEventListener('seeked', onSeeked);
        window.setTimeout(res, 300);
      });

      const exportedBlob = await new Promise<Blob>((resolve, reject) => {
        let rafId = 0;
        let finished = false;

        const stopRec = () => {
          if (finished) return;
          finished = true;
          cancelAnimationFrame(rafId);
          vid.pause();
          if (rec.state !== 'inactive') {
            try {
              rec.stop();
            } catch {
              reject(new Error('Failed to finalize exported video.'));
            }
          }
        };

        rec.onstop = () => {
          const finalMime = rec.mimeType || mimeType || 'video/webm';
          const out = new Blob(chunks, { type: finalMime });
          stream.getTracks().forEach((tr) => tr.stop());
          if (!out.size) {
            reject(new Error('Exported video was empty.'));
          } else {
            resolve(out);
          }
        };

        const renderStep = () => {
          if (finished) return;
          const t = vid.currentTime;
          const titleVisible =
            p.titleLayer.enabled && t >= p.titleLayer.startSec && t <= p.titleLayer.endSec;
          const algActiveWindow =
            p.algLayer.enabled && t >= p.algLayer.startSec && t <= p.algLayer.endSec;
          const outroWindow =
            p.outroLayer.enabled && t >= p.outroLayer.startSec && t <= p.outroLayer.endSec;

          const phase: 'intro' | 'performing' | 'outro' = outroWindow
            ? 'outro'
            : algActiveWindow || t >= p.algLayer.startSec
            ? 'performing'
            : 'intro';

          const algState = resolveAlgStateAtTime(
            t,
            p.algLayer.startSec,
            p.algLayer.endSec,
            p.algLayer.moves,
            p.algLayer.moveTimings
          );

          const phaseElapsedSec =
            phase === 'outro'
              ? Math.max(0, t - p.outroLayer.startSec)
              : phase === 'performing'
              ? Math.max(0, t - p.algLayer.startSec)
              : t;

          renderStudioCompositeFrame(
            expCtx,
            vid,
            {
              width: W,
              height: H,
              aspect: asset.aspect,
              timeSec: t,
              phase,
              phaseElapsedSec,
              themeId: p.themeId,
              accentColor: p.accentColor,
              titleLayer: {
                ...p.titleLayer,
                enabled: titleVisible,
                showHook: p.titleLayer.showHook && t < Math.max(2.6, p.algLayer.startSec),
              },
              algLayer: {
                ...p.algLayer,
                enabled: algActiveWindow,
                activeIdx: algState.activeIdx,
                completedCount: algState.completedCount,
              },
              outroLayer: {
                ...p.outroLayer,
                enabled: outroWindow,
              },
              watermarkLayer: p.watermarkLayer,
              customTexts: p.customTexts,
              logoImg: logoImgRef.current,
              cubeZoom: p.cubeZoom,
              filterCss: `brightness(${p.brightness}%) contrast(${p.contrast}%) saturate(${p.saturation}%)`,
            },
            { visualAlreadyHasBackdrop: true }
          );

          setExportPct(Math.min(99, Math.round(((t - startSec) / span) * 100)));

          if (t >= endSec - 0.04 || vid.ended) {
            stopRec();
            return;
          }
          rafId = requestAnimationFrame(renderStep);
        };

        rec.start(160);
        void vid.play().then(() => {
          rafId = requestAnimationFrame(renderStep);
        }).catch((err) => {
          finished = true;
          reject(err);
        });
      });

      const finalMime = exportedBlob.type || mimeType || 'video/webm';
      const ext = finalMime.toLowerCase().includes('mp4') ? 'mp4' : 'webm';
      const outUrl = URL.createObjectURL(exportedBlob);
      const editedDur = Number((span / p.speed).toFixed(2));

      onExportDone({
        ...asset,
        blob: exportedBlob,
        url: outUrl,
        filename: stampStudioFilename('cuberush-edited', ext),
        mimeType: finalMime,
        durationSec: Math.max(1, Math.round(editedDur)),
        exactDurationSec: editedDur,
        editorProject: p,
      });
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Export failed in this browser.');
    } finally {
      vid.muted = muted;
      vid.playbackRate = p.speed;
      setExporting(false);
    }
  };

  const activeCustomLayer = project.customTexts.find((c) => c.id === selectedCustomId) ?? null;

  const updateCustomLayer = (id: string, patch: Partial<CustomTextLayer>) => {
    setProject((prev) => ({
      ...prev,
      customTexts: prev.customTexts.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
  };

  const totalDur = Math.max(1, videoDuration);
  const pctAt = (s: number) => `${Math.max(0, Math.min(100, (s / totalDur) * 100)).toFixed(2)}%`;
  const widthPct = (a: number, b: number) =>
    `${Math.max(4, Math.min(100, ((b - a) / totalDur) * 100)).toFixed(2)}%`;

  return (
    <div
      className="ve-shell fixed inset-0 z-[920] flex flex-col overflow-hidden select-none"
      role="dialog"
      aria-label="CubeRush CapCut Video Editor"
    >
      {/* Hidden source video element driving preview & export */}
      <video
        ref={videoRef}
        src={sourceVideoUrl}
        playsInline
        autoPlay
        muted={muted}
        className="hidden"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0.5) {
            setVideoDuration(d);
            setProject((prev) => ({
              ...prev,
              durationSec: Number(d.toFixed(2)),
              trimEnd: prev.trimEnd > d || prev.trimEnd === initialProject.durationSec ? Number(d.toFixed(2)) : prev.trimEnd,
            }));
          }
        }}
      />

      {/* TOP BAR */}
      <header className="ve-topbar px-3 sm:px-5 h-14 shrink-0 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onClose}
            disabled={exporting}
            className="ve-btn px-2.5 py-1.5 text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Exit Editor</span>
          </button>
          <div className="min-w-0">
            <div className="font-display text-[14.5px] font-extrabold text-white truncate flex items-center gap-2">
              <span>Studio Video Editor</span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1F2A40] text-[#93C5FD]">
                {asset.aspect}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleResetEdits}
            disabled={exporting}
            title="Reset edits to original recording"
            className="ve-btn px-2.5 py-1.5 text-[11.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Reset</span>
          </button>

          <button
            type="button"
            onClick={() => void handleExportVideo()}
            disabled={exporting}
            className="ve-btn-export px-3.5 py-2 text-[12.5px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {exporting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Exporting {exportPct}%
              </>
            ) : (
              <>
                <Download className="w-4 h-4" strokeWidth={2.5} />
                Export & Save
              </>
            )}
          </button>
        </div>
      </header>

      {exportError && (
        <div className="bg-[#450A0A] border-b border-[#991B1B] px-4 py-2 text-[12px] text-[#FECACA] text-center font-medium">
          {exportError}
        </div>
      )}

      {/* MAIN BODY: PREVIEW + TIMELINE + LAYER INSPECTOR */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* LEFT / TOP: CANVAS PREVIEW + TIMELINE */}
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* Live Canvas Stage */}
          <div className="ve-stage-bg flex-1 min-h-[190px] p-3 flex items-center justify-center overflow-hidden relative">
            <canvas
              ref={previewCanvasRef}
              width={asset.width}
              height={asset.height}
              onClick={togglePlay}
              className="max-h-full max-w-full rounded-xl shadow-[0_14px_40px_rgba(0,0,0,0.65)] border border-[#1E293B] cursor-pointer object-contain"
              style={{ aspectRatio: asset.aspect === '9:16' ? '9 / 16' : '16 / 9' }}
            />
          </div>

          {/* Playback Controls Bar */}
          <div className="bg-[#0D1322] border-t border-[#1E293B] px-3 sm:px-4 py-2 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={togglePlay}
                disabled={exporting}
                className="w-8 h-8 rounded-full bg-[#F59E0B] text-[#1E1100] flex items-center justify-center cursor-pointer shadow-sm"
                aria-label={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
              </button>
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                className="ve-btn w-8 h-8 flex items-center justify-center cursor-pointer"
                aria-label={muted ? 'Unmute preview' : 'Mute preview'}
              >
                {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              </button>
              <span className="font-mono text-[11.5px] text-[#CBD5E1]">
                <strong className="text-white">{formatClock(playheadSec)}</strong> / {formatClock(totalDur)}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleAddCustomText}
                className="ve-btn px-2.5 py-1 text-[11.5px] font-bold inline-flex items-center gap-1 cursor-pointer text-[#38BDF8]"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Text
              </button>
            </div>
          </div>

          {/* CapCut Multi-Track Timeline */}
          <div className="bg-[#0A0F1B] border-t border-[#1E293B] px-3 sm:px-4 py-2.5 shrink-0 flex flex-col gap-1.5 max-h-[185px] overflow-y-auto">
            {/* Scrub Ruler */}
            <div className="flex items-center gap-2">
              <span className="w-16 text-[10px] font-bold uppercase tracking-wider text-[#64748B] shrink-0">
                Timeline
              </span>
              <input
                type="range"
                min={0}
                max={totalDur}
                step={0.05}
                value={playheadSec}
                onChange={(e) => seekTo(Number(e.target.value))}
                className="flex-1 accent-[#F59E0B] cursor-pointer h-2"
                aria-label="Timeline scrub"
              />
            </div>

            {/* Track 1: Video Clip */}
            <button
              type="button"
              onClick={() => setActiveTab('trim')}
              className="ve-track-row px-2 py-1.5 flex items-center gap-2 text-left cursor-pointer"
            >
              <span className="w-14 text-[10px] font-bold text-[#94A3B8] shrink-0 truncate">Video</span>
              <div className="flex-1 h-5 bg-[#060910] rounded relative overflow-hidden">
                <div
                  className="absolute top-0 bottom-0 rounded bg-[#2563EB] flex items-center px-2 text-[10px] font-bold text-white truncate"
                  style={{ left: pctAt(project.trimStart), width: widthPct(project.trimStart, project.trimEnd) }}
                >
                  3D Cube Clip • {project.speed}x
                </div>
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-[#F59E0B]"
                  style={{ left: pctAt(playheadSec) }}
                />
              </div>
            </button>

            {/* Track 2: Title / Hook Layer */}
            <button
              type="button"
              onClick={() => setActiveTab('title')}
              className="ve-track-row px-2 py-1.5 flex items-center gap-2 text-left cursor-pointer"
            >
              <span className="w-14 text-[10px] font-bold text-[#FBBF24] shrink-0 truncate">Title</span>
              <div className="flex-1 h-5 bg-[#060910] rounded relative overflow-hidden">
                <div
                  className={`absolute top-0 bottom-0 rounded flex items-center px-2 text-[10px] font-bold truncate ${
                    project.titleLayer.enabled
                      ? 'bg-[#D97706] text-white'
                      : 'bg-[#1E293B] text-[#64748B]'
                  }`}
                  style={{
                    left: pctAt(project.titleLayer.startSec),
                    width: widthPct(project.titleLayer.startSec, project.titleLayer.endSec),
                  }}
                >
                  {project.titleLayer.enabled ? project.titleLayer.title : 'Title Hidden'}
                </div>
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-[#F59E0B]"
                  style={{ left: pctAt(playheadSec) }}
                />
              </div>
            </button>

            {/* Track 3: Algorithm Layer */}
            <button
              type="button"
              onClick={() => setActiveTab('algorithm')}
              className="ve-track-row px-2 py-1.5 flex items-center gap-2 text-left cursor-pointer"
            >
              <span className="w-14 text-[10px] font-bold text-[#34D399] shrink-0 truncate">Alg Bar</span>
              <div className="flex-1 h-5 bg-[#060910] rounded relative overflow-hidden">
                <div
                  className={`absolute top-0 bottom-0 rounded flex items-center px-2 text-[10px] font-bold truncate ${
                    project.algLayer.enabled
                      ? 'bg-[#059669] text-white'
                      : 'bg-[#1E293B] text-[#64748B]'
                  }`}
                  style={{
                    left: pctAt(project.algLayer.startSec),
                    width: widthPct(project.algLayer.startSec, project.algLayer.endSec),
                  }}
                >
                  {project.algLayer.enabled
                    ? `${project.algLayer.moves.length} Moves Dock`
                    : 'Alg Bar Hidden'}
                </div>
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-[#F59E0B]"
                  style={{ left: pctAt(playheadSec) }}
                />
              </div>
            </button>

            {/* Track 4: Outro & Custom Text Layers */}
            <button
              type="button"
              onClick={() => setActiveTab('outro')}
              className="ve-track-row px-2 py-1.5 flex items-center gap-2 text-left cursor-pointer"
            >
              <span className="w-14 text-[10px] font-bold text-[#C084FC] shrink-0 truncate">Outro</span>
              <div className="flex-1 h-5 bg-[#060910] rounded relative overflow-hidden">
                <div
                  className={`absolute top-0 bottom-0 rounded flex items-center px-2 text-[10px] font-bold truncate ${
                    project.outroLayer.enabled
                      ? 'bg-[#7C3AED] text-white'
                      : 'bg-[#1E293B] text-[#64748B]'
                  }`}
                  style={{
                    left: pctAt(project.outroLayer.startSec),
                    width: widthPct(project.outroLayer.startSec, project.outroLayer.endSec),
                  }}
                >
                  {project.outroLayer.enabled ? project.outroLayer.headline : 'Outro Hidden'}
                </div>
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-[#F59E0B]"
                  style={{ left: pctAt(playheadSec) }}
                />
              </div>
            </button>

            {project.customTexts.map((ct) => (
              <button
                key={ct.id}
                type="button"
                onClick={() => {
                  setSelectedCustomId(ct.id);
                  setActiveTab('text');
                }}
                className="ve-track-row px-2 py-1.5 flex items-center gap-2 text-left cursor-pointer"
              >
                <span className="w-14 text-[10px] font-bold text-[#38BDF8] shrink-0 truncate">Text</span>
                <div className="flex-1 h-5 bg-[#060910] rounded relative overflow-hidden">
                  <div
                    className="absolute top-0 bottom-0 rounded bg-[#0284C7] text-white flex items-center px-2 text-[10px] font-bold truncate"
                    style={{ left: pctAt(ct.startSec), width: widthPct(ct.startSec, ct.endSec) }}
                  >
                    {ct.text}
                  </div>
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-[#F59E0B]"
                    style={{ left: pctAt(playheadSec) }}
                  />
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* RIGHT / BOTTOM: CAPCUT LAYER TOOLS & INSPECTOR */}
        <aside className="ve-panel lg:w-[360px] xl:w-[390px] lg:border-t-0 lg:border-l lg:border-[#1E293B] flex flex-col max-h-[44vh] lg:max-h-none shrink-0 overflow-hidden">
          {/* Tool Tabs */}
          <div className="px-3 py-2 border-b border-[#1E293B] flex gap-1.5 overflow-x-auto no-scrollbar shrink-0">
            {(
              [
                { id: 'theme', label: 'Colors', icon: Palette },
                { id: 'title', label: 'Title', icon: Type },
                { id: 'algorithm', label: 'Algorithm', icon: Layers },
                { id: 'trim', label: 'Trim', icon: Scissors },
                { id: 'filters', label: 'Adjust', icon: Sliders },
                { id: 'text', label: 'Texts', icon: Sparkles },
                { id: 'outro', label: 'Outro', icon: Film },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer ${
                    active ? 've-tool-active' : 've-tool-idle'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          {/* Active Tool Inspector Body */}
          <div className="flex-1 min-h-0 overflow-y-auto p-3.5 flex flex-col gap-3">
            {activeTab === 'theme' && (
              <>
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#94A3B8]">
                  Overlay & Color Scheme
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(Object.keys(STUDIO_THEME_PRESETS) as StudioColorThemeId[]).map((tid) => {
                    const preset = STUDIO_THEME_PRESETS[tid];
                    const selected = project.themeId === tid;
                    return (
                      <button
                        key={tid}
                        type="button"
                        onClick={() =>
                          setProject((prev) => ({
                            ...prev,
                            themeId: tid,
                            accentColor: preset.defaultAccent,
                          }))
                        }
                        className={`p-2.5 rounded-xl flex items-center gap-2 text-left cursor-pointer border ${
                          selected
                            ? 'bg-[#1D283F] border-[#F59E0B] text-white'
                            : 'bg-[#141C2E] border-[#24324C] text-[#CBD5E1]'
                        }`}
                      >
                        <span
                          className="w-6 h-6 rounded-lg border shrink-0"
                          style={{
                            backgroundColor: preset.swatchHex,
                            borderColor: 'rgba(255, 255, 255, 0.32)',
                          }}
                        />
                        <span className="text-[11.5px] font-bold truncate">{preset.name}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="ve-card p-3 flex flex-col gap-2">
                  <span className="text-[11px] font-bold text-[#CBD5E1]">Highlight Accent</span>
                  <div className="flex items-center gap-2 flex-wrap">
                    {['#F59E0B', '#38BDF8', '#10B981', '#F43F5E', '#A855F7', '#EA580C'].map(
                      (hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => setProject((prev) => ({ ...prev, accentColor: hex }))}
                          className="w-7 h-7 rounded-full flex items-center justify-center cursor-pointer border-2"
                          style={{
                            backgroundColor: hex,
                            borderColor: project.accentColor === hex ? '#FFFFFF' : 'transparent',
                          }}
                          aria-label={`Accent ${hex}`}
                        >
                          {project.accentColor === hex && <Check className="w-3.5 h-3.5 text-[#0F172A]" />}
                        </button>
                      )
                    )}
                  </div>
                </div>

                <div className="ve-card p-3 flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-bold text-white">Watermark Badge</span>
                    <button
                      type="button"
                      onClick={() =>
                        setProject((prev) => ({
                          ...prev,
                          watermarkLayer: {
                            ...prev.watermarkLayer,
                            enabled: !prev.watermarkLayer.enabled,
                          },
                        }))
                      }
                      className="ve-btn px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      {project.watermarkLayer.enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      {project.watermarkLayer.enabled ? 'Visible' : 'Hidden'}
                    </button>
                  </div>
                  <input
                    type="text"
                    value={project.watermarkLayer.label}
                    onChange={(e) =>
                      setProject((prev) => ({
                        ...prev,
                        watermarkLayer: { ...prev.watermarkLayer, label: e.target.value },
                      }))
                    }
                    placeholder="Channel / Watermark name"
                    className="ve-input px-2.5 py-1.5 text-[12px]"
                  />
                </div>
              </>
            )}

            {activeTab === 'title' && (
              <div className="ve-card p-3 flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-extrabold text-white">Title & Caption Layer</span>
                  <button
                    type="button"
                    onClick={() =>
                      setProject((prev) => ({
                        ...prev,
                        titleLayer: { ...prev.titleLayer, enabled: !prev.titleLayer.enabled },
                      }))
                    }
                    className="ve-btn px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    {project.titleLayer.enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    {project.titleLayer.enabled ? 'On' : 'Off'}
                  </button>
                </div>

                <input
                  type="text"
                  value={project.titleLayer.badge}
                  onChange={(e) =>
                    setProject((prev) => ({
                      ...prev,
                      titleLayer: { ...prev.titleLayer, badge: e.target.value },
                    }))
                  }
                  placeholder="Top badge text"
                  className="ve-input px-2.5 py-1.5 text-[12px]"
                />
                <input
                  type="text"
                  value={project.titleLayer.title}
                  onChange={(e) =>
                    setProject((prev) => ({
                      ...prev,
                      titleLayer: { ...prev.titleLayer, title: e.target.value },
                    }))
                  }
                  placeholder="Video title"
                  className="ve-input px-2.5 py-1.5 text-[12.5px] font-bold"
                />
                <input
                  type="text"
                  value={project.titleLayer.hook}
                  onChange={(e) =>
                    setProject((prev) => ({
                      ...prev,
                      titleLayer: { ...prev.titleLayer, hook: e.target.value },
                    }))
                  }
                  placeholder="Intro hook subtitle"
                  className="ve-input px-2.5 py-1.5 text-[12px]"
                />

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setProject((prev) => ({
                        ...prev,
                        titleLayer: { ...prev.titleLayer, position: 'top' },
                      }))
                    }
                    className={`py-1.5 text-[11.5px] font-bold rounded-lg cursor-pointer ${
                      project.titleLayer.position === 'top' ? 've-tool-active' : 've-tool-idle'
                    }`}
                  >
                    Top Safe Zone
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setProject((prev) => ({
                        ...prev,
                        titleLayer: { ...prev.titleLayer, position: 'bottom' },
                      }))
                    }
                    className={`py-1.5 text-[11.5px] font-bold rounded-lg cursor-pointer ${
                      project.titleLayer.position === 'bottom' ? 've-tool-active' : 've-tool-idle'
                    }`}
                  >
                    Bottom Safe Zone
                  </button>
                </div>

                <label className="text-[11px] text-[#94A3B8] flex items-center justify-between">
                  <span>Show Hook during Intro</span>
                  <input
                    type="checkbox"
                    checked={project.titleLayer.showHook}
                    onChange={(e) =>
                      setProject((prev) => ({
                        ...prev,
                        titleLayer: { ...prev.titleLayer, showHook: e.target.checked },
                      }))
                    }
                  />
                </label>

                <label className="text-[11px] text-[#94A3B8] flex flex-col gap-1">
                  <span>Title Scale ({Math.round(project.titleLayer.scale * 100)}%)</span>
                  <input
                    type="range"
                    min={0.75}
                    max={1.25}
                    step={0.05}
                    value={project.titleLayer.scale}
                    onChange={(e) =>
                      setProject((prev) => ({
                        ...prev,
                        titleLayer: { ...prev.titleLayer, scale: Number(e.target.value) },
                      }))
                    }
                    className="accent-[#F59E0B]"
                  />
                </label>

                <div className="grid grid-cols-2 gap-2 text-[11px] text-[#94A3B8]">
                  <label className="flex flex-col gap-1">
                    Start ({project.titleLayer.startSec.toFixed(1)}s)
                    <input
                      type="range"
                      min={0}
                      max={Math.max(0, project.titleLayer.endSec - 0.5)}
                      step={0.1}
                      value={project.titleLayer.startSec}
                      onChange={(e) =>
                        setProject((prev) => ({
                          ...prev,
                          titleLayer: { ...prev.titleLayer, startSec: Number(e.target.value) },
                        }))
                      }
                      className="accent-[#F59E0B]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    End ({project.titleLayer.endSec.toFixed(1)}s)
                    <input
                      type="range"
                      min={Math.min(totalDur, project.titleLayer.startSec + 0.5)}
                      max={totalDur}
                      step={0.1}
                      value={project.titleLayer.endSec}
                      onChange={(e) =>
                        setProject((prev) => ({
                          ...prev,
                          titleLayer: { ...prev.titleLayer, endSec: Number(e.target.value) },
                        }))
                      }
                      className="accent-[#F59E0B]"
                    />
                  </label>
                </div>
              </div>
            )}

            {activeTab === 'algorithm' && (
              <div className="ve-card p-3 flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-extrabold text-white">Algorithm Bar Layer</span>
                  <button
                    type="button"
                    onClick={() =>
                      setProject((prev) => ({
                        ...prev,
                        algLayer: { ...prev.algLayer, enabled: !prev.algLayer.enabled },
                      }))
                    }
                    className="ve-btn px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    {project.algLayer.enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    {project.algLayer.enabled ? 'Visible' : 'Hidden'}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setProject((prev) => ({
                        ...prev,
                        algLayer: { ...prev.algLayer, position: 'bottom' },
                      }))
                    }
                    className={`py-1.5 text-[11.5px] font-bold rounded-lg cursor-pointer ${
                      project.algLayer.position === 'bottom' ? 've-tool-active' : 've-tool-idle'
                    }`}
                  >
                    Bottom Dock
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setProject((prev) => ({
                        ...prev,
                        algLayer: { ...prev.algLayer, position: 'top' },
                      }))
                    }
                    className={`py-1.5 text-[11.5px] font-bold rounded-lg cursor-pointer ${
                      project.algLayer.position === 'top' ? 've-tool-active' : 've-tool-idle'
                    }`}
                  >
                    Upper Dock
                  </button>
                </div>

                <label className="text-[11px] text-[#CBD5E1] flex items-center justify-between">
                  <span>Show Move Counter</span>
                  <input
                    type="checkbox"
                    checked={project.algLayer.showCounter}
                    onChange={(e) =>
                      setProject((prev) => ({
                        ...prev,
                        algLayer: { ...prev.algLayer, showCounter: e.target.checked },
                      }))
                    }
                  />
                </label>
                <label className="text-[11px] text-[#CBD5E1] flex items-center justify-between">
                  <span>Show Progress Bar</span>
                  <input
                    type="checkbox"
                    checked={project.algLayer.showProgress}
                    onChange={(e) =>
                      setProject((prev) => ({
                        ...prev,
                        algLayer: { ...prev.algLayer, showProgress: e.target.checked },
                      }))
                    }
                  />
                </label>

                <div className="grid grid-cols-2 gap-2 text-[11px] text-[#94A3B8]">
                  <label className="flex flex-col gap-1">
                    Appear ({project.algLayer.startSec.toFixed(1)}s)
                    <input
                      type="range"
                      min={0}
                      max={Math.max(0, project.algLayer.endSec - 0.5)}
                      step={0.1}
                      value={project.algLayer.startSec}
                      onChange={(e) =>
                        setProject((prev) => ({
                          ...prev,
                          algLayer: { ...prev.algLayer, startSec: Number(e.target.value) },
                        }))
                      }
                      className="accent-[#10B981]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    Hide ({project.algLayer.endSec.toFixed(1)}s)
                    <input
                      type="range"
                      min={Math.min(totalDur, project.algLayer.startSec + 0.5)}
                      max={totalDur}
                      step={0.1}
                      value={project.algLayer.endSec}
                      onChange={(e) =>
                        setProject((prev) => ({
                          ...prev,
                          algLayer: { ...prev.algLayer, endSec: Number(e.target.value) },
                        }))
                      }
                      className="accent-[#10B981]"
                    />
                  </label>
                </div>
              </div>
            )}

            {activeTab === 'trim' && (
              <div className="ve-card p-3 flex flex-col gap-3">
                <div className="text-[12px] font-extrabold text-white">Trim & Speed</div>
                <div className="grid grid-cols-2 gap-2 text-[11px] text-[#94A3B8]">
                  <label className="flex flex-col gap-1">
                    Trim In ({project.trimStart.toFixed(1)}s)
                    <input
                      type="range"
                      min={0}
                      max={Math.max(0, project.trimEnd - 0.5)}
                      step={0.1}
                      value={project.trimStart}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setProject((prev) => ({ ...prev, trimStart: v }));
                        seekTo(v);
                      }}
                      className="accent-[#38BDF8]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    Trim Out ({project.trimEnd.toFixed(1)}s)
                    <input
                      type="range"
                      min={Math.min(totalDur, project.trimStart + 0.5)}
                      max={totalDur}
                      step={0.1}
                      value={project.trimEnd}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setProject((prev) => ({ ...prev, trimEnd: v }));
                        seekTo(v);
                      }}
                      className="accent-[#38BDF8]"
                    />
                  </label>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] text-[#CBD5E1] font-bold">Playback Speed</span>
                  <div className="grid grid-cols-5 gap-1.5">
                    {[0.75, 1, 1.25, 1.5, 2].map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        onClick={() => setProject((prev) => ({ ...prev, speed: sp }))}
                        className={`py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                          project.speed === sp ? 've-tool-active' : 've-tool-idle'
                        }`}
                      >
                        {sp}x
                      </button>
                    ))}
                  </div>
                </div>

                <label className="text-[11px] text-[#94A3B8] flex flex-col gap-1">
                  <span>Cube Zoom ({Math.round(project.cubeZoom * 100)}%)</span>
                  <input
                    type="range"
                    min={0.82}
                    max={1.18}
                    step={0.02}
                    value={project.cubeZoom}
                    onChange={(e) =>
                      setProject((prev) => ({ ...prev, cubeZoom: Number(e.target.value) }))
                    }
                    className="accent-[#38BDF8]"
                  />
                </label>
              </div>
            )}

            {activeTab === 'filters' && (
              <div className="ve-card p-3 flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-extrabold text-white">Color & Exposure</span>
                  <button
                    type="button"
                    onClick={() =>
                      setProject((prev) => ({
                        ...prev,
                        brightness: 100,
                        contrast: 100,
                        saturation: 105,
                      }))
                    }
                    className="ve-btn px-2 py-1 text-[10.5px] font-bold cursor-pointer"
                  >
                    Reset
                  </button>
                </div>

                <label className="text-[11px] text-[#94A3B8] flex flex-col gap-1">
                  <span>Brightness ({project.brightness}%)</span>
                  <input
                    type="range"
                    min={70}
                    max={130}
                    value={project.brightness}
                    onChange={(e) =>
                      setProject((prev) => ({ ...prev, brightness: Number(e.target.value) }))
                    }
                    className="accent-[#F59E0B]"
                  />
                </label>
                <label className="text-[11px] text-[#94A3B8] flex flex-col gap-1">
                  <span>Contrast ({project.contrast}%)</span>
                  <input
                    type="range"
                    min={75}
                    max={135}
                    value={project.contrast}
                    onChange={(e) =>
                      setProject((prev) => ({ ...prev, contrast: Number(e.target.value) }))
                    }
                    className="accent-[#F59E0B]"
                  />
                </label>
                <label className="text-[11px] text-[#94A3B8] flex flex-col gap-1">
                  <span>Saturation ({project.saturation}%)</span>
                  <input
                    type="range"
                    min={60}
                    max={150}
                    value={project.saturation}
                    onChange={(e) =>
                      setProject((prev) => ({ ...prev, saturation: Number(e.target.value) }))
                    }
                    className="accent-[#F59E0B]"
                  />
                </label>
              </div>
            )}

            {activeTab === 'text' && (
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-extrabold text-white">Custom Text Layers</span>
                  <button
                    type="button"
                    onClick={handleAddCustomText}
                    className="ve-btn px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer text-[#38BDF8]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Text
                  </button>
                </div>

                {project.customTexts.length === 0 ? (
                  <div className="ve-card p-3 text-[11.5px] text-[#94A3B8]">
                    Tap <strong>Add Text</strong> to place custom callouts or captions anywhere on the timeline.
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {project.customTexts.map((ct) => (
                      <div
                        key={ct.id}
                        className={`p-2 rounded-lg flex items-center justify-between gap-2 border cursor-pointer ${
                          activeCustomLayer?.id === ct.id
                            ? 'bg-[#1D283F] border-[#38BDF8]'
                            : 'bg-[#141C2E] border-[#24324C]'
                        }`}
                        onClick={() => setSelectedCustomId(ct.id)}
                      >
                        <span className="text-[12px] font-bold text-white truncate">{ct.text}</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setProject((prev) => ({
                              ...prev,
                              customTexts: prev.customTexts.filter((x) => x.id !== ct.id),
                            }));
                            if (selectedCustomId === ct.id) setSelectedCustomId(null);
                          }}
                          className="text-[#F87171] p-1 cursor-pointer"
                          aria-label="Delete text layer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {activeCustomLayer && (
                  <div className="ve-card p-3 flex flex-col gap-2">
                    <input
                      type="text"
                      value={activeCustomLayer.text}
                      onChange={(e) => updateCustomLayer(activeCustomLayer.id, { text: e.target.value })}
                      className="ve-input px-2.5 py-1.5 text-[12px] font-bold"
                    />
                    <div className="grid grid-cols-4 gap-1">
                      {(['top', 'upper-mid', 'lower-mid', 'bottom'] as const).map((pos) => (
                        <button
                          key={pos}
                          type="button"
                          onClick={() => updateCustomLayer(activeCustomLayer.id, { positionY: pos })}
                          className={`py-1 rounded text-[10px] font-bold cursor-pointer ${
                            activeCustomLayer.positionY === pos ? 've-tool-active' : 've-tool-idle'
                          }`}
                        >
                          {pos}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[11px] text-[#94A3B8]">
                      <label className="flex flex-col gap-1">
                        Start ({activeCustomLayer.startSec.toFixed(1)}s)
                        <input
                          type="range"
                          min={0}
                          max={Math.max(0, activeCustomLayer.endSec - 0.3)}
                          step={0.1}
                          value={activeCustomLayer.startSec}
                          onChange={(e) =>
                            updateCustomLayer(activeCustomLayer.id, { startSec: Number(e.target.value) })
                          }
                          className="accent-[#38BDF8]"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        End ({activeCustomLayer.endSec.toFixed(1)}s)
                        <input
                          type="range"
                          min={Math.min(totalDur, activeCustomLayer.startSec + 0.3)}
                          max={totalDur}
                          step={0.1}
                          value={activeCustomLayer.endSec}
                          onChange={(e) =>
                            updateCustomLayer(activeCustomLayer.id, { endSec: Number(e.target.value) })
                          }
                          className="accent-[#38BDF8]"
                        />
                      </label>
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'outro' && (
              <div className="ve-card p-3 flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-extrabold text-white">Outro CTA Card</span>
                  <button
                    type="button"
                    onClick={() =>
                      setProject((prev) => ({
                        ...prev,
                        outroLayer: { ...prev.outroLayer, enabled: !prev.outroLayer.enabled },
                      }))
                    }
                    className="ve-btn px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    {project.outroLayer.enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    {project.outroLayer.enabled ? 'On' : 'Off'}
                  </button>
                </div>

                <input
                  type="text"
                  value={project.outroLayer.headline}
                  onChange={(e) =>
                    setProject((prev) => ({
                      ...prev,
                      outroLayer: { ...prev.outroLayer, headline: e.target.value },
                    }))
                  }
                  placeholder="Outro headline"
                  className="ve-input px-2.5 py-1.5 text-[12px] font-bold"
                />
                <input
                  type="text"
                  value={project.outroLayer.subtext}
                  onChange={(e) =>
                    setProject((prev) => ({
                      ...prev,
                      outroLayer: { ...prev.outroLayer, subtext: e.target.value },
                    }))
                  }
                  placeholder="Outro subtext"
                  className="ve-input px-2.5 py-1.5 text-[12px]"
                />
                <div className="grid grid-cols-2 gap-2 text-[11px] text-[#94A3B8]">
                  <label className="flex flex-col gap-1">
                    Start ({project.outroLayer.startSec.toFixed(1)}s)
                    <input
                      type="range"
                      min={0}
                      max={Math.max(0, project.outroLayer.endSec - 0.5)}
                      step={0.1}
                      value={project.outroLayer.startSec}
                      onChange={(e) =>
                        setProject((prev) => ({
                          ...prev,
                          outroLayer: { ...prev.outroLayer, startSec: Number(e.target.value) },
                        }))
                      }
                      className="accent-[#C084FC]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    End ({project.outroLayer.endSec.toFixed(1)}s)
                    <input
                      type="range"
                      min={Math.min(totalDur, project.outroLayer.startSec + 0.5)}
                      max={totalDur}
                      step={0.1}
                      value={project.outroLayer.endSec}
                      onChange={(e) =>
                        setProject((prev) => ({
                          ...prev,
                          outroLayer: { ...prev.outroLayer, endSec: Number(e.target.value) },
                        }))
                      }
                      className="accent-[#C084FC]"
                    />
                  </label>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
