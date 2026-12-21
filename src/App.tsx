import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bomb,
  Download,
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
import { GuidePanel } from './components/GuidePanel';
import { PatternPlayerPanel, PatternsGallery } from './components/PatternsPanel';
import { PlayPanel } from './components/PlayPanel';
import { PracticePanel } from './components/PracticePanel';
import { SolverPanel } from './components/SolverPanel';
import { StatsView } from './components/StatsView';
import { AlgorithmsView } from './components/AlgorithmsView';
import { PartyPopperOverlay, type PartyPopperHandle } from './components/PartyPopperOverlay';
import {
  applyMovesToStickers,
  applyMoveToStickers,
  createBlankSolverStickers,
  createSolvedStickers,
  isCubeSolved,
  setStickerColorAt,
} from './cube/cubeEngine';
import { generateScramble, invertAlgorithm, invertMove, parseAlgorithm } from './cube/notation';
import { solveCubeAsync, warmUpSolver } from './cube/solver';
import type {
  AlgCase,
  AppTab,
  CubeColor,
  SolveRecord,
  SolveResult,
  StickerState,
  Vec3,
} from './cube/types';
import type { GuideStep } from './data/beginnerGuide';
import type { FingerTrickLesson } from './data/fingerTricks';
import { buildFlagStickers, type CubePattern } from './data/patterns';
import { PLL_CASES } from './data/pllCases';
import { cubeAudio } from './lib/audio';
import { useFirebase } from './lib/FirebaseContext';
import {
  addSolveToCloud,
  clearSolvesInCloud,
  deleteSolveFromCloud,
  ensureUserDoc,
  subscribeUserCloud,
  updateUserProgressInCloud,
} from './lib/firebaseSync';
import { formatRecordDuration, useCubeRecorder } from './lib/useCubeRecorder';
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

export default function App() {
  const {
    authReady,
    user,
    emailVerified,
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
          setSyncError(err instanceof Error ? err.message : 'Cloud sync error.');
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
    if (pattern.alg) {
      return applyMovesToStickers(createSolvedStickers(), pattern.alg);
    }
    return buildFlagStickers(pattern);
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

  const handleOpenPattern = useCallback(
    (pattern: CubePattern) => {
      clearPatternTimer();
      cubeRef.current?.clearQueue();
      setPatternPlaying(false);
      setPatternPerformingIdx(null);
      setPatternStepIdx(0);
      setPatternShowingFinal(true);
      setSelectedPattern(pattern);
      const next = getPatternStickers(pattern);
      cubeRef.current?.syncStickers(next);
      cubeRef.current?.setCameraPreset(
        pattern.category === 'Flags' || pattern.category === 'Letters' || pattern.category === 'Icons'
          ? 'front'
          : 'iso'
      );
      cubeRef.current?.playDropIn();
    },
    [clearPatternTimer, getPatternStickers]
  );

  const handlePatternBack = useCallback(() => {
    clearPatternTimer();
    cubeRef.current?.clearQueue();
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
      clearPatternTimer();
      cubeRef.current?.clearQueue();
      setPatternPlaying(false);
      setPatternPerformingIdx(null);
      setPatternShowingFinal(false);
      setPatternStepIdx(clamped);
      const next =
        clamped === 0
          ? createSolvedStickers()
          : applyMovesToStickers(createSolvedStickers(), moves.slice(0, clamped));
      cubeRef.current?.syncStickers(next);
    },
    [clearPatternTimer]
  );

  const handlePatternShowFinal = useCallback(() => {
    const pattern = selectedPatternRef.current;
    if (!pattern) return;
    const moves = pattern.alg ? parseAlgorithm(pattern.alg) : [];
    clearPatternTimer();
    cubeRef.current?.clearQueue();
    setPatternPlaying(false);
    setPatternPerformingIdx(null);
    setPatternShowingFinal(true);
    setPatternStepIdx(moves.length);
    cubeRef.current?.syncStickers(getPatternStickers(pattern));
  }, [clearPatternTimer, getPatternStickers]);

  const enqueuePatternSequenceFrom = useCallback(
    (moves: string[], startIdx: number, speedMult: number) => {
      if (startIdx >= moves.length) {
        setPatternPlaying(false);
        return;
      }
      for (let i = startIdx; i < moves.length; i++) {
        cubeRef.current?.enqueueMove(moves[i], {
          speedMult,
          onStart: () => {
            setPatternPerformingIdx(i);
          },
          onComplete: () => {
            setPatternStepIdx(i + 1);
            setPatternPerformingIdx((prev) => (prev === i ? null : prev));
            if (i === moves.length - 1) {
              setPatternPlaying(false);
              cubeAudio.playSolvedChord();
              cubeAudio.playPartyPopper();
              popperRef.current?.trigger();
              cubeRef.current?.triggerConfettiBurst();
            }
          },
        });
      }
    },
    []
  );

  const handlePatternStartPause = useCallback(() => {
    const pattern = selectedPatternRef.current;
    if (!pattern || !pattern.alg) return;
    const moves = parseAlgorithm(pattern.alg);
    if (moves.length === 0) return;

    if (patternPlayingRef.current) {
      clearPatternTimer();
      setPatternPlaying(false);
      cubeRef.current?.clearQueue();
      return;
    }

    const fromScratch =
      patternShowingFinalRef.current ||
      (patternPerformingIdxRef.current === null &&
        (patternStepIdxRef.current === 0 || patternStepIdxRef.current >= moves.length));

    const startIdx = fromScratch
      ? 0
      : patternPerformingIdxRef.current !== null
      ? patternPerformingIdxRef.current + 1
      : patternStepIdxRef.current;

    if (fromScratch) {
      cubeRef.current?.syncStickers(createSolvedStickers());
      setPatternStepIdx(0);
      setPatternPerformingIdx(null);
    }
    setPatternShowingFinal(false);
    setPatternPlaying(true);

    const speedMult = patternSpeedRef.current;
    clearPatternTimer();
    if (fromScratch) {
      patternTimerRef.current = window.setTimeout(() => {
        patternTimerRef.current = null;
        enqueuePatternSequenceFrom(moves, startIdx, speedMult);
      }, 60);
    } else {
      enqueuePatternSequenceFrom(moves, startIdx, speedMult);
    }
  }, [clearPatternTimer, enqueuePatternSequenceFrom]);

  const handleChangePatternSpeed = useCallback(
    (nextSpeed: number) => {
      patternSpeedRef.current = nextSpeed;
      setPatternSpeed(nextSpeed);
      const pattern = selectedPatternRef.current;
      if (patternPlayingRef.current && pattern?.alg) {
        const moves = parseAlgorithm(pattern.alg);
        cubeRef.current?.clearQueue();
        const nextIdx =
          patternPerformingIdxRef.current !== null
            ? patternPerformingIdxRef.current + 1
            : patternStepIdxRef.current;
        enqueuePatternSequenceFrom(moves, nextIdx, nextSpeed);
      }
    },
    [enqueuePatternSequenceFrom]
  );

  const handlePatternStepForward = useCallback(() => {
    const pattern = selectedPatternRef.current;
    if (!pattern || !pattern.alg || patternPlayingRef.current) return;
    const moves = parseAlgorithm(pattern.alg);
    if (moves.length === 0) return;
    const speedMult = patternSpeedRef.current;

    if (patternShowingFinalRef.current) {
      clearPatternTimer();
      cubeRef.current?.syncStickers(createSolvedStickers());
      setPatternShowingFinal(false);
      setPatternStepIdx(0);
      patternTimerRef.current = window.setTimeout(() => {
        patternTimerRef.current = null;
        cubeRef.current?.enqueueMove(moves[0], {
          speedMult,
          onStart: () => setPatternPerformingIdx(0),
          onComplete: () => {
            setPatternStepIdx(1);
            setPatternPerformingIdx((prev) => (prev === 0 ? null : prev));
          },
        });
      }, 50);
      return;
    }

    const idx = patternStepIdxRef.current;
    if (idx >= moves.length) return;
    cubeRef.current?.enqueueMove(moves[idx], {
      speedMult,
      onStart: () => setPatternPerformingIdx(idx),
      onComplete: () => {
        setPatternStepIdx(idx + 1);
        setPatternPerformingIdx((prev) => (prev === idx ? null : prev));
      },
    });
  }, [clearPatternTimer]);

  const handlePatternStepBack = useCallback(() => {
    const pattern = selectedPatternRef.current;
    if (!pattern || !pattern.alg || patternPlayingRef.current || patternShowingFinalRef.current) {
      return;
    }
    const moves = parseAlgorithm(pattern.alg);
    const idx = patternStepIdxRef.current;
    if (idx <= 0) return;
    const undoIdx = idx - 1;
    const inv = invertMove(moves[undoIdx]);
    cubeRef.current?.enqueueMove(inv, {
      speedMult: patternSpeedRef.current,
      onStart: () => setPatternPerformingIdx(undoIdx),
      onComplete: () => {
        setPatternStepIdx(undoIdx);
        setPatternPerformingIdx((prev) => (prev === undoIdx ? null : prev));
      },
    });
  }, []);

  // Prepare 3D cube when switching tabs (always play piece-by-piece drop-in on 3D views)
  const handleSelectTab = useCallback(
    (tab: AppTab) => {
      const prevTab = activeTabRef.current;
      clearPatternTimer();
      setSolvePlaying(false);
      setSolvePerformingIdx(null);
      setSolverStickers(solverStickersRef.current);
      setPatternPlaying(false);
      setPatternPerformingIdx(null);
      cubeRef.current?.clearQueue();
      activeTabRef.current = tab;
      setActiveTab(tab);
      if (tab === 'patterns' || tab === 'algorithms' || tab === 'stats') {
        setIsCubeMaximized(false);
      }
      if (tab === 'play') {
        cubeRef.current?.syncStickers(stickersRef.current);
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
      }
    },
    [clearPatternTimer, syncDisplayState, practiceCase, guideIdx, liveGuideSteps]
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

  // ---- Solver Handlers ----
  const handlePaintSticker = useCallback(
    (pos: Vec3, normal: Vec3, color?: CubeColor) => {
      // Protect center stickers from accidental recoloring to preserve standard color scheme
      const isCenter = Math.abs(pos.x) + Math.abs(pos.y) + Math.abs(pos.z) === 1;
      if (isCenter) return;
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
    [activePaintColor, applySolverHardState]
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

  const show3DStage =
    activeTab === 'play' ||
    activeTab === 'solver' ||
    (activeTab === 'patterns' && selectedPattern !== null) ||
    activeTab === 'practice' ||
    activeTab === 'finger-tricks' ||
    activeTab === 'guide';

  useEffect(() => {
    if (!show3DStage && isRecording) {
      stopRecording(true);
    }
  }, [isRecording, show3DStage, stopRecording]);

  const cubeInteractiveMode: 'play' | 'paint' | 'view' =
    activeTab === 'solver' && paintMode
      ? 'paint'
      : activeTab === 'play' ||
        activeTab === 'patterns' ||
        activeTab === 'practice' ||
        (activeTab === 'solver' && !paintMode)
      ? 'play'
      : 'view';

  const isSolvedNow = isCubeSolved(stickers);

  return (
    <div className="h-dvh w-screen overflow-hidden flex flex-col bg-[#E7ECF5] text-[#1F2937]">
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

      <main className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden relative">
          {/* Persistent live 3D Stage — stays mounted without tearing down WebGL */}
          <div
            className={`relative overflow-hidden bg-[#E7ECF5] ${
              !show3DStage
                ? 'hidden'
                : isCubeMaximized
                ? 'block w-full flex-1 h-full max-h-none min-h-0'
                : 'block w-full h-[45dvh] min-h-[240px] max-h-[400px] shrink-0 lg:h-full lg:max-h-none lg:flex-1 lg:min-w-0'
            }`}
          >
            <CubeCanvas
              ref={cubeRef}
              finish={prefs.finish}
              theme={prefs.theme}
              speed={prefs.speed}
              interactiveMode={cubeInteractiveMode}
              initialStickers={activeTab === 'solver' ? solverStickers : stickers}
              onMoveApplied={handleMoveApplied}
              onQueueEmpty={handleQueueEmpty}
              onStickerPicked={(pos, normal) => handlePaintSticker(pos, normal)}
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
              ) : activeTab === 'patterns' && selectedPattern !== null ? (
                <button
                  type="button"
                  onClick={handlePatternBack}
                  className="clay-btn pointer-events-auto flex items-center gap-1.5 px-3.5 py-2 text-[12px] rounded-2xl cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" strokeWidth={2.5} />
                  All Patterns
                </button>
              ) : null}

              {/* Top-right 3D Cube Video Recorder */}
              <div className="flex flex-col items-end gap-2 shrink-0 pointer-events-none">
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

          {activeTab === 'patterns' && selectedPattern === null && (
            <PatternsGallery onOpenPattern={handleOpenPattern} />
          )}

          {!isCubeMaximized && activeTab === 'patterns' && selectedPattern !== null && (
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
              onReplayDrop={() => handleOpenPattern(selectedPattern)}
              onResetSolved={() => {
                cubeRef.current?.clearQueue();
                setPatternPlaying(false);
                setPatternPerformingIdx(null);
                setPatternShowingFinal(false);
                setPatternStepIdx(0);
                cubeRef.current?.syncStickers(createSolvedStickers());
                cubeRef.current?.playDropIn();
              }}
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

        {activeTab === 'stats' && (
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
      </main>

      <BottomNav activeTab={activeTab} onSelectTab={handleSelectTab} />

      {/* Inline Claymorphism Video Preview Modal for Recorded 3D Cube Clip */}
      {showVideoPreview && recordedClip && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1E293B]/45 backdrop-blur-sm"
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
                className="w-full max-h-[60dvh] rounded-xl object-contain bg-[#111622]"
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
