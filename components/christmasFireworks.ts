// Gold lights for the December 25 Home greeting. Logical coordinates follow
// the approved 390 x 736 composition, with circular bursts on every aspect ratio.
export const CHRISTMAS_GREETING_MS = 5400;
const colors = ["#f2a416", "#f9b222", "#ffda67", "#ffd049"];

function makePainter(ctx: CanvasRenderingContext2D) {
  let W = 390,
    H = 736;
  let map = {
    x: 0,
    y: 0,
    w: 0,
    h: 0
  };
  let fallback = false;
  // A stable seed keeps the same arcs on rotation.
  let seed = 721225;
  function random() {
    seed = Math.imul(seed, 1664525) + 1013904223 >>> 0;
    return seed / 4294967296;
  }
  const tau = 2 * Math.PI,
    clamp = (x: number) => Math.max(0, Math.min(1, x)),
    step = (a: number, b: number, x: number) => {
      const u = clamp((x - a) / (b - a));
      return u * u * (3 - 2 * u);
    };
  const dust = Array.from({
    length: 156
  }, (_, i) => ({
    x: random(),
    y: random(),
    phase: random(),
    s: random(),
    delay: random() * .43,
    h: 16 + 60 * random(),
    big: i % 4 === 0
  }));
  const embers = Array.from({
    length: 56
  }, (_, i) => ({
    a: tau * (i + random()) / 56,
    r: 55 + random() * 188,
    life: .84 + random() * .92,
    k: random()
  }));
  // Seconds, x/y, radius, number of rays, lifetime. Each flight begins 430ms before the burst.
  const shows = [
    [.76, 70, 409, 87, 31, 1.52],
    [1.01, 330, 141, 63, 29, 1.42],
    [1.74, 302, 548, 95, 34, 1.58],
    [2.28, 48, 88, 62, 25, 1.3],
    [2.92, 343, 312, 69, 26, 1.46],
    [3.47, 91, 525, 99, 36, 1.65],
    [3.88, 213, 74, 70, 32, 1.45]
  ].map(([time, x, y, r, n, life]) => ({
    time,
    x,
    y,
    r,
    life,
    pieces: Array.from({
      length: n + 12
    }, (_, i) => {
      const a = tau * (i + random() * .78) / (i < n ? n : 12),
        len = r * (i < n ? .78 + random() * .32 : .34 + random() * .25);
      return {
        vx: Math.cos(a) * len,
        vy: Math.sin(a) * len * .96,
        age: .78 + random() * .22,
        phase: random() * tau,
        s: 1.55 + random() * 1.45,
        variant: i % 4
      };
    })
  }));
  const sprites: Record<string, HTMLCanvasElement> = {};

  function sprite(name: string, stops: [number, string][]) {
    const b = document.createElement('canvas');
    b.width = b.height = 96;
    const c = b.getContext('2d');
    if (!c) return;
    const g = c.createRadialGradient(48, 48, 0, 48, 48, 48);
    for (const [p, color] of stops) g.addColorStop(p, color);
    c.fillStyle = g;
    c.fillRect(0, 0, 96, 96);
    sprites[name] = b;
  }
  sprite('warm', [[0, '#fffada'], [.065, '#fff4aaed'], [.17, '#ffcb479c'], [.4, '#ffac212f'], [1, '#ffae1300']]);
  sprite('star', [[0, '#fffef7'], [.12, '#fff8c4ed'], [.28, '#ffd0559c'], [.55, '#ffbe243d'], [1, '#ffae1300']]);
  sprite('halo', [[0, '#fff9bde0'], [.25, '#ffc03580'], [.57, '#ffb90030'], [1, '#ffae1300']]);

  function haze(x: number, y: number, r: number, alpha: number, style = 'warm') {
    if (alpha < .005 || !sprites[style]) return;
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.drawImage(sprites[style], x - r, y - r, r * 2, r * 2);
  }

  function diamond(x: number, y: number, r: number, a: number, bright = false) {
    if (a < .018 || r < .4) return;
    haze(x, y, 2.1 * r, a * .76, 'star');
    ctx.globalAlpha = clamp(a);
    ctx.fillStyle = bright ? '#ffe373' : '#ec9a17';
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + .21 * r, y - .25 * r);
    ctx.lineTo(x + .86 * r, y);
    ctx.lineTo(x + .21 * r, y + .21 * r);
    ctx.lineTo(x, y + r);
    ctx.lineTo(x - .21 * r, y + .22 * r);
    ctx.lineTo(x - .86 * r, y);
    ctx.lineTo(x - .21 * r, y - .22 * r);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fffbda';
    ctx.fillRect(x - .1 * r, y - .57 * r, .2 * r, 1.14 * r);
    ctx.fillRect(x - .5 * r, y - .09 * r, r, .18 * r);
  }

  function dot(x: number, y: number, w: number, alpha: number, shade = 0) {
    if (alpha < .014) return;
    ctx.globalAlpha = clamp(alpha);
    ctx.fillStyle = colors[shade];
    ctx.fillRect(x - .5 * w, y - .5 * w, w, w);
  }

  // Reserve the greeting, faces, and progress count even when the map is
  // shorter in landscape or the user scrolls. A dim point is enough here.
  function exclusion(x: number, y: number) {
    const u = (x - map.x) / map.w,
      v = (y - map.y) / map.h;
    if (u >= 0 && u <= 1 && v >= 0 && v <= 1) {
      if (v > .12 && v < .82 && (fallback || u > .395)) return .03;
      if (v > .31 && v < .83 && u > .07 && u < .44) return .09;
    }
    if (u > .68 && u <= 1.05 && v < 0 && y > map.y - 34) return .08;
    if (u > .6 && u < .92 && y > map.y + map.h + 29 && y < map.y + map.h + 122) return .09;
    if (y > H - 61) return .55;
    if (y < 65 && x > 45 && x < W - 45) return .33;
    return 1;
  }
  const travel = (u: number) => 1 - Math.exp(-4.15 * u);

  function bloom(s: typeof shows[number], t: number, gain: number) {
    const sec = t - s.time;
    if (sec < -.43 || sec > s.life) return;
    const bx = s.x * W / 390;
    let by = s.y * H / 736;
    // Never ignite a burst over the lettering or the manger. Shift to the
    // nearest margin on narrow screens with large safe areas.
    if (bx > map.x && bx < map.x + map.w && by > map.y + .1 * map.h && by < map.y + .86 * map.h) {
      by = map.y + map.h * (by < map.y + .46 * map.h ? .035 : .95);
    }
    if (sec < 0) {
      const u = (sec + .43) / .43;
      for (let i = 14; i >= 0; i--) {
        const p = u - i * .021;
        if (p < 0) continue;
        const y = by + (1 - p) * (1.26 - .26 * p) * Math.min(159, H - by),
          x = bx + (bx < W / 2 ? -1 : 1) * (.7 * s.r) * (1 - p * p);
        const a = (1 - i / 15) * gain * exclusion(x, y);
        if (!i) {
          haze(x, y, 14, a, 'star');
          diamond(x, y, 4.1, a, true);
        } else dot(x + Math.sin(i * s.x) * i * .12, y, 2.7 - i * .1, .88 * a, 1);
      }
      return;
    }
    const age = sec / s.life;
    haze(bx, by, s.r * 1.25, gain * (.5 * (1 - age)), 'halo');
    haze(bx, by, 52, gain * (1 - step(.03, .45, age)), 'star');
    diamond(bx, by, 12 * (1 - age), gain * (1 - step(.06, .49, age)), true);
    for (let i = 0; i < s.pieces.length; i++) {
      const p = s.pieces[i],
        u = age / p.age;
      if (u >= 1) continue;
      const g = 39 * s.life * s.life * p.age * p.age;
      const x = bx + travel(u) * p.vx,
        y = by + travel(u) * p.vy + g * u * u;
      const a = gain * (1 - step(.55, 1, u)) * exclusion(x, y);
      const flash = .78 + .22 * Math.cos(u * 22 + p.phase);
      const size = p.s * (1 - .34 * u);
      const end = Math.max(0, u - (.14 + .09 * u));
      const tailX = bx + p.vx * travel(end),
        tailY = by + p.vy * travel(end) + g * end * end;
      ctx.globalAlpha = .75 * a * (1 - u);
      ctx.lineWidth = 1.55;
      ctx.strokeStyle = '#ea9809';
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.lineWidth = .65;
      ctx.strokeStyle = "#fff6ae";
      ctx.stroke();
      for (let j = 7; j >= 1; j--) {
        const q = u - j * .026;
        if (q < 0) continue;
        const dx = bx + travel(q) * p.vx;
        const dy = by + travel(q) * p.vy + g * q * q;
        dot(dx, dy, size * (1.15 - j * .104), a * (.98 - j * .121), p.variant % 2);
      }
      haze(x, y, 10, a * flash, 'star');
      dot(x, y, size + 1, a * flash, p.variant);
      ctx.globalAlpha = a;
      ctx.fillStyle = '#fff9ce';
      ctx.fillRect(x - size * .32, y - size * .32, size * .65, size * .65);
      if (i % 5 === 1) diamond(x, y, (3 + 3 * flash) * (1 - .4 * u), flash * a, false);
    }
  }

  return (t: number, width: number, height: number, area: typeof map, noArt: boolean) => {
    W = width;
    H = height;
    map = area;
    fallback = noArt;
    const x = map.x + map.w * (fallback ? .5 : .245);
    const y = map.y + .125 * map.h;
    const gain = step(0, .31, t) * (1 - step(4.72, CHRISTMAS_GREETING_MS / 1000, t));
    ctx.clearRect(0, 0, W, H);
    if (gain < .002) return;
    ctx.save();
    const shade = ctx.createRadialGradient(W / 2, H * .43, 56, W / 2, H * .45, Math.hypot(W, H) * .505);
    shade.addColorStop(0, '#13223c00');
    shade.addColorStop(.58, '#172a520a');
    shade.addColorStop(1, '#29304845');
    ctx.globalAlpha = .78 * gain;
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, W, H);
    const pulse = step(.02, .38, t) * (1 - step(.39, 1.33, t)) + .18 * (.5 + .5 * Math.sin(t * 5));
    haze(x, y, 88 + 24 * pulse, gain * (.32 + .52 * pulse), 'halo');
    haze(x, y, 46, gain * (.82 + .17 * pulse), 'star');
    ctx.save();
    ctx.translate(x, y);
    for (let j = 0; j < 12; j++) {
      const r = (j % 3 === 0 ? 78 : j % 2 === 0 ? 49 : 29) * (.64 + .55 * pulse);
      ctx.rotate(tau / 12);
      ctx.globalAlpha = gain * (.24 + .52 * pulse);
      const beam = ctx.createLinearGradient(0, 0, r, 0);
      beam.addColorStop(0, '#fffada');
      beam.addColorStop(1, '#ffd42a00');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(0, -2.8);
      ctx.lineTo(r, 0);
      ctx.lineTo(0, 2.8);
      ctx.fill();
    }
    ctx.restore();
    diamond(x, y, 13 + 7 * pulse, gain, true);
    for (const p of embers) {
      const u = (t - .23) / p.life;
      if (u < 0 || u > 1) continue;
      const r = p.r * (1 - (1 - u) ** 2),
        px = x + Math.cos(p.a) * r,
        py = y + Math.sin(p.a) * r + 33 * u * u;
      const a = step(0, .14, u) * (1 - step(.35, 1, u)) * gain * exclusion(px, py);
      if (p.k > .69) diamond(px, py, 4.4, a, true);
      else {
        haze(px, py, 7, a);
        dot(px, py, 2, a, 2);
      }
    }
    for (const p of dust) {
      const d = Math.hypot(p.x * W - x, p.y * H - y);
      const v = t - .12 - .00155 * d - p.delay;
      if (v < 0) continue;
      const cy = (p.y * H + v * p.h * .42 + H) % H,
        cx = p.x * W + 6 * Math.sin(p.phase * tau + v * 1.5);
      const strength = Math.sin(Math.PI * ((v * (.59 + p.s * .21) + p.phase) % 1)) ** 3;
      const a = exclusion(cx, cy) * step(0, .44, v) * (.2 + .8 * strength) * gain;
      if (p.big) diamond(cx, cy, 3.8 + strength * 4.9, a, cy > map.y && cy < map.y + map.h);
      else {
        haze(cx, cy, 4 + 10 * p.s, .88 * a);
        dot(cx, cy, 1 + p.s * 1.6, a, p.s > .8 ? 1 : 0);
      }
    }
    for (const shower of shows) bloom(shower, t, gain);
    ctx.restore();
  };
}

// One bounded canvas for the whole viewport. No animation clock or event
// listener survives unmount, a dialog interruption, or reduced-motion mode.
export function playChristmasFireworks(canvas: HTMLCanvasElement, layer: HTMLElement) {
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (motion.matches) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const paint = makePainter(ctx);
  let raf = 0;
  const start = performance.now();
  const frame = (now: number) => {
    if (motion.matches || !canvas.isConnected || !layer.isConnected || now - start >= CHRISTMAS_GREETING_MS) {
      canvas.width = 0;
      return;
    }
    // Both rectangles are viewport coordinates, including native iPad zoom.
    // Read only geometry here. Scrolling the map doesn't restart the effect.
    const box = canvas.getBoundingClientRect(),
      area = layer.getBoundingClientRect();
    const { width: w, height: h } = box;
    if (w > 0 && h > 0 && area.width > 0 && area.height > 0) {
      const unit = Math.max(.7, Math.min(1.7, Math.min(w, h) / 390));
      // Limit GPU memory and fill work on large or high-DPI screens.
      const resolution = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(2350000 / (w * h)), 2880 / Math.max(w, h));
      const width = Math.round(w * resolution),
        height = Math.round(h * resolution);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      ctx.setTransform(width * unit / w, 0, 0, height * unit / h, 0, 0);
      paint((now - start) / 1000, w / unit, h / unit, {
        x: (area.left - box.left) / unit,
        y: (area.top - box.top) / unit,
        w: area.width / unit,
        h: area.height / unit
      }, layer.hasAttribute("data-no-art"));
    }
    raf = window.requestAnimationFrame(frame);
  };
  raf = window.requestAnimationFrame(frame);
  return () => {
    window.cancelAnimationFrame(raf);
    canvas.width = 0;
  };
}
