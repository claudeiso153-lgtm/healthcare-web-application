(() => {
  const KEY = 'lifeline-theme', root = document.documentElement;
  let t = 'light';
  try { t = localStorage.getItem(KEY) || 'light'; } catch (e) {}
  root.dataset.theme = t;
  const svg = (c, d) => `<svg class="${c}" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const b = document.createElement('button');
  b.className = 'theme-toggle'; b.type = 'button'; b.setAttribute('aria-label', 'Switch between white and dark theme');
  b.innerHTML = '<i>' + svg('moon', '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/>') + svg('sun', '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M5 19l1.4-1.4M17.6 6.4 19 5"/>') + '</i>';
  addEventListener('DOMContentLoaded', () => {
    const host = document.querySelector('.nav-bar') || document.querySelector('.topbar-actions');
    if (host) host.append(b); else { b.classList.add('floating'); document.body.append(b); }
  });
  b.addEventListener('click', (e) => {
    const next = root.dataset.theme === 'light' ? 'dark' : 'light';
    const apply = () => { root.dataset.theme = next; try { localStorage.setItem(KEY, next); } catch (e) {} };
    if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return apply();
    const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const rad = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    document.startViewTransition(apply).ready.then(() => root.animate(
      { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${rad}px at ${x}px ${y}px)`] },
      { duration: 800, easing: 'cubic-bezier(.22,1,.36,1)', pseudoElement: '::view-transition-new(root)' })).catch(() => {});
  });
})();
