'use strict';
/* ============================================================
   HELPERS shared by every effect
   ============================================================ */
const $ = id => document.getElementById(id);
const make = (tag, props) => Object.assign(document.createElement(tag), props);
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const ease = x => x * x * (3 - 2 * x);               // smoothstep
const easeOut = x => 1 - Math.pow(1 - x, 3);         // fast start, slow finish
const REDUCED_MOTION = matchMedia('(prefers-reduced-motion: reduce)').matches;
const MOTION = REDUCED_MOTION ? .25 : 1;             // scales the idle motion for visitors who asked for less
/** True on devices that probably struggle with the heavier effects: little memory or few CPU cores, a data-saver setting, or
    reduced data requested. The effects then use fewer grains and a lower pixel ratio, and css/base.css drops the costliest visuals
    (html.lite). Add ?lite=1 or ?lite=0 to the page's address to force it on or off (handy for testing). */
const LITE = (() => {
  const forced = new URLSearchParams(location.search).get('lite');
  if (forced === '1' || forced === '0') return forced === '1';
  try { if (sessionStorage.getItem('portfolio:lite-auto') === '1') return true; } catch { /* storage blocked: fine */ }   // an earlier page of this visit measured a slow device (see startLoop)
  const { deviceMemory, hardwareConcurrency, connection } = navigator;
  return (deviceMemory && deviceMemory <= 4) || (hardwareConcurrency && hardwareConcurrency <= 4) ||
    !!(connection && connection.saveData) || matchMedia('(prefers-reduced-data: reduce)').matches;
})();
document.documentElement.classList.toggle('lite', LITE);
/** The warm grey of every grain of sand on the site (hero name, contact logo, top-bar links): red = shade, green = shade - 8, blue = shade - 25. */
const SAND_TONE = { g: 8, b: 25 };
const sandRgb = shade => `rgb(${shade},${shade - SAND_TONE.g},${shade - SAND_TONE.b})`;
const MAX_PIXEL_RATIO = LITE ? 1.5 : 2;               // most pixels per CSS pixel the effects draw (specks of sand don't need retina sharpness)
/** Load a classic script on demand (works from file:// too). Resolves once it has run. */
const loadScript = src => new Promise((resolve, reject) => {
  const s = Object.assign(document.createElement('script'), { src, async: true, onload: resolve, onerror: () => reject(new Error('Could not load ' + src)) });
  document.head.append(s);
});
/** Points a link at href and gives it its text; links to other sites (http / https) open in a new tab. */
function setLink(a, href, text) {
  a.textContent = text;
  if (!href) { a.removeAttribute('href'); return; }   // a platform without a link: plain text instead of a link to "undefined"
  const external = /^https?:/i.test(href);
  a.href = href;
  a.target = external ? '_blank' : ''; a.rel = external ? 'noopener' : '';
}
/** Fills {placeholders} in a text from the config: fmt('Open {name}', { name: 'GitHub' }) → 'Open GitHub'. Unknown placeholders are left as they are. */
const fmt = (text, vars) => String(text).replace(/\{(\w+)\}/g, (whole, key) => key in vars ? vars[key] : whole);
/** Runs frame(now, dt) on animation frames; dt is in seconds, capped at maxDt (long gaps, e.g. a tab switch, are clamped).
    minMs caps the frame rate: a frame that comes much sooner than that after the last one is skipped (15 ms ≈ 60 fps, so a 120 / 144 Hz screen
    does not do double the work; the physics is dt-based, so nothing looks different). The first loop that runs on a page also watches for a
    device that cannot keep up and, if it finds one, switches the page to lite mode (see watchSpeed). */
function startLoop(frame, maxDt = .05, minMs = 15) {
  let last = performance.now();
  const loop = now => {
    requestAnimationFrame(loop);                       // first, so an error in one frame cannot stop the loop
    if (now - last < minMs * .7) return;                // too soon: wait for the next frame (last stays put, so the gap keeps growing). The 70 % matters: screen frames
                                                        // come in fixed steps (6.9 ms at 144 Hz), and an exact threshold would only ever let every third one through (48 fps)
    watchSpeed(now - last);
    const dt = Math.min((now - last) / 1000, maxDt); last = now;
    frame(now, dt);
  };
  requestAnimationFrame(loop);
}
/** Slow-device safety net for the guess in LITE: if frames keep taking over ~30 ms (under ~33 fps) during the first few seconds, the page gets
    the `lite` class at once (cheaper CSS), and the visit is remembered so the next page starts in full lite mode (fewer grains, lower pixel ratio). */
const watchSpeed = (() => {
  let frames = 0, total = 0, done = LITE;
  const SKIP = 30, SAMPLE = 90, SLOW_MS = 30;          // frames ignored while the page settles; frames averaged; the average that counts as slow
  return gap => {
    if (done || gap > 250) return;                     // already lite, or a gap from a hidden tab: not a measurement
    if (++frames <= SKIP) return;
    total += gap;
    if (frames < SKIP + SAMPLE) return;
    done = true;
    if (total / SAMPLE > SLOW_MS) {
      document.documentElement.classList.add('lite');
      try { sessionStorage.setItem('portfolio:lite-auto', '1'); } catch { /* storage blocked: only this page benefits */ }
    }
  };
})();
/** Switch to the plain-text name when the 3D effects cannot run (CDN blocked, offline, no WebGL). */
const useFallbackName = () => document.documentElement.classList.add('no-3d');

/* ============================================================
   Shared pointer state (viewport pixels). vx/vy = last move delta.
   ============================================================ */
const pointer = { x: -1e3, y: -1e3, vx: 0, vy: 0, on: false };
const POINTER_VELOCITY_DECAY = .85;                  // per 60fps frame: the "last move" speed fades once the mouse stops
pointer.decay = dt => { const f = Math.pow(POINTER_VELOCITY_DECAY, dt * 60); pointer.vx *= f; pointer.vy *= f; };
{
  let seen = false;
  addEventListener('pointermove', e => {
    if (seen) { pointer.vx = e.clientX - pointer.x; pointer.vy = e.clientY - pointer.y; }
    pointer.x = e.clientX; pointer.y = e.clientY; pointer.on = seen = true;
  });
  document.documentElement.addEventListener('pointerleave', () => { pointer.on = seen = false; });
}

/* ============================================================
   CONFIG SAFETY NET: a missing block in js/config.js (an accidental delete) must not blank the page.
   Anything undefined is filled from these plain defaults, and the console lists what was missing.
   ============================================================ */
const CONFIG_DEFAULTS = {
  name: 'Portfolio', title: 'Portfolio', description: '', hint: '', intro: true,
  nav: { brand: '', brandHref: '#', links: [] },
  about: { label: '', photo: null, photoAlt: '', paragraphs: [], status: '' },
  skull: { href: 'projects.html', label: 'Enter' },
  cta: { label: '', hint: '' },
  notice: { heading: '', message: '', dismiss: 'OK' },
  projects: { title: 'Projects', heading: '', note: '', description: 'Projects by {name}' },
  terminal: {
    title: 'Terminal', description: 'The terminal of {name}', username: 'guest', hostname: 'site', tagline: '', about: '', intro: '',
    skipLabel: 'Leave the terminal and go to the home page',
    srHelp: 'This page is an interactive terminal. Type help to list the commands, and exit to go back to the home page.',
    fetch: [],
    messages: {
      help: 'Available commands: {commands}.', helpExit: 'Type \'exit\' to go back to the home page.', exiting: 'Exiting',
      catUsage: 'usage: cat <file>', catMissing: 'cat: {file}: file does not exist', noGithub: 'no GitHub link configured',
      noContact: 'no contact details configured', mail: 'mail me at- {email}', github: 'github username- {username}',
      notFound: 'bash: {name}: command not found. Use \'help\' for available commands.'
    }
  },
  contact: {
    title: 'Contact', description: 'Ways to get in touch with {name}', prompt: '', hint: '', sound: true, holes: 10, platforms: [],
    labels: { dial: 'Rotary dial', hole: '{name}', soundOn: 'Sound on', soundOff: 'Sound off', open: 'Open {name}' }
  }
};
function applyConfigDefaults(config = SITE, defaults = CONFIG_DEFAULTS) {
  const missing = [];
  const fill = (target, source, path) => {
    for (const [key, fallback] of Object.entries(source)) {
      if (target[key] === undefined) { target[key] = structuredCloneSafe(fallback); missing.push(path + key); }
      else if (fallback && typeof fallback === 'object' && !Array.isArray(fallback) && target[key] && typeof target[key] === 'object') fill(target[key], fallback, path + key + '.');
    }
  };
  fill(config, defaults, 'SITE.');
  config.terminal.fetch = config.terminal.fetch.filter(box => box && Array.isArray(box.rows));   // a box without rows would stop the fastfetch card
  if (missing.length) console.warn('js/config.js: missing ' + missing.join(', ') + ' (defaults used)');
}
const structuredCloneSafe = value => JSON.parse(JSON.stringify(value));   // (config values are plain data; avoids relying on structuredClone, Safari 15.4+)
applyConfigDefaults();
