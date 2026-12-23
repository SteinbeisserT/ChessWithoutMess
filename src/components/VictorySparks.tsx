import { useEffect, useRef } from 'react';

interface VictorySparksProps {
  active: boolean;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  decay: number;
  color: string;
}

/**
 * Subtle brass spark shower displayed briefly upon victory.
 * Strictly honors prefers-reduced-motion.
 */
export function VictorySparks({ active }: VictorySparksProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!active) return;
    if (typeof window === 'undefined') return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const width = (canvas.width = canvas.offsetWidth || window.innerWidth);
    const height = (canvas.height = canvas.offsetHeight || window.innerHeight);

    const palette = ['#D4A857', '#E6C77E', '#F2EDE3', '#B88D3E', '#7FB59A'];
    const sparks: Spark[] = [];

    for (let i = 0; i < 64; i++) {
      sparks.push({
        x: width * (0.2 + Math.random() * 0.6),
        y: height * (0.1 + Math.random() * 0.25),
        vx: (Math.random() - 0.5) * 2.4,
        vy: -1.4 + Math.random() * 2.6,
        size: 1.5 + Math.random() * 2.6,
        alpha: 0.75 + Math.random() * 0.25,
        decay: 0.0055 + Math.random() * 0.0055,
        color: palette[i % palette.length]!,
      });
    }

    const render = () => {
      ctx.clearRect(0, 0, width, height);
      let alive = false;
      for (const s of sparks) {
        if (s.alpha <= 0.01) continue;
        alive = true;
        s.x += s.vx;
        s.y += s.vy;
        s.vy += 0.055; // delicate gravity
        s.vx *= 0.992;
        s.alpha -= s.decay;

        ctx.save();
        ctx.globalAlpha = Math.max(0, s.alpha);
        ctx.fillStyle = s.color;
        ctx.translate(s.x, s.y);
        ctx.rotate(s.vx * 0.4);
        ctx.fillRect(-s.size * 0.5, -s.size * 0.5, s.size, s.size * 1.4);
        ctx.restore();
      }
      if (alive) {
        rafId = requestAnimationFrame(render);
      } else {
        ctx.clearRect(0, 0, width, height);
      }
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [active]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none fixed inset-0 z-40 h-full w-full"
      aria-hidden="true"
    />
  );
}
