(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // 1. Splash: ECG draws, curtains split (once per session)
  let splashMs = 0;
  let seen = false;
  try { seen = !!sessionStorage.getItem('ll-splash'); sessionStorage.setItem('ll-splash', '1'); } catch (e) {}
  if (!RM && !seen) {
    const s = document.createElement('div');
    s.id = 'splash';
    s.innerHTML = '<div class="sp-in"><svg viewBox="0 0 460 80"><path d="M0,42 L150,42 L172,42 L188,30 L202,54 L222,6 L242,76 L258,34 L276,42 L460,42"/></svg><b>LIFELINE</b></div>';
    document.body.append(s);
    splashMs = 1500;
    setTimeout(() => s.classList.add('go'), 1250);
    setTimeout(() => s.remove(), 2400);
  }

  // 2. Hero headline: letter-by-letter entrance; LIFELINE gets a heartbeat
  const title = $('.hero-title');
  if (title && !RM) {
    let i = 0;
    const split = (node) => {
      if (node.nodeType === 3) {
        const f = document.createDocumentFragment();
        node.textContent.split(/(\s+)/).forEach((tok) => {
          if (!tok) return;
          if (/^\s+$/.test(tok)) { f.append(' '); return; }
          const w = document.createElement('span');
          w.style.cssText = 'display:inline-block;white-space:nowrap';
          [...tok].forEach((c) => {
            const s = document.createElement('span');
            s.className = 'ch'; s.textContent = c;
            s.style.setProperty('--i', i++); s.style.setProperty('--d', `${splashMs / 1000 + 0.15}s`);
            w.append(s);
          });
          f.append(w);
        });
        node.replaceWith(f);
      } else if (node.nodeType === 1 && !node.classList.contains('accent-gradient') && node.tagName !== 'BR') {
        [...node.childNodes].forEach(split);
      }
    };
    [...title.childNodes].forEach(split);
    title.classList.remove('reveal-hero');
    title.style.opacity = 1;
    const word = $('.accent-gradient', title), hero = $('#hero');
    setInterval(() => {
      if (document.hidden || scrollY > innerHeight) return;
      word.classList.remove('beat'); void word.offsetWidth; word.classList.add('beat');
      const r = word.getBoundingClientRect();
      hero.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
    }, 2600);
  }

  // 3. Cursor ring + button ripples
  if (!RM && matchMedia('(pointer:fine)').matches) {
    const ring = document.createElement('div');
    ring.className = 'cursor-ring';
    document.body.append(ring);
    let x = 0, y = 0, tx = 0, ty = 0;
    addEventListener('pointermove', (e) => {
      tx = e.clientX; ty = e.clientY;
      ring.classList.toggle('hot', !!e.target.closest('a,button,canvas,.compare-stage'));
    }, { passive: true });
    addEventListener('pointerdown', () => ring.classList.add('down'));
    addEventListener('pointerup', () => ring.classList.remove('down'));
    (function loop() { x += (tx - x) * 0.2; y += (ty - y) * 0.2; ring.style.transform = `translate(${x}px,${y}px)`; requestAnimationFrame(loop); })();
  }
  document.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('.btn-emerald,.btn-glass,.nav-cta,.preset-btn');
    if (!b) return;
    const r = b.getBoundingClientRect(), d = Math.max(r.width, r.height) * 2, el = document.createElement('i');
    el.className = 'rip';
    el.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
    b.append(el); setTimeout(() => el.remove(), 700);
  });

  // 4. Nav scroll-spy
  const links = $$('.nav-links a');
  const spy = new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) links.forEach((a) => a.classList.toggle('on', a.getAttribute('href') === `#${e.target.id}`));
  }), { rootMargin: '-45% 0px -50% 0px' });
  links.forEach((a) => { const t = $(a.getAttribute('href')); if (t) spy.observe(t); });

  // 5. Compare slider teases itself once, then yields to the user
  const stage = $('#compareStage');
  if (stage && !RM) {
    let stop = false;
    stage.addEventListener('pointerdown', () => { stop = true; });
    new IntersectionObserver(async (es, o) => {
      if (!es[0].isIntersecting) return;
      o.disconnect();
      await wait(500);
      for (const n of [86, 14, 50]) { if (stop) return; $(`[data-snap="${n}"]`)?.click(); await wait(1100); }
    }, { threshold: 0.6 }).observe(stage);
  }

  // 6. Mass-casualty surge: five cases, staggered
  const row = $('.preset-row');
  if (row) {
    const b = document.createElement('button');
    b.className = 'preset-btn surge'; b.type = 'button'; b.textContent = 'Mass casualty surge';
    row.prepend(b);
    b.addEventListener('click', async () => {
      b.disabled = true;
      for (const t of ['Trauma', 'Cardiac', 'Trauma', 'Respiratory', 'Trauma', 'Cardiac']) { $(`[data-spawn="${t}"]`)?.click(); await wait(420); }
      b.disabled = false;
    });
  }

  // 7. Golden hour: scroll drives the clock, ring and both timelines
  const gh = $('#golden');
  if (gh) {
    const ring = $('.pr', gh), wrap = $('.gh-ring', gh), clock = $('#ghClock'), lis = $$('li', gh);
    const C = 2 * Math.PI * 140;
    ring.parentNode.style.setProperty('--c', C);
    gh.style.setProperty('--c', C);
    const tick = () => {
      const r = gh.getBoundingClientRect(), p = Math.max(0, Math.min(1, -r.top / (r.height - innerHeight)));
      const m = Math.round(p * 60);
      ring.style.strokeDashoffset = C * (1 - p);
      clock.textContent = `${String(m).padStart(2, '0')}:00`;
      wrap.classList.toggle('late', m >= 42);
      lis.forEach((li) => li.classList.toggle('on', m >= Number(li.dataset.t)));
    };
    addEventListener('scroll', tick, { passive: true }); addEventListener('resize', tick); tick();
  }
})();
