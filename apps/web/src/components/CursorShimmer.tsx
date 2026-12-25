import { useEffect, useRef } from 'react';

interface CursorShimmerProps {
  /** When true (moonlight/dark mode), renders silver shimmer; when false (morning/light mode), renders gold shimmer. */
  dark: boolean;
}

/**
 * Lightweight, 60fps pointer-following shimmer dot & soft glow trail.
 * - Morning (light) mode: warm gold shimmer
 * - Moonlight (dark) mode: crisp silver shimmer
 * Hidden on touch devices and respects prefers-reduced-motion.
 */
export function CursorShimmer({ dark }: CursorShimmerProps) {
  const dotRef = useRef<HTMLDivElement>(null);
  const haloRef = useRef<HTMLDivElement>(null);
  const trailRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!canHover || reduced) return;

    let mouseX = -200;
    let mouseY = -200;
    let haloX = -200;
    let haloY = -200;
    let visible = false;
    let hoveringInteractive = false;
    let rafId = 0;

    const sparkleContainer = trailRef.current;
    let lastSparkle = 0;

    const spawnSparkle = (x: number, y: number) => {
      if (!sparkleContainer) return;
      const now = performance.now();
      if (now - lastSparkle < 55) return;
      lastSparkle = now;

      const s = document.createElement('span');
      const size = 3 + Math.random() * 4;
      const dx = (Math.random() - 0.5) * 26;
      const dy = (Math.random() - 0.5) * 26;
      s.className = `mirro-sparkle ${dark ? 'mirro-sparkle-silver' : 'mirro-sparkle-gold'}`;
      s.style.width = `${size}px`;
      s.style.height = `${size}px`;
      s.style.left = `${x - size / 2}px`;
      s.style.top = `${y - size / 2}px`;
      s.style.setProperty('--dx', `${dx}px`);
      s.style.setProperty('--dy', `${dy}px`);
      sparkleContainer.appendChild(s);
      setTimeout(() => s.remove(), 650);
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      mouseX = e.clientX;
      mouseY = e.clientY;

      const target = e.target as HTMLElement | null;
      const inNoShimmerZone = Boolean(
        target?.closest('[data-no-shimmer], input, textarea, select, [contenteditable="true"]')
      );
      if (inNoShimmerZone) {
        visible = false;
        if (dotRef.current) dotRef.current.style.opacity = '0';
        if (haloRef.current) haloRef.current.style.opacity = '0';
        return;
      }

      visible = true;
      hoveringInteractive = Boolean(target?.closest('button, a, [role="button"]'));

      if (dotRef.current) {
        dotRef.current.style.opacity = '1';
        const scale = hoveringInteractive ? 1.45 : 1;
        dotRef.current.style.transform = `translate3d(${mouseX - 5}px, ${mouseY - 5}px, 0) scale(${scale})`;
      }
      if (haloRef.current) {
        haloRef.current.style.opacity = '1';
      }

      spawnSparkle(mouseX, mouseY);
    };

    const onLeave = () => {
      visible = false;
      if (dotRef.current) dotRef.current.style.opacity = '0';
      if (haloRef.current) haloRef.current.style.opacity = '0';
    };

    const tick = () => {
      haloX += (mouseX - haloX) * 0.16;
      haloY += (mouseY - haloY) * 0.16;
      if (haloRef.current && visible) {
        const scale = hoveringInteractive ? 1.3 : 1;
        haloRef.current.style.transform = `translate3d(${haloX - 24}px, ${haloY - 24}px, 0) scale(${scale})`;
      }
      rafId = requestAnimationFrame(tick);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerleave', onLeave);
    rafId = requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', onLeave);
      cancelAnimationFrame(rafId);
    };
  }, [dark]);

  return (
    <div className="pointer-events-none fixed inset-0 z-[60] overflow-hidden" aria-hidden="true">
      {/* Sparkle trail container */}
      <div ref={trailRef} className="absolute inset-0" />

      {/* Soft trailing shimmer halo */}
      <div
        ref={haloRef}
        className={`absolute left-0 top-0 h-12 w-12 rounded-full opacity-0 transition-opacity duration-300 ${
          dark ? 'mirro-halo-silver' : 'mirro-halo-gold'
        }`}
        style={{ willChange: 'transform, opacity' }}
      />

      {/* Crisp shimmer dot */}
      <div
        ref={dotRef}
        className={`absolute left-0 top-0 h-2.5 w-2.5 rounded-full opacity-0 transition-opacity duration-200 ${
          dark ? 'mirro-dot-silver' : 'mirro-dot-gold'
        }`}
        style={{ willChange: 'transform, opacity' }}
      />
    </div>
  );
}
