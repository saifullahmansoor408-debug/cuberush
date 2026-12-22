import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bomb,
  Download,
  Eye,
  EyeOff,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  Square,
  Video,
  X,
} from 'lucide-react';
import { AppHeader, BottomNav } from './components/BottomNav';
import { ProfileButton } from './components/ProfileButton';
import { CubeCanvas, type CubeCanvasHandle } from './components/CubeCanvas';
import { FingerTricksPanel } from './components/FingerTricksPanel';
import { FullPreviewOverlay } from './components/FullPreviewOverlay';
import { GuidePanel } from './components/GuidePanel';
import { PatternCreatorPanel, type CreatorStep } from './components/PatternCreatorPanel';
import { PatternPlayerPanel, PatternsGallery } from './components/PatternsPanel';
import { PlayPanel } from './components/PlayPanel';
import { PracticePanel } from './components/PracticePanel';
import { SolverPanel } from './components/SolverPanel';
import { StatsView } from './components/StatsView';
import { AlgorithmsView } from './components/AlgorithmsView';
import { ConnectionsView } from './components/ConnectionsView';
import {
  CreateVideoPanel,
  type StudioRunPhase,
  type StudioStage,
} from './components/CreateVideoPanel';
import { VideoEditorModal } from './components/VideoEditorModal';
import { PartyPopperOverlay, type PartyPopperHandle } from './components/PartyPopperOverlay';
import {
  applyMovesToStickers,
  applyMoveToStickers,
  createBlankSolverStickers,
  createSolvedStickers,
  getFaceGridCoords,
  getStickerColorAt,
  isCubeSolved,
  setStickerColorAt,
} from './cube/cubeEngine';
import { generateScramble, invertAlgorithm, invertMove, parseAlgorithm } from './cube/notation';
import { solveCubeAsync, warmUpSolver } from './cube/solver';
import type {
  AlgCase,
  AppTab,
  CubeColor,
  PaintedColor,
  SolveRecord,
  SolveResult,
  StickerState,
  Vec3,
} from './cube/types';
import type { GuideStep } from './data/beginnerGuide';
import type { FingerTrickLesson } from './data/fingerTricks';
import { PATTERN_CATEGORIES, type CubePattern } from './data/patterns';
import { PLL_CASES } from './data/pllCases';
import { cubeAudio } from './lib/audio';
import { useFirebase } from './lib/FirebaseContext';
import {
  addSolveToCloud,
  clearSolvesInCloud,
  deletePatternFromFirestore,
  deleteSolveFromCloud,
  ensureUserDoc,
  saveCustomPatternToFirestore,
  subscribeUserCloud,
  updateUserProgressInCloud,
} from './lib/firebaseSync';
import { planAiVideo, type VideoPlan } from './lib/adminApi';
import { formatRecordDuration, useCubeRecorder } from './lib/useCubeRecorder';
import {
  useStudioRecorder,
  type StudioAspect,
  type StudioRecordedAsset,
  type StudioThumbnailAsset,
} from './lib/useStudioRecorder';
import {
  loadFavoriteAlgs,
  loadGuideDone,
  loadLearnedAlgs,
  loadPrefs,
  loadSolves,
  saveFavoriteAlgs,
  saveGuideDone,
  saveLearnedAlgs,
  savePrefs,
  saveSolves,
} from './lib/storage';

const KEY_TO_MOVE: Record<string, string> = {
  r: 'R',
  l: 'L',
  u: 'U',
  d: 'D',
  f: 'F',
  b: 'B',
  m: 'M',
  e: 'E',
  s: 'S',
  x: 'x',
  y: 'y',
  z: 'z',
};

const CREATOR_FACES = ['U', 'R', 'F', 'D', 'L', 'B'] as const;

function extractFrontColors(stickers: StickerState[]): PaintedColor[] {
  return getFaceGridCoords('F').map((c) => {
    const col = getStickerColorAt(stickers, c.pos, c.normal);
    return col === 'BLANK' ? 'G' : col;
  });
}

function stickersMatchExactly(a: StickerState[], b: StickerState[]): boolean {
  for (const face of CREATOR_FACES) {
    for (const c of getFaceGridCoords(face)) {
      if (getStickerColorAt(a, c.pos, c.normal) !== getStickerColorAt(b, c.pos, c.normal)) {
        return false;
      }
    }
  }
  return true;
}

export default function App() {
  const {
    authReady,
    user,
    emailVerified,
    isAdmin,
    patterns: livePatterns,
    customCategories,
    fingerTricks: liveFingerTricks,
    guideSteps: liveGuideSteps,
    syncError,
    setSyncError,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    resetPassword,
    resendVerificationEmail,
    refreshAuthUser,
    signOutUser,
  } = useFirebase();

  const cubeRef = useRef<CubeCanvasHandle | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>('play');
  const activeTabRef = useRef<AppTab>(activeTab);
  activeTabRef.current = activeTab;
  const [isCubeMaximized, setIsCubeMaximized] = useState(false);
  const [showFullTriggers, setShowFullTriggers] = useState(true);
  const [blastState, setBlastState] = useState({ active: false, placed: 0, total: 26 });
  const [showVideoPreview, setShowVideoPreview] = useState(false);
  const demoTimerRef = useRef<number | null>(null);
  const blastTimerRef = useRef<number | null>(null);
  const popperRef = useRef<PartyPopperHandle | null>(null);

  const getCubeCanvas = useCallback(() => cubeRef.current?.getCanvas() ?? null, []);
  const handlePrepareRecording = useCallback(() => {
    cubeRef.current?.setRecordingMode(true);
  }, []);
  const handleStartRecordingIntro = useCallback(() => {
    cubeRef.current?.playDropIn();
  }, []);
  const handleStartRecordingOutro = useCallback((onComplete: () => void) => {
    cubeRef.current?.playLiftOut(onComplete);
  }, []);
  const handleFinishRecording = useCallback(() => {
    cubeRef.current?.setRecordingMode(false);
    cubeRef.current?.restoreAfterLiftOut();
  }, []);

  const {
    isRecording,
    isFinishing,
    elapsedSec,
    recordedClip,
    errorMsg: recordError,
    toggleRecording,
    stopRecording,
    downloadClip,
    dismissClip,
    dismissError,
  } = useCubeRecorder({
    getCanvas: getCubeCanvas,
    onPrepareRecording: handlePrepareRecording,
    onStartIntro: handleStartRecordingIntro,
    onStartOutro: handleStartRecordingOutro,
    onFinishRecording: handleFinishRecording,
  });

  // Stop recording automatically if admin signs out
  useEffect(() => {
    if (!isAdmin && isRecording) {
      stopRecording(true);
    }
  }, [isAdmin, isRecording, stopRecording]);

  // Admin AI Video Studio state
  const studioRec = useStudioRecorder();
  const [studioStage, setStudioStage] = useState<StudioStage>('input');
  const [studioRunPhase, setStudioRunPhase] = useState<StudioRunPhase>('planning');
  const [studioAspect, setStudioAspect] = useState<StudioAspect>('16:9');
  const [studioIdea, setStudioIdea] = useState('');
  const [studioImagePreview, setStudioImagePreview] = useState<string | null>(null);
  const [studioImageBase64, setStudioImageBase64] = useState<string | undefined>(undefined);
  const [studioImageMime, setStudioImageMime] = useState<string | undefined>(undefined);
  const [studioImageName, setStudioImageName] = useState<string | null>(null);
  const [studioSelectedPattern, setStudioSelectedPattern] = useState<CubePattern | null>(null);
  const [studioError, setStudioError] = useState<string | null>(null);
  const [studioAiProvider, setStudioAiProvider] = useState<'gemini' | 'groq' | null>(null);
  const [studioFallbackUsed, setStudioFallbackUsed] = useState(false);
  const [studioPlan, setStudioPlan] = useState<VideoPlan | null>(null);
  const [studioActiveMoveIdx, setStudioActiveMoveIdx] = useState<number | null>(null);
  const [studioCompletedMoves, setStudioCompletedMoves] = useState(0);
  const [studioVideo, setStudioVideo] = useState<StudioRecordedAsset | null>(null);
  const [studioThumb, setStudioThumb] = useState<StudioThumbnailAsset | null>(null);
  const [studioEditorOpen, setStudioEditorOpen] = useState(false);
  const studioRunIdRef = useRef(0);
  const studioTimerRef = useRef<number | null>(null);
  const studioVideoUrlRef = useRef<string | null>(null);
  const studioRawVideoUrlRef = useRef<string | null>(null);
  const studioThumbUrlRef = useRef<string | null>(null);

  const clearStudioTimer = useCallback(() => {
    if (studioTimerRef.current !== null) {
      window.clearTimeout(studioTimerRef.current);
      studioTimerRef.current = null;
    }
  }, []);

  const revokeStudioAssets = useCallback(() => {
    if (studioVideoUrlRef.current) {
      URL.revokeObjectURL(studioVideoUrlRef.current);
      studioVideoUrlRef.current = null;
    }
    if (studioRawVideoUrlRef.current) {
      if (studioRawVideoUrlRef.current !== studioVideoUrlRef.current) {
        URL.revokeObjectURL(studioRawVideoUrlRef.current);
      }
      studioRawVideoUrlRef.current = null;
    }
    if (studioThumbUrlRef.current) {
      URL.revokeObjectURL(studioThumbUrlRef.current);
      studioThumbUrlRef.current = null;
    }
  }, []);

  const handleCancelStudioRun = useCallback(() => {
    studioRunIdRef.current++;
    clearStudioTimer();
    studioRec.abortStudioRecording();
    cubeRef.current?.clearQueue();
    cubeRef.current?.setRecordingMode(false);
    cubeRef.current?.restoreAfterLiftOut();
    setStudioEditorOpen(false);
    setStudioActiveMoveIdx(null);
    setStudioCompletedMoves(0);
    setStudioStage('input');
    setStudioRunPhase('planning');
  }, [clearStudioTimer, studioRec]);

  // Redirect away immediately if non-admin ever lands on admin-only tabs
  useEffect(() => {
    if (!isAdmin && (activeTab === 'create-video' || activeTab === 'connections')) {
      handleCancelStudioRun();
      activeTabRef.current = 'play';
      setActiveTab('play');
    }
  }, [isAdmin, activeTab, handleCancelStudioRun]);

  useEffect(() => {
    return () => {
      clearStudioTimer();
      revokeStudioAssets();
    };
  }, [clearStudioTimer, revokeStudioAssets]);

  const handleSelectStudioImage = useCallback((file: File | null) => {
    if (!file) {
      setStudioImagePreview(null);
      setStudioImageBase64(undefined);
      setStudioImageMime(undefined);
      setStudioImageName(null);
      return;
    }
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setStudioError('Please upload a PNG, JPG, or WebP pattern image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setStudioError('Image must be smaller than 5 MB.');
      return;
    }
    setStudioError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setStudioImagePreview(reader.result);
        setStudioImageBase64(reader.result);
        setStudioImageMime(file.type);
        setStudioImageName(file.name);
      }
    };
    reader.readAsDataURL(file);
  }, []);

  const handleResetStudio = useCallback(() => {
    studioRunIdRef.current++;
    clearStudioTimer();
    studioRec.abortStudioRecording();
    revokeStudioAssets();
    setStudioEditorOpen(false);
    setStudioVideo(null);
    setStudioThumb(null);
    setStudioPlan(null);
    setStudioAiProvider(null);
    setStudioFallbackUsed(false);
    setStudioActiveMoveIdx(null);
    setStudioCompletedMoves(0);
    setStudioError(null);
    setStudioRunPhase('planning');
    setStudioStage('input');
    cubeRef.current?.clearQueue();
    cubeRef.current?.setRecordingMode(false);
    cubeRef.current?.syncStickers(createSolvedStickers());
  }, [clearStudioTimer, revokeStudioAssets, studioRec]);

  const startStudioProduction = useCallback(
    async (existingPlan?: VideoPlan) => {
      if (!isAdmin) return;
      if (!existingPlan && !studioIdea.trim() && !studioImageBase64 && !studioSelectedPattern) {
        setStudioError('Please paste a content idea, upload a pattern image, or select a pattern.');
        return;
      }

      const runId = ++studioRunIdRef.current;
      clearStudioTimer();
      studioRec.abortStudioRecording();
      revokeStudioAssets();
      setStudioEditorOpen(false);
      setStudioVideo(null);
      setStudioThumb(null);
      setStudioError(null);
      setStudioActiveMoveIdx(null);
      setStudioCompletedMoves(0);
      setStudioStage('running');
      setStudioRunPhase('planning');

      let activePlan: VideoPlan;
      if (existingPlan) {
        activePlan = existingPlan;
      } else {
        try {
          const aiRes = await planAiVideo({
            idea: studioIdea.trim(),
            imageBase64: studioImageBase64,
            imageMimeType: studioImageMime,
            selectedPattern: studioSelectedPattern
              ? {
                  id: studioSelectedPattern.id,
                  name: studioSelectedPattern.name,
                  category: studioSelectedPattern.category,
                  alg: studioSelectedPattern.alg,
                  description: studioSelectedPattern.description,
                }
              : undefined,
          });
          if (runId !== studioRunIdRef.current) return;
          activePlan = aiRes.plan;
          setStudioPlan(activePlan);
          setStudioAiProvider(aiRes.provider);
          setStudioFallbackUsed(aiRes.fallbackUsed);
        } catch (err) {
          if (runId !== studioRunIdRef.current) return;
          setStudioError(
            err instanceof Error ? err.message : 'AI could not plan this video right now.'
          );
          setStudioStage('input');
          return;
        }
      }

      const canvas = cubeRef.current?.getCanvas();
      if (!canvas) {
        setStudioError('3D cube stage is still loading. Please try again in a moment.');
        setStudioStage('input');
        return;
      }

      // Prepare crisp HD 3D cube: start solved so recorded moves build the pattern live.
      cubeRef.current?.clearQueue();
      cubeRef.current?.setRecordingMode(true);
      cubeRef.current?.setCameraPreset('iso');
      cubeRef.current?.syncStickers(createSolvedStickers());

      setStudioRunPhase('intro');
      const recStart = studioRec.startStudioRecording(canvas, studioAspect, {
        phase: 'intro',
        title: activePlan.title,
        hook: activePlan.hook,
        subtitle: activePlan.subtitle,
        badge: activePlan.badge,
        accentColor: activePlan.accentColor,
        moves: activePlan.moves,
        activeIdx: null,
        completedCount: 0,
      });

      if (!recStart.ok) {
        cubeRef.current?.setRecordingMode(false);
        setStudioError(recStart.error);
        setStudioStage('input');
        return;
      }

      let introFinished = false;
      const runMovesAfterIntro = () => {
        if (introFinished || runId !== studioRunIdRef.current) return;
        introFinished = true;
        clearStudioTimer();

        setStudioRunPhase('performing');
        studioRec.updateOverlay({
          phase: 'performing',
          activeIdx: null,
          completedCount: 0,
        });

        const performStep = (idx: number) => {
          if (runId !== studioRunIdRef.current) return;
          if (idx >= activePlan.moves.length) {
            // Showcase the completed pattern cleanly for ~2.4s, then start outro immediately
            setStudioRunPhase('thumbnail');

            window.setTimeout(() => {
              if (runId !== studioRunIdRef.current) return;
              void studioRec
                .generateStudioThumbnail(canvas, {
                  title: activePlan.title,
                  hook: activePlan.hook,
                  badge: activePlan.badge,
                  moveCount: activePlan.moves.length,
                  accentColor: activePlan.accentColor,
                  aspect: studioAspect,
                })
                .then((thumbAsset) => {
                  if (runId !== studioRunIdRef.current) {
                    if (thumbAsset) URL.revokeObjectURL(thumbAsset.url);
                    return;
                  }
                  if (thumbAsset) {
                    studioThumbUrlRef.current = thumbAsset.url;
                    setStudioThumb(thumbAsset);
                  }
                });
            }, 350);

            studioTimerRef.current = window.setTimeout(() => {
              studioTimerRef.current = null;
              if (runId !== studioRunIdRef.current) return;

              setStudioRunPhase('outro');
              studioRec.updateOverlay({
                phase: 'outro',
                activeIdx: null,
                completedCount: activePlan.moves.length,
              });

              let outroSettled = false;
              const sealRecording = () => {
                if (outroSettled || runId !== studioRunIdRef.current) return;
                outroSettled = true;
                clearStudioTimer();
                void studioRec.stopStudioRecording().then((asset) => {
                  cubeRef.current?.setRecordingMode(false);
                  cubeRef.current?.restoreAfterLiftOut();
                  if (runId !== studioRunIdRef.current) {
                    if (asset) {
                      URL.revokeObjectURL(asset.url);
                      if (asset.rawUrl && asset.rawUrl !== asset.url) {
                        URL.revokeObjectURL(asset.rawUrl);
                      }
                    }
                    return;
                  }
                  if (!asset) {
                    setStudioError('Recorded clip was empty. Please try again.');
                    setStudioStage('input');
                    return;
                  }
                  studioVideoUrlRef.current = asset.url;
                  studioRawVideoUrlRef.current = asset.rawUrl ?? null;
                  setStudioVideo(asset);
                  setStudioActiveMoveIdx(null);
                  setStudioStage('review');
                });
              };

              studioTimerRef.current = window.setTimeout(sealRecording, 9500);
              cubeRef.current?.playLiftOut(sealRecording);
            }, 2400);
            return;
          }

          cubeRef.current?.enqueueMove(activePlan.moves[idx], {
            speedMult: 0.78,
            onStart: () => {
              if (runId !== studioRunIdRef.current) return;
              setStudioActiveMoveIdx(idx);
              studioRec.updateOverlay({
                phase: 'performing',
                activeIdx: idx,
                completedCount: idx,
              });
            },
            onComplete: () => {
              if (runId !== studioRunIdRef.current) return;
              const nextDone = idx + 1;
              setStudioCompletedMoves(nextDone);
              setStudioActiveMoveIdx(null);
              studioRec.updateOverlay({
                phase: 'performing',
                activeIdx: null,
                completedCount: nextDone,
              });
              studioTimerRef.current = window.setTimeout(() => {
                studioTimerRef.current = null;
                performStep(nextDone);
              }, 170);
            },
          });
        };

        studioTimerRef.current = window.setTimeout(() => {
          studioTimerRef.current = null;
          performStep(0);
        }, 280);
      };

      // Safety fallback in case drop-in animation callback is interrupted
      studioTimerRef.current = window.setTimeout(runMovesAfterIntro, 4500);
      cubeRef.current?.playDropIn(runMovesAfterIntro);
    },
    [
      clearStudioTimer,
      isAdmin,
      revokeStudioAssets,
      studioAspect,
      studioIdea,
      studioImageBase64,
      studioImageMime,
      studioSelectedPattern,
      studioRec,
    ]
  );

  // Admin Pattern Creator wizard state
  const [isCreatingPattern, setIsCreatingPattern] = useState(false);
  const isCreatingPatternRef = useRef(false);
  isCreatingPatternRef.current = isCreatingPattern;
  const [creatorStep, setCreatorStep] = useState<CreatorStep>(1);
  const [creatorStickers, setCreatorStickers] = useState<StickerState[]>(() => createSolvedStickers());
  const creatorStickersRef = useRef<StickerState[]>(creatorStickers);
  useEffect(() => {
    creatorStickersRef.current = creatorStickers;
  }, [creatorStickers]);
  const [creatorHistory, setCreatorHistory] = useState<StickerState[][]>([]);
  const [creatorPaintMode, setCreatorPaintMode] = useState(true);
  const [creatorColor, setCreatorColor] = useState<PaintedColor>('R');
  const [creatorGenerating, setCreatorGenerating] = useState(false);
  const [creatorGenError, setCreatorGenError] = useState<string | null>(null);
  const [creatorMoves, setCreatorMoves] = useState<string[]>([]);
  const [creatorDurationMs, setCreatorDurationMs] = useState(0);
  const [creatorPreviewIdx, setCreatorPreviewIdx] = useState(0);
  const [creatorPreviewActiveIdx, setCreatorPreviewActiveIdx] = useState<number | null>(null);
  const [creatorPreviewPlaying, setCreatorPreviewPlaying] = useState(false);
  const creatorPreviewPlayingRef = useRef(false);
  creatorPreviewPlayingRef.current = creatorPreviewPlaying;
  const creatorPreviewStepRef = useRef(0);
  const creatorPreviewRunIdRef = useRef(0);
  const creatorPreviewTimerRef = useRef<number | null>(null);
  const [creatorSaving, setCreatorSaving] = useState(false);
  const [creatorSaveError, setCreatorSaveError] = useState<string | null>(null);

  const clearCreatorPreviewTimer = useCallback(() => {
    if (creatorPreviewTimerRef.current !== null) {
      window.clearTimeout(creatorPreviewTimerRef.current);
      creatorPreviewTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearCreatorPreviewTimer(), [clearCreatorPreviewTimer]);

  // Exit creator mode if admin signs out
  useEffect(() => {
    if (!isAdmin && isCreatingPattern) {
      creatorPreviewRunIdRef.current++;
      clearCreatorPreviewTimer();
      setCreatorPreviewPlaying(false);
      setIsCreatingPattern(false);
    }
  }, [isAdmin, isCreatingPattern, clearCreatorPreviewTimer]);

  // Studio display preferences persisted in localStorage
  const [prefs, setPrefs] = useState(() => loadPrefs());

  // Sync audio flag
  useEffect(() => {
    cubeAudio.enabled = prefs.sound;
    savePrefs(prefs);
  }, [prefs]);

  // Pre-warm Kociemba pruning tables silently after initial drop-in settles
  useEffect(() => {
    const id = window.setTimeout(() => {
      warmUpSolver();
    }, 700);
    return () => window.clearTimeout(id);
  }, []);

  // Core logical cube state for Play / Practice / Guide / Finger Tricks
  const [stickers, setStickers] = useState<StickerState[]>(() => createSolvedStickers());
  const stickersRef = useRef<StickerState[]>(stickers);
  useEffect(() => {
    stickersRef.current = stickers;
  }, [stickers]);

  // Separate blank off-white state for Solver (48 BLANK stickers + 6 colored logo centers)
  const [solverStickers, setSolverStickers] = useState<StickerState[]>(() =>
    createBlankSolverStickers()
  );
  const solverStickersRef = useRef<StickerState[]>(solverStickers);
  useEffect(() => {
    solverStickersRef.current = solverStickers;
  }, [solverStickers]);

  const [history, setHistory] = useState<string[]>([]);
  const [scrambleText, setScrambleText] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  // Play mode virtual timer (manual Start/Stop — never auto-started by Scramble)
  const [playElapsedMs, setPlayElapsedMs] = useState(0);
  const [playTimerRunning, setPlayTimerRunning] = useState(false);
  const playStartRef = useRef<number | null>(null);
  const playTimerRunningRef = useRef(false);
  useEffect(() => {
    playTimerRunningRef.current = playTimerRunning;
  }, [playTimerRunning]);

  // Solver mode state
  const [paintMode, setPaintMode] = useState(true);
  const [activePaintColor, setActivePaintColor] = useState<CubeColor>('Y');
  const [solveResult, setSolveResult] = useState<SolveResult | null>(null);
  const [solveStartStickers, setSolveStartStickers] = useState<StickerState[] | null>(null);
  const [solveMoveIdx, setSolveMoveIdx] = useState(0);
  const [solvePerformingIdx, setSolvePerformingIdx] = useState<number | null>(null);
  const [solveSpeed, setSolveSpeed] = useState(0.5);
  const [solvePlaying, setSolvePlaying] = useState(false);
  const [solverBusy, setSolverBusy] = useState(false);
  const solvePlayingRef = useRef(false);
  const solveResultRef = useRef<SolveResult | null>(null);
  const solveMoveIdxRef = useRef(0);
  const solveQueuedStepIdxRef = useRef(0);
  const solvePerformingIdxRef = useRef<number | null>(null);
  const solveSpeedRef = useRef(0.5);
  const solveReqIdRef = useRef(0);

  useEffect(() => {
    solvePlayingRef.current = solvePlaying;
  }, [solvePlaying]);
  useEffect(() => {
    solveResultRef.current = solveResult;
  }, [solveResult]);
  useEffect(() => {
    solveMoveIdxRef.current = solveMoveIdx;
    if (solvePerformingIdxRef.current === null && !solvePlayingRef.current) {
      solveQueuedStepIdxRef.current = solveMoveIdx;
    }
  }, [solveMoveIdx]);
  useEffect(() => {
    solvePerformingIdxRef.current = solvePerformingIdx;
  }, [solvePerformingIdx]);
  useEffect(() => {
    solveSpeedRef.current = solveSpeed;
  }, [solveSpeed]);

  // Practice / Alg Library / Guide / Stats persistent records
  const [solves, setSolves] = useState<SolveRecord[]>(() => loadSolves());
  const [learnedIds, setLearnedIds] = useState<string[]>(() => loadLearnedAlgs());
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => loadFavoriteAlgs());
  const [guideDone, setGuideDone] = useState<number[]>(() => loadGuideDone());
  const [guideIdx, setGuideIdx] = useState(0);
  const [practiceCase, setPracticeCase] = useState<AlgCase>(
    () => PLL_CASES.find((c) => c.id === 'PLL-T') ?? PLL_CASES[0]
  );
  const [selectedPattern, setSelectedPattern] = useState<CubePattern | null>(null);
  const [patternStepIdx, setPatternStepIdx] = useState(0);
  const [patternPerformingIdx, setPatternPerformingIdx] = useState<number | null>(null);
  const [patternSpeed, setPatternSpeed] = useState(0.5);
  const [patternPlaying, setPatternPlaying] = useState(false);
  const [patternShowingFinal, setPatternShowingFinal] = useState(true);
  const selectedPatternRef = useRef<CubePattern | null>(null);
  const patternStepIdxRef = useRef(0);
  const patternPerformingIdxRef = useRef<number | null>(null);
  const patternSpeedRef = useRef(0.5);
  const patternPlayingRef = useRef(false);
  const patternShowingFinalRef = useRef(true);
  const patternQueuedStepIdxRef = useRef(0);
  const patternRunIdRef = useRef(0);
  const patternTimerRef = useRef<number | null>(null);
  useEffect(() => {
    selectedPatternRef.current = selectedPattern;
  }, [selectedPattern]);
  useEffect(() => {
    patternStepIdxRef.current = patternStepIdx;
  }, [patternStepIdx]);
  useEffect(() => {
    patternPerformingIdxRef.current = patternPerformingIdx;
  }, [patternPerformingIdx]);
  useEffect(() => {
    patternSpeedRef.current = patternSpeed;
  }, [patternSpeed]);
  useEffect(() => {
    patternPlayingRef.current = patternPlaying;
  }, [patternPlaying]);
  useEffect(() => {
    patternShowingFinalRef.current = patternShowingFinal;
  }, [patternShowingFinal]);
  useEffect(() => {
    return () => {
      if (patternTimerRef.current !== null) {
        window.clearTimeout(patternTimerRef.current);
      }
      if (demoTimerRef.current !== null) {
        window.clearTimeout(demoTimerRef.current);
      }
      if (blastTimerRef.current !== null) {
        window.clearTimeout(blastTimerRef.current);
      }
    };
  }, []);

  const handleTriggerBlast = useCallback(() => {
    if (blastTimerRef.current !== null) {
      window.clearTimeout(blastTimerRef.current);
      blastTimerRef.current = null;
    }
    setIsCubeMaximized(true);
    cubeAudio.playBlast();
    blastTimerRef.current = window.setTimeout(() => {
      blastTimerRef.current = null;
      cubeRef.current?.triggerBlast();
    }, 70);
  }, []);

  // Finger tricks state
  const [activeTrickLessonId, setActiveTrickLessonId] = useState(
    () => liveFingerTricks[0]?.id ?? 'u-flick'
  );
  const [trickStepIdx, setTrickStepIdx] = useState(0);

  // Refs for one-time cloud bootstrap on sign-in
  const solvesRef = useRef(solves);
  const learnedIdsRef = useRef(learnedIds);
  const favoriteIdsRef = useRef(favoriteIds);
  const guideDoneRef = useRef(guideDone);
  const prefsRef = useRef(prefs);
  const cloudReadyUidRef = useRef<string | null>(null);
  useEffect(() => { solvesRef.current = solves; }, [solves]);
  useEffect(() => { learnedIdsRef.current = learnedIds; }, [learnedIds]);
  useEffect(() => { favoriteIdsRef.current = favoriteIds; }, [favoriteIds]);
  useEffect(() => { guideDoneRef.current = guideDone; }, [guideDone]);
  useEffect(() => { prefsRef.current = prefs; }, [prefs]);

  // Persist user progress locally
  useEffect(() => saveSolves(solves), [solves]);
  useEffect(() => saveLearnedAlgs(learnedIds), [learnedIds]);
  useEffect(() => saveFavoriteAlgs(favoriteIds), [favoriteIds]);
  useEffect(() => saveGuideDone(guideDone), [guideDone]);

  // Realtime per-user Firestore cloud sync (gated on authReady + verified authenticated uid)
  const signedInUid = user?.uid ?? null;
  useEffect(() => {
    if (!authReady || !signedInUid || !emailVerified) {
      cloudReadyUidRef.current = null;
      return;
    }
    let active = true;
    let unsub: (() => void) | null = null;

    (async () => {
      try {
        const created = await ensureUserDoc(signedInUid, {
          learnedIds: learnedIdsRef.current,
          favoriteIds: favoriteIdsRef.current,
          guideDone: guideDoneRef.current,
          prefs: prefsRef.current,
        });
        if (!active) return;

        // If brand-new cloud profile has local solves, migrate them once into subcollection
        if (created && solvesRef.current.length > 0) {
          const toSeed = solvesRef.current.slice(0, 50);
          for (const s of toSeed) {
            await addSolveToCloud(signedInUid, s);
          }
        }
        if (!active) return;

        cloudReadyUidRef.current = signedInUid;
        unsub = subscribeUserCloud(signedInUid, {
          onProgress: (docData) => {
            setLearnedIds(docData.learnedIds);
            setFavoriteIds(docData.favoriteIds);
            setGuideDone(docData.guideDone);
            setPrefs(docData.prefs);
          },
          onSolves: (cloudSolves) => {
            setSolves(cloudSolves);
          },
          onError: (msg) => {
            setSyncError(msg);
          },
        });
      } catch (err) {
        if (active) {
          const msg = err instanceof Error ? err.message : 'Cloud sync error.';
          if (!msg.toLowerCase().includes('offline') && !msg.toLowerCase().includes('unavailable')) {
            setSyncError(msg);
          }
        }
      }
    })();

    return () => {
      active = false;
      cloudReadyUidRef.current = null;
      unsub?.();
    };
  }, [authReady, signedInUid, emailVerified, setSyncError]);

  // Play virtual stopwatch tick
  useEffect(() => {
    if (activeTab !== 'play' || !playTimerRunning) return;
    const id = window.setInterval(() => {
      if (playStartRef.current !== null) {
        setPlayElapsedMs(performance.now() - playStartRef.current);
      }
    }, 50);
    return () => window.clearInterval(id);
  }, [activeTab, playTimerRunning]);

  const applyHardState = useCallback((next: StickerState[], withDropIn = false) => {
    stickersRef.current = next;
    setStickers(next);
    cubeRef.current?.syncStickers(next);
    if (withDropIn) {
      cubeRef.current?.playDropIn();
    }
  }, []);

  // Update only the live 3D display without mutating Play tab's isolated cube state
  const syncDisplayState = useCallback((next: StickerState[], withDropIn = false) => {
    cubeRef.current?.syncStickers(next);
    if (withDropIn) {
      cubeRef.current?.playDropIn();
    }
  }, []);

  const applySolverHardState = useCallback((next: StickerState[], withDropIn = false) => {
    solverStickersRef.current = next;
    setSolverStickers(next);
    cubeRef.current?.syncStickers(next);
    if (withDropIn) {
      cubeRef.current?.playDropIn();
    }
  }, []);

  // Load 3D finger trick guide whenever on Finger Tricks tab
  useEffect(() => {
    if (activeTab === 'finger-tricks') {
      const lesson =
        liveFingerTricks.find((l) => l.id === activeTrickLessonId) ?? liveFingerTricks[0];
      const step = lesson.steps[trickStepIdx] ?? lesson.steps[0];
      cubeRef.current?.setFingerTrickGuide(step);
    } else {
      cubeRef.current?.setFingerTrickGuide(null);
    }
  }, [activeTab, activeTrickLessonId, trickStepIdx, liveFingerTricks]);

  const getPatternStickers = useCallback((pattern: CubePattern): StickerState[] => {
    return applyMovesToStickers(createSolvedStickers(), pattern.alg);
  }, []);

  const clearPatternTimer = useCallback(() => {
    if (patternTimerRef.current !== null) {
      window.clearTimeout(patternTimerRef.current);
      patternTimerRef.current = null;
    }
    if (demoTimerRef.current !== null) {
      window.clearTimeout(demoTimerRef.current);
      demoTimerRef.current = null;
    }
  }, []);

  const getStepStickersAt = useCallback((moves: string[], stepIdx: number): StickerState[] => {
    const clamped = Math.max(0, Math.min(moves.length, stepIdx));
    return clamped === 0
      ? createSolvedStickers()
      : applyMovesToStickers(createSolvedStickers(), moves.slice(0, clamped));
  }, []);

  const handleOpenPattern = useCallback(
    (pattern: CubePattern) => {
      patternRunIdRef.current++;
      clearPatternTimer();
      cubeRef.current?.clearQueue();
      patternQueuedStepIdxRef.current = 0;
      setPatternPlaying(false);
      setPatternPerformingIdx(null);
      setPatternStepIdx(0);
      setPatternShowingFinal(true);
      setSelectedPattern(pattern);
      const next = getPatternStickers(pattern);
      cubeRef.current?.syncStickers(next);
      cubeRef.current?.setCameraPreset('iso');
      cubeRef.current?.playDropIn();
    },
    [clearPatternTimer, getPatternStickers]
  );

  const handlePatternBack = useCallback(() => {
    patternRunIdRef.current++;
    clearPatternTimer();
    cubeRef.current?.clearQueue();
    patternQueuedStepIdxRef.current = 0;
    setPatternPlaying(false);
    setPatternPerformingIdx(null);
    setSelectedPattern(null);
    setIsCubeMaximized(false);
  }, [clearPatternTimer]);

  const handlePatternJumpToStep = useCallback(
    (idx: number) => {
      const pattern = selectedPatternRef.current;
      if (!pattern || !pattern.alg) return;
      const moves = parseAlgorithm(pattern.alg);
      const clamped = Math.max(0, Math.min(moves.length, idx));
      patternRunIdRef.current++;
      clearPatternTimer();
      cubeRef.current?.clearQueue();
      patternQueuedStepIdxRef.current = clamped;
      setPatternPlaying(false);
      setPatternPerformingIdx(null);
      setPatternShowingFinal(false);
      setPatternStepIdx(clamped);
      cubeRef.current?.syncStickers(getStepStickersAt(moves, clamped));
    },
    [clearPatternTimer, getStepStickersAt]
  );

  const handlePatternShowFinal = useCallback(() => {
    const pattern = selectedPatternRef.current;
    if (!pattern) return;
    const moves = pattern.alg ? parseAlgorithm(pattern.alg) : [];
    patternRunIdRef.current++;
    clearPatternTimer();
    cubeRef.current?.clearQueue();
    patternQueuedStepIdxRef.current = moves.length;
    setPatternPlaying(false);
    setPatternPerformingIdx(null);
    setPatternShowingFinal(true);
    setPatternStepIdx(moves.length);
    cubeRef.current?.syncStickers(getPatternStickers(pattern));
  }, [clearPatternTimer, getPatternStickers]);

  // Plays exactly ONE move at a time with a clear pause after every step
  const playPatternStepLoop = useCallback(
    (moves: string[], idx: number, runId: number) => {
      if (runId !== patternRunIdRef.current || !patternPlayingRef.current) return;
      if (idx >= moves.length) {
        setPatternPlaying(false);
        setPatternPerformingIdx(null);
        return;
      }

      const speedMult = patternSpeedRef.current;
      patternQueuedStepIdxRef.current = idx + 1;
      cubeRef.current?.enqueueMove(moves[idx], {
        speedMult,
        onStart: () => {
          if (runId !== patternRunIdRef.current) return;
          setPatternPerformingIdx(idx);
        },
        onComplete: () => {
          if (runId !== patternRunIdRef.current) return;
          setPatternStepIdx(idx + 1);
          setPatternPerformingIdx(null);
          if (idx === moves.length - 1) {
            setPatternPlaying(false);
            cubeAudio.playSolvedChord();
            cubeAudio.playPartyPopper();
            popperRef.current?.trigger();
            cubeRef.current?.triggerConfettiBurst();
            return;
          }
          // Pause cleanly after each completed step so every move is easy to follow
          const pauseMs = Math.round(
            Math.max(420, Math.min(950, 520 / Math.max(0.25, patternSpeedRef.current)))
          );
          clearPatternTimer();
          patternTimerRef.current = window.setTimeout(() => {
            patternTimerRef.current = null;
            playPatternStepLoop(moves, idx + 1, runId);
          }, pauseMs);
        },
      });
    },
    [clearPatternTimer]
  );

  const handlePatternStartPause = useCallback(() => {
    const pattern = selectedPatternRef.current;
    if (!pattern || !pattern.alg) return;
    const moves = parseAlgorithm(pattern.alg);
    if (moves.length === 0) return;

    if (patternPlayingRef.current) {
      // Pause cleanly and snap cube strictly to the last completed step
      const settledIdx = Math.max(0, Math.min(moves.length, patternStepIdxRef.current));
      patternRunIdRef.current++;
      clearPatternTimer();
      setPatternPlaying(false);
      setPatternPerformingIdx(null);
      patternQueuedStepIdxRef.current = settledIdx;
      cubeRef.current?.syncStickers(getStepStickersAt(moves, settledIdx));
      return;
    }

    const fromScratch =
      patternShowingFinalRef.current ||
      patternQueuedStepIdxRef.current === 0 ||
      patternQueuedStepIdxRef.current >= moves.length;

    const startIdx = fromScratch ? 0 : patternQueuedStepIdxRef.current;
    const runId = ++patternRunIdRef.current;
    clearPatternTimer();
    patternQueuedStepIdxRef.current = startIdx;
    setPatternShowingFinal(false);
    setPatternStepIdx(startIdx);
    setPatternPerformingIdx(null);
    // Sync strictly to exact ground-truth state before playing
    cubeRef.current?.syncStickers(getStepStickersAt(moves, startIdx));
    patternPlayingRef.current = true;
    setPatternPlaying(true);

    patternTimerRef.current = window.setTimeout(() => {
      patternTimerRef.current = null;
      playPatternStepLoop(moves, startIdx, runId);
    }, fromScratch ? 120 : 40);
  }, [clearPatternTimer, getStepStickersAt, playPatternStepLoop]);

  const handleChangePatternSpeed = useCallback((nextSpeed: number) => {
    patternSpeedRef.current = nextSpeed;
    setPatternSpeed(nextSpeed);
  }, []);

  const handlePatternStepForward = useCallback(() => {
    const pattern = selectedPatternRef.current;
    if (!pattern || !pattern.alg) return;
    const moves = parseAlgorithm(pattern.alg);
    if (moves.length === 0) return;

    // Cancel any active playback and bump run token so stale callbacks are ignored
    const runId = ++patternRunIdRef.current;
    clearPatternTimer();
    patternPlayingRef.current = false;
    setPatternPlaying(false);

    if (patternShowingFinalRef.current) {
      // Starting from final preview -> reset to solved (0) and step smoothly into move 0
      patternShowingFinalRef.current = false;
      setPatternShowingFinal(false);
      patternQueuedStepIdxRef.current = 1;
      setPatternStepIdx(0);
      setPatternPerformingIdx(null);
      cubeRef.current?.syncStickers(createSolvedStickers());
      patternTimerRef.current = window.setTimeout(() => {
        patternTimerRef.current = null;
        if (runId !== patternRunIdRef.current) return;
        cubeRef.current?.enqueueMove(moves[0], {
          speedMult: patternSpeedRef.current,
          onStart: () => {
            if (runId !== patternRunIdRef.current) return;
            setPatternPerformingIdx(0);
          },
          onComplete: () => {
            if (runId !== patternRunIdRef.current) return;
            setPatternStepIdx(1);
            setPatternPerformingIdx(null);
            if (moves.length === 1) {
              cubeAudio.playSolvedChord();
              cubeAudio.playPartyPopper();
              popperRef.current?.trigger();
              cubeRef.current?.triggerConfettiBurst();
            }
          },
        });
      }, 60);
      return;
    }

    const idx = Math.max(0, patternQueuedStepIdxRef.current);
    if (idx >= moves.length) return;

    // Always snap strictly to ground-truth state at idx so rapid taps or pauses NEVER scramble
    cubeRef.current?.syncStickers(getStepStickersAt(moves, idx));
    patternQueuedStepIdxRef.current = idx + 1;
    setPatternStepIdx(idx);
    setPatternPerformingIdx(null);

    cubeRef.current?.enqueueMove(moves[idx], {
      speedMult: patternSpeedRef.current,
      onStart: () => {
        if (runId !== patternRunIdRef.current) return;
        setPatternPerformingIdx(idx);
      },
      onComplete: () => {
        if (runId !== patternRunIdRef.current) return;
        setPatternStepIdx(idx + 1);
        setPatternPerformingIdx(null);
        if (idx === moves.length - 1) {
          cubeAudio.playSolvedChord();
          cubeAudio.playPartyPopper();
          popperRef.current?.trigger();
          cubeRef.current?.triggerConfettiBurst();
        }
      },
    });
  }, [clearPatternTimer, getStepStickersAt]);

  const handlePatternStepBack = useCallback(() => {
    const pattern = selectedPatternRef.current;
    if (!pattern || !pattern.alg) return;
    const moves = parseAlgorithm(pattern.alg);
    if (moves.length === 0) return;

    const runId = ++patternRunIdRef.current;
    clearPatternTimer();
    patternPlayingRef.current = false;
    setPatternPlaying(false);

    const cur = patternShowingFinalRef.current
      ? moves.length
      : Math.max(0, Math.min(moves.length, patternQueuedStepIdxRef.current));
    if (cur <= 0) return;

    const undoIdx = cur - 1;
    patternShowingFinalRef.current = false;
    setPatternShowingFinal(false);
    // Always snap strictly to exact state at `cur` before inverting moves[undoIdx]
    cubeRef.current?.syncStickers(getStepStickersAt(moves, cur));
    patternQueuedStepIdxRef.current = undoIdx;
    setPatternStepIdx(cur);
    setPatternPerformingIdx(null);

    const inv = invertMove(moves[undoIdx]);
    cubeRef.current?.enqueueMove(inv, {
      speedMult: patternSpeedRef.current,
      onStart: () => {
        if (runId !== patternRunIdRef.current) return;
        setPatternPerformingIdx(undoIdx);
      },
      onComplete: () => {
        if (runId !== patternRunIdRef.current) return;
        setPatternStepIdx(undoIdx);
        setPatternPerformingIdx(null);
      },
    });
  }, [clearPatternTimer, getStepStickersAt]);

  // Prepare 3D cube when switching tabs (always play piece-by-piece drop-in on 3D views)
  const handleSelectTab = useCallback(
    (tab: AppTab) => {
      const prevTab = activeTabRef.current;
      patternRunIdRef.current++;
      creatorPreviewRunIdRef.current++;
      clearPatternTimer();
      clearCreatorPreviewTimer();
      setCreatorPreviewPlaying(false);
      setCreatorPreviewActiveIdx(null);
      setIsCreatingPattern(false);
      setSolvePlaying(false);
      setSolvePerformingIdx(null);
      setSolverStickers(solverStickersRef.current);
      setPatternPlaying(false);
      setPatternPerformingIdx(null);
      patternQueuedStepIdxRef.current = 0;
      cubeRef.current?.clearQueue();
      activeTabRef.current = tab;
      setActiveTab(tab);
      if (tab === 'patterns' || tab === 'algorithms' || tab === 'stats' || tab === 'connections') {
        setIsCubeMaximized(false);
      }
      if (tab !== 'create-video' && studioStage === 'running') {
        handleCancelStudioRun();
      }
      if (tab === 'play') {
        cubeRef.current?.syncStickers(stickersRef.current);
        cubeRef.current?.setCameraPreset('iso');
        cubeRef.current?.playDropIn();
      } else if (tab === 'create-video') {
        cubeRef.current?.syncStickers(createSolvedStickers());
        cubeRef.current?.setCameraPreset('iso');
        cubeRef.current?.playDropIn();
      } else if (tab === 'solver') {
        const shouldResetWhite = prevTab !== 'solver' || isCubeSolved(solverStickersRef.current);
        if (shouldResetWhite) {
          solveReqIdRef.current++;
          setSolverBusy(false);
          setSolveResult(null);
          setSolveStartStickers(null);
          setSolveMoveIdx(0);
          solveQueuedStepIdxRef.current = 0;
          setPaintMode(true);
          const freshBlank = createBlankSolverStickers();
          solverStickersRef.current = freshBlank;
          setSolverStickers(freshBlank);
          cubeRef.current?.syncStickers(freshBlank);
        } else {
          cubeRef.current?.syncStickers(solverStickersRef.current);
        }
        cubeRef.current?.setCameraPreset('iso');
        cubeRef.current?.playDropIn();
      } else if (tab === 'patterns') {
        // Always open Screen 1 full-screen gallery first
        setSelectedPattern(null);
        setPatternStepIdx(0);
        setPatternShowingFinal(true);
      } else if (tab === 'finger-tricks') {
        syncDisplayState(createSolvedStickers(), true);
        cubeRef.current?.setCameraPreset('iso');
      } else if (tab === 'practice') {
        const setup = invertAlgorithm(practiceCase.alg);
        const state = applyMovesToStickers(createSolvedStickers(), setup);
        syncDisplayState(state, true);
        cubeRef.current?.setCameraPreset('iso');
      } else if (tab === 'guide') {
        const step = liveGuideSteps[guideIdx] ?? liveGuideSteps[0];
        const state = step.setupAlg
          ? applyMovesToStickers(createSolvedStickers(), step.setupAlg)
          : createSolvedStickers();
        syncDisplayState(state, true);
        cubeRef.current?.setCameraPreset('iso');
      }
    },
    [
      clearPatternTimer,
      clearCreatorPreviewTimer,
      handleCancelStudioRun,
      studioStage,
      syncDisplayState,
      practiceCase,
      guideIdx,
      liveGuideSteps,
    ]
  );

  // Called whenever a 3D animated turn finishes (either via button, keyboard, or drag!)
  const handleMoveApplied = useCallback(
    (move: string) => {
      if (activeTabRef.current === 'solver') {
        const nextSolver = applyMoveToStickers(solverStickersRef.current, move);
        solverStickersRef.current = nextSolver;
        if (!solvePlayingRef.current) {
          setSolverStickers(nextSolver);
        }
        return;
      }

      // Only Play mode owns and mutates the Play cube stickers & move history
      if (activeTabRef.current !== 'play') {
        return;
      }

      const prevSolved = isCubeSolved(stickersRef.current);
      const next = applyMoveToStickers(stickersRef.current, move);
      stickersRef.current = next;
      setStickers(next);
      setHistory((prev) => [...prev.slice(-120), move]);

      const nowSolved = isCubeSolved(next);
      if (!prevSolved && nowSolved) {
        cubeAudio.playSolvedChord();
        cubeAudio.playPartyPopper();
        popperRef.current?.trigger();
        cubeRef.current?.triggerConfettiBurst();

        if (playTimerRunningRef.current && playStartRef.current !== null) {
          const finalMs = Math.round(performance.now() - playStartRef.current);
          playStartRef.current = null;
          setPlayTimerRunning(false);
          setPlayElapsedMs(finalMs);
          const newSolve: SolveRecord = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            timeMs: Math.max(10, finalMs),
            penalty: 'none',
            scramble: scrambleText || 'Free play solve',
            timestamp: Date.now(),
          };
          setSolves((prev) => [newSolve, ...prev]);
          const uid = cloudReadyUidRef.current;
          if (uid) {
            void addSolveToCloud(uid, newSolve).catch((err) => {
              setSyncError(err instanceof Error ? err.message : 'Failed to save solve.');
            });
          }
        }
      }
    },
    [scrambleText, setSyncError]
  );

  const handleQueueEmpty = useCallback(() => {
    setIsBusy(false);
  }, []);

  const executeMove = useCallback((move: string, speedMult = 1) => {
    cubeRef.current?.enqueueMove(move, { speedMult });
  }, []);

  const handleStartPlayTimer = useCallback(() => {
    playStartRef.current = performance.now() - playElapsedMs;
    setPlayTimerRunning(true);
    cubeAudio.playTimerBeep('start');
  }, [playElapsedMs]);

  const handleStopPlayTimer = useCallback(() => {
    if (playStartRef.current !== null) {
      setPlayElapsedMs(Math.round(performance.now() - playStartRef.current));
    }
    playStartRef.current = null;
    setPlayTimerRunning(false);
    cubeAudio.playTimerBeep('stop');
  }, []);

  const handleResetPlayTimer = useCallback(() => {
    playStartRef.current = null;
    setPlayTimerRunning(false);
    setPlayElapsedMs(0);
  }, []);

  const handleQuickScramble = useCallback(() => {
    if (
      activeTab === 'stats' ||
      activeTab === 'algorithms' ||
      activeTab === 'solver'
    ) {
      setActiveTab('play');
    }
    setSolvePlaying(false);
    setSolveResult(null);
    setSolveStartStickers(null);
    setSolveMoveIdx(0);

    const moves = generateScramble(20);
    setScrambleText(moves.join(' '));
    setHistory([]);
    setPlayElapsedMs(0);
    playStartRef.current = null;
    setPlayTimerRunning(false);

    // Animate a crisp fast scramble directly on the live 3D cube
    const solved = createSolvedStickers();
    applyHardState(solved);
    setIsBusy(true);
    cubeRef.current?.enqueueMoves(moves, { speedMult: 2.2 });
  }, [activeTab, applyHardState]);

  const handleResetCube = useCallback(() => {
    cubeRef.current?.clearQueue();
    setSolvePlaying(false);
    setSolveResult(null);
    setSolveStartStickers(null);
    setSolveMoveIdx(0);
    setHistory([]);
    setScrambleText('');
    setPlayElapsedMs(0);
    playStartRef.current = null;
    setPlayTimerRunning(false);
    setIsBusy(false);
    applyHardState(createSolvedStickers(), true);
  }, [applyHardState]);

  const handleUndo = useCallback(() => {
    if (history.length === 0) return;
    const last = history[history.length - 1];
    const inv = invertMove(last);
    setHistory((prev) => prev.slice(0, -1));
    const next = applyMoveToStickers(stickersRef.current, inv);
    stickersRef.current = next;
    setStickers(next);
    cubeRef.current?.enqueueMove(inv, { silent: true });
  }, [history]);

  const handleAutoSolveFromPlay = useCallback(async () => {
    setIsBusy(true);
    playStartRef.current = null;
    setPlayTimerRunning(false);
    const res = await solveCubeAsync(stickersRef.current);
    if (!res.valid || res.moveCount === 0 || activeTabRef.current !== 'play') {
      setIsBusy(false);
      return;
    }
    cubeRef.current?.enqueueMoves(res.moves, { speedMult: 1.5 });
  }, []);

  // ---- Solver & Pattern Creator Paint Handler ----
  const handlePaintSticker = useCallback(
    (pos: Vec3, normal: Vec3, color?: CubeColor) => {
      // Protect center stickers from accidental recoloring to preserve standard color scheme
      const isCenter = Math.abs(pos.x) + Math.abs(pos.y) + Math.abs(pos.z) === 1;
      if (isCenter) return;

      if (activeTabRef.current === 'patterns' && isCreatingPatternRef.current) {
        const col = (color && color !== 'BLANK' ? color : creatorColor) as PaintedColor;
        const prev = creatorStickersRef.current;
        const currentCol = getStickerColorAt(prev, pos, normal);
        if (currentCol === col) return;
        const next = setStickerColorAt(prev, pos, normal, col);
        setCreatorHistory((h) => [...h.slice(-60), prev]);
        creatorStickersRef.current = next;
        setCreatorStickers(next);
        setCreatorGenError(null);
        cubeRef.current?.syncStickers(next);
        cubeAudio.playTurn(0.5);
        return;
      }

      solveReqIdRef.current++;
      setSolverBusy(false);
      const col = color ?? activePaintColor;
      const next = setStickerColorAt(solverStickersRef.current, pos, normal, col);
      applySolverHardState(next);
      setSolveResult(null);
      setSolveStartStickers(null);
      setSolveMoveIdx(0);
      solveQueuedStepIdxRef.current = 0;
      setSolvePerformingIdx(null);
      setSolvePlaying(false);
      cubeAudio.playTurn(0.5);
    },
    [activePaintColor, applySolverHardState, creatorColor]
  );

  // ---- Admin Pattern Creator Wizard Handlers ----
  const handleStartCreatePattern = useCallback(() => {
    if (!isAdmin) return;
    patternRunIdRef.current++;
    creatorPreviewRunIdRef.current++;
    clearPatternTimer();
    clearCreatorPreviewTimer();
    setSelectedPattern(null);
    setPatternPlaying(false);
    setPatternPerformingIdx(null);
    setIsCubeMaximized(false);
    const fresh = createSolvedStickers();
    creatorStickersRef.current = fresh;
    setCreatorStickers(fresh);
    setCreatorHistory([]);
    setCreatorPaintMode(true);
    setCreatorColor('R');
    setCreatorStep(1);
    setCreatorGenerating(false);
    setCreatorGenError(null);
    setCreatorMoves([]);
    setCreatorDurationMs(0);
    setCreatorPreviewIdx(0);
    creatorPreviewStepRef.current = 0;
    setCreatorPreviewActiveIdx(null);
    setCreatorPreviewPlaying(false);
    setCreatorSaveError(null);
    setIsCreatingPattern(true);
    cubeRef.current?.clearQueue();
    cubeRef.current?.syncStickers(fresh);
    cubeRef.current?.setCameraPreset('iso');
    cubeRef.current?.playDropIn();
  }, [isAdmin, clearPatternTimer, clearCreatorPreviewTimer]);

  const handleCancelCreatePattern = useCallback(() => {
    creatorPreviewRunIdRef.current++;
    clearCreatorPreviewTimer();
    setCreatorPreviewPlaying(false);
    setCreatorPreviewActiveIdx(null);
    setIsCreatingPattern(false);
    setIsCubeMaximized(false);
    cubeRef.current?.clearQueue();
  }, [clearCreatorPreviewTimer]);

  const handleCreatorUndo = useCallback(() => {
    setCreatorHistory((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      creatorStickersRef.current = last;
      setCreatorStickers(last);
      setCreatorGenError(null);
      cubeRef.current?.syncStickers(last);
      return prev.slice(0, -1);
    });
  }, []);

  const handleCreatorResetSolved = useCallback(() => {
    const fresh = createSolvedStickers();
    setCreatorHistory((prev) => [...prev.slice(-60), creatorStickersRef.current]);
    creatorStickersRef.current = fresh;
    setCreatorStickers(fresh);
    setCreatorGenError(null);
    cubeRef.current?.syncStickers(fresh);
  }, []);

  const playCreatorPreviewLoop = useCallback(
    (runId: number, idx: number, moves: string[]) => {
      if (runId !== creatorPreviewRunIdRef.current || !creatorPreviewPlayingRef.current) return;
      if (idx >= moves.length) {
        setCreatorPreviewPlaying(false);
        setCreatorPreviewActiveIdx(null);
        setCreatorPreviewIdx(moves.length);
        creatorPreviewStepRef.current = moves.length;
        cubeAudio.playSolvedChord();
        return;
      }
      creatorPreviewStepRef.current = idx + 1;
      setCreatorPreviewIdx(idx);
      setCreatorPreviewActiveIdx(null);
      cubeRef.current?.syncStickers(applyMovesToStickers(createSolvedStickers(), moves.slice(0, idx)));
      cubeRef.current?.enqueueMove(moves[idx], {
        speedMult: 0.65,
        onStart: () => {
          if (runId !== creatorPreviewRunIdRef.current) return;
          setCreatorPreviewActiveIdx(idx);
        },
        onComplete: () => {
          if (runId !== creatorPreviewRunIdRef.current) return;
          setCreatorPreviewIdx(idx + 1);
          setCreatorPreviewActiveIdx(null);
          if (!creatorPreviewPlayingRef.current) return;
          if (idx === moves.length - 1) {
            setCreatorPreviewPlaying(false);
            cubeAudio.playSolvedChord();
            return;
          }
          creatorPreviewTimerRef.current = window.setTimeout(() => {
            creatorPreviewTimerRef.current = null;
            playCreatorPreviewLoop(runId, idx + 1, moves);
          }, 420);
        },
      });
    },
    []
  );

  const handleCreatorGenerateSteps = useCallback(async () => {
    const snapshot = creatorStickersRef.current;
    if (isCubeSolved(snapshot)) {
      setCreatorGenError('Draw a pattern on the cube first before generating steps.');
      return;
    }
    setCreatorGenError(null);
    setCreatorGenerating(true);
    try {
      const res = await solveCubeAsync(snapshot);
      if (!res.valid) {
        setCreatorGenError(res.error ?? 'This cube state cannot be created with legal moves.');
        setCreatorGenerating(false);
        return;
      }
      // Invert the solve sequence so applying it to a SOLVED cube creates the drawn pattern
      const patternAlg = invertAlgorithm(res.moves);
      const testState = applyMovesToStickers(createSolvedStickers(), patternAlg);
      if (!stickersMatchExactly(testState, snapshot)) {
        setCreatorGenError('Could not verify pattern algorithm. Please check painted stickers.');
        setCreatorGenerating(false);
        return;
      }
      setCreatorMoves(patternAlg);
      setCreatorDurationMs(res.durationMs);
      setCreatorPreviewIdx(patternAlg.length);
      creatorPreviewStepRef.current = patternAlg.length;
      setCreatorPreviewActiveIdx(null);
      setCreatorPreviewPlaying(false);
      setCreatorStep(2);
      cubeRef.current?.clearQueue();
      cubeRef.current?.syncStickers(testState);
    } catch (err) {
      setCreatorGenError(
        err instanceof Error ? err.message : 'Failed to generate steps for this pattern.'
      );
    } finally {
      setCreatorGenerating(false);
    }
  }, []);

  const handleCreatorBackToDraw = useCallback(() => {
    creatorPreviewRunIdRef.current++;
    clearCreatorPreviewTimer();
    setCreatorPreviewPlaying(false);
    setCreatorPreviewActiveIdx(null);
    cubeRef.current?.clearQueue();
    cubeRef.current?.syncStickers(creatorStickersRef.current);
    setCreatorStep(1);
  }, [clearCreatorPreviewTimer]);

  const handleCreatorPreviewResetSolved = useCallback(() => {
    creatorPreviewRunIdRef.current++;
    clearCreatorPreviewTimer();
    setCreatorPreviewPlaying(false);
    setCreatorPreviewActiveIdx(null);
    setCreatorPreviewIdx(0);
    creatorPreviewStepRef.current = 0;
    cubeRef.current?.clearQueue();
    cubeRef.current?.syncStickers(createSolvedStickers());
  }, [clearCreatorPreviewTimer]);

  const handleCreatorPreviewJumpToStep = useCallback(
    (targetIdx: number) => {
      creatorPreviewRunIdRef.current++;
      clearCreatorPreviewTimer();
      setCreatorPreviewPlaying(false);
      setCreatorPreviewActiveIdx(null);
      const clamped = Math.max(0, Math.min(creatorMoves.length, targetIdx));
      setCreatorPreviewIdx(clamped);
      creatorPreviewStepRef.current = clamped;
      cubeRef.current?.clearQueue();
      cubeRef.current?.syncStickers(
        applyMovesToStickers(createSolvedStickers(), creatorMoves.slice(0, clamped))
      );
    },
    [clearCreatorPreviewTimer, creatorMoves]
  );

  const handleCreatorPreviewPlayPause = useCallback(() => {
    if (creatorMoves.length === 0) return;
    if (creatorPreviewPlayingRef.current) {
      creatorPreviewRunIdRef.current++;
      clearCreatorPreviewTimer();
      setCreatorPreviewPlaying(false);
      setCreatorPreviewActiveIdx(null);
      const cur = Math.max(0, Math.min(creatorMoves.length, creatorPreviewStepRef.current));
      setCreatorPreviewIdx(cur);
      cubeRef.current?.clearQueue();
      cubeRef.current?.syncStickers(
        applyMovesToStickers(createSolvedStickers(), creatorMoves.slice(0, cur))
      );
      return;
    }
    const startIdx = creatorPreviewStepRef.current >= creatorMoves.length ? 0 : creatorPreviewStepRef.current;
    const runId = ++creatorPreviewRunIdRef.current;
    clearCreatorPreviewTimer();
    setCreatorPreviewPlaying(true);
    creatorPreviewPlayingRef.current = true;
    cubeRef.current?.clearQueue();
    playCreatorPreviewLoop(runId, startIdx, creatorMoves);
  }, [clearCreatorPreviewTimer, creatorMoves, playCreatorPreviewLoop]);

  const handleCreatorPreviewStepForward = useCallback(() => {
    if (creatorMoves.length === 0) return;
    const runId = ++creatorPreviewRunIdRef.current;
    clearCreatorPreviewTimer();
    setCreatorPreviewPlaying(false);
    const idx = Math.max(0, creatorPreviewStepRef.current);
    if (idx >= creatorMoves.length) return;
    cubeRef.current?.syncStickers(
      applyMovesToStickers(createSolvedStickers(), creatorMoves.slice(0, idx))
    );
    creatorPreviewStepRef.current = idx + 1;
    setCreatorPreviewIdx(idx);
    setCreatorPreviewActiveIdx(null);
    cubeRef.current?.enqueueMove(creatorMoves[idx], {
      speedMult: 0.7,
      onStart: () => {
        if (runId !== creatorPreviewRunIdRef.current) return;
        setCreatorPreviewActiveIdx(idx);
      },
      onComplete: () => {
        if (runId !== creatorPreviewRunIdRef.current) return;
        setCreatorPreviewIdx(idx + 1);
        setCreatorPreviewActiveIdx(null);
      },
    });
  }, [clearCreatorPreviewTimer, creatorMoves]);

  const handleCreatorPreviewStepBack = useCallback(() => {
    if (creatorMoves.length === 0) return;
    const runId = ++creatorPreviewRunIdRef.current;
    clearCreatorPreviewTimer();
    setCreatorPreviewPlaying(false);
    const cur = Math.max(0, Math.min(creatorMoves.length, creatorPreviewStepRef.current));
    if (cur <= 0) return;
    const undoIdx = cur - 1;
    cubeRef.current?.syncStickers(
      applyMovesToStickers(createSolvedStickers(), creatorMoves.slice(0, cur))
    );
    creatorPreviewStepRef.current = undoIdx;
    setCreatorPreviewIdx(cur);
    setCreatorPreviewActiveIdx(null);
    cubeRef.current?.enqueueMove(invertMove(creatorMoves[undoIdx]), {
      speedMult: 0.7,
      onStart: () => {
        if (runId !== creatorPreviewRunIdRef.current) return;
        setCreatorPreviewActiveIdx(undoIdx);
      },
      onComplete: () => {
        if (runId !== creatorPreviewRunIdRef.current) return;
        setCreatorPreviewIdx(undoIdx);
        setCreatorPreviewActiveIdx(null);
      },
    });
  }, [clearCreatorPreviewTimer, creatorMoves]);

  const handleSaveCustomPattern = useCallback(
    async (data: {
      name: string;
      category: string;
      isNewCategory: boolean;
      region?: 'Asia' | 'Europe' | 'Americas' | 'Africa' | 'Oceania';
      description: string;
    }) => {
      if (!user || !isAdmin) {
        setCreatorSaveError('Only the verified admin account can publish patterns.');
        return;
      }
      setCreatorSaveError(null);
      setCreatorSaving(true);
      try {
        const front = extractFrontColors(creatorStickersRef.current);
        const maxOrder = livePatterns.reduce(
          (max, p, idx) => Math.max(max, typeof p.order === 'number' ? p.order : idx),
          livePatterns.length
        );
        const saved = await saveCustomPatternToFirestore({
          adminUid: user.uid,
          name: data.name,
          category: data.category,
          isNewCategory: data.isNewCategory,
          existingCategoryCount: customCategories.length,
          region: data.region,
          front,
          alg: creatorMoves.join(' '),
          description: data.description,
          nextOrder: Math.min(4999, maxOrder + 1),
        });
        creatorPreviewRunIdRef.current++;
        clearCreatorPreviewTimer();
        setCreatorPreviewPlaying(false);
        setIsCreatingPattern(false);
        setCreatorStep(1);
        setSelectedPattern(saved.pattern);
        setPatternStepIdx(0);
        setPatternShowingFinal(true);
        patternShowingFinalRef.current = true;
        cubeRef.current?.clearQueue();
        cubeRef.current?.syncStickers(
          applyMovesToStickers(createSolvedStickers(), creatorMoves)
        );
        cubeRef.current?.playDropIn();
      } catch (err) {
        setCreatorSaveError(
          err instanceof Error ? err.message : 'Failed to publish pattern to database.'
        );
      } finally {
        setCreatorSaving(false);
      }
    },
    [user, isAdmin, livePatterns, customCategories.length, creatorMoves, clearCreatorPreviewTimer]
  );

  const handleDeleteCustomPattern = useCallback(
    async (patternId: string) => {
      if (!isAdmin) return;
      try {
        await deletePatternFromFirestore(patternId);
        setSelectedPattern(null);
        setIsCubeMaximized(false);
      } catch (err) {
        setSyncError(err instanceof Error ? err.message : 'Failed to delete pattern.');
      }
    },
    [isAdmin, setSyncError]
  );

  const handleClearSolver = useCallback(() => {
    solveReqIdRef.current++;
    setSolverBusy(false);
    cubeRef.current?.clearQueue();
    setSolvePlaying(false);
    setSolveResult(null);
    setSolveStartStickers(null);
    setSolveMoveIdx(0);
    solveQueuedStepIdxRef.current = 0;
    setSolvePerformingIdx(null);
    applySolverHardState(createBlankSolverStickers(), true);
  }, [applySolverHardState]);

  const handleRandomSolverScramble = useCallback(() => {
    solveReqIdRef.current++;
    setSolverBusy(false);
    cubeRef.current?.clearQueue();
    const moves = generateScramble(20);
    const next = applyMovesToStickers(createSolvedStickers(), moves);
    applySolverHardState(next);
    setSolveResult(null);
    setSolveStartStickers(null);
    setSolveMoveIdx(0);
    solveQueuedStepIdxRef.current = 0;
    setSolvePerformingIdx(null);
    setSolvePlaying(false);
  }, [applySolverHardState]);

  const handleRunSolver = useCallback(async () => {
    const reqId = ++solveReqIdRef.current;
    const snapshot = solverStickersRef.current;
    cubeRef.current?.clearQueue();
    setSolvePlaying(false);
    setSolvePerformingIdx(null);
    setSolverBusy(true);
    const res = await solveCubeAsync(snapshot);
    if (solveReqIdRef.current !== reqId) return;
    setSolverBusy(false);
    setSolveResult(res);
    setSolveStartStickers(res.valid ? snapshot : null);
    setSolveMoveIdx(0);
    solveQueuedStepIdxRef.current = 0;
    setSolvePlaying(false);
  }, []);

  const stepSolveForward = useCallback(() => {
    const res = solveResultRef.current;
    if (!res || !res.valid || solvePlayingRef.current) return;
    const idx = solveQueuedStepIdxRef.current;
    if (idx >= res.moveCount) return;
    const mv = res.moves[idx];
    solveQueuedStepIdxRef.current = idx + 1;
    cubeRef.current?.enqueueMove(mv, {
      speedMult: solveSpeedRef.current,
      onStart: () => {
        setSolvePerformingIdx(idx);
      },
      onComplete: () => {
        setSolveMoveIdx(idx + 1);
        setSolvePerformingIdx((prev) => (prev === idx ? null : prev));
      },
    });
  }, []);

  const stepSolveBack = useCallback(() => {
    const res = solveResultRef.current;
    if (!res || !res.valid || solvePlayingRef.current) return;
    const idx = solveQueuedStepIdxRef.current;
    if (idx <= 0) return;
    const undoIdx = idx - 1;
    solveQueuedStepIdxRef.current = undoIdx;
    const inv = invertMove(res.moves[undoIdx]);
    cubeRef.current?.enqueueMove(inv, {
      speedMult: solveSpeedRef.current,
      onStart: () => {
        setSolvePerformingIdx(undoIdx);
      },
      onComplete: () => {
        setSolveMoveIdx(undoIdx);
        setSolvePerformingIdx((prev) => (prev === undoIdx ? null : prev));
      },
    });
  }, []);

  const handleSolveJumpToStart = useCallback(() => {
    setSolvePlaying(false);
    setSolvePerformingIdx(null);
    solveQueuedStepIdxRef.current = 0;
    cubeRef.current?.clearQueue();
    if (solveStartStickers) {
      applySolverHardState(solveStartStickers);
      setSolveMoveIdx(0);
    }
  }, [solveStartStickers, applySolverHardState]);

  const enqueueSolveSequenceFrom = useCallback((startIdx: number, speedMult: number) => {
    const res = solveResultRef.current;
    if (!res || !res.valid || startIdx >= res.moveCount) return;
    for (let i = startIdx; i < res.moveCount; i++) {
      const mv = res.moves[i];
      cubeRef.current?.enqueueMove(mv, {
        speedMult,
        onStart: () => {
          setSolvePerformingIdx(i);
        },
        onComplete: () => {
          setSolveMoveIdx(i + 1);
          solveQueuedStepIdxRef.current = i + 1;
          setSolvePerformingIdx((prev) => (prev === i ? null : prev));
          if (i === res.moveCount - 1) {
            setSolvePlaying(false);
            setSolverStickers(solverStickersRef.current);
            cubeAudio.playSolvedChord();
            cubeAudio.playPartyPopper();
            popperRef.current?.trigger();
            cubeRef.current?.triggerConfettiBurst();
          }
        },
      });
    }
  }, []);

  const handleSolvePlayPause = useCallback(() => {
    const res = solveResultRef.current;
    if (!res || !res.valid || res.moveCount === 0) return;
    if (solvePlayingRef.current) {
      setSolvePlaying(false);
      setSolverStickers(solverStickersRef.current);
      cubeRef.current?.clearQueue();
      return;
    }

    const speedMult = solveSpeedRef.current;
    if (
      solvePerformingIdxRef.current === null &&
      solveMoveIdxRef.current >= res.moveCount &&
      solveStartStickers
    ) {
      applySolverHardState(solveStartStickers);
      setSolveMoveIdx(0);
      solveQueuedStepIdxRef.current = 0;
      setSolvePerformingIdx(null);
      setSolvePlaying(true);
      enqueueSolveSequenceFrom(0, speedMult);
      return;
    }

    const startIdx =
      solvePerformingIdxRef.current !== null
        ? solvePerformingIdxRef.current + 1
        : solveMoveIdxRef.current;
    setSolvePlaying(true);
    enqueueSolveSequenceFrom(startIdx, speedMult);
  }, [solveStartStickers, applySolverHardState, enqueueSolveSequenceFrom]);

  const handleChangeSolveSpeed = useCallback(
    (nextSpeed: number) => {
      solveSpeedRef.current = nextSpeed;
      setSolveSpeed(nextSpeed);
      if (solvePlayingRef.current && solveResultRef.current?.valid) {
        cubeRef.current?.clearQueue();
        const nextIdx =
          solvePerformingIdxRef.current !== null
            ? solvePerformingIdxRef.current + 1
            : solveMoveIdxRef.current;
        enqueueSolveSequenceFrom(nextIdx, nextSpeed);
      }
    },
    [enqueueSolveSequenceFrom]
  );

  // ---- Guide Handlers ----
  const handleSelectGuideStep = useCallback(
    (idx: number) => {
      clearPatternTimer();
      cubeRef.current?.clearQueue();
      setGuideIdx(idx);
      const step = liveGuideSteps[idx] ?? liveGuideSteps[0];
      const state = step.setupAlg
        ? applyMovesToStickers(createSolvedStickers(), step.setupAlg)
        : createSolvedStickers();
      syncDisplayState(state);
    },
    [clearPatternTimer, syncDisplayState, liveGuideSteps]
  );

  const handleDemoGuideStep = useCallback(
    (step: GuideStep) => {
      clearPatternTimer();
      cubeRef.current?.clearQueue();
      const state = step.setupAlg
        ? applyMovesToStickers(createSolvedStickers(), step.setupAlg)
        : createSolvedStickers();
      syncDisplayState(state);
      const moves = parseAlgorithm(step.demoAlg);
      demoTimerRef.current = window.setTimeout(() => {
        demoTimerRef.current = null;
        cubeRef.current?.enqueueMoves(moves, { speedMult: 0.78 });
      }, 120);
    },
    [clearPatternTimer, syncDisplayState]
  );

  // ---- Practice / Algorithms Library Handlers ----
  const loadAlgCaseOn3D = useCallback(
    (algCase: AlgCase) => {
      clearPatternTimer();
      cubeRef.current?.clearQueue();
      setPracticeCase(algCase);
      const setup = invertAlgorithm(algCase.alg);
      const state = applyMovesToStickers(createSolvedStickers(), setup);
      syncDisplayState(state);
    },
    [clearPatternTimer, syncDisplayState]
  );

  const handleWatchAlgIn3D = useCallback(
    (algCase: AlgCase) => {
      clearPatternTimer();
      cubeRef.current?.clearQueue();
      activeTabRef.current = 'practice';
      setActiveTab('practice');
      setPracticeCase(algCase);
      const setup = invertAlgorithm(algCase.alg);
      syncDisplayState(applyMovesToStickers(createSolvedStickers(), setup), true);
      cubeRef.current?.setCameraPreset('iso');
      demoTimerRef.current = window.setTimeout(() => {
        demoTimerRef.current = null;
        cubeRef.current?.enqueueMoves(parseAlgorithm(algCase.alg), { speedMult: 0.85 });
      }, 250);
    },
    [clearPatternTimer, syncDisplayState]
  );

  const handleDrillAlgCase = useCallback(
    (algCase: AlgCase) => {
      clearPatternTimer();
      cubeRef.current?.clearQueue();
      activeTabRef.current = 'practice';
      setActiveTab('practice');
      setPracticeCase(algCase);
      const setup = invertAlgorithm(algCase.alg);
      syncDisplayState(applyMovesToStickers(createSolvedStickers(), setup), true);
      cubeRef.current?.setCameraPreset('iso');
    },
    [clearPatternTimer, syncDisplayState]
  );

  // ---- Finger Trick Handlers ----
  const handleSelectTrickLesson = useCallback(
    (lesson: FingerTrickLesson) => {
      clearPatternTimer();
      cubeRef.current?.clearQueue();
      setActiveTrickLessonId(lesson.id);
      setTrickStepIdx(0);
      syncDisplayState(createSolvedStickers());
    },
    [clearPatternTimer, syncDisplayState]
  );

  const handlePerformTrickMove = useCallback((lesson: FingerTrickLesson, sIdx: number) => {
    const step = lesson.steps[sIdx];
    if (!step) return;
    cubeRef.current?.enqueueMove(step.move, { speedMult: 0.82 });
  }, []);

  const handlePlayFullTrick = useCallback(
    (lesson: FingerTrickLesson) => {
      clearPatternTimer();
      cubeRef.current?.clearQueue();
      syncDisplayState(createSolvedStickers());
      lesson.steps.forEach((st, i) => {
        cubeRef.current?.enqueueMove(st.move, {
          speedMult: 0.88,
          onComplete: () => {
            setTrickStepIdx((i + 1) % lesson.steps.length);
          },
        });
      });
    },
    [clearPatternTimer, syncDisplayState]
  );

  // Global keyboard shortcuts (face keys in Play mode)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (e.key === 'Escape' && showVideoPreview) {
        setShowVideoPreview(false);
        return;
      }
      if (e.key === 'Escape' && isCubeMaximized) {
        setIsCubeMaximized(false);
        return;
      }
      if (activeTab === 'play' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const lower = e.key.toLowerCase();
        const base = KEY_TO_MOVE[lower];
        if (base) {
          e.preventDefault();
          const mv = e.shiftKey ? `${base}'` : base;
          executeMove(mv, 1.35);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, executeMove, isCubeMaximized, showVideoPreview]);

  const toggleInList = (
    setter: React.Dispatch<React.SetStateAction<string[]>>,
    field: 'learnedIds' | 'favoriteIds',
    id: string
  ) => {
    setter((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      const uid = cloudReadyUidRef.current;
      if (uid) {
        void updateUserProgressInCloud(uid, { [field]: next }).catch((err) => {
          setSyncError(err instanceof Error ? err.message : 'Failed to sync progress.');
        });
      }
      return next;
    });
  };

  const studioEditorActive = Boolean(studioEditorOpen && isAdmin && studioVideo);

  const show3DStage =
    !studioEditorActive &&
    (activeTab === 'play' ||
      activeTab === 'solver' ||
      (activeTab === 'patterns' && (selectedPattern !== null || isCreatingPattern)) ||
      activeTab === 'practice' ||
      activeTab === 'finger-tricks' ||
      activeTab === 'guide' ||
      (isAdmin && activeTab === 'create-video'));

  useEffect(() => {
    if (!show3DStage && isRecording) {
      stopRecording(true);
    }
  }, [isRecording, show3DStage, stopRecording]);

  const cubeInteractiveMode: 'play' | 'paint' | 'view' =
    (activeTab === 'solver' && paintMode) ||
    (activeTab === 'patterns' && isCreatingPattern && creatorStep === 1 && creatorPaintMode)
      ? 'paint'
      : activeTab === 'play' ||
        activeTab === 'practice' ||
        (activeTab === 'solver' && !paintMode)
      ? 'play'
      : 'view';

  const creatorAvailableCategories = (() => {
    const seen = new Set<string>();
    const out: string[] = [];
    const add = (val: string) => {
      const t = val.trim();
      if (!t || t === 'All') return;
      const k = t.toLowerCase();
      if (seen.has(k)) return;
      seen.add(k);
      out.push(t);
    };
    for (const c of PATTERN_CATEGORIES) add(c);
    for (const c of customCategories) add(c.name);
    for (const p of livePatterns) add(p.category);
    return out;
  })();

  const isSolvedNow = isCubeSolved(stickers);

  return (
    <div className="h-full w-full overflow-hidden flex flex-col bg-[#E7ECF5] text-[#1F2937]">
      <div
        className={
          studioEditorActive
            ? 'hidden'
            : 'h-full w-full overflow-hidden flex flex-col'
        }
      >
      <AppHeader
        onSelectHome={() => handleSelectTab('play')}
        rightSlot={
          <ProfileButton
            user={user}
            authReady={authReady}
            emailVerified={emailVerified}
            solveCount={solves.length}
            learnedCount={learnedIds.length}
            favoriteCount={favoriteIds.length}
            syncError={syncError}
            onClearSyncError={() => setSyncError(null)}
            onSignInWithGoogle={signInWithGoogle}
            onSignInWithEmail={signInWithEmail}
            onSignUpWithEmail={signUpWithEmail}
            onResetPassword={resetPassword}
            onResendVerification={resendVerificationEmail}
            onRefreshUser={refreshAuthUser}
            onSignOut={signOutUser}
          />
        }
      />

      <main className="flex-1 flex flex-col lg:flex-row min-h-0 h-full pt-[56px] pb-[calc(68px+env(safe-area-inset-bottom))] overflow-hidden relative">
          {/* Persistent live 3D Stage — stays mounted without tearing down WebGL */}
          <div
            className={`relative overflow-hidden bg-[#E7ECF5] ${
              !show3DStage
                ? 'hidden'
                : isCubeMaximized
                ? 'block w-full flex-1 h-full max-h-none min-h-0'
                : 'block w-full h-[45%] min-h-[240px] max-h-[400px] shrink-0 lg:h-full lg:max-h-none lg:flex-1 lg:min-w-0'
            }`}
          >
            <CubeCanvas
              ref={cubeRef}
              finish={prefs.finish}
              theme={prefs.theme}
              speed={prefs.speed}
              interactiveMode={cubeInteractiveMode}
              fullPreview={isCubeMaximized}
              paused={!show3DStage}
              initialStickers={
                activeTab === 'solver'
                  ? solverStickers
                  : activeTab === 'patterns' && isCreatingPattern
                  ? creatorStickers
                  : stickers
              }
              onMoveApplied={handleMoveApplied}
              onQueueEmpty={handleQueueEmpty}
              onStickerPicked={handlePaintSticker}
              onBlastStateChange={setBlastState}
              onBlastComplete={() => {
                popperRef.current?.trigger();
              }}
            />

            {/* Top overlay bar: caption / Blast HUD / Back button on left, Cube Video Recorder on right */}
            <div className="absolute top-3 left-3.5 sm:top-4 sm:left-5 right-3.5 sm:right-5 select-none z-10 flex items-start justify-between gap-2 pointer-events-none">
              {blastState.active ? (
                <div className="flex items-center gap-2 flex-wrap pointer-events-none">
                  <div className="clay-card-sm px-3 py-1.5 text-[11px] sm:text-[12px] font-semibold text-[#1F2937] flex items-center gap-2">
                    <span className="font-mono font-bold text-[#D97706] tabular-nums">
                      {blastState.placed}/{blastState.total}
                    </span>
                    <span className="text-[#526179]">Drag floor pieces up to the glowing block</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => cubeRef.current?.rebuildFromBlast()}
                    className="clay-btn-primary pointer-events-auto px-3 py-1.5 text-[11px] sm:text-[12px] font-semibold rounded-2xl cursor-pointer"
                  >
                    Rebuild Cube
                  </button>
                </div>
              ) : activeTab === 'patterns' && isCreatingPattern ? (
                <button
                  type="button"
                  onClick={handleCancelCreatePattern}
                  className="clay-btn pointer-events-auto flex items-center gap-1.5 px-3 py-2 text-[12px] rounded-2xl cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5" strokeWidth={2.5} />
                  <span>Cancel</span>
                </button>
              ) : activeTab === 'patterns' && selectedPattern !== null ? (
                <button
                  type="button"
                  onClick={handlePatternBack}
                  className="clay-btn pointer-events-auto flex items-center gap-1.5 px-3 py-2 text-[12px] rounded-2xl cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5" strokeWidth={2.5} />
                  <span className="hidden sm:inline">All Patterns</span>
                  <span className="sm:hidden">All</span>
                </button>
              ) : null}

              {/* Top-right 3D Cube Video Recorder — Admin Only */}
              {isAdmin && (
                <div className="ml-auto flex flex-col items-end gap-2 shrink-0 pointer-events-none">
                <button
                  type="button"
                  disabled={isFinishing}
                  onClick={() => {
                    if (!isRecording) {
                      setShowVideoPreview(false);
                    }
                    toggleRecording();
                  }}
                  aria-label={
                    isFinishing
                      ? 'Finishing cube outro animation'
                      : isRecording
                      ? 'Stop recording cube video'
                      : 'Record HD cube video'
                  }
                  title={
                    isFinishing
                      ? 'Playing outro animation before saving HD video'
                      : isRecording
                      ? 'Stop recording (plays outro and saves HD video)'
                      : 'Record Full HD cube video with intro & outro'
                  }
                  className={`pointer-events-auto flex items-center justify-center p-2.5 rounded-2xl cursor-pointer disabled:opacity-90 disabled:cursor-wait ${
                    isRecording ? 'clay-btn-danger font-bold' : 'clay-btn'
                  }`}
                >
                  {isFinishing ? (
                    <span className="w-4 h-4 rounded-full bg-white animate-ping shrink-0" />
                  ) : isRecording ? (
                    <div className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-white animate-pulse shrink-0" />
                      <Square className="w-3.5 h-3.5 fill-current shrink-0" />
                    </div>
                  ) : (
                    <div className="relative flex items-center justify-center">
                      <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-[#EF4444] shadow-[0_0_6px_rgba(239,68,68,0.7)] animate-pulse" />
                      <Video className="w-4 h-4 text-[#374151]" strokeWidth={2.3} />
                    </div>
                  )}
                </button>

                {!isRecording && recordedClip && (
                  <div className="clay-card-sm pointer-events-auto flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-[#1F2937]">
                    <span className="font-mono text-[10px] font-bold text-[#B45309] bg-[#FEF3C7] px-1.5 py-0.5 rounded-md">
                      HD
                    </span>
                    <span className="font-mono text-[10px] text-[#526179] px-0.5 tabular-nums">
                      {formatRecordDuration(recordedClip.durationSec)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowVideoPreview(true)}
                      className="clay-btn px-2 py-1 text-[11px] font-semibold rounded-xl inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Play className="w-3 h-3 fill-current text-[#D97706]" />
                      Watch
                    </button>
                    <button
                      type="button"
                      onClick={downloadClip}
                      title="Save recorded cube video"
                      aria-label="Save recorded cube video"
                      className="clay-btn-primary px-2 py-1 text-[11px] font-semibold rounded-xl inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3 h-3" strokeWidth={2.4} />
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowVideoPreview(false);
                        dismissClip();
                      }}
                      title="Dismiss clip"
                      aria-label="Dismiss recorded clip"
                      className="p-1 text-[#64748B] hover:text-[#1F2937] rounded-lg cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {recordError && (
                  <div className="clay-card-sm pointer-events-auto flex items-center gap-2 px-3 py-1.5 text-[11px] font-semibold text-[#B91C1C] max-w-[230px]">
                    <span className="truncate">{recordError}</span>
                    <button
                      type="button"
                      onClick={dismissError}
                      aria-label="Dismiss recorder notice"
                      className="p-0.5 text-[#B91C1C]/70 hover:text-[#B91C1C] cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
                </div>
              )}
            </div>

            {/* Bottom overlay bar: Reload & Blast Game on bottom-left; Full Preview on bottom-right */}
            <div className="absolute bottom-3 left-3.5 right-3.5 sm:bottom-4 sm:left-5 sm:right-5 select-none z-10 flex items-center justify-between pointer-events-none">
              <div className="flex items-center gap-2 pointer-events-none">
                <button
                  type="button"
                  onClick={() => cubeRef.current?.playDropIn()}
                  aria-label="Reload cube animation"
                  title="Replay cube animation"
                  className="clay-btn pointer-events-auto flex items-center justify-center p-2.5 rounded-2xl cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" strokeWidth={2.4} />
                </button>

                <button
                  type="button"
                  onClick={handleTriggerBlast}
                  aria-label="Blast explode cube game"
                  aria-pressed={blastState.active}
                  title="Explode & rebuild game"
                  className={`pointer-events-auto flex items-center justify-center p-2.5 rounded-2xl cursor-pointer ${
                    blastState.active ? 'clay-btn-danger' : 'clay-btn'
                  }`}
                >
                  <Bomb className="w-4 h-4" strokeWidth={2.4} />
                </button>
              </div>

              <div className="flex items-center gap-2 pointer-events-none">
                {isCubeMaximized && (
                  <button
                    type="button"
                    onClick={() => setShowFullTriggers((v) => !v)}
                    aria-label={showFullTriggers ? 'Hide triggers' : 'Show triggers'}
                    aria-pressed={!showFullTriggers}
                    title={showFullTriggers ? 'Hide triggers' : 'Show triggers'}
                    className={`pointer-events-auto flex items-center justify-center p-2.5 rounded-2xl cursor-pointer ${
                      showFullTriggers ? 'clay-btn' : 'clay-btn-primary'
                    }`}
                  >
                    {showFullTriggers ? (
                      <EyeOff className="w-4 h-4" strokeWidth={2.4} />
                    ) : (
                      <Eye className="w-4 h-4" strokeWidth={2.4} />
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setIsCubeMaximized((v) => !v)}
                  aria-label={isCubeMaximized ? 'Minimize cube preview' : 'Full cube preview'}
                  title={isCubeMaximized ? 'Exit full preview' : 'Full preview'}
                  className="clay-btn pointer-events-auto flex items-center justify-center p-2.5 rounded-2xl cursor-pointer"
                >
                  {isCubeMaximized ? (
                    <Minimize2 className="w-4 h-4" strokeWidth={2.4} />
                  ) : (
                    <Maximize2 className="w-4 h-4" strokeWidth={2.4} />
                  )}
                </button>
              </div>
            </div>

            {isCubeMaximized && showFullTriggers && !blastState.active && !isCreatingPattern && (
              <FullPreviewOverlay
                activeTab={activeTab}
                isBusy={isBusy}
                onMove={(m) => executeMove(m)}
                solverStickers={solverStickers}
                paintMode={paintMode}
                onTogglePaintMode={setPaintMode}
                activePaintColor={activePaintColor}
                onSelectColor={setActivePaintColor}
                onRandomSolverScramble={handleRandomSolverScramble}
                onClearSolver={handleClearSolver}
                onSolve={handleRunSolver}
                solverBusy={solverBusy}
                solveResult={solveResult}
                solveMoveIdx={solveMoveIdx}
                solveActiveIdx={solvePerformingIdx}
                solveSpeed={solveSpeed}
                onChangeSolveSpeed={handleChangeSolveSpeed}
                solvePlaying={solvePlaying}
                onSolvePlayPause={handleSolvePlayPause}
                onSolveStepBack={stepSolveBack}
                onSolveStepForward={stepSolveForward}
                onSolveJumpToStart={handleSolveJumpToStart}
                selectedPattern={selectedPattern}
                patternStepIdx={patternStepIdx}
                patternActiveIdx={patternPerformingIdx}
                patternSpeed={patternSpeed}
                onChangePatternSpeed={handleChangePatternSpeed}
                patternPlaying={patternPlaying}
                patternShowingFinal={patternShowingFinal}
                onPatternStartPause={handlePatternStartPause}
                onPatternStepBack={handlePatternStepBack}
                onPatternStepForward={handlePatternStepForward}
                onPatternShowFinal={handlePatternShowFinal}
                onPatternReplay={() => {
                  if (selectedPattern) handleOpenPattern(selectedPattern);
                }}
                onPatternJumpToStep={handlePatternJumpToStep}
                practiceCase={practiceCase}
                learnedIds={learnedIds}
                favoriteIds={favoriteIds}
                onToggleLearned={(id) => toggleInList(setLearnedIds, 'learnedIds', id)}
                onToggleFavorite={(id) => toggleInList(setFavoriteIds, 'favoriteIds', id)}
                onPracticeReset={() => loadAlgCaseOn3D(practiceCase)}
                onPracticePlay={() => {
                  clearPatternTimer();
                  cubeRef.current?.clearQueue();
                  const setup = invertAlgorithm(practiceCase.alg);
                  syncDisplayState(applyMovesToStickers(createSolvedStickers(), setup));
                  demoTimerRef.current = window.setTimeout(() => {
                    demoTimerRef.current = null;
                    cubeRef.current?.enqueueMoves(parseAlgorithm(practiceCase.alg), {
                      speedMult: 0.85,
                    });
                  }, 150);
                }}
                fingerTricks={liveFingerTricks}
                activeTrickLessonId={activeTrickLessonId}
                trickStepIdx={trickStepIdx}
                onSelectTrickLesson={handleSelectTrickLesson}
                onTrickStepChange={setTrickStepIdx}
                onPerformTrickMove={handlePerformTrickMove}
                onPlayFullTrick={handlePlayFullTrick}
                guideSteps={liveGuideSteps}
                guideIdx={guideIdx}
                guideDone={guideDone}
                onSelectGuideStep={handleSelectGuideStep}
                onDemoGuideStep={handleDemoGuideStep}
                onResetGuideStep={(step) => {
                  clearPatternTimer();
                  cubeRef.current?.clearQueue();
                  const state = step.setupAlg
                    ? applyMovesToStickers(createSolvedStickers(), step.setupAlg)
                    : createSolvedStickers();
                  syncDisplayState(state);
                }}
                onToggleGuideDone={(stepNum) =>
                  setGuideDone((prev) => {
                    const next = prev.includes(stepNum)
                      ? prev.filter((x) => x !== stepNum)
                      : [...prev, stepNum];
                    const uid = cloudReadyUidRef.current;
                    if (uid) {
                      void updateUserProgressInCloud(uid, { guideDone: next }).catch((err) => {
                        setSyncError(err instanceof Error ? err.message : 'Failed to sync guide.');
                      });
                    }
                    return next;
                  })
                }
              />
            )}
          </div>

          {/* Right Sidebars (Desktop) / Bottom Sheets (Mobile) for 3D Stage Tabs */}
          {!isCubeMaximized && activeTab === 'play' && (
            <PlayPanel
              moveCount={history.length}
              solved={isSolvedNow}
              elapsedMs={playElapsedMs}
              timerRunning={playTimerRunning}
              onStartTimer={handleStartPlayTimer}
              onStopTimer={handleStopPlayTimer}
              onResetTimer={handleResetPlayTimer}
              history={history}
              scrambleText={scrambleText}
              onMove={(m) => executeMove(m)}
              onUndo={handleUndo}
              onScramble={handleQuickScramble}
              onReset={handleResetCube}
              onAutoSolve={handleAutoSolveFromPlay}
              isBusy={isBusy}
            />
          )}

          {activeTab === 'patterns' && selectedPattern === null && !isCreatingPattern && (
            <PatternsGallery
              onOpenPattern={handleOpenPattern}
              onCreatePattern={handleStartCreatePattern}
            />
          )}

          {!isCubeMaximized && activeTab === 'patterns' && isCreatingPattern && (
            <PatternCreatorPanel
              step={creatorStep}
              stickers={creatorStickers}
              frontPreview={extractFrontColors(creatorStickers)}
              paintMode={creatorPaintMode}
              onTogglePaintMode={setCreatorPaintMode}
              activeColor={creatorColor}
              onSelectColor={setCreatorColor}
              canUndo={creatorHistory.length > 0}
              onUndo={handleCreatorUndo}
              onResetSolved={handleCreatorResetSolved}
              generating={creatorGenerating}
              generateError={creatorGenError}
              generatedMoves={creatorMoves}
              generatedDurationMs={creatorDurationMs}
              previewStepIdx={creatorPreviewIdx}
              previewActiveIdx={creatorPreviewActiveIdx}
              previewPlaying={creatorPreviewPlaying}
              onPreviewPlayPause={handleCreatorPreviewPlayPause}
              onPreviewStepBack={handleCreatorPreviewStepBack}
              onPreviewStepForward={handleCreatorPreviewStepForward}
              onPreviewJumpToStep={handleCreatorPreviewJumpToStep}
              onPreviewResetSolved={handleCreatorPreviewResetSolved}
              onNextFromDraw={handleCreatorGenerateSteps}
              onBackToDraw={handleCreatorBackToDraw}
              onNextFromSteps={() => {
                creatorPreviewRunIdRef.current++;
                clearCreatorPreviewTimer();
                setCreatorPreviewPlaying(false);
                setCreatorSaveError(null);
                setCreatorStep(3);
              }}
              onBackToSteps={() => {
                setCreatorSaveError(null);
                setCreatorStep(2);
              }}
              onCancel={handleCancelCreatePattern}
              availableCategories={creatorAvailableCategories}
              onSavePattern={handleSaveCustomPattern}
              saving={creatorSaving}
              saveError={creatorSaveError}
            />
          )}

          {!isCubeMaximized && activeTab === 'patterns' && selectedPattern !== null && !isCreatingPattern && (
            <PatternPlayerPanel
              pattern={selectedPattern}
              stepIdx={patternStepIdx}
              activeMoveIdx={patternPerformingIdx}
              patternSpeed={patternSpeed}
              onChangePatternSpeed={handleChangePatternSpeed}
              isPlaying={patternPlaying}
              isShowingFinalPreview={patternShowingFinal}
              onBack={handlePatternBack}
              onStartPause={handlePatternStartPause}
              onStepForward={handlePatternStepForward}
              onStepBack={handlePatternStepBack}
              onJumpToStep={handlePatternJumpToStep}
              onShowFinal={handlePatternShowFinal}
              canDelete={isAdmin && Boolean(selectedPattern.isCustom)}
              onDeletePattern={handleDeleteCustomPattern}
            />
          )}

        {!isCubeMaximized && activeTab === 'solver' && (
          <SolverPanel
            stickers={solverStickers}
            paintMode={paintMode}
            onTogglePaintMode={setPaintMode}
            activeColor={activePaintColor}
            onSelectColor={setActivePaintColor}
            onRandomScramble={handleRandomSolverScramble}
            onResetSolved={handleClearSolver}
            onSolve={handleRunSolver}
            isSolving={solverBusy}
            solveResult={solveResult}
            currentMoveIdx={solveMoveIdx}
            activeMoveIdx={solvePerformingIdx}
            solveSpeed={solveSpeed}
            onChangeSolveSpeed={handleChangeSolveSpeed}
            isPlaying={solvePlaying}
            onPlayPause={handleSolvePlayPause}
            onStepForward={stepSolveForward}
            onStepBack={stepSolveBack}
            onJumpToStart={handleSolveJumpToStart}
          />
        )}

        {!isCubeMaximized && activeTab === 'practice' && (
          <PracticePanel
            learnedIds={learnedIds}
            favoriteIds={favoriteIds}
            onToggleLearned={(id) => toggleInList(setLearnedIds, 'learnedIds', id)}
            onToggleFavorite={(id) => toggleInList(setFavoriteIds, 'favoriteIds', id)}
            activeCase={practiceCase}
            onLoadCase={loadAlgCaseOn3D}
            onAnimateSolution={(c) => {
              clearPatternTimer();
              cubeRef.current?.clearQueue();
              const setup = invertAlgorithm(c.alg);
              syncDisplayState(applyMovesToStickers(createSolvedStickers(), setup));
              demoTimerRef.current = window.setTimeout(() => {
                demoTimerRef.current = null;
                cubeRef.current?.enqueueMoves(parseAlgorithm(c.alg), { speedMult: 0.85 });
              }, 150);
            }}
            onResetCase={loadAlgCaseOn3D}
          />
        )}

        {!isCubeMaximized && activeTab === 'finger-tricks' && (
          <FingerTricksPanel
            activeLessonId={activeTrickLessonId}
            onSelectLesson={handleSelectTrickLesson}
            stepIdx={trickStepIdx}
            onStepChange={setTrickStepIdx}
            onPerformMove={handlePerformTrickMove}
            onPlayFullSequence={handlePlayFullTrick}
          />
        )}

        {!isCubeMaximized && activeTab === 'guide' && (
          <GuidePanel
            activeStepIdx={guideIdx}
            onSelectStep={handleSelectGuideStep}
            completedSteps={guideDone}
            onToggleComplete={(stepNum) =>
              setGuideDone((prev) => {
                const next = prev.includes(stepNum)
                  ? prev.filter((x) => x !== stepNum)
                  : [...prev, stepNum];
                const uid = cloudReadyUidRef.current;
                if (uid) {
                  void updateUserProgressInCloud(uid, { guideDone: next }).catch((err) => {
                    setSyncError(err instanceof Error ? err.message : 'Failed to sync guide.');
                  });
                }
                return next;
              })
            }
            onDemoStep={handleDemoGuideStep}
            onResetDemo={(step) => {
              clearPatternTimer();
              cubeRef.current?.clearQueue();
              const state = step.setupAlg
                ? applyMovesToStickers(createSolvedStickers(), step.setupAlg)
                : createSolvedStickers();
              syncDisplayState(state);
            }}
          />
        )}

        {/* Dedicated Full-Screen Workspace Tabs */}
        {activeTab === 'algorithms' && (
          <AlgorithmsView
            learnedIds={learnedIds}
            favoriteIds={favoriteIds}
            onToggleLearned={(id) => toggleInList(setLearnedIds, 'learnedIds', id)}
            onToggleFavorite={(id) => toggleInList(setFavoriteIds, 'favoriteIds', id)}
            onWatchIn3D={handleWatchAlgIn3D}
            onPracticeCase={handleDrillAlgCase}
          />
        )}

        {activeTab === 'stats' && !isAdmin && (
          <StatsView
            solves={solves}
            learnedIds={learnedIds}
            onDeleteSolve={(id) => {
              setSolves((prev) => prev.filter((s) => s.id !== id));
              const uid = cloudReadyUidRef.current;
              if (uid) {
                void deleteSolveFromCloud(uid, id).catch((err) => {
                  setSyncError(err instanceof Error ? err.message : 'Failed to delete solve.');
                });
              }
            }}
            onClearSolves={() => {
              const ids = solvesRef.current.map((s) => s.id);
              setSolves([]);
              const uid = cloudReadyUidRef.current;
              if (uid) {
                void clearSolvesInCloud(uid, ids).catch((err) => {
                  setSyncError(err instanceof Error ? err.message : 'Failed to clear solves.');
                });
              }
            }}
          />
        )}

        {!isCubeMaximized && isAdmin && activeTab === 'create-video' && (
          <CreateVideoPanel
            stage={studioStage}
            runPhase={studioRunPhase}
            aspect={studioAspect}
            onChangeAspect={setStudioAspect}
            idea={studioIdea}
            onChangeIdea={setStudioIdea}
            imagePreview={studioImagePreview}
            imageName={studioImageName}
            onSelectImage={handleSelectStudioImage}
            patterns={livePatterns}
            customCategories={customCategories.map((c) => c.name)}
            selectedPattern={studioSelectedPattern}
            onSelectPattern={setStudioSelectedPattern}
            error={studioError}
            aiProvider={studioAiProvider}
            fallbackUsed={studioFallbackUsed}
            plan={studioPlan}
            activeMoveIdx={studioActiveMoveIdx}
            completedMoves={studioCompletedMoves}
            recordedVideo={studioVideo}
            thumbnail={studioThumb}
            onStartCreate={() => void startStudioProduction()}
            onCancelRun={handleCancelStudioRun}
            onApproveVideo={() => setStudioStage('publish')}
            onRedoVideo={() => void startStudioProduction(studioPlan ?? undefined)}
            onUpdatePlan={setStudioPlan}
            onOpenEditor={() => setStudioEditorOpen(true)}
            onOpenConnections={() => handleSelectTab('connections')}
            onResetStudio={handleResetStudio}
          />
        )}

        {isAdmin && activeTab === 'connections' && <ConnectionsView />}
      </main>

      <BottomNav activeTab={activeTab} onSelectTab={handleSelectTab} isAdmin={isAdmin} />
      </div>

      {/* Fullscreen CapCut-Style Studio Video Editor (hides 3D cube & studio chrome while open) */}
      {studioEditorActive && studioVideo && (
        <VideoEditorModal
          asset={studioVideo}
          onClose={() => setStudioEditorOpen(false)}
          onExportDone={(updated) => {
            if (
              studioVideoUrlRef.current &&
              studioVideoUrlRef.current !== updated.url &&
              studioVideoUrlRef.current !== studioRawVideoUrlRef.current
            ) {
              URL.revokeObjectURL(studioVideoUrlRef.current);
            }
            studioVideoUrlRef.current = updated.url;
            setStudioVideo(updated);
            if (updated.editorProject) {
              const p = updated.editorProject;
              setStudioPlan((prev) =>
                prev
                  ? {
                      ...prev,
                      title: p.titleLayer.title,
                      badge: p.titleLayer.badge,
                      hook: p.titleLayer.hook,
                      accentColor: p.accentColor,
                      moves: [...p.algLayer.moves],
                    }
                  : prev
              );
            }
            setStudioEditorOpen(false);
          }}
        />
      )}

      {/* Inline Claymorphism Video Preview Modal for Recorded 3D Cube Clip */}
      {showVideoPreview && recordedClip && (
        <div
          className="video-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
          onClick={() => setShowVideoPreview(false)}
        >
          <div
            className="clay-card w-full max-w-xl p-4 sm:p-5 flex flex-col gap-3.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="w-2.5 h-2.5 rounded-full bg-[#EF4444]" />
                <h3 className="font-display text-base font-bold text-[#1F2937]">
                  Recorded Cube Video
                </h3>
                <span className="clay-inset px-2 py-0.5 text-[11px] font-mono text-[#526179] rounded-lg">
                  {recordedClip.width}×{recordedClip.height} HD
                </span>
                <span className="clay-inset px-2 py-0.5 text-[11px] font-mono text-[#526179] rounded-lg">
                  {formatRecordDuration(recordedClip.durationSec)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowVideoPreview(false)}
                aria-label="Close video preview"
                className="clay-btn p-2 rounded-xl cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="clay-inset p-2 rounded-2xl overflow-hidden bg-[#111622]">
              <video
                src={recordedClip.url}
                controls
                autoPlay
                playsInline
                loop
                className="w-full max-h-[60vh] rounded-xl object-contain bg-[#111622]"
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="text-[11px] font-mono text-[#526179] truncate">
                {recordedClip.filename}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowVideoPreview(false)}
                  className="clay-btn px-3.5 py-2 text-[12px] font-semibold rounded-xl cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={downloadClip}
                  className="clay-btn-primary px-4 py-2 text-[12px] font-semibold rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" strokeWidth={2.4} />
                  Save Video
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Guaranteed Fullscreen Party Popper Confetti Overlay */}
      <PartyPopperOverlay ref={popperRef} />
    </div>
  );
}
