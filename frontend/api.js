/* LIFELINE — API client for the MedLink backend.
 *
 * Change the URL below (or set window.LIFELINE_API_URL before this script loads)
 * when the backend is deployed somewhere other than your own machine.
 */
(() => {
  'use strict';

  const API_BASE = (window.LIFELINE_API_URL || 'https://healthcare-web-application-47py.onrender.com/api').replace(/\/+$/, '');
  const TOKEN_KEY = 'lifeline-token';
  const USER_KEY = 'lifeline-user';

  class ApiError extends Error {
    constructor(message, status, code, details) {
      super(message);
      this.name = 'ApiError';
      this.status = status;
      this.code = code;
      this.details = details;
    }
  }

  const store = {
    get token() { try { return localStorage.getItem(TOKEN_KEY); } catch (e) { return null; } },
    get user() { try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); } catch (e) { return null; } },
    save(token, user) { try { localStorage.setItem(TOKEN_KEY, token); localStorage.setItem(USER_KEY, JSON.stringify(user)); } catch (e) {} },
    clear() { try { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(USER_KEY); } catch (e) {} }
  };

  async function request(path, options = {}) {
    const { body, headers, ...rest } = options;
    let res;
    try {
      res = await fetch(API_BASE + path, {
        ...rest,
        headers: {
          'Content-Type': 'application/json',
          ...(store.token ? { Authorization: 'Bearer ' + store.token } : {}),
          ...headers
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {})
      });
    } catch (err) {
      throw new ApiError('Cannot reach the MedLink API at ' + API_BASE + '. Is the backend running?', 0, 'NETWORK_ERROR');
    }
    let json = null;
    try { json = await res.json(); } catch (e) { /* non-JSON response */ }
    if (!res.ok || !json || json.success === false) {
      const e = (json && json.error) || {};
      let message = e.message || 'Request failed (' + res.status + ')';
      if (Array.isArray(e.details) && e.details.length) {
        message += ': ' + e.details.map(d => (d.path ? d.path + ' ' : '') + d.message).join('; ');
      }
      throw new ApiError(message, res.status, e.code, e.details);
    }
    return { data: json.data, meta: json.meta };
  }

  const qs = (params) => {
    const s = new URLSearchParams();
    Object.entries(params || {}).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') s.set(k, v); });
    const out = s.toString();
    return out ? '?' + out : '';
  };

  window.LifelineAPI = {
    base: API_BASE,
    store,
    ApiError,
    request,

    async login(email, password) {
      const { data } = await request('/auth/login', { method: 'POST', body: { email, password } });
      store.save(data.token, data.user);
      return data.user;
    },
    logout() { store.clear(); },
    health: () => request('/health'),

    // Emergencies (patient requests)
    listEmergencies: () => request('/emergencies').then(r => r.data),
    createEmergency: (body) => request('/emergencies', { method: 'POST', body }).then(r => r.data),
    overrideTriage: (id, body) => request('/emergencies/' + id + '/triage', { method: 'PATCH', body }).then(r => r.data),
    dispatchEmergency: (id, body) => request('/emergencies/' + id + '/dispatch', { method: 'POST', body }).then(r => r.data),
    setEmergencyStatus: (id, status, note) => request('/emergencies/' + id + '/status', { method: 'PATCH', body: { status, note } }).then(r => r.data),

    // Facilities, beds, medicines
    listFacilities: () => request('/facilities').then(r => r.data),
    getFacility: (id) => request('/facilities/' + id).then(r => r.data),
    nearbyFacilities: (params) => request('/facilities/nearby' + qs(params)).then(r => r.data),
    updateStock: (facilityId, items) => request('/facilities/' + facilityId + '/medicines', { method: 'PATCH', body: { items } }).then(r => r.data),
    searchMedicines: (q) => request('/medicines' + qs({ q })).then(r => r.data),
    createMedicine: (body) => request('/medicines', { method: 'POST', body }).then(r => r.data),

    // Ambulances
    listAmbulances: () => request('/ambulances').then(r => r.data)
  };
})();
