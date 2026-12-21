import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef } from 'react';

export interface PartyPopperHandle {
  trigger: () => void;
}

interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rotation: number;
  rotSpeed: number;
  shape: 'rect' | 'circle' | 'streamer';
  opacity: number;
  life: number;
  maxLife: number;
}

const COLORS = ['#EF4444', '#F59E0B', '#22C55E', '#3B82F6', '#EC4899', '#A855F7', '#EAB308', '#06B6D4'];

export const PartyPopperOverlay = forwardRef<PartyPopperHandle>((_, ref) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<ConfettiParticle[]>([]);
  const animFrameRef = useRef<number | null>(null);

  const trigger = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const width = canvas.width;
    const height = canvas.height;

    const newParticles: ConfettiParticle[] = [];
    // Burst from both bottom corners and center
    const origins = [
      { x: width * 0.15, y: height + 20 },
      { x: width * 0.5, y: height + 20 },
      { x: width * 0.85, y: height + 20 },
    ];

    origins.forEach((orig) => {
      for (let i = 0; i < 60; i++) {
        const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.35;
        const speed = Math.random() * 16 + 8;
        newParticles.push({
          x: orig.x,
          y: orig.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: Math.random() * 10 + 6,
          color: COLORS[Math.floor(Math.random() * COLORS.length)],
          rotation: Math.random() * Math.PI * 2,
          rotSpeed: (Math.random() - 0.5) * 0.25,
          shape: Math.random() > 0.6 ? 'circle' : Math.random() > 0.3 ? 'rect' : 'streamer',
          opacity: 1,
          life: 0,
          maxLife: Math.random() * 80 + 100, // frames
        });
      }
    });

    particlesRef.current = [...particlesRef.current, ...newParticles];
  }, []);

  useImperativeHandle(ref, () => ({
    trigger,
  }));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const handleResize = () => {
      if (!canvas) return;
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    handleResize();
    window.addEventListener('resize', handleResize);

    const loop = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const particles = particlesRef.current;

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life++;
        if (p.life >= p.maxLife) {
          particles.splice(i, 1);
          continue;
        }

        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.35; // gravity
        p.vx *= 0.98; // air resistance
        p.rotation += p.rotSpeed;

        const progress = p.life / p.maxLife;
        p.opacity = progress > 0.75 ? 1 - (progress - 0.75) / 0.25 : 1;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.globalAlpha = Math.max(0, p.opacity);
        ctx.fillStyle = p.color;

        if (p.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.5, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === 'streamer') {
          ctx.fillRect(-p.size * 0.4, -p.size * 1.2, p.size * 0.8, p.size * 2.4);
        } else {
          ctx.fillRect(-p.size * 0.5, -p.size * 0.5, p.size, p.size * 0.7);
        }

        ctx.restore();
      }

      animFrameRef.current = requestAnimationFrame(loop);
    };

    animFrameRef.current = requestAnimationFrame(loop);

    return () => {
      window.removeEventListener('resize', handleResize);
      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
      }
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 pointer-events-none z-50 w-full h-full"
    />
  );
});

PartyPopperOverlay.displayName = 'PartyPopperOverlay';
