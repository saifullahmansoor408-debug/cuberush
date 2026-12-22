import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Gauge,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { COLOR_HEX, type PaintedColor } from '../cube/types';
import { parseAlgorithm } from '../cube/notation';
import {
  PATTERN_CATEGORIES,
  type CubePattern,
  type PatternCategory,
} from '../data/patterns';
import { useFirebase } from '../lib/FirebaseContext';

const COLOR_LABEL: Record<PaintedColor, string> = {
  W: 'White',
  Y: 'Yellow',
  G: 'Green',
  B: 'Blue',
  R: 'Red',
  O: 'Orange',
};

function PatternPreview({
  front,
  className = 'w-16 h-16 sm:w-[74px] sm:h-[74px]',
}: {
  front: CubePattern['front'];
  className?: string;
}) {
  return (
    <div
      className={`clay-tile-frame grid grid-cols-3 gap-[3px] shrink-0 ${className}`}
      aria-hidden="true"
    >
      {front.map((color, i) => (
        <span
          key={i}
          className="rounded-[3.5px] border border-black/15"
          style={{ backgroundColor: COLOR_HEX[color] }}
        />
      ))}
    </div>
  );
}

interface PatternsGalleryProps {
  onOpenPattern: (pattern: CubePattern) => void;
  onCreatePattern?: () => void;
}

/**
 * Full-screen Pattern & World Flags browser (Screen 1 — no 3D cube rendered).
 */
export function PatternsGallery({ onOpenPattern, onCreatePattern }: PatternsGalleryProps) {
  const { patterns, customCategories, isAdmin } = useFirebase();
  const [category, setCategory] = useState<'All' | PatternCategory>('All');
  const [region, setRegion] = useState<'All' | 'Asia' | 'Europe' | 'Americas' | 'Africa' | 'Oceania'>('All');
  const [query, setQuery] = useState('');

  const allCategories = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    const pushUnique = (val: string) => {
      const trimmed = val.trim();
      if (!trimmed) return;
      const key = trimmed.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      list.push(trimmed);
    };
    for (const c of PATTERN_CATEGORIES) pushUnique(c);
    for (const c of customCategories) pushUnique(c.name);
    for (const p of patterns) pushUnique(p.category);
    return list;
  }, [customCategories, patterns]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return patterns.filter((p) => {
      if (category !== 'All' && p.category !== category) return false;
      if (category === 'Flags' && region !== 'All' && p.region !== region) return false;
      if (q) {
        return (
          p.name.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          (p.region?.toLowerCase().includes(q) ?? false) ||
          p.description.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [patterns, category, region, query]);

  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = { All: patterns.length };
    for (const p of patterns) {
      map[p.category] = (map[p.category] ?? 0) + 1;
    }
    return map;
  }, [patterns]);

  return (
    <section className="relative w-full h-full flex flex-col bg-[#E7ECF5] overflow-hidden">
      {/* Sticky Clay Filter Header */}
      <div className="clay-header shrink-0 px-3.5 sm:px-6 pt-3.5 sm:pt-5 pb-3.5 flex flex-col gap-3 z-10">
        <div className="max-w-7xl w-full mx-auto flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#1F2937] leading-tight">
                Patterns &amp; World Flags
              </h2>
              <p className="text-[12px] text-[#526179] mt-0.5 hidden sm:block">
                Tap any card to open it in 3D with full step-by-step moves.
              </p>
            </div>
            <span className="clay-card-active font-mono text-[12px] font-bold text-[#B45A00] px-3 py-1 rounded-2xl tabular-nums shrink-0">
              {filtered.length} / {patterns.length}
            </span>
          </div>

          {/* Search */}
          <div className="relative">
            <Search className="w-4 h-4 text-[#76859F] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search countries, flags, classic patterns, icons..."
              className="clay-input w-full pl-10 pr-3.5 py-2.5 text-[13px] rounded-2xl"
            />
          </div>

          {/* Category Tabs */}
          <div className="flex items-center gap-2 overflow-x-auto py-1 no-scrollbar">
            {allCategories.map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setCategory(cat);
                    if (cat !== 'Flags') setRegion('All');
                  }}
                  className={`px-3.5 py-1.5 text-[12px] rounded-2xl cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                    active ? 'clay-btn-primary' : 'clay-btn'
                  }`}
                >
                  <span>{cat}</span>
                  <span
                    className={`font-mono text-[10.5px] tabular-nums ${
                      active ? 'text-[#3A1F00]/75' : 'text-[#64748B]'
                    }`}
                  >
                    {categoryCounts[cat] ?? 0}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Region Filter when browsing World Flags */}
          {category === 'Flags' && (
            <div className="flex items-center gap-2 overflow-x-auto py-1 no-scrollbar">
              {(['All', 'Asia', 'Europe', 'Americas', 'Africa', 'Oceania'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRegion(r)}
                  className={`px-3 py-1 text-[11.5px] font-bold rounded-xl transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    region === r ? 'clay-card-active text-[#B45A00]' : 'clay-btn text-[#475569]'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Full-Screen Responsive Grid */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3.5 sm:px-6 py-4 sm:py-5">
        <div className="max-w-7xl w-full mx-auto">
          {filtered.length === 0 ? (
            <div className="clay-card text-center py-16 px-6 text-[14px] font-medium text-[#526179]">
              No patterns match your search. Try clearing the filter.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 sm:gap-4 pb-6">
              {filtered.map((p) => {
                const moveCount = p.alg ? parseAlgorithm(p.alg).length : 0;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onOpenPattern(p)}
                    className="clay-card clay-card-hover group flex flex-col items-center text-center gap-2.5 p-3.5 cursor-pointer"
                  >
                    <div className="transition-transform duration-150 group-hover:scale-105">
                      <PatternPreview front={p.front} className="w-[68px] h-[68px] sm:w-[76px] sm:h-[76px]" />
                    </div>
                    <div className="min-w-0 w-full">
                      <div className="text-[13px] font-bold text-[#1F2937] group-hover:text-[#B45A00] transition-colors truncate">
                        {p.name}
                      </div>
                      <div className="text-[11px] font-medium text-[#64748B] truncate mt-0.5">
                        {p.region ?? p.category}
                        {moveCount > 0 ? (
                          <span className="text-[#B45A00] font-bold"> · {moveCount} moves</span>
                        ) : null}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Admin-only Floating Add Pattern (+) Button */}
      {isAdmin && onCreatePattern && (
        <button
          type="button"
          onClick={onCreatePattern}
          aria-label="Create new pattern"
          title="Add new pattern (Admin)"
          className="clay-btn-primary absolute bottom-5 right-5 sm:bottom-6 sm:right-6 z-20 w-13 h-13 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center shadow-[0_10px_24px_rgba(245,148,24,0.42)] hover:scale-105 active:scale-95 transition-transform cursor-pointer"
        >
          <Plus className="w-6 h-6 sm:w-7 sm:h-7" strokeWidth={2.75} />
        </button>
      )}
    </section>
  );
}

const PATTERN_SPEED_OPTIONS: ReadonlyArray<{ label: string; value: number; title: string }> = [
  { label: '0.3x', value: 0.3, title: 'Very Slow' },
  { label: '0.5x', value: 0.5, title: 'Slow & Smooth (Default)' },
  { label: '0.85x', value: 0.85, title: 'Medium' },
  { label: '1.4x', value: 1.4, title: 'Fast' },
];

interface PatternPlayerPanelProps {
  pattern: CubePattern;
  stepIdx: number;
  activeMoveIdx: number | null;
  patternSpeed: number;
  onChangePatternSpeed: (speed: number) => void;
  isPlaying: boolean;
  isShowingFinalPreview: boolean;
  onBack: () => void;
  onStartPause: () => void;
  onStepForward: () => void;
  onStepBack: () => void;
  onJumpToStep: (idx: number) => void;
  onShowFinal: () => void;
  onReplayDrop: () => void;
  onResetSolved: () => void;
  canDelete?: boolean;
  onDeletePattern?: (patternId: string) => void;
}

/**
 * Pattern Detail & Step-by-Step Controller (Screen 2 — beside/below live 3D cube).
 */
export function PatternPlayerPanel({
  pattern,
  stepIdx,
  activeMoveIdx,
  patternSpeed,
  onChangePatternSpeed,
  isPlaying,
  isShowingFinalPreview,
  onBack,
  onStartPause,
  onStepForward,
  onStepBack,
  onJumpToStep,
  onShowFinal,
  onReplayDrop,
  onResetSolved,
  canDelete = false,
  onDeletePattern,
}: PatternPlayerPanelProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const moves = useMemo(() => (pattern.alg ? parseAlgorithm(pattern.alg) : []), [pattern.alg]);
  const hasAlg = moves.length > 0;
  const totalSteps = moves.length;
  const isAtEnd = hasAlg && stepIdx >= totalSteps && !isShowingFinalPreview;
  const progressPct = hasAlg
    ? isShowingFinalPreview
      ? 100
      : Math.round((stepIdx / totalSteps) * 100)
    : 100;

  const rowLabels = ['Top row', 'Middle row', 'Bottom row'];
  const rows = [
    pattern.front.slice(0, 3),
    pattern.front.slice(3, 6),
    pattern.front.slice(6, 9),
  ];

  return (
    <aside className="clay-panel w-full flex-1 min-h-0 overflow-y-auto border-t lg:border-t-0 lg:border-l border-white/75 p-4 sm:p-5 flex flex-col gap-4 lg:w-[410px] lg:h-full lg:flex-none">
      {/* Header + Back */}
      <div className="flex items-start gap-3">
        <PatternPreview front={pattern.front} className="w-[64px] h-[64px]" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-[#B45A00] truncate">
              {pattern.category}
              {pattern.region ? ` · ${pattern.region}` : ''}
              {hasAlg ? ` · ${totalSteps} moves` : ''}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {canDelete && onDeletePattern && (
                confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDelete(false);
                      onDeletePattern(pattern.id);
                    }}
                    className="clay-btn-danger flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded-xl cursor-pointer"
                    title="Confirm delete pattern"
                  >
                    <Trash2 className="w-3 h-3" />
                    Delete?
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="clay-btn p-1.5 text-[#DC2626] rounded-xl cursor-pointer"
                    title="Delete custom pattern (Admin)"
                    aria-label="Delete custom pattern"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )
              )}
              <button
                type="button"
                onClick={onBack}
                className="clay-btn flex items-center gap-1 px-2.5 py-1 text-[11.5px] rounded-xl cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                All
              </button>
            </div>
          </div>
          <h2 className="font-display text-[19px] font-bold text-[#1F2937] leading-tight mt-0.5 truncate">
            {pattern.name}
          </h2>
          <p className="text-[12.5px] text-[#526179] leading-relaxed mt-1">
            {pattern.description}
          </p>
        </div>
      </div>

      {hasAlg ? (
        <>
          {/* Step Progress Bar & Controls */}
          <div className="clay-card p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between text-[12px]">
              <span className="font-bold text-[#334155]">
                {isPlaying
                  ? `Playing step ${Math.min(stepIdx + 1, totalSteps)} of ${totalSteps}`
                  : isShowingFinalPreview
                  ? 'Final pattern preview'
                  : stepIdx === 0
                  ? 'Ready to start (Solved)'
                  : isAtEnd
                  ? 'Pattern complete!'
                  : `Step ${stepIdx} of ${totalSteps}`}
              </span>
              <span className="font-mono text-[11.5px] font-bold text-[#B45A00] tabular-nums">
                {isShowingFinalPreview ? `${totalSteps}/${totalSteps}` : `${stepIdx}/${totalSteps}`}
              </span>
            </div>

            <div className="clay-inset w-full h-2.5 rounded-full overflow-hidden p-0.5">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#FFC152] to-[#F59418] transition-all duration-200"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {/* Big Prev / Start / Next Controls */}
            <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2">
              <button
                type="button"
                onClick={onStepBack}
                disabled={!isShowingFinalPreview && stepIdx <= 0}
                className="clay-btn flex items-center justify-center gap-1 py-2.5 px-3 text-[12.5px] rounded-2xl cursor-pointer"
                aria-label="Previous step"
              >
                <ChevronLeft className="w-4 h-4" />
                Prev
              </button>

              <button
                type="button"
                onClick={onStartPause}
                className="clay-btn-primary flex items-center justify-center gap-1.5 py-2.5 px-4 text-[13px] rounded-2xl cursor-pointer"
              >
                {isPlaying ? (
                  <>
                    <Pause className="w-4 h-4" />
                    Pause
                  </>
                ) : isAtEnd ? (
                  <>
                    <RotateCcw className="w-4 h-4" />
                    Replay
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 fill-current" />
                    {isShowingFinalPreview || stepIdx === 0 ? 'Start' : 'Resume'}
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onStepForward}
                disabled={isAtEnd}
                className="clay-btn flex items-center justify-center gap-1 py-2.5 px-3 text-[12.5px] rounded-2xl cursor-pointer"
                aria-label="Next step"
              >
                Next
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Pattern Speed Control */}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <span className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[#526179] whitespace-nowrap">
                <Gauge className="w-3.5 h-3.5 text-[#D97706]" />
                Speed
              </span>
              <div className="clay-inset grid grid-cols-4 gap-1 p-1 rounded-xl flex-1 max-w-[235px]">
                {PATTERN_SPEED_OPTIONS.map((opt) => {
                  const selected = Math.abs(patternSpeed - opt.value) < 0.01;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => onChangePatternSpeed(opt.value)}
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

            {/* Quick Utility Actions */}
            <div className="flex items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => onJumpToStep(0)}
                className="clay-btn flex-1 py-2 px-2.5 text-[11.5px] rounded-xl cursor-pointer"
              >
                Solved (0)
              </button>
              <button
                type="button"
                onClick={onShowFinal}
                className="clay-btn flex-1 py-2 px-2.5 text-[11.5px] rounded-xl cursor-pointer"
              >
                Final Result
              </button>
            </div>
          </div>

          {/* Full Steps Grid */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between px-0.5">
              <h3 className="text-[12px] font-bold uppercase tracking-wider text-[#526179]">
                Full Steps ({totalSteps} moves)
              </h3>
              <span className="text-[11px] font-medium text-[#64748B]">Tap any move to jump</span>
            </div>

            <div className="grid grid-cols-4 sm:grid-cols-5 lg:grid-cols-4 gap-2">
              {moves.map((mv, i) => {
                const isActive =
                  !isShowingFinalPreview &&
                  (activeMoveIdx !== null
                    ? i === activeMoveIdx
                    : (isPlaying && i === stepIdx) || (!isPlaying && i === stepIdx - 1));
                const isDone = isShowingFinalPreview || (!isActive && i < stepIdx);
                return (
                  <button
                    key={`${mv}-${i}`}
                    type="button"
                    onClick={() => onJumpToStep(i + 1)}
                    className={`relative flex flex-col items-center justify-center py-2 px-1 rounded-2xl font-mono transition-all cursor-pointer ${
                      isActive
                        ? 'clay-btn-primary scale-105 ring-2 ring-[#F59418]/50'
                        : isDone
                        ? 'clay-card-active text-[#B45A00]'
                        : 'clay-key'
                    }`}
                  >
                    <span
                      className={`text-[9.5px] font-bold leading-none tabular-nums mb-0.5 ${
                        isActive ? 'text-[#3A1F00]/70' : isDone ? 'text-[#B45A00]/75' : 'text-[#64748B]'
                      }`}
                    >
                      {i + 1}
                    </span>
                    <span className="text-[14px] font-bold leading-tight">{mv}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      ) : (
        <>
          {/* Flag / Icon / Letter Action Controls */}
          <div className="clay-card p-3.5 flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onReplayDrop}
                className="clay-btn-primary flex items-center justify-center gap-1.5 py-2.5 px-3 text-[12.5px] rounded-2xl cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                Animate Drop
              </button>
              <button
                type="button"
                onClick={onResetSolved}
                className="clay-btn flex items-center justify-center gap-1.5 py-2.5 px-3 text-[12.5px] rounded-2xl cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Solved Cube
              </button>
            </div>
          </div>

          {/* Front Face Row-by-Row Color Guide */}
          <div className="flex flex-col gap-2.5">
            <h3 className="text-[12px] font-bold uppercase tracking-wider text-[#526179] px-0.5">
              Front Face Color Steps
            </h3>
            <div className="flex flex-col gap-2">
              {rows.map((row, rIdx) => (
                <div
                  key={rowLabels[rIdx]}
                  className="clay-card-sm px-3.5 py-2.5 flex items-center justify-between gap-3"
                >
                  <span className="text-[12px] font-bold text-[#526179] shrink-0">
                    {rowLabels[rIdx]}
                  </span>
                  <div className="flex items-center gap-2">
                    {row.map((col, cIdx) => (
                      <div key={cIdx} className="flex items-center gap-1.5">
                        <span
                          className="w-4 h-4 rounded-md border border-black/15 shadow-sm shrink-0"
                          style={{ backgroundColor: COLOR_HEX[col] }}
                        />
                        <span className="text-[11.5px] text-[#1F2937] font-bold">
                          {COLOR_LABEL[col]}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </aside>
  );
}
