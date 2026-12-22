import { useEffect, useRef } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Eraser,
  Eye,
  Heart,
  Paintbrush,
  Pause,
  Play,
  RotateCcw,
  Shuffle,
  Sparkles,
} from 'lucide-react';
import { countFaceColor } from '../cube/cubeEngine';
import { parseAlgorithm } from '../cube/notation';
import {
  COLOR_HEX,
  COLOR_NAME,
  type AlgCase,
  type AppTab,
  type CubeColor,
  type PaintedColor,
  type SolveResult,
  type StickerState,
} from '../cube/types';
import type { GuideStep } from '../data/beginnerGuide';
import type { FingerTrickLesson } from '../data/fingerTricks';
import type { CubePattern } from '../data/patterns';

const PLAY_TOP_MOVES = ["F'", "U'", "R'", "L'"];
const PLAY_BOTTOM_MOVES = ['F', 'U', 'R', 'L'];
const PLAY_LEFT_MOVES = ['D', 'M', 'B'];
const PLAY_RIGHT_MOVES = ["D'", "M'", "B'"];

const SOLVER_PALETTE: PaintedColor[] = ['Y', 'W', 'G', 'B', 'R', 'O'];
const SPEED_CYCLE = [0.3, 0.5, 0.85, 1.4];

function nextSpeed(current: number): number {
  const idx = SPEED_CYCLE.findIndex((s) => Math.abs(current - s) < 0.05);
  return SPEED_CYCLE[(idx + 1) % SPEED_CYCLE.length];
}

function formatSpeed(speed: number): string {
  return `${speed}x`;
}

/** Compact single-row horizontal move strip that keeps active move centered in view */
export function SingleRowAlgStrip({
  moves,
  currentIdx,
  activeIdx,
  prefixLabel,
  onJumpToStep,
}: {
  moves: string[];
  currentIdx: number;
  activeIdx: number | null;
  prefixLabel?: string;
  onJumpToStep?: (stepIdx: number) => void;
}) {
  const activeRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = activeRef.current;
    if (!el) return;
    el.scrollIntoView({
      inline: 'center',
      block: 'nearest',
      behavior: 'smooth',
    });
  }, [activeIdx, currentIdx]);

  return (
    <div className="clay-card-sm pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-2xl max-w-full overflow-hidden">
      {prefixLabel && (
        <span className="font-mono text-[10px] font-bold text-[#B45A00] bg-[#FEF3C7] px-1.5 py-0.5 rounded-md shrink-0 whitespace-nowrap">
          {prefixLabel}
        </span>
      )}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar whitespace-nowrap min-w-0">
        {moves.map((mv, i) => {
          const isActive = activeIdx === i;
          const isDone = !isActive && i < currentIdx;
          const isNext = activeIdx === null && i === currentIdx;
          const chipClass = `inline-block shrink-0 font-mono text-[10.5px] sm:text-[11.5px] font-bold px-1.5 py-0.5 rounded-md transition-colors ${
            onJumpToStep ? 'cursor-pointer hover:bg-[#FFF5E2]' : ''
          } ${
            isActive
              ? 'bg-gradient-to-b from-[#FFC152] to-[#F59418] text-[#3A1F00] shadow-sm'
              : isDone
              ? 'text-[#94A3B8] line-through'
              : isNext
              ? 'bg-[#FFF5E2] text-[#B45A00] border border-[#F59418]/50'
              : 'text-[#334155]'
          }`;

          if (onJumpToStep) {
            return (
              <button
                key={i}
                type="button"
                ref={(el) => {
                  if (isActive || isNext) activeRef.current = el;
                }}
                onClick={() => onJumpToStep(i + 1)}
                className={chipClass}
                title={`Jump to step ${i + 1}: ${mv}`}
              >
                {mv}
              </button>
            );
          }

          return (
            <span
              key={i}
              ref={(el) => {
                if (isActive || isNext) activeRef.current = el;
              }}
              className={chipClass}
            >
              {mv}
            </span>
          );
        })}
      </div>
    </div>
  );
}

interface FullPreviewOverlayProps {
  activeTab: AppTab;
  // Play
  isBusy: boolean;
  onMove: (move: string) => void;
  // Solver
  solverStickers: StickerState[];
  paintMode: boolean;
  onTogglePaintMode: (enabled: boolean) => void;
  activePaintColor: CubeColor;
  onSelectColor: (c: CubeColor) => void;
  onRandomSolverScramble: () => void;
  onClearSolver: () => void;
  onSolve: () => void;
  solverBusy: boolean;
  solveResult: SolveResult | null;
  solveMoveIdx: number;
  solveActiveIdx: number | null;
  solveSpeed: number;
  onChangeSolveSpeed: (speed: number) => void;
  solvePlaying: boolean;
  onSolvePlayPause: () => void;
  onSolveStepBack: () => void;
  onSolveStepForward: () => void;
  onSolveJumpToStart: () => void;
  // Patterns
  selectedPattern: CubePattern | null;
  patternStepIdx: number;
  patternActiveIdx: number | null;
  patternSpeed: number;
  onChangePatternSpeed: (speed: number) => void;
  patternPlaying: boolean;
  patternShowingFinal: boolean;
  onPatternStartPause: () => void;
  onPatternStepBack: () => void;
  onPatternStepForward: () => void;
  onPatternShowFinal: () => void;
  onPatternReplay: () => void;
  onPatternJumpToStep?: (stepIdx: number) => void;
  // Practice
  practiceCase: AlgCase;
  learnedIds: string[];
  favoriteIds: string[];
  onToggleLearned: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onPracticeReset: () => void;
  onPracticePlay: () => void;
  // Finger tricks
  fingerTricks: FingerTrickLesson[];
  activeTrickLessonId: string;
  trickStepIdx: number;
  onSelectTrickLesson: (lesson: FingerTrickLesson) => void;
  onTrickStepChange: (idx: number) => void;
  onPerformTrickMove: (lesson: FingerTrickLesson, stepIdx: number) => void;
  onPlayFullTrick: (lesson: FingerTrickLesson) => void;
  // Guide
  guideSteps: GuideStep[];
  guideIdx: number;
  guideDone: number[];
  onSelectGuideStep: (idx: number) => void;
  onDemoGuideStep: (step: GuideStep) => void;
  onResetGuideStep: (step: GuideStep) => void;
  onToggleGuideDone: (stepNum: number) => void;
}

const MINI_KEY_CLASS =
  'clay-key pointer-events-auto w-[28px] h-[28px] sm:w-[32px] sm:h-[32px] flex items-center justify-center font-mono text-[10.5px] sm:text-[11px] font-bold rounded-lg cursor-pointer select-none active:scale-95';

export function FullPreviewOverlay(props: FullPreviewOverlayProps) {
  const { activeTab } = props;

  /* ---------------- PLAY TAB ---------------- */
  if (activeTab === 'play') {
    return (
      <>
        {/* Top-center: F' U' R' L' */}
        <div className="pointer-events-none absolute top-3 sm:top-4 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1 p-1 rounded-xl bg-white/55 border border-white/75 shadow-sm">
          {PLAY_TOP_MOVES.map((mv) => (
            <button
              key={mv}
              type="button"
              onClick={() => props.onMove(mv)}
              className={MINI_KEY_CLASS}
              aria-label={`Move ${mv}`}
            >
              {mv}
            </button>
          ))}
        </div>

        {/* Bottom-center: F U R L */}
        <div className="pointer-events-none absolute bottom-3 sm:bottom-4 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1 p-1 rounded-xl bg-white/55 border border-white/75 shadow-sm">
          {PLAY_BOTTOM_MOVES.map((mv) => (
            <button
              key={mv}
              type="button"
              onClick={() => props.onMove(mv)}
              className={MINI_KEY_CLASS}
              aria-label={`Move ${mv}`}
            >
              {mv}
            </button>
          ))}
        </div>

        {/* Left edge strip: D, M, B */}
        <div className="pointer-events-none absolute left-2.5 sm:left-4 top-1/2 -translate-y-1/2 z-10 flex flex-col gap-1 p-1 rounded-xl bg-white/45 border border-white/70 shadow-sm">
          {PLAY_LEFT_MOVES.map((mv) => (
            <button
              key={mv}
              type="button"
              onClick={() => props.onMove(mv)}
              className={MINI_KEY_CLASS}
              aria-label={`Move ${mv}`}
            >
              {mv}
            </button>
          ))}
        </div>

        {/* Right edge strip: D', M', B' */}
        <div className="pointer-events-none absolute right-2.5 sm:right-4 top-1/2 -translate-y-1/2 z-10 flex flex-col gap-1 p-1 rounded-xl bg-white/45 border border-white/70 shadow-sm">
          {PLAY_RIGHT_MOVES.map((mv) => (
            <button
              key={mv}
              type="button"
              onClick={() => props.onMove(mv)}
              className={MINI_KEY_CLASS}
              aria-label={`Move ${mv}`}
            >
              {mv}
            </button>
          ))}
        </div>
      </>
    );
  }

  /* ---------------- SOLVER TAB ---------------- */
  if (activeTab === 'solver') {
    const counts = countFaceColor(props.solverStickers);
    const allFilled = counts.BLANK === 0;
    const hasSolution = Boolean(
      props.solveResult && props.solveResult.valid && props.solveResult.moveCount > 0
    );
    const alreadySolved = Boolean(
      props.solveResult && props.solveResult.valid && props.solveResult.moveCount === 0
    );

    if (hasSolution && props.solveResult) {
      return (
        <>
          {/* Top single-row algorithm strip */}
          <div className="pointer-events-none absolute top-14 sm:top-4 left-3 right-3 sm:left-16 sm:right-16 z-10 flex justify-center">
            <SingleRowAlgStrip
              moves={props.solveResult.moves}
              currentIdx={props.solveMoveIdx}
              activeIdx={props.solveActiveIdx}
            />
          </div>

          {/* Bottom compact Play Solution bar with all options */}
          <div className="pointer-events-none absolute bottom-14 sm:bottom-4 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1 p-1 rounded-2xl bg-white/65 border border-white/80 shadow-md">
            <button
              type="button"
              onClick={props.onSolveJumpToStart}
              disabled={props.solveMoveIdx === 0 && props.solveActiveIdx === null}
              className="clay-btn pointer-events-auto p-1.5 sm:p-2 rounded-xl cursor-pointer disabled:opacity-40"
              title="Reset to start"
              aria-label="Reset solution to start"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={props.onSolveStepBack}
              disabled={props.solvePlaying || props.solveMoveIdx === 0}
              className="clay-btn pointer-events-auto p-1.5 sm:p-2 rounded-xl cursor-pointer disabled:opacity-40"
              title="Previous move"
              aria-label="Step backward"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={props.onSolvePlayPause}
              className="clay-btn-primary pointer-events-auto flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-[11.5px] font-bold cursor-pointer whitespace-nowrap"
            >
              {props.solvePlaying ? (
                <Pause className="w-3.5 h-3.5" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current" />
              )}
              <span>
                {props.solvePlaying
                  ? 'Pause'
                  : props.solveMoveIdx >= props.solveResult.moveCount
                  ? 'Replay'
                  : 'Play'}
              </span>
            </button>
            <button
              type="button"
              onClick={props.onSolveStepForward}
              disabled={
                props.solvePlaying || props.solveMoveIdx >= props.solveResult.moveCount
              }
              className="clay-btn pointer-events-auto p-1.5 sm:p-2 rounded-xl cursor-pointer disabled:opacity-40"
              title="Next move"
              aria-label="Step forward"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => props.onChangeSolveSpeed(nextSpeed(props.solveSpeed))}
              className="clay-btn pointer-events-auto px-2 py-1.5 rounded-xl font-mono text-[10.5px] font-bold text-[#B45A00] cursor-pointer tabular-nums"
              title="Change solve speed"
              aria-label="Change solve speed"
            >
              {formatSpeed(props.solveSpeed)}
            </button>
            <button
              type="button"
              onClick={props.onClearSolver}
              className="clay-btn pointer-events-auto p-1.5 sm:p-2 rounded-xl cursor-pointer text-[#526179]"
              title="Edit / clear colors"
              aria-label="Clear cube colors"
            >
              <Paintbrush className="w-3.5 h-3.5" />
            </button>
          </div>
        </>
      );
    }

    // State 2: All stickers filled -> automatically show Solve Cube button in place of colors
    if (allFilled) {
      return (
        <>
          <div className="pointer-events-none absolute top-3 sm:top-4 left-1/2 -translate-x-1/2 z-10">
            <div className="clay-card-sm px-2.5 py-1 rounded-xl text-[10.5px] font-bold whitespace-nowrap">
              {alreadySolved ? (
                <span className="text-[#0E9F58]">Already solved</span>
              ) : props.solveResult && !props.solveResult.valid ? (
                <span className="text-[#B91C1C]">{props.solveResult.error}</span>
              ) : (
                <span className="text-[#0E9F58]">All 54 colors filled</span>
              )}
            </div>
          </div>

          <div className="pointer-events-none absolute bottom-14 sm:bottom-4 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1.5 p-1 rounded-2xl bg-white/65 border border-white/80 shadow-md">
            <button
              type="button"
              onClick={props.onSolve}
              disabled={props.solverBusy}
              className="clay-btn-primary pointer-events-auto flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[12px] font-bold cursor-pointer whitespace-nowrap disabled:opacity-75"
            >
              <Sparkles className={`w-3.5 h-3.5 ${props.solverBusy ? 'animate-spin' : ''}`} />
              {props.solverBusy ? 'Solving...' : 'Solve Cube'}
            </button>
            <button
              type="button"
              onClick={props.onRandomSolverScramble}
              className="clay-btn pointer-events-auto p-2 rounded-xl cursor-pointer"
              title="Random scramble"
              aria-label="Random scramble"
            >
              <Shuffle className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={props.onClearSolver}
              className="clay-btn pointer-events-auto p-2 rounded-xl cursor-pointer"
              title="Clear stickers"
              aria-label="Clear stickers"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </>
      );
    }

    // State 1: Colors NOT all filled -> compact color palette swatches at bottom
    return (
      <>
        <div className="pointer-events-none absolute top-3 sm:top-4 left-1/2 -translate-x-1/2 z-10">
          <div className="clay-card-sm px-2.5 py-1 rounded-xl font-mono text-[10.5px] font-bold text-[#B45A00] whitespace-nowrap">
            {counts.BLANK} blank left
          </div>
        </div>

        <div className="pointer-events-none absolute bottom-14 sm:bottom-4 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1 p-1 rounded-2xl bg-white/65 border border-white/80 shadow-md">
          {SOLVER_PALETTE.map((c) => {
            const selected = props.activePaintColor === c;
            return (
              <button
                key={c}
                type="button"
                onClick={() => props.onSelectColor(c)}
                title={`${COLOR_NAME[c]} (${counts[c]}/9)`}
                aria-label={`Select ${COLOR_NAME[c]} color`}
                className={`pointer-events-auto relative w-7 h-7 sm:w-8 sm:h-8 rounded-xl flex items-center justify-center transition-transform cursor-pointer ${
                  selected
                    ? 'scale-110 ring-2 ring-[#F59418] bg-[#FFF4DF] shadow-sm'
                    : 'bg-white/70 hover:scale-105'
                }`}
              >
                <span
                  className="w-4 h-4 sm:w-5 sm:h-5 rounded-md border border-black/15"
                  style={{ backgroundColor: COLOR_HEX[c] }}
                />
                <span className="sr-only">{counts[c]}/9</span>
              </button>
            );
          })}
          <span className="w-px h-5 bg-[#CBD5E6] mx-0.5" />
          <button
            type="button"
            onClick={() => props.onTogglePaintMode(!props.paintMode)}
            className="clay-btn pointer-events-auto p-1.5 sm:p-2 rounded-xl cursor-pointer"
            title={props.paintMode ? 'Switch to Turn 3D' : 'Switch to Paint 3D'}
            aria-label={props.paintMode ? 'Switch to turn mode' : 'Switch to paint mode'}
          >
            {props.paintMode ? (
              <Paintbrush className="w-3.5 h-3.5 text-[#B45A00]" />
            ) : (
              <Eraser className="w-3.5 h-3.5 text-[#526179]" />
            )}
          </button>
          <button
            type="button"
            onClick={props.onRandomSolverScramble}
            className="clay-btn pointer-events-auto p-1.5 sm:p-2 rounded-xl cursor-pointer"
            title="Mix random cube"
            aria-label="Mix random cube"
          >
            <Shuffle className="w-3.5 h-3.5" />
          </button>
        </div>
      </>
    );
  }

  /* ---------------- PATTERNS TAB ---------------- */
  if (activeTab === 'patterns' && props.selectedPattern) {
    const moves = props.selectedPattern.alg ? parseAlgorithm(props.selectedPattern.alg) : [];
    const hasAlg = moves.length > 0;
    return (
      <>
        <div className="pointer-events-none absolute top-14 sm:top-4 left-3 right-3 sm:left-32 sm:right-16 z-10 flex justify-center">
          {hasAlg ? (
            <SingleRowAlgStrip
              moves={moves}
              currentIdx={props.patternShowingFinal ? 0 : props.patternStepIdx}
              activeIdx={props.patternShowingFinal ? null : props.patternActiveIdx}
              onJumpToStep={props.onPatternJumpToStep}
            />
          ) : (
            <div className="clay-card-sm px-2.5 py-1 rounded-xl text-[11px] font-bold text-[#1F2937] whitespace-nowrap truncate max-w-[200px]">
              {props.selectedPattern.name}
            </div>
          )}
        </div>

        <div className="pointer-events-none absolute bottom-14 sm:bottom-4 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1 p-1 rounded-2xl bg-white/65 border border-white/80 shadow-md">
          <button
            type="button"
            onClick={props.onPatternReplay}
            className="clay-btn pointer-events-auto p-1.5 sm:p-2 rounded-xl cursor-pointer"
            title="Replay pattern"
            aria-label="Replay pattern"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          {hasAlg && (
            <>
              <button
                type="button"
                onClick={props.onPatternStepBack}
                disabled={!props.patternShowingFinal && props.patternStepIdx <= 0}
                className="clay-btn pointer-events-auto p-1.5 sm:p-2 rounded-xl cursor-pointer disabled:opacity-40"
                aria-label="Previous pattern move"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={props.onPatternStartPause}
                className="clay-btn-primary pointer-events-auto flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer whitespace-nowrap"
              >
                {props.patternPlaying ? (
                  <Pause className="w-3.5 h-3.5" />
                ) : (
                  <Play className="w-3.5 h-3.5 fill-current" />
                )}
                <span>{props.patternPlaying ? 'Pause' : 'Play'}</span>
              </button>
              <button
                type="button"
                onClick={props.onPatternStepForward}
                disabled={!props.patternShowingFinal && props.patternStepIdx >= moves.length}
                className="clay-btn pointer-events-auto p-1.5 sm:p-2 rounded-xl cursor-pointer disabled:opacity-40"
                aria-label="Next pattern move"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={props.onPatternShowFinal}
                className={`pointer-events-auto p-1.5 sm:p-2 rounded-xl cursor-pointer ${
                  props.patternShowingFinal ? 'clay-btn-primary' : 'clay-btn'
                }`}
                title="Show final pattern"
                aria-label="Show final pattern"
              >
                <Eye className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => props.onChangePatternSpeed(nextSpeed(props.patternSpeed))}
                className="clay-btn pointer-events-auto px-2 py-1.5 rounded-xl font-mono text-[10.5px] font-bold text-[#B45A00] cursor-pointer tabular-nums"
                title="Change playback speed"
                aria-label="Change pattern speed"
              >
                {formatSpeed(props.patternSpeed)}
              </button>
            </>
          )}
        </div>
      </>
    );
  }

  /* ---------------- PRACTICE TAB ---------------- */
  if (activeTab === 'practice') {
    const moves = parseAlgorithm(props.practiceCase.alg);
    const isLearned = props.learnedIds.includes(props.practiceCase.id);
    const isFav = props.favoriteIds.includes(props.practiceCase.id);
    return (
      <>
        <div className="pointer-events-none absolute top-3 sm:top-4 left-1/2 -translate-x-1/2 z-10 flex justify-center w-full px-14">
          <SingleRowAlgStrip
            moves={moves}
            currentIdx={0}
            activeIdx={null}
            prefixLabel={props.practiceCase.name}
          />
        </div>

        <div className="pointer-events-none absolute bottom-14 sm:bottom-4 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1 p-1 rounded-2xl bg-white/65 border border-white/80 shadow-md">
          <button
            type="button"
            onClick={props.onPracticeReset}
            className="clay-btn pointer-events-auto p-1.5 sm:p-2 rounded-xl cursor-pointer"
            title="Reset case"
            aria-label="Reset practice case"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={props.onPracticePlay}
            className="clay-btn-primary pointer-events-auto flex items-center gap-1 px-3 py-1.5 rounded-xl text-[11.5px] font-bold cursor-pointer whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Demo
          </button>
          <button
            type="button"
            onClick={() => props.onToggleLearned(props.practiceCase.id)}
            className={`pointer-events-auto p-1.5 sm:p-2 rounded-xl cursor-pointer ${
              isLearned ? 'clay-btn-green' : 'clay-btn text-[#526179]'
            }`}
            title={isLearned ? 'Learned' : 'Mark learned'}
            aria-label={isLearned ? 'Unmark learned' : 'Mark learned'}
          >
            <Check className="w-3.5 h-3.5" strokeWidth={2.6} />
          </button>
          <button
            type="button"
            onClick={() => props.onToggleFavorite(props.practiceCase.id)}
            className={`pointer-events-auto p-1.5 sm:p-2 rounded-xl cursor-pointer ${
              isFav ? 'clay-btn-danger' : 'clay-btn text-[#526179]'
            }`}
            title={isFav ? 'Remove favorite' : 'Favorite case'}
            aria-label={isFav ? 'Remove favorite' : 'Add favorite'}
          >
            <Heart className={`w-3.5 h-3.5 ${isFav ? 'fill-current' : ''}`} />
          </button>
        </div>
      </>
    );
  }

  /* ---------------- FINGER TRICKS TAB ---------------- */
  if (activeTab === 'finger-tricks') {
    const lessonIdx = Math.max(
      0,
      props.fingerTricks.findIndex((l) => l.id === props.activeTrickLessonId)
    );
    const lesson = props.fingerTricks[lessonIdx];
    if (!lesson) return null;
    const step = lesson.steps[Math.min(props.trickStepIdx, lesson.steps.length - 1)];

    return (
      <>
        <div className="pointer-events-none absolute top-3 sm:top-4 left-1/2 -translate-x-1/2 z-10 flex justify-center w-full px-14">
          <div className="clay-card-sm pointer-events-auto flex items-center gap-1.5 px-2.5 py-1.5 rounded-2xl max-w-full overflow-hidden">
            <span className="font-mono text-[10px] font-bold text-[#B45A00] bg-[#FEF3C7] px-1.5 py-0.5 rounded-md shrink-0">
              {lesson.notation}
            </span>
            <span className="text-[11px] font-bold text-[#1F2937] truncate">
              {lesson.title}
            </span>
            {step && (
              <span className="font-mono text-[10px] font-semibold text-[#64748B] shrink-0">
                {props.trickStepIdx + 1}/{lesson.steps.length}
              </span>
            )}
          </div>
        </div>

        <div className="pointer-events-none absolute bottom-14 sm:bottom-4 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1 p-1 rounded-2xl bg-white/65 border border-white/80 shadow-md">
          <button
            type="button"
            disabled={lessonIdx <= 0}
            onClick={() => props.onSelectTrickLesson(props.fingerTricks[lessonIdx - 1])}
            className="clay-btn pointer-events-auto p-1.5 sm:p-2 rounded-xl cursor-pointer disabled:opacity-40"
            title="Previous lesson"
            aria-label="Previous trick lesson"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => props.onPerformTrickMove(lesson, props.trickStepIdx)}
            className="clay-btn pointer-events-auto px-2.5 py-1.5 rounded-xl font-mono text-[11px] font-bold text-[#1F2937] cursor-pointer whitespace-nowrap"
            title="Play current step move"
          >
            {step?.move || 'Step'}
          </button>
          <button
            type="button"
            onClick={() => props.onPlayFullTrick(lesson)}
            className="clay-btn-primary pointer-events-auto flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Play All
          </button>
          <button
            type="button"
            disabled={props.trickStepIdx >= lesson.steps.length - 1}
            onClick={() => props.onTrickStepChange(props.trickStepIdx + 1)}
            className="clay-btn pointer-events-auto p-1.5 sm:p-2 rounded-xl cursor-pointer disabled:opacity-40"
            title="Next step"
            aria-label="Next trick step"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </>
    );
  }

  /* ---------------- GUIDE TAB ---------------- */
  if (activeTab === 'guide') {
    const step = props.guideSteps[props.guideIdx];
    if (!step) return null;
    const isDone = props.guideDone.includes(step.step);
    const algMoves = step.keyAlgorithm?.alg ? parseAlgorithm(step.keyAlgorithm.alg) : [];

    return (
      <>
        <div className="pointer-events-none absolute top-3 sm:top-4 left-1/2 -translate-x-1/2 z-10 flex justify-center w-full px-14">
          {algMoves.length > 0 ? (
            <SingleRowAlgStrip
              moves={algMoves}
              currentIdx={0}
              activeIdx={null}
              prefixLabel={`${step.step}/${props.guideSteps.length} · ${step.title}`}
            />
          ) : (
            <div className="clay-card-sm px-2.5 py-1 rounded-xl text-[11px] font-bold text-[#1F2937] whitespace-nowrap truncate max-w-[240px]">
              {step.step}/{props.guideSteps.length} · {step.title}
            </div>
          )}
        </div>

        <div className="pointer-events-none absolute bottom-14 sm:bottom-4 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1 p-1 rounded-2xl bg-white/65 border border-white/80 shadow-md">
          <button
            type="button"
            disabled={props.guideIdx <= 0}
            onClick={() => props.onSelectGuideStep(props.guideIdx - 1)}
            className="clay-btn pointer-events-auto p-1.5 sm:p-2 rounded-xl cursor-pointer disabled:opacity-40"
            title="Previous step"
            aria-label="Previous guide step"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => props.onResetGuideStep(step)}
            className="clay-btn pointer-events-auto p-1.5 sm:p-2 rounded-xl cursor-pointer"
            title="Reset demo state"
            aria-label="Reset guide demo"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => props.onDemoGuideStep(step)}
            className="clay-btn-primary pointer-events-auto flex items-center gap-1 px-3 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Demo
          </button>
          <button
            type="button"
            onClick={() => props.onToggleGuideDone(step.step)}
            className={`pointer-events-auto p-1.5 sm:p-2 rounded-xl cursor-pointer ${
              isDone ? 'clay-btn-green' : 'clay-btn text-[#526179]'
            }`}
            title={isDone ? 'Completed' : 'Mark step done'}
            aria-label={isDone ? 'Unmark step done' : 'Mark step done'}
          >
            <Check className="w-3.5 h-3.5" strokeWidth={2.6} />
          </button>
          <button
            type="button"
            disabled={props.guideIdx >= props.guideSteps.length - 1}
            onClick={() => props.onSelectGuideStep(props.guideIdx + 1)}
            className="clay-btn pointer-events-auto p-1.5 sm:p-2 rounded-xl cursor-pointer disabled:opacity-40"
            title="Next step"
            aria-label="Next guide step"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </>
    );
  }

  return null;
}
