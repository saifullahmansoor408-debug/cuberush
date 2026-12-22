import logoMarkUrl from '../assets/logo-mark.png';

export type FaceKey = 'U' | 'D' | 'F' | 'B' | 'R' | 'L';

/**
 * Standard WCA speedcubing orientation (Yellow top, White bottom, Green front):
 * U (+Y): Y (Yellow)
 * D (-Y): W (White)
 * F (+Z): G (Green)
 * B (-Z): B (Blue)
 * R (+X): R (Red)
 * L (-X): O (Orange)
 */
export type PaintedColor = 'W' | 'Y' | 'G' | 'B' | 'R' | 'O';
export type CubeColor = PaintedColor | 'BLANK';

export type CubeFinish = 'uv-gloss' | 'matte' | 'carbon';
export type StudioTheme = 'obsidian' | 'alabaster';

export type AppTab =
  | 'play'
  | 'solver'
  | 'patterns'
  | 'practice'
  | 'algorithms'
  | 'finger-tricks'
  | 'guide'
  | 'stats'
  | 'create-video'
  | 'connections';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface StickerState {
  id: string;
  pos: Vec3; // each in {-1, 0, 1}
  normal: Vec3; // unit axis vector
  color: CubeColor;
  originalFace: FaceKey;
}

export interface MoveSpec {
  raw: string;
  base: string; // R, L, U, D, F, B, M, E, S, r, l, u, d, f, b, x, y, z
  axis: 'x' | 'y' | 'z';
  layers: number[]; // e.g., [1] for R, [0, 1] for r, [-1, 0, 1] for x
  turns: number; // +1 = +90deg around axis, -1 = -90deg, 2 = 180deg
  angle: number; // radians around axis (+angle follows right-hand rule)
}

export interface SolveStage {
  name: string;
  description: string;
  caseId?: string;
  caseName?: string;
  moves: string[];
}

export interface SolveResult {
  valid: boolean;
  error?: string;
  stages: SolveStage[];
  moves: string[];
  moveCount: number;
  durationMs: number;
}

export interface SolveRecord {
  id: string;
  timeMs: number;
  penalty: 'none' | '+2' | 'DNF';
  scramble: string;
  timestamp: number;
  comment?: string;
}

export interface FingerTrickStep {
  move: string;
  finger: 'right-index' | 'left-index' | 'right-ring' | 'left-ring' | 'right-thumb' | 'left-thumb' | 'right-wrist' | 'left-wrist' | 'right-pinky' | 'left-pinky';
  label: string;
  action: string;
  hand: 'R' | 'L';
  startSticker: Vec3;
  startNormal: Vec3;
  direction: Vec3; // approximate world tangent push direction
}

export interface AlgCase {
  id: string;
  group: 'OLL' | 'PLL';
  category: string;
  name: string;
  alg: string;
  altAlgs?: string[];
  description: string;
  recognition: string;
  fingerTrickTip: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  probability: string;
  /** Top stickers (9) + side ring (12: front-top 3, right-top 3, back-top 3, left-top 3) for OLL 2D mask */
  topMask?: number[]; // 1 = yellow oriented on U, 0 = not on U
  sideMask?: {
    front: number[];
    right: number[];
    back: number[];
    left: number[];
  };
  /** For PLL 2D diagram: arrows between top grid indices (0..8) and/or side colors */
  pllArrows?: Array<{ from: number; to: number; type: 'corner' | 'edge' }>;
}

export const COLOR_HEX: Record<CubeColor, string> = {
  Y: '#FFD500',
  W: '#FFFFFF',
  G: '#009B48',
  B: '#1668E8',
  R: '#D80000',
  O: '#FF6600',
  BLANK: '#F2F5FC',
};

export const COLOR_NAME: Record<CubeColor, string> = {
  Y: 'Yellow',
  W: 'White',
  G: 'Green',
  B: 'Blue',
  R: 'Red',
  O: 'Orange',
  BLANK: 'Blank',
};

export const FACE_DEFAULT_COLOR: Record<FaceKey, PaintedColor> = {
  U: 'Y',
  D: 'W',
  F: 'G',
  B: 'B',
  R: 'R',
  L: 'O',
};

export const FACE_NORMAL: Record<FaceKey, Vec3> = {
  U: { x: 0, y: 1, z: 0 },
  D: { x: 0, y: -1, z: 0 },
  F: { x: 0, y: 0, z: 1 },
  B: { x: 0, y: 0, z: -1 },
  R: { x: 1, y: 0, z: 0 },
  L: { x: -1, y: 0, z: 0 },
};

export const LOGO_URL = logoMarkUrl;
