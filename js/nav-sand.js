'use strict';
/* ============================================================
   NAV SAND: hovering a top-bar link blows its letters away as grains of sand, which then flow back into the text.
   On hover the label is rasterised into grains, drawn on a small canvas over the link while the real text fades out and
   back in. One cycle takes CYCLE seconds; the grains use the hero sand's colours.
   Timeline of one cycle (t = 0..1): 0-.06 the real text vanishes · 0-.13 the grains burst outwards · .36-.82 they drift back, each at its own moment ·
   .80-.97 the real text fades back in as they land.
   ============================================================ */
const Nav = (() => {
  const CYCLE = .95;                                   // seconds for the whole dissolve → reform (keep under 1)
  const MARGIN = { x: 56, y: 40 };                     // room around the label for the grains to scatter (px)
  const live = new Map();                              // link → its running effect
  const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });

  function start(link) {
    if (REDUCED_MOTION || live.has(link)) return;
    const cs = getComputedStyle(link), r = link.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, MAX_PIXEL_RATIO);
    const w = Math.ceil(r.width + MARGIN.x * 2), h = Math.ceil(r.height + MARGIN.y * 2);

    // 1. rasterise the label with the link's own font, and keep the lit pixels as grains
    probe.canvas.width = w; probe.canvas.height = h;
    probe.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    probe.letterSpacing = cs.letterSpacing; probe.textBaseline = 'middle'; probe.fillStyle = '#fff';
    probe.fillText(cs.textTransform === 'uppercase' ? link.textContent.toUpperCase() : link.textContent, MARGIN.x, h / 2);   // draw it the way the CSS shows it
    const px = probe.getImageData(0, 0, w, h).data, grains = [], cx = w / 2, cy = h / 2;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (px[(y * w + x) * 4 + 3] < 140) continue;
      const shade = Math.round(rand(185, 245));         // warm grey, like the hero sand (SAND_TONE: js/utils.js)
      const angle = Math.atan2(y - cy, x - cx) + rand(-.6, .6), burst = rand(16, 54);   // blasted outwards from the label's centre, with some spread
      const bx = clamp(x + Math.cos(angle) * burst * 1.25 + rand(0, 8), 2, w - 2),   // a little wind to the right
            by = clamp(y + Math.sin(angle) * burst * .8, 2, h - 2);
      grains.push({
        hx: x, hy: y, delay: Math.random(), size: rand(.9, 1.7), phase: rand(0, 6.28), color: sandRgb(shade),
        sx: bx, sy: by,
        fx: rand(.008, .02), fy: rand(.008, .02), ax: rand(3, 10), ay: rand(3, 9),            // while airborne each grain swirls on its own little orbit ...
        vx: rand(-4, 14), vy: rand(-8, 8)                                                      // ... and keeps drifting (px over the cycle)
      });
    }

    // 2. a canvas over the link
    const canvas = Object.assign(document.createElement('canvas'), { className: 'sand', width: w * dpr, height: h * dpr });
    Object.assign(canvas.style, { left: `-${MARGIN.x}px`, top: `-${MARGIN.y}px`, width: `${w}px`, height: `${h}px` });
    const g = canvas.getContext('2d'); g.scale(dpr, dpr);
    link.append(canvas);
    live.set(link, { canvas, g, grains, w, h, born: performance.now() });
  }

  function tick(now) {
    for (const [link, s] of live) {
      const t = (now - s.born) / (CYCLE * 1000);
      if (t >= 1) {                                    // done: remove the canvas, restore the text
        s.canvas.remove(); link.style.removeProperty('--ta'); live.delete(link); continue;
      }
      // the real text vanishes almost instantly, stays gone while the sand moves, then fades back in as the grains arrive
      const ta = t < .06 ? 1 - ease(t / .06) : t > .8 ? ease((t - .8) / .17) : 0;
      link.style.setProperty('--ta', ta.toFixed(3));

      s.g.clearRect(0, 0, s.w, s.h);
      for (const p of s.grains) {
        const out = easeOut(clamp((t - p.delay * .02) / .13)), back = ease(clamp((t - .36 - p.delay * .16) / .46));   // explode in ~0.12s; then drift back gradually, grain by grain, over ~0.45s
        const k = out - back;                                                      // 0 = home, 1 = fully scattered
        const x = p.hx + (p.sx - p.hx) * k + (p.vx * t + Math.sin(now * p.fx + p.phase) * p.ax) * k;
        const y = p.hy + (p.sy - p.hy) * k + (p.vy * t + Math.cos(now * p.fy + p.phase) * p.ay) * k;   // the swirl and drift fade in/out with k, so grains still land exactly home
        s.g.fillStyle = p.color;
        s.g.fillRect(clamp(x, 0, s.w - 1), clamp(y, 0, s.h - 1), p.size, p.size);
      }
    }
  }

  const bar = $('nav');
  bar.addEventListener('pointerover', e => { const a = e.target.closest('a'); if (a && bar.contains(a)) start(a); });
  bar.addEventListener('focusin', e => { const a = e.target.closest('a'); if (a) start(a); });
  return { tick };
})();
