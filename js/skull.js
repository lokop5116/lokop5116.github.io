'use strict';
/* ============================================================
   SKULL: GLB-derived mesh drawn as a translucent grey surface + wireframe.
   Idle spin, drag to rotate (with fling), hologram-blue line glow (with afterglow) and grey ripple waves on hover, click → link.
   Weak devices (LITE, js/utils.js) get no multisampling, a simpler surface shader and rarer hover ray-casts; the mesh is built in slices
   between frames, so scrolling does not stall while it is prepared.
   ============================================================ */
const Skull = (() => {
  const noop = { tick() {} };
  if (typeof THREE === 'undefined') return noop;

  // --- tuning ---
  const CAMERA_Z = 8.2, FOV = 30, MAX_DPR = LITE ? 1 : 1.5;
  const IDLE_SPIN = -.45 * MOTION, SPIN_EASE = 1.2;             // rad/s, and how fast a fling settles back to idle
  const RAD_PER_PX = .01, MAX_FLING = 8, CLICK_SLOP = 6;
  const GLOW_RADIUS = .95;                             // patch of lines lit around the point under the cursor (model units)
  const HEAT_FADE = .7;                                // seconds: time constant of the afterglow (shorter = fades faster)
  const CENTER_FOLLOW = .35;                           // how quickly the glow centre follows the cursor
  const PICK_EVERY = LITE ? 6 : 3;                     // ray-cast for "is the cursor on the skull?" every Nth frame (the ray tests ~28,000 triangles, so weak devices do it less often)
  // grey ripples: a ring of bright mesh lines travels outward over the surface from where the cursor moved, with a faint lattice behind it
  const RIPPLES = 6, WAVE_SPEED = 2.4, WAVE_LIFE = 1.5;   // max simultaneous rings; model units per second; seconds
  const WAVE_WIDTH = .2, WAVE_TRAIL = .8, PULSE_EVERY = 1.1;   // ring thickness, length of the lattice trail, seconds between pulses while hovering

  const MESH_SRC = 'assets/skull-data.js';              // defines SKULL_DATA; fetched on demand (see the bottom of this file)
  const link = $('skullLink'), canvas = $('skull');
  const pause = () => new Promise(resolve => setTimeout(resolve, 0));   // lets the browser draw / handle scrolling between slices of work
  /** Builds the 3D scene once SKULL_DATA is available (async: the heavy steps are separated by pauses). */
  async function create() {
    let renderer;
    // (multisampling antialiasing costs memory and bandwidth: off on weak devices)
    try { renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: !LITE }); }
    catch (e) { console.error('Skull: WebGL unavailable', e); return noop; }
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, MAX_DPR));

    // --- scene ---
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, .1, 100);
    camera.position.set(0, .4, CAMERA_Z); camera.lookAt(0, 0, 0);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x303038, .9));
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.1); keyLight.position.set(3, 4, 5);
    const rimLight = new THREE.DirectionalLight(0xffffff, .8);  rimLight.position.set(-4, 2, -3);
    scene.add(keyLight, rimLight);
    // fog in the page background colour fades the far side of the skull → front/back reads clearly
    const token = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    const bg = token('--bg');
    scene.fog = new THREE.Fog(new THREE.Color(bg), CAMERA_Z - 1.3, CAMERA_Z + 1.7);

    // --- geometry: decode the embedded quantised mesh ---
    const { vertices: nVerts, indices: nIdx, scale, base64 } = SKULL_DATA;   // from assets/skull-data.js
    const bin = atob(base64), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const q = new Int16Array(bytes.buffer, 0, nVerts * 3);
    const index = new Uint16Array(bytes.buffer, nVerts * 6, nIdx);
    const nq = new Int8Array(bytes.buffer, nVerts * 6 + nIdx * 2, nVerts * 3);
    const positions = new Float32Array(q.length), normals = new Float32Array(nq.length);   // (plain loops: much faster than Float32Array.from with a callback)
    for (let i = 0; i < q.length; i++) { positions[i] = q[i] / 32767 * scale; normals[i] = nq[i] / 127; }
    await pause();

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setIndex(new THREE.BufferAttribute(index, 1));

    /** Unique triangle edges as a line index. Shares the mesh's position/normal buffers so the
     *  wireframe and the bloom sprites use the same vertices (THREE.WireframeGeometry would copy them). */
    async function edgeGeometry() {
      const seen = new Set(), pairs = [], SLICE = 12000;   // SLICE indices (a multiple of 3) per slice of work
      for (let from = 0; from < nIdx; from += SLICE) {
        const to = Math.min(nIdx, from + SLICE);
        for (let t = from; t < to; t += 3)
          for (let e = 0; e < 3; e++) {
            let a = index[t + e], b = index[t + (e + 1) % 3];
            if (a > b) [a, b] = [b, a];
            const key = a * 65536 + b;                   // vertex ids fit in 16 bits
            if (!seen.has(key)) { seen.add(key); pairs.push(a, b); }
          }
        if (to < nIdx) await pause();
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', geo.attributes.position);
      g.setIndex(new THREE.BufferAttribute(new Uint16Array(pairs), 1));
      return g;
    }

    // --- hover glow: vertices carry a "heat" value (0..1). The cursor charges the ones near its hit point; heat then cools
    //     slowly, so lit lines (thicker, neon blue, with a soft bloom of sprites) leave a fading trail ---
    const heat = new Float32Array(nVerts);
    const heatAttr = new THREE.BufferAttribute(heat, 1).setUsage(THREE.DynamicDrawUsage);
    const glow = {
      uDpr:   { value: renderer.getPixelRatio() },
      uTime:  { value: 0 },                              // seconds, drives the ripples
      uRip:   { value: Array.from({ length: RIPPLES }, () => new THREE.Vector4(0, 0, 0, -1e3)) },   // xyz origin (model space), w birth time
      uBg:    { value: new THREE.Color(bg) },            // fog colour = page background
      uGlow:  { value: new THREE.Color(token('--glow')) },   // the neon blue, from the design tokens (css/base.css)
      uFog:   { value: new THREE.Vector2(CAMERA_Z - 1.3, CAMERA_Z + 1.7) }
    };
    const VERT = `attribute float aHeat; uniform float uDpr, uTime; uniform vec2 uFog; uniform vec4 uRip[${RIPPLES}];
      varying float vGlow, vWave, vFog;
      void glowAt(vec3 local, float depth) {
        vGlow = aHeat;                                                                   // blue afterglow heat
        float wave = 0.;
        for (int i = 0; i < ${RIPPLES}; i++) {                                           // grey ripples, measured over the model surface
          float age = uTime - uRip[i].w, life = 1. - age / ${WAVE_LIFE.toFixed(2)};
          float on = step(0., age) * step(age, ${WAVE_LIFE.toFixed(2)});
          float d = distance(local, uRip[i].xyz), x = (d - age * ${WAVE_SPEED.toFixed(2)}) / ${WAVE_WIDTH.toFixed(2)};
          float front = exp(-x * x);                                                     // bright ring at the wave front
          float trail = .3 * step(x, 0.) * clamp(1. + x * ${WAVE_WIDTH.toFixed(2)} / ${WAVE_TRAIL.toFixed(2)}, 0., 1.);   // faint lattice left behind it
          wave = max(wave, on * life * life * (front + trail));
        }
        vWave = min(wave, 1.);
        vFog = smoothstep(uFog.x, uFog.y, depth);
      }`;
    // Lines are drawn 3x: once normally and twice nudged by ~1px, but only where lit, which makes glowing lines thicker.
    const offsetX = new THREE.Vector2(), offsetY = new THREE.Vector2();
    const lineMaterial = (pass, offset) => new THREE.ShaderMaterial({
      uniforms: { ...glow, uPass: { value: pass }, uOffset: { value: offset } }, transparent: true, depthWrite: false,
      vertexShader: VERT + `uniform float uPass; uniform vec2 uOffset;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.), mv = viewMatrix * wp;
          glowAt(position, -mv.z);
          vec4 p = projectionMatrix * mv;
          if (uPass > .5) { if (vGlow < .03 && vWave < .05) p = vec4(2., 2., 2., 1.); else p.xy += uOffset * p.w; }
          gl_Position = p; }`,
      fragmentShader: `uniform vec3 uBg, uGlow; uniform float uPass; varying float vGlow, vWave, vFog;
        void main() {
          float g = clamp(vGlow * 1.5, 0., 1.), w = vWave;
          vec3 col = mix(vec3(.902, .918, .949), uGlow, g) + vec3(.05, .35, .6) * g * g;   // white → neon blue, hot core
          col = mix(col, vec3(.97, .98, 1.), w * (1. - g));                                              // grey-white wave brightens the lines
          col = mix(col, uBg, vFog * (1. - max(g * .85, w * .8)));                                       // distance fade; lit lines stay bright
          float a = uPass > .5 ? clamp(max(vGlow * 1.6, w * .75), 0., 1.) : clamp(.3 + max(vGlow * 1.2, w * .7), 0., 1.);
          gl_FragColor = vec4(col, a); }`
    });
    const lineMat = lineMaterial(0, new THREE.Vector2());
    const bloomMat = new THREE.ShaderMaterial({
      uniforms: glow, transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,  // additive
      vertexShader: VERT + `void main() {
        vec4 wp = modelMatrix * vec4(position, 1.), mv = viewMatrix * wp;
        glowAt(position, -mv.z);
        gl_PointSize = uDpr * (10. + 24. * vGlow + 14. * vWave);
        gl_Position = (vGlow > .01 || vWave > .02) ? projectionMatrix * mv : vec4(2., 2., 2., 1.); }`,           // sprites outside the glow are clipped away
      fragmentShader: `uniform vec3 uGlow; varying float vGlow, vWave;
        void main() {
          float r = length(gl_PointCoord - .5) * 2., k = pow(max(1. - r, 0.), 2.);
          vec3 c = (mix(uGlow, vec3(1.), .12) * .11 * vGlow + vec3(.85, .88, .95) * .04 * vWave) * k;     // blue heat + grey wave
          gl_FragColor = vec4(c, (.11 * vGlow + .04 * vWave) * k); }`                                         // premultiplied, so it adds cleanly
    });

    // --- materials: grey, 80% transparent; back faces then front faces so the inside shows through ---
    // at 20% opacity the surface's lighting detail barely shows, so weak devices use the much cheaper Lambert shading
    const surface = side => new (LITE ? THREE.MeshLambertMaterial : THREE.MeshStandardMaterial)({
      color: 0xc8ccd4, emissive: 0x30343c, ...(LITE ? {} : { roughness: .35, metalness: 0 }),
      transparent: true, opacity: .2, depthWrite: false, side
    });
    const back = new THREE.Mesh(geo, surface(THREE.BackSide));
    const front = new THREE.Mesh(geo, surface(THREE.FrontSide));
    const lineGeo = await edgeGeometry(); lineGeo.setAttribute('aHeat', heatAttr);
    const wire = new THREE.LineSegments(lineGeo, lineMat);
    const wireX = new THREE.LineSegments(lineGeo, lineMaterial(1, offsetX));
    const wireY = new THREE.LineSegments(lineGeo, lineMaterial(1, offsetY));
    const bloomGeo = new THREE.BufferGeometry();
    bloomGeo.setAttribute('position', geo.attributes.position); bloomGeo.setAttribute('aHeat', heatAttr);
    const bloom = new THREE.Points(bloomGeo, bloomMat);
    back.renderOrder = 1; front.renderOrder = 2; wire.renderOrder = wireX.renderOrder = wireY.renderOrder = 3; bloom.renderOrder = 4;
    const spin = new THREE.Group(); spin.add(back, front, wire, wireX, wireY, bloom); scene.add(spin);

    /** If the glow shaders fail to compile on some GPU, fall back to plain white lines (no hover glow). */
    const plainLines = new THREE.LineBasicMaterial({ color: 0xe6eaf2, transparent: true, opacity: .3, depthWrite: false });
    let renders = 0, glowOK = true;
    function fallbackIfShaderFailed() {
      if (++renders !== 3) return;
      const p = renderer.properties.get(lineMat).currentProgram;
      if (p && !(p.diagnostics && p.diagnostics.runnable === false)) return;
      console.warn('Skull: glow shader failed, using plain lines');
      glowOK = false; wire.material = plainLines; wireX.visible = wireY.visible = bloom.visible = false;
    }

    // --- sizing & visibility ---
    function fit() {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
      offsetX.set(2.2 / w, 0); offsetY.set(0, 2.2 / h);   // ~1.1px in NDC, widens lit lines
    }
    new ResizeObserver(fit).observe(canvas);
    let visible = false;
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; }).observe(canvas);

    // --- drag to spin; a click that didn't drag follows the link ---
    let omega = IDLE_SPIN;                               // current angular velocity (rad/s)
    const drag = { active: false, moved: 0, lastX: 0, lastT: 0, speed: 0 };
    canvas.addEventListener('pointerdown', e => {
      Object.assign(drag, { active: true, moved: 0, lastX: e.clientX, lastT: e.timeStamp, speed: 0 });
      canvas.setPointerCapture(e.pointerId); link.classList.add('is-dragging');
    });
    canvas.addEventListener('pointermove', e => {
      if (!drag.active) return;
      const dx = e.clientX - drag.lastX, dt = Math.max((e.timeStamp - drag.lastT) / 1000, .001);
      drag.lastX = e.clientX; drag.lastT = e.timeStamp; drag.moved += Math.abs(dx);
      spin.rotation.y += dx * RAD_PER_PX;
      drag.speed = drag.speed * .6 + (dx * RAD_PER_PX / dt) * .4;   // smoothed rad/s for the fling
    });
    const endDrag = e => {
      if (!drag.active) return;
      drag.active = false; link.classList.remove('is-dragging');
      const stale = e.timeStamp - drag.lastT > 90;       // pointer rested before release → no fling
      omega = stale ? 0 : Math.max(-MAX_FLING, Math.min(MAX_FLING, drag.speed));
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    link.addEventListener('dragstart', e => e.preventDefault());
    link.addEventListener('click', e => { if (drag.moved > CLICK_SLOP) e.preventDefault(); });
    link.addEventListener('keydown', e => {              // keyboard: ← / → spin the skull (Enter still follows the link)
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { omega = (e.key === 'ArrowLeft' ? -1 : 1) * 3; e.preventDefault(); }
    });

    // --- per-frame ---
    const raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2(), hitPoint = new THREE.Vector3();
    const center = new THREE.Vector3(), local = new THREE.Vector3();
    let onSkull = false, wasOn = false, active = false, pickFrame = 0;
    let lastPulse = -1e9, nextRipple = 0;
    function emitRipple(now) {                           // start a ring at the cursor's spot on the skull (model space, so it rides the rotation)
      glow.uRip.value[nextRipple].set(local.x, local.y, local.z, now * .001);
      nextRipple = (nextRipple + 1) % RIPPLES; lastPulse = now;
    }
    function tick(now, dt) {
      if (!visible) return;
      const k = dt * 60;

      if (!drag.active) {                                // ease back to the idle spin after a fling
        omega += (IDLE_SPIN - omega) * (1 - Math.exp(-dt * SPIN_EASE));
        spin.rotation.y += omega * dt;
      }

      // is the cursor on the skull? ray-cast every few frames; the hit point becomes the glow centre
      if (!pointer.on) onSkull = false;
      else if (pickFrame++ % PICK_EVERY === 0) {
        const r = canvas.getBoundingClientRect(), mx = pointer.x - r.left, my = pointer.y - r.top;
        onSkull = false;
        if (mx >= 0 && my >= 0 && mx <= r.width && my <= r.height) {
          ndc.set(mx / r.width * 2 - 1, -(my / r.height) * 2 + 1);
          spin.updateMatrixWorld(true); camera.updateMatrixWorld();
          raycaster.setFromCamera(ndc, camera);
          const hit = raycaster.intersectObject(front, false)[0];   // front faces only
          if (hit) { onSkull = true; hitPoint.copy(hit.point); }
        }
      }
      if (onSkull) {                                     // snap on entry, then glide with the cursor
        if (!wasOn) center.copy(hitPoint);
        else center.lerp(hitPoint, 1 - Math.pow(1 - CENTER_FOLLOW, k));
        spin.worldToLocal(local.copy(center));           // heat lives on the vertices, so it stays put as the skull turns
        if (!wasOn || now - lastPulse > PULSE_EVERY * 1000) emitRipple(now);   // one pulse on entry, then one every PULSE_EVERY seconds while hovering
      }
      wasOn = onSkull;
      glow.uTime.value = now * .001;

      // charge vertices near the cursor to 1, cool everything else slowly (exponential fade)
      if (onSkull || active) {
        const decay = Math.exp(-dt / HEAT_FADE), R = GLOW_RADIUS, R2 = R * R;
        let any = false;
        for (let i = 0; i < nVerts; i++) {
          let hv = heat[i] * decay;
          if (onSkull) {
            const dx = positions[i * 3] - local.x, dy = positions[i * 3 + 1] - local.y, dz = positions[i * 3 + 2] - local.z, d2 = dx * dx + dy * dy + dz * dz;
            if (d2 < R2) { const f = 1 - Math.sqrt(d2) / R, s = f * f * (3 - 2 * f); if (s > hv) hv = s; }
          }
          if (hv < .004) hv = 0; else any = true;
          heat[i] = hv;
        }
        heatAttr.needsUpdate = true; active = any;
      }

      // the thickening passes and glow sprites only matter while something is lit: skip those draw calls when idle
      wireX.visible = wireY.visible = bloom.visible = glowOK && (onSkull || active || now - lastPulse < WAVE_LIFE * 1000 + 100);
      renderer.render(scene, camera);
      fallbackIfShaderFailed();
    }
    return { tick };
  }

  // Nothing is downloaded or built until the skull is within one screen of the viewport, so the hero loads without paying for it.
  let impl = null;
  new IntersectionObserver(([entry], observer) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();
    loadScript(MESH_SRC).then(create).then(built => { impl = built; }).catch(err => console.error('Skull:', err));
  }, { rootMargin: '100% 0px' }).observe(canvas);
  return { tick: (now, dt) => impl && impl.tick(now, dt) };
})();
