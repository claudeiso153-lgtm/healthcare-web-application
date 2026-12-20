(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // --------------------------------------------------------------------------
  // 1. Scroll Progress, Navbar State & Ambient Cursor Glow
  // --------------------------------------------------------------------------
  const scrollLine = $('#scrollLine');
  const navShell = $('#navShell');
  const cursorGlow = $('#cursorGlow');

  window.addEventListener('scroll', () => {
    const y = window.scrollY || 0;
    navShell?.classList.toggle('scrolled', y > 40);
    const max = document.documentElement.scrollHeight - window.innerHeight;
    if (scrollLine && max > 0) {
      scrollLine.style.width = `${Math.min(100, (y / max) * 100)}%`;
    }
  }, { passive: true });

  if (!reducedMotion && cursorGlow) {
    let gx = window.innerWidth / 2;
    let gy = window.innerHeight * 0.25;
    let tx = gx;
    let ty = gy;
    window.addEventListener('pointermove', (e) => {
      tx = e.clientX;
      ty = e.clientY;
    }, { passive: true });
    (function loopGlow() {
      gx += (tx - gx) * 0.08;
      gy += (ty - gy) * 0.08;
      cursorGlow.style.left = `${gx}px`;
      cursorGlow.style.top = `${gy}px`;
      requestAnimationFrame(loopGlow);
    })();
  }

  // Magnetic buttons
  if (!reducedMotion) {
    $$('.magnetic').forEach((btn) => {
      btn.addEventListener('pointermove', (e) => {
        const r = btn.getBoundingClientRect();
        const x = (e.clientX - r.left - r.width / 2) * 0.16;
        const y = (e.clientY - r.top - r.height / 2) * 0.2;
        btn.style.transform = `translate(${x.toFixed(1)}px, ${(y - 2).toFixed(1)}px)`;
      });
      btn.addEventListener('pointerleave', () => {
        btn.style.transform = '';
      });
    });

    // 3D tilt capability cards
    $$('.tilt-card').forEach((card) => {
      card.addEventListener('pointermove', (e) => {
        const r = card.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width - 0.5;
        const py = (e.clientY - r.top) / r.height - 0.5;
        card.style.transform = `perspective(900px) rotateX(${(-py * 7).toFixed(2)}deg) rotateY(${(px * 8).toFixed(2)}deg) translateY(-4px)`;
      });
      card.addEventListener('pointerleave', () => {
        card.style.transform = '';
      });
    });
  }

  // Scroll Reveal
  const revealObs = new IntersectionObserver((entries, obs) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('in-view');
        obs.unobserve(entry.target);
      }
    });
  }, { threshold: 0.14 });
  $$('.reveal').forEach((el) => revealObs.observe(el));

  // --------------------------------------------------------------------------
  // 2. Hero Interactive Particle Mesh Canvas + Click Shockwaves
  // --------------------------------------------------------------------------
  const heroCanvas = $('#heroCanvas');
  if (heroCanvas) {
    const ctx = heroCanvas.getContext('2d');
    let w = 0;
    let h = 0;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    const mouse = { x: -9999, y: -9999 };
    const nodes = [];
    const pulses = [];

    function resizeHero() {
      w = heroCanvas.clientWidth;
      h = heroCanvas.clientHeight;
      heroCanvas.width = w * dpr;
      heroCanvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function initNodes() {
      nodes.length = 0;
      const count = Math.min(68, Math.max(28, Math.floor((w * h) / 18000)));
      for (let i = 0; i < count; i++) {
        nodes.push({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: (Math.random() - 0.5) * 0.45,
          vy: (Math.random() - 0.5) * 0.45,
          r: Math.random() * 1.8 + 1.1,
          hub: i % 9 === 0
        });
      }
    }

    function fireShockwave(x, y, color = ACC.a2) {
      pulses.push({ x, y, r: 6, maxR: Math.max(w, h) * 0.34, alpha: 0.85, color });
    }

    resizeHero();
    initNodes();
    window.addEventListener('resize', () => { resizeHero(); initNodes(); });

    const heroEl = $('#hero');
    heroEl?.addEventListener('pointermove', (e) => {
      const rect = heroCanvas.getBoundingClientRect();
      mouse.x = e.clientX - rect.left;
      mouse.y = e.clientY - rect.top;
    });
    heroEl?.addEventListener('pointerleave', () => {
      mouse.x = -9999;
      mouse.y = -9999;
    });
    heroEl?.addEventListener('click', (e) => {
      if (e.target.closest('a, button')) return;
      const rect = heroCanvas.getBoundingClientRect();
      fireShockwave(e.clientX - rect.left, e.clientY - rect.top, ACC.a2);
    });

    function drawHero() {
      ctx.clearRect(0, 0, w, h);

      // Update & draw nodes
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        if (!reducedMotion) {
          a.x += a.vx;
          a.y += a.vy;
          if (a.x < 0 || a.x > w) a.vx *= -1;
          if (a.y < 0 || a.y > h) a.vy *= -1;

          // Subtle magnetic pull toward cursor
          const dx = mouse.x - a.x;
          const dy = mouse.y - a.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 170 && dist > 1) {
            a.x += (dx / dist) * 0.25;
            a.y += (dy / dist) * 0.25;
          }
        }

        // Connect neighbors
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d < 138) {
            const alpha = (1 - d / 138) * 0.22;
            ctx.strokeStyle = `rgba(${ACC.a2}, ${alpha.toFixed(3)})`;
            ctx.lineWidth = 0.9;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }

        // Connect to cursor
        const dm = Math.hypot(a.x - mouse.x, a.y - mouse.y);
        if (dm < 175) {
          ctx.strokeStyle = `rgba(${ACC.a3}, ${((1 - dm / 175) * 0.48).toFixed(3)})`;
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(mouse.x, mouse.y);
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(a.x, a.y, a.hub ? a.r + 1.5 : a.r, 0, Math.PI * 2);
        ctx.fillStyle = a.hub ? `rgba(${ACC.a3}, 0.85)` : `rgba(${ACC.a2}, 0.48)`;
        ctx.fill();
        if (a.hub) {
          ctx.beginPath();
          ctx.arc(a.x, a.y, 7, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(${ACC.a2}, 0.22)`;
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }

      // Shockwaves
      for (let i = pulses.length - 1; i >= 0; i--) {
        const p = pulses[i];
        p.r += 4.2;
        p.alpha *= 0.962;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${p.color}, ${p.alpha.toFixed(3)})`;
        ctx.lineWidth = 2;
        ctx.stroke();
        if (p.alpha < 0.02 || p.r > p.maxR) pulses.splice(i, 1);
      }

      requestAnimationFrame(drawHero);
    }
    drawHero();

    // "Simulate Emergency" hero button fires crimson shockwave & scrolls to Radar
    $('#triggerRadarBtn')?.addEventListener('click', () => {
      fireShockwave(w / 2, h / 2, '244,63,94');
      setTimeout(() => {
        $('#radar')?.scrollIntoView({ behavior: 'smooth' });
        setTimeout(() => spawnEmergency(undefined, undefined, 'Trauma'), 550);
      }, 280);
    });
  }

  // Subtle live BPM jitter
  const pulseRateEl = $('#heroPulseRate');
  if (pulseRateEl) {
    setInterval(() => {
      const bpm = 69 + Math.floor(Math.random() * 8);
      pulseRateEl.textContent = `${bpm} BPM · 4 HOSPITALS LINKED · 5 UNITS`;
    }, 2600);
  }

  // --------------------------------------------------------------------------
  // 3. Interactive Drag Comparison Slider (Collapse vs LIFELINE)
  // --------------------------------------------------------------------------
  const compareStage = $('#compareStage');
  const layerBefore = $('#layerBefore');
  const compareDivider = $('#compareDivider');
  let sliderPct = 48;
  let dragging = false;

  function setSlider(pct) {
    sliderPct = Math.max(8, Math.min(92, pct));
    if (layerBefore) layerBefore.style.clipPath = `inset(0 ${100 - sliderPct}% 0 0)`;
    if (compareDivider) {
      compareDivider.style.left = `${sliderPct}%`;
      compareDivider.setAttribute('aria-valuenow', String(Math.round(sliderPct)));
    }
    $$('.cq-btn').forEach((btn) => {
      const snap = Number(btn.dataset.snap);
      btn.classList.toggle('active', Math.abs(snap - sliderPct) < 12);
    });
  }

  function updateFromClientX(clientX) {
    if (!compareStage) return;
    const rect = compareStage.getBoundingClientRect();
    setSlider(((clientX - rect.left) / rect.width) * 100);
  }

  compareStage?.addEventListener('pointerdown', (e) => {
    dragging = true;
    compareStage.setPointerCapture(e.pointerId);
    updateFromClientX(e.clientX);
  });
  compareStage?.addEventListener('pointermove', (e) => {
    if (dragging) updateFromClientX(e.clientX);
  });
  compareStage?.addEventListener('pointerup', () => { dragging = false; });
  compareStage?.addEventListener('pointercancel', () => { dragging = false; });

  compareDivider?.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') setSlider(sliderPct - 6);
    if (e.key === 'ArrowRight') setSlider(sliderPct + 6);
  });

  $$('.cq-btn').forEach((btn) => {
    btn.addEventListener('click', () => setSlider(Number(btn.dataset.snap)));
  });
  setSlider(48);

  // --------------------------------------------------------------------------
  // 4. Interactive Live Dispatch Radar Sandbox
  // --------------------------------------------------------------------------
  const radarCanvas = $('#radarCanvas');
  const rctx = radarCanvas?.getContext('2d');
  let rw = 640;
  let rh = 460;
  let rdpr = Math.min(window.devicePixelRatio || 1, 2);

  let dispatchedCount = 0;
  let openBedsCount = 96;
  let handoffsCount = 0;
  let caseSeq = 2407;

  const hospitals = [
    { id: 'H-101', name: 'Harbourview General', nx: 0.50, ny: 0.48, beds: 42, spec: ['Trauma', 'Cardiac', 'Respiratory'] },
    { id: 'H-102', name: 'St. Catherine Centre', nx: 0.78, ny: 0.40, beds: 18, spec: ['Respiratory', 'Cardiac'] },
    { id: 'H-103', name: 'Northgate Multi', nx: 0.32, ny: 0.23, beds: 27, spec: ['Trauma', 'Respiratory'] },
    { id: 'H-104', name: 'Riverside Community', nx: 0.21, ny: 0.69, beds: 9, spec: ['Respiratory', 'Trauma'] }
  ];

  const units = [
    { id: 'AMB-01', nx: 0.44, ny: 0.66, homeX: 0.44, homeY: 0.66, busy: false, phase: 'idle', target: null, hospital: null, caseId: null, type: null, t: 0, startX: 0.44, startY: 0.66 },
    { id: 'AMB-02', nx: 0.62, ny: 0.24, homeX: 0.62, homeY: 0.24, busy: false, phase: 'idle', target: null, hospital: null, caseId: null, type: null, t: 0, startX: 0.62, startY: 0.24 },
    { id: 'AMB-03', nx: 0.26, ny: 0.44, homeX: 0.26, homeY: 0.44, busy: false, phase: 'idle', target: null, hospital: null, caseId: null, type: null, t: 0, startX: 0.26, startY: 0.44 },
    { id: 'AMB-04', nx: 0.76, ny: 0.68, homeX: 0.76, homeY: 0.68, busy: false, phase: 'idle', target: null, hospital: null, caseId: null, type: null, t: 0, startX: 0.76, startY: 0.68 },
    { id: 'AMB-05', nx: 0.56, ny: 0.80, homeX: 0.56, homeY: 0.80, busy: false, phase: 'idle', target: null, hospital: null, caseId: null, type: null, t: 0, startX: 0.56, startY: 0.80 }
  ];

  const emergencies = []; // { id, type, nx, ny, age, resolved, color, hospital }

  function resizeRadar() {
    if (!radarCanvas) return;
    rw = radarCanvas.clientWidth || 640;
    rh = radarCanvas.clientHeight || 460;
    radarCanvas.width = rw * rdpr;
    radarCanvas.height = rh * rdpr;
    rctx.setTransform(rdpr, 0, 0, rdpr, 0, 0);
  }
  resizeRadar();
  window.addEventListener('resize', resizeRadar);

  function addFeed(tag, text, isAlert = false) {
    const feed = $('#hudFeed');
    if (!feed) return;
    const item = document.createElement('div');
    item.className = `feed-item${isAlert ? ' alert' : ''}`;
    item.innerHTML = `<span>[${tag}]</span> ${text}`;
    feed.prepend(item);
    while (feed.children.length > 8) feed.lastElementChild.remove();
  }

  function updateRadarHUD(badge, title, desc, hubText, isAlert = false) {
    const b = $('#hacBadge');
    const t = $('#hacTitle');
    const d = $('#hacDesc');
    const g = $('#hacGrid');
    const readyCount = units.filter((u) => !u.busy).length;

    if (b) { b.textContent = badge; b.className = `hac-badge mono${isAlert ? ' alert' : ''}`; }
    if (t) t.textContent = title;
    if (d) d.textContent = desc;
    if (g) g.innerHTML = `<div><span>MATCHED HUB</span><strong>${hubText}</strong></div><div><span>UNITS READY</span><strong>${readyCount} / 5 Active</strong></div>`;

    const hd = $('#hudDispatched');
    const hb = $('#hudBeds');
    const hs = $('#hudSaved');
    if (hd) hd.textContent = String(dispatchedCount);
    if (hb) hb.textContent = String(openBedsCount);
    if (hs) hs.textContent = String(handoffsCount);
  }

  function spawnEmergency(nx, ny, type = 'Trauma') {
    const x = typeof nx === 'number' ? Math.max(0.08, Math.min(0.92, nx)) : 0.14 + Math.random() * 0.72;
    const y = typeof ny === 'number' ? Math.max(0.12, Math.min(0.86, ny)) : 0.16 + Math.random() * 0.68;
    const caseId = `LF-${caseSeq++}`;
    const color = type === 'Cardiac' ? '#f59e0b' : type === 'Respiratory' ? ACC.h2 : '#f43f5e';

    // Pick nearest matching hospital with beds
    const candidates = hospitals.filter((h) => h.spec.includes(type) && h.beds > 0);
    const pool = candidates.length ? candidates : hospitals;
    const matched = pool.reduce((best, cur) => {
      const db = Math.hypot(best.nx - x, best.ny - y);
      const dc = Math.hypot(cur.nx - x, cur.ny - y);
      return dc < db ? cur : best;
    });

    const em = { id: caseId, type, nx: x, ny: y, age: 0, resolved: false, color, hospital: matched };
    emergencies.push(em);

    // Find nearest available ambulance
    const freeUnits = units.filter((u) => !u.busy);
    if (!freeUnits.length) {
      addFeed('WARN', `${caseId} (${type}) queued — all 5 units currently deployed.`, true);
      updateRadarHUD('QUEUE FULL · WAITING', `${caseId} · ${type}`, `All ambulances are en route. Will auto-dispatch on next handoff.`, matched.name, true);
      return;
    }

    const unit = freeUnits.reduce((best, cur) => {
      const db = Math.hypot(best.nx - x, best.ny - y);
      const dc = Math.hypot(cur.nx - x, cur.ny - y);
      return dc < db ? cur : best;
    });

    unit.busy = true;
    unit.phase = 'toEmergency';
    unit.target = em;
    unit.hospital = matched;
    unit.caseId = caseId;
    unit.type = type;
    unit.startX = unit.nx;
    unit.startY = unit.ny;
    unit.t = 0;

    dispatchedCount += 1;
    if (openBedsCount > 0) openBedsCount -= 1;

    addFeed('PING', `${caseId} ${type} detected → locked ${matched.name} (${unit.id} launched).`, true);
    updateRadarHUD(`${caseId} · DISPATCHED`, `${type} Response Active`, `${unit.id} launched toward emergency ping. Bed reserved at ${matched.name}.`, matched.name, true);
  }

  function drawRadar() {
    if (!rctx) return;
    rctx.clearRect(0, 0, rw, rh);
    const cx = rw / 2;
    const cy = rh / 2;
    const maxR = Math.min(rw, rh) * 0.44;

    // Concentric radar rings & crosshairs
    rctx.strokeStyle = `rgba(${ACC.a2}, 0.14)`;
    rctx.lineWidth = 1;
    [0.33, 0.66, 1].forEach((f) => {
      rctx.beginPath();
      rctx.arc(cx, cy, maxR * f, 0, Math.PI * 2);
      rctx.stroke();
    });
    rctx.strokeStyle = `rgba(${ACC.a2}, 0.08)`;
    rctx.beginPath();
    rctx.moveTo(0, cy); rctx.lineTo(rw, cy);
    rctx.moveTo(cx, 0); rctx.lineTo(cx, rh);
    rctx.stroke();

    // Update ambulances & draw active dispatch paths
    units.forEach((u) => {
      if (u.busy && u.target) {
        u.t += u.phase === 'toEmergency' ? 0.011 : 0.0095;
        const clamped = Math.min(1, u.t);
        const eased = clamped < 0.5 ? 2 * clamped * clamped : 1 - Math.pow(-2 * clamped + 2, 2) / 2;

        const destX = u.phase === 'toEmergency' ? u.target.nx : u.hospital.nx;
        const destY = u.phase === 'toEmergency' ? u.target.ny : u.hospital.ny;

        // Draw dashed route arc
        rctx.save();
        rctx.setLineDash([5, 6]);
        rctx.strokeStyle = u.phase === 'toEmergency' ? 'rgba(244, 63, 94, 0.65)' : `rgba(${ACC.a2}, 0.72)`;
        rctx.lineWidth = 1.8;
        rctx.beginPath();
        rctx.moveTo(u.nx * rw, u.ny * rh);
        rctx.lineTo(destX * rw, destY * rh);
        rctx.stroke();
        rctx.restore();

        u.nx = u.startX + (destX - u.startX) * eased;
        u.ny = u.startY + (destY - u.startY) * eased;

        if (clamped >= 1) {
          if (u.phase === 'toEmergency') {
            u.phase = 'toHospital';
            u.startX = u.nx;
            u.startY = u.ny;
            u.t = 0;
            u.target.resolved = true;
            addFeed('PICKUP', `${u.id} reached ${u.caseId} — transporting to ${u.hospital.name}.`);
          } else {
            handoffsCount += 1;
            addFeed('HANDOFF', `${u.caseId} arrived at ${u.hospital.name}. ${u.id} ready.`);
            u.busy = false;
            u.phase = 'idle';
            const finishedName = u.hospital.name;
            const finishedCase = u.caseId;
            u.target = null;
            u.hospital = null;
            updateRadarHUD('HANDOFF CONFIRMED', `${finishedCase} Stabilized`, `Arrived at ${finishedName}. ${u.id} is back online for new emergencies.`, finishedName, false);
          }
        }
      }
    });

    // Draw emergencies (ripples)
    for (let i = emergencies.length - 1; i >= 0; i--) {
      const e = emergencies[i];
      e.age += 1;
      const ex = e.nx * rw;
      const ey = e.ny * rh;
      if (!e.resolved) {
        const ring = (e.age % 60) / 60;
        rctx.beginPath();
        rctx.arc(ex, ey, 6 + ring * 28, 0, Math.PI * 2);
        rctx.strokeStyle = `rgba(244, 63, 94, ${(1 - ring) * 0.8})`;
        rctx.lineWidth = 2;
        rctx.stroke();

        rctx.beginPath();
        rctx.arc(ex, ey, 5, 0, Math.PI * 2);
        rctx.fillStyle = e.color;
        rctx.fill();

        rctx.font = '600 10px "JetBrains Mono", monospace';
        rctx.fillStyle = '#fecdd3';
        rctx.textAlign = 'center';
        rctx.fillText(e.id, ex, ey - 12);
      } else if (e.age > 400) {
        emergencies.splice(i, 1);
      }
    }

    // Draw hospitals
    hospitals.forEach((h) => {
      const hx = h.nx * rw;
      const hy = h.ny * rh;

      const grad = rctx.createRadialGradient(hx, hy, 2, hx, hy, 28);
      grad.addColorStop(0, `rgba(${ACC.a2}, 0.35)`);
      grad.addColorStop(1, `rgba(${ACC.a2}, 0)`);
      rctx.fillStyle = grad;
      rctx.beginPath();
      rctx.arc(hx, hy, 28, 0, Math.PI * 2);
      rctx.fill();

      rctx.fillStyle = '#062016';
      rctx.strokeStyle = ACC.h2;
      rctx.lineWidth = 2;
      rctx.beginPath();
      rctx.arc(hx, hy, 12, 0, Math.PI * 2);
      rctx.fill();
      rctx.stroke();

      // Medical cross
      rctx.strokeStyle = ACC.h3;
      rctx.lineWidth = 2;
      rctx.beginPath();
      rctx.moveTo(hx - 4.5, hy); rctx.lineTo(hx + 4.5, hy);
      rctx.moveTo(hx, hy - 4.5); rctx.lineTo(hx, hy + 4.5);
      rctx.stroke();

      rctx.font = '600 10.5px "Manrope", sans-serif';
      rctx.fillStyle = '#d1fae5';
      rctx.textAlign = 'center';
      rctx.fillText(h.name, hx, hy + 26);
    });

    // Draw ambulances
    units.forEach((u) => {
      const ux = u.nx * rw;
      const uy = u.ny * rh;

      rctx.beginPath();
      rctx.arc(ux, uy, u.busy ? 6.5 : 5.5, 0, Math.PI * 2);
      rctx.fillStyle = u.busy ? '#fbbf24' : '#22d3ee';
      rctx.fill();
      rctx.lineWidth = 1.5;
      rctx.strokeStyle = '#040a08';
      rctx.stroke();

      rctx.font = '600 9px "JetBrains Mono", monospace';
      rctx.fillStyle = u.busy ? '#fde68a' : '#a5f3fc';
      rctx.textAlign = 'center';
      rctx.fillText(u.id, ux, uy - 10);
    });

    requestAnimationFrame(drawRadar);
  }

  if (radarCanvas) {
    drawRadar();
    radarCanvas.addEventListener('click', (e) => {
      const rect = radarCanvas.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width;
      const ny = (e.clientY - rect.top) / rect.height;
      const types = ['Trauma', 'Cardiac', 'Respiratory'];
      spawnEmergency(nx, ny, types[Math.floor(Math.random() * types.length)]);
    });
  }

  $$('[data-spawn]').forEach((btn) => {
    btn.addEventListener('click', () => spawnEmergency(undefined, undefined, btn.dataset.spawn));
  });

  $('#clearRadarBtn')?.addEventListener('click', () => {
    emergencies.length = 0;
    dispatchedCount = 0;
    openBedsCount = 96;
    handoffsCount = 0;
    units.forEach((u) => {
      u.busy = false;
      u.phase = 'idle';
      u.nx = u.homeX;
      u.ny = u.homeY;
      u.target = null;
      u.hospital = null;
    });
    const feed = $('#hudFeed');
    if (feed) {
      feed.innerHTML = `<div class="feed-item"><span>[SYS]</span> Radar reset — all 5 units returned to standby.</div>`;
    }
    updateRadarHUD('STANDBY · READY', 'Awaiting emergency ping', 'Click anywhere on the tactical radar or pick a preset button to launch a real-time simulated rescue.', '4 Online', false);
  });
})();
