import { useEffect, useMemo, useRef, useState } from 'react';
import { applyMovesToStickers, createSolvedStickers, getFaceGridCoords, getStickerColorAt } from '../cube/cubeEngine';
import { COLOR_HEX, type PaintedColor } from '../cube/types';
import { patternThumbnailRenderer } from '../three/patternThumbnailRenderer';

interface Pattern3DCubeProps {
  patternId: string;
  alg: string;
  front: PaintedColor[];
  className?: string;
}

/**
 * Displays a crisp 2-side (White Top + Red Front orientation) 3D Rubik's cube snapshot
 * for every pattern card, backed by a single shared offscreen WebGL renderer + IndexedDB cache
 * and an instant 2-side isometric SVG fallback while queued.
 */
export function Pattern3DCube({
  patternId,
  alg,
  front,
  className = 'w-[74px] h-[74px]',
}: Pattern3DCubeProps) {
  const key = `${patternId}::${alg.trim()}`;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [src, setSrc] = useState<string | null>(() =>
    patternThumbnailRenderer.getCachedSync(key)
  );
  const [isVisible, setIsVisible] = useState(false);

  // Instant 2-side fallback faces (Top + Front) rendered only until WebGL snapshot finishes
  const fallbackFaces = useMemo(() => {
    if (src) return null;
    if (!alg.trim()) {
      const w: PaintedColor[] = Array(9).fill('W');
      return { top: w, front };
    }
    const solved = createSolvedStickers();
    const state = applyMovesToStickers(solved, alg);
    const topCols = getFaceGridCoords('U').map((c) => {
      const col = getStickerColorAt(state, c.pos, c.normal);
      return col === 'BLANK' ? 'W' : col;
    });
    const frontCols = getFaceGridCoords('F').map((c) => {
      const col = getStickerColorAt(state, c.pos, c.normal);
      return col === 'BLANK' ? 'R' : col;
    });
    return { top: topCols, front: frontCols };
  }, [src, alg, front]);

  useEffect(() => {
    const syncCached = patternThumbnailRenderer.getCachedSync(key);
    setSrc(syncCached);
    if (syncCached) return;

    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setIsVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '160px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [key]);

  useEffect(() => {
    if (src) return;
    let cancelRequest: (() => void) | null = null;
    cancelRequest = patternThumbnailRenderer.requestThumbnail(
      patternId,
      alg,
      isVisible,
      (dataUrl) => setSrc(dataUrl)
    );
    return () => cancelRequest?.();
  }, [patternId, alg, isVisible, src]);

  return (
    <div
      ref={containerRef}
      className={`relative flex items-center justify-center shrink-0 select-none ${className}`}
      aria-hidden="true"
    >
      {src ? (
        <img
          src={src}
          alt=""
          draggable={false}
          className="w-full h-full object-contain drop-shadow-[0_6px_10px_rgba(15,23,42,0.18)]"
        />
      ) : fallbackFaces ? (
        <svg viewBox="0 0 100 104" className="w-full h-full drop-shadow-[0_4px_7px_rgba(15,23,42,0.16)]">
          {/* Seamless tight 2-side perspective cube with flush colored pieces */}
          {fallbackFaces.top.map((col, idx) => {
            const r = Math.floor(idx / 3);
            const c = idx % 3;
            const y0 = 12 + r * 9.3;
            const y1 = y0 + 8.6;
            const xL0 = 20 - r * 3.0;
            const xR0 = 80 + r * 3.0;
            const xL1 = 20 - (r + 0.92) * 3.0;
            const xR1 = 80 + (r + 0.92) * 3.0;
            const w0 = (xR0 - xL0) / 3;
            const w1 = (xR1 - xL1) / 3;
            const p1 = `${xL0 + c * w0 + 0.6},${y0}`;
            const p2 = `${xL0 + (c + 1) * w0 - 0.6},${y0}`;
            const p3 = `${xL1 + (c + 1) * w1 - 0.6},${y1}`;
            const p4 = `${xL1 + c * w1 + 0.6},${y1}`;
            return (
              <polygon
                key={`t-${idx}`}
                points={`${p1} ${p2} ${p3} ${p4}`}
                fill={COLOR_HEX[col]}
                stroke={COLOR_HEX[col]}
                strokeWidth="1.2"
                strokeLinejoin="round"
              />
            );
          })}
          {fallbackFaces.front.map((col, idx) => {
            const r = Math.floor(idx / 3);
            const c = idx % 3;
            const x = 11 + c * 26.2;
            const y = 42 + r * 17.2;
            return (
              <rect
                key={`f-${idx}`}
                x={x}
                y={y}
                width={25.1}
                height={16.1}
                rx={2.8}
                fill={COLOR_HEX[col]}
              />
            );
          })}
        </svg>
      ) : null}
    </div>
  );
}
