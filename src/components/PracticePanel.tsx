import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Eye, EyeOff, Play, RotateCcw, SkipForward, Star } from 'lucide-react';
import type { AlgCase } from '../cube/types';
import { useFirebase } from '../lib/FirebaseContext';
import { formatTime } from '../lib/storage';
import { AlgDiagram2D } from './AlgDiagram2D';

type DrillPool = 'all-pll' | 'all-oll' | '2-look' | 'favorites' | 'unlearned';

interface PracticePanelProps {
  learnedIds: string[];
  favoriteIds: string[];
  onToggleLearned: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  activeCase: AlgCase;
  onLoadCase: (algCase: AlgCase) => void;
  onAnimateSolution: (algCase: AlgCase) => void;
  onResetCase: (algCase: AlgCase) => void;
}

const TWO_LOOK_IDS = new Set([
  'OLL-21', 'OLL-22', 'OLL-23', 'OLL-24', 'OLL-25', 'OLL-26', 'OLL-27',
  'OLL-44', 'OLL-45', 'OLL-51',
  'PLL-T', 'PLL-Y', 'PLL-Ua', 'PLL-Ub', 'PLL-H', 'PLL-Z',
]);

export function PracticePanel({
  learnedIds,
  favoriteIds,
  onToggleLearned,
  onToggleFavorite,
  activeCase,
  onLoadCase,
  onAnimateSolution,
  onResetCase,
}: PracticePanelProps) {
  const { ollCases, pllCases } = useFirebase();
  const [pool, setPool] = useState<DrillPool>('2-look');
  const [revealed, setRevealed] = useState(false);
  const [running, setRunning] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [streak, setStreak] = useState(0);
  const [lastReps, setLastReps] = useState<Array<{ name: string; ms: number }>>([]);
  const startRef = useRef(0);
  const rafRef = useRef(0);

  const candidates = useMemo(() => {
    const all = [...ollCases, ...pllCases];
    if (pool === 'all-pll') return pllCases;
    if (pool === 'all-oll') return ollCases;
    if (pool === '2-look') return all.filter((c) => TWO_LOOK_IDS.has(c.id));
    if (pool === 'favorites') {
      const f = all.filter((c) => favoriteIds.includes(c.id));
      return f.length > 0 ? f : pllCases;
    }
    const u = all.filter((c) => !learnedIds.includes(c.id));
    return u.length > 0 ? u : all;
  }, [ollCases, pllCases, pool, favoriteIds, learnedIds]);

  useEffect(() => {
    return () => cancelAnimationFrame(rafRef.current);
  }, []);

  const pickNextCase = () => {
    const others = candidates.filter((c) => c.id !== activeCase.id);
    const list = others.length > 0 ? others : candidates;
    const next = list[Math.floor(Math.random() * list.length)];
    setRevealed(false);
    setElapsedMs(0);
    setRunning(false);
    cancelAnimationFrame(rafRef.current);
    onLoadCase(next);
  };

  const toggleDrillTimer = () => {
    if (running) {
      cancelAnimationFrame(rafRef.current);
      const finalMs = Math.round(performance.now() - startRef.current);
      setElapsedMs(finalMs);
      setRunning(false);
      setStreak((s) => s + 1);
      setLastReps((prev) => [{ name: activeCase.name, ms: finalMs }, ...prev].slice(0, 5));
    } else {
      startRef.current = performance.now();
      setRunning(true);
      const tick = () => {
        setElapsedMs(performance.now() - startRef.current);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    }
  };

  const isLearned = learnedIds.includes(activeCase.id);
  const isFav = favoriteIds.includes(activeCase.id);

  return (
    <aside className="clay-panel w-full flex-1 min-h-0 overflow-y-auto border-t lg:border-t-0 lg:border-l border-white/75 p-4 sm:p-5 flex flex-col gap-4 sm:gap-5 lg:w-[395px] lg:h-full lg:flex-none">
      <div className="hidden lg:block">
        <h2 className="font-display text-xl font-bold text-[#1F2937]">Algorithm Practice</h2>
        <p className="text-[12.5px] text-[#526179] mt-0.5 leading-relaxed">
          Recognize the 3D case before revealing the notation. Time each execution to build muscle memory.
        </p>
      </div>

      {/* Drill Pool Selector */}
      <div className="clay-inset flex flex-wrap gap-1 p-1.5 rounded-2xl">
        {(
          [
            { id: '2-look', label: '2-Look' },
            { id: 'all-pll', label: 'PLL (21)' },
            { id: 'all-oll', label: 'OLL (57)' },
            { id: 'favorites', label: 'Saved' },
            { id: 'unlearned', label: 'To Learn' },
          ] as Array<{ id: DrillPool; label: string }>
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setPool(item.id);
              setRevealed(false);
            }}
            className={`px-2.5 py-1.5 text-[11.5px] font-bold rounded-xl transition-all cursor-pointer whitespace-nowrap ${
              pool === item.id
                ? 'clay-card-sm text-[#1F2937]'
                : 'text-[#64748B] hover:text-[#1F2937]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Case Prompt Card */}
      <div className="clay-card p-4 flex flex-col gap-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11.5px] text-[#B45A00] font-bold">
              {activeCase.group} · {activeCase.category}
            </div>
            <h3 className="font-display text-lg font-bold text-[#1F2937] mt-0.5">
              {revealed ? activeCase.name : 'Identify this case'}
            </h3>
            <div className="text-[12px] font-medium text-[#64748B] mt-0.5">
              {activeCase.difficulty} · Odds {activeCase.probability}
            </div>
          </div>
          {revealed && (
            <div className="clay-tile-frame shrink-0">
              <AlgDiagram2D algCase={activeCase} size={58} />
            </div>
          )}
        </div>

        {/* Drill Timer */}
        <div className="clay-inset px-3.5 py-3 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">Drill Time</div>
            <div
              className={`font-mono text-2xl font-bold tabular-nums ${
                running ? 'text-[#0E9F58]' : 'text-[#1F2937]'
              }`}
            >
              {formatTime(elapsedMs)}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleDrillTimer}
              className={`px-4 py-2.5 text-[13px] rounded-2xl cursor-pointer whitespace-nowrap ${
                running ? 'clay-btn-danger' : 'clay-btn-primary'
              }`}
            >
              {running ? 'Stop' : 'Start Timer'}
            </button>
          </div>
        </div>

        {/* Reveal Algorithm Box */}
        <div className="pt-0.5">
          {revealed ? (
            <div className="flex flex-col gap-2">
              <div className="font-mono text-[14px] font-bold text-[#B45A00] leading-relaxed">
                {activeCase.alg}
              </div>
              <p className="text-[12px] text-[#526179] leading-relaxed">
                {activeCase.fingerTrickTip}
              </p>
            </div>
          ) : (
            <p className="text-[12.5px] text-[#64748B]">
              Algorithm hidden for recall training. Click Reveal below to inspect notation and recognition cues.
            </p>
          )}
        </div>
      </div>

      {/* Action Buttons */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => setRevealed((v) => !v)}
          className="clay-btn flex items-center justify-center gap-2 py-2.5 px-3 text-[12.5px] rounded-2xl cursor-pointer whitespace-nowrap"
        >
          {revealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          {revealed ? 'Hide Alg' : 'Reveal Alg'}
        </button>
        <button
          type="button"
          onClick={() => {
            setRevealed(true);
            onAnimateSolution(activeCase);
          }}
          className="clay-btn flex items-center justify-center gap-2 py-2.5 px-3 text-[12.5px] rounded-2xl cursor-pointer whitespace-nowrap"
        >
          <Play className="w-3.5 h-3.5 text-[#D97706]" />
          Animate 3D
        </button>
        <button
          type="button"
          onClick={() => onResetCase(activeCase)}
          className="clay-btn flex items-center justify-center gap-2 py-2.5 px-3 text-[12.5px] rounded-2xl cursor-pointer whitespace-nowrap"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Re-setup Case
        </button>
        <button
          type="button"
          onClick={pickNextCase}
          className="clay-btn-primary flex items-center justify-center gap-2 py-2.5 px-3 text-[12.5px] rounded-2xl cursor-pointer whitespace-nowrap"
        >
          <SkipForward className="w-3.5 h-3.5" strokeWidth={2.4} />
          Next Case
        </button>
      </div>

      {/* Learned & Saved Toggles */}
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => onToggleLearned(activeCase.id)}
          className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 text-[12.5px] font-bold rounded-2xl transition-all cursor-pointer ${
            isLearned
              ? 'clay-btn-green'
              : 'clay-btn'
          }`}
        >
          <Check className="w-3.5 h-3.5" strokeWidth={2.6} />
          {isLearned ? 'Learned' : 'Mark Learned'}
        </button>
        <button
          type="button"
          onClick={() => onToggleFavorite(activeCase.id)}
          className={`flex items-center justify-center gap-1.5 px-4 py-2.5 text-[12.5px] font-bold rounded-2xl transition-all cursor-pointer ${
            isFav
              ? 'clay-card-active text-[#B45A00]'
              : 'clay-btn'
          }`}
          title="Save case for focused practice"
        >
          <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-[#F59E0B] text-[#D97706]' : ''}`} />
          Save
        </button>
      </div>

      {/* Session Drill History */}
      <div className="clay-inset p-3.5">
        <div className="flex items-baseline justify-between mb-2">
          <span className="text-[12.5px] font-bold text-[#334155]">Recent Reps</span>
          <span className="font-mono text-[11.5px] font-semibold text-[#64748B] tabular-nums">
            {streak} completed
          </span>
        </div>
        {lastReps.length === 0 ? (
          <p className="text-[12px] text-[#64748B]">Start the timer above to log drill repetitions.</p>
        ) : (
          <div className="divide-y divide-[#CBD5E1]/60">
            {lastReps.map((r, i) => (
              <div key={i} className="py-1.5 flex items-center justify-between text-[12.5px]">
                <span className="text-[#334155] font-medium truncate pr-2">{r.name}</span>
                <span className="font-mono font-bold text-[#B45A00] tabular-nums shrink-0">
                  {formatTime(r.ms)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
