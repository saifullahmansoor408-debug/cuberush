import type { MoveSpec } from './types';

/**
 * Right-handed rotation mapping:
 * +X points Right (R), +Y points Up (U), +Z points Front (F)
 * A clockwise 90° turn looking FROM +axis TOWARD origin is -90° (-Math.PI/2) by right-hand rule.
 */
const BASE_MOVES: Record<
  string,
  { axis: 'x' | 'y' | 'z'; layers: number[]; cwSign: number }
> = {
  R: { axis: 'x', layers: [1], cwSign: -1 },
  L: { axis: 'x', layers: [-1], cwSign: 1 },
  U: { axis: 'y', layers: [1], cwSign: -1 },
  D: { axis: 'y', layers: [-1], cwSign: 1 },
  F: { axis: 'z', layers: [1], cwSign: -1 },
  B: { axis: 'z', layers: [-1], cwSign: 1 },
  M: { axis: 'x', layers: [0], cwSign: 1 }, // same direction as L
  E: { axis: 'y', layers: [0], cwSign: 1 }, // same direction as D
  S: { axis: 'z', layers: [0], cwSign: -1 }, // same direction as F
  r: { axis: 'x', layers: [0, 1], cwSign: -1 },
  l: { axis: 'x', layers: [-1, 0], cwSign: 1 },
  u: { axis: 'y', layers: [0, 1], cwSign: -1 },
  d: { axis: 'y', layers: [-1, 0], cwSign: 1 },
  f: { axis: 'z', layers: [0, 1], cwSign: -1 },
  b: { axis: 'z', layers: [-1, 0], cwSign: 1 },
  x: { axis: 'x', layers: [-1, 0, 1], cwSign: -1 },
  y: { axis: 'y', layers: [-1, 0, 1], cwSign: -1 },
  z: { axis: 'z', layers: [-1, 0, 1], cwSign: -1 },
};

const WIDE_ALIAS: Record<string, string> = {
  Rw: 'r',
  Lw: 'l',
  Uw: 'u',
  Dw: 'd',
  Fw: 'f',
  Bw: 'b',
};

export function parseMove(rawInput: string): MoveSpec | null {
  const token = rawInput.trim().replace(/[’`]/g, "'");
  if (!token) return null;

  const match = token.match(/^([RLUDFBEMSrludfbxyz]w?)(2'|2|')?$/);
  if (!match) return null;

  const rawBase = match[1];
  const base = WIDE_ALIAS[rawBase] ?? rawBase;
  const mod = match[2] ?? '';

  const def = BASE_MOVES[base];
  if (!def) return null;

  let turns = def.cwSign; // +1 or -1 for single 90 deg turn
  if (mod === "'") {
    turns = -def.cwSign;
  } else if (mod === '2' || mod === "2'") {
    turns = mod === "2'" ? -2 * def.cwSign : 2 * def.cwSign;
  }

  return {
    raw: mod === "2'" ? `${base}2` : `${base}${mod}`,
    base,
    axis: def.axis,
    layers: def.layers,
    turns,
    angle: (Math.PI / 2) * turns,
  };
}

export function parseAlgorithm(alg: string): string[] {
  const cleaned = alg
    .replace(/[()[\],·]/g, ' ')
    .replace(/[’`]/g, "'")
    .trim();
  if (!cleaned) return [];
  return cleaned
    .split(/\s+/)
    .map((tok) => parseMove(tok)?.raw)
    .filter((m): m is string => Boolean(m));
}

export function invertMove(move: string): string {
  const spec = parseMove(move);
  if (!spec) return move;
  if (Math.abs(spec.turns) === 2) return `${spec.base}2`;
  if (move.includes("'")) return spec.base;
  return `${spec.base}'`;
}

export function invertAlgorithm(moves: string[] | string): string[] {
  const list = Array.isArray(moves) ? moves : parseAlgorithm(moves);
  return [...list].reverse().map(invertMove);
}

/** Merge consecutive same-face moves and remove cancellations. */
export function simplifyMoves(moves: string[]): string[] {
  const stack: Array<{ base: string; quarterTurns: number }> = [];

  for (const m of moves) {
    const spec = parseMove(m);
    if (!spec) continue;
    const def = BASE_MOVES[spec.base];
    // Convert to canonical CW quarter-turns relative to base
    const cwQuarters = spec.turns * def.cwSign;
    const prev = stack[stack.length - 1];
    if (prev && prev.base === spec.base) {
      prev.quarterTurns = (((prev.quarterTurns + cwQuarters) % 4) + 4) % 4;
      if (prev.quarterTurns === 0) {
        stack.pop();
      }
    } else {
      const normalized = ((cwQuarters % 4) + 4) % 4;
      if (normalized !== 0) {
        stack.push({ base: spec.base, quarterTurns: normalized });
      }
    }
  }

  return stack.map(({ base, quarterTurns }) => {
    if (quarterTurns === 1) return base;
    if (quarterTurns === 2) return `${base}2`;
    return `${base}'`;
  });
}

/** Generate a standard WCA-style random scramble of given length. */
export function generateScramble(length = 20): string[] {
  const faces = ['U', 'D', 'F', 'B', 'R', 'L'];
  const axisOf: Record<string, string> = {
    U: 'y',
    D: 'y',
    F: 'z',
    B: 'z',
    R: 'x',
    L: 'x',
  };
  const mods = ['', "'", '2'];
  const result: string[] = [];
  let prevFace = '';
  let prevPrevFace = '';

  while (result.length < length) {
    const face = faces[Math.floor(Math.random() * faces.length)];
    if (face === prevFace) continue;
    // Prevent redundant opposite-face sandwich (e.g., R L R)
    if (
      prevPrevFace &&
      axisOf[face] === axisOf[prevFace] &&
      axisOf[face] === axisOf[prevPrevFace]
    ) {
      continue;
    }
    const mod = mods[Math.floor(Math.random() * mods.length)];
    result.push(`${face}${mod}`);
    prevPrevFace = prevFace;
    prevFace = face;
  }
  return result;
}
