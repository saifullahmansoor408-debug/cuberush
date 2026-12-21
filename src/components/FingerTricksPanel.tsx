import { ChevronLeft, ChevronRight, Play, Repeat } from 'lucide-react';
import type { FingerTrickLesson } from '../data/fingerTricks';
import { useFirebase } from '../lib/FirebaseContext';

interface FingerTricksPanelProps {
  activeLessonId: string;
  onSelectLesson: (lesson: FingerTrickLesson) => void;
  stepIdx: number;
  onStepChange: (idx: number) => void;
  onPerformMove: (lesson: FingerTrickLesson, stepIndex: number) => void;
  onPlayFullSequence: (lesson: FingerTrickLesson) => void;
}

export function FingerTricksPanel({
  activeLessonId,
  onSelectLesson,
  stepIdx,
  onStepChange,
  onPerformMove,
  onPlayFullSequence,
}: FingerTricksPanelProps) {
  const { fingerTricks } = useFirebase();
  const lesson = fingerTricks.find((l) => l.id === activeLessonId) ?? fingerTricks[0];
  const step = lesson.steps[stepIdx] ?? lesson.steps[0];

  return (
    <aside className="clay-panel w-full flex-1 min-h-0 overflow-y-auto border-t lg:border-t-0 lg:border-l border-white/75 p-4 sm:p-5 flex flex-col gap-4 sm:gap-5 lg:w-[395px] lg:h-full lg:flex-none">
      <div className="hidden lg:block">
        <h2 className="font-display text-xl font-bold text-[#1F2937]">3D Finger Tricks</h2>
        <p className="text-[12.5px] text-[#526179] mt-0.5 leading-relaxed">
          Inspect glowing push vectors anchored directly on the 3D cube. Amber guides show right hand; sky blue shows left hand.
        </p>
      </div>

      {/* Lesson selector */}
      <div className="clay-inset p-2 flex flex-col gap-1.5 max-h-[245px] overflow-y-auto">
        {fingerTricks.map((l) => {
          const active = l.id === lesson.id;
          return (
            <button
              key={l.id}
              type="button"
              onClick={() => onSelectLesson(l)}
              className={`flex items-center justify-between gap-2 py-2.5 px-3 rounded-2xl text-left transition-all cursor-pointer ${
                active ? 'clay-card-active' : 'hover:bg-white/60 text-[#334155]'
              }`}
            >
              <div className="min-w-0">
                <div className={`text-[13px] font-bold truncate ${active ? 'text-[#B45A00]' : 'text-[#1F2937]'}`}>
                  {l.title}
                </div>
                <div className="text-[11px] font-medium text-[#64748B]">
                  {l.category} · {l.difficulty}
                </div>
              </div>
              <span className="font-mono text-[11.5px] font-bold text-[#334155] shrink-0">{l.notation}</span>
            </button>
          );
        })}
      </div>

      {/* Active step focus */}
      <div className="flex flex-col gap-3.5">
        <div className="clay-card p-4">
          <div className="flex items-center justify-between text-[12px] font-bold">
            <span className="text-[#64748B]">
              Step {stepIdx + 1} of {lesson.steps.length}
            </span>
            <span
              className={
                step.hand === 'R' ? 'text-[#B45A00]' : 'text-[#0284C7]'
              }
            >
              {step.hand === 'R' ? 'Right Hand' : 'Left Hand'} · {step.label}
            </span>
          </div>
          <h3 className="font-display text-xl font-bold text-[#1F2937] mt-1.5">
            {lesson.title}
          </h3>
          <p className="text-[13px] text-[#475569] leading-relaxed mt-1">{step.action}</p>
        </div>

        {/* Step playback */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={lesson.steps.length <= 1}
            onClick={() => onStepChange((stepIdx - 1 + lesson.steps.length) % lesson.steps.length)}
            className="clay-btn p-2.5 rounded-2xl cursor-pointer"
            title="Previous beat"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onPerformMove(lesson, stepIdx)}
            className="clay-btn-primary flex-1 flex items-center justify-center gap-2 py-2.5 px-3 text-[13px] rounded-2xl cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" strokeWidth={2.4} />
            Trigger {step.move}
          </button>
          <button
            type="button"
            disabled={lesson.steps.length <= 1}
            onClick={() => onStepChange((stepIdx + 1) % lesson.steps.length)}
            className="clay-btn p-2.5 rounded-2xl cursor-pointer"
            title="Next beat"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => onPlayFullSequence(lesson)}
          className="clay-btn flex items-center justify-center gap-2 py-2.5 px-3 text-[12.5px] rounded-2xl cursor-pointer"
        >
          <Repeat className="w-3.5 h-3.5 text-[#D97706]" />
          Play Full Sequence ({lesson.notation})
        </button>

        <div className="clay-card-sm p-4 flex flex-col gap-3 text-[12.5px]">
          <div>
            <span className="text-[#1F2937] font-bold block mb-0.5">Home Grip</span>
            <span className="text-[#526179] leading-relaxed">{lesson.gripNote}</span>
          </div>
          <div className="border-t border-[#CBD5E1]/60 pt-2.5">
            <span className="text-[#1F2937] font-bold block mb-0.5">Why It Matters</span>
            <span className="text-[#526179] leading-relaxed">{lesson.whyItMatters}</span>
          </div>
        </div>
      </div>
    </aside>
  );
}
