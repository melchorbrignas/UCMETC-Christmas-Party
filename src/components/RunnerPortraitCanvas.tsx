import { useEffect, useRef } from 'react';
import type { RunnerAppearance } from '../types/raffle';
import { drawRunner } from '../utils/drawRunner';

interface RunnerPortraitCanvasProps {
  appearance: RunnerAppearance;
  size?: number;
}

export function RunnerPortraitCanvas({
  appearance,
  size = 132,
}: RunnerPortraitCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;

    let rafId = 0;
    let phase = 0;

    const render = () => {
      phase += 0.1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);

      // Subtle stadium podium glow
      const glow = ctx.createRadialGradient(
        size / 2,
        size * 0.58,
        6,
        size / 2,
        size * 0.58,
        size * 0.48
      );
      glow.addColorStop(0, 'rgba(245, 158, 11, 0.28)');
      glow.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, size, size);

      // Track strip base
      ctx.fillStyle = '#9E2A22';
      ctx.beginPath();
      ctx.ellipse(size / 2, size * 0.84, size * 0.34, size * 0.08, 0, 0, Math.PI * 2);
      ctx.fill();

      drawRunner({
        ctx,
        x: size / 2,
        y: size * 0.82,
        scale: size / 66,
        appearance,
        stridePhase: phase,
        speedRatio: 0,
        pose: 'celebrating',
        showBib: true,
      });

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [appearance, size]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: size, height: size }}
      className="block shrink-0"
      aria-label="Winning runner avatar"
    />
  );
}
