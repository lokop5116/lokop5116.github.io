'use strict';
/* ============================================================
   LOGO SAND: the platform's logo in the middle of the contact page, built from the same sand as the name on the home page,
   as a solid 3D shape that turns in place.
   The icon (js/contact-icons.js) is drawn to an offscreen canvas and sampled into grains. They are spread over a front face, a
   back face and the walls between them (the logo extruded to a thickness), simulated in 3D "model space" with the home page's sand
   physics (a spring to their place, a slow swirl, drifting noise, a random kick), then turned, put in perspective, shaded by depth
   and drawn far to near. The pointer gently pulls the grains near it towards itself, like a magnet (see MAGNET_PULL), and
   (optionally) pushes them away in the plane of the screen, whichever way the logo is facing (see POINTER_PUSHES).
   Each time a platform is dialled the sand is blown apart and re-forms as the new logo.
   The physics constants are shared with js/sand.js through js/sand-core.js (that one runs on the GPU with three.js, which this page does not load,
   so this is a small CPU + 2D-canvas version: one ImageData, written pixel by pixel).
   Needs js/utils.js, js/sand-core.js, js/contact-icons.js and the #logoSand canvas inside #center.
   ============================================================ */
const LogoSand = (() => {
  // --- tuning: the first group comes from js/sand-core.js, shared with js/sand.js ---
  const { SPRING, SWIRL, LOCAL_SWIRL, FRICTION, JITTER, MOUSE_PUSH, MOUSE_DRAG, MOUSE_SPIN, sin, cos } = SandCore;   // shared with the home page: js/sand-core.js
  const POINTER_PUSHES = false;            // the pointer pushing the sand around: switched off for now (set to true to bring it back)
  const MOUSE_RADIUS = 150;                // the push's reach, for a logo of REF px (it grows with the logo)
  // the magnetic pull: grains near the pointer lean towards it, and settle back on their own spring when it moves away
  const MAGNET_PULL = .45;                 // strength (0 = off): slight, the grains near the pointer lean a few percent of the logo's size towards it
  const MAGNET_RADIUS = 600;               // how far from the pointer grains are pulled, for a logo of REF px (grows with the logo)
  const MAGNET_CORE = .3;                  // the soft core, as a share of that reach: the pull fades out again inside it, so grains do not pile up under the pointer
  const CAN_HOVER = matchMedia('(hover: hover)').matches;   // only a pointer that hovers (a mouse) pulls, not a finger dragging
  // --- the 3D shape ---
  const DEPTH = .16;                       // thickness of the extruded logo, as a fraction of its size
  const REF = 260;                         // the logo size the grain values below were tuned at; bigger logos get proportionally coarser, larger grains so the grain count stays manageable
  const FACE_STEP = 3.1;                   // px between grains on the front and on the back face, at REF (together they are as dense as the old flat logo)
  const WALL_CHANCE = .18, WALL_LAYER = 4.5;   // the walls, at REF: a share of the edge pixels each get a column of grains, one every ~4.5 px of depth
  const SPIN = 1.1;                        // rad/s about the vertical axis: with LINGER (below) one turn takes about 6.9 s (measured); a still 3/4 view if the visitor asked for reduced motion
  const LINGER = .55;                      // 0 = constant speed; higher = slows down while a face looks at the viewer (so the logo can be read) and speeds through the edge-on part
  const TILT = 0, TILT_SWAY = 0;           // how far the camera looks down on the logo (0 = at eye level), and how much that rocks
  const FOCAL = 3.5;                       // camera distance as a multiple of the logo size: smaller = stronger perspective
  // --- the canvas and the grains ---
  const MAX_LOGO = 560, FILL = .96, PAD = 100;  // the logo's size (px) at most, the share of the free width / height it may fill (turning, it swings a little wider), and the room around it where scattered grains can fly
  const MIN_LOGO = 100;                    // smaller than this there is no room: nothing is drawn
  const MAX_RENDER_SCALE = LITE ? 1 : 1.5;   // the canvas is drawn at most this many pixels per CSS px: sand specks do not need retina sharpness, and 2x would cost about twice as much
  const CAP = 24000;                       // most grains ever
  const BURST = 7;                         // how hard the sand is blown apart when a new logo is chosen
  const FADE = 5;                          // grains added or dropped when the number changes fade at this rate (per second)

  const canvas = $('logoSand'), box = $('center'), g = canvas.getContext('2d');
  // per grain: model-space position (x, y, z: centred on the logo, z towards the viewer), velocity, target, tangent, wobble, look; and where it was drawn last
  const X = new Float32Array(CAP * 3), VX = new Float32Array(CAP), VY = new Float32Array(CAP), VZ = new Float32Array(CAP);
  const TX = new Float32Array(CAP), TY = new Float32Array(CAP), TZ = new Float32Array(CAP), TGX = new Float32Array(CAP), TGY = new Float32Array(CAP);
  const PH = new Float32Array(CAP), NS = new Float32Array(CAP), NO = new Float32Array(CAP), NA = new Float32Array(CAP);
  const SIZE = new Float32Array(CAP), SHADE = new Float32Array(CAP), LIFE = new Float32Array(CAP), ALIVE = new Uint8Array(CAP);
  const SX = new Float32Array(CAP), SY = new Float32Array(CAP), SZ = new Float32Array(CAP), SS = new Float32Array(CAP);   // where it is on screen (centred), how far in front, and its perspective scale; the pointer tests use the last frame's
  for (let i = 0; i < CAP; i++) {
    PH[i] = Math.random() * 6.2832; NS[i] = .001 + Math.random() * .003; NO[i] = Math.random() * 1e3; NA[i] = .03 + Math.random() * .06;
    SIZE[i] = .7 + Math.random() * 1.5;
    SHADE[i] = 165 + Math.random() * 70;                  // the home page's warm grey sand tone: see SAND_TONE in js/utils.js
  }

  let L = 0, side = 0, dpr = 1, focal = 1, image = null, buf32 = null;   // logo size, canvas size (CSS px), pixel ratio, camera distance (px), the pixels
  let scale = 1, mouseR = MOUSE_RADIUS, pullR = MAGNET_RADIUS;            // L / REF (and grainScale, a gentler power of it, below); the pointer's push and pull reach, which grow with the logo
  let grainScale = 1;
  let box0 = 0, box1 = 0, boxY0 = 0, boxY1 = 0;                          // the rows/columns drawn on last frame: only those are cleared and uploaded
  let canvasCentre = { x: 0, y: 0 };                                      // the canvas's centre on screen (cached: see measure()), for the pointer tests
  let live = 0, loop = 0, current = null, ticket = 0, frame = 0, angle = REDUCED_MOTION ? .55 : 0;   // grains in use, grains simulated, platform on show, newest request, how far it has turned

  /** Remembers where the canvas is on screen. Reading it every frame would force a layout each time; it only changes on resize and scroll. */
  function measure() {
    const rect = canvas.getBoundingClientRect();
    canvasCentre = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }
  addEventListener('scroll', measure, { passive: true });
  addEventListener('resize', measure);

  /** Size the canvas to the free space; (re)sample the platform on show if the size changed. */
  function layout() {
    const free = box.getBoundingClientRect(), fit = Math.min(free.width, free.height) * FILL;
    const size = fit < MIN_LOGO ? 0 : Math.floor(Math.min(fit, MAX_LOGO));
    if (size === L) return;
    L = size; scale = L / REF; mouseR = MOUSE_RADIUS * scale; pullR = MAGNET_RADIUS * scale;
    grainScale = scale ** .7 * (LITE ? 1.25 : 1);       // coarser grains on weak devices: about a third fewer of them
    if (!L) { canvas.width = canvas.height = 0; image = buf32 = null; return; }
    side = L + 2 * PAD; dpr = Math.min(devicePixelRatio || 1, MAX_RENDER_SCALE); focal = FOCAL * L;
    canvas.width = canvas.height = Math.round(side * dpr);
    canvas.style.width = canvas.style.height = side + 'px';
    image = new ImageData(canvas.width, canvas.height); buf32 = new Uint32Array(image.data.buffer);
    box0 = 0; box1 = canvas.width; boxY0 = 0; boxY1 = canvas.height;      // the first frame clears and uploads everything
    measure();
    if (current) show(current, false);
  }

  /** The icon as an SVG image string, white on transparent. */
  function iconSvg(platform) {
    const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const inner = CONTACT_ICONS[platform.icon]
      || `<text x="12" y="12" text-anchor="middle" dominant-baseline="central" font-size="13" font-weight="700" font-family="Arial,Helvetica,sans-serif">${esc(platform.name.slice(0, 2))}</text>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${L}" height="${L}" fill="#fff" color="#fff">${inner}</svg>`;
  }

  /** Draw the icon offscreen and return grain positions for the faces and the walls (all in 0..L, flat): { front, back, walls }. */
  function sample(platform) {
    return new Promise(resolve => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas'); c.width = c.height = L;
        const cx = c.getContext('2d', { willReadFrequently: true });
        cx.drawImage(img, 0, 0, L, L);
        const data = cx.getImageData(0, 0, L, L).data;
        const solid = (x, y) => x >= 0 && y >= 0 && x < L && y < L && data[(y * L + x) * 4 + 3] > 100;
        const step = FACE_STEP * grainScale, jit = .6 * grainScale;
        const face = shift => {                              // the two faces use grids shifted against each other, so they do not hide each other from the front
          const pts = [];
          for (let y = shift; y < L; y += step)
            for (let x = shift; x < L; x += step)
              if (solid(Math.floor(x), Math.floor(y))) pts.push(x + rand(-jit, jit), y + rand(-jit, jit));
          return pts;
        };
        const walls = [];                                    // edge pixels: solid ones with an empty neighbour (the border of the picture counts as empty)
        for (let y = 0; y < L; y++)
          for (let x = 0; x < L; x++)
            if (solid(x, y) && !(solid(x - 1, y) && solid(x + 1, y) && solid(x, y - 1) && solid(x, y + 1)) && Math.random() < WALL_CHANCE / scale)
              walls.push(x + rand(-.5, .5), y + rand(-.5, .5));
        resolve({ front: face(0), back: face(step / 2), walls });
      };
      img.onerror = () => resolve({ front: [], back: [], walls: [] });
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(iconSvg(platform));
    });
  }

  /** Show a platform's logo: sample it, send the sand to the new places. blast = false when only the size changed. */
  function show(platform, blast = true) {
    current = platform;
    if (!L) return;
    const mine = ++ticket;
    sample(platform).then(({ front, back, walls }) => {
      if (mine !== ticket) return;                          // a newer request has taken over
      const half = L * DEPTH / 2, mid = L / 2, layers = clamp(Math.round(L * DEPTH / (WALL_LAYER * grainScale)), 3, 12), pts = [];   // pts: flat x, y, z in model space
      for (let i = 0; i < front.length; i += 2) pts.push(front[i] - mid, front[i + 1] - mid, half);
      for (let i = 0; i < back.length; i += 2) pts.push(back[i] - mid, back[i + 1] - mid, -half);
      for (let i = 0; i < walls.length; i += 2)
        for (let k = 0; k < layers; k++) pts.push(walls[i] - mid, walls[i + 1] - mid, -half + (k + Math.random()) / layers * 2 * half);
      const total = pts.length / 3, order = Array.from({ length: total }, (_, i) => i);
      for (let i = total - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }   // shuffle: grains travel to random places of the new shape (and, if there are too many, a random share is dropped)
      const n = Math.min(CAP, total), first = !live;
      for (let i = 0; i < n; i++) {
        const p = order[i] * 3, tx = pts[p], ty = pts[p + 1], tz = pts[p + 2], d = Math.hypot(tx, ty), swirl = (.7 + Math.random() * .6) * SWIRL;
        TX[i] = tx; TY[i] = ty; TZ[i] = tz;
        TGX[i] = d > 1 ? -ty / d * swirl : 0; TGY[i] = d > 1 ? tx / d * swirl : 0;   // tangent force (in the plane of the logo), precomputed
        if (i >= live || REDUCED_MOTION) {                  // a new grain: starts out as a speck of dust somewhere nearby (or in place, if motion is reduced)
          const a = Math.random() * 6.2832, b = Math.random() * 3.1416, r = REDUCED_MOTION ? 0 : (40 + Math.random() * 90) * scale;
          X[3 * i] = tx + Math.cos(a) * Math.sin(b) * r; X[3 * i + 1] = ty + Math.sin(a) * Math.sin(b) * r; X[3 * i + 2] = tz + Math.cos(b) * r;
          VX[i] = VY[i] = VZ[i] = 0;
          LIFE[i] = REDUCED_MOTION ? 1 : (first ? 0 : LIFE[i]);
        }
        if (blast && !REDUCED_MOTION) {                     // blown apart in all directions
          const a = Math.random() * 6.2832, b = Math.acos(Math.random() * 2 - 1), s = BURST * scale * (.3 + Math.random() * .9);
          VX[i] += Math.cos(a) * Math.sin(b) * s; VY[i] += Math.sin(a) * Math.sin(b) * s; VZ[i] += Math.cos(b) * s;
        }
        if (REDUCED_MOTION) { X[3 * i] = tx; X[3 * i + 1] = ty; X[3 * i + 2] = tz; }
        ALIVE[i] = 1;
      }
      for (let i = n; i < live; i++) { ALIVE[i] = 0; if (REDUCED_MOTION) LIFE[i] = 0; }   // grains the new logo doesn't need fade away
      loop = Math.max(loop, n, live); live = n;
    });
  }

  /** Advance the sand by dt seconds and draw it. */
  function tick(now, dt) {
    if (!buf32 || !loop) return;
    dt = Math.min(dt, .05);
    const k = dt * 60, friction = Math.pow(FRICTION, k), phase = now * .0015, fade = 1 - Math.exp(-dt * FADE);
    const jitterA = frame * 7, jitterB = frame * 11 + 5, jitterC = frame * 17 + 3; frame++;

    // the camera: turn about the vertical axis (angle), lean back a little (tilt)
    if (!REDUCED_MOTION) angle += SPIN * dt * (1 - LINGER + 2 * LINGER * Math.sin(angle) ** 2);   // the multiplier averages 1 over a turn
    const tilt = TILT + (REDUCED_MOTION ? 0 : TILT_SWAY * Math.sin(now * .0004));
    const cY = Math.cos(angle), sY = Math.sin(angle), cX = Math.cos(tilt), sX = Math.sin(tilt);
    const reach = L * .62, middle = side / 2;                  // reach: how far in front of / behind the centre a grain can be (for the depth shading)

    // the pointer, relative to the canvas centre; the pull only works while it is over or near the logo (so grains are not even looked at when it is elsewhere)
    let px = 0, py = 0, pushes = false, pulls = false;
    if (pointer.on) {
      px = pointer.x - canvasCentre.x; py = pointer.y - canvasCentre.y;
      pushes = POINTER_PUSHES;
      pulls = MAGNET_PULL > 0 && CAN_HOVER && !REDUCED_MOTION && Math.abs(px) < middle + pullR && Math.abs(py) < middle + pullR;
    }
    const pullR2 = pullR * pullR, pull = MAGNET_PULL * scale;
    const W = canvas.width, H = canvas.height;
    buf32.fill(0, boxY0 * W, boxY1 * W);                   // clear only the rows that were drawn on last frame

    for (let i = 0; i < loop; i++) {
      LIFE[i] += (ALIVE[i] - LIFE[i]) * fade;
      const j = i * 3;
      let x = X[j], y = X[j + 1], z = X[j + 2], vx = VX[i], vy = VY[i], vz = VZ[i];
      const a = phase + PH[i], n = now * NS[i] + NO[i], amp = NA[i];

      // spring home + swirl + drifting noise + random kick (in model space: the logo's own frame)
      vx += ((TX[i] - x) * SPRING + TGX[i] + cos(a) * LOCAL_SWIRL + sin(n) * amp + JITTER[(i * 13 + jitterA) & 8191]) * k;
      vy += ((TY[i] - y) * SPRING + TGY[i] + sin(a) * LOCAL_SWIRL + cos(n * 1.37) * amp + JITTER[(i * 29 + jitterB) & 8191]) * k;
      vz += ((TZ[i] - z) * SPRING + sin(n * .83 + a) * amp * .6 + JITTER[(i * 19 + jitterC) & 8191]) * k;

      // pointer: the push and the pull act in the plane of the screen (on where the grain was last drawn); the force is turned back into model space
      if (pushes || pulls) {
        const mx = SX[i] - px, my = SY[i] - py, d2 = mx * mx + my * my;
        let fx = 0, fy = 0;
        if (pushes && d2 < mouseR * mouseR) {
          const d = Math.max(Math.sqrt(d2), .001), s = 1 - d / mouseR, nx = mx / d, ny = my / d;
          fx += (nx * s * MOUSE_PUSH + pointer.vx * s * MOUSE_DRAG - ny * s * MOUSE_SPIN) * k;
          fy += (ny * s * MOUSE_PUSH + pointer.vy * s * MOUSE_DRAG + nx * s * MOUSE_SPIN) * k;
        }
        if (pulls && d2 < pullR2) {
          const d = Math.max(Math.sqrt(d2), .001), t = d / pullR, core = Math.min(1, t / MAGNET_CORE);
          const s = (1 - t) * core * core * (3 - 2 * core) * pull * k / d;   // fades out towards the edge of the reach and (smoothstep) inside the core; / d turns (mx, my) into a direction
          fx -= mx * s; fy -= my * s;                                        // towards the pointer
        }
        if (fx || fy) { vx += fx * cY + fy * sX * sY; vy += fy * cX; vz += fx * sY - fy * sX * cY; }   // the screen-plane force (fx, fy, 0) turned back by the camera
      }
      vx *= friction; vy *= friction; vz *= friction;
      VX[i] = vx; VY[i] = vy; VZ[i] = vz;
      x += vx * k; y += vy * k; z += vz * k; X[j] = x; X[j + 1] = y; X[j + 2] = z;

      // camera: turn, lean, perspective
      const x1 = x * cY + z * sY, z1 = z * cY - x * sY, y2 = y * cX - z1 * sX, z2 = y * sX + z1 * cX;
      const sc = focal / (focal - z2);
      SX[i] = x1 * sc; SY[i] = y2 * sc; SZ[i] = z2; SS[i] = sc;
    }

    // draw: small squares, farther ones smaller and darker; three passes (far, middle, near) so nearer grains cover farther ones
    let x0 = W, x1p = 0, y0 = H, y1p = 0;
    for (let pass = 0; pass < 3; pass++) {
      const lo = pass === 0 ? -1e9 : (pass === 1 ? -reach / 3 : reach / 3), hi = pass === 0 ? -reach / 3 : (pass === 1 ? reach / 3 : 1e9);
      for (let i = 0; i < loop; i++) {
        const z2 = SZ[i];
        if (z2 < lo || z2 >= hi || LIFE[i] < .03) continue;
        const d = Math.max(1, (SIZE[i] * grainScale * LIFE[i] * SS[i] * dpr + .5) | 0), ix = ((SX[i] + middle) * dpr + .5) | 0, iy = ((SY[i] + middle) * dpr + .5) | 0;
        if (ix < 0 || iy < 0 || ix + d > W || iy + d > H) continue;
        const t = (z2 + reach) / (2 * reach), v = SHADE[i] * (.6 + .4 * (t < 0 ? 0 : t > 1 ? 1 : t));
        const c = (255 << 24) | ((v - SAND_TONE.b) << 16) | ((v - SAND_TONE.g) << 8) | v;   // packed as 0xAABBGGRR: that is RGBA in memory on little-endian machines, which is every browser device in use
        for (let yy = 0; yy < d; yy++) { const o = (iy + yy) * W + ix; for (let xx = 0; xx < d; xx++) buf32[o + xx] = c; }
        if (ix < x0) x0 = ix; if (ix + d > x1p) x1p = ix + d; if (iy < y0) y0 = iy; if (iy + d > y1p) y1p = iy + d;
      }
    }
    while (loop > live && LIFE[loop - 1] < .03) loop--;     // dropped grains that have finished fading need no more work
    // upload only what changed: everything drawn now or on last frame
    const ux0 = Math.min(x0, box0), ux1 = Math.max(x1p, box1), uy0 = Math.min(y0, boxY0), uy1 = Math.max(y1p, boxY1);
    if (ux1 > ux0 && uy1 > uy0) g.putImageData(image, 0, 0, ux0, uy0, ux1 - ux0, uy1 - uy0);
    box0 = x0; box1 = x1p; boxY0 = y0 < y1p ? y0 : 0; boxY1 = y0 < y1p ? y1p : 0;
  }

  new ResizeObserver(layout).observe(box);
  layout();
  return { show, tick };
})();
