(() => {
  const root = document.documentElement, KEY = 'lifeline-accent';
  const P = [['emerald','Emerald','#10b981','#6ee7b7'],['aurora','Aurora','#8b5cf6','#c4b5fd'],['ocean','Ocean','#0ea5e9','#7dd3fc'],['sunset','Sunset','#f97316','#fdba74'],['gold','Champagne','#d4a437','#f3dc9f']];
  const ACC = window.ACC = {};
  const read = () => { const cs = getComputedStyle(root), g = (k) => cs.getPropertyValue(k).trim();
    ACC.a1 = g('--a1'); ACC.a2 = g('--a2'); ACC.a3 = g('--a3'); ACC.h2 = g('--ac-2'); ACC.h3 = g('--ac-3'); };
  let cur = 'emerald';
  try { cur = localStorage.getItem(KEY) || 'emerald'; } catch (e) {}
  root.dataset.accent = cur; read();
  const set = (id, el) => {
    const go = () => { root.dataset.accent = id; read(); try { localStorage.setItem(KEY, id); } catch (e) {} mark(); };
    if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return go();
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const rad = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    document.startViewTransition(go).ready.then(() => root.animate(
      { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${rad}px at ${x}px ${y}px)`] },
      { duration: 900, easing: 'cubic-bezier(.22,1,.36,1)', pseudoElement: '::view-transition-new(root)' })).catch(() => {});
  };
  let dock, label;
  const mark = () => { if (!dock) return; [...dock.querySelectorAll('button')].forEach((b) => b.classList.toggle('on', b.dataset.id === root.dataset.accent));
    label.textContent = P.find((p) => p[0] === root.dataset.accent)[1]; dock.classList.add('flash'); clearTimeout(mark.t); mark.t = setTimeout(() => dock.classList.remove('flash'), 1600); };
  addEventListener('DOMContentLoaded', () => {
    if (!document.querySelector('.nav-bar')) return; // dock only on the landing page
    dock = document.createElement('div'); dock.className = 'dock'; dock.setAttribute('role', 'group'); dock.setAttribute('aria-label', 'Accent colour');
    P.forEach(([id, name, c1, c2]) => { const b = document.createElement('button'); b.type = 'button'; b.dataset.id = id; b.title = name; b.setAttribute('aria-label', name + ' accent');
      b.style.setProperty('--c1', c1); b.style.setProperty('--c2', c2); b.onclick = () => set(id, b); dock.append(b); });
    label = document.createElement('b'); dock.append(label); document.body.append(dock); mark();
    dock.classList.remove('flash');
  });
})();
