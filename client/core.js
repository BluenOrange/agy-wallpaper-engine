const BASE_URL = String(window.__AGY_WE_BASE__ || '').replace(/\/+$/, '');
const CODE_HASH = String(window.__AGY_WE_CODE_HASH__ || '');

const NO_TR_ATTRS = [
  ['translate', 'no'],
  ['data-no-translate', 'true'],
  ['data-ag-localization-skip', 'true'],
  ['data-agy-no-translate', 'true'],
  ['data-antigravity-zh-skip', '1'],
  ['data-ag-no-i18n', ''],
];

function stampNoTr(el) {
  if (!el || typeof el.setAttribute !== 'function') return el;
  for (let i = 0; i < NO_TR_ATTRS.length; i++) {
    el.setAttribute(NO_TR_ATTRS[i][0], NO_TR_ATTRS[i][1]);
  }
  return el;
}

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'className') node.className = String(v);
      else if (k === 'textContent') node.textContent = String(v);
      else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
      else if (v === true) node.setAttribute(k, '');
      else node.setAttribute(k, String(v));
    }
  }
  if (Array.isArray(children)) {
    for (const c of children) {
      if (c === null || c === undefined || c === false) continue;
      node.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    }
  } else if (typeof children === 'string' || typeof children === 'number') {
    node.textContent = String(children);
  }
  return node;
}

const cleanups = [];
function addCleanup(fn) {
  if (typeof fn === 'function') cleanups.push(fn);
}

const state = {
  connected: false,
  settings: null,
  inventory: [],
  byId: new Map(),
  presets: [],
  playlists: [],
  weInstallDir: '',
  systemFonts: [],
  liveStats: { fps: 0, paused: false, type: '', ready: false, error: '' },
};

const listeners = new Set();
function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function notify(reason = 'update') {
  for (const fn of [...listeners]) {
    try { fn(state, reason); } catch { /* ignore */ }
  }
}

async function apiReq(method, pathname, body = undefined) {
  const opts = { method, headers: {} };
  if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(`${BASE_URL}${pathname}`, opts);
  const json = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
  if (!res.ok || json?.ok === false) {
    throw new Error(json?.error || `HTTP ${res.status}`);
  }
  return json;
}

const apiGet = (p) => apiReq('GET', p);
const apiPost = (p, b = {}) => apiReq('POST', p, b);
const apiDelete = (p) => apiReq('DELETE', p);

let pendingPatch = null;
let patchTimer = null;
let patchWaiters = [];

function flushPendingPatch() {
  if (!pendingPatch) return;
  const payload = pendingPatch;
  const waiters = patchWaiters;
  pendingPatch = null;
  patchWaiters = [];
  patchTimer = null;
  apiPost('/api/settings', payload)
    .then((res) => {
      if (res.settings) {
        state.settings = res.settings;
        notify('settings');
      }
      waiters.forEach((w) => w.resolve(state.settings));
    })
    .catch((err) => {
      waiters.forEach((w) => w.reject(err));
    });
}

function patchSettings(patch, immediate = false) {
  if (!patch || typeof patch !== 'object') return Promise.resolve(state.settings);
  state.settings = { ...(state.settings || {}), ...patch };
  notify('settings');
  pendingPatch = { ...(pendingPatch || {}), ...patch };
  return new Promise((resolve, reject) => {
    patchWaiters.push({ resolve, reject });
    if (patchTimer) clearTimeout(patchTimer);
    if (immediate) {
      flushPendingPatch();
    } else {
      patchTimer = setTimeout(flushPendingPatch, 140);
    }
  });
}

async function refreshAll(rescan = false) {
  const [setRes, invRes, preRes] = await Promise.all([
    apiGet('/api/settings'),
    rescan ? apiPost('/api/rescan', {}) : apiGet('/api/inventory'),
    apiGet('/api/presets'),
  ]);
  state.settings = setRes.settings;
  state.inventory = invRes.items || [];
  state.byId = new Map(state.inventory.map((it) => [it.id, it]));
  state.playlists = invRes.playlists || [];
  state.weInstallDir = invRes.weInstallDir || '';
  state.presets = preRes.presets || [];
  state.connected = true;
  notify('refresh');
}

function getFilteredLibrary(includeHidden = false) {
  const s = state.settings || {};
  const types = new Set(s.typeFilter || ['scene', 'video', 'web', 'image']);
  const ratings = new Set(s.contentRatingFilter || ['everyone', 'pg13', 'mature', 'unrated']);
  const hiddenSet = new Set(s.hidden || []);
  return state.inventory.filter((it) => {
    if (!includeHidden && hiddenSet.has(it.id)) return false;
    if (!types.has(it.type)) return false;
    if (!ratings.has(it.contentrating || 'unrated')) return false;
    return true;
  });
}

function stepWallpaper(delta = 1) {
  const list = getFilteredLibrary(false);
  if (!list.length) return;
  const curId = state.settings?.activeId || '';
  const idx = list.findIndex((x) => x.id === curId);
  const nextIdx = idx === -1 ? 0 : (idx + delta + list.length) % list.length;
  return patchSettings({ activeId: list[nextIdx].id, enabled: true, paused: false }, true);
}

function randomWallpaper() {
  const list = getFilteredLibrary(false);
  if (!list.length) return;
  const curId = state.settings?.activeId || '';
  const pool = list.length > 1 ? list.filter((x) => x.id !== curId) : list;
  const pick = pool[Math.floor(Math.random() * pool.length)];
  if (pick) return patchSettings({ activeId: pick.id, enabled: true, paused: false }, true);
}

let evtSource = null;
function startSse() {
  if (!BASE_URL || typeof EventSource !== 'function') return;
  try {
    evtSource = new EventSource(`${BASE_URL}/api/events`);
    evtSource.addEventListener('settings', (evt) => {
      try {
        const next = JSON.parse(evt.data);
        if (!pendingPatch && next && typeof next === 'object') {
          state.settings = next;
          notify('settings');
        }
      } catch { /* ignore */ }
    });
    evtSource.addEventListener('inventory', () => {
      apiGet('/api/inventory').then((invRes) => {
        state.inventory = invRes.items || [];
        state.byId = new Map(state.inventory.map((it) => [it.id, it]));
        state.playlists = invRes.playlists || [];
        state.weInstallDir = invRes.weInstallDir || '';
        notify('inventory');
      }).catch(() => {});
    });
    addCleanup(() => { try { evtSource?.close(); } catch {} });
  } catch { /* ignore */ }
}

function mediaUrlFor(item, subPath = '') {
  if (!item) return '';
  const idEnc = encodeURIComponent(item.id);
  return subPath ? `${BASE_URL}/media/${idEnc}/${subPath}` : `${BASE_URL}/media/${idEnc}`;
}

function previewUrlFor(item) {
  if (!item) return '';
  return `${BASE_URL}/preview/${encodeURIComponent(item.id)}`;
}

function ropeUrlFor(form) {
  const ts = form === 'custom' && state.settings?.customMascotFile ? `?v=${encodeURIComponent(state.settings.customMascotFile)}` : '';
  return `${BASE_URL}/rope-art/${encodeURIComponent(form || 'gemini')}${ts}`;
}
