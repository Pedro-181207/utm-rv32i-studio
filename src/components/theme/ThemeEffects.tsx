import React, { useEffect, useRef, useState } from 'react';
import { ThemeId } from '../../theme/themes';

interface Props {
  theme: ThemeId;
}

export const ThemeEffects: React.FC<Props> = ({ theme }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(mq.matches);
    update();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', update);
      return () => mq.removeEventListener('change', update);
    }
    mq.addListener(update);
    return () => mq.removeListener(update);
  }, []);

  useEffect(() => {
    if (theme !== 'christmas' || reducedMotion) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const flakes = Array.from({ length: 36 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      r: 0.8 + Math.random() * 0.9,
      vy: 0.25 + Math.random() * 0.32,
      vx: (Math.random() - 0.5) * 0.22,
      alpha: 0.12 + Math.random() * 0.16,
    }));

    const render = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const f of flakes) {
        f.y += f.vy;
        f.x += f.vx;
        if (f.y > canvas.height) {
          f.y = -4;
          f.x = Math.random() * canvas.width;
        }
        if (f.x < 0) f.x = canvas.width;
        if (f.x > canvas.width) f.x = 0;

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(236, 253, 245, ${f.alpha})`;
        ctx.fill();
      }
      animId = window.requestAnimationFrame(render);
    };
    animId = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
    };
  }, [theme, reducedMotion]);

  if (theme === 'christmas') {
    if (reducedMotion) return null;
    return (
      <canvas
        ref={canvasRef}
        className="pointer-events-none fixed inset-0 z-50"
        aria-hidden="true"
      />
    );
  }

  if (theme === 'crt') {
    return (
      <div className="pointer-events-none fixed inset-0 z-50" aria-hidden="true">
        {!reducedMotion && <div className="crt-scanlines absolute inset-0 opacity-25" />}
        <div className="crt-vignette absolute inset-0" />
      </div>
    );
  }

  return null;
};
