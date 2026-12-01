"use client";

import { useEffect, useRef } from "react";

const COLORS = ["#ffd371", "#fff4d6", "#fffefa"];
const DURATION_MS = 2_900;
type Shot = { x: number; y: number; delay: number; scale: number };

const PARTICLES = Array.from({ length: 16 }, (_, index) => {
  const seed = index + 1;
  const count = seed % 3 === 0 ? 36 : 30;
  return Array.from({ length: count }, (_, i) => ({
    angle: i / count * Math.PI * 2 + seed * .16,
    distance: .57 + ((i * 13 + seed * 5) % 19) / 43,
    glint: i % 3 === 0,
    length: i % 5,
    color: COLORS[(i + seed) % COLORS.length],
    delay: (i % 4) * 8,
    duration: 1_120 + (i % 3) * 55,
  }));
});

const FRAMES = [
  { time: 0, progress: 0, fall: 0, scale: .1, opacity: 0 },
  { time: .1, progress: .28, fall: 0, scale: .8, opacity: 1 },
  { time: .37, progress: .85, fall: 0, scale: 1, opacity: .95 },
  { time: .7, progress: 1, fall: 8, scale: .7, opacity: .58 },
  { time: 1, progress: 1.03, fall: 14, scale: .2, opacity: 0 },
];

/** Decorative only: one canvas, with no reward, navigation, or popup state. */
export default function AdventGiftFireworks() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const dialog = canvas?.parentElement?.parentElement?.querySelector<HTMLElement>('[role="dialog"]');
    const context = canvas?.getContext("2d");
    if (!canvas || !context || !dialog) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const reduced = motion.matches;
    let finished = false;
    let frame = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let observer: ResizeObserver | null = null;
    let started: number | null = null;
    let width = 0;
    let height = 0;
    let ratio = 1;
    let small = false;
    let shots: Shot[] = [];

    function measure() {
      if (finished || !canvas || !dialog) return;
      const bounds = canvas.getBoundingClientRect();
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      if (!width || !height || !bounds.width || !bounds.height) return;
      ratio = Math.min(window.devicePixelRatio || 1, 2);
      const backingWidth = Math.ceil(width * ratio);
      const backingHeight = Math.ceil(height * ratio);
      if (canvas.width !== backingWidth) canvas.width = backingWidth;
      if (canvas.height !== backingHeight) canvas.height = backingHeight;
      const card = dialog.getBoundingClientRect();
      // Both DOMRects use the same coordinates; these ratios also handle native CSS zoom.
      const scaleX = width / bounds.width;
      const scaleY = height / bounds.height;
      const sceneWidth = Math.min(width, 736);
      const center = ((card.left + card.right) / 2 - bounds.left) * scaleX;
      const left = Math.max(0, Math.min(width - sceneWidth, center - sceneWidth / 2));
      const upper = (card.top - bounds.top) * scaleY - 21;
      const lower = (card.bottom - bounds.top) * scaleY + 21;
      const middle = (upper + lower) / 2;
      small = sceneWidth < 430;
      const plans = [
        [.18, upper, 0, 1.05], [.82, upper + 8, 80, .95],
        [.5, lower + 10, 180, 1.15], [.24, middle - 20, 280, 1],
        [.77, middle + 25, 360, 1.1], [.5, upper - 14, 480, .9],
        [.22, lower - 4, 560, 1], [.78, lower + 10, 650, 1.05],
        [.34, upper + 100, 780, .95], [.67, upper + 115, 880, 1.1],
        [.32, upper + 12, 990, 1.1], [.7, upper - 4, 1_070, .85],
        [.64, lower - 104, 1_180, 1.15], [.38, lower - 120, 1_280, 1.1],
        [.38, lower + 5, 1_410, 1.2], [.64, lower - 8, 1_510, 1],
      ];
      shots = plans.map(([x, y, delay, scale]) => ({
        x: left + sceneWidth * x, y: Math.max(18, Math.min(height - 18, y)), delay, scale,
      }));
    }

    function draw(elapsed: number) {
      if (!context || !width || !height) return;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, height);
      shots.forEach((shot, index) => {
        if (reduced && ![0, 2, 5, 7].includes(index)) return;
        const age = elapsed - shot.delay;
        if (!reduced && (age < 0 || age > 1_255)) return;
        const radius = (small ? 52 : 76) * shot.scale;
        if (!reduced && age < 340) {
          const time = age / 340;
          const size = 6 * (.1 + 2.9 * (1 - (1 - time) ** 3));
          const glow = context.createRadialGradient(shot.x, shot.y, 0, shot.x, shot.y, size);
          glow.addColorStop(0, COLORS[2]);
          glow.addColorStop(.3, "#ffd37199");
          glow.addColorStop(1, "transparent");
          context.globalAlpha = Math.sin(time * Math.PI) * .95;
          context.fillStyle = glow;
          context.fillRect(shot.x - size, shot.y - size, size * 2, size * 2);
        }
        PARTICLES[index].forEach((particle, i) => {
          if (reduced && i >= 16) return;
          const time = (age - particle.delay) / particle.duration;
          if (!reduced && (time < 0 || time >= 1)) return;
          let progress = .68, fall = 0, scale = .8, opacity = .75;
          if (!reduced) {
            const end = FRAMES.findIndex(value => value.time > time);
            const from = FRAMES[end - 1], to = FRAMES[end];
            const fraction = (time - from.time) / (to.time - from.time);
            const mix = (a: number, b: number) => a + (b - a) * fraction;
            progress = mix(from.progress, to.progress);
            fall = mix(from.fall, to.fall);
            scale = mix(from.scale, to.scale);
            opacity = mix(from.opacity, to.opacity);
          }
          const distance = radius * particle.distance * progress;
          const angle = reduced ? i / 16 * Math.PI * 2 + (index + 1) * .16 : particle.angle;
          const x = shot.x + Math.cos(angle) * distance;
          const y = shot.y + Math.sin(angle) * distance + fall;
          context.save();
          context.translate(x, y);
          context.globalAlpha = opacity;
          context.shadowColor = particle.color;
          context.shadowBlur = particle.glint ? 5 : 3;
          if (particle.glint) {
            context.fillStyle = particle.color;
            context.beginPath();
            context.arc(0, 0, 1.5 * scale, 0, Math.PI * 2);
            context.fill();
          } else {
            const length = ((small ? 11 : 15) + particle.length) * shot.scale;
            context.rotate(angle);
            context.scale(scale, scale);
            const trail = context.createLinearGradient(0, 0, length, 0);
            trail.addColorStop(0, "transparent");
            trail.addColorStop(1, particle.color);
            context.fillStyle = trail;
            context.fillRect(0, -1, length, 2);
          }
          context.restore();
        });
      });
      context.globalAlpha = 1;
    }

    function finish() {
      finished = true;
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      observer?.disconnect();
      window.removeEventListener("resize", onResize);
      motion.removeEventListener("change", onMotionChange);
      // Release the backing bitmap even if the gift stays open for a long time.
      if (canvas) { canvas.width = 0; canvas.height = 0; }
    }
    function onResize() {
      measure();
      if (reduced && !finished) draw(0);
    }
    function onMotionChange() { if (motion.matches) finish(); }
    function tick(now: number) {
      if (finished) return;
      if (started === null) started = now;
      const elapsed = now - started;
      if (elapsed >= DURATION_MS) { finish(); return; }
      draw(elapsed);
      frame = requestAnimationFrame(tick);
    }

    frame = requestAnimationFrame(now => {
      if (finished) return;
      measure();
      if (reduced) draw(0);
      else tick(now);
      timer = setTimeout(finish, reduced ? 1_300 : DURATION_MS);
    });
    observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(onResize);
    observer?.observe(canvas);
    observer?.observe(dialog);
    window.addEventListener("resize", onResize);
    motion.addEventListener("change", onMotionChange);
    return finish;
  }, []);

  return <canvas ref={canvasRef} aria-hidden="true"
    style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }} />;
}
