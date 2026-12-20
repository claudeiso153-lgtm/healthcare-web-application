(() => {
  'use strict';

  // ---------------------------------------------------------------------------
  // LIFELINE dashboard — connected to the MedLink backend (see api.js).
  // All records now live on the server; nothing is stored in localStorage except
  // the sign-in token.
  // ---------------------------------------------------------------------------

  const API = window.LifelineAPI;
  const POLL_MS = 20000;
  const DEFAULT_COORDS = { lat: 28.6139, lng: 77.2090 }; // New Delhi — used when GPS is not shared

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const icon = (name) => `<svg aria-hidden="true"><use href="#i-${name}"></use></svg>`;
  const escapeHTML = (value = '') => String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));

  // --- In-memory state (filled from the API) --------------------------------
  let data = { patients: [], hospitals: [], ambulances: [], resources: [] };
  let currentView = 'overview';
  let pollTimer = null;
  let loading = false;
  let formCoords = { ...DEFAULT_COORDS };

  // --- Mapping between backend values and the labels the UI uses -------------
  const PRIORITY_FROM_API = { CRITICAL: 'Critical', HIGH: 'Urgent', MODERATE: 'Standard', LOW: 'Standard' };
  const PRIORITY_TO_API = { Critical: 'CRITICAL', Urgent: 'HIGH', Standard: 'MODERATE' };
  const PRIORITY_RANK = { Critical: 0, Urgent: 1, Standard: 2 };
  const TYPE_SYMPTOMS = {
    'Trauma / injury': ['trauma_major'],
    'Cardiac concern': ['chest_pain'],
    'Breathing difficulty': ['shortness_of_breath']
  };
  const PREFERRED_BED = { 'Trauma / injury': 'EMERGENCY', 'Cardiac concern': 'ICU', 'Breathing difficulty': 'OXYGEN' };
  const FACILITY_LABEL = { HOSPITAL: 'Hospital', CLINIC: 'Clinic', PHARMACY: 'Pharmacy', PRIMARY_HEALTH_CENTER: 'Primary health centre', DIAGNOSTIC_CENTER: 'Diagnostics' };
  const BED_LABEL = { GENERAL: 'General', ICU: 'ICU', EMERGENCY: 'Emergency', OXYGEN: 'Oxygen', VENTILATOR: 'Ventilator', MATERNITY: 'Maternity', PEDIATRIC: 'Paediatric' };
  const ROLE_LABEL = { HOSPITAL_ADMIN: 'Hospital administrator', DOCTOR: 'Doctor', AMBULANCE: 'Ambulance crew', PATIENT: 'Patient' };

  function uiStatus(c) {
    if (['ADMITTED', 'RESOLVED'].includes(c.status)) return 'Arrived';
    if (['EN_ROUTE', 'AT_SCENE'].includes(c.status)) return 'In transit';
    if (c.assignedAmbulanceId || c.status === 'DISPATCHED') return 'Ambulance assigned';
    if (c.destinationHospitalId) return 'Hospital matched';
    return 'Awaiting review';
  }

  function normalizeCase(c) {
    const type = String(c.chiefComplaint || 'General emergency').split(':')[0].trim();
    return {
      id: c.id,
      code: c.caseCode,
      name: c.patientName,
      age: c.patientAge ?? '—',
      contact: c.patientPhone,
      location: c.locationNote || `${Number(c.latitude).toFixed(3)}, ${Number(c.longitude).toFixed(3)}`,
      lat: c.latitude,
      lng: c.longitude,
      type,
      priority: PRIORITY_FROM_API[c.triageLevel] || 'Standard',
      severity: c.severityScore,
      status: uiStatus(c),
      hospitalId: c.destinationHospitalId || null,
      hospitalName: c.destinationHospital?.name || null,
      ambulanceId: c.assignedAmbulanceId || null,
      ambulanceName: c.assignedAmbulance?.vehicleNumber || null,
      notes: c.notes || '',
      createdAt: Date.parse(c.createdAt),
      updatedAt: Date.parse(c.updatedAt || c.createdAt)
    };
  }

  function normalizeFacility(f) {
    const beds = f.beds || [];
    const sum = (key) => beds.reduce((s, b) => s + Number(b[key] || 0), 0);
    const icu = beds.find(b => b.bedType === 'ICU');
    const specialties = [FACILITY_LABEL[f.type] || f.type];
    if (f.emergencyCapable) specialties.push('Emergency');
    if (f.isRuralOutpost) specialties.push('Rural outpost');
    beds.filter(b => b.totalBeds > 0 && b.bedType !== 'EMERGENCY').slice(0, 2).forEach(b => specialties.push(BED_LABEL[b.bedType] || b.bedType));
    return {
      id: f.id,
      name: f.name,
      location: [f.city, f.region].filter(Boolean).join(', '),
      beds: f.totalAvailableBeds ?? sum('availableBeds'),
      totalBeds: sum('totalBeds'),
      icu: icu ? icu.availableBeds : 0,
      specialties,
      phone: f.phone,
      type: f.type,
      emergencyCapable: f.emergencyCapable,
      lat: f.latitude,
      lng: f.longitude
    };
  }

  function normalizeAmbulance(a) {
    return {
      id: a.id,
      name: a.vehicleNumber,
      kind: a.type,
      base: a.baseHospital?.name || 'No base',
      status: a.status,
      available: a.status === 'AVAILABLE'
    };
  }

  const statusClass = status => ({'Awaiting review':'status-awaiting','Hospital matched':'status-matched','Ambulance assigned':'status-assigned','In transit':'status-transit','Arrived':'status-arrived'}[status] || 'status-awaiting');
  const priorityClass = priority => ({'Critical':'priority-critical','Urgent':'priority-urgent','Standard':'priority-standard'}[priority] || 'priority-standard');
  const initials = name => String(name || '?').split(/\s+/).slice(0,2).map(p => p[0] || '').join('').toUpperCase();
  const hospitalById = id => data.hospitals.find(h => h.id === id);
  const patientById = id => data.patients.find(p => p.id === id);
  const activePatients = () => data.patients.filter(p => p.status !== 'Arrived');
  const availableBeds = () => data.hospitals.reduce((sum,h) => sum + Number(h.beds || 0), 0);
  const availableAmbulances = () => data.ambulances.filter(a => a.available).length;
  const lowStockItems = () => data.resources.filter(r => Number(r.stock) <= Number(r.reorder));
  const canEditStock = () => (API.store.user || {}).role === 'HOSPITAL_ADMIN';

  function timeAgo(ts) {
    const mins = Math.max(0, Math.round((Date.now() - ts) / 60000));
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins} min ago`;
    const hrs = Math.round(mins / 60);
    if (hrs < 24) return `${hrs} hr ago`;
    return `${Math.round(hrs / 24)} d ago`;
  }
  const haversineKm = (lat1, lng1, lat2, lng2) => {
    const r = d => d * Math.PI / 180, dLat = r(lat2 - lat1), dLng = r(lng2 - lng1);
    const a = Math.sin(dLat/2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(dLng/2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  };

  // --- UI helpers -------------------------------------------------------------
  function showToast(message, error = false) {
    const toast = document.createElement('div');
    toast.className = `toast${error ? ' error' : ''}`;
    toast.innerHTML = `${icon(error ? 'alert' : 'check')}<span>${escapeHTML(message)}</span>`;
    $('#toastRegion').append(toast);
    window.setTimeout(() => toast.remove(), error ? 5200 : 3400);
  }

  function setApiChip(state) {
    const chip = $('#apiChip');
    if (!chip) return;
    chip.classList.toggle('is-live', state === 'live');
    chip.classList.toggle('is-offline', state === 'offline');
    $('#apiChipText').textContent = state === 'live' ? 'LIVE · API CONNECTED' : state === 'offline' ? 'API OFFLINE' : 'CONNECTING…';
  }

  /** Run an API action; show errors as toasts and bounce to sign-in on expired sessions. */
  async function guarded(fn) {
    try {
      return await fn();
    } catch (err) {
      if (err.status === 401) { signOut('Your session expired. Please sign in again.'); return undefined; }
      if (err.status === 0) setApiChip('offline');
      showToast(err.message || 'Something went wrong.', true);
      return undefined;
    }
  }

  function formatDate() {
    $('#currentDate').textContent = new Intl.DateTimeFormat('en-IN',{weekday:'short',day:'numeric',month:'short',year:'numeric'}).format(new Date());
  }

  function renderProfile() {
    const user = API.store.user;
    if (!user) return;
    $('#profileName').textContent = user.fullName;
    $('#profileRole').textContent = ROLE_LABEL[user.role] || user.role;
    $('#profileAvatar').textContent = initials(user.fullName);
    const hour = new Date().getHours();
    const part = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
    $('#greeting').innerHTML = `Good ${part}, ${escapeHTML(user.fullName.split(' ')[0])} <span class="wave">✦</span>`;
  }

  // --- Navigation / rendering ---------------------------------------------------
  function showView(view) {
    const allowed = ['overview','patients','hospitals','dispatch','resources'];
    if (!allowed.includes(view)) return;
    currentView = view;
    $$('.view').forEach(section => section.classList.toggle('active', section.id === `view-${view}`));
    $$('.nav-item').forEach(button => button.classList.toggle('active', button.dataset.view === view));
    const title = ({overview:'Overview',patients:'Patient requests',hospitals:'Hospitals',dispatch:'Ambulance dispatch',resources:'Medical resources'})[view];
    $('#breadcrumbTitle').textContent = title;
    $('#sidebar').classList.remove('open');
    window.scrollTo({top:0,behavior:'smooth'});
    renderCurrentView(view);
  }
  function renderCurrentView(view = currentView) {
    if (view === 'overview') renderOverview();
    if (view === 'patients') renderPatients();
    if (view === 'hospitals') renderHospitals();
    if (view === 'dispatch') renderDispatch();
    if (view === 'resources') renderResources();
    renderGlobalStats();
  }
  function renderGlobalStats() {
    $('#statPatients').textContent = activePatients().length;
    $('#statBeds').textContent = availableBeds();
    $('#statAmbulances').textContent = availableAmbulances();
    $('#statLowStock').textContent = lowStockItems().length;
    $('#navPatientCount').textContent = activePatients().length;
  }

  function activityItems() {
    return [...data.patients].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 4).map(p => {
      const who = `<strong>${escapeHTML(p.name)}</strong>`;
      const map = {
        'Awaiting review': [`${who} was registered as a new emergency request.`, 'users'],
        'Hospital matched': [`${who} was matched with ${escapeHTML(p.hospitalName || 'a hospital')}.`, 'hospital'],
        'Ambulance assigned': [`<strong>${escapeHTML(p.ambulanceName || 'An ambulance')}</strong> was assigned to ${escapeHTML(p.name)}.`, 'ambulance'],
        'In transit': [`<strong>${escapeHTML(p.ambulanceName || 'An ambulance')}</strong> is transporting ${escapeHTML(p.name)}.`, 'ambulance'],
        'Arrived': [`<strong>Case ${escapeHTML(p.code)}</strong> was marked as arrived.`, 'check']
      };
      const [text, ic] = map[p.status] || map['Awaiting review'];
      return { text, icon: ic, time: timeAgo(p.updatedAt) };
    });
  }

  function renderOverview() {
    const patients = [...activePatients()].sort((a,b) => (PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]) || (b.severity - a.severity) || (a.createdAt - b.createdAt)).slice(0,5);
    $('#overviewQueue').innerHTML = patients.length ? patients.map(p => `
      <tr><td><div class="person-cell"><span class="person-avatar">${escapeHTML(initials(p.name))}</span><span><strong>${escapeHTML(p.name)}</strong><small>${escapeHTML(p.code)} · ${escapeHTML(p.age)} yrs</small></span></div></td><td>${escapeHTML(p.type)}</td><td><span class="priority ${priorityClass(p.priority)}">${escapeHTML(p.priority)}</span></td><td><span class="status-pill ${statusClass(p.status)}">${escapeHTML(p.status)}</span></td><td><button class="row-action" data-open-patient="${escapeHTML(p.id)}">Open</button></td></tr>`).join('')
      : '<tr><td colspan="5" class="muted">No active requests right now.</td></tr>';
    const hospitals = data.hospitals.filter(h => h.totalBeds > 0).slice(0, 4);
    $('#overviewHospitals').innerHTML = hospitals.map(h => {
      const pct = h.totalBeds ? Math.round(h.beds / h.totalBeds * 100) : 0;
      return `<div class="capacity-row"><strong>${escapeHTML(h.name)}</strong><span>${h.beds} beds free</span><div class="capacity-track"><div class="capacity-fill ${pct < 15 ? 'warn':''}" style="width:${pct}%"></div></div></div>`;
    }).join('');
    const items = activityItems();
    $('#activityList').innerHTML = items.length ? items.map(item => `<div class="activity-item"><span class="activity-icon">${icon(item.icon)}</span><span class="activity-text">${item.text}</span><span class="activity-time">${escapeHTML(item.time)}</span></div>`).join('') : '<div class="empty-state">No activity yet.</div>';
  }

  function renderPatients() {
    const query = ($('#patientSearch')?.value || '').trim().toLowerCase();
    const priority = $('#priorityFilter')?.value || 'all';
    const status = $('#statusFilter')?.value || 'all';
    const filtered = [...data.patients].filter(p => {
      const matchesText = !query || [p.name,p.code,p.location,p.type].some(v => String(v || '').toLowerCase().includes(query));
      return matchesText && (priority === 'all' || p.priority === priority) && (status === 'all' || p.status === status);
    }).sort((a,b) => (b.severity - a.severity) || (a.createdAt - b.createdAt));
    $('#patientResultCount').textContent = `${filtered.length} ${filtered.length === 1 ? 'record':'records'}`;
    $('#patientEmpty').classList.toggle('hidden', filtered.length !== 0);
    $('#patientTableBody').innerHTML = filtered.map(p => {
      const action = p.status === 'Awaiting review' ? `<button class="row-action" data-match-hospital="${escapeHTML(p.id)}">Find hospital</button>` : p.status === 'Hospital matched' ? `<button class="row-action" data-go="dispatch">Dispatch</button>` : `<button class="row-action" data-open-patient="${escapeHTML(p.id)}">Details</button>`;
      return `<tr><td><div class="person-cell"><span class="person-avatar">${escapeHTML(initials(p.name))}</span><span><strong>${escapeHTML(p.name)}</strong><small>${escapeHTML(p.code)} · ${escapeHTML(p.age)} yrs</small></span></div></td><td>${escapeHTML(p.location)}</td><td>${escapeHTML(p.type)}</td><td><span class="priority ${priorityClass(p.priority)}" title="Severity score ${p.severity}/100">${escapeHTML(p.priority)}</span></td><td>${p.hospitalName ? escapeHTML(p.hospitalName) : '<span class="muted">Not matched</span>'}</td><td><span class="status-pill ${statusClass(p.status)}">${escapeHTML(p.status)}</span></td><td>${action}</td></tr>`;
    }).join('');
  }

  function renderHospitals() {
    const totalBeds = data.hospitals.reduce((sum,h) => sum + Number(h.totalBeds || 0),0);
    const icuBeds = data.hospitals.reduce((sum,h) => sum + Number(h.icu || 0),0);
    $('#hospitalCount').textContent = data.hospitals.length;
    $('#totalBeds').textContent = totalBeds;
    $('#availableBeds').textContent = availableBeds();
    $('#icuBeds').textContent = icuBeds;
    $('#hospitalCards').innerHTML = data.hospitals.map(h => {
      const pct = h.totalBeds ? Math.round(h.beds/h.totalBeds*100) : 0;
      return `<article class="hospital-card"><div class="hospital-card-top"><span class="hospital-symbol">${icon('hospital')}</span><span><h3>${escapeHTML(h.name)}</h3><span class="hospital-address">${icon('pin')} ${escapeHTML(h.location)}</span></span><span class="facility-tag">CONNECTED</span></div><div class="hospital-capacity-grid"><div class="capacity-metric"><strong>${h.beds}</strong><span>Available beds</span></div><div class="capacity-metric"><strong>${h.icu}</strong><span>ICU beds free</span></div><div class="capacity-metric"><strong>${h.totalBeds}</strong><span>Total capacity</span></div></div><div class="capacity-row"><strong>Reported bed availability</strong><span>${pct}%</span><div class="capacity-track"><div class="capacity-fill ${pct < 15 ? 'warn':''}" style="width:${pct}%"></div></div></div><div class="hospital-card-footer"><div class="specialty-list">${h.specialties.map(s=>`<span class="specialty">${escapeHTML(s)}</span>`).join('')}</div><span class="muted tiny">${escapeHTML(h.phone)}</span></div></article>`;
    }).join('');
  }

  function renderDispatch() {
    $('#unitCount').textContent = `${data.ambulances.length} UNITS`;
    const casesByUnit = {};
    data.patients.filter(p => p.ambulanceId && p.status !== 'Arrived').forEach(p => { casesByUnit[p.ambulanceId] = p; });
    $('#ambulanceList').innerHTML = data.ambulances.map(a => {
      const patient = casesByUnit[a.id];
      const label = a.available ? 'AVAILABLE' : a.status.replace(/_/g, ' ');
      return `<div class="unit-card"><span class="unit-icon">${icon('ambulance')}</span><span class="unit-info"><strong>${escapeHTML(a.name)} · ${escapeHTML(a.kind)}</strong><small>${escapeHTML(a.base)}${patient ? ` · ${escapeHTML(patient.name)}`:''}</small></span><span class="unit-status ${a.available ? 'available':'busy'}">${escapeHTML(label)}</span></div>`;
    }).join('');
    const ready = data.patients.filter(p => p.status === 'Hospital matched');
    $('#dispatchQueue').innerHTML = ready.length ? ready.map(p => `<div class="dispatch-case"><div class="dispatch-case-top"><strong>${escapeHTML(p.name)} · ${escapeHTML(p.code)}</strong><span class="priority ${priorityClass(p.priority)}">${escapeHTML(p.priority)}</span></div><p>${escapeHTML(p.location)} → ${escapeHTML(p.hospitalName || 'Hospital matched')}</p><button class="button button-primary" data-assign-ambulance="${escapeHTML(p.id)}" ${availableAmbulances() === 0 ? 'disabled':''}>Assign nearest ambulance</button></div>`).join('') : '<div class="empty-state">No hospital-matched cases are waiting for dispatch.</div>';
    const assignments = data.patients.filter(p => p.ambulanceId).sort((a,b) => b.updatedAt - a.updatedAt).slice(0, 25);
    $('#assignmentTable').innerHTML = assignments.length ? assignments.map(p => {
      const next = p.status === 'Ambulance assigned' ? `<button class="row-action" data-update-trip="${escapeHTML(p.id)}">Start trip</button>` : p.status === 'In transit' ? `<button class="row-action" data-mark-arrived="${escapeHTML(p.id)}">Mark arrived</button>` : '<span class="muted">Completed</span>';
      return `<tr><td><strong>${escapeHTML(p.ambulanceName || '—')}</strong></td><td>${escapeHTML(p.name)}<small class="table-sub">${escapeHTML(p.code)}</small></td><td>${escapeHTML(p.hospitalName || 'Not set')}</td><td><span class="status-pill ${statusClass(p.status)}">${escapeHTML(p.status)}</span></td><td>${next}</td></tr>`;
    }).join('') : '<tr><td colspan="5" class="muted">No ambulance assignments yet.</td></tr>';
  }

  function renderResources() {
    const low = lowStockItems();
    const alert = $('#resourceAlert');
    alert.classList.toggle('all-good', low.length === 0);
    $('#resourceAlertText').textContent = low.length ? `${low.length} resource item${low.length>1?'s':''} at or below reorder level: ${low.map(r=>r.name).join(', ')}.` : 'All listed resources are above their reorder levels.';
    const disabled = canEditStock() ? '' : 'disabled title="Only hospital administrators can change stock"';
    $('#resourceTableBody').innerHTML = data.resources.map(r => {
      const hospital = hospitalById(r.hospitalId);
      const status = r.stock <= r.reorder ? 'Low stock' : r.stock <= r.reorder*1.5 ? 'Reorder soon' : 'In stock';
      const klass = status === 'Low stock' ? 'stock-low' : status === 'Reorder soon' ? 'stock-medium' : 'stock-ok';
      return `<tr><td><strong>${escapeHTML(r.name)}</strong><small class="table-sub">${escapeHTML(r.category)}</small></td><td>${escapeHTML(r.category)}</td><td>${escapeHTML(hospital?.name || 'Network')}</td><td><strong>${r.stock}</strong> <span class="muted">${escapeHTML(r.unit || 'units')}</span></td><td>${r.reorder}</td><td><span class="stock-pill ${klass}">${status}</span></td><td><div class="stock-adjust"><button data-stock-change="${escapeHTML(r.id)}" data-delta="-1" aria-label="Decrease stock" ${disabled}>−</button><span>${r.stock}</span><button data-stock-change="${escapeHTML(r.id)}" data-delta="1" aria-label="Increase stock" ${disabled}>+</button></div></td></tr>`;
    }).join('') || '<tr><td colspan="7" class="muted">No stock records found.</td></tr>';
    $('#resourceHospitalSelect').innerHTML = data.hospitals.map(h => `<option value="${escapeHTML(h.id)}">${escapeHTML(h.name)}</option>`).join('');
  }

  // --- Loading data from the API -------------------------------------------------
  async function loadResources(facilities) {
    const details = await Promise.all(facilities.map(f => API.getFacility(f.id).catch(() => null)));
    const rows = [];
    details.filter(Boolean).forEach(f => (f.medicines || []).forEach(ms => rows.push({
      id: `${f.id}:${ms.medicineId}`,
      hospitalId: f.id,
      medicineId: ms.medicineId,
      name: ms.medicine.name,
      category: ms.medicine.category,
      unit: ms.medicine.unit,
      stock: ms.quantity,
      reorder: ms.reorderLevel
    })));
    return rows.sort((a, b) => (a.stock <= a.reorder ? 0 : 1) - (b.stock <= b.reorder ? 0 : 1) || a.name.localeCompare(b.name));
  }

  async function refreshAll({ quiet = true } = {}) {
    if (loading || !API.store.token) return;
    loading = true;
    try {
      const [cases, facilities, ambulances] = await Promise.all([API.listEmergencies(), API.listFacilities(), API.listAmbulances()]);
      data.patients = cases.filter(c => c.status !== 'CANCELLED').map(normalizeCase);
      data.hospitals = facilities.map(normalizeFacility).sort((a, b) => (b.emergencyCapable - a.emergencyCapable) || a.name.localeCompare(b.name));
      data.ambulances = ambulances.map(normalizeAmbulance);
      data.resources = await loadResources(facilities);
      setApiChip('live');
      renderCurrentView();
    } catch (err) {
      if (err.status === 401) signOut('Your session expired. Please sign in again.');
      else { setApiChip('offline'); if (!quiet) showToast(err.message, true); }
    } finally {
      loading = false;
    }
  }

  function startPolling() {
    clearInterval(pollTimer);
    pollTimer = setInterval(() => { if (!document.hidden) refreshAll(); }, POLL_MS);
  }

  // --- Auth ------------------------------------------------------------------------
  function openLogin(message = '') {
    clearInterval(pollTimer);
    const modal = $('#loginModal');
    $('#loginError').textContent = message;
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    window.setTimeout(() => $('#loginEmail').focus(), 60);
  }
  function closeLogin() {
    const modal = $('#loginModal');
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
  }
  function signOut(message = '') {
    API.logout();
    data = { patients: [], hospitals: [], ambulances: [], resources: [] };
    setApiChip('connecting');
    openLogin(message);
  }
  async function startSession() {
    renderProfile();
    setApiChip('connecting');
    await refreshAll({ quiet: false });
    startPolling();
  }

  $('#loginForm').addEventListener('submit', async event => {
    event.preventDefault();
    const button = $('#loginSubmit');
    button.disabled = true;
    $('#loginError').textContent = '';
    try {
      await API.login($('#loginEmail').value.trim(), $('#loginPassword').value);
      $('#loginPassword').value = '';
      closeLogin();
      showToast(`Signed in as ${API.store.user.fullName}.`);
      await startSession();
    } catch (err) {
      $('#loginError').textContent = err.message;
      if (err.status === 0) setApiChip('offline');
    } finally {
      button.disabled = false;
    }
  });
  $('#logoutButton').addEventListener('click', () => signOut());

  // --- Modals ------------------------------------------------------------------------
  function openModal(id) {
    const modal = $(`#${id}`);
    if (!modal) return;
    modal.classList.add('open');
    modal.setAttribute('aria-hidden','false');
    const first = $('input,select,textarea',modal);
    if (first) window.setTimeout(()=>first.focus(),60);
  }
  function closeModal(modal) {
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden','true');
  }

  // --- Actions (each one calls the backend, then refreshes) -----------------------------
  async function matchHospital(patientId) {
    const patient = patientById(patientId);
    if (!patient) return;
    if (patient.hospitalId) { showToast('A hospital is already matched to this case.'); return; }
    await guarded(async () => {
      const near = (bedType) => API.nearbyFacilities({ lat: patient.lat, lng: patient.lng, radiusKm: 2000, emergencyCapable: true, minAvailableBeds: 1, ...(bedType ? { bedType } : {}) });
      let candidates = [];
      try {
        candidates = await near(PREFERRED_BED[patient.type]);
        if (!candidates.length) candidates = await near();
      } catch (err) {
        if (err.status === 401) throw err;
        console.warn('Nearby search failed, falling back to loaded facilities:', err.message);
      }
      candidates = candidates.filter(h => Number(h.totalAvailableBeds) > 0);
      let target = candidates.find(h => h.type === 'HOSPITAL') || candidates[0];
      if (!target) {
        // Fallback: rank the facilities already loaded on screen by distance.
        const ranked = data.hospitals.filter(h => h.beds > 0).map(h => ({ ...h, distanceKm: Math.round(haversineKm(patient.lat, patient.lng, h.lat, h.lng) * 100) / 100 })).sort((a, b) => a.distanceKm - b.distanceKm);
        target = ranked.find(h => h.emergencyCapable && h.type === 'HOSPITAL') || ranked.find(h => h.emergencyCapable) || ranked[0];
      }
      if (!target) {
        const withBeds = data.hospitals.filter(h => h.beds > 0).length;
        showToast(`No facility has free beds (${withBeds} of ${data.hospitals.length} report beds). Check bed counts in the database.`, true);
        return;
      }
      await API.dispatchEmergency(patient.id, { destinationHospitalId: target.id, autoAssignNearest: false, note: `Matched with ${target.name} (${target.distanceKm} km away).` });
      await refreshAll();
      showToast(`Matched ${patient.name} with ${target.name} (${target.distanceKm} km).`);
    });
  }

  async function assignAmbulance(patientId) {
    const patient = patientById(patientId);
    if (!patient || patient.status !== 'Hospital matched') return;
    await guarded(async () => {
      if (availableAmbulances() === 0) { showToast('No ambulance is currently available.', true); return; }
      const result = await API.dispatchEmergency(patient.id, { destinationHospitalId: patient.hospitalId, autoAssignNearest: true });
      await refreshAll();
      showToast(`${result.assignedAmbulance?.vehicleNumber || 'Nearest ambulance'} assigned to ${patient.name}.`);
    });
  }

  async function updateTrip(patientId, arrived = false) {
    const patient = patientById(patientId);
    if (!patient) return;
    await guarded(async () => {
      await API.setEmergencyStatus(patient.id, arrived ? 'ADMITTED' : 'EN_ROUTE');
      await refreshAll();
      showToast(arrived ? `${patient.name} marked as arrived. Ambulance is available again.` : `Transport started for ${patient.name}.`);
    });
  }

  async function changeStock(rowId, delta) {
    const item = data.resources.find(r => r.id === rowId);
    if (!item) return;
    const quantity = Math.max(0, item.stock + delta);
    if (quantity === item.stock) return;
    await guarded(async () => {
      await API.updateStock(item.hospitalId, [{ medicineId: item.medicineId, quantity, reorderLevel: item.reorder }]);
      item.stock = quantity;
      renderCurrentView('resources');
      showToast(`${item.name} stock updated.`);
    });
  }

  // --- Page wiring ------------------------------------------------------------------------
  $$('.nav-item').forEach(button => button.addEventListener('click',()=>showView(button.dataset.view)));
  document.addEventListener('click', event => {
    const go = event.target.closest('[data-go]');
    if (go) showView(go.dataset.go);
  });
  $('#mobileMenu').addEventListener('click',()=>$('#sidebar').classList.toggle('open'));
  $('#newRequestButton').addEventListener('click',()=>openModal('patientModal'));
  $('#patientNewButton').addEventListener('click',()=>openModal('patientModal'));
  $('#quickPatient').addEventListener('click',()=>openModal('patientModal'));
  $('#addResourceButton').addEventListener('click',()=>openModal('resourceModal'));
  $$('[data-close-modal]').forEach(button=>button.addEventListener('click',()=>closeModal(button.closest('.modal-backdrop'))));
  $$('.modal-backdrop:not(#loginModal)').forEach(backdrop=>backdrop.addEventListener('click',event=>{if(event.target===backdrop)closeModal(backdrop)}));
  document.addEventListener('keydown',event=>{if(event.key==='Escape')$$('.modal-backdrop.open:not(#loginModal)').forEach(closeModal)});

  // GPS helper in the registration form
  $('#gpsButton').addEventListener('click', () => {
    const label = $('#gpsLabel');
    if (!navigator.geolocation) { label.textContent = 'GPS is not available in this browser.'; return; }
    label.textContent = 'Locating…';
    navigator.geolocation.getCurrentPosition(
      pos => { formCoords = { lat: pos.coords.latitude, lng: pos.coords.longitude }; label.textContent = `Using GPS (${formCoords.lat.toFixed(4)}, ${formCoords.lng.toFixed(4)})`; },
      () => { label.textContent = 'Could not get GPS — using the default city centre.'; },
      { timeout: 8000 }
    );
  });

  $('#patientForm').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const fields = new FormData(form);
    const type = String(fields.get('type'));
    const notes = String(fields.get('notes') || '').trim();
    const chosenPriority = String(fields.get('priority'));
    const submit = $('button[type="submit"]', form);
    submit.disabled = true;
    await guarded(async () => {
      const created = await API.createEmergency({
        patientName: String(fields.get('name')).trim(),
        patientPhone: String(fields.get('contact')).trim(),
        patientAge: Number(fields.get('age')),
        chiefComplaint: notes ? `${type}: ${notes}` : type,
        symptoms: TYPE_SYMPTOMS[type] || [],
        latitude: formCoords.lat,
        longitude: formCoords.lng,
        locationNote: String(fields.get('location')).trim(),
        isRemoteArea: fields.get('remote') === 'on',
        ...(notes ? { notes } : {})
      });
      const emergency = created.emergency;
      // "Auto" keeps the backend's explainable triage score; anything else is a coordinator override.
      const wanted = PRIORITY_TO_API[chosenPriority];
      if (wanted && wanted !== emergency.triageLevel) {
        await API.overrideTriage(emergency.id, { triageLevel: wanted, reason: 'Priority chosen by coordinator at intake' });
      }
      form.reset();
      formCoords = { ...DEFAULT_COORDS };
      $('#gpsLabel').textContent = 'Default: New Delhi city centre';
      closeModal($('#patientModal'));
      await refreshAll();
      showView('patients');
      showToast(`Request ${emergency.caseCode} created — auto-triaged ${emergency.triageLevel} (${emergency.severityScore}/100).`);
    });
    submit.disabled = false;
  });

  $('#resourceForm').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const fields = new FormData(form);
    const name = String(fields.get('name')).trim();
    const submit = $('button[type="submit"]', form);
    submit.disabled = true;
    await guarded(async () => {
      const existing = (await API.searchMedicines(name)).find(m => m.name.toLowerCase() === name.toLowerCase());
      const medicine = existing || await API.createMedicine({ name, genericName: name, category: String(fields.get('category')), requiresPrescription: false, unit: 'units' });
      await API.updateStock(String(fields.get('hospital')), [{ medicineId: medicine.id, quantity: Number(fields.get('stock')), reorderLevel: Number(fields.get('reorder')) }]);
      form.reset();
      closeModal($('#resourceModal'));
      await refreshAll();
      showToast('Medical resource saved to inventory.');
    });
    submit.disabled = false;
  });

  $('#patientSearch').addEventListener('input',renderPatients);
  $('#priorityFilter').addEventListener('change',renderPatients);
  $('#statusFilter').addEventListener('change',renderPatients);

  document.addEventListener('click',event=>{
    const match=event.target.closest('[data-match-hospital]');
    if(match){matchHospital(match.dataset.matchHospital);return;}
    const assign=event.target.closest('[data-assign-ambulance]');
    if(assign){assignAmbulance(assign.dataset.assignAmbulance);return;}
    const start=event.target.closest('[data-update-trip]');
    if(start){updateTrip(start.dataset.updateTrip,false);return;}
    const arrived=event.target.closest('[data-mark-arrived]');
    if(arrived){updateTrip(arrived.dataset.markArrived,true);return;}
    const stock=event.target.closest('[data-stock-change]');
    if(stock){changeStock(stock.dataset.stockChange,Number(stock.dataset.delta));return;}
    const open=event.target.closest('[data-open-patient]');
    if(open){
      const p=patientById(open.dataset.openPatient);
      if(p) showToast(`${p.code} · ${p.name} · ${p.status} · severity ${p.severity}/100${p.hospitalName?' · '+p.hospitalName:''}`);
    }
  });

  $('#notificationButton').addEventListener('click',()=>{
    const low=lowStockItems();
    showToast(low.length ? `${low.length} inventory item(s) need review.` : 'No new network notifications.', false);
  });

  // --- Boot --------------------------------------------------------------------------------
  formatDate();
  if (API.store.token && API.store.user) {
    startSession();
  } else {
    openLogin();
  }
})();