(() => {
  // Count-up on dashboard KPIs whenever their value changes
  const ids = ['statPatients', 'statBeds', 'statAmbulances', 'statLowStock'];
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let busy = false;
  const run = (el) => {
    const to = parseInt(el.textContent, 10);
    if (isNaN(to) || busy || RM) return;
    busy = true; el.classList.remove('tick'); void el.offsetWidth; el.classList.add('tick');
    const t0 = performance.now();
    (function f(t) {
      const k = Math.min(1, (t - t0) / 700);
      el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3)));
      if (k < 1) requestAnimationFrame(f); else { el.textContent = to; busy = false; }
    })(t0);
  };
  addEventListener('DOMContentLoaded', () => ids.forEach((id) => {
    const el = document.getElementById(id);
    if (el) new MutationObserver(() => run(el)).observe(el, { childList: true, characterData: true, subtree: true });
  }));
})();
