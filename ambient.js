/* Ambient atmosphere for The Enchanted Library.
   A pointer-events:none layer between the background image and the UI:
   - both libraries: drifting golden dust motes and a few rose petals falling from the ceiling (one small canvas)
   - Sunayana: breathing chandelier / candle light
   - Swapnil: warm glows stepping up the spiral staircases, fireplace and windows
   Hotspots are given in the background image's own pixels and mapped onto the
   screen with the same "cover" maths the CSS background uses. */

(() => {
  "use strict";

  const root = document.getElementById("ambient");
  const canvas = document.getElementById("dust");
  if (!root || !canvas) return;

  const reduced = matchMedia("(prefers-reduced-motion: reduce)");

  // Keep src / position in sync with books.json and .backdrop__layer[data-theme] in styles.css
  const SCENES = {
    sunayana: {
      src: "refs/sunayana-bg.png",
      position: [0.5, 0.3],
      dust: { tint: [255, 214, 150], beams: [0.5, 0.36, 0.64] },
      spots: [
        // light shaft from the tall window
        { type: "beam", x: 375, y: 170, w: 170, h: 420, dur: 14 },
        // chandeliers: big soft halos
        { type: "glow", x: 200, y: 150, r: 100, dur: 9,  delay: 0,   lo: 0.5, hi: 0.85 },
        { type: "glow", x: 548, y: 150, r: 100, dur: 11, delay: 2.5, lo: 0.5, hi: 0.85 },
        { type: "glow", x: 297, y: 243, r: 60,  dur: 8,  delay: 1.2, lo: 0.45, hi: 0.8 },
        { type: "glow", x: 455, y: 243, r: 60,  dur: 10, delay: 3.4, lo: 0.45, hi: 0.8 },
        { type: "glow", x: 285, y: 450, r: 44,  dur: 7,  delay: 0.6, lo: 0.35, hi: 0.7 },
        // wall sconces
        { type: "glow", x: 318, y: 306, r: 24,  dur: 6,  delay: 1.8, lo: 0.5, hi: 0.9 },
        { type: "glow", x: 434, y: 306, r: 24,  dur: 6.8, delay: 0.3, lo: 0.5, hi: 0.9 },
        // candle tips on the two big chandeliers: tiny, desynchronised flicker
        ...[[148, 160], [166, 128], [200, 116], [234, 128], [252, 160], [182, 150], [218, 150]]
          .map(([x, y], i) => ({ type: "flame", x, y, r: 9, dur: 3.2 + (i % 4) * 0.9, delay: -i * 0.7 })),
        ...[[496, 160], [514, 128], [548, 116], [582, 128], [600, 160], [530, 150], [566, 150]]
          .map(([x, y], i) => ({ type: "flame", x, y, r: 9, dur: 3.6 + (i % 3) * 1.1, delay: -i * 0.55 - 0.3 })),
      ],
    },

    swapnil: {
      src: "refs/swapnil-bg.png",
      position: [0.5, 0.4],
      dust: { tint: [255, 226, 176], beams: [0.25, 0.5, 0.75] },
      spots: [
        // fireplace and the gold crest above it
        { type: "glow", x: 365, y: 432, r: 62, dur: 6,  delay: 0,   lo: 0.55, hi: 0.95, warm: true },
        { type: "glow", x: 365, y: 330, r: 40, dur: 10, delay: 1.5, lo: 0.25, hi: 0.5 },
        { type: "glow", x: 365, y: 58,  r: 52, dur: 12, delay: 3,   lo: 0.2,  hi: 0.45 },
        // daylight through the tall windows
        { type: "beam", x: 185, y: 330, w: 70, h: 230, dur: 13, soft: true },
        { type: "beam", x: 555, y: 330, w: 70, h: 230, dur: 15, soft: true },
        // warm lights stepping up each spiral staircase: a slow wave climbing the stairs
        ...[[180, 452], [168, 420], [148, 384], [128, 344], [120, 302], [148, 262], [196, 228]]
          .map(([x, y], i) => ({ type: "glow", x, y, r: 20, dur: 7, delay: -(6 - i) * 0.7, lo: 0.25, hi: 0.85, stair: true })),
        ...[[560, 452], [572, 420], [592, 384], [612, 344], [620, 302], [592, 262], [544, 228]]
          .map(([x, y], i) => ({ type: "glow", x, y, r: 20, dur: 7.6, delay: -(6 - i) * 0.75 - 1.1, lo: 0.25, hi: 0.85, stair: true })),
        // balcony railing finials
        { type: "glow", x: 40,  y: 158, r: 22, dur: 8, delay: 0.8, lo: 0.3, hi: 0.7 },
        { type: "glow", x: 700, y: 160, r: 22, dur: 9, delay: 2.2, lo: 0.3, hi: 0.7 },
        { type: "glow", x: 236, y: 196, r: 18, dur: 7.5, delay: 1.4, lo: 0.3, hi: 0.7 },
        { type: "glow", x: 500, y: 196, r: 18, dur: 8.5, delay: 3.1, lo: 0.3, hi: 0.7 },
      ],
    },
  };

  // ---------- build the CSS-animated hotspots ----------

  const sceneEls = {};
  for (const [id, scene] of Object.entries(SCENES)) {
    const el = document.createElement("div");
    el.className = `ambient__scene ambient__scene--${id}`;
    for (const s of scene.spots) {
      const spot = document.createElement("div");
      spot.className = `amb amb--${s.type}` + (s.warm ? " amb--warm" : "") + (s.soft ? " amb--soft" : "") + (s.stair ? " amb--stair" : "");
      if (s.dur) spot.style.setProperty("--dur", `${s.dur}s`);
      if (s.delay) spot.style.setProperty("--delay", `${s.delay}s`);
      if (s.lo != null) spot.style.setProperty("--lo", s.lo);
      if (s.hi != null) spot.style.setProperty("--hi", s.hi);
      s.el = spot;
      el.appendChild(spot);
    }
    root.insertBefore(el, canvas);
    sceneEls[id] = el;
  }

  // ---------- map image pixels onto the screen ----------

  const layerBox = () => (document.getElementById("bgA") || root).getBoundingClientRect();
  const sizes = {};

  function mapper(id) {
    const scene = SCENES[id];
    const nat = sizes[id];
    if (!nat) return null;
    const box = layerBox();
    const k = Math.max(box.width / nat.w, box.height / nat.h);
    const ox = box.left + (box.width - nat.w * k) * scene.position[0];
    const oy = box.top + (box.height - nat.h * k) * scene.position[1];
    return { k, x: (px) => ox + px * k, y: (py) => oy + py * k };
  }

  function layout() {
    for (const id of Object.keys(SCENES)) {
      const m = mapper(id);
      if (!m) continue;
      for (const s of SCENES[id].spots) {
        const w = (s.w ?? s.r * 2) * m.k;
        const h = (s.h ?? s.r * 2) * m.k;
        Object.assign(s.el.style, { left: `${m.x(s.x)}px`, top: `${m.y(s.y)}px`, width: `${w}px`, height: `${h}px` });
      }
    }
  }

  for (const [id, scene] of Object.entries(SCENES)) {
    const img = new Image();
    img.onload = () => { sizes[id] = { w: img.naturalWidth, h: img.naturalHeight }; layout(); };
    img.src = scene.src;
  }

  let resizeQueued = false;
  addEventListener("resize", () => {
    if (resizeQueued) return;
    resizeQueued = true;
    requestAnimationFrame(() => { resizeQueued = false; layout(); sizeCanvas(); });
  });

  // ---------- golden dust motes (canvas) ----------

  const ctx = canvas.getContext("2d");
  let W = 0, H = 0, dpr = 1;
  let motes = [];
  let tint = SCENES.sunayana.dust.tint;
  let beams = SCENES.sunayana.dust.beams;

  // one soft, pre-rendered sprite, re-tinted when the library changes
  const sprite = document.createElement("canvas");
  sprite.width = sprite.height = 64;
  function paintSprite() {
    const g = sprite.getContext("2d");
    g.clearRect(0, 0, 64, 64);
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    const [r, gg, b] = tint;
    grad.addColorStop(0, `rgba(255, 250, 235, 1)`);
    grad.addColorStop(0.22, `rgba(${r}, ${gg}, ${b}, 0.95)`);
    grad.addColorStop(0.5, `rgba(${r}, ${gg - 30}, ${b - 50}, 0.35)`);
    grad.addColorStop(1, `rgba(${r}, ${gg - 40}, ${b - 70}, 0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  }

  const rnd = (a, b) => a + Math.random() * (b - a);

  // ---------- rose petals falling from the ceiling ----------

  // three pre-rendered petal sprites in slightly different reds
  const PETAL_SHADES = [["#f06a78", "#b81f33", "#6e0b18"], ["#e4505f", "#a3182b", "#5c0814"], ["#f4848f", "#c42a3d", "#7a1020"]];
  const petalSprites = PETAL_SHADES.map(([hi, mid, lo]) => {
    const c = document.createElement("canvas");
    c.width = 40; c.height = 40;
    const g = c.getContext("2d");
    g.translate(20, 20);
    // a rounded teardrop, slightly cupped
    g.beginPath();
    g.moveTo(0, -15);
    g.bezierCurveTo(13, -12, 15, 6, 0, 16);
    g.bezierCurveTo(-15, 6, -13, -12, 0, -15);
    const grad = g.createRadialGradient(-4, -6, 1, 0, 2, 18);
    grad.addColorStop(0, hi);
    grad.addColorStop(0.55, mid);
    grad.addColorStop(1, lo);
    g.fillStyle = grad;
    g.fill();
    // soft centre vein
    g.strokeStyle = "rgba(255, 210, 215, 0.18)";
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, -11); g.quadraticCurveTo(2, 0, 0, 12); g.stroke();
    return c;
  });

  let petals = [];

  function spawnPetal(p, first) {
    p.x = rnd(0.06, 0.94) * W;
    // on first load some are already mid-fall; later ones start above the top, staggered
    p.y = first ? rnd(-H * 0.8, H * 0.45) : -rnd(30, H * 0.9);
    p.size = rnd(15, 22);
    p.vy = rnd(16, 28);                  // px per second
    p.drift = rnd(-6, 6);                // slow sideways drift
    p.sway = rnd(22, 55);                // side-to-side swing
    p.swayHz = rnd(0.12, 0.22);
    p.rot = rnd(0, Math.PI * 2);
    p.vrot = rnd(-0.6, 0.6);             // radians per second
    p.flipHz = rnd(0.25, 0.5);           // tumbling, seen edge-on now and then
    p.phase = rnd(0, Math.PI * 2);
    p.sprite = petalSprites[(Math.random() * petalSprites.length) | 0];
    p.alpha = rnd(0.7, 0.9);
    return p;
  }

  function drawPetals(t, dt) {
    if (reduced.matches) return;
    ctx.globalCompositeOperation = "source-over";
    const sec = t / 1000;
    // fade out before reaching the books on the shelf
    const fadeStart = H * 0.5, fadeEnd = H * 0.68;
    for (const p of petals) {
      if (dt) {
        p.y += p.vy * dt;
        p.x += p.drift * dt;
        p.rot += p.vrot * dt;
        if (p.y > fadeEnd + 20) spawnPetal(p, false);
      }
      if (p.y < -30) continue;
      const fade = p.y < fadeStart ? 1 : Math.max(0, 1 - (p.y - fadeStart) / (fadeEnd - fadeStart));
      const fadeIn = Math.min(1, (p.y + 30) / 90);
      const x = p.x + Math.sin(sec * p.swayHz * Math.PI * 2 + p.phase) * p.sway;
      const flip = 0.3 + 0.7 * Math.abs(Math.cos(sec * p.flipHz * Math.PI * 2 + p.phase));
      // swinging petals tilt into the swing
      const tilt = Math.cos(sec * p.swayHz * Math.PI * 2 + p.phase) * 0.5;
      ctx.globalAlpha = p.alpha * fade * fadeIn;
      ctx.save();
      ctx.translate(x, p.y);
      ctx.rotate(p.rot + tilt);
      ctx.scale(flip, 1);
      ctx.drawImage(p.sprite, -p.size / 2, -p.size / 2, p.size, p.size);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function spawn(m, anywhere) {
    // most motes drift within the light beams; the rest anywhere
    const inBeam = Math.random() < 0.6;
    const bx = beams[(Math.random() * beams.length) | 0];
    m.x = inBeam ? (bx + rnd(-0.09, 0.09)) * W : rnd(0, W);
    m.y = anywhere ? rnd(0, H) : H + rnd(0, 40);
    if (!anywhere && Math.random() < 0.35) { m.x = rnd(-30, 0); m.y = rnd(H * 0.2, H); }  // enter from the left
    const bokeh = Math.random() < 0.12;
    m.size = bokeh ? rnd(8, 14) : rnd(2.5, 7);         // sprite size in CSS px
    m.alpha = bokeh ? rnd(0.14, 0.3) : rnd(0.45, 1);
    m.vy = -rnd(5, 18) * (bokeh ? 0.6 : 1);            // px per second, upward
    m.vx = rnd(2, 9);                                   // gentle diagonal drift
    m.phase = rnd(0, Math.PI * 2);
    m.tw = rnd(0.25, 0.8);                              // twinkle speed
    m.sway = rnd(4, 14);
    return m;
  }

  function sizeCanvas() {
    dpr = Math.min(devicePixelRatio || 1, 1.5);
    W = innerWidth; H = innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    const target = Math.round(Math.max(28, Math.min(85, (W * H) / 16000)));
    while (motes.length < target) motes.push(spawn({}, true));
    motes.length = target;
    const petalTarget = W < 700 ? 3 : 6;
    while (petals.length < petalTarget) petals.push(spawnPetal({}, true));
    petals.length = petalTarget;
    if (!running) drawFrame(0, 0);
  }

  function drawFrame(t, dt) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = "lighter";
    for (const m of motes) {
      if (dt) {
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        if (m.y < -20 || m.x > W + 20) spawn(m, false);
      }
      const sway = Math.sin(t * 0.00025 * m.tw * 4 + m.phase) * m.sway;
      const twinkle = 0.75 + 0.25 * Math.sin(t * 0.001 * m.tw + m.phase);
      // fade in near the bottom, out near the top
      const edge = Math.min(1, (H - m.y) / 120, m.y / 160);
      ctx.globalAlpha = Math.max(0, m.alpha * twinkle * edge);
      const s = m.size;
      ctx.drawImage(sprite, m.x + sway - s / 2, m.y - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
    drawPetals(t, dt);
  }

  let running = false, last = 0, raf = 0;
  function loop(t) {
    const dt = Math.min(0.05, (t - last) / 1000 || 0);
    last = t;
    drawFrame(t, dt);
    raf = requestAnimationFrame(loop);
  }
  function start() {
    if (running || reduced.matches) return;
    running = true;
    last = performance.now();
    raf = requestAnimationFrame(loop);
  }
  function stop() {
    running = false;
    cancelAnimationFrame(raf);
  }

  // ---------- library switching, pausing ----------

  function setScene(id) {
    const scene = SCENES[id] || SCENES.sunayana;
    tint = scene.dust.tint;
    beams = scene.dust.beams;
    paintSprite();
    if (!running) drawFrame(performance.now(), 0);
  }

  // follow body[data-library], which app.js sets when the tabs switch
  new MutationObserver(() => setScene(document.body.dataset.library))
    .observe(document.body, { attributes: true, attributeFilter: ["data-library"] });

  // While the book + scroll are open, the reader's backdrop blur would have to
  // re-blur every ambient frame: pause everything until it closes.
  const reader = document.getElementById("reader");
  function syncPause() {
    const paused = (reader && !reader.hidden) || document.hidden;
    root.classList.toggle("is-paused", paused);
    paused ? stop() : start();
  }
  if (reader) new MutationObserver(syncPause).observe(reader, { attributes: true, attributeFilter: ["hidden"] });
  document.addEventListener("visibilitychange", syncPause);
  reduced.addEventListener?.("change", () => { reduced.matches ? stop() : syncPause(); drawFrame(performance.now(), 0); });

  paintSprite();
  setScene(document.body.dataset.library);
  sizeCanvas();
  syncPause();
})();
