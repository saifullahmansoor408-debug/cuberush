import type { CubeFinish, SolveRecord, StudioTheme } from '../cube/types';

const KEYS = {
  SOLVES: 'facet_solves_v1',
  LEARNED_ALGS: 'facet_learned_algs_v1',
  FAVORITE_ALGS: 'facet_fav_algs_v1',
  GUIDE_PROGRESS: 'facet_guide_done_v1',
  PREFS: 'cuberush_prefs_v2',
};

export interface UserPrefs {
  finish: CubeFinish;
  theme: StudioTheme;
  speed: number; // 1.0 = normal
  sound: boolean;
}

export const DEFAULT_PREFS: UserPrefs = {
  finish: 'uv-gloss',
  theme: 'alabaster',
  speed: 1.1,
  sound: true,
};

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSolves(): SolveRecord[] {
  return safeRead<SolveRecord[]>(KEYS.SOLVES, []);
}

export function saveSolves(solves: SolveRecord[]) {
  safeWrite(KEYS.SOLVES, solves);
}

export function loadLearnedAlgs(): string[] {
  return safeRead<string[]>(KEYS.LEARNED_ALGS, []);
}

export function saveLearnedAlgs(ids: string[]) {
  safeWrite(KEYS.LEARNED_ALGS, ids);
}

export function loadFavoriteAlgs(): string[] {
  return safeRead<string[]>(KEYS.FAVORITE_ALGS, []);
}

export function saveFavoriteAlgs(ids: string[]) {
  safeWrite(KEYS.FAVORITE_ALGS, ids);
}

export function loadGuideDone(): number[] {
  return safeRead<number[]>(KEYS.GUIDE_PROGRESS, []);
}

export function saveGuideDone(steps: number[]) {
  safeWrite(KEYS.GUIDE_PROGRESS, steps);
}

export function loadPrefs(): UserPrefs {
  return { ...DEFAULT_PREFS, ...safeRead<Partial<UserPrefs>>(KEYS.PREFS, {}) };
}

export function savePrefs(prefs: UserPrefs) {
  safeWrite(KEYS.PREFS, prefs);
}

// Statistics helpers
export function effectiveTimeMs(solve: SolveRecord): number {
  if (solve.penalty === 'DNF') return Infinity;
  return solve.timeMs + (solve.penalty === '+2' ? 2000 : 0);
}

export function formatTime(ms: number): string {
  if (!Number.isFinite(ms)) return 'DNF';
  const totalSec = ms / 1000;
  if (totalSec >= 60) {
    const mins = Math.floor(totalSec / 60);
    const rem = totalSec - mins * 60;
    return `${mins}:${rem < 10 ? '0' : ''}${rem.toFixed(2)}`;
  }
  return totalSec.toFixed(2);
}

/** WCA-style trimmed average of N (drops fastest and slowest). */
export function calculateAoN(solves: SolveRecord[], n: number): number | null {
  if (solves.length < n) return null;
  const slice = solves.slice(0, n).map(effectiveTimeMs);
  const dnfCount = slice.filter((t) => !Number.isFinite(t)).length;
  if (dnfCount >= 2) return Infinity;
  const sorted = [...slice].sort((a, b) => a - b);
  const trimmed = sorted.slice(1, sorted.length - 1);
  if (trimmed.some((t) => !Number.isFinite(t))) return Infinity;
  return trimmed.reduce((acc, v) => acc + v, 0) / trimmed.length;
}

export function getBestAoN(solves: SolveRecord[], n: number): number | null {
  if (solves.length < n) return null;
  let best = Infinity;
  for (let i = 0; i <= solves.length - n; i++) {
    const ao = calculateAoN(solves.slice(i, i + n), n);
    if (ao !== null && ao < best) best = ao;
  }
  return Number.isFinite(best) ? best : null;
}

export function getBestSingle(solves: SolveRecord[]): number | null {
  const valid = solves.map(effectiveTimeMs).filter(Number.isFinite);
  if (valid.length === 0) return null;
  return Math.min(...valid);
}

export function getMean(solves: SolveRecord[]): number | null {
  const valid = solves.map(effectiveTimeMs).filter(Number.isFinite);
  if (valid.length === 0) return null;
  return valid.reduce((a, b) => a + b, 0) / valid.length;
}
