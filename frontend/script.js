(() => {
  'use strict';

  const STORAGE_KEY = 'lifeline-healthcare-demo-v1';
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const icon = (name) => `<svg aria-hidden="true"><use href="#i-${name}"></use></svg>`;
  const escapeHTML = (value = '') => String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));

  const seedData = {
    hospitals: [
      {id:'H-101',name:'Harbourview General Hospital',location:'Central District',beds:42,totalBeds:110,icu:8,totalIcu:18,specialties:['Emergency','Trauma','Cardiac'],phone:'+91 22 4100 1101'},
      {id:'H-102',name:'St. Catherine Medical Centre',location:'East District',beds:18,totalBeds:90,icu:3,totalIcu:12,specialties:['Emergency','Respiratory','General'],phone:'+91 22 4100 1102'},
      {id:'H-103',name:'Northgate Multispeciality',location:'North District',beds:27,totalBeds:125,icu:6,totalIcu:20,specialties:['Emergency','Trauma','Orthopaedics'],phone:'+91 22 4100 1103'},
      {id:'H-104',name:'Riverside Community Hospital',location:'West District',beds:9,totalBeds:65,icu:2,totalIcu:8,specialties:['Emergency','General','Respiratory'],phone:'+91 22 4100 1104'}
    ],
    patients: [
      {id:'LF-2401',name:'Aarav Shah',age:34,contact:'90000 01001',location:'Harbour Road, Central District',type:'Trauma / injury',priority:'Critical',status:'Awaiting review',hospitalId:null,ambulanceId:null,notes:'Fall injury; awaiting clinical assessment.',createdAt:Date.now()-1000*60*8},
      {id:'LF-2402',name:'Meera Nair',age:58,contact:'90000 01002',location:'Lake View, East District',type:'Cardiac concern',priority:'Critical',status:'Hospital matched',hospitalId:'H-101',ambulanceId:null,notes:'Chest discomfort reported; clinician assessment required.',createdAt:Date.now()-1000*60*17},
      {id:'LF-2403',name:'Kabir Rao',age:27,contact:'90000 01003',location:'Market Lane, North District',type:'Breathing difficulty',priority:'Urgent',status:'Ambulance assigned',hospitalId:'H-103',ambulanceId:'AMB-02',notes:'Breathing difficulty reported.',createdAt:Date.now()-1000*60*28},
      {id:'LF-2404',name:'Diya Fernandes',age:42,contact:'90000 01004',location:'Garden Avenue, West District',type:'General emergency',priority:'Standard',status:'In transit',hospitalId:'H-104',ambulanceId:'AMB-01',notes:'Requires assessment on arrival.',createdAt:Date.now()-1000*60*40},
      {id:'LF-2405',name:'Ishaan Kulkarni',age:19,contact:'90000 01005',location:'Old Bridge, Central District',type:'Trauma / injury',priority:'Urgent',status:'Arrived',hospitalId:'H-103',ambulanceId:'AMB-03',notes:'Arrived at receiving facility.',createdAt:Date.now()-1000*60*62},
      {id:'LF-2406',name:'Anaya Iyer',age:7,contact:'90000 01006',location:'Civic Centre, East District',type:'General emergency',priority:'Standard',status:'Awaiting review',hospitalId:null,ambulanceId:null,notes:'Guardian accompanying patient.',createdAt:Date.now()-1000*60*75}
    ],
    ambulances: [
      {id:'AMB-01',name:'Response Unit 01',base:'Central District',status:'Busy',patientId:'LF-2404'},
      {id:'AMB-02',name:'Response Unit 02',base:'North District',status:'Busy',patientId:'LF-2403'},
      {id:'AMB-03',name:'Response Unit 03',base:'Central District',status:'Busy',patientId:'LF-2405'},
      {id:'AMB-04',name:'Response Unit 04',base:'East District',status:'Available',patientId:null},
      {id:'AMB-05',name:'Response Unit 05',base:'West District',status:'Available',patientId:null}
    ],
    resources: [
      {id:'R-01',name:'Oxygen cylinders',category:'Medical equipment',hospitalId:'H-101',stock:8,reorder:12,unit:'units'},
      {id:'R-02',name:'Sterile dressing kits',category:'Medical supplies',hospitalId:'H-103',stock:46,reorder:20,unit:'kits'},
      {id:'R-03',name:'IV fluid packs',category:'Medicine',hospitalId:'H-102',stock:14,reorder:15,unit:'packs'},
      {id:'R-04',name:'Surgical masks',category:'Protective equipment',hospitalId:'H-104',stock:120,reorder:50,unit:'boxes'},
      {id:'R-05',name:'Portable monitors',category:'Medical equipment',hospitalId:'H-101',stock:4,reorder:6,unit:'units'},
      {id:'R-06',name:'First-aid kits',category:'Medical supplies',hospitalId:'H-102',stock:32,reorder:12,unit:'kits'}
    ],
    activity: [
      {text:'<strong>Meera Nair</strong> was matched with Harbourview General Hospital.',time:'8 min ago',icon:'hospital'},
      {text:'<strong>Response Unit 02</strong> was assigned to case LF-2403.',time:'18 min ago',icon:'ambulance'},
      {text:'<strong>Case LF-2405</strong> was marked as arrived.',time:'52 min ago',icon:'check'}
    ]
  };

  function loadData() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && Array.isArray(parsed.patients) && Array.isArray(parsed.hospitals) && Array.isArray(parsed.ambulances) && Array.isArray(parsed.resources)) return parsed;
      }
    } catch (error) { console.warn('Could not load saved demo data:', error); }
    return structuredCloneSafe(seedData);
  }
  function structuredCloneSafe(value) { return JSON.parse(JSON.stringify(value)); }
  let data = loadData();
  function saveData() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); }
    catch (error) { showToast('Your browser could not save changes. Storage may be full.', true); }
  }

  const statusClass = status => ({'Awaiting review':'status-awaiting','Hospital matched':'status-matched','Ambulance assigned':'status-assigned','In transit':'status-transit','Arrived':'status-arrived'}[status] || 'status-awaiting');
  const priorityClass = priority => ({'Critical':'priority-critical','Urgent':'priority-urgent','Standard':'priority-standard'}[priority] || 'priority-standard');
  const initials = name => String(name || '?').split(/\s+/).slice(0,2).map(p => p[0] || '').join('').toUpperCase();
  const hospitalById = id => data.hospitals.find(h => h.id === id);
  const patientById = id => data.patients.find(p => p.id === id);
  const activePatients = () => data.patients.filter(p => p.status !== 'Arrived');
  const availableBeds = () => data.hospitals.reduce((sum,h) => sum + Number(h.beds || 0), 0);
  const availableAmbulances = () => data.ambulances.filter(a => a.status === 'Available').length;
  const lowStockItems = () => data.resources.filter(r => Number(r.stock) <= Number(r.reorder));

  function showToast(message, error = false) {
    const toast = document.createElement('div');
    toast.className = `toast${error ? ' error' : ''}`;
    toast.innerHTML = `${icon(error ? 'alert' : 'check')}<span>${escapeHTML(message)}</span>`;
    $('#toastRegion').append(toast);
    window.setTimeout(() => toast.remove(), 3400);
  }
  function addActivity(text, activityIcon = 'check') {
    data.activity.unshift({text, time:'Just now', icon:activityIcon});
    data.activity = data.activity.slice(0,6);
  }
  function formatDate() {
    $('#currentDate').textContent = new Intl.DateTimeFormat('en-IN',{weekday:'short',day:'numeric',month:'short',year:'numeric'}).format(new Date());
  }
  function showView(view) {
    const allowed = ['overview','patients','hospitals','dispatch','resources'];
    if (!allowed.includes(view)) return;
    $$('.view').forEach(section => section.classList.toggle('active', section.id === `view-${view}`));
    $$('.nav-item').forEach(button => button.classList.toggle('active', button.dataset.view === view));
    const title = ({overview:'Overview',patients:'Patient requests',hospitals:'Hospitals',dispatch:'Ambulance dispatch',resources:'Medical resources'})[view];
    $('#breadcrumbTitle').textContent = title;
    $('#sidebar').classList.remove('open');
    window.scrollTo({top:0,behavior:'smooth'});
    renderCurrentView(view);
  }
  function renderCurrentView(view) {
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
  function renderOverview() {
    const patients = [...data.patients].sort((a,b) => ({Critical:0,Urgent:1,Standard:2}[a.priority] - {Critical:0,Urgent:1,Standard:2}[b.priority]) || b.createdAt-a.createdAt).slice(0,5);
    $('#overviewQueue').innerHTML = patients.map(p => `
      <tr><td><div class="person-cell"><span class="person-avatar">${escapeHTML(initials(p.name))}</span><span><strong>${escapeHTML(p.name)}</strong><small>${escapeHTML(p.id)} · ${p.age} yrs</small></span></div></td><td>${escapeHTML(p.type)}</td><td><span class="priority ${priorityClass(p.priority)}">${escapeHTML(p.priority)}</span></td><td><span class="status-pill ${statusClass(p.status)}">${escapeHTML(p.status)}</span></td><td><button class="row-action" data-open-patient="${escapeHTML(p.id)}">Open</button></td></tr>`).join('');
    $('#overviewHospitals').innerHTML = data.hospitals.slice(0,4).map(h => {
      const pct = h.totalBeds ? Math.round(h.beds / h.totalBeds * 100) : 0;
      return `<div class="capacity-row"><strong>${escapeHTML(h.name)}</strong><span>${h.beds} beds free</span><div class="capacity-track"><div class="capacity-fill ${pct < 15 ? 'warn':''}" style="width:${pct}%"></div></div></div>`;
    }).join('');
    $('#activityList').innerHTML = data.activity.slice(0,4).map(item => `<div class="activity-item"><span class="activity-icon">${icon(item.icon || 'check')}</span><span class="activity-text">${item.text}</span><span class="activity-time">${escapeHTML(item.time)}</span></div>`).join('');
  }
  function renderPatients() {
    const query = ($('#patientSearch')?.value || '').trim().toLowerCase();
    const priority = $('#priorityFilter')?.value || 'all';
    const status = $('#statusFilter')?.value || 'all';
    const filtered = [...data.patients].filter(p => {
      const matchesText = !query || [p.name,p.id,p.location,p.type].some(v => String(v || '').toLowerCase().includes(query));
      return matchesText && (priority === 'all' || p.priority === priority) && (status === 'all' || p.status === status);
    }).sort((a,b) => b.createdAt-a.createdAt);
    $('#patientResultCount').textContent = `${filtered.length} ${filtered.length === 1 ? 'record':'records'}`;
    $('#patientEmpty').classList.toggle('hidden', filtered.length !== 0);
    $('#patientTableBody').innerHTML = filtered.map(p => {
      const hospital = hospitalById(p.hospitalId);
      let action = p.status === 'Awaiting review' ? `<button class="row-action" data-match-hospital="${escapeHTML(p.id)}">Find hospital</button>` : p.status === 'Hospital matched' ? `<button class="row-action" data-go="dispatch">Dispatch</button>` : `<button class="row-action" data-open-patient="${escapeHTML(p.id)}">Details</button>`;
      return `<tr><td><div class="person-cell"><span class="person-avatar">${escapeHTML(initials(p.name))}</span><span><strong>${escapeHTML(p.name)}</strong><small>${escapeHTML(p.id)} · ${p.age} yrs</small></span></div></td><td>${escapeHTML(p.location)}</td><td>${escapeHTML(p.type)}</td><td><span class="priority ${priorityClass(p.priority)}">${escapeHTML(p.priority)}</span></td><td>${hospital ? escapeHTML(hospital.name) : '<span class="muted">Not matched</span>'}</td><td><span class="status-pill ${statusClass(p.status)}">${escapeHTML(p.status)}</span></td><td>${action}</td></tr>`;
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
      return `<article class="hospital-card"><div class="hospital-card-top"><span class="hospital-symbol">${icon('hospital')}</span><span><h3>${escapeHTML(h.name)}</h3><span class="hospital-address">${icon('pin')} ${escapeHTML(h.location)} · ${escapeHTML(h.id)}</span></span><span class="facility-tag">CONNECTED</span></div><div class="hospital-capacity-grid"><div class="capacity-metric"><strong>${h.beds}</strong><span>Available beds</span></div><div class="capacity-metric"><strong>${h.icu}</strong><span>ICU beds</span></div><div class="capacity-metric"><strong>${h.totalBeds}</strong><span>Total capacity</span></div></div><div class="capacity-row"><strong>Reported bed availability</strong><span>${pct}%</span><div class="capacity-track"><div class="capacity-fill ${pct < 15 ? 'warn':''}" style="width:${pct}%"></div></div></div><div class="hospital-card-footer"><div class="specialty-list">${h.specialties.map(s=>`<span class="specialty">${escapeHTML(s)}</span>`).join('')}</div><span class="muted tiny">${escapeHTML(h.phone)}</span></div></article>`;
    }).join('');
  }
  function renderDispatch() {
    $('#unitCount').textContent = `${data.ambulances.length} UNITS`;
    $('#ambulanceList').innerHTML = data.ambulances.map(a => {
      const patient = patientById(a.patientId);
      return `<div class="unit-card"><span class="unit-icon">${icon('ambulance')}</span><span class="unit-info"><strong>${escapeHTML(a.name)} · ${escapeHTML(a.id)}</strong><small>${escapeHTML(a.base)}${patient ? ` · ${escapeHTML(patient.name)}`:''}</small></span><span class="unit-status ${a.status === 'Available' ? 'available':'busy'}">${escapeHTML(a.status.toUpperCase())}</span></div>`;
    }).join('');
    const ready = data.patients.filter(p => p.status === 'Hospital matched');
    $('#dispatchQueue').innerHTML = ready.length ? ready.map(p => `<div class="dispatch-case"><div class="dispatch-case-top"><strong>${escapeHTML(p.name)} · ${escapeHTML(p.id)}</strong><span class="priority ${priorityClass(p.priority)}">${escapeHTML(p.priority)}</span></div><p>${escapeHTML(p.location)} → ${escapeHTML(hospitalById(p.hospitalId)?.name || 'Hospital matched')}</p><button class="button button-primary" data-assign-ambulance="${escapeHTML(p.id)}" ${availableAmbulances() === 0 ? 'disabled':''}>Assign available ambulance</button></div>`).join('') : '<div class="empty-state">No hospital-matched cases are waiting for dispatch.</div>';
    const assignments = data.patients.filter(p => p.ambulanceId).sort((a,b) => b.createdAt-a.createdAt);
    $('#assignmentTable').innerHTML = assignments.length ? assignments.map(p => {
      const unit = data.ambulances.find(a=>a.id===p.ambulanceId);
      const hospital = hospitalById(p.hospitalId);
      const next = p.status === 'Ambulance assigned' ? `<button class="row-action" data-update-trip="${escapeHTML(p.id)}">Start trip</button>` : p.status === 'In transit' ? `<button class="row-action" data-mark-arrived="${escapeHTML(p.id)}">Mark arrived</button>` : '<span class="muted">Completed</span>';
      return `<tr><td><strong>${escapeHTML(unit?.id || p.ambulanceId)}</strong></td><td>${escapeHTML(p.name)}<small class="table-sub">${escapeHTML(p.id)}</small></td><td>${escapeHTML(hospital?.name || 'Not set')}</td><td><span class="status-pill ${statusClass(p.status)}">${escapeHTML(p.status)}</span></td><td>${next}</td></tr>`;
    }).join('') : '<tr><td colspan="5" class="muted">No ambulance assignments yet.</td></tr>';
  }
  function renderResources() {
    const low = lowStockItems();
    const alert = $('#resourceAlert');
    alert.classList.toggle('all-good', low.length === 0);
    $('#resourceAlertText').textContent = low.length ? `${low.length} resource item${low.length>1?'s':''} at or below reorder level: ${low.map(r=>r.name).join(', ')}.` : 'All listed resources are above their reorder levels.';
    $('#resourceTableBody').innerHTML = data.resources.map(r => {
      const hospital = hospitalById(r.hospitalId);
      const status = r.stock <= r.reorder ? 'Low stock' : r.stock <= r.reorder*1.5 ? 'Reorder soon' : 'In stock';
      const klass = status === 'Low stock' ? 'stock-low' : status === 'Reorder soon' ? 'stock-medium' : 'stock-ok';
      return `<tr><td><strong>${escapeHTML(r.name)}</strong><small class="table-sub">${escapeHTML(r.id)}</small></td><td>${escapeHTML(r.category)}</td><td>${escapeHTML(hospital?.name || 'Network')}</td><td><strong>${r.stock}</strong> <span class="muted">${escapeHTML(r.unit || 'units')}</span></td><td>${r.reorder}</td><td><span class="stock-pill ${klass}">${status}</span></td><td><div class="stock-adjust"><button data-stock-change="${escapeHTML(r.id)}" data-delta="-1" aria-label="Decrease stock">−</button><span>${r.stock}</span><button data-stock-change="${escapeHTML(r.id)}" data-delta="1" aria-label="Increase stock">+</button></div></td></tr>`;
    }).join('');
    $('#resourceHospitalSelect').innerHTML = data.hospitals.map(h => `<option value="${escapeHTML(h.id)}">${escapeHTML(h.name)}</option>`).join('');
  }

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
  function nextPatientId() {
    const max = data.patients.reduce((m,p)=>Math.max(m,Number(String(p.id).split('-').pop())||2400),2400);
    return `LF-${max+1}`;
  }
  function matchHospital(patientId) {
    const patient = patientById(patientId);
    if (!patient) return;
    if (patient.hospitalId) { showToast('A hospital is already matched to this case.'); return; }
    let needed = patient.type.includes('Trauma') ? ['Trauma','Emergency'] : patient.type.includes('Cardiac') ? ['Cardiac','Emergency'] : patient.type.includes('Breathing') ? ['Respiratory','Emergency'] : ['Emergency','General'];
    const candidates = data.hospitals.filter(h => h.beds > 0 && h.specialties.some(s => needed.includes(s)));
    const fallback = data.hospitals.filter(h => h.beds > 0);
    const target = (candidates.length ? candidates : fallback).sort((a,b)=>b.beds-a.beds)[0];
    if (!target) { showToast('No hospital with reported available beds was found.', true); return; }
    target.beds -= 1;
    patient.hospitalId = target.id;
    patient.status = 'Hospital matched';
    addActivity(`<strong>${escapeHTML(patient.name)}</strong> was matched with ${escapeHTML(target.name)}.`, 'hospital');
    saveData(); renderCurrentView('patients'); showToast(`Matched ${patient.name} with ${target.name}.`);
  }
  function assignAmbulance(patientId) {
    const patient = patientById(patientId);
    if (!patient || patient.status !== 'Hospital matched') return;
    const unit = data.ambulances.find(a=>a.status === 'Available');
    if (!unit) { showToast('No ambulance is currently available in the demo network.', true); return; }
    unit.status = 'Busy'; unit.patientId = patient.id;
    patient.ambulanceId = unit.id; patient.status = 'Ambulance assigned';
    addActivity(`<strong>${escapeHTML(unit.id)}</strong> was assigned to ${escapeHTML(patient.name)}.`, 'ambulance');
    saveData(); renderCurrentView('dispatch'); showToast(`${unit.id} assigned to ${patient.name}.`);
  }
  function updateTrip(patientId, arrived = false) {
    const patient = patientById(patientId);
    if (!patient) return;
    if (arrived) {
      patient.status = 'Arrived';
      const unit = data.ambulances.find(a=>a.id===patient.ambulanceId);
      if (unit) { unit.status='Available'; unit.patientId=null; }
      addActivity(`<strong>${escapeHTML(patient.name)}</strong> was marked as arrived at the receiving hospital.`, 'check');
      showToast(`${patient.name} marked as arrived. Ambulance is available again.`);
    } else {
      patient.status = 'In transit';
      addActivity(`<strong>${escapeHTML(patient.ambulanceId)}</strong> started transport for ${escapeHTML(patient.name)}.`, 'ambulance');
      showToast(`Transport started for ${patient.name}.`);
    }
    saveData(); renderCurrentView('dispatch');
  }

  // Navigation and page actions
  $$('.nav-item').forEach(button => button.addEventListener('click',()=>showView(button.dataset.view)));
  $$('[data-go]').forEach(button => button.addEventListener('click',()=>showView(button.dataset.go)));
  $('#mobileMenu').addEventListener('click',()=>$('#sidebar').classList.toggle('open'));
  $('#newRequestButton').addEventListener('click',()=>openModal('patientModal'));
  $('#patientNewButton').addEventListener('click',()=>openModal('patientModal'));
  $('#quickPatient').addEventListener('click',()=>openModal('patientModal'));
  $('#addResourceButton').addEventListener('click',()=>openModal('resourceModal'));
  $$('[data-close-modal]').forEach(button=>button.addEventListener('click',()=>closeModal(button.closest('.modal-backdrop'))));
  $$('.modal-backdrop').forEach(backdrop=>backdrop.addEventListener('click',event=>{if(event.target===backdrop)closeModal(backdrop)}));
  document.addEventListener('keydown',event=>{if(event.key==='Escape')$$('.modal-backdrop.open').forEach(closeModal)});

  $('#patientForm').addEventListener('submit',event=>{
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const fields = new FormData(form);
    const patient = {
      id:nextPatientId(),name:String(fields.get('name')).trim(),age:Number(fields.get('age')),contact:String(fields.get('contact')).trim(),
      location:String(fields.get('location')).trim(),type:String(fields.get('type')),priority:String(fields.get('priority')),
      status:'Awaiting review',hospitalId:null,ambulanceId:null,notes:String(fields.get('notes')||'').trim(),createdAt:Date.now()
    };
    data.patients.unshift(patient);
    addActivity(`<strong>${escapeHTML(patient.name)}</strong> was registered as a new emergency request.`, 'users');
    saveData(); form.reset(); closeModal($('#patientModal')); showView('patients'); showToast(`Patient request ${patient.id} created.`);
  });

  $('#resourceForm').addEventListener('submit',event=>{
    event.preventDefault();
    const form=event.currentTarget;
    if(!form.reportValidity())return;
    const fields=new FormData(form);
    const id=`R-${String(Date.now()).slice(-5)}`;
    data.resources.push({id,name:String(fields.get('name')).trim(),category:String(fields.get('category')),hospitalId:String(fields.get('hospital')),stock:Number(fields.get('stock')),reorder:Number(fields.get('reorder')),unit:'units'});
    addActivity(`<strong>${escapeHTML(String(fields.get('name')).trim())}</strong> was added to the resource register.`, 'box');
    saveData();form.reset();closeModal($('#resourceModal'));renderCurrentView('resources');showToast('Medical resource added to inventory.');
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
    if(stock){
      const item=data.resources.find(r=>r.id===stock.dataset.stockChange);
      if(item){item.stock=Math.max(0,item.stock+Number(stock.dataset.delta));saveData();renderCurrentView('resources');showToast(`${item.name} stock updated.`);}
      return;
    }
    const open=event.target.closest('[data-open-patient]');
    if(open){
      const p=patientById(open.dataset.openPatient);
      if(p){const hospital=hospitalById(p.hospitalId);showToast(`${p.id} · ${p.name} · ${p.status}${hospital?' · '+hospital.name:''}`);}
    }
  });

  $('#notificationButton').addEventListener('click',()=>{
    const low=lowStockItems();
    showToast(low.length ? `${low.length} inventory item(s) need review.` : 'No new network notifications.', false);
  });

  // Seed the demo only once, with a reset action available in the browser console.
  window.resetLifelineDemo = () => { localStorage.removeItem(STORAGE_KEY); data=structuredCloneSafe(seedData); renderCurrentView('overview'); showToast('Demo records have been reset.'); };
  formatDate();
  renderCurrentView('overview');
})();
