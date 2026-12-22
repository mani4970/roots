// The lights are contained behind the badge artwork and have no navigation timers.
const bursts = [
  // Start (ms), x, y, radius, palette, lifetime (ms).
  [90, .50, .43, .392, 0, 980],
  [295, .205, .28, .190, 1, 1180],
  [408, .81, .229, .172, 0, 1180],
  [560, .849, .655, .150, 2, 1140],
  [625, .156, .690, .140, 0, 1140],
  [998, .485, .127, .102, 2, 1050],
  [1240, .157, .41, .124, 3, 945],
  [1430, .825, .44, .155, 1, 1070],
  [1610, .35, .82, .087, 0, 870],
  [1735, .684, .798, .095, 2, 865],
] as const;

const palettes = [
  ["#ed9e18", "#f5bd3e", "#f3992e", "#ffd05a"],
  ["#dc7553", "#f69e59", "#e08a5e", "#f4bd4c"],
  ["#56a782", "#8ab35e", "#65ab9a", "#e9ba43"],
  ["#6fae86", "#77a9bd", "#6fbab4", "#e3b844"],
];

function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x + .13 * r, y - .14 * r, x + .86 * r, y);
  ctx.quadraticCurveTo(x + .13 * r, y + .14 * r, x, y + r);
  ctx.quadraticCurveTo(x - .13 * r, y + .14 * r, x - .86 * r, y);
  ctx.quadraticCurveTo(x - .13 * r, y - .14 * r, x, y - r);
  ctx.fill();
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 2 * Math.PI);
  ctx.fill();
}

export function startQtBadgeFireworks(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d", { alpha: true });
  if (!ctx) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const scale = Math.min(width, height * 1.14);
  const unit = Math.max(.65, scale / 390);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.lineCap = "round";

  const draw = (elapsed: number) => {
    ctx.clearRect(0, 0, width, height);
    for (const [delay, u, v, size, hue, life] of bursts) {
      const t = (elapsed - delay) / life;
      if (t < 0 || t >= 1) continue;
      const colors = palettes[hue];
      const cx = u * width, cy = v * height, radius = size * scale;
      const alpha = 1 - Math.pow(t, 1.4);
      const spokes = size > .3 ? 42 : size > .14 ? 17 : 13;
      const expansion = 1 - (1 - t) ** 3;
      for (let j = 0; j < spokes; j++) {
        const angle = 2 * Math.PI * (j / spokes + delay * .000017 + Math.sin(j * 7.9) * .004);
        const sx = Math.cos(angle), sy = Math.sin(angle);
        const dist = radius * (.75 + .23 * Math.sin(1.7 * j + delay) + .06 * Math.cos(j * 2.7));
        const fall = radius * .65 * t * t, drift = radius * .08 * t * Math.sin(j + delay);
        const x = cx + sx * dist * expansion + drift, y = cy + sy * dist * expansion + fall;
        const tail = Math.max(0, t - (.115 + .043 * (j % 3)));
        const tailRadius = dist * (1 - (1 - tail) ** 3);
        const x0 = cx + sx * tailRadius + drift * .75;
        const y0 = cy + sy * tailRadius + radius * .65 * tail * tail;

        ctx.globalAlpha = alpha * .94;
        ctx.strokeStyle = ctx.fillStyle = colors[j % 4];
        ctx.lineWidth = (size > .14 ? 2.45 : 1.9) * unit * (1.15 - .61 * t);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo((x0 + x) / 2, (y0 + y) / 2 - radius * t * .016, x, y);
        ctx.stroke();
        if (j % 5 === 0) star(ctx, x, y, (5 + 2 * Math.cos(j + 12 * t)) * unit);
        else dot(ctx, x, y, (1.6 + .38 * Math.cos(8 * t + j)) * unit);

        ctx.fillStyle = colors[(j + 1) % 4];
        ctx.globalAlpha = alpha * (.60 + .36 * Math.cos(6 * t + j * 4));
        const fx = cx + Math.cos(angle + .13) * dist * .54 * expansion;
        const fy = cy + Math.sin(angle + .13) * dist * .54 * expansion + fall * .85;
        dot(ctx, fx, fy, 1.55 * unit);
        if (j % 2 === 0 && t > .13) {
          ctx.globalAlpha = alpha * .86;
          ctx.fillStyle = colors[(j + 3) % 4];
          const r = dist * 1.21 * expansion;
          star(ctx, cx + Math.cos(angle + .09) * r, cy + Math.sin(angle + .09) * r + fall, (1.7 + 1.6 * Math.sin(t * 6 + j)) * unit);
        }
      }
      ctx.fillStyle = colors[0];
      ctx.globalAlpha = Math.max(0, 1 - t * 2);
      star(ctx, cx, cy, unit * (2 + 10 * (1 - Math.min(1, t * 3))));
    }
  };

  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
    draw(860);
    return;
  }
  let start: number | null = null;
  let frame: number;
  const animate = (now: number) => {
    start ??= now;
    draw(now - start);
    if (now - start < 2650) frame = requestAnimationFrame(animate);
  };
  frame = requestAnimationFrame(animate);
  return () => cancelAnimationFrame(frame);
}
