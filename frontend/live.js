(() => {
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches, fine = matchMedia('(pointer:fine)').matches;
  const root = document.documentElement;
  addEventListener('DOMContentLoaded', () => {
    if (!document.querySelector('.nav-bar')) return;
    // scroll progress drives colour temperature of the aurora
    const sp = () => root.style.setProperty('--sp', (scrollY / Math.max(1, root.scrollHeight - innerHeight)).toFixed(3));
    addEventListener('scroll', sp, { passive: true }); sp();
    if (RM) return;
    const a = document.createElement('div'); a.id = 'aurora';
    a.innerHTML = '<i class="b1"></i><i class="b2"></i><i class="b3"></i><span class="grid"></span>';
    document.body.append(a);
    const B = [...a.querySelectorAll('i')];
    let mx = innerWidth * .6, my = innerHeight * .3, p = [[mx, my], [mx, my], [mx, my]];
    addEventListener('pointermove', (e) => { mx = e.clientX; my = e.clientY; root.style.setProperty('--mx', mx + 'px'); root.style.setProperty('--my', my + 'px'); }, { passive: true });
    const k = [.08, .04, .02], off = [[0, 0], [260, -140], [-300, 200]];
    (function loop(t) {
      const w = Math.sin(t / 2600) * 90, h = Math.cos(t / 3100) * 70;
      B.forEach((b, i) => { p[i][0] += (mx + off[i][0] + w * (i + 1) * .5 - p[i][0]) * k[i]; p[i][1] += (my + off[i][1] + h * (i + 1) * .5 - p[i][1]) * k[i];
        b.style.transform = `translate3d(${p[i][0]}px,${p[i][1]}px,0)`; });
      requestAnimationFrame(loop);
    })(0);
    if (!fine) return;
    // 3D tilt + glare on cards
    $$('.pillar-card,.cta-box,.radar-hud').forEach((el) => {
      el.classList.add('tilt');
      el.addEventListener('pointermove', (e) => { const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
        el.style.transition = 'transform .12s'; el.style.transform = `perspective(900px) rotateX(${(.5 - y) * 7}deg) rotateY(${(x - .5) * 9}deg) translateY(-4px)`;
        el.style.setProperty('--gx', x * 100 + '%'); el.style.setProperty('--gy', y * 100 + '%'); });
      el.addEventListener('pointerleave', () => { el.style.transition = 'transform .6s cubic-bezier(.22,1,.36,1)'; el.style.transform = ''; });
    });
    // magnetic buttons
    const mags = $$('.btn-emerald,.btn-glass,.nav-cta,.preset-btn');
    addEventListener('pointermove', (e) => mags.forEach((b) => { const r = b.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, d = Math.hypot(e.clientX - cx, e.clientY - cy);
      if (d < 90) { b.style.transition = 'transform .15s'; b.style.transform = `translate(${(e.clientX - cx) * .22}px,${(e.clientY - cy) * .3}px)`; }
      else if (b.style.transform) { b.style.transition = 'transform .5s cubic-bezier(.22,1,.36,1)'; b.style.transform = ''; } }), { passive: true });
  });
  function $$(s) { return [...document.querySelectorAll(s)]; }
})();
