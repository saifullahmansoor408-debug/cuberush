import type { AlgCase } from '../cube/types';

interface AlgDiagram2DProps {
  algCase: AlgCase;
  size?: number;
}

/**
 * Renders a razor-sharp WCA-style top-down SVG diagram for any OLL or PLL case.
 * OLL shows exact yellow top stickers + flanking yellow side strips derived from the algorithm.
 * PLL shows a full yellow U-face with crisp corner/edge permutation vectors.
 */
export function AlgDiagram2D({ algCase, size = 72 }: AlgDiagram2DProps) {
  const isOLL = algCase.group === 'OLL';
  const cell = 20;
  const gap = 3;
  const sideThick = 5;
  const gridOffset = 10;
  const total = 100;

  const centerOf = (idx: number) => {
    const r = Math.floor(idx / 3);
    const c = idx % 3;
    const x = gridOffset + c * (cell + gap) + cell / 2 + 7;
    const y = gridOffset + r * (cell + gap) + cell / 2 + 7;
    return { x, y };
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${total} ${total}`}
      className="shrink-0"
      aria-label={`${algCase.name} top-down diagram`}
    >
      {/* Background plate */}
      <rect x="0" y="0" width={total} height={total} rx="14" fill="#2D3546" />

      {/* 3x3 Top Face Grid */}
      {Array.from({ length: 9 }).map((_, idx) => {
        const r = Math.floor(idx / 3);
        const c = idx % 3;
        const x = gridOffset + 7 + c * (cell + gap);
        const y = gridOffset + 7 + r * (cell + gap);
        const oriented = isOLL ? algCase.topMask?.[idx] === 1 : true;
        return (
          <rect
            key={idx}
            x={x}
            y={y}
            width={cell}
            height={cell}
            rx="5.5"
            fill={oriented ? '#FFD43B' : '#475569'}
            stroke={oriented ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.12)'}
            strokeWidth="1"
          />
        );
      })}

      {/* OLL Flanking Side Bars showing where unoriented yellow stickers point */}
      {isOLL && algCase.sideMask && (
        <>
          {/* Front (bottom edge) */}
          {algCase.sideMask.front.map((val, i) =>
            val ? (
              <rect
                key={`f-${i}`}
                x={gridOffset + 7 + i * (cell + gap)}
                y={gridOffset + 7 + 3 * cell + 2 * gap + 3}
                width={cell}
                height={sideThick}
                rx="2"
                fill="#FFD43B"
              />
            ) : null
          )}
          {/* Back (top edge) — sideMask.back is ordered right-to-left (x=1,0,-1) */}
          {algCase.sideMask.back.map((val, i) => {
            const col = 2 - i;
            return val ? (
              <rect
                key={`b-${i}`}
                x={gridOffset + 7 + col * (cell + gap)}
                y={gridOffset + 7 - sideThick - 3}
                width={cell}
                height={sideThick}
                rx="2.5"
                fill="#FFD43B"
              />
            ) : null;
          })}
          {/* Left edge — sideMask.left is ordered back-to-front (z=-1,0,1) */}
          {algCase.sideMask.left.map((val, i) =>
            val ? (
              <rect
                key={`l-${i}`}
                x={gridOffset + 7 - sideThick - 3}
                y={gridOffset + 7 + i * (cell + gap)}
                width={sideThick}
                height={cell}
                rx="2.5"
                fill="#FFD43B"
              />
            ) : null
          )}
          {/* Right edge — sideMask.right is ordered front-to-back (z=1,0,-1) */}
          {algCase.sideMask.right.map((val, i) => {
            const row = 2 - i;
            return val ? (
              <rect
                key={`r-${i}`}
                x={gridOffset + 7 + 3 * cell + 2 * gap + 3}
                y={gridOffset + 7 + row * (cell + gap)}
                width={sideThick}
                height={cell}
                rx="2.5"
                fill="#FFD43B"
              />
            ) : null;
          })}
        </>
      )}

      {/* PLL Permutation Arrows */}
      {!isOLL && algCase.pllArrows && (
        <g>
          <defs>
            <marker
              id={`arr-c-${algCase.id}`}
              markerWidth="6"
              markerHeight="6"
              refX="5"
              refY="3"
              orient="auto"
            >
              <polygon points="0 0, 6 3, 0 6" fill="#1E293B" />
            </marker>
            <marker
              id={`arr-e-${algCase.id}`}
              markerWidth="6"
              markerHeight="6"
              refX="5"
              refY="3"
              orient="auto"
            >
              <polygon points="0 0, 6 3, 0 6" fill="#E11D48" />
            </marker>
          </defs>
          {algCase.pllArrows.map((arrow, idx) => {
            const a = centerOf(arrow.from);
            const b = centerOf(arrow.to);
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const len = Math.hypot(dx, dy) || 1;
            const ux = dx / len;
            const uy = dy / len;
            const x1 = a.x + ux * 5;
            const y1 = a.y + uy * 5;
            const x2 = b.x - ux * 6;
            const y2 = b.y - uy * 6;
            const isCorner = arrow.type === 'corner';
            return (
              <line
                key={idx}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={isCorner ? '#1E293B' : '#E11D48'}
                strokeWidth="3.2"
                strokeLinecap="round"
                markerEnd={`url(#${isCorner ? 'arr-c' : 'arr-e'}-${algCase.id})`}
              />
            );
          })}
        </g>
      )}
    </svg>
  );
}
