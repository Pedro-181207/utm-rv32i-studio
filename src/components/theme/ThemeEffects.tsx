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

    // Copos finos en 2 profundidades con deriva sinusoidal suave (nunca estorban la lectura)
    const flakes = Array.from({ length: 48 }, (_, i) => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      r: i % 5 === 0 ? 1.5 + Math.random() * 0.7 : 0.75 + Math.random() * 0.85,
      vy: 0.24 + Math.random() * 0.36,
      driftPhase: Math.random() * Math.PI * 2,
      driftSpeed: 0.008 + Math.random() * 0.012,
      driftAmp: 0.14 + Math.random() * 0.24,
      alpha: 0.14 + Math.random() * 0.22,
      isGoldDust: i % 9 === 0,
    }));

    const render = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const f of flakes) {
        f.driftPhase += f.driftSpeed;
        f.y += f.vy;
        f.x += Math.sin(f.driftPhase) * f.driftAmp;

        if (f.y > canvas.height + 4) {
          f.y = -4;
          f.x = Math.random() * canvas.width;
        }
        if (f.x < -4) f.x = canvas.width + 4;
        if (f.x > canvas.width + 4) f.x = -4;

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = f.isGoldDust
          ? `rgba(245, 196, 81, ${f.alpha * 0.85})`
          : `rgba(236, 253, 245, ${f.alpha})`;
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
        className="pointer-events-none fixed inset-0 z-40"
        aria-hidden="true"
      />
    );
  }

  if (theme === 'crt') {
    return (
      <div className="pointer-events-none fixed inset-0 z-40" aria-hidden="true">
        {!reducedMotion && <div className="crt-scanlines absolute inset-0 opacity-30" />}
        <div className="crt-vignette absolute inset-0" />
      </div>
    );
  }

  return null;
};
