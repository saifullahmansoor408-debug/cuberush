import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eraser,
  Gauge,
  Paintbrush,
  Pause,
  Play,
  RotateCcw,
  Shuffle,
  Sparkles,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { countFaceColor } from '../cube/cubeEngine';
import {
  COLOR_HEX,
  COLOR_NAME,
  type CubeColor,
  type PaintedColor,
  type SolveResult,
  type StickerState,
} from '../cube/types';

interface SolverPanelProps {
  stickers: StickerState[];
  paintMode: boolean;
  onTogglePaintMode: (enabled: boolean) => void;
  activeColor: CubeColor;
  onSelectColor: (c: CubeColor) => void;
  onRandomScramble: () => void;
  onResetSolved: () => void;
  onSolve: () => void;
  isSolving: boolean;
  solveResult: SolveResult | null;
  currentMoveIdx: number;
  activeMoveIdx: number | null;
  solveSpeed: number;
  onChangeSolveSpeed: (speed: number) => void;
  isPlaying: boolean;
  onPlayPause: () => void;
  onStepForward: () => void;
  onStepBack: () => void;
  onJumpToStart: () => void;
}

const PALETTE: PaintedColor[] = ['Y', 'W', 'G', 'B', 'R', 'O'];

const SOLVE_SPEED_OPTIONS: ReadonlyArray<{ label: string; value: number; title: string }> = [
  { label: '0.3x', value: 0.3, title: 'Very Slow' },
  { label: '0.5x', value: 0.5, title: 'Slow & Smooth (Default)' },
  { label: '0.85x', value: 0.85, title: 'Medium' },
  { label: '1.4x', value: 1.4, title: 'Fast' },
];

export function SolverPanel({
  stickers,
  paintMode,
  onTogglePaintMode,
  activeColor,
  onSelectColor,
  onRandomScramble,
  onResetSolved,
  onSolve,
  isSolving,
  solveResult,
  currentMoveIdx,
  activeMoveIdx,
  solveSpeed,
  onChangeSolveSpeed,
  isPlaying,
  onPlayPause,
  onStepForward,
  onStepBack,
  onJumpToStart,
}: SolverPanelProps) {
  const [copied, setCopied] = useState(false);
  const activeChipRef = useRef<HTMLSpanElement | null>(null);
  const counts = countFaceColor(stickers);
  const allCountsNine = PALETTE.every((c) => counts[c] === 9);

  const algString = solveResult?.valid && solveResult.moveCount > 0 ? solveResult.moves.join(' ') : '';
  const activeMoveLabel =
    activeMoveIdx !== null && solveResult?.valid ? solveResult.moves[activeMoveIdx] : null;

  useEffect(() => {
    if (activeMoveIdx !== null && activeChipRef.current) {
      activeChipRef.current.scrollIntoView({
        block: 'nearest',
        inline: 'nearest',
        behavior: 'auto',
      });
    }
  }, [activeMoveIdx]);

  const handleCopyAlg = () => {
    if (!algString) return;
    navigator.clipboard
      ?.writeText(algString)
      .then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1600);
      })
      .catch(() => {
        // Ignore clipboard failures in restricted frames
      });
  };

  return (
    <aside className="clay-panel w-full flex-1 min-h-0 overflow-y-auto border-t lg:border-t-0 lg:border-l border-white/75 p-4 sm:p-5 flex flex-col gap-3.5 lg:w-[395px] lg:h-full lg:flex-none">
      {/* Top Primary Solve Cube Button ("upar upar") */}
      <button
        type="button"
        onClick={onSolve}
        disabled={isSolving}
        className="clay-btn-primary w-full flex items-center justify-center gap-2 py-3.5 px-4 text-[14px] rounded-2xl cursor-pointer shrink-0 disabled:opacity-75"
      >
        <Sparkles className={`w-4 h-4 ${isSolving ? 'animate-spin' : ''}`} strokeWidth={2.5} />
        <span>{isSolving ? 'Finding Nearest Solution...' : 'Solve Cube'}</span>
      </button>

      {/* Mode toggle & Mix/Clear */}
      <div className="flex items-center justify-between gap-2 shrink-0">
        <div className="clay-inset flex items-center gap-1 p-1 rounded-2xl">
          <button
            type="button"
            onClick={() => onTogglePaintMode(true)}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-bold rounded-xl transition-all cursor-pointer whitespace-nowrap ${
              paintMode ? 'clay-card-sm text-[#1F2937]' : 'text-[#64748B] hover:text-[#1F2937]'
            }`}
          >
            <Paintbrush className="w-3.5 h-3.5" />
            Paint 3D
          </button>
          <button
            type="button"
            onClick={() => onTogglePaintMode(false)}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-bold rounded-xl transition-all cursor-pointer whitespace-nowrap ${
              !paintMode ? 'clay-card-sm text-[#1F2937]' : 'text-[#64748B] hover:text-[#1F2937]'
            }`}
          >
            <Eraser className="w-3.5 h-3.5" />
            Turn 3D
          </button>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onRandomScramble}
            className="clay-btn flex items-center gap-1 px-3 py-2 text-[12px] rounded-xl cursor-pointer whitespace-nowrap"
            title="Apply random scramble"
          >
            <Shuffle className="w-3 h-3" />
            Mix
          </button>
          <button
            type="button"
            onClick={onResetSolved}
            className="clay-btn flex items-center gap-1 px-3 py-2 text-[12px] rounded-xl cursor-pointer whitespace-nowrap"
            title="Clear all stickers to blank off-white"
          >
            <RotateCcw className="w-3 h-3" />
            Clear
          </button>
        </div>
      </div>

      {/* Color Picker Palette with live sticker counts */}
      <div className="shrink-0">
        <div className="flex items-center justify-between mb-2 px-0.5 text-[11.5px] font-semibold">
          <span className="text-[#526179]">Active Sticker Color</span>
          <span
            className={
              allCountsNine && counts.BLANK === 0 ? 'text-[#0E9F58]' : 'text-[#B45A00]'
            }
          >
            {counts.BLANK > 0
              ? `${counts.BLANK} blank left`
              : allCountsNine
              ? 'Valid count (9 each)'
              : 'Need 9 of each color'}
          </span>
        </div>
        <div className="grid grid-cols-6 gap-1.5">
          {PALETTE.map((c) => {
            const selected = activeColor === c;
            const ok = counts[c] === 9;
            return (
              <button
                key={c}
                type="button"
                onClick={() => onSelectColor(c)}
                className={`flex flex-col items-center gap-1 py-2 px-1 rounded-2xl transition-all cursor-pointer ${
                  selected ? 'clay-card-active' : 'clay-card-sm clay-card-hover'
                }`}
                title={`${COLOR_NAME[c]} (${counts[c]}/9)`}
              >
                <span
                  className="w-5 h-5 rounded-md border border-black/15 shadow-sm"
                  style={{ backgroundColor: COLOR_HEX[c] }}
                />
                <span
                  className={`font-mono text-[10.5px] font-bold tabular-nums ${
                    ok ? 'text-[#334155]' : 'text-[#DC2626]'
                  }`}
                >
                  {counts[c]}/9
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Direct Algorithm Section (replaces the 6-face net and CFOP stage breakdown) */}
      <div className="clay-card p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-[15px] font-bold text-[#1F2937]">
              Nearest Solution Algorithm
            </h3>
            <p className="text-[11.5px] text-[#526179]">
              Direct shortest two-phase sequence
            </p>
          </div>
          {solveResult && solveResult.valid && solveResult.moveCount > 0 && (
            <div className="flex items-center gap-1.5">
              <span className="clay-card-sm px-2.5 py-1 font-mono text-[11px] font-bold text-[#B45A00] tabular-nums">
                {solveResult.moveCount} mv
              </span>
              <button
                type="button"
                onClick={handleCopyAlg}
                className="clay-btn p-1.5 rounded-xl cursor-pointer"
                title="Copy algorithm"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          )}
        </div>

        {/* Solving Speed Control */}
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[#526179] whitespace-nowrap">
            <Gauge className="w-3.5 h-3.5 text-[#D97706]" />
            Solve Speed
          </span>
          <div className="clay-inset grid grid-cols-4 gap-1 p-1 rounded-xl flex-1 max-w-[235px]">
            {SOLVE_SPEED_OPTIONS.map((opt) => {
              const selected = Math.abs(solveSpeed - opt.value) < 0.01;
              return (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => onChangeSolveSpeed(opt.value)}
                  title={opt.title}
                  className={`py-1 px-1.5 rounded-lg font-mono text-[11px] font-bold transition-all cursor-pointer tabular-nums ${
                    selected
                      ? 'clay-card-active text-[#B45A00]'
                      : 'text-[#64748B] hover:text-[#1F2937]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Error banner */}
        {solveResult && !solveResult.valid && (
          <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-[#FFE9ED] border border-[#F43F5E]/30 shadow-sm text-[12.5px] font-medium text-[#9F1239]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#E11D48]" />
            <span>{solveResult.error}</span>
          </div>
        )}

        {/* Already solved */}
        {solveResult && solveResult.valid && solveResult.moveCount === 0 && (
          <div className="flex items-center gap-2 p-3 rounded-2xl bg-[#E6FAF0] border border-[#22C572]/35 shadow-sm text-[13px] font-semibold text-[#065F46]">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-[#16A34A]" />
            <span>Cube is already solved.</span>
          </div>
        )}

        {/* Empty / idle algorithm slot */}
        {!solveResult && (
          <div className="clay-inset p-3.5 rounded-2xl text-[12.5px] text-[#526179] leading-relaxed">
            Paint stickers directly on the 3D cube or tap <span className="font-bold text-[#1F2937]">Mix</span>, then press{' '}
            <span className="font-bold text-[#B45A00]">Solve Cube</span> above to generate the shortest algorithm.
          </div>
        )}

        {/* Direct Solution Algorithm & Playback */}
        {solveResult && solveResult.valid && solveResult.moveCount > 0 && (
          <>
            {/* Direct algorithm string */}
            <div className="clay-inset px-3.5 py-2.5 rounded-2xl font-mono text-[13px] font-bold text-[#1F2937] tracking-wide leading-relaxed select-all">
              {algString}
            </div>

            {/* Playback Controls */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onJumpToStart}
                disabled={currentMoveIdx === 0 && activeMoveIdx === null}
                className="clay-btn p-2.5 rounded-xl cursor-pointer disabled:opacity-45"
                title="Reset to start state"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onStepBack}
                disabled={isPlaying || currentMoveIdx === 0}
                className="clay-btn p-2.5 rounded-xl cursor-pointer disabled:opacity-45"
                title="Step backward"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onPlayPause}
                className="clay-btn-primary flex-1 flex items-center justify-center gap-2 py-2.5 px-3 text-[13px] rounded-xl cursor-pointer"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                <span>
                  {isPlaying
                    ? 'Pause'
                    : currentMoveIdx >= solveResult.moveCount
                    ? 'Replay'
                    : 'Play Solution'}
                </span>
              </button>
              <button
                type="button"
                onClick={onStepForward}
                disabled={isPlaying || currentMoveIdx >= solveResult.moveCount}
                className="clay-btn p-2.5 rounded-xl cursor-pointer disabled:opacity-45"
                title="Step forward"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Progress bar */}
            <div className="clay-inset h-2.5 rounded-full overflow-hidden p-0.5">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#FFC152] to-[#F59418] transition-all duration-150"
                style={{
                  width: `${
                    ((activeMoveIdx !== null ? activeMoveIdx + 0.5 : currentMoveIdx) /
                      solveResult.moveCount) *
                    100
                  }%`,
                }}
              />
            </div>

            {/* Direct Move Sequence Chips with Active Step Highlight */}
            <div className="clay-inset p-3 rounded-2xl flex flex-wrap gap-1.5 font-mono text-[12px]">
              {solveResult.moves.map((mv, mi) => {
                const isActive = activeMoveIdx === mi;
                const isDone = !isActive && mi < currentMoveIdx;
                const isNext = activeMoveIdx === null && mi === currentMoveIdx;
                return (
                  <span
                    key={mi}
                    ref={isActive ? activeChipRef : null}
                    className={`px-2.5 py-1 rounded-lg font-bold transition-all duration-150 ${
                      isActive
                        ? 'bg-gradient-to-b from-[#FFC152] to-[#F59418] text-[#3A1F00] shadow-md ring-2 ring-[#F59418]/50 scale-110 z-10'
                        : isDone
                        ? 'text-[#94A3B8] line-through'
                        : isNext
                        ? 'bg-[#FFF5E2] text-[#B45A00] border border-[#F59418]/55 shadow-sm'
                        : 'bg-[#F4F7FC] text-[#334155] shadow-sm'
                    }`}
                  >
                    {mv}
                  </span>
                );
              })}
            </div>

            <div className="flex items-center justify-between text-[11px] font-mono font-semibold text-[#64748B] px-0.5 tabular-nums">
              <span className="flex items-center gap-2">
                <span>
                  Step {activeMoveIdx !== null ? activeMoveIdx + 1 : currentMoveIdx} / {solveResult.moveCount}
                </span>
                {activeMoveLabel && (
                  <span className="px-2 py-0.5 rounded-md bg-[#FFF1D6] text-[#B45A00] font-bold">
                    Performing: {activeMoveLabel}
                  </span>
                )}
              </span>
              <span>Solved in {solveResult.durationMs}ms</span>
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
