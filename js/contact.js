'use strict';
/* ============================================================
   CONTACT: half a rotary dial pokes out of the left edge; each hole is a platform from js/config.js, with its logo on it
   (js/contact-icons.js). The logos sit on the finger plate, so they turn with it.
   Grab a hole and drag it up to the finger stop, like dialling a number: the platform's details slide in from the right edge
   on a scrap of torn paper, its logo is built from sand in the middle of the page (js/logo-sand.js), and the dial spins back by itself, with the sounds of a real dial
   (js/contact-sound.js). Tapping a hole (or Enter / Space on it) dials it automatically, slowly.
   While the dial is turned out it clicks into position as each hole's place passes the stop: a firm click, and a slight "stick"
   at each position before it lets go.
   ============================================================ */
{
  // ---- tuning. Angles: degrees clockwise from 12 o'clock. Lengths: SVG units, where 100 = the dial's radius ----
  const STOP = 25;                       // where the finger stop sits; a hole has to be turned up to here
  const FIRST_HOLE = 58, SPAN = 270, MAX_STEP = 30;   // where the holes rest: the first one here, the rest spread over SPAN° (at most MAX_STEP° apart), like a real dial's ten holes over ~270°, with the finger stop in the gap before the first
  const HOLE_RING = 66;                  // distance of the hole centres from the dial centre
  const PLATE_R = 86;                    // radius of the finger plate
  const LOGO_SIZE = 1.3;                 // logo width as a fraction of the hole's radius (1.3 → about 65% of the hole's width)
  const RETURN_SPEED = 170;              // °/s: the dial spins home at one steady speed, like a real governor
  const AUTO_SPEED = 130, AUTO_HOLD = .25;   // when a hole is tapped: average °/s (it eases in and out) and the pause (s) at the stop
  const TAP_SLOP = 4;                    // °: a press that turns the dial less than this counts as a tap
  const SETTLE_AMP = 1.6, SETTLE_DECAY = 11, SETTLE_SPIN = 50;   // the little bounce when the dial arrives home: size (°), fade, speed (rad/s)
  const TICK_DEG = 10;                   // sound: a governor tick every 10° while spinning home
  const SNAP = 5, SNAP_FLAT = 2;         // the notch at each hole's position: the dial holds still within ±SNAP_FLAT° and is pulled in from ±SNAP°

  const platforms = SITE.contact.platforms;
  const RAD = Math.PI / 180;
  const NS = 'http://www.w3.org/2000/svg';
  const svgEl = (tag, attrs, parent) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    parent?.append(e);
    return e;
  };
  const at = (deg, radius) => [radius * Math.sin(deg * RAD), -radius * Math.cos(deg * RAD)];   // point on the dial
  const f = v => +v.toFixed(2);
  const circlePath = (cx, cy, r) => `M${f(cx + r)} ${f(cy)}A${r} ${r} 0 1 0 ${f(cx - r)} ${f(cy)}A${r} ${r} 0 1 0 ${f(cx + r)} ${f(cy)}Z`;
  /** Draws a platform's logo (a 24 × 24 icon from contact-icons.js) into an SVG element; no icon given: its first letters. */
  const drawIcon = (parent, platform) => {
    if (CONTACT_ICONS[platform.icon]) parent.innerHTML = CONTACT_ICONS[platform.icon];     // our own markup
    else svgEl('text', { x: 12, y: 12, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': 13, 'font-weight': 700 }, parent).textContent = platform.name.slice(0, 2);
  };

  const pageTitle = `${SITE.contact.title} · ${SITE.title}`;                // keep in line with tools/sync-meta.js
  applyMeta(pageTitle, fmt(SITE.contact.description, { name: SITE.name }));
  $('pageTitle').textContent = pageTitle;
  fillNav({ home: 'index.html' });
  $('stagePrompt').textContent = SITE.contact.prompt;
  const hint = $('dialHint'), setHint = text => { hint.textContent = text; };
  setHint(SITE.contact.hint);

  // ---- build the dial ----
  const dial = $('dial'), finger = $('finger');
  dial.setAttribute('aria-label', SITE.contact.labels.dial);
  const n = platforms.length, total = Math.max(SITE.contact.holes || 10, n);   // platforms fill the first holes; the other holes stay empty
  const step = total > 1 ? Math.min(MAX_STEP, SPAN / (total - 1)) : 0;
  const restAngle = i => FIRST_HOLE + i * step;
  const holeR = total > 1 ? clamp(2 * HOLE_RING * Math.sin(step / 2 * RAD) * .4, 5, 10.5) : 10.5;   // smaller holes when there are many
  const maxTurn = i => restAngle(i) - STOP;                  // how far hole i has to be turned to reach the stop
  const detents = platforms.map((_, i) => maxTurn(i));       // the turn at which each hole's position sits at the stop: these are where it clicks
  /** The drawn angle for a real angle: flat around each detent (the dial "sticks" in the notch), rejoining the real angle smoothly at ±SNAP. */
  const notch = angle => {
    let best = detents[0], dist = Infinity;
    for (const d of detents) if (Math.abs(angle - d) < dist) { dist = Math.abs(angle - d); best = d; }
    if (dist >= SNAP) return angle;
    const u = Math.max(0, (dist - SNAP_FLAT) / (SNAP - SNAP_FLAT));
    return best + Math.sign(angle - best) * SNAP * (2.4 * u * u - 1.4 * u * u * u);   // slope 0 at the notch, 1 at ±SNAP: no jump anywhere
  };

  const holePos = Array.from({ length: total }, (_, i) => at(restAngle(i), HOLE_RING));   // where every hole rests, empty ones too
  const holeEls = Array.from({ length: total }, (_, i) => {
    const [x, y] = holePos[i], p = platforms[i];
    const hole = svgEl('g', p ? { class: 'hole', tabindex: 0, role: 'button', 'aria-label': fmt(SITE.contact.labels.hole, { name: p.name }), 'data-i': i } : { class: 'hole empty' }, $('holes'));
    if (p) svgEl('circle', { class: 'hit', cx: f(x), cy: f(y), r: f(holeR * 1.2) }, hole);
    svgEl('circle', { class: 'bevel-out', cx: f(x), cy: f(y), r: f(holeR + 1.3) }, hole);    // the chamfered edge of the hole through the cover
    // the logo, on the plate under the cover: a 24 × 24 icon scaled to fill ~65% of the hole, centred on it
    if (p) drawIcon(svgEl('g', { class: 'logo', transform: `translate(${f(x)} ${f(y)}) scale(${f(holeR * LOGO_SIZE / 24)}) translate(-12 -12)` }, hole), p);
    svgEl('circle', { class: 'hole-shade', cx: f(x), cy: f(y), r: f(holeR) }, hole);         // the hole's wall shades the logo's edge, so it looks recessed
    svgEl('circle', { class: 'bevel-in', cx: f(x), cy: f(y), r: f(holeR - .4) }, hole);
    svgEl('circle', { class: 'rim', cx: f(x), cy: f(y), r: f(holeR) }, hole);
    return { hole, x, y };
  });
  // the cover is one path with a hole punched out for each hole (even-odd fill); its speckle layer has the same outline
  const coverPath = circlePath(0, 0, PLATE_R) + holePos.map(([x, y]) => circlePath(x, y, holeR)).join('');
  $('plate').setAttribute('d', coverPath); $('plateGrit').setAttribute('d', coverPath);

  // surface texture, made once: a tile of fine light flecks and dark pits (sand-blasted metal / bakelite), and a few scratches
  {
    const tile = document.createElement('canvas'); tile.width = tile.height = 128;
    const tg = tile.getContext('2d'), px = tg.createImageData(128, 128);
    for (let i = 0; i < 128 * 128; i++) {
      const v = Math.random(), o = i * 4;
      if (v > .93) { px.data[o] = 236; px.data[o + 1] = 228; px.data[o + 2] = 210; px.data[o + 3] = (v - .93) / .07 * 75; }     // a light fleck
      else if (v < .07) { px.data[o + 3] = (.07 - v) / .07 * 120; }                                                          // a dark pit (black, RGB stays 0)
    }
    tg.putImageData(px, 0, 0);
    $('gritImg').setAttribute('href', tile.toDataURL());
    const scratches = (group, count, rMin, rMax, alphaMax) => {                     // thin arcs, a few degrees long, in the sand tone
      for (let k = 0; k < count; k++) {
        const r = rMin + Math.random() * (rMax - rMin), a = Math.random() * 360, span = 6 + Math.random() * 26;
        const [x1, y1] = at(a, r), [x2, y2] = at(a + span, r + (Math.random() - .5) * 2);
        svgEl('path', { d: `M${f(x1)} ${f(y1)}A${f(r)} ${f(r)} 0 0 1 ${f(x2)} ${f(y2)}`, fill: 'none', stroke: '#e4dcc8', 'stroke-opacity': f(.04 + Math.random() * alphaMax), 'stroke-width': f(.25 + Math.random() * .25), 'stroke-linecap': 'round' }, group);
      }
    };
    scratches($('scratches'), 10, 38, 82, .1);                                     // on the cover (they turn with it)
    scratches($('housingScratches'), 8, 93, 106, .08);                             // on the housing (fixed)
  }
  // the scale around the plate's edge: a tick every 5°, longer every 30°
  $('ticks').setAttribute('d', Array.from({ length: 72 }, (_, k) => {
    const [x1, y1] = at(k * 5, 87.8), [x2, y2] = at(k * 5, k % 6 === 0 ? 91 : 89.6);
    return `M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}`;
  }).join(''));
  const [tx, ty] = at(STOP, HOLE_RING);
  Object.assign($('target').style, {                   // dashed ring where a hole has to land, placed in % of the dial's size (220 units)
    left: f(50 + tx / 2.2) + '%', top: f(50 + ty / 2.2) + '%', width: f(holeR * 2.3 / 2.2) + '%', height: f(holeR * 2.3 / 2.2) + '%'
  });
  $('stopArm').setAttribute('transform', `rotate(${STOP})`);

  // ---- state ----
  let r = 0;                 // how far the dial is turned (°, counter-clockwise, so holes move up towards the stop)
  let shown = 0;             // what is drawn (r plus the little bounce)
  let drag = null;           // { i, id, phi0, r0, max, moved, engaged }
  let auto = null;           // { i, max, hold }  (tap / keyboard dialling)
  let settleT = Infinity;    // seconds since the dial arrived home (drives the bounce)
  let wasAtStop = false;
  let soundR = 0;            // the angle the sound last followed (a drag moves r between frames, so the loop cannot compare with its own start)
  let notchK = 0;            // 0..1: how much of the notch effect is applied (fades out when the dial is let go, so nothing jumps)

  const angleOf = e => {     // pointer angle around the dial centre, clockwise from 12 o'clock
    const b = dial.getBoundingClientRect();
    return Math.atan2(e.clientX - (b.left + b.width / 2), -(e.clientY - (b.top + b.height / 2))) / RAD;
  };
  const replay = (el, cls) => { el.classList.remove(cls); void el.getBoundingClientRect(); el.classList.add(cls); };   // restart a CSS animation

  function select(i) {
    const p = platforms[i];
    holeEls.forEach((h, j) => h.hole.classList.toggle('is-active', j === i));   // (only holes with a platform can match)
    $('detailEyebrow').textContent = p.label || '';
    $('detailName').textContent = p.name;
    $('detailHandle').textContent = p.handle || '';
    $('detailNote').textContent = p.note || '';
    setLink($('detailLink'), p.href, p.cta || fmt(SITE.contact.labels.open, { name: p.name }));
    tearInto($('detailPaper'), $('detailRim'), { bottomTorn: true, leftTorn: true });   // a freshly torn scrap each time, torn on every side that shows
    LogoSand.show(p);                                                   // the logo in the middle of the page, made of sand
    $('stagePrompt').hidden = true;
    const card = $('detail'); card.hidden = false; replay(card, 'slip');
  }

  function autoDial(i) {
    if (drag || r > TAP_SLOP) return;                   // (a tap may have turned the dial a little: it carries on from there)
    if (REDUCED_MOTION) { select(i); return; }
    auto = { i, max: maxTurn(i), hold: AUTO_HOLD };
  }

  // ---- pointer: drag a hole ----
  dial.addEventListener('pointerdown', e => {
    DialSound.unlock();                                   // browsers only allow sound after a click or key press
    const hole = e.target.closest('.hole');
    if (!hole || r > .5 || e.button > 0) return;         // holes only, and not while the dial is still spinning back
    const i = +hole.dataset.i;
    auto = null; settleT = Infinity;
    drag = { i, id: e.pointerId, phi0: angleOf(e), r0: r, max: maxTurn(i), moved: 0, engaged: false };
    dial.setPointerCapture(e.pointerId);
    dial.classList.add('is-dragging');
  });
  dial.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    let d = drag.phi0 - angleOf(e);                       // turning up = counter-clockwise = positive
    d -= 360 * Math.round(d / 360);                       // shortest way round
    drag.moved = Math.max(drag.moved, Math.abs(d));
    r = clamp(drag.r0 + d, 0, drag.max);                  // the dial cannot go back past rest or on past the stop
    if (r >= drag.max - .01 && !drag.engaged) {              // checked here too, so a quick flick is not missed, and the ding has no frame of delay
      drag.engaged = true; select(drag.i); DialSound.ding(); wasAtStop = true;
    }
  });
  const release = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const { i, moved } = drag;
    drag = null;
    dial.classList.remove('is-dragging');
    if (e.type === 'pointerup') DialSound.unlock();       // on touch screens only the *release* counts as a gesture that may start sound (iOS Safari), not the press
    if (e.type === 'pointerup' && moved < TAP_SLOP) autoDial(i);
    else if (REDUCED_MOTION) r = 0;
  };
  dial.addEventListener('pointerup', release);
  dial.addEventListener('pointercancel', release);

  // ---- keyboard + captions ----
  dial.addEventListener('keydown', e => {
    const hole = e.target.closest('.hole');
    if (hole && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); DialSound.unlock(); autoDial(+hole.dataset.i); }
  });
  const caption = e => { const h = e.target.closest?.('.hole'); setHint(h ? platforms[+h.dataset.i].name : SITE.contact.hint); };
  dial.addEventListener('pointerover', caption);
  dial.addEventListener('pointerout', () => setHint(SITE.contact.hint));
  dial.addEventListener('focusin', caption);
  dial.addEventListener('focusout', () => setHint(SITE.contact.hint));

  // ---- sound on / off ----
  const soundBtn = $('soundToggle');
  const paintSound = () => {
    soundBtn.setAttribute('aria-pressed', DialSound.enabled);
    soundBtn.classList.toggle('is-off', !DialSound.enabled);
    soundBtn.querySelector('span').textContent = DialSound.enabled ? SITE.contact.labels.soundOn : SITE.contact.labels.soundOff;
  };
  soundBtn.addEventListener('click', () => {
    DialSound.set(!DialSound.enabled);
    if (DialSound.enabled) Promise.resolve(DialSound.unlock()).then(() => DialSound.tick());   // a tick to show it works (once the audio has actually started)
    paintSound();
  });
  paintSound();

  // ---- sound follows the dial: count the degrees it has turned since the last frame ----
  const crossings = (a, b, size) => Math.min(4, Math.abs(Math.floor(b / size) - Math.floor(a / size)));
  function playMotion() {
    const prev = soundR; soundR = r;
    const manual = drag || auto;                                        // turned by a finger (or a tap) rather than by the governor
    if (r !== prev) {
      if (!manual && r < prev) {                                        // the governor spinning home: a tick every few degrees
        for (let k = crossings(prev, r, TICK_DEG); k > 0; k--) DialSound.tick(k * .008);
      } else {                                                          // a firm click each time a hole's position passes the stop, either way
        const lo = Math.min(prev, r), hi = Math.max(prev, r), end = manual ? manual.max : Infinity;
        let k = 0;
        for (const d of detents) {
          const arriving = r > prev && d >= end - .01;                  // arriving at the stop itself is the ding's job, not a click
          if (d > lo && d <= hi && !arriving) DialSound.detent(k++ * .008);   // several in one frame: spread them a little
        }
      }
    }
    DialSound.whirr(!manual && r > 0, RETURN_SPEED);
  }

  // ---- animation loop (also drives the top bar's hover effect) ----
  // dt is real time capped at .3 s, so the dial keeps its speed even on a slow frame; only tab-switch gaps are clamped
  startLoop((now, dt) => {
    let arrivedHome = false;

    if (auto) {                                                         // dial a hole all the way up, pause, let go
      if (r < auto.max) {
        const k = .45 + .8 * Math.sin(Math.PI * r / auto.max);          // eases in and out, like a finger
        r = Math.min(auto.max, r + AUTO_SPEED * k * dt);
        if (r >= auto.max) select(auto.i);
      } else if ((auto.hold -= dt) <= 0) auto = null;
    } else if (!drag && r > 0) {
      r = Math.max(0, r - RETURN_SPEED * dt);                           // spins home at a steady speed
      if (r === 0) { settleT = 0; arrivedHome = true; }
    }
    playMotion();
    if (arrivedHome) DialSound.clunk();                                 // after the last ticks, not before them

    settleT += dt;                                                      // the little bounce when it arrives
    const bounce = settleT < .6 ? -SETTLE_AMP * Math.exp(-SETTLE_DECAY * settleT) * Math.sin(SETTLE_SPIN * settleT) : 0;
    notchK += ((drag || auto ? 1 : 0) - notchK) * (1 - Math.exp(-dt * 25));      // the notches only act while the dial is turned by hand or by a tap
    const visual = r + notchK * (notch(r) - r) + bounce;
    if (visual !== shown) { finger.style.transform = `rotate(${f(-visual)}deg)`; shown = visual; }

    const t = drag ?? auto, atStop = !!t && r >= t.max - .01;
    dial.classList.toggle('at-stop', atStop);
    if (atStop && !wasAtStop) DialSound.ding();                         // the hole lands on the stop
    wasAtStop = atStop;

    pointer.decay(dt);                                                  // the pointer's "last move" speed fades once the mouse stops
    LogoSand.tick(now, dt);
    Nav.tick(now);
  }, .3);
}
