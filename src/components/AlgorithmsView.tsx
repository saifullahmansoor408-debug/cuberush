import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Play, Search, Star, Target, X } from 'lucide-react';
import type { AlgCase } from '../cube/types';
import { OLL_CATEGORIES } from '../data/ollCases';
import { PLL_CATEGORIES } from '../data/pllCases';
import { useFirebase } from '../lib/FirebaseContext';
import { AlgDiagram2D } from './AlgDiagram2D';

interface AlgorithmsViewProps {
  learnedIds: string[];
  favoriteIds: string[];
  onToggleLearned: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onWatchIn3D: (algCase: AlgCase) => void;
  onPracticeCase: (algCase: AlgCase) => void;
}

export function AlgorithmsView({
  learnedIds,
  favoriteIds,
  onToggleLearned,
  onToggleFavorite,
  onWatchIn3D,
  onPracticeCase,
}: AlgorithmsViewProps) {
  const { ollCases, pllCases } = useFirebase();
  const [group, setGroup] = useState<'OLL' | 'PLL'>('OLL');
  const [category, setCategory] = useState('All');
  const [catMenuOpen, setCatMenuOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'learned' | 'remaining' | 'saved'>('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<AlgCase | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  const sourceList = group === 'OLL' ? ollCases : pllCases;
  const categories = group === 'OLL' ? OLL_CATEGORIES : PLL_CATEGORIES;

  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = { All: sourceList.length };
    for (const c of sourceList) {
      map[c.category] = (map[c.category] ?? 0) + 1;
    }
    return map;
  }, [sourceList]);

  useEffect(() => {
    if (!catMenuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setCatMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCatMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [catMenuOpen]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sourceList.filter((c) => {
      if (category !== 'All' && c.category !== category) return false;
      if (statusFilter === 'learned' && !learnedIds.includes(c.id)) return false;
      if (statusFilter === 'remaining' && learnedIds.includes(c.id)) return false;
      if (statusFilter === 'saved' && !favoriteIds.includes(c.id)) return false;
      if (q) {
        return (
          c.name.toLowerCase().includes(q) ||
          c.id.toLowerCase().includes(q) ||
          c.category.toLowerCase().includes(q) ||
          c.alg.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [sourceList, category, statusFilter, query, learnedIds, favoriteIds]);

  const learnedInGroup = sourceList.filter((c) => learnedIds.includes(c.id)).length;

  return (
    <div className="flex-1 flex h-full overflow-hidden bg-[#E7ECF5]">
      {/* Main Catalog Grid */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Clay Toolbar */}
        <div className="clay-header shrink-0 px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-4 flex flex-col gap-3 sm:gap-4 z-10">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="font-display text-2xl font-bold text-[#1F2937]">
                Full OLL &amp; PLL Library
              </h1>
              <p className="text-[13px] text-[#526179] mt-0.5">
                All 57 orientation and 21 permutation cases with recognition cues, finger tricks, and 3D previews.
              </p>
            </div>
            <div className="clay-card-active px-3.5 py-1.5 rounded-2xl flex items-center gap-2 text-[13px] shrink-0 w-fit">
              <span className="font-mono font-bold text-[#526179] tabular-nums">
                {group} mastered: <strong className="text-[#B45A00]">{learnedInGroup}</strong>/{sourceList.length}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Group switcher */}
            <div className="clay-inset flex items-center gap-1 p-1 rounded-2xl">
              <button
                type="button"
                onClick={() => {
                  setGroup('OLL');
                  setCategory('All');
                  setCatMenuOpen(false);
                }}
                className={`px-3.5 py-1.5 text-[12.5px] font-bold rounded-xl cursor-pointer whitespace-nowrap ${
                  group === 'OLL' ? 'clay-btn-primary' : 'text-[#526179] hover:text-[#1F2937]'
                }`}
              >
                OLL (57)
              </button>
              <button
                type="button"
                onClick={() => {
                  setGroup('PLL');
                  setCategory('All');
                  setCatMenuOpen(false);
                }}
                className={`px-3.5 py-1.5 text-[12.5px] font-bold rounded-xl cursor-pointer whitespace-nowrap ${
                  group === 'PLL' ? 'clay-btn-primary' : 'text-[#526179] hover:text-[#1F2937]'
                }`}
              >
                PLL (21)
              </button>
            </div>

            {/* Custom Claymorphism Category Dropdown */}
            <div ref={dropdownRef} className="relative z-30">
              <button
                type="button"
                onClick={() => setCatMenuOpen((o) => !o)}
                aria-haspopup="listbox"
                aria-expanded={catMenuOpen}
                aria-label="Filter by case category"
                className={`clay-btn flex items-center justify-between gap-2.5 px-3.5 py-2 text-[12.5px] font-bold rounded-2xl cursor-pointer min-w-[168px] ${
                  catMenuOpen ? 'ring-2 ring-[#F59418]/45' : ''
                }`}
              >
                <span className="truncate text-[#1F2937]">
                  {category === 'All' ? `All ${group} Shapes` : category}
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-[#64748B] shrink-0 transition-transform duration-200 ${
                    catMenuOpen ? 'rotate-180 text-[#B45A00]' : ''
                  }`}
                  strokeWidth={2.4}
                />
              </button>

              {catMenuOpen && (
                <div
                  role="listbox"
                  aria-label={`${group} shape categories`}
                  className="clay-card absolute left-0 top-full mt-2 w-60 max-h-[290px] overflow-y-auto p-1.5 z-40 border border-white/80 flex flex-col gap-1"
                >
                  {categories.map((cat) => {
                    const isSelected = category === cat;
                    const label = cat === 'All' ? `All ${group} Shapes` : cat;
                    const count = categoryCounts[cat] ?? 0;
                    return (
                      <button
                        key={cat}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => {
                          setCategory(cat);
                          setCatMenuOpen(false);
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-[12.5px] font-bold rounded-xl transition-all cursor-pointer ${
                          isSelected
                            ? 'clay-card-active text-[#B45A00]'
                            : 'text-[#334155] hover:bg-white/60 hover:text-[#1F2937]'
                        }`}
                      >
                        <span className="truncate flex items-center gap-2">
                          {isSelected ? (
                            <Check className="w-3.5 h-3.5 shrink-0 text-[#B45A00]" strokeWidth={2.6} />
                          ) : (
                            <span className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span className="truncate">{label}</span>
                        </span>
                        <span
                          className={`font-mono text-[11px] px-1.5 py-0.5 rounded-md tabular-nums ${
                            isSelected
                              ? 'bg-[#FFE0A3]/70 text-[#9A4A00]'
                              : 'bg-[#E1E8F3]/80 text-[#64748B]'
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Status filter */}
            <div className="clay-inset flex items-center gap-1 p-1 rounded-2xl">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'remaining', label: 'Remaining' },
                  { id: 'learned', label: 'Learned' },
                  { id: 'saved', label: 'Saved' },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStatusFilter(s.id)}
                  className={`px-2.5 py-1.5 text-[12px] font-bold rounded-xl transition-all cursor-pointer whitespace-nowrap ${
                    statusFilter === s.id
                      ? 'clay-card-sm text-[#1F2937]'
                      : 'text-[#64748B] hover:text-[#1F2937]'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            {/* Search */}
            <div className="relative flex-1 min-w-[200px] max-w-xs ml-auto">
              <Search className="w-3.5 h-3.5 text-[#76859F] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search case, name, or alg..."
                className="clay-input w-full pl-9 pr-3.5 py-2 text-[12.5px] rounded-2xl"
              />
            </div>
          </div>
        </div>

        {/* Scrollable Case Grid */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6">
          {filtered.length === 0 ? (
            <div className="clay-card text-center py-16 px-6 text-[#526179] font-medium text-[14px]">
              No matching cases found. Try clearing your filters or search query.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5 max-w-[1400px] pb-4">
              {filtered.map((c) => {
                const isLearned = learnedIds.includes(c.id);
                const isFav = favoriteIds.includes(c.id);
                const isSelected = selected?.id === c.id;
                return (
                  <div
                    key={c.id}
                    onClick={() => setSelected(c)}
                    className={`flex items-start gap-3.5 p-3.5 cursor-pointer transition-all ${
                      isSelected ? 'clay-card-active' : 'clay-card clay-card-hover'
                    }`}
                  >
                    <div className="clay-tile-frame shrink-0">
                      <AlgDiagram2D algCase={c} size={62} />
                    </div>
                    <div className="min-w-0 flex-1 flex flex-col gap-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-[14px] font-bold text-[#1F2937] truncate">
                            {c.name}
                          </h3>
                          <div className="text-[11.5px] font-medium text-[#64748B]">
                            {c.category} · {c.difficulty} · {c.probability}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleFavorite(c.id);
                            }}
                            className="p-1 text-[#94A3B8] hover:text-[#D97706] cursor-pointer"
                            title="Toggle favorite"
                          >
                            <Star
                              className={`w-4 h-4 ${
                                isFav ? 'fill-[#F59E0B] text-[#D97706]' : ''
                              }`}
                            />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleLearned(c.id);
                            }}
                            className={`p-1 cursor-pointer ${
                              isLearned ? 'text-[#0E9F58]' : 'text-[#94A3B8] hover:text-[#0E9F58]'
                            }`}
                            title="Toggle learned"
                          >
                            <Check className="w-4 h-4" strokeWidth={2.6} />
                          </button>
                        </div>
                      </div>

                      <div className="font-mono text-[12px] font-bold text-[#B45A00] leading-snug line-clamp-2 mt-0.5">
                        {c.alg}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Detailed Case Inspector Drawer (overlay on mobile, docked rail on desktop) */}
      {selected && (
        <>
          <div
            className="lg:hidden fixed inset-0 bg-[#1E293B]/35 z-40"
            onClick={() => setSelected(null)}
          />
          <aside className="clay-panel fixed inset-y-0 right-0 z-50 lg:static lg:z-auto w-[90vw] max-w-[395px] shrink-0 h-full overflow-y-auto border-l border-white/75 p-5 sm:p-6 flex flex-col gap-4 shadow-2xl lg:shadow-none">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[12px] text-[#B45A00] font-bold">
                {selected.group} · {selected.category}
              </div>
              <h2 className="font-display text-2xl font-bold text-[#1F2937] mt-0.5">
                {selected.name}
              </h2>
              <div className="text-[12.5px] font-medium text-[#64748B] mt-0.5">
                {selected.difficulty} · Probability {selected.probability}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="clay-btn p-2 rounded-xl cursor-pointer"
              aria-label="Close detail panel"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="clay-inset flex justify-center py-5">
            <div className="clay-tile-frame">
              <AlgDiagram2D algCase={selected} size={136} />
            </div>
          </div>

          <div>
            <div className="text-[11.5px] font-bold uppercase tracking-wider text-[#64748B] mb-1.5 px-0.5">
              Primary Algorithm
            </div>
            <div className="clay-card-sm font-mono text-[15px] font-bold text-[#B45A00] leading-relaxed px-4 py-3 select-all">
              {selected.alg}
            </div>
          </div>

          {selected.altAlgs && selected.altAlgs.length > 0 && (
            <div>
              <div className="text-[11.5px] font-bold uppercase tracking-wider text-[#64748B] mb-1.5 px-0.5">
                Alternative Algorithm
              </div>
              <div className="flex flex-col gap-1.5">
                {selected.altAlgs.map((alt, i) => (
                  <div
                    key={i}
                    className="clay-inset font-mono text-[13px] font-semibold text-[#334155] px-3.5 py-2 select-all"
                  >
                    {alt}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onWatchIn3D(selected)}
              className="clay-btn-primary flex items-center justify-center gap-2 py-2.5 px-3 text-[13px] rounded-2xl cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" strokeWidth={2.4} />
              Watch in 3D
            </button>
            <button
              type="button"
              onClick={() => onPracticeCase(selected)}
              className="clay-btn flex items-center justify-center gap-2 py-2.5 px-3 text-[13px] rounded-2xl cursor-pointer"
            >
              <Target className="w-3.5 h-3.5 text-[#D97706]" />
              Drill Case
            </button>
          </div>

          <div className="clay-card-sm p-4 flex flex-col gap-3.5 text-[13px] leading-relaxed">
            <div>
              <div className="text-[#1F2937] font-bold mb-0.5">Overview</div>
              <p className="text-[#526179]">{selected.description}</p>
            </div>
            <div className="border-t border-[#CBD5E1]/60 pt-3">
              <div className="text-[#1F2937] font-bold mb-0.5">How to Recognize</div>
              <p className="text-[#526179]">{selected.recognition}</p>
            </div>
            <div className="border-t border-[#CBD5E1]/60 pt-3">
              <div className="text-[#1F2937] font-bold mb-0.5">Finger Trick Execution</div>
              <p className="text-[#526179]">{selected.fingerTrickTip}</p>
            </div>
          </div>

          <div className="flex gap-2.5 mt-auto pt-2">
            <button
              type="button"
              onClick={() => onToggleLearned(selected.id)}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 text-[13px] font-bold rounded-2xl cursor-pointer ${
                learnedIds.includes(selected.id) ? 'clay-btn-green' : 'clay-btn'
              }`}
            >
              <Check className="w-4 h-4" strokeWidth={2.6} />
              {learnedIds.includes(selected.id) ? 'Learned' : 'Mark Learned'}
            </button>
            <button
              type="button"
              onClick={() => onToggleFavorite(selected.id)}
              className={`px-4 py-2.5 text-[13px] font-bold rounded-2xl cursor-pointer flex items-center gap-1.5 ${
                favoriteIds.includes(selected.id) ? 'clay-card-active text-[#B45A00]' : 'clay-btn'
              }`}
            >
              <Star
                className={`w-4 h-4 ${
                  favoriteIds.includes(selected.id) ? 'fill-[#F59E0B] text-[#D97706]' : ''
                }`}
              />
              Save
            </button>
          </div>
        </aside>
        </>
      )}
    </div>
  );
}
