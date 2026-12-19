'use strict';
/* ============================================================
   CHROME: the pieces every page shares: <head> metadata, the top bar, the phone notice, and the torn-paper outline generator.
   Needs utils.js (and the SITE config in js/config.js).
   ============================================================ */
const setMeta = (selector, value) => { const m = document.querySelector(selector); if (m) m.content = value; };

/** Sets the tab title and the title/description meta tags. */
function applyMeta(title, description) {
  document.title = title;
  setMeta('meta[name="description"]', description);
  setMeta('meta[property="og:title"]', title);
  setMeta('meta[property="og:description"]', description);
  // single source of truth for the colour: the --bg token in css/base.css
  setMeta('meta[name="theme-color"]', getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
}

/** Fills the top bar from SITE.nav. home = where the brand links to (the home page itself uses SITE.nav.brandHref). */
function fillNav({ home } = {}) {
  $('brand').textContent = SITE.nav.brand; $('brand').href = home ?? SITE.nav.brandHref;
  $('navLinks').replaceChildren(...SITE.nav.links.map(l => {
    const a = make('a', { href: l.href, textContent: l.label });
    if (a.pathname === location.pathname) a.setAttribute('aria-current', 'page');   // marks the link to the page you are on
    return a;
  }));
}

// Torn paper edges, after a real torn strip: a broad undulating tear (a few random sine waves), fine fibre noise on top,
// and a pale rim of exposed inner paper whose thickness varies along the edge.
// depth ± wobble → the torn paper starts 11–31px inside its box; the rim layer sticks out rimReach px further (see .tear-rim)
const TEAR = { points: 240, depth: 20, wobble: 9, fibre: 1.4, rimReach: 14 };

/** Returns clip-path polygons { paper, rim }. bottomTorn = false: only the top edge is torn (the piece runs straight to the page end).
    leftTorn = true: the left edge is torn too (a piece that comes in from the right edge of the screen: its right side is the screen edge). */
/** A smooth random curve over n steps, as a function of the step number i (three sine waves of different sizes added up), values about -1..1. */
const tearWave = n => {
  const parts = [[2, 1], [5, .6], [11, .3]].map(([f, a]) => ({ f, a, ph: rand(0, 6.28) }));
  return i => parts.reduce((s, p) => s + p.a * Math.sin(p.f * (i / n) * 6.2832 + p.ph), 0) / 1.9;
};

function tearEdges({ bottomTorn = true, leftTorn = false } = {}) {
  const n = TEAR.points;
  const wave = () => tearWave(n);
  const edge = () => {
    const bumps = wave(), thickness = wave();
    return Array.from({ length: n + 1 }, (_, i) => {
      const paper = TEAR.depth + TEAR.wobble * bumps(i) + rand(-TEAR.fibre, TEAR.fibre);
      // the rim shows 9.5 ± 4.5 px of pale inner paper (the slow `thickness` wave), plus up to 2.5 px of random fibre, between the two outlines
      return { paper, rim: paper + TEAR.rimReach - (9.5 + 4.5 * thickness(i) + rand(0, 2.5)) };
    });
  };
  const top = edge(), bottom = bottomTorn ? edge() : null, left = leftTorn ? edge() : null;

  const polygon = key => {
    const L0 = left ? left[0][key] : 0, Ln = left ? left[n][key] : 0;      // where the left edge meets the top and the bottom edge
    const T0 = top[0][key], B0 = bottom ? bottom[0][key] : 0;
    // x of the i-th point along the top / bottom edge: from the left edge's corner to the right side
    const along = (from, t) => from ? `calc(${from.toFixed(1)}px + (100% - ${from.toFixed(1)}px) * ${t.toFixed(4)})` : `${(t * 100).toFixed(2)}%`;
    const points = [];
    top.forEach((e, i) => points.push(`${along(L0, i / n)} ${e[key].toFixed(1)}px`));                                   // top edge, left to right
    if (bottom) for (let i = n; i >= 0; i--) points.push(`${along(Ln, i / n)} calc(100% - ${bottom[i][key].toFixed(1)}px)`);   // bottom edge, right to left
    else points.push('100% 100%', `${Ln ? Ln.toFixed(1) + 'px' : '0%'} 100%`);
    if (left) for (let j = n - 1; j >= 1; j--) {                                                                         // left edge, bottom to top
      points.push(`${left[j][key].toFixed(1)}px calc(${T0.toFixed(1)}px + (100% - ${(T0 + B0).toFixed(1)}px) * ${(j / n).toFixed(4)})`);
    }
    return `polygon(${points.join(',')})`;
  };
  return { paper: polygon('paper'), rim: polygon('rim') };
}

/** Tears all four sides of a rectangular piece: the About photo. `frame` holds the pale paper rim and the picture; two CSS custom properties are set on it
    (--rim-clip for the paper, --photo-clip for the picture, a little further in), which css/about.css uses as clip-paths. So the picture file is never edited:
    its edges are only hidden, ~5-14 px of them, and a ragged margin of pale paper shows around it, like a torn print. A fresh tear on every visit. */
function tearPhoto(frame) {
  const n = 80;                                                       // points per side (a point every ~5 px)
  const side = () => {
    const bumps = tearWave(n), thickness = tearWave(n);
    return Array.from({ length: n + 1 }, (_, i) => {
      const outer = Math.max(0, 2 + 2.4 * bumps(i) + rand(-.6, .6));                  // how far the paper's edge is from the box edge (px)
      return { outer, inner: outer + 6.5 + 3 * thickness(i) + rand(0, 1.5) };         // the picture's edge: 4-11 px further in, so the paper shows as a rim
    });
  };
  const top = side(), right = side(), bottom = side(), left = side();
  // Each side runs between the ends of its two neighbours, so at every corner two sides meet in ONE shared point (no spikes or notches):
  // e.g. the top edge starts exactly where the left edge ends, and ends where the right edge starts.
  const px = v => v.toFixed(1) + 'px';
  const between = (a, b, t) => `calc(${px(a)} + (100% - ${px(a + b)}) * ${t.toFixed(4)})`;   // from a px in from one end to b px in from the other
  const polygon = key => {
    const T = i => top[i][key], R = i => right[i][key], B = i => bottom[i][key], L = i => left[i][key];
    const points = [];
    for (let i = 0; i <= n; i++) points.push(`${between(L(0), R(0), i / n)} ${px(T(i))}`);                          // top edge, left to right
    for (let j = 0; j <= n; j++) points.push(`calc(100% - ${px(R(j))}) ${between(T(n), B(n), j / n)}`);              // right edge, top to bottom
    for (let i = n; i >= 0; i--) points.push(`${between(L(n), R(n), i / n)} calc(100% - ${px(B(i))})`);             // bottom edge, right to left
    for (let j = n; j >= 0; j--) points.push(`${px(L(j))} ${between(T(0), B(0), j / n)}`);                          // left edge, bottom to top
    return `polygon(${points.join(',')})`;
  };
  frame.style.setProperty('--rim-clip', polygon('outer'));
  frame.style.setProperty('--photo-clip', polygon('inner'));
}

/** Gives a paper element and its rim element a fresh random tear. */
function tearInto(paperEl, rimEl, options) {
  const edges = tearEdges(options);
  paperEl.style.clipPath = edges.paper; rimEl.style.clipPath = edges.rim;
}

/* ---------- the phone notice ----------
   A popup on a torn scrap of paper (the same pieces as the Projects page's board: css/paper.css) saying the site is made for big screens.
   The texts are SITE.notice in js/config.js. It is always added to the page (unless dismissed this visit or both texts are empty);
   css/base.css only SHOWS it on phone-sized screens, so rotating a device or resizing a window needs no script. */
function showNotice() {
  const { heading, message, dismiss } = SITE.notice;
  if (!heading && !message) return;
  try { if (sessionStorage.getItem('portfolio:notice-dismissed') === '1') return; } catch { /* storage blocked: show it every time */ }

  // the heading's shaky-ink filter lives in the HTML of most pages; the terminal page has none, so add it when it is missing
  if (!document.getElementById('rough')) document.body.insertAdjacentHTML('beforeend',
    '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="rough" x="-10%" y="-10%" width="120%" height="120%">' +
    '<feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="2" seed="4"/><feDisplacementMap in="SourceGraphic" scale="5"/></filter></svg>');

  const rim = make('div', { className: 'tear-rim' }), paper = make('div', { className: 'tear-paper' });
  rim.setAttribute('aria-hidden', 'true'); paper.setAttribute('aria-hidden', 'true');   // (setAttribute: the .ariaHidden / .role properties are missing in Firefox < 119)
  const button = make('button', { type: 'button', className: 'cta notice-close', textContent: dismiss });
  const copy = make('div', { className: 'copy' });
  if (heading) copy.append(make('h2', { className: 'scrap-title', textContent: heading }));
  if (message) copy.append(make('p', { className: 'note', textContent: message }));
  copy.append(button);
  const sheet = make('div', { className: 'notice-sheet' });
  sheet.append(rim, paper, copy);
  const box = make('div', { className: 'notice' });
  box.setAttribute('role', 'status');
  box.append(sheet);
  tearInto(paper, rim, { bottomTorn: true });                // a fresh random tear each visit, like the other pieces of paper

  button.addEventListener('click', () => {
    box.remove();
    try { sessionStorage.setItem('portfolio:notice-dismissed', '1'); } catch { /* ignore */ }
  });
  document.body.append(box);
}
showNotice();
