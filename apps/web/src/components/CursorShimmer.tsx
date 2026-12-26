import { useEffect, useRef } from 'react';

interface CursorShimmerProps {
  /** When true (moonlight/dark mode), renders silver shimmer; when false (daylight/light mode), renders dark purple shimmer. */
  dark: boolean;
}

const SPARKLE_POOL_SIZE = 10;

/**
 * Ultra-lightweight, GPU-composited pointer-following shimmer dot, soft radial halo,
 * and pooled 4-point sparkle trail.
 * Uses a fixed pre-mounted node pool (zero DOM allocation churn) and zero CSS filter:blur()
 * for silky 60fps performance.
 * Automatically hides over the Sign-in/Sign-up card and all input elements.
 */
export function CursorShimmer({ dark }: CursorShimmerProps) {
  const dotRef = useRef<HTMLDivElement>(null);
  const haloRef = useRef<HTMLDivElement>(null);
  const sparkleRefs = useRef<Array<HTMLSpanElement | null>>([]);

  useEffect(() => {
    const canHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!canHover || reduced) return;

    let mouseX = -200;
    let mouseY = -200;
    let haloX = -200;
    let haloY = -200;
    let lastSparkleX = -200;
    let lastSparkleY = -200;
    let lastSparkleTime = 0;
    let sparkleIdx = 0;
    let visible = false;
    let hoveringInteractive = false;
    let rafId = 0;

    const setHidden = () => {
      visible = false;
      if (dotRef.current) dotRef.current.style.opacity = '0';
      if (haloRef.current) haloRef.current.style.opacity = '0';
    };

    const emitSparkle = (x: number, y: number, now: number) => {
      const dist = Math.hypot(x - lastSparkleX, y - lastSparkleY);
      if (dist < 14 || now - lastSparkleTime < 55) return;
      lastSparkleX = x;
      lastSparkleY = y;
      lastSparkleTime = now;

      const node = sparkleRefs.current[sparkleIdx];
      sparkleIdx = (sparkleIdx + 1) % SPARKLE_POOL_SIZE;
      if (!node) return;

      const jitterX = (Math.random() - 0.5) * 18;
      const jitterY = (Math.random() - 0.5) * 18;
      const driftX = (Math.random() - 0.5) * 26;
      const driftY = (Math.random() - 0.5) * 26 - 8;

      node.style.setProperty('--sx', `${x + jitterX - 7}px`);
      node.style.setProperty('--sy', `${y + jitterY - 7}px`);
      node.style.setProperty('--dx', `${driftX}px`);
      node.style.setProperty('--dy', `${driftY}px`);

      // Restart CSS animation on the pooled element without creating/removing DOM nodes
      node.classList.remove('mirro-sparkle-run');
      void node.offsetWidth;
      node.classList.add('mirro-sparkle-run');
    };

    const tick = () => {
      rafId = 0;
      if (!visible) return;
      const dx = mouseX - haloX;
      const dy = mouseY - haloY;
      haloX += dx * 0.22;
      haloY += dy * 0.22;
      if (haloRef.current) {
        const scale = hoveringInteractive ? 1.2 : 1;
        haloRef.current.style.transform = `translate3d(${haloX - 48}px, ${haloY - 48}px, 0) scale(${scale})`;
      }
      // Stop the rAF loop cleanly once the halo settles (saves CPU when idle)
      if (Math.abs(dx) > 0.3 || Math.abs(dy) > 0.3) {
        rafId = requestAnimationFrame(tick);
      }
    };

    const scheduleTick = () => {
      if (!rafId) rafId = requestAnimationFrame(tick);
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
        setHidden();
        return;
      }

      if (!visible) {
        haloX = mouseX;
        haloY = mouseY;
      }
      visible = true;
      hoveringInteractive = Boolean(target?.closest('button, a, [role="button"]'));

      if (dotRef.current) {
        dotRef.current.style.opacity = '1';
        const scale = hoveringInteractive ? 1.25 : 1;
        dotRef.current.style.transform = `translate3d(${mouseX - 10}px, ${mouseY - 10}px, 0) scale(${scale})`;
      }
      if (haloRef.current) {
        haloRef.current.style.opacity = '1';
      }

      emitSparkle(mouseX, mouseY, performance.now());
      scheduleTick();
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerleave', setHidden);

    return () => {
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', setHidden);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [dark]);

  const sparkleColor = dark ? '#E2E8F0' : '#6D28D9';

  return (
    <div className="pointer-events-none fixed inset-0 z-[60] overflow-hidden" aria-hidden="true">
      {/* Fixed pool of 4-point sparkles (zero DOM churn) */}
      {Array.from({ length: SPARKLE_POOL_SIZE }).map((_, i) => (
        <span
          key={i}
          ref={(el) => {
            sparkleRefs.current[i] = el;
          }}
          className="absolute left-0 top-0 h-3.5 w-3.5 opacity-0"
          style={{ willChange: 'transform, opacity' }}
        >
          <svg viewBox="0 0 24 24" className="h-full w-full" fill={sparkleColor}>
            <path d="M12 0L14.9 9.1L24 12L14.9 14.9L12 24L9.1 14.9L0 12L9.1 9.1L12 0Z" />
          </svg>
        </span>
      ))}

      {/* Soft trailing radial shimmer halo (pure gradient, no blur filter) */}
      <div
        ref={haloRef}
        className={`absolute left-0 top-0 h-24 w-24 rounded-full opacity-0 transition-opacity duration-200 ${
          dark ? 'mirro-halo-silver' : 'mirro-halo-gold'
        }`}
        style={{ willChange: 'transform, opacity' }}
      />

      {/* Crisp 2x shimmer dot */}
      <div
        ref={dotRef}
        className={`absolute left-0 top-0 h-5 w-5 rounded-full opacity-0 transition-opacity duration-150 ${
          dark ? 'mirro-dot-silver' : 'mirro-dot-gold'
        }`}
        style={{ willChange: 'transform, opacity' }}
      />
    </div>
  );
}
