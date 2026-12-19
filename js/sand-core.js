'use strict';
/* ============================================================
   SAND CORE: the physics constants and lookup tables shared by the hero name (js/sand.js) and the logo on the contact page
   (js/logo-sand.js), so the two behave alike. Change a value here and both change. Needs js/utils.js (MOTION).
   ============================================================ */
const SandCore = (() => {
  const JITTER_AMP = .6 * MOTION;                      // size of the random per-frame kick each grain gets (higher = more shimmer)
  // fast sin/cos lookup (grain wobble doesn't need exact trig)
  const TAB = Float32Array.from({ length: 4096 }, (_, i) => Math.sin(i / 4096 * Math.PI * 2));
  return {
    SPRING: .018,                                      // pull back to the home position
    SWIRL: .035,                                       // global rotation about the centre
    LOCAL_SWIRL: .018,                                 // small per-grain circular drift
    FRICTION: .82,                                     // velocity retained per 60fps frame
    JITTER_AMP,
    MOUSE_PUSH: 3.5,                                   // pointer push strength (the reach differs per effect: it scales with the size of what is pushed)
    MOUSE_DRAG: .035,                                  // how much of the pointer's own speed it passes on to nearby grains
    MOUSE_SPIN: 1.5,                                   // the sideways swirl around the pointer
    JITTER: Float32Array.from({ length: 8192 }, () => (Math.random() - .5) * JITTER_AMP),   // pre-rolled random kicks
    sin: a => TAB[(a * 651.8986) & 4095],              // 651.8986 = 4096 / 2π
    cos: a => TAB[(a * 651.8986 + 1024) & 4095]
  };
})();
