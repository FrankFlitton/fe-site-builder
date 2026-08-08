import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

const SPACING = 14;
const DOT_RADIUS = 1;
const BUCKETS = 20;

// Endpoints of the brightness gradient, swapped when the document is in
// dark mode. Plain hex (not the app's semantic theme tokens) since this is
// a deliberately neutral technical-grid look, not a brand-colored one.
const LIGHT_FROM = "#f4f4f5";
const LIGHT_TO = "#52525b";
const DARK_FROM = "#27272a";
const DARK_TO = "#a1a1aa";

function hexToRgb(hex: string): [number, number, number] {
  const value = parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function mixToRgbString(from: [number, number, number], to: [number, number, number], t: number): string {
  const r = Math.round(from[0] + (to[0] - from[0]) * t);
  const g = Math.round(from[1] + (to[1] - from[1]) * t);
  const b = Math.round(from[2] + (to[2] - from[2]) * t);
  return `rgb(${r}, ${g}, ${b})`;
}

function buildPalette(dark: boolean): string[] {
  const from = hexToRgb(dark ? DARK_FROM : LIGHT_FROM);
  const to = hexToRgb(dark ? DARK_TO : LIGHT_TO);
  return Array.from({ length: BUCKETS }, (_, index) => mixToRgbString(from, to, index / (BUCKETS - 1)));
}

/**
 * Full-bleed grid of tiny dots shaded by a left-to-right traveling wave.
 * Two summed cosine terms at different, non-integer-related frequencies
 * ("secondary" cross-axis term) so it reads as irregular chop rather than a
 * mechanical sine sweep. Runs on <canvas> instead of animated SVG/DOM dots:
 * a technical-density grid over a large panel is tens of thousands of dots,
 * cheap to redraw as pixels per frame, prohibitively slow as that many
 * animated DOM nodes.
 */
export function DotWaveIllustration({ className }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = canvas?.parentElement;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !container || !ctx) return;

    const reduceMotion = typeof window.matchMedia === "function"
      && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let palette = buildPalette(document.documentElement.classList.contains("dark"));

    let width = 0;
    let height = 0;
    let cols = 0;
    let rows = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      const rect = container.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      cols = Math.ceil(width / SPACING) + 1;
      rows = Math.ceil(height / SPACING) + 1;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);

    const buckets: { x: number; y: number }[][] = Array.from({ length: BUCKETS }, () => []);

    const draw = (t: number) => {
      ctx.clearRect(0, 0, width, height);
      for (const bucket of buckets) bucket.length = 0;
      for (let row = 0; row < rows; row++) {
        const y = row * SPACING;
        for (let col = 0; col < cols; col++) {
          const x = col * SPACING;
          const primary = Math.cos(x * 0.018 - t * 0.6);
          const secondary = Math.cos(x * 0.05 + y * 0.07 + t * 0.35) * 0.45;
          const brightness = Math.min(1, Math.max(0, ((primary + secondary) / 1.45 + 1) / 2));
          buckets[Math.min(BUCKETS - 1, Math.floor(brightness * BUCKETS))].push({ x, y });
        }
      }
      for (const [index, bucket] of buckets.entries()) {
        if (bucket.length === 0) continue;
        ctx.fillStyle = palette[index]!;
        ctx.beginPath();
        for (const { x, y } of bucket) {
          ctx.moveTo(x + DOT_RADIUS, y);
          ctx.arc(x, y, DOT_RADIUS, 0, Math.PI * 2);
        }
        ctx.fill();
      }
    };

    if (reduceMotion) {
      draw(0);
      return () => resizeObserver.disconnect();
    }

    const start = performance.now();
    let frame = requestAnimationFrame(function loop(now) {
      draw((now - start) / 1000);
      frame = requestAnimationFrame(loop);
    });

    const themeObserver = new MutationObserver(() => {
      palette = buildPalette(document.documentElement.classList.contains("dark"));
    });
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

    return () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      themeObserver.disconnect();
    };
  }, []);

  return <canvas ref={canvasRef} role="presentation" aria-hidden className={cn("pointer-events-none", className)} />;
}
