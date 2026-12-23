import * as THREE from 'three';
import { COLOR_HEX, LOGO_URL, type CubeColor, type PaintedColor } from '../cube/types';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/** Synchronous procedural fallback emblem mirroring the CubeRush mark */
function drawVectorFacetMark(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  darkColor: string,
  accentColor: string
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    const px = Math.cos(a) * radius;
    const py = Math.sin(a) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.strokeStyle = darkColor;
  ctx.lineWidth = radius * 0.16;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -radius * 0.92);
  ctx.moveTo(0, 0);
  ctx.lineTo(Math.cos(Math.PI / 6) * radius * 0.92, Math.sin(Math.PI / 6) * radius * 0.92);
  ctx.moveTo(0, 0);
  ctx.lineTo(-Math.cos(Math.PI / 6) * radius * 0.92, Math.sin(Math.PI / 6) * radius * 0.92);
  ctx.strokeStyle = darkColor;
  ctx.lineWidth = radius * 0.12;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(radius * 0.18, -radius * 0.42);
  ctx.lineTo(radius * 0.72, -radius * 0.18);
  ctx.lineTo(radius * 0.72, radius * 0.16);
  ctx.lineTo(radius * 0.45, 0);
  ctx.closePath();
  ctx.fillStyle = accentColor;
  ctx.fill();

  ctx.restore();
}

/** Pure luminous stickerless speedcube palette matched to the CubeRush logo */
export const SPEEDCUBE_FACE_HEX: Record<CubeColor, string> = {
  W: '#FFFFFF',
  Y: '#FFD900',
  G: '#00BE4E',
  B: '#0D6EFF',
  R: '#EE151E',
  O: '#FF7000',
  BLANK: '#F2F6FC',
};

function drawCleanFaceBase(
  ctx: CanvasRenderingContext2D,
  size: number,
  color: CubeColor
) {
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = SPEEDCUBE_FACE_HEX[color] || COLOR_HEX[color];
  ctx.fillRect(0, 0, size, size);
}

function paintCenterCap(
  ctx: CanvasRenderingContext2D,
  size: number,
  color: CubeColor,
  logoImg: HTMLImageElement | null
) {
  drawCleanFaceBase(ctx, size, color);

  const cx = size / 2;
  const cy = size / 2;
  const isWhite = color === 'W';
  const medR = size * 0.275;

  if (!isWhite) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, medR, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = size * 0.008;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.08)';
    ctx.stroke();
    ctx.restore();
  } else {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, medR * 1.04, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.16)';
    ctx.lineWidth = size * 0.008;
    ctx.stroke();
    ctx.restore();
  }

  // Draw the CubeRush logo cleanly centered inside the flush circular medallion
  if (logoImg && logoImg.complete && logoImg.naturalWidth > 0) {
    const maxBox = isWhite ? size * 0.48 : medR * 1.44;
    const natW = logoImg.naturalWidth;
    const natH = logoImg.naturalHeight;
    const scale = Math.min(maxBox / natW, maxBox / natH);
    const drawW = natW * scale;
    const drawH = natH * scale;
    ctx.drawImage(logoImg, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
  } else {
    drawVectorFacetMark(ctx, cx, cy, medR * 0.54, '#1E293B', '#F59E0B');
  }
}

export interface CenterTextureSet {
  textures: Record<PaintedColor, THREE.CanvasTexture>;
  dispose: () => void;
}

export function createCenterLogoTextures(maxAnisotropy: number): CenterTextureSet {
  const colors: PaintedColor[] = ['W', 'Y', 'G', 'B', 'R', 'O'];
  const size = 512;
  const canvases: Record<PaintedColor, HTMLCanvasElement> = {} as Record<
    PaintedColor,
    HTMLCanvasElement
  >;
  const textures: Record<PaintedColor, THREE.CanvasTexture> = {} as Record<
    PaintedColor,
    THREE.CanvasTexture
  >;

  for (const c of colors) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    paintCenterCap(ctx, size, c, null);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAnisotropy;
    tex.needsUpdate = true;
    canvases[c] = canvas;
    textures[c] = tex;
  }

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    for (const c of colors) {
      const ctx = canvases[c].getContext('2d');
      if (ctx) {
        paintCenterCap(ctx, size, c, img);
        textures[c].needsUpdate = true;
      }
    }
  };
  img.src = LOGO_URL;

  return {
    textures,
    dispose: () => {
      for (const c of colors) {
        textures[c].dispose();
      }
    },
  };
}

/** Ultra-subtle satin ceramic micro-grain bump texture so tiles feel tactile like real polymer clay */
export function createClayMicroGrainTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;

  // Deterministic pseudo-noise so surface is clean and repeatable
  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < data.length; i += 4) {
    const v = 120 + Math.floor(rand() * 22);
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/** Procedural diagonal carbon-weave bump/roughness texture */
export function createCarbonTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  const cell = 16;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const odd = ((x / cell + y / cell) & 1) === 1;
      const g = ctx.createLinearGradient(x, y, x + cell, y + cell);
      if (odd) {
        g.addColorStop(0, '#5a5a5a');
        g.addColorStop(0.5, '#a8a8a8');
        g.addColorStop(1, '#5a5a5a');
      } else {
        g.addColorStop(0, '#c0c0c0');
        g.addColorStop(0.5, '#686868');
        g.addColorStop(1, '#c0c0c0');
      }
      ctx.fillStyle = g;
      ctx.fillRect(x, y, cell, cell);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/** Soft cool-slate contact shadow texture matching clay studio aesthetics */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const g = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.04,
    size / 2,
    size / 2,
    size * 0.49
  );
  g.addColorStop(0, 'rgba(92, 110, 145, 0.48)');
  g.addColorStop(0.45, 'rgba(110, 128, 162, 0.24)');
  g.addColorStop(0.76, 'rgba(130, 148, 182, 0.07)');
  g.addColorStop(1, 'rgba(130, 148, 182, 0)');

  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Soft pastel clay studio backdrop floor disc texture */
export function createStudioFloorTexture(isDark: boolean): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const cx = size / 2;
  const cy = size / 2;
  const g = ctx.createRadialGradient(cx, cy, size * 0.05, cx, cy, size * 0.48);
  if (isDark) {
    g.addColorStop(0, 'rgba(38, 44, 56, 0.6)');
    g.addColorStop(0.6, 'rgba(20, 23, 30, 0.35)');
    g.addColorStop(1, 'rgba(14, 16, 20, 0)');
  } else {
    g.addColorStop(0, 'rgba(255, 255, 255, 0.34)');
    g.addColorStop(0.55, 'rgba(219, 228, 242, 0.24)');
    g.addColorStop(1, 'rgba(231, 236, 245, 0)');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  // Delicate architectural radial rings
  ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.045)' : 'rgba(100,118,148,0.12)';
  ctx.lineWidth = 2;
  for (const r of [0.22, 0.34, 0.45]) {
    ctx.beginPath();
    ctx.arc(cx, cy, size * r, 0, Math.PI * 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
