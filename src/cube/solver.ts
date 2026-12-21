import {
  applyMovesToStickers,
  cloneStickers,
  countFaceColor,
  getFaceGridCoords,
  getStickerColorAt,
  isCubeSolved,
} from './cubeEngine';
import { parseAlgorithm, simplifyMoves } from './notation';
import type { CubeColor, FaceKey, SolveResult, StickerState, Vec3 } from './types';

const FACE_ORDER: readonly FaceKey[] = ['U', 'R', 'F', 'D', 'L', 'B'];

const WCA_COLOR_TO_FACE: Record<Exclude<CubeColor, 'BLANK'>, FaceKey> = {
  Y: 'U',
  R: 'R',
  G: 'F',
  W: 'D',
  O: 'L',
  B: 'B',
};

const OPPOSITE_COLOR: Record<Exclude<CubeColor, 'BLANK'>, Exclude<CubeColor, 'BLANK'>> = {
  Y: 'W',
  W: 'Y',
  G: 'B',
  B: 'G',
  R: 'O',
  O: 'R',
};

// ---- Cubie & Center Invariant Validation ----

function getCenterColors(stickers: StickerState[]): Record<FaceKey, CubeColor> {
  return {
    U: getStickerColorAt(stickers, { x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: 0 }),
    D: getStickerColorAt(stickers, { x: 0, y: -1, z: 0 }, { x: 0, y: -1, z: 0 }),
    F: getStickerColorAt(stickers, { x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: 1 }),
    B: getStickerColorAt(stickers, { x: 0, y: 0, z: -1 }, { x: 0, y: 0, z: -1 }),
    R: getStickerColorAt(stickers, { x: 1, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }),
    L: getStickerColorAt(stickers, { x: -1, y: 0, z: 0 }, { x: -1, y: 0, z: 0 }),
  };
}

function alignToStandardOrientation(stickers: StickerState[]): StickerState[] | null {
  let state = cloneStickers(stickers);
  const c1 = getCenterColors(state);

  if (c1.U === 'W') state = applyMovesToStickers(state, ['x', 'x']);
  else if (c1.F === 'W') state = applyMovesToStickers(state, ["x'"]);
  else if (c1.B === 'W') state = applyMovesToStickers(state, ['x']);
  else if (c1.R === 'W') state = applyMovesToStickers(state, ['z']);
  else if (c1.L === 'W') state = applyMovesToStickers(state, ["z'"]);
  else if (c1.D !== 'W') return null;

  const c2 = getCenterColors(state);
  if (c2.R === 'G') state = applyMovesToStickers(state, ['y']);
  else if (c2.B === 'G') state = applyMovesToStickers(state, ['y', 'y']);
  else if (c2.L === 'G') state = applyMovesToStickers(state, ["y'"]);
  else if (c2.F !== 'G') return null;

  const finalC = getCenterColors(state);
  if (
    finalC.U !== 'Y' ||
    finalC.D !== 'W' ||
    finalC.F !== 'G' ||
    finalC.B !== 'B' ||
    finalC.R !== 'R' ||
    finalC.L !== 'O'
  ) {
    return null;
  }

  return state;
}

const EDGE_CANONICAL_NAMES: ReadonlyArray<string> = [
  'YG', 'YR', 'YB', 'YO',
  'WG', 'WR', 'WB', 'WO',
  'GR', 'BR', 'BO', 'GO',
];

const EDGE_SLOTS: ReadonlyArray<{ pos: Vec3; nPrimary: Vec3; nSecondary: Vec3 }> = [
  // U layer (Y primary)
  { pos: { x: 0, y: 1, z: 1 }, nPrimary: { x: 0, y: 1, z: 0 }, nSecondary: { x: 0, y: 0, z: 1 } },
  { pos: { x: 1, y: 1, z: 0 }, nPrimary: { x: 0, y: 1, z: 0 }, nSecondary: { x: 1, y: 0, z: 0 } },
  { pos: { x: 0, y: 1, z: -1 }, nPrimary: { x: 0, y: 1, z: 0 }, nSecondary: { x: 0, y: 0, z: -1 } },
  { pos: { x: -1, y: 1, z: 0 }, nPrimary: { x: 0, y: 1, z: 0 }, nSecondary: { x: -1, y: 0, z: 0 } },
  // D layer (W primary)
  { pos: { x: 0, y: -1, z: 1 }, nPrimary: { x: 0, y: -1, z: 0 }, nSecondary: { x: 0, y: 0, z: 1 } },
  { pos: { x: 1, y: -1, z: 0 }, nPrimary: { x: 0, y: -1, z: 0 }, nSecondary: { x: 1, y: 0, z: 0 } },
  { pos: { x: 0, y: -1, z: -1 }, nPrimary: { x: 0, y: -1, z: 0 }, nSecondary: { x: 0, y: 0, z: -1 } },
  { pos: { x: -1, y: -1, z: 0 }, nPrimary: { x: 0, y: -1, z: 0 }, nSecondary: { x: -1, y: 0, z: 0 } },
  // Equator (G/B primary)
  { pos: { x: 1, y: 0, z: 1 }, nPrimary: { x: 0, y: 0, z: 1 }, nSecondary: { x: 1, y: 0, z: 0 } },
  { pos: { x: 1, y: 0, z: -1 }, nPrimary: { x: 0, y: 0, z: -1 }, nSecondary: { x: 1, y: 0, z: 0 } },
  { pos: { x: -1, y: 0, z: -1 }, nPrimary: { x: 0, y: 0, z: -1 }, nSecondary: { x: -1, y: 0, z: 0 } },
  { pos: { x: -1, y: 0, z: 1 }, nPrimary: { x: 0, y: 0, z: 1 }, nSecondary: { x: -1, y: 0, z: 0 } },
];

const CORNER_CANONICAL_TRIPLES: ReadonlyArray<string> = [
  'YRG', 'YBR', 'YOB', 'YGO',
  'WGR', 'WRB', 'WBO', 'WOG',
];

// Clockwise order starting at U/D face when looking from outside the corner
const CORNER_SLOTS: ReadonlyArray<{ pos: Vec3; n: [Vec3, Vec3, Vec3] }> = [
  // U layer
  { pos: { x: 1, y: 1, z: 1 }, n: [{ x: 0, y: 1, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }] },
  { pos: { x: 1, y: 1, z: -1 }, n: [{ x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: -1 }, { x: 1, y: 0, z: 0 }] },
  { pos: { x: -1, y: 1, z: -1 }, n: [{ x: 0, y: 1, z: 0 }, { x: -1, y: 0, z: 0 }, { x: 0, y: 0, z: -1 }] },
  { pos: { x: -1, y: 1, z: 1 }, n: [{ x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 1 }, { x: -1, y: 0, z: 0 }] },
  // D layer
  { pos: { x: 1, y: -1, z: 1 }, n: [{ x: 0, y: -1, z: 0 }, { x: 0, y: 0, z: 1 }, { x: 1, y: 0, z: 0 }] },
  { pos: { x: 1, y: -1, z: -1 }, n: [{ x: 0, y: -1, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: -1 }] },
  { pos: { x: -1, y: -1, z: -1 }, n: [{ x: 0, y: -1, z: 0 }, { x: 0, y: 0, z: -1 }, { x: -1, y: 0, z: 0 }] },
  { pos: { x: -1, y: -1, z: 1 }, n: [{ x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }] },
];

function permutationParity(arr: number[]): number {
  let inv = 0;
  for (let i = 0; i < arr.length; i++) {
    for (let j = i + 1; j < arr.length; j++) {
      if (arr[i] > arr[j]) inv++;
    }
  }
  return inv % 2;
}

export function validateCubeState(stickers: StickerState[]): { valid: boolean; error?: string } {
  const counts = countFaceColor(stickers);
  if (counts.BLANK > 0) {
    return {
      valid: false,
      error: `Please paint all blank stickers first (${counts.BLANK} remaining).`,
    };
  }

  const colors: Array<Exclude<CubeColor, 'BLANK'>> = ['W', 'Y', 'G', 'B', 'R', 'O'];
  for (const c of colors) {
    if (counts[c] !== 9) {
      return {
        valid: false,
        error: `Color count mismatch: expected 9 ${c} stickers, found ${counts[c]}.`,
      };
    }
  }

  const aligned = alignToStandardOrientation(stickers);
  if (!aligned) {
    return {
      valid: false,
      error: 'Center stickers do not match standard opposite/adjacent cube layout.',
    };
  }

  // Validate all 12 edges & edge orientation parity
  const ep: number[] = [];
  let eoSum = 0;
  for (const slot of EDGE_SLOTS) {
    const a = getStickerColorAt(aligned, slot.pos, slot.nPrimary);
    const b = getStickerColorAt(aligned, slot.pos, slot.nSecondary);
    if (a === 'BLANK' || b === 'BLANK' || a === b || OPPOSITE_COLOR[a] === b) {
      return {
        valid: false,
        error: 'Impossible edge piece detected (duplicate or opposite colors on the same edge).',
      };
    }
    const idx0 = EDGE_CANONICAL_NAMES.indexOf(`${a}${b}`);
    const idx1 = EDGE_CANONICAL_NAMES.indexOf(`${b}${a}`);
    if (idx0 !== -1) {
      ep.push(idx0);
    } else if (idx1 !== -1) {
      ep.push(idx1);
      eoSum += 1;
    } else {
      return {
        valid: false,
        error: 'Invalid edge piece combination.',
      };
    }
  }
  if (new Set(ep).size !== 12) {
    return {
      valid: false,
      error: 'Duplicate or missing edge piece — please verify painted stickers.',
    };
  }
  if (eoSum % 2 !== 0) {
    return {
      valid: false,
      error: 'Flipped edge detected — flip one edge so parity is valid.',
    };
  }

  // Validate all 8 corners & corner twist parity
  const cp: number[] = [];
  let coSum = 0;
  for (const slot of CORNER_SLOTS) {
    const cols = slot.n.map((n) => getStickerColorAt(aligned, slot.pos, n));
    if (cols.some((c) => c === 'BLANK') || new Set(cols).size !== 3) {
      return {
        valid: false,
        error: 'Impossible corner piece detected (duplicate colors on one corner).',
      };
    }
    const c0 = cols[0] as Exclude<CubeColor, 'BLANK'>;
    const c1 = cols[1] as Exclude<CubeColor, 'BLANK'>;
    const c2 = cols[2] as Exclude<CubeColor, 'BLANK'>;
    if (OPPOSITE_COLOR[c0] === c1 || OPPOSITE_COLOR[c0] === c2 || OPPOSITE_COLOR[c1] === c2) {
      return {
        valid: false,
        error: 'Impossible corner piece detected (opposite colors on the same corner).',
      };
    }

    let matchedId = -1;
    let twist = 0;
    for (let ori = 0; ori < 3; ori++) {
      const triple = `${cols[ori]}${cols[(ori + 1) % 3]}${cols[(ori + 2) % 3]}`;
      const found = CORNER_CANONICAL_TRIPLES.indexOf(triple);
      if (found !== -1) {
        matchedId = found;
        twist = ori;
        break;
      }
    }
    if (matchedId === -1) {
      return {
        valid: false,
        error: 'Invalid corner piece orientation or chirality — please check painted stickers.',
      };
    }
    cp.push(matchedId);
    coSum += twist;
  }

  if (new Set(cp).size !== 8) {
    return {
      valid: false,
      error: 'Duplicate or missing corner piece — please verify painted stickers.',
    };
  }
  if (coSum % 3 !== 0) {
    return {
      valid: false,
      error: 'Twisted corner detected — one corner is rotated impossibly.',
    };
  }
  if (permutationParity(cp) !== permutationParity(ep)) {
    return {
      valid: false,
      error: 'Swapped pair parity error — two corners or two edges appear swapped.',
    };
  }

  return { valid: true };
}

function toWcaFaceletString(stickers: StickerState[]): string {
  let out = '';
  for (const f of FACE_ORDER) {
    for (const c of getFaceGridCoords(f)) {
      const col = getStickerColorAt(stickers, c.pos, c.normal);
      out += col === 'BLANK' ? 'U' : WCA_COLOR_TO_FACE[col];
    }
  }
  return out;
}

function toCenterRelativeFaceletString(stickers: StickerState[]): string | undefined {
  const centerToFace = new Map<CubeColor, FaceKey>();
  for (const f of FACE_ORDER) {
    const center = getFaceGridCoords(f)[4];
    const col = getStickerColorAt(stickers, center.pos, center.normal);
    if (col === 'BLANK') return undefined;
    centerToFace.set(col, f);
  }
  if (centerToFace.size !== 6) return undefined;

  let out = '';
  for (const f of FACE_ORDER) {
    for (const c of getFaceGridCoords(f)) {
      const mapped = centerToFace.get(getStickerColorAt(stickers, c.pos, c.normal));
      if (!mapped) return undefined;
      out += mapped;
    }
  }
  return out;
}

// ---- Background Web Worker for Kociemba Two-Phase Nearest Search ----

let solverWorker: Worker | null = null;
let workerReadyPromise: Promise<void> | null = null;
let nextRequestId = 1;
const pendingSolves = new Map<
  number,
  { resolve: (moves: string) => void; reject: (err: Error) => void }
>();

function ensureWorker(): Promise<void> {
  if (typeof Worker === 'undefined') {
    return Promise.reject(new Error('Web Workers are unavailable in this environment.'));
  }
  if (solverWorker && workerReadyPromise) {
    return workerReadyPromise;
  }

  try {
    solverWorker = new Worker(new URL('./solver.worker.ts', import.meta.url), {
      type: 'module',
    });
  } catch (err) {
    solverWorker = null;
    workerReadyPromise = null;
    return Promise.reject(
      err instanceof Error ? err : new Error('Solver worker could not be started.')
    );
  }

  workerReadyPromise = new Promise<void>((resolveReady, rejectReady) => {
    let settled = false;
    solverWorker!.onmessage = (
      event: MessageEvent<{ type: string; id?: number; moves?: string; error?: string }>
    ) => {
      const msg = event.data;
      if (msg.type === 'READY' && !settled) {
        settled = true;
        resolveReady();
        return;
      }
      if (msg.id != null) {
        const pending = pendingSolves.get(msg.id);
        if (!pending) return;
        pendingSolves.delete(msg.id);
        if (msg.type === 'RESULT') {
          pending.resolve(msg.moves ?? '');
        } else {
          pending.reject(new Error(msg.error ?? 'Solver failed.'));
        }
      }
    };

    solverWorker!.onerror = (err) => {
      const error = new Error(err.message || 'Solver worker crashed.');
      if (!settled) {
        settled = true;
        rejectReady(error);
      }
      for (const [, p] of pendingSolves) {
        p.reject(error);
      }
      pendingSolves.clear();
      solverWorker = null;
      workerReadyPromise = null;
    };
  });

  return workerReadyPromise;
}

/** Pre-warms Kociemba pruning tables silently in a background Web Worker thread. */
export function warmUpSolver(): void {
  if (typeof Worker !== 'undefined') {
    ensureWorker().catch(() => {
      // Handled lazily on actual solve call if worker fails
    });
  }
}

async function solveWithKociembaWorker(
  facelets: string,
  centerFacelets?: string
): Promise<string[]> {
  await ensureWorker();
  if (!solverWorker) throw new Error('Solver engine failed to start.');

  const id = nextRequestId++;
  const raw = await new Promise<string>((resolve, reject) => {
    pendingSolves.set(id, { resolve, reject });
    solverWorker!.postMessage({ type: 'SOLVE', id, facelets, centerFacelets });
  });

  return simplifyMoves(parseAlgorithm(raw));
}

export async function solveCubeAsync(initialStickers: StickerState[]): Promise<SolveResult> {
  const startTime = performance.now();

  if (isCubeSolved(initialStickers)) {
    return {
      valid: true,
      stages: [],
      moves: [],
      moveCount: 0,
      durationMs: 0,
    };
  }

  const validation = validateCubeState(initialStickers);
  if (!validation.valid) {
    return {
      valid: false,
      error: validation.error,
      stages: [],
      moves: [],
      moveCount: 0,
      durationMs: Math.round((performance.now() - startTime) * 10) / 10,
    };
  }

  try {
    // Run both short optimal search and two-phase Kociemba inside the Web Worker (zero UI hang)
    const facelets = toWcaFaceletString(initialStickers);
    const centerFacelets = toCenterRelativeFaceletString(initialStickers);
    const moves = await solveWithKociembaWorker(facelets, centerFacelets);

    const verified = applyMovesToStickers(initialStickers, moves);
    if (!isCubeSolved(verified)) {
      return {
        valid: false,
        error: 'Unable to verify solution — please check your painted stickers.',
        stages: [],
        moves: [],
        moveCount: 0,
        durationMs: Math.round((performance.now() - startTime) * 10) / 10,
      };
    }

    return {
      valid: true,
      stages: [
        {
          name: 'Nearest Solution',
          description: 'Direct shortest two-phase algorithm from current cube state.',
          moves,
        },
      ],
      moves,
      moveCount: moves.length,
      durationMs: Math.round((performance.now() - startTime) * 10) / 10,
    };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Unable to solve this cube configuration.',
      stages: [],
      moves: [],
      moveCount: 0,
      durationMs: Math.round((performance.now() - startTime) * 10) / 10,
    };
  }
}
