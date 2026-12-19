'use strict';
/* ============================================================
   CONTACT SOUND: the dial's sounds, all synthesised with the Web Audio API (no audio files to download).
     detent   a firm click each time a hole's position passes the stop while the dial is turned out (the pawl seating in a notch)
     ding     a clear metallic ding: the hole landing on the finger stop
     whirr    the governor spinning the dial home: a steady whirring...
     tick     ...with a tick for every few degrees
     clunk    the dial arriving home
   createDialSound() builds the sounds on any audio context (so they can also be rendered offline); DialSound manages
   the real one: it is created on the first click / key press (browsers refuse to play sound before that), can be muted,
   and remembers the choice. Needs SITE.contact (js/config.js). The audio context is put to sleep after a few idle seconds (battery) and woken by the next press.
   ============================================================ */
function createDialSound(ctx, out) {
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);    // one second of white noise, shared by every sound
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  const jitter = amount => 1 + (Math.random() * 2 - 1) * amount;        // no two clicks sound exactly alike

  /** A short burst of filtered noise: the building block of every click. */
  const burst = (t, { freq, q = 1, gain, dur, type = 'bandpass' }) => {
    const src = ctx.createBufferSource(); src.buffer = noise;
    const filter = ctx.createBiquadFilter(); filter.type = type; filter.frequency.value = freq; filter.Q.value = q;
    const amp = ctx.createGain(); amp.gain.setValueAtTime(gain, t); amp.gain.exponentialRampToValueAtTime(.0001, t + dur);
    src.connect(filter).connect(amp).connect(out);
    src.start(t, Math.random() * .5); src.stop(t + dur + .02);
  };
  /** A short pitched knock whose pitch falls: the body of a click or a thud. */
  const thump = (t, { from, to, gain, dur }) => {
    const osc = ctx.createOscillator(); osc.frequency.setValueAtTime(from, t); osc.frequency.exponentialRampToValueAtTime(to, t + dur);
    const amp = ctx.createGain(); amp.gain.setValueAtTime(gain, t); amp.gain.exponentialRampToValueAtTime(.0001, t + dur);
    osc.connect(amp).connect(out); osc.start(t); osc.stop(t + dur + .02);
  };

  /** One partial of a struck piece of metal: a pure tone that starts at once and fades away. */
  const partial = (t, { freq, gain, dur }) => {
    const osc = ctx.createOscillator(); osc.frequency.value = freq;
    const amp = ctx.createGain(); amp.gain.setValueAtTime(gain, t); amp.gain.exponentialRampToValueAtTime(.0001, t + dur);
    osc.connect(amp).connect(out); osc.start(t); osc.stop(t + dur + .02);
  };

  // the governor's whirr runs all the time but is silent until switched on: noise → band-pass → amplitude wobbling like spinning weights
  const whirrSrc = ctx.createBufferSource(); whirrSrc.buffer = noise; whirrSrc.loop = true;
  const whirrFilter = ctx.createBiquadFilter(); whirrFilter.type = 'bandpass'; whirrFilter.Q.value = 2.5; whirrFilter.frequency.value = 900;
  const whirrAmp = ctx.createGain(); whirrAmp.gain.value = 0;
  const wobble = ctx.createOscillator(); wobble.frequency.value = 50;
  const wobbleDepth = ctx.createGain(); wobbleDepth.gain.value = 0;
  whirrSrc.connect(whirrFilter).connect(whirrAmp).connect(out);
  wobble.connect(wobbleDepth).connect(whirrAmp.gain);
  whirrSrc.start(); wobble.start();

  return {
    detent: (t = ctx.currentTime) => {
      burst(t, { freq: 3600 * jitter(.08), q: 3, gain: .36, dur: .009 });             // the pawl's sharp click...
      burst(t + .011, { freq: 2300 * jitter(.08), q: 2.5, gain: .18, dur: .008 });    // ...and the clack as it seats in the notch
      thump(t, { from: 560 * jitter(.06), to: 280, gain: .22, dur: .032 });
    },
    tick: (t = ctx.currentTime) => {
      burst(t, { freq: 1600 * jitter(.1), q: 5, gain: .09, dur: .009 });
      thump(t, { from: 320, to: 200, gain: .02, dur: .015 });
    },
    ding: (t = ctx.currentTime) => {
      burst(t, { freq: 5000, q: .8, gain: .2, dur: .004, type: 'highpass' });         // the strike
      const f0 = 2000;                                                                // a small bell: the fundamental, a slightly detuned twin (it makes the ring shimmer), and two higher, shorter partials
      for (const [ratio, gain, dur] of [[1, .22, 1.1], [1.003, .15, 1], [2.76, .08, .55], [5.4, .03, .25]]) partial(t, { freq: f0 * ratio, gain, dur });
    },
    clunk: (t = ctx.currentTime) => {
      thump(t, { from: 150, to: 60, gain: .3, dur: .14 });
      burst(t, { freq: 600, q: 1, gain: .14, dur: .06 });
    },
    /** Switch the governor's whirr on or off; speed (°/s) sets its pitch. */
    whirr: (on, speed = 170, t = ctx.currentTime) => {
      const level = on ? .09 : 0;
      whirrAmp.gain.setTargetAtTime(level, t, .05);
      wobbleDepth.gain.setTargetAtTime(level * .8, t, .05);
      wobble.frequency.setTargetAtTime(30 + speed * .15, t, .05);       // spinning weights: ~55 Hz wobble at the dial's 170 °/s, slower if it ever spun slower
      whirrFilter.frequency.setTargetAtTime(700 + speed * 2.5, t, .05);  // the whirr's pitch rises with speed: ~1.1 kHz at 170 °/s (values picked by ear)
    }
  };
}

const DialSound = (() => {
  const STORAGE_KEY = 'portfolio:contactSound';
  let ctx = null, fx = null, enabled = SITE.contact.sound !== false, whirring = false;
  try { if (localStorage.getItem(STORAGE_KEY) === 'off') enabled = false; } catch { /* storage blocked: fine */ }

  // The governor's noise and wobble keep running inside the audio context even when silent, which costs battery and keeps a phone's
  // audio session awake. So after IDLE_MS without any sound the context is suspended; the next press (unlock) or sound wakes it.
  const IDLE_MS = 6000;
  let idleTimer = 0;
  const touch = () => { clearTimeout(idleTimer); idleTimer = setTimeout(() => { if (ctx && !whirring) ctx.suspend().catch(() => {}); else if (ctx) touch(); }, IDLE_MS); };

  const api = {
    get enabled() { return enabled; },
    set(value) {
      enabled = value;
      try { localStorage.setItem(STORAGE_KEY, value ? 'on' : 'off'); } catch { /* ignore */ }
      if (!value && whirring) { whirring = false; fx?.whirr(false); }
    },
    /** Call from a click / key press / pointer-up: this is what allows the browser to play sound. Returns a promise that settles once the audio
        is running (or at once if it cannot be). Safe to call again and again: it also wakes the context after an idle sleep. */
    unlock() {
      if (!enabled) return;
      if (!ctx) {
        try {
          const Context = window.AudioContext || window.webkitAudioContext;
          ctx = new Context({ latencyHint: 'interactive' });                 // the lowest delay between a move and its sound
          const master = ctx.createGain(); master.gain.value = .8;
          const limiter = ctx.createDynamicsCompressor();                 // keeps overlapping sounds from clipping
          master.connect(limiter).connect(ctx.destination);
          fx = createDialSound(ctx, master);
        } catch (e) { enabled = false; ctx = fx = null; console.warn('Dial sound unavailable:', e); return; }
      }
      touch();
      return ctx.state === 'suspended' ? ctx.resume().catch(() => {}) : Promise.resolve();
    },
    /** whirr(true) while the dial spins home; called every frame, so it only acts when the state changes. */
    whirr(on, speed) {
      on = on && enabled && !!fx;
      if (on === whirring) return;
      whirring = on; fx?.whirr(on, speed);
    }
  };
  for (const name of ['detent', 'tick', 'ding', 'clunk']) {
    api[name] = (delay = 0) => {
      if (!enabled || !fx) return;
      touch();
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});   // asleep after being idle: wake it (this first sound is skipped)
      else if (ctx.state === 'running') fx[name](ctx.currentTime + delay);
    };   // delay: lets several clicks in one frame fall apart
  }
  return api;
})();
