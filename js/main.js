'use strict';
/* ============================================================
   Single animation loop for all effects. To add an effect, give it a tick(now, dt) and list it here.
   ============================================================ */
{
  const EFFECTS = [Sand, Nav, Skull];
  startLoop((now, dt) => {
    pointer.decay(dt);
    for (const fx of EFFECTS) fx.tick(now, dt);
  }, .05, LITE ? 28 : 15);                             // frame gap in ms: ≈30 fps on weak devices, ≈60 fps otherwise (even on 120 Hz screens)
}
