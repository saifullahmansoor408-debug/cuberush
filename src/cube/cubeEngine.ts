import { parseAlgorithm, parseMove } from './notation';
import {
  FACE_DEFAULT_COLOR,
  FACE_NORMAL,
  type CubeColor,
  type FaceKey,
  type StickerState,
  type Vec3,
} from './types';

function rotateVecInt(v: Vec3, axis: 'x' | 'y' | 'z', turns: number): Vec3 {
  const steps = ((turns % 4) + 4) % 4;
  let { x, y, z } = v;
  for (let i = 0; i < steps; i++) {
    // +90deg right-handed rotation around axis:
    // x: (x, -z, y)
    // y: (z, y, -x)
    // z: (-y, x, z)
    if (axis === 'x') {
      const ny = -z;
      const nz = y;
      y = ny;
      z = nz;
    } else if (axis === 'y') {
      const nx = z;
      const nz = -x;
      x = nx;
      z = nz;
    } else {
      const nx = -y;
      const ny = x;
      x = nx;
      y = ny;
    }
  }
  return { x: x || 0, y: y || 0, z: z || 0 };
}

export function createSolvedStickers(): StickerState[] {
  const stickers: StickerState[] = [];
  const faces: FaceKey[] = ['U', 'D', 'F', 'B', 'R', 'L'];

  for (const face of faces) {
    const n = FACE_NORMAL[face];
    const color = FACE_DEFAULT_COLOR[face];
    for (let a = -1; a <= 1; a++) {
      for (let b = -1; b <= 1; b++) {
        let pos: Vec3;
        if (n.x !== 0) pos = { x: n.x, y: a, z: b };
        else if (n.y !== 0) pos = { x: a, y: n.y, z: b };
        else pos = { x: a, y: b, z: n.z };
        stickers.push({
          id: `${face}_${pos.x}_${pos.y}_${pos.z}`,
          pos,
          normal: { ...n },
          color,
          originalFace: face,
        });
      }
    }
  }
  return stickers;
}

/**
 * Creates a Solver cube where all 48 non-center stickers are blank off-white
 * and the 6 fixed center pieces retain their standard WCA colors.
 */
export function createBlankSolverStickers(): StickerState[] {
  return createSolvedStickers().map((s) => {
    const isCenter = Math.abs(s.pos.x) + Math.abs(s.pos.y) + Math.abs(s.pos.z) === 1;
    return isCenter ? s : { ...s, color: 'BLANK' };
  });
}

export function cloneStickers(stickers: StickerState[]): StickerState[] {
  return stickers.map((s) => ({
    ...s,
    pos: { ...s.pos },
    normal: { ...s.normal },
  }));
}

export function applyMoveToStickers(
  stickers: StickerState[],
  moveToken: string
): StickerState[] {
  const spec = parseMove(moveToken);
  if (!spec) return cloneStickers(stickers);

  return stickers.map((s) => {
    const coord = s.pos[spec.axis];
    if (spec.layers.includes(coord)) {
      return {
        ...s,
        pos: rotateVecInt(s.pos, spec.axis, spec.turns),
        normal: rotateVecInt(s.normal, spec.axis, spec.turns),
      };
    }
    return {
      ...s,
      pos: { ...s.pos },
      normal: { ...s.normal },
    };
  });
}

export function applyMovesToStickers(
  stickers: StickerState[],
  moves: string[] | string
): StickerState[] {
  const list = Array.isArray(moves) ? moves : parseAlgorithm(moves);
  let state = cloneStickers(stickers);
  for (const m of list) {
    state = applyMoveToStickers(state, m);
  }
  return state;
}

export function getStickerColorAt(
  stickers: StickerState[],
  pos: Vec3,
  normal: Vec3
): CubeColor {
  const found = stickers.find(
    (s) =>
      s.pos.x === pos.x &&
      s.pos.y === pos.y &&
      s.pos.z === pos.z &&
      s.normal.x === normal.x &&
      s.normal.y === normal.y &&
      s.normal.z === normal.z
  );
  return found ? found.color : 'W';
}

export function setStickerColorAt(
  stickers: StickerState[],
  pos: Vec3,
  normal: Vec3,
  color: CubeColor
): StickerState[] {
  return stickers.map((s) => {
    if (
      s.pos.x === pos.x &&
      s.pos.y === pos.y &&
      s.pos.z === pos.z &&
      s.normal.x === normal.x &&
      s.normal.y === normal.y &&
      s.normal.z === normal.z
    ) {
      return { ...s, color };
    }
    return { ...s, pos: { ...s.pos }, normal: { ...s.normal } };
  });
}

export function normalToFace(n: Vec3): FaceKey {
  if (n.y === 1) return 'U';
  if (n.y === -1) return 'D';
  if (n.z === 1) return 'F';
  if (n.z === -1) return 'B';
  if (n.x === 1) return 'R';
  return 'L';
}

/** Check if every face has a single uniform color (solved in any cube rotation). */
export function isCubeSolved(stickers: StickerState[]): boolean {
  const faceColor: Partial<Record<FaceKey, CubeColor>> = {};
  for (const s of stickers) {
    const face = normalToFace(s.normal);
    if (!faceColor[face]) {
      faceColor[face] = s.color;
    } else if (faceColor[face] !== s.color) {
      return false;
    }
  }
  return Object.keys(faceColor).length === 6;
}

/**
 * Returns the 9 stickers of a face in reading order (row 0 = top, col 0 = left)
 * as viewed directly from outside that face.
 */
export function getFaceGridCoords(face: FaceKey): Array<{ pos: Vec3; normal: Vec3 }> {
  const coords: Array<{ pos: Vec3; normal: Vec3 }> = [];
  const n = FACE_NORMAL[face];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      let pos: Vec3;
      if (face === 'U') {
        // Looking down at +Y: top row is back (z=-1), left col is left (x=-1)
        pos = { x: col - 1, y: 1, z: row - 1 };
      } else if (face === 'D') {
        // Looking up at -Y (tilted from front): top row is front (z=+1), left col is left (x=-1)
        pos = { x: col - 1, y: -1, z: 1 - row };
      } else if (face === 'F') {
        // Looking at +Z: top row is y=+1, left col is x=-1
        pos = { x: col - 1, y: 1 - row, z: 1 };
      } else if (face === 'B') {
        // Looking at -Z: top row is y=+1, left col is x=+1
        pos = { x: 1 - col, y: 1 - row, z: -1 };
      } else if (face === 'R') {
        // Looking at +X: top row is y=+1, left col is z=+1
        pos = { x: 1, y: 1 - row, z: 1 - col };
      } else {
        // Looking at -X: top row is y=+1, left col is z=-1
        pos = { x: -1, y: 1 - row, z: col - 1 };
      }
      coords.push({ pos, normal: n });
    }
  }
  return coords;
}

export function getUFaceOrientationMask(stickers: StickerState[]): {
  top: number[];
  front: number[];
  right: number[];
  back: number[];
  left: number[];
} {
  const uColor = getStickerColorAt(stickers, { x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: 0 });
  const top = getFaceGridCoords('U').map((c) =>
    getStickerColorAt(stickers, c.pos, c.normal) === uColor ? 1 : 0
  );
  const front = [-1, 0, 1].map((x) =>
    getStickerColorAt(stickers, { x, y: 1, z: 1 }, { x: 0, y: 0, z: 1 }) === uColor ? 1 : 0
  );
  const right = [1, 0, -1].map((z) =>
    getStickerColorAt(stickers, { x: 1, y: 1, z }, { x: 1, y: 0, z: 0 }) === uColor ? 1 : 0
  );
  const back = [1, 0, -1].map((x) =>
    getStickerColorAt(stickers, { x, y: 1, z: -1 }, { x: 0, y: 0, z: -1 }) === uColor ? 1 : 0
  );
  const left = [-1, 0, 1].map((z) =>
    getStickerColorAt(stickers, { x: -1, y: 1, z }, { x: -1, y: 0, z: 0 }) === uColor ? 1 : 0
  );
  return { top, front, right, back, left };
}

/**
 * Returns the 12 top-layer side sticker colors in reading order starting from Front-left
 * going around: F (0,1,2), R (3,4,5), B (6,7,8), L (9,10,11).
 */
export function getLastLayerRingColors(stickers: StickerState[]): CubeColor[] {
  const f = [-1, 0, 1].map((x) =>
    getStickerColorAt(stickers, { x, y: 1, z: 1 }, { x: 0, y: 0, z: 1 })
  );
  const r = [1, 0, -1].map((z) =>
    getStickerColorAt(stickers, { x: 1, y: 1, z }, { x: 1, y: 0, z: 0 })
  );
  const b = [1, 0, -1].map((x) =>
    getStickerColorAt(stickers, { x, y: 1, z: -1 }, { x: 0, y: 0, z: -1 })
  );
  const l = [-1, 0, 1].map((z) =>
    getStickerColorAt(stickers, { x: -1, y: 1, z }, { x: -1, y: 0, z: 0 })
  );
  return [...f, ...r, ...b, ...l];
}

export function normalizeRingPattern(colors: CubeColor[]): string {
  const map = new Map<CubeColor, string>();
  let idx = 0;
  return colors
    .map((c) => {
      if (!map.has(c)) {
        map.set(c, String(idx++));
      }
      return map.get(c)!;
    })
    .join('');
}

export function getOLLPatternKey(stickers: StickerState[]): string {
  const m = getUFaceOrientationMask(stickers);
  return `${m.top.join('')}|${m.front.join('')}${m.right.join('')}${m.back.join('')}${m.left.join('')}`;
}

export function countFaceColor(stickers: StickerState[]): Record<CubeColor, number> {
  const counts: Record<CubeColor, number> = {
    W: 0,
    Y: 0,
    G: 0,
    B: 0,
    R: 0,
    O: 0,
    BLANK: 0,
  };
  for (const s of stickers) counts[s.color]++;
  return counts;
}
