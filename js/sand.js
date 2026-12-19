'use strict';
/* ============================================================
   SAND: the name is rasterised, sampled into grains, and simulated on the CPU
   with typed arrays. All grains go to the GPU as one THREE.Points draw call.
   When the page opens the grains pour in from both sides and settle into the name (the intro: see INTRO_* below and SITE.intro in js/config.js).
   ============================================================ */
const Sand = (() => {
  const noop = { tick() {} };
  if (typeof THREE === 'undefined') { useFallbackName(); return noop; }

  // --- tuning ---
  const NAME = SITE.name.trim();
  const words = NAME.split(/\s+/), half = Math.ceil(words.length / 2);
  const LINES = words.length > 1 ? [words.slice(0, half).join(' '), words.slice(half).join(' ')] : [NAME];   // how the name stacks
  const TEXT_SCALE = 1.6;                  // name size relative to the original design
  const { SPRING, SWIRL, LOCAL_SWIRL, FRICTION, JITTER_AMP, JITTER, MOUSE_PUSH, MOUSE_DRAG, MOUSE_SPIN, sin, cos } = SandCore;   // physics shared with the contact-page logo: js/sand-core.js
  const MOUSE_RADIUS = 200;                            // how far the pointer reaches (px)
  const BOARD_TUCK = 34;                               // px below the About board's top where grains stop: deeper than the deepest part of its torn edge
  const INERTIA = .0004, MAX_SCROLL_SPEED = 4000;   // how strongly scroll speed drags the grains (px/s → force); speed cap (px/s)
  const TOOLBAR_JITTER = 140;              // touch screens: ignore height changes smaller than this (the mobile address bar) (px)

  // --- intro: the sand flows in from both sides and forms the name ---
  // Each grain gets its own flight (start outside the screen on its side, an eased path to its place, a gentle bow); once it lands, the normal physics
  // below takes over for that grain, so early arrivals already shimmer and react to the pointer while the rest are still flying.
  const INTRO_ORDER = .8;                  // s: how much later the grains at the middle of the name set off than the outermost ones (the name fills from both ends inwards)
  const INTRO_SCATTER = .3;                // s: random extra delay per grain (a stream, not a wall)
  const INTRO_DUR = [1.1, .6];             // s: flight time = first + random × second
  const INTRO_DEPTH = .35;                 // × screen width: how far outside the screen the grains start (random depth: a continuous stream)
  const INTRO_ARC = .12;                   // × screen height: how far each path bows up or down on the way
  const INTRO_SPAN = INTRO_ORDER + INTRO_SCATTER + INTRO_DUR[0] + INTRO_DUR[1] + .1;   // s: after this every grain has landed
  let introActive = SITE.intro !== false && !REDUCED_MOTION;   // visitors who asked for less motion, and SITE.intro = false, just get the name
  let introStart = -1;                     // ms timestamp of the first frame the sand is on screen (the intro starts then, not while the page is still loading)

  // --- rendering ---
  const canvas = $('sand'), board = $('about');
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, alpha: true }); }
  catch (e) { console.error('Sand: WebGL unavailable', e); useFallbackName(); return noop; }   // without this the whole animation loop would die
  const camera = new THREE.OrthographicCamera(0, 1, 0, 1, -1, 1);   // pixel space, y pointing down
  const scene = new THREE.Scene();
  const material = new THREE.ShaderMaterial({
    uniforms: { uDpr: { value: 1 } },
    vertexShader: `attribute float size; attribute float shade; uniform float uDpr; varying float vShade;
      void main(){ vShade = shade; gl_PointSize = max(1., size * uDpr);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `varying float vShade;
      void main(){ gl_FragColor = vec4(vShade, vShade - ${(SAND_TONE.g / 255).toFixed(3)}, vShade - ${(SAND_TONE.b / 255).toFixed(3)}, 1.); }`   // warm grey sand tone (SAND_TONE: js/utils.js)
  });
  const points = new THREE.Points(new THREE.BufferGeometry(), material);
  points.frustumCulled = false;
  scene.add(points);

  // --- state ---
  const textCanvas = document.createElement('canvas');
  const textCtx = textCanvas.getContext('2d', { willReadFrequently: true });
  let W = 0, H = 0, N = 0, frame = 0, boardTop = 0, lastTop = innerHeight, covered = false, lastScroll = scrollY, scrollV = 0;   // boardTop: page y of the About board (cached: no layout reads per frame)
  let X, VX, VY, TX, TY, TGX, TGY, PH, NS, NO, NA, WT;   // per-grain: position (xyz), velocity, target, tangent, wobble params
  let IX, IY, IA, ID, IU, IN;                            // per-grain intro: start x / y, bow, delay (s), 1 / flight time, still flying? (1 = yes)

  /** Draw the name to an offscreen canvas and return sampled [x0,y0,x1,y1,...] grain positions. */
  function sampleText() {
    const g = textCtx;
    textCanvas.width = W; textCanvas.height = H;
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    let size = (W < 700 ? W * .3 : Math.min(W * .15, 220)) * TEXT_SCALE;
    const setFont = () => { g.font = `700 ${size}px Arial,Helvetica,sans-serif`; };
    setFont();
    const fitW = W * .94, oneLine = LINES.length === 1 || (W >= 700 && g.measureText(NAME).width <= fitW);
    if (oneLine) {
      const w = g.measureText(NAME).width;
      if (w > fitW) { size *= fitW / w; setFont(); }     // very long single line: shrink to fit
      g.fillText(NAME, W / 2, H / 2);
    } else {                                           // too wide: stack on two lines
      size = Math.min(size, H * .4); setFont();
      const w = Math.max(...LINES.map(l => g.measureText(l).width));
      if (w > fitW) { size *= fitW / w; setFont(); }
      g.fillText(LINES[0], W / 2, H / 2 - size * .46);
      g.fillText(LINES[1], W / 2, H / 2 + size * .46);
    }
    const step = (W < 700 ? 2 : 3) + (LITE ? 1 : 0), data = g.getImageData(0, 0, W, H).data, pts = [];
    for (let y = 0; y < H; y += step)
      for (let x = 0; x < W; x += step)
        if (data[(y * W + x) * 4 + 3] > 100) pts.push(x, y);
    return pts;
  }

  /** (Re)create all grains for the current viewport size. */
  function build() {
    const pts = sampleText(); N = pts.length / 2;
    [X, TX, TY, TGX, TGY] = [new Float32Array(N * 3), ...Array.from({ length: 4 }, () => new Float32Array(N))];
    [VX, VY, PH, NS, NO, NA, WT] = Array.from({ length: 7 }, () => new Float32Array(N));
    const size = new Float32Array(N), shade = new Float32Array(N), cx = W / 2, cy = H / 2;
    if (introActive) {
      [IX, IY, IA, ID, IU] = Array.from({ length: 5 }, () => new Float32Array(N)); IN = new Uint8Array(N).fill(1);
    }
    let halfWidth = 1; for (let i = 0; i < N; i++) halfWidth = Math.max(halfWidth, Math.abs(pts[2 * i] - cx));   // half the name's width: the outermost grains are at 1, the middle at 0
    for (let i = 0; i < N; i++) {
      const x = pts[2 * i], y = pts[2 * i + 1], dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy);
      const swirl = (.7 + Math.random() * .6) * SWIRL;
      TX[i] = X[3 * i] = x; TY[i] = X[3 * i + 1] = y;
      if (d > 1) { TGX[i] = -dy / d * swirl; TGY[i] = dx / d * swirl; }   // tangent force, precomputed
      WT[i] = .5 + Math.random() * 1.1;                // how heavily scrolling drags this grain: light ones lag little, heavy ones a lot
      PH[i] = Math.random() * 6.2832; NS[i] = .001 + Math.random() * .003;
      NO[i] = Math.random() * 1e3;  NA[i] = .03 + Math.random() * .06;
      size[i] = .7 + Math.random() * 1.5; shade[i] = (165 + Math.random() * 70) / 255;
      if (introActive) {
        const depth = 20 + Math.random() * W * INTRO_DEPTH;
        IX[i] = dx < 0 ? -depth : W + depth;                                       // left half of the name comes in from the left, right half from the right
        IY[i] = cy + (y - cy) * .35 + (Math.random() - .5) * 60;                   // the stream is squeezed towards the middle height, and fans out into the letters as it lands
        IA[i] = (Math.random() - .5) * 2 * H * INTRO_ARC;
        ID[i] = (1 - Math.min(1, Math.abs(dx) / halfWidth)) * INTRO_ORDER + Math.random() * INTRO_SCATTER;
        IU[i] = 1 / (INTRO_DUR[0] + Math.random() * INTRO_DUR[1]);
        X[3 * i] = IX[i]; X[3 * i + 1] = IY[i];                                    // waiting outside the screen
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(X, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
    geo.setAttribute('shade', new THREE.BufferAttribute(shade, 1));
    points.geometry.dispose(); points.geometry = geo;
  }

  function resize() {
    boardTop = board.getBoundingClientRect().top + scrollY;   // always refresh: 100vh moves it even when the height change is small enough to skip the rebuild
    if (W && innerWidth === W && Math.abs(innerHeight - H) < (matchMedia('(pointer: coarse)').matches ? TOOLBAR_JITTER : 1)) return;
    W = innerWidth; H = innerHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, MAX_PIXEL_RATIO));
    renderer.setSize(W, H, false);
    material.uniforms.uDpr.value = renderer.getPixelRatio();
    camera.right = W; camera.bottom = H; camera.updateProjectionMatrix();
    build();
  }
  let resizeTimer;
  addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(resize, 100); });
  resize();

  /** Advance the simulation by dt seconds and draw. Skipped once the About board covers the sand. */
  function tick(now, dt) {
    const top = boardTop - scrollY, boardV = top - lastTop; lastTop = top;
    const sv = (scrollY - lastScroll) / Math.max(dt, .001); lastScroll = scrollY;      // scroll speed, px/s (tracked even while covered, so there is no stale jump on return)
    if ((top < -20) !== covered) { covered = top < -20; canvas.style.visibility = covered ? 'hidden' : ''; }   // frozen grains must not show behind the see-through skull section
    if (covered) { scrollV = 0; return; }
    if (introActive && introStart < 0) introStart = now;                          // the first frame the sand is visible
    const introT = introActive ? (now - introStart) / 1000 : 0;                   // seconds since then
    if (introActive && introT > INTRO_SPAN) introActive = false;                  // everyone has landed: from here on it is all physics

    const k = dt * 60;                                   // 1 at 60fps → motion is frame-rate independent
    const friction = Math.pow(FRICTION, k), phase = now * .0015, cx = W / 2;
    const jitterA = frame * 7, jitterB = frame * 11 + 5; frame++;
    const { x: px, y: py, on, vx: pvx, vy: pvy } = pointer;
    const boardActive = top < H && top > -H;             // the board is sliding through the viewport
    // inertia: scrolling fast drags the grains against the direction of travel (they lag), then the spring pulls them back
    scrollV += (clamp(sv, -MAX_SCROLL_SPEED, MAX_SCROLL_SPEED) - scrollV) * .35;   // smoothed, px/s
    const drag = -scrollV * INERTIA * k, shake = Math.abs(scrollV) * INERTIA * .5 * k;           // lag force; a little sideways turbulence

    for (let i = 0; i < N; i++) {
      const j = i * 3;
      const x = X[j];
      let y = X[j + 1], vx = VX[i], vy = VY[i];
      const a = phase + PH[i], n = now * NS[i] + NO[i], amp = NA[i];

      if (introActive && IN[i]) {                      // still flying in (or waiting off-screen for its turn)
        const u = (introT - ID[i]) * IU[i];
        if (u < 1) {
          const p = u > 0 ? u : 0, e = 1 - (1 - p) * (1 - p) * (1 - p);   // ease-out: quick at first, settling gently into place (speed is 0 on landing: no jolt)
          X[j] = IX[i] + (TX[i] - IX[i]) * e + (1 - e) * sin(a) * 12;
          X[j + 1] = IY[i] + (TY[i] - IY[i]) * e + IA[i] * sin(p * 3.1416) + (1 - e) * cos(a) * 12;
          continue;
        }
        IN[i] = 0; X[j] = TX[i]; X[j + 1] = TY[i]; VX[i] = VY[i] = 0;     // landed: hand over to the physics
        continue;
      }

      // spring home + swirl + drifting noise + random kick
      vx += ((TX[i] - x) * SPRING + TGX[i] + cos(a) * LOCAL_SWIRL + sin(n) * amp + JITTER[(i * 13 + jitterA) & 8191]) * k;
      vy += ((TY[i] - y) * SPRING + TGY[i] + sin(a) * LOCAL_SWIRL + cos(n * 1.37) * amp + JITTER[(i * 29 + jitterB) & 8191]) * k + drag * WT[i];
      if (shake > .01) vx += (JITTER[(i * 7 + jitterB) & 8191] / JITTER_AMP) * shake;

      // pointer: push away, drag along its motion, add a little spin
      if (on) {
        const mx = x - px, my = y - py, d2 = mx * mx + my * my;
        if (d2 < MOUSE_RADIUS * MOUSE_RADIUS) {
          const d = Math.max(Math.sqrt(d2), .001), s = 1 - d / MOUSE_RADIUS, nx = mx / d, ny = my / d;
          vx += (nx * s * MOUSE_PUSH + pvx * s * MOUSE_DRAG - ny * s * MOUSE_SPIN) * k;
          vy += (ny * s * MOUSE_PUSH + pvy * s * MOUSE_DRAG + nx * s * MOUSE_SPIN) * k;
        }
      }

      // the scrolling About board bulldozes grains upward
      if (boardActive && y > top + BOARD_TUCK) {       // grains stop BELOW the torn edge, so they slide under the paper instead of piling up against it
        y -= (y - (top + BOARD_TUCK)) * .65;
        if (boardV < 0) vy += boardV * .45;
        vx += (x - cx) * .0008; vy *= .45;
      }

      vx *= friction; vy *= friction;
      VX[i] = vx; VY[i] = vy; X[j] = x + vx * k; X[j + 1] = y + vy * k;
    }
    points.geometry.attributes.position.needsUpdate = true;
    renderer.render(scene, camera);
  }

  return { tick };
})();
