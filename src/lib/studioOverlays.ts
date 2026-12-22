export type StudioAspect = '16:9' | '9:16';

export type StudioColorThemeId =
  | 'frost-pearl'
  | 'midnight-pro'
  | 'royal-cobalt'
  | 'emerald-arena'
  | 'sunset-clay';

export interface StudioThemePreset {
  id: StudioColorThemeId;
  name: string;
  isDark: boolean;
  bgStops: [string, string, string];
  defaultAccent: string;
  titleColor: string;
  hookColor: string;
  badgeTextColor: string;
  dockBg: string;
  dockBorder: string;
  dockText: string;
  dockMutedText: string;
  tokenIdleBg: string;
  tokenIdleText: string;
  tokenDoneBg: string;
  tokenDoneText: string;
  tokenActiveText: string;
  wmBg: string;
  wmText: string;
  swatchHex: string;
}

export const STUDIO_THEME_PRESETS: Record<StudioColorThemeId, StudioThemePreset> = {
  'frost-pearl': {
    id: 'frost-pearl',
    name: 'Studio Pearl',
    isDark: false,
    bgStops: ['#F7FAFF', '#E9EFF9', '#DAE4F4'],
    defaultAccent: '#F59E0B',
    titleColor: '#0F172A',
    hookColor: '#475569',
    badgeTextColor: '#2B1600',
    dockBg: 'rgba(255, 255, 255, 0.94)',
    dockBorder: 'rgba(148, 163, 184, 0.36)',
    dockText: '#0F172A',
    dockMutedText: '#64748B',
    tokenIdleBg: '#EDF2FA',
    tokenIdleText: '#1E293B',
    tokenDoneBg: '#DCFCE7',
    tokenDoneText: '#15803D',
    tokenActiveText: '#231200',
    wmBg: 'rgba(255, 255, 255, 0.90)',
    wmText: '#1E293B',
    swatchHex: '#E9EFF9',
  },
  'midnight-pro': {
    id: 'midnight-pro',
    name: 'Midnight Pro',
    isDark: true,
    bgStops: ['#080D1A', '#11192D', '#1B2844'],
    defaultAccent: '#F59E0B',
    titleColor: '#F8FAFC',
    hookColor: '#CBD5E1',
    badgeTextColor: '#1E1100',
    dockBg: 'rgba(15, 23, 42, 0.90)',
    dockBorder: 'rgba(255, 255, 255, 0.16)',
    dockText: '#F8FAFC',
    dockMutedText: '#94A3B8',
    tokenIdleBg: 'rgba(255, 255, 255, 0.10)',
    tokenIdleText: '#E2E8F0',
    tokenDoneBg: 'rgba(16, 185, 129, 0.22)',
    tokenDoneText: '#6EE7B7',
    tokenActiveText: '#1E1100',
    wmBg: 'rgba(15, 23, 42, 0.85)',
    wmText: '#F1F5F9',
    swatchHex: '#11192D',
  },
  'royal-cobalt': {
    id: 'royal-cobalt',
    name: 'Royal Cobalt',
    isDark: true,
    bgStops: ['#091532', '#102452', '#1A3673'],
    defaultAccent: '#38BDF8',
    titleColor: '#FFFFFF',
    hookColor: '#BAE6FD',
    badgeTextColor: '#042338',
    dockBg: 'rgba(10, 24, 58, 0.90)',
    dockBorder: 'rgba(125, 211, 252, 0.28)',
    dockText: '#F8FAFC',
    dockMutedText: '#93C5FD',
    tokenIdleBg: 'rgba(56, 189, 248, 0.14)',
    tokenIdleText: '#E0F2FE',
    tokenDoneBg: 'rgba(16, 185, 129, 0.24)',
    tokenDoneText: '#6EE7B7',
    tokenActiveText: '#042338',
    wmBg: 'rgba(10, 24, 58, 0.86)',
    wmText: '#E0F2FE',
    swatchHex: '#102452',
  },
  'emerald-arena': {
    id: 'emerald-arena',
    name: 'Emerald Arena',
    isDark: true,
    bgStops: ['#061A16', '#0C2D26', '#144237'],
    defaultAccent: '#10B981',
    titleColor: '#FFFFFF',
    hookColor: '#A7F3D0',
    badgeTextColor: '#022C22',
    dockBg: 'rgba(6, 30, 25, 0.90)',
    dockBorder: 'rgba(52, 211, 153, 0.28)',
    dockText: '#ECFDF5',
    dockMutedText: '#6EE7B7',
    tokenIdleBg: 'rgba(16, 185, 129, 0.14)',
    tokenIdleText: '#D1FAE5',
    tokenDoneBg: 'rgba(250, 204, 21, 0.20)',
    tokenDoneText: '#FDE68A',
    tokenActiveText: '#022C22',
    wmBg: 'rgba(6, 30, 25, 0.86)',
    wmText: '#ECFDF5',
    swatchHex: '#0C2D26',
  },
  'sunset-clay': {
    id: 'sunset-clay',
    name: 'Warm Editorial',
    isDark: false,
    bgStops: ['#FDF9F3', '#F5EBDC', '#EADAC2'],
    defaultAccent: '#EA580C',
    titleColor: '#23140E',
    hookColor: '#6B4C3B',
    badgeTextColor: '#FFFFFF',
    dockBg: 'rgba(255, 251, 245, 0.95)',
    dockBorder: 'rgba(217, 155, 102, 0.38)',
    dockText: '#23140E',
    dockMutedText: '#7C5D4B',
    tokenIdleBg: '#F3E8D8',
    tokenIdleText: '#3B2317',
    tokenDoneBg: '#DCFCE7',
    tokenDoneText: '#15803D',
    tokenActiveText: '#FFFFFF',
    wmBg: 'rgba(255, 251, 245, 0.92)',
    wmText: '#23140E',
    swatchHex: '#F5EBDC',
  },
};

export interface RecordedMoveTiming {
  idx: number;
  move: string;
  startSec: number;
  endSec: number;
}

export interface CustomTextLayer {
  id: string;
  text: string;
  startSec: number;
  endSec: number;
  positionY: 'top' | 'upper-mid' | 'lower-mid' | 'bottom';
  color: string;
  bgColor: string;
  fontSize: number;
  bold: boolean;
}

export interface VideoEditorProject {
  durationSec: number;
  trimStart: number;
  trimEnd: number;
  speed: number;
  themeId: StudioColorThemeId;
  accentColor: string;
  brightness: number;
  contrast: number;
  saturation: number;
  cubeZoom: number;
  titleLayer: {
    enabled: boolean;
    badge: string;
    title: string;
    hook: string;
    showHook: boolean;
    position: 'top' | 'bottom';
    startSec: number;
    endSec: number;
    scale: number;
    customTitleColor?: string;
  };
  algLayer: {
    enabled: boolean;
    position: 'bottom' | 'top';
    startSec: number;
    endSec: number;
    showCounter: boolean;
    showProgress: boolean;
    moves: string[];
    moveTimings: RecordedMoveTiming[];
  };
  outroLayer: {
    enabled: boolean;
    headline: string;
    subtext: string;
    startSec: number;
    endSec: number;
  };
  watermarkLayer: {
    enabled: boolean;
    label: string;
  };
  customTexts: CustomTextLayer[];
}

export function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const word of words) {
    const test = cur ? `${cur} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      cur = test;
    } else {
      if (cur) lines.push(cur);
      cur = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (cur && lines.length < maxLines) {
    lines.push(cur);
  }
  return lines;
}

export function drawContainedVisual(
  ctx: CanvasRenderingContext2D,
  src: HTMLCanvasElement | HTMLVideoElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  zoom = 1
) {
  const sw = src instanceof HTMLVideoElement ? src.videoWidth || 1 : src.width || 1;
  const sh = src instanceof HTMLVideoElement ? src.videoHeight || 1 : src.height || 1;
  if (sw <= 1 || sh <= 1) return;
  const scale = Math.min(dw / sw, dh / sh) * zoom;
  const rw = sw * scale;
  const rh = sh * scale;
  const ox = dx + (dw - rw) / 2;
  const oy = dy + (dh - rh) / 2;
  ctx.drawImage(src, 0, 0, sw, sh, ox, oy, rw, rh);
}

export interface OverlayRenderInput {
  width: number;
  height: number;
  aspect: StudioAspect;
  timeSec: number;
  phase: 'intro' | 'performing' | 'outro';
  phaseElapsedSec: number;
  themeId: StudioColorThemeId;
  accentColor: string;
  titleLayer: {
    enabled: boolean;
    badge: string;
    title: string;
    hook: string;
    showHook: boolean;
    position: 'top' | 'bottom';
    scale?: number;
    customTitleColor?: string;
  };
  algLayer: {
    enabled: boolean;
    position: 'bottom' | 'top';
    showCounter: boolean;
    showProgress: boolean;
    moves: string[];
    activeIdx: number | null;
    completedCount: number;
  };
  outroLayer: {
    enabled: boolean;
    headline: string;
    subtext: string;
  };
  watermarkLayer: {
    enabled: boolean;
    label: string;
  };
  customTexts?: CustomTextLayer[];
  logoImg?: HTMLImageElement | null;
  cubeZoom?: number;
  filterCss?: string;
}

/**
 * Draws the clean non-overlapping studio frame with:
 * - Refined studio backdrop gradient & subtle accent glow
 * - 3D Cube framed strictly in its center safe viewport (never obscured by captions or alg dock)
 * - Compact editorial header caption
 * - Sleek frosted bottom algorithm dock
 * - Smooth outro CTA card & subtle brand watermark
 */
export function renderStudioCompositeFrame(
  ctx: CanvasRenderingContext2D,
  srcVisual: HTMLCanvasElement | HTMLVideoElement,
  input: OverlayRenderInput,
  options?: {
    visualAlreadyHasBackdrop?: boolean;
  }
) {
  const { width: W, height: H, aspect } = input;
  const isPortrait = aspect === '9:16';
  const theme = STUDIO_THEME_PRESETS[input.themeId] ?? STUDIO_THEME_PRESETS['frost-pearl'];
  const accent = /^#[0-9a-fA-F]{6}$/.test(input.accentColor)
    ? input.accentColor
    : theme.defaultAccent;

  const fontDisplay = '"Outfit", system-ui, -apple-system, sans-serif';
  const fontSans = '"DM Sans", system-ui, -apple-system, sans-serif';
  const fontMono = '"JetBrains Mono", ui-monospace, monospace';

  // 1. Studio backdrop gradient
  const bgGrad = ctx.createLinearGradient(0, 0, W * 0.25, H);
  bgGrad.addColorStop(0, theme.bgStops[0]);
  bgGrad.addColorStop(0.54, theme.bgStops[1]);
  bgGrad.addColorStop(1, theme.bgStops[2]);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Ambient soft studio aura behind center cube
  const centerStageY = isPortrait ? H * 0.49 : H * 0.47;
  const glowGrad = ctx.createRadialGradient(
    W * 0.5,
    centerStageY,
    24,
    W * 0.5,
    centerStageY,
    W * (isPortrait ? 0.54 : 0.36)
  );
  glowGrad.addColorStop(0, `${accent}24`);
  glowGrad.addColorStop(0.55, `${accent}0A`);
  glowGrad.addColorStop(1, `${accent}00`);
  ctx.fillStyle = glowGrad;
  ctx.fillRect(0, 0, W, H);

  // 2. Hero Cube Stage (strictly contained in clear center zone so overlays NEVER overlap cube!)
  const safeBox = isPortrait
    ? { x: 24, y: 205, w: W - 48, h: 790 }
    : { x: 150, y: 108, w: W - 300, h: 462 };

  ctx.save();
  if (input.filterCss && input.filterCss !== 'none') {
    ctx.filter = input.filterCss;
  }
  const zoom = input.cubeZoom ?? 1;
  if (options?.visualAlreadyHasBackdrop) {
    const vw =
      srcVisual instanceof HTMLVideoElement ? srcVisual.videoWidth || W : srcVisual.width || W;
    const vh =
      srcVisual instanceof HTMLVideoElement ? srcVisual.videoHeight || H : srcVisual.height || H;
    const sx = (safeBox.x / W) * vw;
    const sy = (safeBox.y / H) * vh;
    const sw = (safeBox.w / W) * vw;
    const sh = (safeBox.h / H) * vh;

    roundRectPath(ctx, safeBox.x, safeBox.y, safeBox.w, safeBox.h, 28);
    ctx.clip();
    ctx.fillStyle = '#F4F7FC';
    ctx.fillRect(safeBox.x, safeBox.y, safeBox.w, safeBox.h);

    const dw = safeBox.w * zoom;
    const dh = safeBox.h * zoom;
    const dx = safeBox.x + (safeBox.w - dw) / 2;
    const dy = safeBox.y + (safeBox.h - dh) / 2;
    ctx.drawImage(srcVisual, sx, sy, sw, sh, dx, dy, dw, dh);

    if (theme.isDark) {
      const edgeGrad = ctx.createRadialGradient(
        safeBox.x + safeBox.w * 0.5,
        safeBox.y + safeBox.h * 0.5,
        safeBox.w * 0.25,
        safeBox.x + safeBox.w * 0.5,
        safeBox.y + safeBox.h * 0.5,
        Math.max(safeBox.w, safeBox.h) * 0.65
      );
      edgeGrad.addColorStop(0, 'rgba(8, 13, 26, 0)');
      edgeGrad.addColorStop(1, 'rgba(8, 13, 26, 0.22)');
      ctx.fillStyle = edgeGrad;
      ctx.fillRect(safeBox.x, safeBox.y, safeBox.w, safeBox.h);
    }
  } else {
    drawContainedVisual(ctx, srcVisual, safeBox.x, safeBox.y, safeBox.w, safeBox.h, zoom);
  }
  ctx.restore();

  if (options?.visualAlreadyHasBackdrop) {
    ctx.save();
    roundRectPath(ctx, safeBox.x, safeBox.y, safeBox.w, safeBox.h, 28);
    ctx.strokeStyle = theme.dockBorder;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  const padX = isPortrait ? 42 : 48;

  // 3. Title & Hook Layer (placed strictly in top or bottom safe zone, NEVER covering cube!)
  if (input.titleLayer.enabled) {
    const enter = input.phase === 'intro' ? Math.min(1, input.phaseElapsedSec / 0.35) : 1;
    const ease = 1 - Math.pow(1 - enter, 3);
    const tScale = input.titleLayer.scale ?? 1;
    const showTop = input.titleLayer.position === 'top';
    const headerCenterX = W / 2;

    ctx.save();
    ctx.globalAlpha = ease;
    ctx.textAlign = 'center';

    const badgeText = (input.titleLayer.badge || '3D CUBE STUDIO').toUpperCase();
    const badgeFontPx = Math.round((isPortrait ? 18 : 14) * tScale);
    ctx.font = `800 ${badgeFontPx}px ${fontSans}`;
    const badgeW = ctx.measureText(badgeText).width + (isPortrait ? 30 : 24);
    const badgeH = isPortrait ? 32 : 26;

    const topY = showTop
      ? (isPortrait ? 42 : 20)
      : H - (isPortrait ? 205 : 112);

    // Sleek accent pill badge
    roundRectPath(ctx, headerCenterX - badgeW / 2, topY, badgeW, badgeH, 999);
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.fillStyle = theme.badgeTextColor;
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, headerCenterX, topY + badgeH / 2 + 1);

    // Crisp editorial title cleanly underneath badge
    const titleFontPx = Math.round((isPortrait ? 40 : 32) * tScale);
    ctx.font = `800 ${titleFontPx}px ${fontDisplay}`;
    ctx.fillStyle = input.titleLayer.customTitleColor || theme.titleColor;
    ctx.textBaseline = 'top';
    const maxTitleW = W - padX * 2;
    const titleLines = wrapTextLines(ctx, input.titleLayer.title, maxTitleW, isPortrait ? 2 : 1);
    const titleStartY = topY + badgeH + (isPortrait ? 12 : 8);
    const titleLineH = Math.round(titleFontPx * 1.12);
    titleLines.forEach((ln, idx) => {
      ctx.fillText(ln, headerCenterX, titleStartY + idx * titleLineH);
    });

    // Optional hook line only when enabled & visible cleanly inside safe zone
    if (input.titleLayer.showHook && input.titleLayer.hook.trim()) {
      const hookFontPx = Math.round((isPortrait ? 21 : 16) * tScale);
      ctx.font = `600 ${hookFontPx}px ${fontSans}`;
      ctx.fillStyle = theme.hookColor;
      const hookY = titleStartY + titleLines.length * titleLineH + 4;
      const hookLines = wrapTextLines(ctx, input.titleLayer.hook, maxTitleW - 24, 1);
      if (hookLines[0] && hookY < (isPortrait ? 186 : 96)) {
        ctx.fillText(hookLines[0], headerCenterX, hookY);
      }
    }

    ctx.textAlign = 'left';
    ctx.restore();
  }

  // 4. Algorithm Bar Layer (Bottom dock by default — sleek frosted glass, ZERO overlap with cube!)
  if (input.algLayer.enabled && input.algLayer.moves.length > 0 && input.phase !== 'outro') {
    const algAtTop = input.algLayer.position === 'top';
    const dockW = W - padX * 2;
    const dockH = isPortrait ? 148 : 96;
    const dockX = padX;
    const dockY = algAtTop
      ? (isPortrait ? 198 : 102)
      : H - dockH - (isPortrait ? 86 : 36);

    ctx.save();
    ctx.shadowColor = theme.isDark ? 'rgba(0, 0, 0, 0.36)' : 'rgba(15, 23, 42, 0.12)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    roundRectPath(ctx, dockX, dockY, dockW, dockH, isPortrait ? 24 : 20);
    ctx.fillStyle = theme.dockBg;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    ctx.strokeStyle = theme.dockBorder;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const innerPad = isPortrait ? 22 : 20;
    const totalMoves = input.algLayer.moves.length;
    const stepNum = Math.min(
      totalMoves,
      input.algLayer.completedCount + (input.algLayer.activeIdx !== null ? 1 : 0)
    );

    // Top meta row inside dock
    if (input.algLayer.showCounter || input.algLayer.showProgress) {
      const topRowY = dockY + (isPortrait ? 24 : 18);
      if (input.algLayer.showCounter) {
        ctx.textBaseline = 'middle';
        ctx.font = `700 ${isPortrait ? 17 : 13}px ${fontSans}`;
        ctx.fillStyle = theme.dockMutedText;
        ctx.fillText('ALGORITHM', dockX + innerPad, topRowY);

        const countText = `${stepNum} / ${totalMoves}`;
        ctx.font = `800 ${isPortrait ? 18 : 14}px ${fontMono}`;
        ctx.fillStyle = accent;
        ctx.textAlign = 'right';
        ctx.fillText(countText, dockX + dockW - innerPad, topRowY);
        ctx.textAlign = 'left';
      }

      if (input.algLayer.showProgress) {
        const barY = dockY + (isPortrait ? 44 : 33);
        const barW = dockW - innerPad * 2;
        const pct = totalMoves > 0 ? stepNum / totalMoves : 0;
        roundRectPath(ctx, dockX + innerPad, barY, barW, 4, 2);
        ctx.fillStyle = theme.tokenIdleBg;
        ctx.fill();
        if (pct > 0) {
          roundRectPath(ctx, dockX + innerPad, barY, Math.max(10, barW * pct), 4, 2);
          ctx.fillStyle = accent;
          ctx.fill();
        }
      }
    }

    // Centered window of crisp move tiles
    const tokens = input.algLayer.moves;
    const focusIdx =
      input.algLayer.activeIdx !== null
        ? input.algLayer.activeIdx
        : Math.min(tokens.length - 1, Math.max(0, input.algLayer.completedCount - 1));
    const maxVisible = isPortrait ? 7 : 12;
    let start = Math.max(0, focusIdx - Math.floor(maxVisible / 2));
    if (start + maxVisible > tokens.length) {
      start = Math.max(0, tokens.length - maxVisible);
    }
    const visible = tokens.slice(start, start + maxVisible);

    const tokY = dockY + (isPortrait ? 96 : 64);
    const tokH = isPortrait ? 58 : 40;
    const tokGap = isPortrait ? 10 : 9;
    ctx.font = `800 ${isPortrait ? 28 : 20}px ${fontMono}`;
    const widths = visible.map((t) =>
      Math.max(isPortrait ? 64 : 46, ctx.measureText(t).width + (isPortrait ? 24 : 20))
    );
    const totalRowW =
      widths.reduce((a, b) => a + b, 0) + tokGap * Math.max(0, visible.length - 1);
    let cursorX = dockX + (dockW - totalRowW) / 2;

    visible.forEach((tok, localIdx) => {
      const idx = start + localIdx;
      const w = widths[localIdx];
      const isActive = idx === input.algLayer.activeIdx;
      const isDone = idx < input.algLayer.completedCount;

      roundRectPath(ctx, cursorX, tokY - tokH / 2, w, tokH, isPortrait ? 14 : 11);
      if (isActive) {
        ctx.fillStyle = accent;
        ctx.shadowColor = `${accent}66`;
        ctx.shadowBlur = 14;
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = theme.tokenActiveText;
      } else if (isDone) {
        ctx.fillStyle = theme.tokenDoneBg;
        ctx.fill();
        ctx.fillStyle = theme.tokenDoneText;
      } else {
        ctx.fillStyle = theme.tokenIdleBg;
        ctx.fill();
        ctx.fillStyle = theme.tokenIdleText;
      }

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tok, cursorX + w / 2, tokY + 1);
      ctx.textAlign = 'left';
      cursorX += w + tokGap;
    });

    ctx.restore();
  }

  // 5. Outro CTA Card (in bottom safe dock while cube lifts away)
  if (input.outroLayer.enabled && input.phase === 'outro') {
    const enter = Math.min(1, Math.max(0.15, input.phaseElapsedSec / 0.35));
    const cardW = isPortrait ? W - padX * 2 : 660;
    const cardH = isPortrait ? 148 : 98;
    const cx = (W - cardW) / 2;
    const cy = H - cardH - (isPortrait ? 86 : 36);

    ctx.save();
    ctx.globalAlpha = enter;
    ctx.shadowColor = theme.isDark ? 'rgba(0,0,0,0.4)' : 'rgba(15, 23, 42, 0.14)';
    ctx.shadowBlur = 26;
    roundRectPath(ctx, cx, cy, cardW, cardH, 24);
    ctx.fillStyle = theme.dockBg;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = accent;
    ctx.font = `800 ${isPortrait ? 32 : 24}px ${fontDisplay}`;
    ctx.fillText(
      input.outroLayer.headline || 'Follow for Daily Cube Algs!',
      W / 2,
      cy + (isPortrait ? 52 : 34)
    );
    ctx.fillStyle = theme.dockText;
    ctx.font = `600 ${isPortrait ? 20 : 15}px ${fontSans}`;
    ctx.fillText(
      (input.outroLayer.subtext || input.titleLayer.title).slice(0, 48),
      W / 2,
      cy + (isPortrait ? 100 : 68)
    );
    ctx.textAlign = 'left';
    ctx.restore();
  }

  // 6. Custom Text Layers (from CapCut-style Editor)
  if (input.customTexts && input.customTexts.length > 0) {
    for (const ct of input.customTexts) {
      if (input.timeSec < ct.startSec || input.timeSec > ct.endSec || !ct.text.trim()) continue;
      const yMap: Record<CustomTextLayer['positionY'], number> = {
        top: isPortrait ? 218 : 114,
        'upper-mid': isPortrait ? 310 : 166,
        'lower-mid': isPortrait ? H - 295 : H - 172,
        bottom: isPortrait ? H - 210 : H - 118,
      };
      const cy = yMap[ct.positionY] ?? (isPortrait ? H - 295 : H - 172);
      const pxFont = Math.round(ct.fontSize * (isPortrait ? 1 : 0.85));

      ctx.save();
      ctx.font = `${ct.bold ? 800 : 600} ${pxFont}px ${fontDisplay}`;
      const textW = Math.min(W - padX * 2 - 36, ctx.measureText(ct.text).width);
      const pillW = textW + 34;
      const pillH = pxFont + 22;
      const px = (W - pillW) / 2;

      if (ct.bgColor && ct.bgColor !== 'transparent') {
        roundRectPath(ctx, px, cy - pillH / 2, pillW, pillH, 14);
        ctx.fillStyle = ct.bgColor;
        ctx.fill();
      }
      ctx.fillStyle = ct.color || '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ct.text.slice(0, 56), W / 2, cy + 1, W - padX * 2 - 16);
      ctx.restore();
    }
  }

  // 7. Subtle non-intrusive Brand Watermark (strictly outside cube & dock)
  if (input.watermarkLayer.enabled && input.watermarkLayer.label.trim()) {
    const wmLabel = input.watermarkLayer.label.trim().slice(0, 22);
    const wmH = isPortrait ? 36 : 28;
    const wmY = isPortrait ? H - 40 : H - 20;
    const wmFont = isPortrait ? 18 : 14;
    ctx.save();
    ctx.font = `700 ${wmFont}px ${fontDisplay}`;
    const hasLogo = Boolean(input.logoImg);
    const wmW = ctx.measureText(wmLabel).width + (hasLogo ? wmH + 14 : 22);
    const wmX = isPortrait ? (W - wmW) / 2 : W - padX - wmW;

    roundRectPath(ctx, wmX, wmY - wmH / 2, wmW, wmH, 999);
    ctx.fillStyle = theme.wmBg;
    ctx.fill();
    ctx.strokeStyle = theme.dockBorder;
    ctx.lineWidth = 1;
    ctx.stroke();

    if (input.logoImg) {
      ctx.drawImage(
        input.logoImg,
        wmX + 5,
        wmY - (wmH - 8) / 2,
        wmH - 8,
        wmH - 8
      );
    }
    ctx.fillStyle = theme.wmText;
    ctx.textBaseline = 'middle';
    ctx.fillText(wmLabel, wmX + (hasLogo ? wmH + 2 : 11), wmY + 1);
    ctx.restore();
  }
}

export function resolveAlgStateAtTime(
  timeSec: number,
  algStartSec: number,
  algEndSec: number,
  moves: string[],
  moveTimings: RecordedMoveTiming[]
): { activeIdx: number | null; completedCount: number } {
  if (moves.length === 0) return { activeIdx: null, completedCount: 0 };
  if (moveTimings.length > 0) {
    let completed = 0;
    let active: number | null = null;
    for (const mt of moveTimings) {
      if (timeSec >= mt.endSec) {
        completed = Math.max(completed, mt.idx + 1);
      } else if (timeSec >= mt.startSec && timeSec < mt.endSec) {
        active = mt.idx;
      }
    }
    return { activeIdx: active, completedCount: completed };
  }
  const span = Math.max(0.4, algEndSec - algStartSec);
  const progress = Math.max(0, Math.min(1, (timeSec - algStartSec) / span));
  const completedCount = Math.min(moves.length, Math.floor(progress * moves.length));
  const activeIdx = progress > 0 && progress < 1 ? Math.min(moves.length - 1, completedCount) : null;
  return { activeIdx, completedCount };
}
