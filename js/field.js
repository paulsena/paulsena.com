/* The background: Conway's Game of Life coupled to a toy bubble chamber.
 *
 *  - Life runs on a grid the size of the window.
 *  - Collisions throw out charged particles. A magnetic field curls them, drag
 *    slows them, so they spiral in. Where one stops, it seeds a Life pattern.
 *  - Neutral particles fly straight, leave no track, and decay into a +/- pair.
 *  - The pointer strengthens the field around it and shoves the name about.
 *  - The name is made of Life cells, so it can be handed to Conway's rules.
 */
(() => {
  'use strict';
  const canvas = document.getElementById('field');
  const nameBox = document.getElementById('name');
  const ctx = canvas && canvas.getContext('2d');
  if (!ctx || !nameBox) return;

  const LINES = ['PAUL', 'SENATILLAKA'];
  const LIFE_MS = 130;
  const TAU = Math.PI * 2;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const rnd = (a, b) => a + Math.random() * (b - a);

  const PATTERNS = {
    glider: ['.#.', '..#', '###'],
    rpentomino: ['.##', '##.', '.#.'],
    acorn: ['.#.....', '...#...', '##..###'],
    pulsar: ['..###...###..', '.............', '#....#.#....#', '#....#.#....#', '#....#.#....#', '..###...###..',
      '.............', '..###...###..', '#....#.#....#', '#....#.#....#', '#....#.#....#', '.............', '..###...###..'],
    gun: ['........................#...........', '......................#.#...........', '............##......##............##',
      '...........#...#....##............##', '##........#.....#...##..............', '##........#...#.##....#.#...........',
      '..........#.....#.......#...........', '...........#...#....................', '............##......................'],
  };

  let W = 0, H = 0, cell = 10, cols = 0, rows = 0;
  let grid = new Uint8Array(0), next = new Uint8Array(0);   // 0 = dead, n = age
  let kin = new Uint8Array(0), kin2 = new Uint8Array(0);    // 1 = descended from the name
  let letters = [];                                         // the name's cells
  let nameW = 0, nameH = 0, bitmap = null;
  let tracks = [];
  let gen = 0, pop = 0, events = 0;
  let mode = 'name', evolveLeft = 0;
  let paused = false, raf = 0, last = 0, lifeClock = 0, nextEvent = 2600, clock = 0;
  let C = {};
  const ptr = { x: -9999, y: -9999, px: 0, py: 0, on: false, walked: 0 };

  function readColours() {
    const s = getComputedStyle(document.documentElement);
    const v = (n) => s.getPropertyValue(n).trim();
    C = { ink: v('--ink'), plus: v('--plus'), minus: v('--minus'), accent: v('--accent'), life: v('--life'), gain: +v('--life-gain') || 1 };
  }

  /* ---- the name ---- */
  function sampleName() {
    const c = document.createElement('canvas');
    c.width = 100; c.height = 40;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.font = '11px "Departure Mono"';
    g.textBaseline = 'alphabetic';
    const out = [];
    let y0 = 0, w = 0;
    for (const line of LINES) {
      g.clearRect(0, 0, 100, 40);
      g.fillText(line, 1, 20);
      const d = g.getImageData(0, 0, 100, 40).data, pts = [];
      let l = 99, t = 99, b = 0, r = 0;
      for (let y = 0; y < 40; y++) for (let x = 0; x < 100; x++) {
        if (d[(y * 100 + x) * 4 + 3] > 120) {
          pts.push([x, y]); l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y);
        }
      }
      for (const [x, y] of pts) out.push([x - l, y - t + y0]);
      y0 += b - t + 1 + 3;
      w = Math.max(w, r - l + 1);
    }
    bitmap = { pts: out, w, h: y0 - 3 };
  }

  function layout() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const oldW = W;
    W = document.documentElement.clientWidth; H = window.innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const room = nameBox.parentElement.clientWidth;
    cell = Math.max(3.5, Math.min(12, Math.floor((room / bitmap.w) * 2) / 2, Math.floor((H * 0.36 / bitmap.h) * 2) / 2));
    nameW = bitmap.w * cell; nameH = bitmap.h * cell;
    nameBox.style.height = nameH + 'px';

    const c2 = Math.ceil(W / cell), r2 = Math.ceil(H / cell);
    if (c2 !== cols || r2 !== rows) {
      const g2 = new Uint8Array(c2 * r2);
      for (let y = 0; y < Math.min(rows, r2); y++) for (let x = 0; x < Math.min(cols, c2); x++) g2[y * c2 + x] = grid[y * cols + x];
      const fresh = !grid.length;
      grid = g2; next = new Uint8Array(c2 * r2); kin = new Uint8Array(c2 * r2); kin2 = new Uint8Array(c2 * r2); cols = c2; rows = r2;
      if (fresh || Math.abs(oldW - W) > 200) soup(0.13);
    }
    if (letters.length !== bitmap.pts.length) {
      letters = bitmap.pts.map(([x, y]) => ({ gx: x, gy: y, x: 0, y: 0, vx: 0, vy: 0, wait: 0 }));
    }
    for (const p of letters) { p.hx = p.gx * cell; p.hy = p.gy * cell; }
  }

  function burstIntro() {
    const ox = nameW * 0.62, oy = nameH * 0.5;
    for (const p of letters) {
      const a = rnd(0, TAU), v = rnd(200, 1500);
      p.x = ox; p.y = oy; p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v * 0.7; p.wait = rnd(0.25, 0.7);
    }
  }

  /* ---- Life ---- */
  function soup(d) { for (let i = 0; i < grid.length; i++) if (Math.random() < d) grid[i] = 1; }
  function stamp(name, x, y, flip) {
    const p = PATTERNS[name], fx = flip && Math.random() < 0.5, fy = flip && Math.random() < 0.5;
    p.forEach((row, j) => [...row].forEach((ch, i) => {
      if (ch !== '#') return;
      const cx = Math.round(x) + (fx ? row.length - 1 - i : i), cy = Math.round(y) + (fy ? p.length - 1 - j : j);
      set(cx, cy);
    }));
  }
  function set(cx, cy) { if (cx >= 0 && cy >= 0 && cx < cols && cy < rows) grid[cy * cols + cx] = 1; }

  function stepLife() {
    pop = 0;
    for (let y = 0; y < rows; y++) {
      const up = ((y + rows - 1) % rows) * cols, mid = y * cols, dn = ((y + 1) % rows) * cols;
      for (let x = 0; x < cols; x++) {
        const l = x ? x - 1 : cols - 1, r = x === cols - 1 ? 0 : x + 1;
        const n = !!grid[up + l] + !!grid[up + x] + !!grid[up + r] + !!grid[mid + l] + !!grid[mid + r] + !!grid[dn + l] + !!grid[dn + x] + !!grid[dn + r];
        const a = grid[mid + x];
        const v = a ? (n === 2 || n === 3 ? Math.min(a + 1, 60) : 0) : (n === 3 ? 1 : 0);
        next[mid + x] = v;
        if (!v) { kin2[mid + x] = 0; continue; }
        pop++;
        // A newborn takes after the majority of its three parents.
        kin2[mid + x] = a ? kin[mid + x] : (kin[up + l] + kin[up + x] + kin[up + r] + kin[mid + l] + kin[mid + r] + kin[dn + l] + kin[dn + x] + kin[dn + r] > 1 ? 1 : 0);
      }
    }
    [grid, next] = [next, grid]; [kin, kin2] = [kin2, kin];
    gen++;
    if (pop < cols * rows * 0.022) for (let i = 0; i < 4; i++) stamp(Math.random() < 0.5 ? 'rpentomino' : 'acorn', rnd(0, cols), rnd(0, rows), true);
    if (mode === 'evolve' && --evolveLeft <= 0) reform();
  }

  function evolve() {
    if (mode === 'evolve') return;
    scrollTo({ top: 0, behavior: still.matches ? 'auto' : 'smooth' });
    const o = nameBox.getBoundingClientRect(), top = o.top + scrollY;
    const ox = Math.round(o.left / cell), oy = Math.round(top / cell);
    // Clear a margin so the first generations are the name's own.
    for (let y = oy - 6; y < oy + bitmap.h + 6; y++) for (let x = ox - 6; x < ox + bitmap.w + 6; x++) if (x >= 0 && y >= 0 && x < cols && y < rows) grid[y * cols + x] = 0;
    kin.fill(0);
    for (const p of letters) {
      const x = ox + p.gx, y = oy + p.gy;
      set(x, y);
      if (x >= 0 && y >= 0 && x < cols && y < rows) kin[y * cols + x] = 1;
    }
    tracks = [];
    mode = 'evolve'; evolveLeft = 95; lifeClock = -700; nextEvent = clock + 16000;
    if (still.matches) { settle(); mode = 'name'; frameOnce(); }
  }

  function reform() {
    const o = nameBox.getBoundingClientRect(), live = [];
    for (let i = 0; i < grid.length; i++) if (grid[i] && kin[i]) live.push(i);
    for (const p of letters) {
      const i = live.length ? live[(Math.random() * live.length) | 0] : (Math.random() * grid.length) | 0;
      p.x = (i % cols) * cell - o.left; p.y = ((i / cols) | 0) * cell - o.top;
      p.vx = p.vy = 0; p.wait = rnd(0, 0.5);
    }
    kin.fill(0);
    mode = 'name';
  }

  /* ---- particles ---- */
  function shoot(x, y, q, a, v, max) {
    if (tracks.length > 90) return;
    tracks.push({ x, y, q, vx: Math.cos(a) * v, vy: Math.sin(a) * v, w: q * rnd(1.1, 3.6), drag: rnd(0.45, 0.95), t: 0, max: max || 9, done: 0, pts: [x, y], seed: v > 120 });
  }
  function collide(x, y, n = 14) {
    events++;
    const spin = rnd(0, TAU);
    for (let i = 0; i < n; i++) {
      const a = spin + (i / n) * TAU + rnd(-0.25, 0.25);
      if (i % 5 === 4) shoot(x, y, 0, a, rnd(240, 420), rnd(0.35, 0.8));
      else shoot(x, y, i % 2 ? 1 : -1, a, rnd(170, 620));
    }
    const o = nameBox.getBoundingClientRect();
    for (const p of letters) {
      const dx = p.x + o.left - x, dy = p.y + o.top - y, d = Math.hypot(dx, dy) + 1;
      const f = 900 * Math.exp(-d / 130);
      p.vx += (dx / d) * f; p.vy += (dy / d) * f;
    }
  }

  function stepTracks(dt) {
    for (const t of tracks) {
      if (t.done) { t.done += dt; continue; }
      t.t += dt;
      const dx = t.x - ptr.x, dy = t.y - ptr.y;
      const near = ptr.on ? Math.exp(-(dx * dx + dy * dy) / 32000) : 0;
      const w = t.w * (1 + 4.5 * near) * dt, c = Math.cos(w), s = Math.sin(w);
      const vx = t.vx * c - t.vy * s, vy = t.vx * s + t.vy * c, k = t.q ? Math.exp(-t.drag * dt) : 1;
      t.vx = vx * k; t.vy = vy * k;
      t.x += t.vx * dt; t.y += t.vy * dt;
      const n = t.pts.length;
      if (Math.hypot(t.x - t.pts[n - 2], t.y - t.pts[n - 1]) > 3) t.pts.push(t.x, t.y);
      const speed = Math.hypot(t.vx, t.vy);
      if (!t.q && t.t > t.max) {                       // neutral decays to a pair
        t.done = 0.001;
        const a = Math.atan2(t.vy, t.vx);
        shoot(t.x, t.y, 1, a + 0.35, speed * 0.8); shoot(t.x, t.y, -1, a - 0.35, speed * 0.8);
      } else if (speed < 16 || t.t > t.max) {
        t.done = 0.001;
        if (t.seed) stamp(Math.random() < 0.6 ? 'glider' : 'rpentomino', t.x / cell - 1, t.y / cell - 1, true);
      }
    }
    tracks = tracks.filter((t) => t.done < 3.2);
  }

  function stepLetters(dt) {
    const o = nameBox.getBoundingClientRect();
    if (o.bottom < -200) return;
    const mx = ptr.x - o.left, my = ptr.y - o.top, R = Math.max(46, cell * 8.5);
    for (const p of letters) {
      if (p.wait > 0) p.wait -= dt;
      else { p.vx += (p.hx - p.x) * 70 * dt; p.vy += (p.hy - p.y) * 70 * dt; }
      const f = Math.exp(-(p.wait > 0 ? 2.4 : 8.5) * dt);
      p.vx *= f; p.vy *= f;
      if (ptr.on) {
        const dx = p.x + cell / 2 - mx, dy = p.y + cell / 2 - my, d2 = dx * dx + dy * dy;
        if (d2 < R * R) {
          const d = Math.sqrt(d2) + 0.01, push = (1 - d / R) * 5200 * dt;
          // Push outwards with some swirl, as if the cells carried charge.
          p.vx += ((dx - dy * 0.55) / d) * push; p.vy += ((dy + dx * 0.55) / d) * push;
        }
      }
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
  }
  function settle() { for (const p of letters) { p.x = p.hx; p.y = p.hy; p.vx = p.vy = p.wait = 0; } }

  /* ---- drawing ---- */
  const quiet = [...document.querySelectorAll('[data-quiet]')];
  function draw() {
    ctx.clearRect(0, 0, W, H);
    const o = nameBox.getBoundingClientRect(), heroOn = o.bottom > -40;
    const holes = [];
    for (const el of quiet) {
      const r = el.getBoundingClientRect();
      if (r.bottom > 0 && r.top < H) holes.push([r.left - 14, r.top - 10, r.right + 14, r.bottom + 10]);
    }
    if (heroOn && mode === 'name') holes.push([o.left - cell * 1.5, o.top - cell * 1.5, o.left + nameW + cell * 1.5, o.top + nameH + cell * 1.5]);

    const s = cell > 6 ? cell - 2 : cell - 1, wild = mode === 'evolve';
    const texts = holes.slice(0, heroOn && mode === 'name' ? -1 : undefined);
    const buckets = [[], [], []], family = [];
    for (let i = 0; i < grid.length; i++) {
      const a = grid[i];
      if (!a) continue;
      const x = (i % cols) * cell, y = ((i / cols) | 0) * cell;
      let hid = false;
      for (const h of holes) if (x + cell > h[0] && x < h[2] && y + cell > h[1] && y < h[3]) { hid = true; break; }
      if (!hid && wild && kin[i]) family.push(x, y);
      else if (!hid) buckets[a < 3 ? 0 : a < 14 ? 1 : 2].push(x, y);
    }
    buckets.forEach((b, i) => {
      ctx.globalAlpha = Math.min(1, [0.42, 0.24, 0.15][i] * C.gain);
      ctx.fillStyle = C.life;
      for (let k = 0; k < b.length; k += 2) ctx.fillRect(b[k] + 1, b[k + 1] + 1, s, s);
    });

    ctx.globalAlpha = 1; ctx.fillStyle = C.accent;
    for (let k = 0; k < family.length; k += 2) ctx.fillRect(family[k] + 1, family[k + 1] + 1, s, s);

    ctx.save();                                       // keep tracks off the words
    ctx.beginPath(); ctx.rect(0, 0, W, H);
    for (const h of texts) ctx.rect(h[0], h[1], h[2] - h[0], h[3] - h[1]);
    ctx.clip('evenodd');
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const t of tracks) {
      if (!t.q) continue;                             // neutrals are invisible, as in a real chamber
      ctx.globalAlpha = 0.9 * Math.max(0, 1 - t.done / 3.2);
      ctx.strokeStyle = t.q > 0 ? C.plus : C.minus;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([0.1, 3.4]);
      ctx.beginPath();
      ctx.moveTo(t.pts[0], t.pts[1]);
      for (let k = 2; k < t.pts.length; k += 2) ctx.lineTo(t.pts[k], t.pts[k + 1]);
      ctx.stroke();
      if (!t.done) { ctx.globalAlpha = 1; ctx.fillStyle = ctx.strokeStyle; ctx.fillRect(t.x - 1.5, t.y - 1.5, 3, 3); }
    }
    ctx.restore();

    if (heroOn && mode === 'name') {
      ctx.globalAlpha = 1;
      const gap = cell > 6 ? 1 : 0.5;
      for (const p of letters) {
        const off = Math.abs(p.x - p.hx) + Math.abs(p.y - p.hy);
        ctx.fillStyle = off > cell * 5 ? C.minus : off > cell * 1.1 ? C.accent : C.ink;
        ctx.fillRect(o.left + p.x, o.top + p.y, cell - gap, cell - gap);
      }
    }
    ctx.globalAlpha = 1;
  }

  function status() {
    document.dispatchEvent(new CustomEvent('field', { detail: { gen, pop, events, paused } }));
  }

  /* ---- loop ---- */
  function advance(ms) {
    const dt = ms / 1000;
    clock += ms; lifeClock += ms;
    if (lifeClock > LIFE_MS) { lifeClock = 0; stepLife(); status(); }
    if (clock > nextEvent) {
      nextEvent = clock + rnd(5500, 9000);
      if (scrollY < H * 0.7) collide(rnd(W * 0.45, W * 0.95), rnd(H * 0.12, H * 0.8), W < 700 ? 9 : 14);
    }
    stepTracks(dt);
    if (mode === 'name') stepLetters(dt);
  }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const ms = Math.min(now - last, 40); last = now;
    advance(ms); draw();
  }
  function start() { if (!raf && !paused && !still.matches) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  function stop() { cancelAnimationFrame(raf); raf = 0; }
  function frameOnce() { draw(); status(); }
  function setPaused(p) { paused = p; if (p) { stop(); frameOnce(); } else { start(); status(); } }

  function stillLife() {                              // reduced motion: one developed exposure
    settle();
    for (let i = 0; i < 50; i++) stepLife();
    if (!tracks.length) { collide(W * 0.74, H * 0.36, 18); for (let i = 0; i < 260; i++) stepTracks(0.016); }
    for (const t of tracks) t.done = 0.001;
    settle(); frameOnce();
  }

  /* ---- input ---- */
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const d = ptr.on ? Math.hypot(e.clientX - ptr.x, e.clientY - ptr.y) : 0;
    ptr.x = e.clientX; ptr.y = e.clientY; ptr.on = true;
    if (!raf) return;
    ptr.walked += d;
    if (ptr.walked > 70) {                             // a moving pointer ionises what it passes
      ptr.walked = 0;
      set(Math.floor(ptr.x / cell), Math.floor(ptr.y / cell));
      stamp('rpentomino', ptr.x / cell + rnd(-4, 4), ptr.y / cell + rnd(-4, 4), true);
      if (scrollY < H * 0.8) shoot(ptr.x, ptr.y, Math.random() < 0.5 ? 1 : -1, rnd(0, TAU), rnd(70, 190), 2.5);
    }
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { ptr.on = false; ptr.x = ptr.y = -9999; });
  document.addEventListener('click', (e) => {
    if (!raf || e.target.closest('a,button,input,.pane,.bar,.shell,summary')) return;
    collide(e.clientX, e.clientY, 18);
  });
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
  still.addEventListener('change', () => { if (still.matches) { stop(); stillLife(); } else start(); });
  let rz = 0;
  addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { layout(); if (!raf) { settle(); frameOnce(); } }, 80); });
  addEventListener('scroll', () => { if (!raf) draw(); }, { passive: true });

  window.Field = {
    collide: (n = 1) => { for (let i = 0; i < Math.min(n, 5); i++) collide(rnd(W * 0.2, W * 0.8), rnd(H * 0.15, H * 0.6), 16); if (!raf) frameOnce(); },
    evolve,
    seed: (n) => { if (!PATTERNS[n]) return false; stamp(n, n === 'gun' ? 2 : cols * 0.6, n === 'gun' ? 4 : rows * 0.3); if (!raf) frameOnce(); return true; },
    patterns: Object.keys(PATTERNS),
    recolour: () => { readColours(); if (!raf) draw(); },
    toggle: () => { setPaused(!paused); return paused; },
    get reduced() { return still.matches; },
  };

  const font = document.fonts ? document.fonts.load('11px "Departure Mono"', 'PAUL') : Promise.resolve();
  font.catch(() => {}).then(() => {
    readColours(); sampleName();
    if (!bitmap.pts.length) return;
    document.documentElement.classList.add('field-on');
    layout();
    if (still.matches) stillLife(); else { burstIntro(); start(); }
  });
})();
