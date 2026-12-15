import { fetchYearVersePassage, paintYearVerse, YEAR_VERSE_LOGO } from "@/lib/yearVerse2027Cards";
import type { YearVerseClaim } from "@/lib/yearVerse2027";

// Only the server chooses a winner. Extra cards are visual props, never a
// dependency for the actual result. Keep the approved trajectory and duration.
export function beginYearVerseShuffle(
  stage: HTMLElement,
  winner: HTMLCanvasElement,
  claim: YearVerseClaim,
  burst: HTMLCanvasElement | null,
  onFinished: () => void,
): () => void {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const controller = new AbortController();
  const finalSlot = 16;
  const extras: HTMLCanvasElement[] = [];
  let frame = 0;
  let stopFireworks: (() => void) | undefined;

  function finish() {
    controller.abort();
    stage.replaceChildren(winner);
    winner.hidden = false;
    winner.removeAttribute("style");
    onFinished();
  }

  if (reduced.matches) {
    finish();
    return () => {};
  }

  // Keep the remaining cards neutral until the optional passages arrive.
  // Never send another claim or draw a substitute if a translation is slow.
  const cards = Array.from({ length: 19 }, (_, j) => {
    if (j === finalSlot) return winner;
    const c = document.createElement("canvas");
    c.width = 380;
    c.height = 488;
    const g = c.getContext("2d")!;
    g.fillStyle = "#fcfaf7";
    g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = "#7a8876";
    g.strokeRect(10, 10, 360, 468);
    const [path, x, y, w, h] = YEAR_VERSE_LOGO;
    g.fillStyle = "#6d7e6a";
    g.save();
    g.translate(80, 209);
    g.scale(220 / w, 39 / h);
    g.translate(-x, -y);
    g.fill(new Path2D(path));
    g.restore();
    g.textAlign = "center";
    g.font = "16px sans-serif";
    g.fillText("2027", 190, 280);
    extras.push(c);
    return c;
  });
  stage.replaceChildren(...cards);
  const candidates = Array.from({ length: 50 }, (_, i) => i + 1).filter(id => id !== claim.cardId);
  for (let k = 0; k < 4; k++) {
    const [id] = candidates.splice(Math.floor(Math.random() * candidates.length), 1);
    void fetchYearVersePassage(id, claim.translationId, controller.signal).then(passage => {
      if (controller.signal.aborted) return;
      const sample = paintYearVerse(document.createElement("canvas"), passage, 0.5);
      for (let j = k; j < extras.length; j += 4) extras[j].getContext("2d")?.drawImage(sample, 0, 0);
    }).catch(() => { /* Keep the branded card back. */ });
  }

  const start = performance.now();
  function draw(now: number) {
    const elapsed = now - start;
    if (elapsed >= 3220 || reduced.matches) return finish();
    const rest = Math.min(1, Math.max(0, (elapsed - 2000) / (2000 / 3)));
    const pos = elapsed < 2000 ? 2 + elapsed * .006 : finalSlot - 2 * (1 - rest) ** 2;
    const u = Math.min(1, Math.max(0, (elapsed - 2790) / 430));
    const ease = u * u * (3 - 2 * u);
    cards.forEach((card, j) => {
      const offset = j - pos, dist = Math.abs(offset), center = j === finalSlot;
      card.hidden = dist > 2.54 || (!center && u >= .7);
      if (card.hidden) return;
      const scale = .758 - .15 * Math.min(dist, 2) + (center ? .242 * ease : 0);
      const shift = Math.tanh(offset * .93) * 43;
      const tilt = Math.tanh(offset * .95) * -32;
      card.style.opacity = String(Math.min(1, 2.54 - dist) * (center ? 1 : 1 - u / .7));
      card.style.zIndex = String(50 - Math.round(10 * dist));
      card.style.transform = center && rest === 1
        ? `scale(${scale})`
        : `perspective(970px) translateX(${shift}%) scale(${scale}) rotateY(${tilt}deg)`;
    });
    frame = requestAnimationFrame(draw);
    if (!stopFireworks && burst && elapsed >= 2840) {
      stopFireworks = fireworks(burst, stage, reduced);
    }
  }
  draw(start);
  return () => {
    cancelAnimationFrame(frame);
    controller.abort();
    stopFireworks?.();
  };
}

function fireworks(canvas: HTMLCanvasElement, stage: HTMLElement, motion: MediaQueryList) {
  const box = canvas.getBoundingClientRect();
  const width = canvas.clientWidth, height = canvas.clientHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx || !box.width || !box.height) return () => {};
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = width * pixelRatio;
  canvas.height = height * pixelRatio;
  ctx.scale(pixelRatio, pixelRatio);
  const dialog = (stage.closest('[role="dialog"]') ?? stage).getBoundingClientRect();
  const colors = ["#d7a24c", "#fbda80", "#f8c46b", "#fff5c3", "#87a584", "#456b59", "#ed996f", "#dfa2a1"];
  const bursts = [[0,.05,.22], [.06,.94,.13], [.16,.5,.04], [.32,.93,.8], [.37,.04,.84], [.58,.11,.05], [.72,.92,.35]];
  const particles = bursts.flatMap(([born, x, y]) => Array.from({ length: 67 }, (_, i) => {
    const ray = i < 36;
    const angle = ray ? i / 36 * Math.PI * 2 + Math.random() * .12 : Math.random() * Math.PI * 2;
    const v = dialog.width * width / box.width * (ray ? .59 * (.6 + Math.random() * .75) : .13 + Math.random() * .72);
    return {
      x: (dialog.left + x * dialog.width - box.left) * width / box.width,
      y: (dialog.top + y * dialog.height - box.top) * height / box.height,
      born: born + (ray ? 0 : Math.random() * .13),
      vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - (ray ? 0 : 94),
      life: ray ? .47 + Math.random() * .42 : 1.04 + Math.random() * 1.32,
      phase: i * 3.1, spin: Math.random() * 9 + 4, size: 3 + Math.random() * 4,
      color: colors[i % (ray ? 4 : colors.length)], ray,
    };
  }));
  const start = performance.now();
  let frame = 0;
  const tick = (now: number) => {
    const sec = (now - start) / 1000;
    ctx.clearRect(0, 0, width, height);
    if (sec > 3.32 || motion.matches) return;
    for (const p of particles) {
      const t = sec - p.born;
      if (t < 0 || t >= p.life) continue;
      if (p.ray) {
        const d = (1 - Math.exp(-3.1 * t)) * .57;
        const back = (1 - Math.exp(-3.1 * Math.max(0, t - .061))) * .57;
        ctx.globalAlpha = (1 - t / p.life) ** 1.28;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2.1;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(p.x + p.vx * back, p.y + p.vy * back + 32 * t * t);
        ctx.lineTo(p.x + p.vx * d, p.y + p.vy * d + 32 * t * t);
        ctx.stroke();
      } else {
        const d = (1 - Math.exp(-1.6 * t)) * .71;
        ctx.globalAlpha = Math.min(.96, (p.life - t) * 1.6);
        ctx.save();
        ctx.fillStyle = p.color;
        ctx.translate(p.x + d * p.vx + Math.sin(t * 5 + p.phase) * 9, p.y + p.vy * d + 139 * t * t);
        ctx.rotate(t * p.spin + p.phase);
        ctx.scale(Math.cos(t * 7 + p.phase), 1);
        ctx.fillRect(-p.size * .48, -p.size * .81, p.size, p.size * 1.62);
        ctx.restore();
      }
    }
    frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);
  return () => { cancelAnimationFrame(frame); canvas.width = 1; };
}
