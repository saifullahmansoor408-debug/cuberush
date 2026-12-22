import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Loader2,
  Orbit,
  Paintbrush,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Undo2,
} from 'lucide-react';
import { countFaceColor } from '../cube/cubeEngine';
import {
  COLOR_HEX,
  COLOR_NAME,
  type CubeColor,
  type PaintedColor,
  type StickerState,
} from '../cube/types';
import { isValidCategoryName } from '../lib/firebaseSync';

export type CreatorStep = 1 | 2 | 3;

const PALETTE: PaintedColor[] = ['Y', 'W', 'G', 'B', 'R', 'O'];
const REGIONS = ['Asia', 'Europe', 'Americas', 'Africa', 'Oceania'] as const;

interface PatternCreatorPanelProps {
  step: CreatorStep;
  stickers: StickerState[];
  frontPreview: PaintedColor[];
  paintMode: boolean;
  onTogglePaintMode: (enabled: boolean) => void;
  activeColor: PaintedColor;
  onSelectColor: (c: PaintedColor) => void;
  canUndo: boolean;
  onUndo: () => void;
  onResetSolved: () => void;
  generating: boolean;
  generateError: string | null;
  generatedMoves: string[];
  generatedDurationMs: number;
  previewStepIdx: number;
  previewActiveIdx: number | null;
  previewPlaying: boolean;
  onPreviewPlayPause: () => void;
  onPreviewStepBack: () => void;
  onPreviewStepForward: () => void;
  onPreviewJumpToStep: (idx: number) => void;
  onPreviewResetSolved: () => void;
  onNextFromDraw: () => void;
  onBackToDraw: () => void;
  onNextFromSteps: () => void;
  onBackToSteps: () => void;
  onCancel: () => void;
  availableCategories: string[];
  onSavePattern: (data: {
    name: string;
    category: string;
    isNewCategory: boolean;
    region?: (typeof REGIONS)[number];
    description: string;
  }) => Promise<void>;
  saving: boolean;
  saveError: string | null;
}

function MiniFrontGrid({
  colors,
  sizeClass = 'w-14 h-14',
}: {
  colors: PaintedColor[];
  sizeClass?: string;
}) {
  return (
    <div
      className={`clay-tile-frame grid grid-cols-3 gap-[2.5px] shrink-0 ${sizeClass}`}
      aria-hidden="true"
    >
      {colors.map((c, idx) => (
        <span
          key={idx}
          className="rounded-[3px] border border-black/15"
          style={{ backgroundColor: COLOR_HEX[c] }}
        />
      ))}
    </div>
  );
}

export function PatternCreatorPanel({
  step,
  stickers,
  frontPreview,
  paintMode,
  onTogglePaintMode,
  activeColor,
  onSelectColor,
  canUndo,
  onUndo,
  onResetSolved,
  generating,
  generateError,
  generatedMoves,
  generatedDurationMs,
  previewStepIdx,
  previewActiveIdx,
  previewPlaying,
  onPreviewPlayPause,
  onPreviewStepBack,
  onPreviewStepForward,
  onPreviewJumpToStep,
  onPreviewResetSolved,
  onNextFromDraw,
  onBackToDraw,
  onNextFromSteps,
  onBackToSteps,
  onCancel,
  availableCategories,
  onSavePattern,
  saving,
  saveError,
}: PatternCreatorPanelProps) {
  const [copied, setCopied] = useState(false);

  // Step 3 form state
  const [name, setName] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>(
    availableCategories[0] ?? 'Classic'
  );
  const [addingNewCat, setAddingNewCat] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [region, setRegion] = useState<(typeof REGIONS)[number]>('Asia');
  const [description, setDescription] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const counts = useMemo(() => countFaceColor(stickers), [stickers]);
  const allBalanced = PALETTE.every((c) => counts[c] === 9);
  const algString = useMemo(() => generatedMoves.join(' '), [generatedMoves]);

  const effectiveCategory = addingNewCat ? newCategoryName.trim() : selectedCategory;

  const isExistingCategory = useMemo(
    () =>
      availableCategories.some(
        (cat) => cat.toLowerCase() === effectiveCategory.toLowerCase()
      ),
    [availableCategories, effectiveCategory]
  );

  const handleCopyAlg = () => {
    if (!algString) return;
    navigator.clipboard
      ?.writeText(algString)
      .then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      })
      .catch(() => {});
  };

  const handleSubmitSave = async () => {
    setLocalError(null);
    const trimmedName = name.trim();
    if (!trimmedName) {
      setLocalError('Please enter a name for the pattern.');
      return;
    }
    if (trimmedName.length > 100) {
      setLocalError('Pattern name must be 100 characters or fewer.');
      return;
    }
    if (!effectiveCategory) {
      setLocalError('Please select a category or create a new one.');
      return;
    }
    if (!isValidCategoryName(effectiveCategory)) {
      setLocalError(
        'Category name must be 1–40 characters (letters, numbers, spaces, &, or -).'
      );
      return;
    }
    const finalDesc =
      description.trim() ||
      `Custom 3x3 cube pattern (${generatedMoves.length} moves from solved).`;

    const matchedExisting = availableCategories.find(
      (cat) => cat.toLowerCase() === effectiveCategory.toLowerCase()
    );

    await onSavePattern({
      name: trimmedName,
      category: matchedExisting ?? effectiveCategory,
      isNewCategory: addingNewCat && !isExistingCategory,
      region: (matchedExisting ?? effectiveCategory) === 'Flags' ? region : undefined,
      description: finalDesc.slice(0, 400),
    });
  };

  const stepsMeta: Array<{ num: CreatorStep; label: string }> = [
    { num: 1, label: 'Draw' },
    { num: 2, label: 'Steps' },
    { num: 3, label: 'Save' },
  ];

  const totalMoves = generatedMoves.length;
  const isAtEnd = totalMoves > 0 && previewStepIdx >= totalMoves;
  const progressPct = totalMoves > 0 ? Math.round((previewStepIdx / totalMoves) * 100) : 0;

  return (
    <aside className="clay-panel w-full flex-1 min-h-0 overflow-y-auto border-t lg:border-t-0 lg:border-l border-white/75 p-4 sm:p-5 flex flex-col gap-3.5 lg:w-[410px] lg:h-full lg:flex-none">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 shrink-0">
        <div>
          <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#B45A00]">
            Admin Studio
          </span>
          <h2 className="font-display text-[19px] font-bold text-[#1F2937] leading-tight">
            Create New Pattern
          </h2>
        </div>
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="clay-btn flex items-center gap-1 px-2.5 py-1.5 text-[11.5px] rounded-xl cursor-pointer shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Cancel
        </button>
      </div>

      {/* Stepper */}
      <div className="clay-inset grid grid-cols-3 gap-1 p-1 rounded-2xl shrink-0">
        {stepsMeta.map((s) => {
          const active = step === s.num;
          const done = step > s.num;
          return (
            <div
              key={s.num}
              className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-xl text-[11.5px] font-bold transition-all ${
                active
                  ? 'clay-btn-primary'
                  : done
                  ? 'clay-card-active text-[#B45A00]'
                  : 'text-[#64748B]'
              }`}
            >
              {done ? (
                <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2.8} />
              ) : (
                <span className="font-mono text-[10.5px]">{s.num}.</span>
              )}
              <span>{s.label}</span>
            </div>
          );
        })}
      </div>

      {/* STEP 1: DRAW PATTERN ON SOLVED CUBE */}
      {step === 1 && (
        <div className="flex flex-col gap-3.5 flex-1">
          <div className="clay-card p-3.5 flex items-center gap-3">
            <MiniFrontGrid colors={frontPreview} sizeClass="w-14 h-14" />
            <div className="min-w-0 flex-1">
              <div className="text-[12.5px] font-bold text-[#1F2937]">
                Draw on the solved cube
              </div>
              <p className="text-[11.5px] text-[#526179] leading-snug mt-0.5">
                Pick a color below and tap stickers on any face. Centers stay fixed so the pattern is solvable.
              </p>
            </div>
          </div>

          {/* Paint / Rotate toggle + Undo / Reset */}
          <div className="flex items-center justify-between gap-2">
            <div className="clay-inset flex items-center gap-1 p-1 rounded-2xl">
              <button
                type="button"
                onClick={() => onTogglePaintMode(true)}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-bold rounded-xl transition-all cursor-pointer ${
                  paintMode ? 'clay-card-sm text-[#1F2937]' : 'text-[#64748B] hover:text-[#1F2937]'
                }`}
              >
                <Paintbrush className="w-3.5 h-3.5" />
                Paint
              </button>
              <button
                type="button"
                onClick={() => onTogglePaintMode(false)}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-bold rounded-xl transition-all cursor-pointer ${
                  !paintMode ? 'clay-card-sm text-[#1F2937]' : 'text-[#64748B] hover:text-[#1F2937]'
                }`}
              >
                <Orbit className="w-3.5 h-3.5" />
                Rotate
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onUndo}
                disabled={!canUndo}
                className="clay-btn flex items-center gap-1 px-2.5 py-2 text-[11.5px] rounded-xl cursor-pointer disabled:opacity-45"
                title="Undo last painted sticker"
              >
                <Undo2 className="w-3.5 h-3.5" />
                Undo
              </button>
              <button
                type="button"
                onClick={onResetSolved}
                className="clay-btn flex items-center gap-1 px-2.5 py-2 text-[11.5px] rounded-xl cursor-pointer"
                title="Reset back to solved cube"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Solved
              </button>
            </div>
          </div>

          {/* 6-Color Palette */}
          <div>
            <div className="flex items-center justify-between mb-2 px-0.5 text-[11.5px] font-semibold">
              <span className="text-[#526179]">Sticker Color</span>
              <span className={allBalanced ? 'text-[#0E9F58]' : 'text-[#DC2626]'}>
                {allBalanced ? 'Balanced (9 each)' : 'Need 9 of each color'}
              </span>
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {PALETTE.map((c: CubeColor) => {
                if (c === 'BLANK') return null;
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

          {generateError && (
            <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-[#FFE9ED] border border-[#F43F5E]/30 shadow-sm text-[12px] font-medium text-[#9F1239]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#E11D48]" />
              <span>{generateError}</span>
            </div>
          )}

          <div className="mt-auto pt-1">
            <button
              type="button"
              onClick={onNextFromDraw}
              disabled={generating}
              className="clay-btn-primary w-full flex items-center justify-center gap-2 py-3 px-4 text-[13.5px] rounded-2xl cursor-pointer disabled:opacity-75"
            >
              {generating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Generating Pattern Algorithm...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Next: Generate Steps</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: GENERATED ALGORITHM & LIVE PREVIEW */}
      {step === 2 && (
        <div className="flex flex-col gap-3.5 flex-1">
          <div className="clay-card p-3.5 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[12px] font-bold text-[#065F46]">
                <CheckCircle2 className="w-4 h-4 text-[#16A34A]" />
                <span>Verified Solved → Pattern</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="clay-card-sm px-2 py-0.5 font-mono text-[11px] font-bold text-[#B45A00] tabular-nums">
                  {totalMoves} moves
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
            </div>

            <div className="clay-inset px-3 py-2.5 rounded-2xl font-mono text-[12.5px] font-bold text-[#1F2937] tracking-wide leading-relaxed select-all">
              {algString}
            </div>

            <div className="text-[11px] font-mono text-[#64748B] flex items-center justify-between px-0.5">
              <span>
                Step {previewStepIdx} / {totalMoves}
              </span>
              <span>Computed in {generatedDurationMs}ms</span>
            </div>

            <div className="clay-inset w-full h-2 rounded-full overflow-hidden p-0.5">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#FFC152] to-[#F59418] transition-all duration-200"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {/* Playback controls */}
            <div className="grid grid-cols-[auto_auto_1fr_auto] items-center gap-1.5">
              <button
                type="button"
                onClick={onPreviewResetSolved}
                className="clay-btn p-2 rounded-xl cursor-pointer"
                title="Reset to solved (0)"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onPreviewStepBack}
                disabled={previewStepIdx <= 0}
                className="clay-btn p-2 rounded-xl cursor-pointer disabled:opacity-45"
                title="Previous step"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onPreviewPlayPause}
                className="clay-btn-primary flex items-center justify-center gap-1.5 py-2 px-3 text-[12.5px] rounded-xl cursor-pointer"
              >
                {previewPlaying ? (
                  <>
                    <Pause className="w-3.5 h-3.5" />
                    <span>Pause</span>
                  </>
                ) : isAtEnd ? (
                  <>
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Replay</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>{previewStepIdx === 0 ? 'Preview' : 'Resume'}</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onPreviewStepForward}
                disabled={isAtEnd}
                className="clay-btn p-2 rounded-xl cursor-pointer disabled:opacity-45"
                title="Next step"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Tappable move chips */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between px-0.5 text-[11.5px]">
              <span className="font-bold uppercase tracking-wider text-[#526179]">
                Generated Moves
              </span>
              <span className="text-[#64748B]">Tap any move</span>
            </div>
            <div className="grid grid-cols-4 sm:grid-cols-5 lg:grid-cols-4 gap-1.5">
              {generatedMoves.map((mv, i) => {
                const isActive =
                  previewActiveIdx !== null
                    ? i === previewActiveIdx
                    : (previewPlaying && i === previewStepIdx) ||
                      (!previewPlaying && i === previewStepIdx - 1);
                const isDone = !isActive && i < previewStepIdx;
                return (
                  <button
                    key={`${mv}-${i}`}
                    type="button"
                    onClick={() => onPreviewJumpToStep(i + 1)}
                    className={`flex flex-col items-center justify-center py-1.5 px-1 rounded-xl font-mono transition-all cursor-pointer ${
                      isActive
                        ? 'clay-btn-primary scale-105 ring-2 ring-[#F59418]/50'
                        : isDone
                        ? 'clay-card-active text-[#B45A00]'
                        : 'clay-key'
                    }`}
                  >
                    <span
                      className={`text-[9px] font-bold leading-none tabular-nums mb-0.5 ${
                        isActive ? 'text-[#3A1F00]/70' : isDone ? 'text-[#B45A00]/75' : 'text-[#64748B]'
                      }`}
                    >
                      {i + 1}
                    </span>
                    <span className="text-[13px] font-bold leading-tight">{mv}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-auto pt-1 grid grid-cols-[auto_1fr] gap-2">
            <button
              type="button"
              onClick={onBackToDraw}
              className="clay-btn flex items-center justify-center gap-1 px-3.5 py-2.5 text-[12.5px] rounded-2xl cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Edit
            </button>
            <button
              type="button"
              onClick={onNextFromSteps}
              className="clay-btn-primary flex items-center justify-center gap-2 py-2.5 px-4 text-[13.5px] rounded-2xl cursor-pointer"
            >
              <span>Next: Details</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: NAME, CATEGORY (OR NEW CATEGORY) & SAVE */}
      {step === 3 && (
        <div className="flex flex-col gap-3.5 flex-1">
          {/* Card Preview */}
          <div className="clay-card p-3.5 flex items-center gap-3">
            <MiniFrontGrid colors={frontPreview} sizeClass="w-16 h-16" />
            <div className="min-w-0 flex-1">
              <div className="text-[14px] font-bold text-[#1F2937] truncate">
                {name.trim() || 'Untitled Pattern'}
              </div>
              <div className="text-[11.5px] font-medium text-[#64748B] truncate mt-0.5">
                {effectiveCategory || 'Select category'}
                <span className="text-[#B45A00] font-bold"> · {totalMoves} moves</span>
              </div>
              {addingNewCat && effectiveCategory && !isExistingCategory && (
                <span className="inline-block mt-1 px-2 py-0.5 text-[10px] font-bold rounded-md bg-[#E6FAF0] text-[#065F46]">
                  New category will be published
                </span>
              )}
            </div>
          </div>

          {/* Pattern Name */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[11.5px] font-bold text-[#526179] px-0.5">
              Pattern Name *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setLocalError(null);
              }}
              maxLength={100}
              placeholder="e.g. Diamond Cross, Crescent Star..."
              className="clay-input w-full px-3.5 py-2.5 text-[13px] rounded-2xl"
            />
          </div>

          {/* Category Picker + Inline Add New Category */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between px-0.5">
              <label className="text-[11.5px] font-bold text-[#526179]">
                Category *
              </label>
              <button
                type="button"
                onClick={() => {
                  setAddingNewCat((prev) => !prev);
                  setLocalError(null);
                }}
                className="text-[11.5px] font-bold text-[#B45A00] hover:text-[#92400E] flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {addingNewCat ? 'Use Existing' : 'New Category'}
              </button>
            </div>

            {addingNewCat ? (
              <div className="flex flex-col gap-1">
                <input
                  type="text"
                  value={newCategoryName}
                  onChange={(e) => {
                    setNewCategoryName(e.target.value);
                    setLocalError(null);
                  }}
                  maxLength={40}
                  placeholder="Enter new category name (e.g. Pro Tricks)"
                  className="clay-input w-full px-3.5 py-2.5 text-[13px] rounded-2xl"
                />
                <span className="text-[10.5px] text-[#64748B] px-1">
                  This category will appear for all users in the Patterns tab.
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {availableCategories.map((cat) => {
                  const active = selectedCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setSelectedCategory(cat);
                        setLocalError(null);
                      }}
                      className={`px-3 py-1.5 text-[12px] rounded-xl cursor-pointer transition-all ${
                        active ? 'clay-btn-primary' : 'clay-btn'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Optional Region when Flags category selected */}
          {!addingNewCat && selectedCategory === 'Flags' && (
            <div className="flex flex-col gap-1.5">
              <label className="text-[11.5px] font-bold text-[#526179] px-0.5">
                Region
              </label>
              <div className="flex flex-wrap gap-1.5">
                {REGIONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRegion(r)}
                    className={`px-2.5 py-1 text-[11.5px] font-bold rounded-xl cursor-pointer ${
                      region === r ? 'clay-card-active text-[#B45A00]' : 'clay-btn text-[#475569]'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Description */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[11.5px] font-bold text-[#526179] px-0.5">
              Description <span className="font-normal text-[#94A3B8]">(optional)</span>
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={400}
              rows={2}
              placeholder="Short note about this pattern..."
              className="clay-input w-full px-3.5 py-2 text-[12.5px] rounded-2xl resize-none"
            />
          </div>

          {(localError || saveError) && (
            <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-[#FFE9ED] border border-[#F43F5E]/30 shadow-sm text-[12px] font-medium text-[#9F1239]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#E11D48]" />
              <span>{localError || saveError}</span>
            </div>
          )}

          <div className="mt-auto pt-1 grid grid-cols-[auto_1fr] gap-2">
            <button
              type="button"
              onClick={onBackToSteps}
              disabled={saving}
              className="clay-btn flex items-center justify-center gap-1 px-3.5 py-2.5 text-[12.5px] rounded-2xl cursor-pointer disabled:opacity-50"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>
            <button
              type="button"
              onClick={handleSubmitSave}
              disabled={saving}
              className="clay-btn-primary flex items-center justify-center gap-2 py-2.5 px-4 text-[13.5px] rounded-2xl cursor-pointer disabled:opacity-75"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>Publish Pattern</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}
