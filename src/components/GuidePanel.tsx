import { Check, Play, RotateCcw } from 'lucide-react';
import type { GuideStep } from '../data/beginnerGuide';
import { useFirebase } from '../lib/FirebaseContext';

interface GuidePanelProps {
  activeStepIdx: number;
  onSelectStep: (idx: number) => void;
  completedSteps: number[];
  onToggleComplete: (stepNum: number) => void;
  onDemoStep: (step: GuideStep) => void;
  onResetDemo: (step: GuideStep) => void;
}

export function GuidePanel({
  activeStepIdx,
  onSelectStep,
  completedSteps,
  onToggleComplete,
  onDemoStep,
  onResetDemo,
}: GuidePanelProps) {
  const { guideSteps } = useFirebase();
  const step = guideSteps[activeStepIdx] ?? guideSteps[0];
  const isDone = completedSteps.includes(step.step);
  const progressPct = Math.round((completedSteps.length / Math.max(1, guideSteps.length)) * 100);

  return (
    <aside className="clay-panel w-full flex-1 min-h-0 overflow-y-auto border-t lg:border-t-0 lg:border-l border-white/75 p-4 sm:p-5 flex flex-col gap-4 sm:gap-5 lg:w-[410px] lg:h-full lg:flex-none">
      <div>
        <div className="flex items-baseline justify-between">
          <h2 className="font-display text-lg lg:text-xl font-bold text-[#1F2937]">Beginner Guide</h2>
          <span className="font-mono text-[12px] font-bold text-[#526179] tabular-nums">
            {completedSteps.length}/{guideSteps.length} · {progressPct}%
          </span>
        </div>
        <div className="clay-inset h-3 rounded-full overflow-hidden mt-2.5 p-0.5">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#FFC152] to-[#F59418] transition-all duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Chapter selector list */}
      <div className="clay-inset p-2 flex flex-col gap-1.5">
        {guideSteps.map((s, idx) => {
          const active = idx === activeStepIdx;
          const done = completedSteps.includes(s.step);
          return (
            <button
              key={s.step}
              type="button"
              onClick={() => onSelectStep(idx)}
              className={`flex items-center justify-between gap-3 py-2.5 px-3 rounded-2xl text-left transition-all cursor-pointer ${
                active ? 'clay-card-active' : 'hover:bg-white/60 text-[#334155]'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={`font-mono text-[11.5px] font-bold w-5 tabular-nums ${
                    active ? 'text-[#B45A00]' : 'text-[#64748B]'
                  }`}
                >
                  0{s.step}
                </span>
                <span className={`text-[13px] font-bold truncate ${active ? 'text-[#1F2937]' : 'text-[#334155]'}`}>
                  {s.title}
                </span>
              </div>
              {done && <Check className="w-4 h-4 text-[#0E9F58] shrink-0" strokeWidth={2.8} />}
            </button>
          );
        })}
      </div>

      {/* Active step detail */}
      <div className="flex flex-col gap-4">
        <div className="clay-card p-4">
          <div className="text-[12px] text-[#B45A00] font-bold">
            Step {step.step} of {guideSteps.length}
          </div>
          <h3 className="font-display text-xl font-bold text-[#1F2937] mt-0.5">{step.title}</h3>
          <p className="text-[13px] font-medium text-[#526179] mt-1">{step.goal}</p>
          <p className="text-[13px] text-[#334155] leading-relaxed mt-2.5">{step.summary}</p>
        </div>

        {/* Live 3D demo buttons */}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => onDemoStep(step)}
            className="clay-btn-primary flex-1 flex items-center justify-center gap-2 py-2.5 px-3 text-[13px] rounded-2xl cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" strokeWidth={2.4} />
            Animate on 3D Cube
          </button>
          <button
            type="button"
            onClick={() => onResetDemo(step)}
            className="clay-btn p-2.5 rounded-2xl cursor-pointer"
            title="Reset chapter example"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>

        {step.keyAlgorithm && (
          <div className="clay-card-sm p-4">
            <div className="flex items-baseline justify-between mb-1">
              <span className="text-[12.5px] font-bold text-[#1F2937]">
                {step.keyAlgorithm.name}
              </span>
              <span className="text-[11px] font-semibold text-[#64748B]">Key algorithm</span>
            </div>
            <div className="font-mono text-[15px] font-bold text-[#B45A00] tracking-wide">
              {step.keyAlgorithm.alg}
            </div>
            <p className="text-[12px] text-[#526179] mt-1.5">{step.keyAlgorithm.note}</p>
          </div>
        )}

        <div className="clay-inset p-4">
          <div className="text-[12.5px] font-bold text-[#1F2937] mb-2">Key Tips</div>
          <ul className="flex flex-col gap-2 text-[12.5px] text-[#475569] leading-relaxed">
            {step.tips.map((tip, ti) => (
              <li key={ti} className="flex gap-2.5">
                <span className="text-[#D97706] font-bold select-none">•</span>
                <span>{tip}</span>
              </li>
            ))}
          </ul>
        </div>

        <button
          type="button"
          onClick={() => onToggleComplete(step.step)}
          className={`flex items-center justify-center gap-2 py-2.5 px-4 text-[13px] font-bold rounded-2xl cursor-pointer ${
            isDone ? 'clay-btn-green' : 'clay-btn'
          }`}
        >
          <Check className="w-4 h-4" strokeWidth={2.6} />
          {isDone ? 'Completed' : 'Mark Step Complete'}
        </button>
      </div>
    </aside>
  );
}
