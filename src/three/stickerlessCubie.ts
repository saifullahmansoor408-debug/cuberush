import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export type FaceKey = 'px' | 'nx' | 'py' | 'ny' | 'pz' | 'nz';

export const CUBIE_CELL = 1.002;
export const CUBIE_BODY_SIZE = 0.968;
export const CUBIE_CORNER_RADIUS = 0.092;
export const CUBIE_SEGMENTS = 5;

export interface FaceSpec {
  key: FaceKey;
  normal: [number, number, number];
  coordIndex: 0 | 1 | 2; // 0=x, 1=y, 2=z
  coordSign: 1 | -1;
}

/** Matches RoundedBoxGeometry's 6 non-indexed face groups order exactly */
export const FACE_SPECS: readonly FaceSpec[] = [
  { key: 'px', normal: [1, 0, 0], coordIndex: 0, coordSign: 1 },
  { key: 'nx', normal: [-1, 0, 0], coordIndex: 0, coordSign: -1 },
  { key: 'py', normal: [0, 1, 0], coordIndex: 1, coordSign: 1 },
  { key: 'ny', normal: [0, -1, 0], coordIndex: 1, coordSign: -1 },
  { key: 'pz', normal: [0, 0, 1], coordIndex: 2, coordSign: 1 },
  { key: 'nz', normal: [0, 0, -1], coordIndex: 2, coordSign: -1 },
];

/**
 * Splits a single RoundedBoxGeometry into 6 flush, bit-exact face shell geometries
 * so each cubie's pieces are genuinely colored (true stickerless speedcube construction)
 * with zero raised pads, zero seams or cracks between color zones, and crisp planar UVs
 * so center logos sit flat and upright without stretching across rounded bevels.
 */
export function createStickerlessFaceGeometries(
  size = CUBIE_BODY_SIZE,
  segments = CUBIE_SEGMENTS,
  radius = CUBIE_CORNER_RADIUS
): Record<FaceKey, THREE.BufferGeometry> {
  const source = new RoundedBoxGeometry(size, size, size, segments, radius);
  const srcPos = source.attributes.position.array as Float32Array;
  const srcNorm = source.attributes.normal.array as Float32Array;

  const floatsPerFace = srcPos.length / 6;
  const vertsPerFace = floatsPerFace / 3;
  const invSize = 1 / size;

  const result = {} as Record<FaceKey, THREE.BufferGeometry>;

  FACE_SPECS.forEach((spec, sideIdx) => {
    const startFloat = sideIdx * floatsPerFace;
    const posArr = srcPos.slice(startFloat, startFloat + floatsPerFace);
    const normArr = srcNorm.slice(startFloat, startFloat + floatsPerFace);
    const uvArr = new Float32Array(vertsPerFace * 2);

    for (let v = 0; v < vertsPerFace; v++) {
      const x = posArr[v * 3];
      const y = posArr[v * 3 + 1];
      const z = posArr[v * 3 + 2];

      let u = 0.5;
      let w = 0.5;
      switch (spec.key) {
        case 'pz':
          u = x * invSize + 0.5;
          w = y * invSize + 0.5;
          break;
        case 'nz':
          u = -x * invSize + 0.5;
          w = y * invSize + 0.5;
          break;
        case 'px':
          u = -z * invSize + 0.5;
          w = y * invSize + 0.5;
          break;
        case 'nx':
          u = z * invSize + 0.5;
          w = y * invSize + 0.5;
          break;
        case 'py':
          u = x * invSize + 0.5;
          w = -z * invSize + 0.5;
          break;
        case 'ny':
          u = x * invSize + 0.5;
          w = z * invSize + 0.5;
          break;
      }

      uvArr[v * 2] = u;
      uvArr[v * 2 + 1] = w;
    }

    const faceGeo = new THREE.BufferGeometry();
    faceGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    faceGeo.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
    faceGeo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
    result[spec.key] = faceGeo;
  });

  source.dispose();
  return result;
}
