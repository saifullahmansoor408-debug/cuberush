import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef } from 'react';

export interface PartyPopperHandle {
  trigger: () => void;
}

type ConfettiShape = 'rect' | 'diamond' | 'ribbon' | 'star';

interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  aspect: number;
  color: string;
  highlightColor: string;
  isMetallic: boolean;
  rotation: number;
  rotSpeed: number;
  tilt: number;
  tiltSpeed: number;
  wobblePhase: number;
  wobbleFreq: number;
  wobbleAmp: number;
  drag: number;
  gravity: number;
  shape: ConfettiShape;
  delay: number;
  life: number;
  maxLife: number;
}

interface PuffRing {
  x: number;
  y: number;
  angle: number;
  life: number;
  maxLife: number;
  radius: number;
  color: string;
}

const PALETTE: ReadonlyArray<{ color: string; highlight: string; metallic: boolean }> = [
  { color: '#F59E0B', highlight: '#FEF3C7', metallic: true },  // Warm gold
  { color: '#FBBF24', highlight: '#FFFBEB', metallic: true },  // Champagne gold
  { color: '#E2E8F0', highlight: '#FFFFFF', metallic: true },  // Crisp silver
  { color: '#EF4444', highlight: '#FCA5A5', metallic: false }, // Cube red
  { color: '#22C55E', highlight: '#86EFAC', metallic: false }, // Cube green
  { color: '#2563EB', highlight: '#93C5FD', metallic: false }, // Cube blue
  { color: '#F97316', highlight: '#FDBA74', metallic: false }, // Cube orange
  { color: '#EC4899', highlight: '#FBCFE8', metallic: false }, // Festive pink
  { color: '#8B5CF6', highlight: '#DDD6FE', metallic: false }, // Violet
  { color: '#FFFFFF', highlight: '#FFFFFF', metallic: false }, // Clean white
];

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function drawFourPointStar(ctx: CanvasRenderingContext2D, r: number) {
  const inner = r * 0.36;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const rad = i % 2 === 0 ? r : inner;
    const px = Math.cos(a) * rad;
    const py = Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

export const PartyPopperOverlay = forwardRef<PartyPopperHandle>((_, ref) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<ConfettiParticle[]>([]);
  const puffsRef = useRef<PuffRing[]>([]);
  const animFrameRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);
  const sizeRef = useRef<{ w: number; h: number; dpr: number }>({ w: 1, h: 1, dpr: 1 });

  const resize = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    sizeRef.current = { w, h, dpr };
    canvas.width = Math.max(1, Math.floor(w * dpr));
    canvas.height = Math.max(1, Math.floor(h * dpr));
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }, []);

  const startLoop = useCallback(() => {
    if (animFrameRef.current !== null) return;
    lastTimeRef.current = performance.now();

    const loop = (now: number) => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) {
        animFrameRef.current = null;
        return;
      }

      const dt = Math.min(0.045, Math.max(0.001, (now - lastTimeRef.current) / 1000));
      lastTimeRef.current = now;

      const { w, h } = sizeRef.current;
      ctx.clearRect(0, 0, w, h);

      // Draw crisp subtle cannon flash puffs
      const puffs = puffsRef.current;
      for (let i = puffs.length - 1; i >= 0; i--) {
        const pf = puffs[i];
        pf.life += dt;
        if (pf.life >= pf.maxLife) {
          puffs.splice(i, 1);
          continue;
        }
        const t = pf.life / pf.maxLife;
        const ease = 1 - Math.pow(1 - t, 3);
        const r = pf.radius * (0.4 + ease * 1.45);
        ctx.save();
        ctx.translate(pf.x, pf.y);
        ctx.rotate(pf.angle);
        ctx.globalAlpha = (1 - t) * 0.42;
        const grad = ctx.createRadialGradient(0, 0, r * 0.08, 0, 0, r);
        grad.addColorStop(0, pf.color);
        grad.addColorStop(0.6, 'rgba(255, 248, 220, 0.35)');
        grad.addColorStop(1, 'rgba(255, 248, 220, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(r * 0.35, 0, r * 1.25, r * 0.65, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Draw fluttering 3D foil & ribbon confetti
      const particles = particlesRef.current;
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        if (p.delay > 0) {
          p.delay -= dt;
          continue;
        }

        p.life += dt;
        if (p.life >= p.maxLife || p.y > h + 90) {
          particles.splice(i, 1);
          continue;
        }

        // Aerodynamic drag + gravity + gentle sideways flutter
        const damp = Math.exp(-p.drag * dt);
        p.vx *= damp;
        p.vy *= damp;
        p.vy += p.gravity * dt;

        p.wobblePhase += p.wobbleFreq * dt;
        p.x += (p.vx + Math.sin(p.wobblePhase) * p.wobbleAmp) * dt;
        p.y += p.vy * dt;

        p.rotation += p.rotSpeed * dt;
        p.tilt += p.tiltSpeed * dt;

        const progress = p.life / p.maxLife;
        const fadeIn = Math.min(1, p.life / 0.06);
        const fadeOut = progress > 0.65 ? Math.max(0, 1 - (progress - 0.65) / 0.35) : 1;
        const alpha = fadeIn * fadeOut * fadeOut;

        const flip = Math.cos(p.tilt);
        const absFlip = Math.abs(flip);

        // Metallic glint highlights when facing the "light" edge-on
        const useHighlight = p.isMetallic && absFlip > 0.72 && Math.sin(p.tilt * 2) > 0;
        const fill = useHighlight ? p.highlightColor : p.color;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = fill;
        ctx.strokeStyle = fill;

        if (p.shape === 'rect') {
          const rw = p.size * (0.28 + absFlip * 0.72);
          const rh = p.size * p.aspect;
          ctx.fillRect(-rw * 0.5, -rh * 0.5, rw, rh);
        } else if (p.shape === 'diamond') {
          const d = p.size * 0.55;
          const dw = d * (0.25 + absFlip * 0.75);
          ctx.beginPath();
          ctx.moveTo(0, -d);
          ctx.lineTo(dw, 0);
          ctx.lineTo(0, d);
          ctx.lineTo(-dw, 0);
          ctx.closePath();
          ctx.fill();
        } else if (p.shape === 'ribbon') {
          const len = p.size * 2.55;
          const wave = Math.sin(p.wobblePhase * 1.6) * (p.size * 0.62);
          ctx.lineWidth = Math.max(2, p.size * 0.28);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-len * 0.5, -wave * 0.4);
          ctx.bezierCurveTo(-len * 0.18, wave, len * 0.18, -wave, len * 0.5, wave * 0.45);
          ctx.stroke();
        } else {
          const pulse = 0.75 + 0.25 * Math.sin(p.wobblePhase * 2.2);
          const r = p.size * 0.85 * pulse;
          ctx.globalAlpha = alpha * (0.55 + absFlip * 0.45);
          drawFourPointStar(ctx, r);
        }

        ctx.restore();
      }

      if (particles.length > 0 || puffs.length > 0) {
        animFrameRef.current = requestAnimationFrame(loop);
      } else {
        animFrameRef.current = null;
      }
    };

    animFrameRef.current = requestAnimationFrame(loop);
  }, []);

  const spawnCannon = useCallback(
    (
      originX: number,
      originY: number,
      baseAngleRad: number,
      spreadRad: number,
      count: number,
      speedMin: number,
      speedMax: number,
      delayOffset = 0,
      starCount = 6
    ) => {
      const particles = particlesRef.current;

      puffsRef.current.push({
        x: originX,
        y: originY,
        angle: baseAngleRad,
        life: 0,
        maxLife: 0.28,
        radius: 68,
        color: 'rgba(253, 230, 138, 0.85)',
      });

      for (let i = 0; i < count; i++) {
        const angle = baseAngleRad + randRange(-spreadRad * 0.5, spreadRad * 0.5);
        const speed = randRange(speedMin, speedMax);
        const swatch = PALETTE[Math.floor(Math.random() * PALETTE.length)];
        const isStar = i < starCount;
        const r = Math.random();
        const shape: ConfettiShape = isStar
          ? 'star'
          : r < 0.52
          ? 'rect'
          : r < 0.76
          ? 'diamond'
          : 'ribbon';

        particles.push({
          x: originX + randRange(-10, 10),
          y: originY + randRange(-10, 10),
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: isStar ? randRange(7.5, 11.5) : shape === 'ribbon' ? randRange(7, 10.5) : randRange(6.5, 11),
          aspect: randRange(0.45, 0.8),
          color: isStar ? '#FBBF24' : swatch.color,
          highlightColor: isStar ? '#FFFBEB' : swatch.highlight,
          isMetallic: isStar ? true : swatch.metallic,
          rotation: randRange(0, Math.PI * 2),
          rotSpeed: randRange(-6.5, 6.5),
          tilt: randRange(0, Math.PI * 2),
          tiltSpeed: randRange(5.5, 11.5) * (Math.random() < 0.5 ? 1 : -1),
          wobblePhase: randRange(0, Math.PI * 2),
          wobbleFreq: randRange(3.2, 6.8),
          wobbleAmp: shape === 'ribbon' ? randRange(22, 42) : randRange(18, 48),
          drag: shape === 'ribbon' ? randRange(2.4, 3.2) : randRange(2.0, 2.9),
          gravity: shape === 'ribbon' ? randRange(310, 420) : randRange(360, 520),
          shape,
          delay: delayOffset + randRange(0, 0.06),
          life: 0,
          maxLife: randRange(2.1, 3.3),
        });
      }
    },
    []
  );

  const trigger = useCallback(() => {
    resize();
    const { w, h } = sizeRef.current;
    const scale = Math.max(0.75, Math.min(1.25, Math.hypot(w, h) / 1450));

    // Cap total active particles so rapid celebrations stay silky smooth
    if (particlesRef.current.length > 260) {
      particlesRef.current.splice(0, particlesRef.current.length - 120);
    }

    // Primary dual diagonal corner cannons (shoot crisp arcs inward across the stage)
    spawnCannon(
      w * 0.06,
      h * 0.92,
      -Math.PI * 0.34, // ~-61° up-right
      0.56,
      58,
      780 * scale,
      1380 * scale,
      0,
      7
    );
    spawnCannon(
      w * 0.94,
      h * 0.92,
      -Math.PI * 0.66, // ~-119° up-left
      0.56,
      58,
      780 * scale,
      1380 * scale,
      0,
      7
    );

    // Secondary crisp upper-center gold/foil shower (delayed 90ms for natural pop-pop cadence)
    spawnCannon(
      w * 0.5,
      h * 0.58,
      -Math.PI * 0.5,
      1.35,
      44,
      520 * scale,
      980 * scale,
      0.09,
      10
    );

    startLoop();
  }, [resize, spawnCannon, startLoop]);

  useImperativeHandle(ref, () => ({
    trigger,
  }));

  useEffect(() => {
    resize();
    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('resize', resize);
      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
    };
  }, [resize]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-50 w-full h-full"
    />
  );
});

PartyPopperOverlay.displayName = 'PartyPopperOverlay';
