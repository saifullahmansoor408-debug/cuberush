import { RotateCcw, Shuffle, Undo2, Sparkles, Play, Square, Timer } from 'lucide-react';
import { formatTime } from '../lib/storage';

interface PlayPanelProps {
  moveCount: number;
  solved: boolean;
  elapsedMs: number;
  timerRunning: boolean;
  onStartTimer: () => void;
  onStopTimer: () => void;
  onResetTimer: () => void;
  history: string[];
  scrambleText: string;
  onMove: (move: string) => void;
  onUndo: () => void;
  onScramble: () => void;
  onReset: () => void;
  onAutoSolve: () => void;
  isBusy: boolean;
}

const MOVE_ROWS = [
  ['R', "R'", 'R2', 'L', "L'", 'L2'],
  ['U', "U'", 'U2', 'D', "D'", 'D2'],
  ['F', "F'", 'F2', 'B', "B'", 'B2'],
  ['M', "M'", 'M2', 'x', 'y', 'z'],
];

export function PlayPanel({
  moveCount,
  solved,
  elapsedMs,
  timerRunning,
  onStartTimer,
  onStopTimer,
  onResetTimer,
  history,
  scrambleText,
  onMove,
  onUndo,
  onScramble,
  onReset,
  onAutoSolve,
  isBusy,
}: PlayPanelProps) {
  return (
    <aside className="clay-panel w-full flex-1 min-h-0 overflow-y-auto border-t lg:border-t-0 lg:border-l border-white/75 p-4 sm:p-5 flex flex-col gap-4 lg:w-[350px] lg:h-full lg:flex-none">
      <div className="hidden lg:block">
        <h2 className="font-display text-xl font-bold text-[#1F2937]">Virtual Cube</h2>
        <p className="text-[12.5px] text-[#526179] mt-0.5 leading-relaxed">
          Drag directly across any face to turn a slice, drag outside to orbit, or use keyboard keys.
        </p>
      </div>

      {/* Live virtual stats well */}
      <div className="clay-inset px-4 py-3 flex items-baseline justify-between">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">Time</div>
          <div
            className={`font-mono text-2xl font-bold tabular-nums transition-colors ${
              timerRunning ? 'text-[#0E9F58]' : 'text-[#1F2937]'
            }`}
          >
            {formatTime(elapsedMs)}
          </div>
        </div>
        <div className="text-right">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">Moves</div>
          <div className="font-mono text-2xl font-bold text-[#1F2937] tabular-nums">
            {moveCount}
          </div>
        </div>
        <div className="text-right">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">State</div>
          <div
            className={`text-[13px] font-bold mt-1.5 ${
              solved ? 'text-[#0E9F58]' : 'text-[#B45A00]'
            }`}
          >
            {solved ? 'Solved' : 'Active'}
          </div>
        </div>
      </div>

      {/* Dedicated manual Start / Stop Timer control */}
      <div className="flex items-center gap-2.5">
        {timerRunning ? (
          <button
            type="button"
            onClick={onStopTimer}
            className="clay-btn-danger flex-1 flex items-center justify-center gap-2 py-3 px-4 text-[13.5px] rounded-2xl cursor-pointer"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            Stop Timer
          </button>
        ) : (
          <button
            type="button"
            onClick={onStartTimer}
            className="clay-btn-green flex-1 flex items-center justify-center gap-2 py-3 px-4 text-[13.5px] rounded-2xl cursor-pointer"
          >
            <Timer className="w-4 h-4" strokeWidth={2.5} />
            {elapsedMs > 0 ? 'Resume Timer' : 'Start Timer'}
          </button>
        )}

        {elapsedMs > 0 && !timerRunning && (
          <button
            type="button"
            onClick={onResetTimer}
            className="clay-btn p-3 rounded-2xl cursor-pointer"
            title="Reset timer to 0.00"
            aria-label="Reset timer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Primary actions */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={onScramble}
          disabled={isBusy}
          className="clay-btn-primary flex items-center justify-center gap-2 px-3 py-2.5 text-[13px] rounded-2xl cursor-pointer whitespace-nowrap"
        >
          <Shuffle className="w-3.5 h-3.5" strokeWidth={2.4} />
          Scramble
        </button>
        <button
          type="button"
          onClick={onAutoSolve}
          disabled={isBusy || solved}
          className="clay-btn flex items-center justify-center gap-2 px-3 py-2.5 text-[13px] rounded-2xl cursor-pointer whitespace-nowrap"
        >
          <Sparkles className="w-3.5 h-3.5 text-[#D97706]" />
          Auto Solve
        </button>
        <button
          type="button"
          onClick={onUndo}
          disabled={isBusy || history.length === 0}
          className="clay-btn flex items-center justify-center gap-2 px-3 py-2.5 text-[13px] rounded-2xl cursor-pointer whitespace-nowrap"
        >
          <Undo2 className="w-3.5 h-3.5" />
          Undo
        </button>
        <button
          type="button"
          onClick={onReset}
          disabled={isBusy}
          className="clay-btn flex items-center justify-center gap-2 px-3 py-2.5 text-[13px] rounded-2xl cursor-pointer whitespace-nowrap"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset
        </button>
      </div>

      {/* Tactile Move Pad */}
      <div>
        <div className="flex items-center justify-between mb-2 px-0.5">
          <span className="text-[12.5px] font-bold text-[#334155]">Turn Layers</span>
          <span className="hidden sm:inline text-[11px] font-medium text-[#64748B]">Keys: R U F L D B M</span>
        </div>
        <div className="flex flex-col gap-2">
          {MOVE_ROWS.map((row, ri) => (
            <div key={ri} className="grid grid-cols-6 gap-1.5">
              {row.map((mv) => (
                <button
                  key={mv}
                  type="button"
                  onClick={() => onMove(mv)}
                  className="clay-key min-h-[40px] py-2 font-mono text-[13px] font-bold rounded-xl cursor-pointer"
                >
                  {mv}
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* Quick triggers */}
      <div>
        <div className="text-[12.5px] font-bold text-[#334155] mb-2 px-0.5">Quick Triggers</div>
        <div className="flex flex-col gap-2">
          {[
            { name: 'Sexy Move', alg: "R U R' U'" },
            { name: 'Sledgehammer', alg: "R' F R F'" },
            { name: 'Checkerboard', alg: 'M2 E2 S2' },
            { name: 'Cube in Cube', alg: "F L F U' R U F2 L2 U' L' B D' B' L2 U" },
          ].map((preset) => (
            <button
              key={preset.name}
              type="button"
              disabled={isBusy}
              onClick={() => preset.alg.split(' ').forEach((m) => onMove(m))}
              className="clay-card-sm clay-card-hover flex items-center justify-between px-3.5 py-2.5 disabled:opacity-45 text-left cursor-pointer group"
            >
              <div className="min-w-0 pr-2">
                <div className="text-[12.5px] font-bold text-[#1F2937]">{preset.name}</div>
                <div className="font-mono text-[11px] text-[#64748B] truncate">
                  {preset.alg}
                </div>
              </div>
              <Play className="w-3.5 h-3.5 text-[#76859F] group-hover:text-[#D97706] shrink-0 transition-colors" />
            </button>
          ))}
        </div>
      </div>

      {scrambleText && (
        <div className="clay-inset px-3.5 py-2.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">Active Scramble</div>
          <div className="font-mono text-[12px] text-[#334155] leading-relaxed break-words">
            {scrambleText}
          </div>
        </div>
      )}

      {history.length > 0 && (
        <div className="clay-inset px-3.5 py-2.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">Recent Moves</div>
          <div className="font-mono text-[11.5px] text-[#475569] leading-relaxed break-words">
            {history.slice(-24).join(' ')}
          </div>
        </div>
      )}
    </aside>
  );
}
