import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Trash2 } from 'lucide-react';
import type { SolveRecord } from '../cube/types';
import { useFirebase } from '../lib/FirebaseContext';
import {
  calculateAoN,
  effectiveTimeMs,
  formatTime,
  getBestAoN,
  getBestSingle,
  getMean,
} from '../lib/storage';

interface StatsViewProps {
  solves: SolveRecord[];
  learnedIds: string[];
  onDeleteSolve: (id: string) => void;
  onClearSolves: () => void;
}

export function StatsView({
  solves,
  learnedIds,
  onDeleteSolve,
  onClearSolves,
}: StatsViewProps) {
  const { ollCases, pllCases } = useFirebase();
  const bestSingle = getBestSingle(solves);
  const bestAo5 = getBestAoN(solves, 5);
  const bestAo12 = getBestAoN(solves, 12);
  const mean = getMean(solves);

  const ollLearned = ollCases.filter((c) => learnedIds.includes(c.id)).length;
  const pllLearned = pllCases.filter((c) => learnedIds.includes(c.id)).length;

  // Trend chart data (chronological order)
  const trendData = useMemo(() => {
    const chrono = [...solves].reverse();
    return chrono.map((s, idx) => {
      const eff = effectiveTimeMs(s);
      const historyUpToHere = chrono.slice(0, idx + 1).reverse();
      const ao5 = calculateAoN(historyUpToHere, 5);
      return {
        index: idx + 1,
        time: Number.isFinite(eff) ? Number((eff / 1000).toFixed(2)) : null,
        ao5: ao5 !== null && Number.isFinite(ao5) ? Number((ao5 / 1000).toFixed(2)) : null,
      };
    });
  }, [solves]);

  // Histogram distribution buckets
  const distData = useMemo(() => {
    const valid = solves.map(effectiveTimeMs).filter(Number.isFinite).map((ms) => ms / 1000);
    if (valid.length === 0) return [];
    const min = Math.floor(Math.min(...valid));
    const max = Math.ceil(Math.max(...valid));
    const span = Math.max(1, max - min);
    const step = span <= 10 ? 2 : span <= 25 ? 5 : 10;
    const buckets: Array<{ range: string; count: number }> = [];
    for (let b = Math.floor(min / step) * step; b <= max; b += step) {
      const count = valid.filter((v) => v >= b && v < b + step).length;
      if (count > 0 || buckets.length > 0) {
        buckets.push({ range: `${b}–${b + step}s`, count });
      }
    }
    return buckets;
  }, [solves]);

  const exportCSV = () => {
    const header = 'Index,Time(s),Penalty,Scramble,Date\n';
    const rows = [...solves]
      .reverse()
      .map(
        (s, i) =>
          `${i + 1},${(s.timeMs / 1000).toFixed(3)},${s.penalty},"${s.scramble}","${new Date(
            s.timestamp
          ).toISOString()}"`
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cuberush-solves-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#E7ECF5] px-4 sm:px-6 lg:px-10 py-5 sm:py-8">
      <div className="max-w-[1200px] mx-auto flex flex-col gap-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-2">
          <div>
            <h1 className="font-display text-2xl lg:text-3xl font-bold text-[#1F2937]">
              Statistics &amp; Personal Bests
            </h1>
            <p className="text-[13.5px] text-[#526179] mt-1">
              All timed solves, trimmed averages, and algorithm mastery saved automatically on this device.
            </p>
          </div>
          {solves.length > 0 && (
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={exportCSV}
                className="clay-btn flex items-center gap-1.5 px-4 py-2 text-[12.5px] rounded-2xl cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={onClearSolves}
                className="clay-btn-danger flex items-center gap-1.5 px-4 py-2 text-[12.5px] rounded-2xl cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear Session
              </button>
            </div>
          )}
        </div>

        {/* Clay KPI Cards */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3.5">
          {[
            { label: 'Best Single', value: bestSingle !== null ? formatTime(bestSingle) : '—', accent: true },
            { label: 'Best Ao5', value: bestAo5 !== null ? formatTime(bestAo5) : '—' },
            { label: 'Best Ao12', value: bestAo12 !== null ? formatTime(bestAo12) : '—' },
            { label: 'Session Mean', value: mean !== null ? formatTime(mean) : '—' },
            { label: 'Total Solves', value: String(solves.length) },
          ].map((stat) => (
            <div
              key={stat.label}
              className={`p-4 flex flex-col gap-1 ${stat.accent ? 'clay-card-active' : 'clay-card'}`}
            >
              <div className="text-[11.5px] font-bold uppercase tracking-wider text-[#64748B]">
                {stat.label}
              </div>
              <div
                className={`font-mono text-2xl sm:text-3xl font-bold tabular-nums ${
                  stat.accent ? 'text-[#B45A00]' : 'text-[#1F2937]'
                }`}
              >
                {stat.value}
              </div>
            </div>
          ))}
        </div>

        {/* Mastery Progress */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="clay-card p-5">
            <div className="flex items-baseline justify-between mb-2.5">
              <span className="text-[14px] font-bold text-[#1F2937]">OLL Mastery</span>
              <span className="font-mono text-[13px] font-bold text-[#526179] tabular-nums">
                {ollLearned} / {ollCases.length} ({Math.round((ollLearned / Math.max(1, ollCases.length)) * 100)}%)
              </span>
            </div>
            <div className="clay-inset h-3 rounded-full overflow-hidden p-0.5">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#FFC152] to-[#F59418] transition-all duration-300"
                style={{ width: `${(ollLearned / Math.max(1, ollCases.length)) * 100}%` }}
              />
            </div>
          </div>

          <div className="clay-card p-5">
            <div className="flex items-baseline justify-between mb-2.5">
              <span className="text-[14px] font-bold text-[#1F2937]">PLL Mastery</span>
              <span className="font-mono text-[13px] font-bold text-[#526179] tabular-nums">
                {pllLearned} / {pllCases.length} ({Math.round((pllLearned / Math.max(1, pllCases.length)) * 100)}%)
              </span>
            </div>
            <div className="clay-inset h-3 rounded-full overflow-hidden p-0.5">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#4AE390] to-[#1FB869] transition-all duration-300"
                style={{ width: `${(pllLearned / Math.max(1, pllCases.length)) * 100}%` }}
              />
            </div>
          </div>
        </div>

        {/* Charts */}
        {solves.length > 0 ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 clay-card p-5">
              <div className="flex items-baseline justify-between mb-4">
                <h2 className="font-display text-[16px] font-bold text-[#1F2937]">
                  Solve Progression &amp; Ao5
                </h2>
                <span className="text-[12px] font-semibold text-[#64748B]">Seconds</span>
              </div>
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trendData} margin={{ top: 6, right: 12, bottom: 0, left: -12 }}>
                    <CartesianGrid stroke="rgba(148,163,194,0.28)" vertical={false} />
                    <XAxis dataKey="index" stroke="#64748B" fontSize={11} tickLine={false} />
                    <YAxis stroke="#64748B" fontSize={11} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#F4F7FC',
                        border: '1px solid rgba(255,255,255,0.9)',
                        borderRadius: '14px',
                        color: '#1F2937',
                        boxShadow: '6px 6px 14px rgba(163,177,198,0.45)',
                        fontSize: '12px',
                        fontFamily: 'JetBrains Mono, monospace',
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="time"
                      name="Single"
                      stroke="#64748B"
                      strokeWidth={2}
                      dot={{ r: 3, fill: '#334155' }}
                      connectNulls
                    />
                    <Line
                      type="monotone"
                      dataKey="ao5"
                      name="Ao5"
                      stroke="#F59E0B"
                      strokeWidth={2.8}
                      dot={false}
                      connectNulls
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="clay-card p-5">
              <div className="flex items-baseline justify-between mb-4">
                <h2 className="font-display text-[16px] font-bold text-[#1F2937]">
                  Time Distribution
                </h2>
                <span className="text-[12px] font-semibold text-[#64748B]">Buckets</span>
              </div>
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={distData} margin={{ top: 6, right: 8, bottom: 0, left: -18 }}>
                    <CartesianGrid stroke="rgba(148,163,194,0.28)" vertical={false} />
                    <XAxis dataKey="range" stroke="#64748B" fontSize={11} tickLine={false} />
                    <YAxis stroke="#64748B" fontSize={11} tickLine={false} allowDecimals={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#F4F7FC',
                        border: '1px solid rgba(255,255,255,0.9)',
                        borderRadius: '14px',
                        color: '#1F2937',
                        boxShadow: '6px 6px 14px rgba(163,177,198,0.45)',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="count" name="Solves" fill="#F59E0B" radius={[8, 8, 2, 2]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        ) : (
          <div className="clay-card py-16 px-6 text-center">
            <h2 className="font-display text-lg font-bold text-[#1F2937]">
              No timed solves yet
            </h2>
            <p className="text-[13.5px] text-[#526179] mt-1.5 max-w-md mx-auto">
              In the Play tab, scramble the cube, hit Start Timer, and finish a solve to unlock your progression line chart, Ao5/Ao12 personal bests, and time distribution histogram.
            </p>
          </div>
        )}

        {/* Recent Solve Log Table */}
        {solves.length > 0 && (
          <div className="clay-card overflow-hidden">
            <div className="px-5 py-4 border-b border-[#CBD5E1]/60 flex items-center justify-between">
              <h2 className="font-display text-[15.5px] font-bold text-[#1F2937]">
                Solve History
              </h2>
              <span className="text-[12px] font-semibold text-[#64748B]">Latest {Math.min(25, solves.length)}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="text-[11.5px] uppercase tracking-wider text-[#64748B] border-b border-[#CBD5E1]/50">
                  <tr>
                    <th className="py-3 px-5 font-bold">#</th>
                    <th className="py-3 px-4 font-bold">Time</th>
                    <th className="py-3 px-4 font-bold">Scramble</th>
                    <th className="py-3 px-5 font-bold text-right">Date</th>
                    <th className="py-3 px-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#CBD5E1]/40">
                  {solves.slice(0, 25).map((s, idx) => {
                    const eff = effectiveTimeMs(s);
                    const isPB = bestSingle !== null && eff === bestSingle;
                    return (
                      <tr key={s.id} className="hover:bg-white/45 transition-colors">
                        <td className="py-3 px-5 font-mono font-semibold text-[#64748B] tabular-nums">
                          {solves.length - idx}
                        </td>
                        <td
                          className={`py-3 px-4 font-mono font-bold tabular-nums whitespace-nowrap ${
                            s.penalty === 'DNF'
                              ? 'text-[#E11D48]'
                              : isPB
                              ? 'text-[#B45A00]'
                              : 'text-[#1F2937]'
                          }`}
                        >
                          {s.penalty === 'DNF'
                            ? 'DNF'
                            : `${formatTime(eff)}${s.penalty === '+2' ? '+' : ''}`}
                        </td>
                        <td className="py-3 px-4 font-mono text-[12px] text-[#526179] max-w-[460px] truncate">
                          {s.scramble}
                        </td>
                        <td className="py-3 px-5 text-[12px] font-medium text-[#64748B] text-right whitespace-nowrap">
                          {new Date(s.timestamp).toLocaleDateString()}
                        </td>
                        <td className="py-3 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => onDeleteSolve(s.id)}
                            className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#E11D48] hover:bg-[#FFE9ED] cursor-pointer transition-colors"
                            title="Delete solve"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
