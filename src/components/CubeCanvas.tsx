import { forwardRef, memo, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { LOGO_URL, type CubeFinish, type FingerTrickStep, type StickerState, type StudioTheme } from '../cube/types';
import { CubeScene } from '../three/CubeScene';

export interface CubeCanvasHandle {
  enqueueMove: (
    move: string,
    opts?: { speedMult?: number; silent?: boolean; onStart?: () => void; onComplete?: () => void }
  ) => void;
  enqueueMoves: (moves: string[], opts?: { speedMult?: number; silent?: boolean }) => void;
  clearQueue: () => void;
  syncStickers: (stickers: StickerState[]) => void;
  playDropIn: (onComplete?: () => void) => void;
  playLiftOut: (onComplete?: () => void) => void;
  restoreAfterLiftOut: () => void;
  setRecordingMode: (active: boolean) => void;
  setFullPreviewMode: (active: boolean) => void;
  setCameraPreset: (preset: 'iso' | 'front' | 'top' | 'back-left' | 'bottom') => void;
  setFingerTrickGuide: (step: FingerTrickStep | null) => void;
  triggerBlast: () => void;
  rebuildFromBlast: () => void;
  triggerConfettiBurst: () => void;
  getCanvas: () => HTMLCanvasElement | null;
}

interface CubeCanvasProps {
  finish: CubeFinish;
  theme: StudioTheme;
  speed: number;
  interactiveMode: 'play' | 'paint' | 'view';
  fullPreview?: boolean;
  paused?: boolean;
  initialStickers: StickerState[];
  onMoveApplied?: (move: string) => void;
  onQueueEmpty?: () => void;
  onStickerPicked?: (
    pos: { x: number; y: number; z: number },
    normal: { x: number; y: number; z: number }
  ) => void;
  onBlastStateChange?: (state: { active: boolean; placed: number; total: number }) => void;
  onBlastComplete?: () => void;
}

const CubeCanvasInner = forwardRef<CubeCanvasHandle, CubeCanvasProps>(
  (
    {
      finish,
      theme,
      speed,
      interactiveMode,
      fullPreview = false,
      paused = false,
      initialStickers,
      onMoveApplied,
      onQueueEmpty,
      onStickerPicked,
      onBlastStateChange,
      onBlastComplete,
    },
    ref
  ) => {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const sceneRef = useRef<CubeScene | null>(null);
    const cbRef = useRef({ onMoveApplied, onQueueEmpty, onStickerPicked, onBlastStateChange, onBlastComplete });
    const [glError, setGlError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
      cbRef.current = { onMoveApplied, onQueueEmpty, onStickerPicked, onBlastStateChange, onBlastComplete };
    }, [onMoveApplied, onQueueEmpty, onStickerPicked, onBlastStateChange, onBlastComplete]);

    useEffect(() => {
      if (!mountRef.current) return;
      let cubeScene: CubeScene | null = null;
      try {
        setGlError(null);
        cubeScene = new CubeScene(mountRef.current, {
          onMoveApplied: (m) => cbRef.current.onMoveApplied?.(m),
          onQueueEmpty: () => cbRef.current.onQueueEmpty?.(),
          onStickerPicked: (pos, normal) => cbRef.current.onStickerPicked?.(pos, normal),
          onBlastStateChange: (state) => cbRef.current.onBlastStateChange?.(state),
          onBlastComplete: () => cbRef.current.onBlastComplete?.(),
        });
        sceneRef.current = cubeScene;
        cubeScene.setFinish(finish);
        cubeScene.setTheme(theme);
        cubeScene.setSpeed(speed);
        cubeScene.setInteractiveMode(interactiveMode);
        cubeScene.setPaused(paused);
        cubeScene.syncStickers(initialStickers);
        cubeScene.playDropIn();
      } catch (err) {
        sceneRef.current = null;
        setGlError(
          err instanceof Error
            ? err.message
            : 'Unable to initialize 3D WebGL viewport in this browser session.'
        );
      }

      return () => {
        cubeScene?.dispose();
        sceneRef.current = null;
      };
      // Mount WebGL canvas once outside React state updates (retry increments attempt)
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [attempt]);

    useEffect(() => {
      sceneRef.current?.setFinish(finish);
    }, [finish]);

    useEffect(() => {
      sceneRef.current?.setTheme(theme);
    }, [theme]);

    useEffect(() => {
      sceneRef.current?.setSpeed(speed);
    }, [speed]);

    useEffect(() => {
      sceneRef.current?.setInteractiveMode(interactiveMode);
    }, [interactiveMode]);

    useEffect(() => {
      sceneRef.current?.setFullPreviewMode(fullPreview);
    }, [fullPreview]);

    useEffect(() => {
      sceneRef.current?.setPaused(paused);
    }, [paused]);

    useImperativeHandle(ref, () => ({
      enqueueMove: (move, opts) => sceneRef.current?.enqueueMove(move, opts),
      enqueueMoves: (moves, opts) => sceneRef.current?.enqueueMoves(moves, opts),
      clearQueue: () => sceneRef.current?.clearQueue(),
      syncStickers: (stickers) => sceneRef.current?.syncStickers(stickers),
      playDropIn: (onComplete) => sceneRef.current?.playDropIn(onComplete),
      playLiftOut: (onComplete) => sceneRef.current?.playLiftOut(onComplete),
      restoreAfterLiftOut: () => sceneRef.current?.restoreAfterLiftOut(),
      setRecordingMode: (active) => sceneRef.current?.setRecordingMode(active),
      setFullPreviewMode: (active) => sceneRef.current?.setFullPreviewMode(active),
      setCameraPreset: (preset) => sceneRef.current?.setCameraPreset(preset),
      setFingerTrickGuide: (step) => sceneRef.current?.setFingerTrickGuide(step),
      triggerBlast: () => sceneRef.current?.triggerBlast(),
      rebuildFromBlast: () => sceneRef.current?.rebuildFromBlast(),
      triggerConfettiBurst: () => sceneRef.current?.triggerConfettiBurst(),
      getCanvas: () => sceneRef.current?.getCanvas() ?? null,
    }));

    return (
      <div className="w-full h-full relative">
        <div
          ref={mountRef}
          className="w-full h-full relative select-none cursor-grab active:cursor-grabbing"
          aria-label="Interactive 3D Rubik's Cube viewport"
        />
        {glError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-[#E7ECF5] z-10">
            <div className="clay-card p-6 max-w-sm flex flex-col items-center">
              <img
                src={LOGO_URL}
                alt="CubeRush logo"
                referrerPolicy="no-referrer"
                className="w-16 h-16 object-contain mb-4"
              />
              <h2 className="font-display text-lg font-bold text-[#1F2937]">
                3D viewport unavailable
              </h2>
              <p className="text-[13px] text-[#526179] mt-1.5 leading-relaxed">
                Your browser temporarily blocked WebGL context creation. Reload the page or click retry below to restart the 3D cube.
              </p>
              <button
                type="button"
                onClick={() => setAttempt((a) => a + 1)}
                className="clay-btn-primary mt-5 inline-flex items-center gap-2 px-5 py-2.5 text-[13px] rounded-2xl cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Retry 3D View
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }
);

CubeCanvasInner.displayName = 'CubeCanvas';

export const CubeCanvas = memo(CubeCanvasInner);
