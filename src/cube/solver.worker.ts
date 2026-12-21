import Cube from 'cubejs';
import { applyMoveToStickers, getFaceGridCoords } from './cubeEngine';
import { invertAlgorithm, parseAlgorithm, simplifyMoves } from './notation';
import type { FaceKey, StickerState } from './types';

const BASIC_MOVES = [
  'U', "U'", 'U2',
  'R', "R'", 'R2',
  'F', "F'", 'F2',
  'D', "D'", 'D2',
  'L', "L'", 'L2',
  'B', "B'", 'B2',
] as const;

const FACE_ORDER: readonly FaceKey[] = ['U', 'R', 'F', 'D', 'L', 'B'];

const SOLVED_54 =
  'UUUUUUUUU' +
  'RRRRRRRRR' +
  'FFFFFFFFF' +
  'DDDDDDDDD' +
  'LLLLLLLLL' +
  'BBBBBBBBB';

let initialized = false;
let movePerms: Int8Array[] | null = null;
let depth3FromSolved: Map<string, string[]> | null = null;

function buildMovePerms(): Int8Array[] {
  if (movePerms) return movePerms;

  const slotIndex = new Map<string, number>();
  const baseStickers: StickerState[] = [];
  let idx = 0;

  for (const f of FACE_ORDER) {
    for (const c of getFaceGridCoords(f)) {
      const k = `${c.pos.x},${c.pos.y},${c.pos.z}|${c.normal.x},${c.normal.y},${c.normal.z}`;
      slotIndex.set(k, idx);
      baseStickers.push({
        id: String(idx),
        pos: { ...c.pos },
        normal: { ...c.normal },
        color: 'W',
        originalFace: f,
      });
      idx++;
    }
  }

  movePerms = BASIC_MOVES.map((mv) => {
    const moved = applyMoveToStickers(baseStickers, mv);
    const perm = new Int8Array(54);
    for (const s of moved) {
      const k = `${s.pos.x},${s.pos.y},${s.pos.z}|${s.normal.x},${s.normal.y},${s.normal.z}`;
      const dst = slotIndex.get(k)!;
      perm[dst] = Number(s.id);
    }
    return perm;
  });

  return movePerms;
}

function applyPerm54(state: string, perm: Int8Array): string {
  const out = new Array<string>(54);
  for (let i = 0; i < 54; i++) {
    out[i] = state[perm[i]];
  }
  return out.join('');
}

function buildDepth3Table(): Map<string, string[]> {
  if (depth3FromSolved) return depth3FromSolved;
  const perms = buildMovePerms();
  const table = new Map<string, string[]>();
  table.set(SOLVED_54, []);

  const queue: Array<{ s: string; path: string[] }> = [{ s: SOLVED_54, path: [] }];
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    if (cur.path.length >= 3) continue;
    const lastFace = cur.path.length > 0 ? cur.path[cur.path.length - 1][0] : '';
    for (let mi = 0; mi < BASIC_MOVES.length; mi++) {
      const mv = BASIC_MOVES[mi];
      if (mv[0] === lastFace) continue;
      const next = applyPerm54(cur.s, perms[mi]);
      if (!table.has(next)) {
        const nextPath = [...cur.path, mv];
        table.set(next, nextPath);
        if (nextPath.length < 3) {
          queue.push({ s: next, path: nextPath });
        }
      }
    }
  }

  depth3FromSolved = table;
  return table;
}

function tryShortOptimalSolve54(startStr: string): string[] | null {
  if (startStr === SOLVED_54) return [];

  const backTable = buildDepth3Table();
  if (backTable.has(startStr)) {
    return invertAlgorithm(backTable.get(startStr)!);
  }

  const perms = buildMovePerms();
  const visited = new Set<string>([startStr]);
  const queue: Array<{ s: string; path: string[] }> = [{ s: startStr, path: [] }];
  let head = 0;

  while (head < queue.length) {
    const cur = queue[head++];
    if (cur.path.length >= 3) continue;
    const lastFace = cur.path.length > 0 ? cur.path[cur.path.length - 1][0] : '';

    for (let mi = 0; mi < BASIC_MOVES.length; mi++) {
      const mv = BASIC_MOVES[mi];
      if (mv[0] === lastFace) continue;
      const next = applyPerm54(cur.s, perms[mi]);
      const nextPath = [...cur.path, mv];

      const backHit = backTable.get(next);
      if (backHit) {
        return simplifyMoves([...nextPath, ...invertAlgorithm(backHit)]);
      }

      if (!visited.has(next)) {
        visited.add(next);
        if (nextPath.length < 3) {
          queue.push({ s: next, path: nextPath });
        }
      }
    }
  }

  return null;
}

function ensureInitialized() {
  if (!initialized) {
    buildDepth3Table();
    Cube.initSolver();
    initialized = true;
  }
}

// Warm up pruning tables & short-solve table inside the background worker thread
ensureInitialized();
self.postMessage({ type: 'READY' });

self.onmessage = (
  event: MessageEvent<{ type: string; id: number; facelets: string; centerFacelets?: string }>
) => {
  const { type, id, facelets, centerFacelets } = event.data;
  if (type !== 'SOLVE') return;

  try {
    // Try exact 0..6 move optimal solution first (works in <5ms off main thread)
    const shortMoves = tryShortOptimalSolve54(centerFacelets || facelets);
    if (shortMoves !== null) {
      self.postMessage({ type: 'RESULT', id, moves: shortMoves.join(' ') });
      return;
    }

    ensureInitialized();
    const cube = Cube.fromString(facelets);
    // Depth 22 returns a crisp near-optimal solution in ~15-60ms without stalling
    const solution = cube.solve(22) ?? '';
    const cleaned = simplifyMoves(parseAlgorithm(solution)).join(' ');
    self.postMessage({ type: 'RESULT', id, moves: cleaned });
  } catch (err) {
    self.postMessage({
      type: 'ERROR',
      id,
      error: err instanceof Error ? err.message : 'Solver engine error.',
    });
  }
};
