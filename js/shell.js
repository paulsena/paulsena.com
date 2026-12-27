/* Status bar, theme, photo albums and the little shell. */
(() => {
  'use strict';
  const $ = (s) => document.querySelector(s), root = document.documentElement;
  root.classList.add('js');
  const F = () => window.Field;

  /* Email is assembled here so it isn't sitting in the page source. */
  const mail = ['paulsena', 'gmail.com'].join('@');
  const m = $('#mail'); m.href = 'mailto:' + mail; m.textContent = mail;

  /* ---- status bar ---- */
  const stats = $('#stats'), bPause = $('#b-pause'), bTheme = $('#b-theme'), bShell = $('#b-shell');
  document.addEventListener('field', ({ detail: d }) => {
    stats.textContent = `gen ${d.gen}  pop ${d.pop}  events ${d.events}`;
    bPause.textContent = d.paused ? 'resume' : 'pause';
  });
  const nameTheme = () => { bTheme.textContent = root.dataset.theme === 'dark' ? 'light' : 'dark'; bTheme.setAttribute('aria-label', `Switch to ${bTheme.textContent} theme`); };
  function theme(t) {
    root.dataset.theme = t || (root.dataset.theme === 'dark' ? 'light' : 'dark');
    try { localStorage.setItem('theme', root.dataset.theme); } catch (e) { /* private mode */ }
    nameTheme(); if (F()) F().recolour();
  }
  nameTheme();
  bPause.onclick = () => F() && F().toggle();
  bTheme.onclick = () => theme();

  const tabs = [...document.querySelectorAll('.bar nav a')];
  function mark() {
    let cur = 'top';
    for (const a of tabs) { const el = $(a.hash); if (el && !el.hidden && el.getBoundingClientRect().top < innerHeight * 0.45) cur = a.hash.slice(1); }
    if (innerHeight + scrollY >= document.body.scrollHeight - 4) cur = 'contact';
    for (const a of tabs) a.hash === '#' + cur ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current');
  }
  addEventListener('scroll', mark, { passive: true }); mark();

  /* ---- shell ---- */
  const shell = $('#shell'), out = $('#shell-out'), input = $('#shell-in');
  const LINKS = {
    safeterrainiq: 'https://safeterrainiq.paulsena.workers.dev/', 'beer-pong': 'https://paulsena.github.io/beer-pong/',
    'ski-free': 'https://paulsena.github.io/Ski-Free-Or-Die/', setlist: 'https://github.com/paulsena/the-asheville-setlist',
    chatbot: 'https://github.com/paulsena/chatbot-persona', windrose: 'https://github.com/paulsena/windrose-server-monitor',
    aoe2: 'https://aoe.paulsena.com/', 'mardi-gras': 'https://www.ashevillemardigras.org/',
    github: 'https://github.com/paulsena', linkedin: 'https://www.linkedin.com/in/paulsena', resume: 'Paul%20Senatillaka%20Online%20Resume.pdf',
  };
  const SECTIONS = ['about', 'work', 'skills', 'projects', 'reviews', 'photos', 'contact'];
  const log = [];
  let at = 0, greeted = false;

  function say(text, cls) { const p = document.createElement('p'); if (cls) p.className = cls; p.textContent = text; out.append(p); out.scrollTop = out.scrollHeight; }
  function show(id) { const el = $('#' + id); if (!el || el.hidden) return false; el.scrollIntoView(); return true; }
  const LIFE = 'The field isn’t running in this browser.';

  const CMDS = {
    help: ['list the commands', () => say(Object.entries(CMDS).filter(([, c]) => c[0]).map(([n, c]) => n.padEnd(10) + c[0]).join('\n'))],
    whoami: ['the short version', () => say('Paul Senatillaka. Senior software engineer at CrowdStrike, in Asheville, NC.\nBackend services, APIs, data pipelines, cloud security. Bass guitar.')],
    ls: ['list sections, or: ls projects', (a) => say(/^(~\/)?projects\/?$/.test(a[0] || '') ? Object.keys(LINKS).slice(0, 8).join('  ') : SECTIONS.join('  '))],
    cat: ['go to a section, like: cat work', (a) => { const s = (a[0] || '').replace(/\.\w+$/, ''); if (!s) say('usage: cat <section>', 'err'); else if (SECTIONS.includes(s)) show(s) ? say(`Showing ${s}.`) : say(`cat: ${a[0]}: nothing here yet`, 'err'); else say(`cat: ${a[0]}: No such file or directory`, 'err'); }],
    open: ['open a project or link, like: open beer-pong', (a) => { const u = Object.hasOwn(LINKS, a[0]) && LINKS[a[0]]; if (u) { say(`Opening ${a[0]}.`); window.open(u, '_blank', 'noopener'); } else say(`open: try one of: ${Object.keys(LINKS).join(', ')}`, 'err'); }],
    resume: ['open the PDF', () => CMDS.open[1](['resume'])],
    mail: ['how to reach me', () => say(mail)],
    collide: ['smash particles, like: collide 3', (a) => { if (!F()) return say(LIFE, 'err'); F().collide(Math.max(1, parseInt(a[0], 10) || 1)); say('Tracks where charged particles went. Gaps where neutral ones did.'); }],
    evolve: ['run my name through Conway’s rules', () => { if (!F()) return say(LIFE, 'err'); say('A cell lives with 2 or 3 neighbours. An empty one fills with exactly 3.'); F().evolve(); }],
    seed: ['add a Life pattern, like: seed gun', (a) => { if (!F()) return say(LIFE, 'err'); if (F().seed(a[0])) say(`Planted: ${a[0]}.`); else say(`seed: try one of: ${F().patterns.join(', ')}`, 'err'); }],
    pause: ['stop or restart the background', () => { if (F()) say(F().toggle() ? 'Paused.' : 'Running.'); }],
    theme: ['switch between dark and light', () => { theme(); say(`Theme: ${root.dataset.theme}`); }],
    clear: ['clear the screen', () => out.replaceChildren()],
    exit: ['close the shell', () => toggle(false)],
    git: ['', (a) => (a[0] === 'log' ? (show('work'), say('Showing work.')) : say('git: only `git log` works here', 'err'))],
    gh: ['', () => { show('reviews'); say('Showing reviews.'); }],
    sudo: ['', (a) => say(a.join(' ') === 'consult paul' ? `Permission granted. Write to ${mail}` : 'paul is not in the sudoers file. Try: sudo consult paul', a.join(' ') === 'consult paul' ? '' : 'err')],
    vim: ['', () => say('You’re in vim now. Just kidding. You can still type exit.')],
    rm: ['', () => say('rm: nice try', 'err')],
    pwd: ['', () => say('/home/paul')],
    echo: ['', (a) => say(a.join(' '))],
    history: ['', () => say(log.join('\n'))],
  };

  function run(line) {
    line = line.trim();
    say('$ ' + line, 'cmd');
    if (!line) return;
    log.push(line); at = log.length;
    const [c, ...a] = line.replace(/^\.\//, '').split(/\s+/);
    const name = c.toLowerCase();
    if (Object.hasOwn(CMDS, name)) CMDS[name][1](a); else say(`${c}: command not found. Try help.`, 'err');
  }
  function toggle(open) {
    shell.hidden = !open; bShell.setAttribute('aria-expanded', open);
    if (open) { if (!greeted) { greeted = true; say('Type help to see what works here. Tab completes, up arrow goes back.'); } input.focus({ preventScroll: true }); } else bShell.focus({ preventScroll: true });
  }
  bShell.onclick = () => toggle(shell.hidden);
  $('#shell-close').onclick = () => toggle(false);
  $('#shell-form').onsubmit = (e) => { e.preventDefault(); const v = input.value; input.value = ''; run(v); };
  input.onkeydown = (e) => {
    if (e.key === 'ArrowUp' && at > 0) { e.preventDefault(); input.value = log[--at]; }
    else if (e.key === 'ArrowDown') { e.preventDefault(); at = Math.min(at + 1, log.length); input.value = log[at] || ''; }
    else if (e.key === 'Tab' && input.value && !e.shiftKey) {
      const w = input.value.split(' '), last = w[w.length - 1];
      const pool = w.length === 1 ? Object.keys(CMDS) : ({ cat: SECTIONS, open: Object.keys(LINKS), seed: F() ? F().patterns : [] })[w[0]] || [];
      const hit = pool.filter((x) => x.startsWith(last));
      if (hit.length) { e.preventDefault(); if (hit.length === 1) { w[w.length - 1] = hit[0]; input.value = w.join(' ') + ' '; } else say(hit.join('  ')); }
    } else if (e.key === 'l' && e.ctrlKey) { e.preventDefault(); out.replaceChildren(); }
  };
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !shell.hidden) return toggle(false);
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input,textarea,dialog')) return;
    if (e.key === '/') { e.preventDefault(); toggle(true); }
  });
  document.querySelectorAll('[data-run]').forEach((b) => { b.onclick = () => F() && F().evolve(); });

  /* ---- photos: written by tools/photos.mjs; the section stays hidden until there are some ---- */
  fetch('photos/albums.json').then((r) => (r.ok ? r.json() : [])).then((albums) => {
    if (!albums.length) return;
    const box = $('#albums'), all = [];
    const view = document.createElement('dialog'); view.className = 'viewer'; view.setAttribute('aria-label', 'Photo');
    const big = new Image(), row = document.createElement('div'), note = document.createElement('p'); let i = 0;
    const go = (n) => { i = (n + all.length) % all.length; big.src = all[i].large; big.alt = all[i].alt; note.textContent = all[i].note; };
    for (const [label, fn] of [['previous', () => go(i - 1)], ['close', () => view.close()], ['next', () => go(i + 1)]]) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'btn'; b.textContent = label; b.onclick = fn; row.append(b);
    }
    view.append(big, note, row); document.body.append(view);
    view.onclick = (e) => { if (e.target === view) view.close(); };
    view.onkeydown = (e) => { if (e.key === 'ArrowLeft') go(i - 1); if (e.key === 'ArrowRight') go(i + 1); };
    for (const al of albums) {
      const d = document.createElement('li'), h = document.createElement('h3'), w = document.createElement('p'), g = document.createElement('div');
      w.className = 'when'; w.textContent = al.when;
      for (const { label, url } of al.links || []) {
        const a = document.createElement('a'), to = document.createElement('span');
        a.href = url; a.textContent = label || 'full album'; to.className = 'vh'; to.textContent = `: ${al.title}, on Google Photos`; a.append(to); w.append(a);
      } g.className = 'shots'; h.textContent = al.title;
      al.photos.forEach((p) => {
        const n = all.push({ large: p.large, alt: p.alt, note: `${al.title}, ${al.when}` }) - 1;
        const b = document.createElement('button'), im = new Image(p.w, p.h);
        b.type = 'button'; b.style.setProperty('--r', (p.w / p.h).toFixed(3));
        im.loading = 'lazy'; im.src = p.small; im.alt = all[n].alt;
        b.append(im); b.onclick = () => { go(n); view.showModal(); }; g.append(b);
      });
      d.append(h, w, g); box.append(d);
    }
    $('#photos').hidden = false; $('.bar a[href="#photos"]').hidden = false;
    if (location.hash === '#photos') show('photos');
  }).catch(() => {});
})();
