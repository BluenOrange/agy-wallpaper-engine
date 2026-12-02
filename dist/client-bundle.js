(() => {
'use strict';
// ── client/core.js ──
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

// ── client/glass-layer.js ──
function hexToRgbTuple(hex, fallback = '17, 19, 26') {
  if (typeof hex !== 'string') return fallback;
  let h = hex.trim().replace(/^#/, '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return fallback;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `${r}, ${g}, ${b}`;
}

function buildWallpaperTransparencyCss() {
  return `
html[data-agy-we-active="1"]:not([data-agy-we-hole="1"]):not(#agy-we-none) body {
  background: transparent !important;
  background-color: transparent !important;
}
html[data-agy-we-active="1"]:not([data-agy-we-hole="1"]):not(#agy-we-none) #root {
  position: relative !important;
  z-index: 1 !important;
  background: transparent !important;
}
html[data-agy-we-active="1"]:not([data-agy-we-hole="1"]):not(#agy-we-none) :is(
  .agy-shell,
  .agy-inset-shell,
  .agy-sheet,
  .agy-home,
  [data-ag-cs-home-sheet="1"],
  [data-main-content-body],
  [data-main-content-header],
  .agy-sheet .browser-hole-opaque
):not([data-has-browser-hole="true"]):not([data-has-drawer-browser-hole="true"]) {
  background: transparent !important;
  background-color: transparent !important;
}
html[data-agy-we-active="1"]:not([data-agy-we-hole="1"]):not(#agy-we-none) .agy-sheet:not([data-has-browser-hole="true"]):not([data-has-drawer-browser-hole="true"]) > div.flex-1.min-h-0.flex.flex-col,
html[data-agy-we-active="1"]:not([data-agy-we-hole="1"]):not(#agy-we-none) .agy-sheet:not([data-has-browser-hole="true"]):not([data-has-drawer-browser-hole="true"]) > div.flex-1.min-h-0.flex.flex-col > div.flex-1.min-w-0.h-full {
  background: transparent !important;
  background-color: transparent !important;
}
html[data-agy-we-active="1"]:not([data-agy-we-hole="1"]):not(#agy-we-none) :is(
  [data-testid="sidecars-view"],
  [data-testid="new-sidecar-modal"],
  [data-testid="plugin-detail"],
  [data-testid="bundle-detail"],
  [data-testid="bundles-page"],
  [data-media-drop-scope],
  [data-main-content-body] div.flex-1.h-full.min-h-0.bg-background,
  [data-main-content-body] div.sticky.top-0.bg-background
):not([data-has-browser-hole="true"]):not([data-has-drawer-browser-hole="true"]) {
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
}
html[data-agy-we-active="1"]:not([data-agy-we-hole="1"]):not(#agy-we-none) :is([data-ag-cs-conv-seat="1"], [data-testid="conversation-view"], [data-testid="overview-panel-host"]):not([data-has-browser-hole="true"]):not([data-has-drawer-browser-hole="true"]) {
  background: transparent !important;
  background-color: transparent !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
}
html[data-agy-we-active="1"]:not([data-agy-we-hole="1"]):not(#agy-we-none) :is(.agy-shell > div.bg-sidebar, [data-testid="title-menu-bar"], [data-testid="window-controls"]) {
  background: transparent !important;
  background-color: transparent !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
}
html[data-agy-we-active="1"]:not([data-agy-we-hole="1"]):not(#agy-we-none) :is(aside, [data-testid="sidebar-split"] > div:first-child, [data-testid="conversation-list-sidebar"], [data-testid="sidebar-navigation-items"]):not([data-has-browser-hole="true"]):not([data-has-drawer-browser-hole="true"]) {
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  box-shadow: none !important;
}
html[data-agy-we-active="1"]:not([data-agy-we-hole="1"]):not(#agy-we-none) [data-testid="sidebar-split"] > div:first-child:not([data-has-browser-hole="true"]) {
  border-right: 1px solid rgba(255, 255, 255, 0.08) !important;
}
html[data-agy-we-active="1"]:not([data-agy-we-hole="1"]):not(#agy-we-none) [data-testid="sidebar-split"] > div:first-child :is(.bg-sidebar, [data-testid="project-header"], [data-testid="plugins-section-header"], [data-testid="section-header"], [data-testid="pinned-section-header"], .agy-row-actions) {
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  border: none !important;
  box-shadow: none !important;
}
html[data-agy-we-active="1"]:not([data-agy-we-hole="1"]):not(#agy-we-none) [data-testid="conversation-view"]::before,
html[data-agy-we-active="1"]:not([data-agy-we-hole="1"]):not(#agy-we-none) :is([data-testid="conversation-view"], [data-side-panel-body]) div.pointer-events-none[class*="bottom-0"]:not([data-testid="conversation-navigator"]):not([class*="inset-y-0"]):not([class*="top-0"]) {
  display: none !important;
  background: transparent !important;
  background-image: none !important;
  opacity: 0 !important;
}
html[data-agy-we-active="1"]:not([data-agy-we-hole="1"]) #ag-prism-wallpaper-root {
  display: none !important;
  visibility: hidden !important;
  opacity: 0 !important;
}
html[data-agy-we-active="1"]:not([data-agy-we-hole="1"]) [data-testid="plugin-theme-home-wallpaper"] {
  display: none !important;
  opacity: 0 !important;
  pointer-events: none !important;
}
#agy-we-layer {
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  overflow: hidden;
  contain: strict;
  opacity: 0;
  visibility: hidden;
  transition: opacity 220ms ease;
}
html[data-agy-we-active="1"]:not([data-agy-we-hole="1"]) #agy-we-layer {
  opacity: 1;
  visibility: visible;
}
#agy-we-layer .agy-we-stage {
  position: absolute;
  inset: 0;
  transform-origin: center center;
  will-change: transform, opacity;
}
#agy-we-layer .agy-we-media {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
  display: block;
  pointer-events: none;
}
#agy-we-scrim {
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  opacity: 0;
  transition: opacity 200ms ease;
}
html[data-agy-we-active="1"]:not([data-agy-we-hole="1"]) #agy-we-scrim {
  opacity: 1;
}
`;
}

function buildLiquidGlassCss() {
  return `
html[data-agy-we-glass="1"] {
  --agy-we-surface-dark: rgba(var(--agy-we-rgb, 17, 19, 26), var(--agy-we-alpha, 0.78));
  --agy-we-sidebar-bg: rgba(var(--agy-we-rgb, 17, 19, 26), var(--agy-we-sb-alpha, 0.72));
  --agy-we-chat-bg: rgba(var(--agy-we-rgb, 17, 19, 26), var(--agy-we-chat-alpha, 0.55));
  --agy-we-float-bg: rgba(var(--agy-we-rgb, 17, 19, 26), var(--agy-we-float-alpha, 0.85));
  --agy-we-border-col: rgba(255, 255, 255, calc(0.16 * var(--agy-we-border, 0.75)));
  --agy-we-sheen-col: rgba(255, 255, 255, calc(0.22 * var(--agy-we-sheen, 0.8)));
}
html[data-agy-we-glass="1"][data-agy-we-theme="light"] {
  --agy-we-border-col: rgba(15, 23, 42, calc(0.15 * var(--agy-we-border, 0.75)));
  --agy-we-sheen-col: rgba(255, 255, 255, calc(0.65 * var(--agy-we-sheen, 0.8)));
}
html[data-agy-we-glass="1"][data-agy-we-left-sb="1"]:not([data-agy-we-hole="1"]):not(#agy-we-none):not(#agy-we-none2) [data-testid="sidebar-split"] > div:first-child:not([data-has-browser-hole="true"]):not([data-has-drawer-browser-hole="true"]) {
  background: var(--agy-we-sidebar-bg) !important;
  background-color: var(--agy-we-sidebar-bg) !important;
  backdrop-filter: blur(var(--agy-we-sb-blur, 14px)) saturate(140%) !important;
  -webkit-backdrop-filter: blur(var(--agy-we-sb-blur, 14px)) saturate(140%) !important;
  border-radius: var(--agy-we-sb-radius, 14px) !important;
  border: 1px solid var(--agy-we-border-col) !important;
  box-shadow: inset 0 1px 0 var(--agy-we-sheen-col) !important;
}
html[data-agy-we-glass="1"][data-agy-we-left-sb="1"]:not([data-agy-we-hole="1"]):not(#agy-we-none):not(#agy-we-none2) [data-testid="sidebar-split"] > div:first-child :is(.bg-sidebar, [data-testid="project-header"], [data-testid="plugins-section-header"], [data-testid="section-header"], [data-testid="pinned-section-header"], .agy-row-actions) {
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  border: none !important;
  box-shadow: none !important;
  border-radius: 0 !important;
}
html[data-agy-we-glass="1"][data-agy-we-left-sb="1"]:not([data-agy-we-hole="1"]):not(#agy-we-none):not(#agy-we-none2) [data-testid="sidebar-split"] > div:first-child [data-testid="project-header"]:hover {
  background: rgba(255, 255, 255, 0.05) !important;
  border-radius: 8px !important;
}
html[data-agy-we-glass="1"][data-agy-we-chat="1"] :is([data-testid="user-message-bubble"], [data-testid="tool-group-collapsible"], [data-testid="worked-for-collapsible"], [data-testid="conversation-view"] pre):not([data-has-browser-hole="true"]) {
  background: var(--agy-we-chat-bg) !important;
  background-color: var(--agy-we-chat-bg) !important;
  backdrop-filter: blur(var(--agy-we-chat-blur, 10px)) saturate(135%) !important;
  -webkit-backdrop-filter: blur(var(--agy-we-chat-blur, 10px)) saturate(135%) !important;
  border: 1px solid var(--agy-we-border-col) !important;
  box-shadow: inset 0 1px 0 var(--agy-we-sheen-col) !important;
}
html[data-agy-we-glass="1"][data-agy-we-composer="1"]:not(#agy-we-none) [data-testid="agent-input-box"] {
  background: transparent !important;
  background-color: transparent !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  box-shadow: none !important;
}
html[data-agy-we-glass="1"][data-agy-we-composer="1"]:not(#agy-we-none) [data-testid="agent-input-box"] .surface-composer {
  background: var(--agy-we-surface-dark) !important;
  background-color: var(--agy-we-surface-dark) !important;
  backdrop-filter: blur(var(--agy-we-blur, 12px)) saturate(145%) !important;
  -webkit-backdrop-filter: blur(var(--agy-we-blur, 12px)) saturate(145%) !important;
  border: 1px solid var(--agy-we-border-col) !important;
  box-shadow: inset 0 1px 0 var(--agy-we-sheen-col), 0 8px 28px rgba(0, 0, 0, 0.24) !important;
}
html[data-agy-we-glass="1"][data-agy-we-composer="1"]:not(#agy-we-none) [data-testid="agent-input-box"] .surface-composer-card {
  background: transparent !important;
  background-color: transparent !important;
}
html[data-agy-we-glass="1"] [role="dialog"],
html[data-agy-we-glass="1"] [data-testid="overview-panel"] {
  background: rgba(var(--agy-we-rgb, 17, 19, 26), var(--agy-we-settings-alpha, 0.82)) !important;
  backdrop-filter: blur(var(--agy-we-settings-blur, 18px)) saturate(150%) !important;
  -webkit-backdrop-filter: blur(var(--agy-we-settings-blur, 18px)) saturate(150%) !important;
  border-color: var(--agy-we-border-col) !important;
  box-shadow: inset 0 1px 0 var(--agy-we-sheen-col), 0 18px 48px rgba(0, 0, 0, 0.36) !important;
}
html[data-agy-we-glass="1"] [role="menu"],
html[data-agy-we-glass="1"] [role="listbox"],
html[data-agy-we-glass="1"] [data-radix-popper-content-wrapper] > * {
  background: var(--agy-we-float-bg) !important;
  backdrop-filter: blur(var(--agy-we-float-blur, 14px)) saturate(140%) !important;
  -webkit-backdrop-filter: blur(var(--agy-we-float-blur, 14px)) saturate(140%) !important;
  border-color: var(--agy-we-border-col) !important;
}
html[data-agy-we-glass="1"][data-agy-we-shadow="1"] :is([data-testid="planner-response-text"], [data-testid="user-message-content"]) {
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.45);
}
html[data-agy-we-glass="1"][data-agy-we-table="1"] :is(table, pre) {
  background: rgba(var(--agy-we-rgb, 17, 19, 26), 0.72) !important;
  border-radius: 8px;
}
html[data-agy-we-glass="1"]:not([data-agy-we-hole="1"]):not(#agy-we-none) [data-main-content-body] :is(.agy-card, [data-testid="customization-card"]) {
  background: rgba(var(--agy-we-rgb, 17, 19, 26), 0.56) !important;
  background-color: rgba(var(--agy-we-rgb, 17, 19, 26), 0.56) !important;
  backdrop-filter: blur(var(--agy-we-blur, 12px)) saturate(140%) !important;
  -webkit-backdrop-filter: blur(var(--agy-we-blur, 12px)) saturate(140%) !important;
  border: 1px solid var(--agy-we-border-col) !important;
  box-shadow: inset 0 1px 0 var(--agy-we-sheen-col) !important;
}
html[data-agy-we-glass="1"]:not([data-agy-we-hole="1"]):not(#agy-we-none) [data-main-content-body] :is(.agy-card, [data-testid="customization-card"]):hover {
  background: rgba(var(--agy-we-rgb, 17, 19, 26), 0.70) !important;
  background-color: rgba(var(--agy-we-rgb, 17, 19, 26), 0.70) !important;
}
html[data-agy-we-glass="1"]:not([data-agy-we-hole="1"]):not(#agy-we-none) [data-main-content-body]:has([data-testid="customizations-search"], [data-testid="plugins-tabs"], [data-testid="sidecars-view"]) .bg-card {
  background-color: rgba(var(--agy-we-rgb, 17, 19, 26), 0.58) !important;
  backdrop-filter: blur(var(--agy-we-blur, 12px)) saturate(140%) !important;
  -webkit-backdrop-filter: blur(var(--agy-we-blur, 12px)) saturate(140%) !important;
  border-color: var(--agy-we-border-col) !important;
}
html[data-agy-we-glass="1"]:not([data-agy-we-hole="1"]):not(#agy-we-none) [data-main-content-body] :is(.agy-field, [data-testid="plugins-tabs"]) {
  background: rgba(var(--agy-we-rgb, 17, 19, 26), 0.52) !important;
  background-color: rgba(var(--agy-we-rgb, 17, 19, 26), 0.52) !important;
  backdrop-filter: blur(var(--agy-we-blur, 12px)) saturate(140%) !important;
  -webkit-backdrop-filter: blur(var(--agy-we-blur, 12px)) saturate(140%) !important;
  border-color: var(--agy-we-border-col) !important;
}
`;
}

function buildUiCss() {
  return `
/* ── Hanging Rope Mascot ── */
#agy-we-rope {
  position: fixed;
  top: 0;
  z-index: 9980;
  cursor: grab;
  user-select: none;
  touch-action: none;
  transform-origin: top center;
  animation: agyWeSway 4.6s ease-in-out infinite;
  filter: drop-shadow(0 8px 16px rgba(0, 0, 0, 0.45));
  transition: transform 180ms ease, opacity 180ms ease;
}
#agy-we-rope:hover { filter: drop-shadow(0 10px 22px rgba(102, 157, 246, 0.5)); }
#agy-we-rope.dragging { animation: none; cursor: grabbing; transition: none; }
#agy-we-rope.settling { transition: left 380ms cubic-bezier(.22, 1, .36, 1), top 380ms cubic-bezier(.22, 1, .36, 1); }
#agy-we-rope img { display: block; width: 100%; height: 100%; object-fit: contain; pointer-events: none; }
@keyframes agyWeSway {
  0%, 100% { transform: rotate(-1.8deg); }
  50% { transform: rotate(1.8deg); }
}

/* ── Right-Edge Liquid Glass Drawer ── */
#agy-we-drawer-backdrop {
  position: fixed;
  inset: 0;
  z-index: 9984;
  background: rgba(0, 0, 0, 0.22);
  opacity: 0;
  pointer-events: none;
  transition: opacity 220ms ease;
}
#agy-we-drawer-backdrop.open { opacity: 1; pointer-events: auto; }
#agy-we-drawer {
  position: fixed;
  top: 12px;
  right: 12px;
  bottom: 12px;
  width: min(410px, calc(100vw - 24px));
  z-index: 9985;
  border-radius: 18px;
  background: rgba(15, 18, 28, 0.82);
  backdrop-filter: blur(24px) saturate(160%);
  -webkit-backdrop-filter: blur(24px) saturate(160%);
  border: 1px solid rgba(255, 255, 255, 0.16);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.22), 0 24px 64px rgba(0, 0, 0, 0.52);
  color: #eef2ff;
  font-family: Inter, "Microsoft YaHei UI", "PingFang SC", system-ui, sans-serif;
  display: flex;
  flex-direction: column;
  transform: translateX(108%);
  visibility: hidden;
  transition: transform 340ms cubic-bezier(.22, 1, .36, 1), visibility 340ms;
  overflow: hidden;
}
#agy-we-drawer.open { transform: translateX(0); visibility: visible; }
.agy-we-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 14px 16px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.09);
}
.agy-we-title-wrap { display: flex; align-items: center; gap: 10px; min-width: 0; }
.agy-we-title-logo { width: 28px; height: 28px; border-radius: 8px; object-fit: cover; border: 1px solid rgba(255,255,255,0.2); }
.agy-we-btn {
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.07);
  color: #e8ecf8;
  border-radius: 9px;
  padding: 6px 11px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  transition: background 140ms, border-color 140ms, transform 100ms;
}
.agy-we-btn:hover { background: rgba(255, 255, 255, 0.14); border-color: rgba(255, 255, 255, 0.26); }
.agy-we-btn:active { transform: scale(0.97); }
.agy-we-btn.primary { background: var(--agy-we-accent, #669DF6); border-color: transparent; color: #fff; }
.agy-we-btn.primary:hover { filter: brightness(1.08); }
.agy-we-btn.danger { background: rgba(239, 68, 68, 0.18); border-color: rgba(239, 68, 68, 0.35); color: #fca5a5; }
.agy-we-scroll { flex: 1; min-height: 0; overflow-y: auto; padding: 14px 16px; }
.agy-we-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.agy-we-grid.compact { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.agy-we-card {
  position: relative;
  border-radius: 12px;
  overflow: hidden;
  border: 1.5px solid rgba(255, 255, 255, 0.10);
  background: rgba(255, 255, 255, 0.04);
  cursor: pointer;
  transition: transform 160ms, border-color 160ms, box-shadow 160ms;
}
.agy-we-card:hover { transform: translateY(-2px); border-color: rgba(255, 255, 255, 0.28); }
.agy-we-card.active {
  border-color: var(--agy-we-accent, #669DF6);
  box-shadow: 0 0 0 2px rgba(102, 157, 246, 0.28);
}
.agy-we-card img { width: 100%; aspect-ratio: 16 / 10; object-fit: cover; display: block; background: #0d1220; }
.agy-we-card-meta {
  padding: 6px 8px;
  font-size: 11.5px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.agy-we-card-title { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex: 1; font-weight: 500; }
.agy-we-badge {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.10);
  color: rgba(255, 255, 255, 0.78);
  text-transform: uppercase;
  flex-shrink: 0;
}
.agy-we-card-actions {
  position: absolute;
  top: 6px;
  right: 6px;
  display: flex;
  gap: 4px;
  opacity: 0;
  transition: opacity 140ms;
}
.agy-we-card:hover .agy-we-card-actions { opacity: 1; }
.agy-we-mini-icon {
  width: 22px;
  height: 22px;
  border-radius: 6px;
  border: 0;
  background: rgba(10, 12, 20, 0.74);
  color: #fff;
  cursor: pointer;
  font-size: 12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.agy-we-mini-icon.fav { color: #fbbf24; opacity: 1; }

/* ── Full 6-Tab Settings Modal (Matching Screenshot Aesthetics) ── */
#agy-we-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 9992;
  background: rgba(4, 6, 12, 0.56);
  backdrop-filter: blur(8px);
  display: none;
  align-items: center;
  justify-content: center;
  padding: 20px;
}
#agy-we-modal-backdrop.open { display: flex; }
#agy-we-modal {
  width: min(880px, 95vw);
  height: min(690px, 90vh);
  border-radius: 20px;
  background: linear-gradient(155deg, rgba(22, 26, 38, 0.90), rgba(14, 17, 26, 0.94));
  backdrop-filter: blur(28px) saturate(160%);
  -webkit-backdrop-filter: blur(28px) saturate(160%);
  border: 1px solid rgba(255, 255, 255, 0.16);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.24), 0 32px 88px rgba(0, 0, 0, 0.65);
  color: #eef2ff;
  font-family: Inter, "Microsoft YaHei UI", "PingFang SC", system-ui, sans-serif;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.agy-we-modal-top {
  padding: 16px 22px 10px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.agy-we-modal-title-row { display: flex; align-items: baseline; gap: 10px; }
.agy-we-modal-title-row h2 { margin: 0; font-size: 16px; font-weight: 700; letter-spacing: 0.2px; }
.agy-we-count { font-size: 12px; color: rgba(255, 255, 255, 0.55); font-variant-numeric: tabular-nums; }
.agy-we-sub { font-size: 12px; color: rgba(255, 255, 255, 0.60); }
.agy-we-tabs {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 4px;
  margin: 4px 22px 12px;
  padding: 4px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.08);
}
.agy-we-tab {
  appearance: none;
  border: 0;
  background: transparent;
  color: rgba(255, 255, 255, 0.66);
  padding: 7px 6px;
  border-radius: 8px;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  transition: background 150ms, color 150ms;
}
.agy-we-tab:hover { color: #fff; background: rgba(255, 255, 255, 0.06); }
.agy-we-tab.active {
  background: rgba(255, 255, 255, 0.14);
  color: #fff;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.2);
}
.agy-we-modal-body { flex: 1; min-height: 0; overflow-y: auto; padding: 6px 22px 22px; }
.agy-we-sec-h { font-size: 15px; font-weight: 700; margin: 8px 0 12px; color: #f8fafc; }
.agy-we-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 11px 0;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}
.agy-we-row:last-child { border-bottom: 0; }
.agy-we-row-info { flex: 1; min-width: 0; }
.agy-we-row-title { font-size: 13.5px; font-weight: 600; color: #f1f5f9; }
.agy-we-row-desc { font-size: 11.5px; color: rgba(255, 255, 255, 0.56); margin-top: 2px; }
.agy-we-switch {
  width: 44px;
  height: 24px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.16);
  border: 1px solid rgba(255, 255, 255, 0.18);
  position: relative;
  cursor: pointer;
  flex-shrink: 0;
  transition: background 180ms;
}
.agy-we-switch.on { background: var(--agy-we-accent, #3b82f6); border-color: transparent; }
.agy-we-switch::after {
  content: "";
  position: absolute;
  top: 2px;
  left: 2px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.35);
  transition: transform 180ms cubic-bezier(.22, 1, .36, 1);
}
.agy-we-switch.on::after { transform: translateX(20px); }
.agy-we-slider-wrap { display: flex; align-items: center; gap: 10px; flex: 1; max-width: 420px; }
.agy-we-slider { flex: 1; accent-color: var(--agy-we-accent, #669DF6); cursor: pointer; }
.agy-we-pill-val {
  min-width: 54px;
  text-align: center;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  padding: 3px 8px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.09);
  border: 1px solid rgba(255, 255, 255, 0.12);
}
.agy-we-select, .agy-we-input {
  background: rgba(15, 19, 30, 0.85);
  color: #eef2ff;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 9px;
  padding: 6px 10px;
  font-size: 12.5px;
  outline: none;
}
.agy-we-select:focus, .agy-we-input:focus { border-color: var(--agy-we-accent, #669DF6); }

/* ── 3D Perspective Coverflow Mascot Carousel ── */
.agy-we-coverflow-wrap {
  margin: 10px 0 8px;
  padding: 12px 0 6px;
  display: flex;
  flex-direction: column;
  align-items: center;
}
.agy-we-coverflow-stage {
  position: relative;
  width: 100%;
  height: 228px;
  perspective: 960px;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}
.agy-we-cover-card {
  position: absolute;
  width: 146px;
  height: 204px;
  border-radius: 14px;
  padding: 10px 8px 8px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  background: rgba(255, 255, 255, 0.05);
  border: 1.5px solid rgba(255, 255, 255, 0.12);
  cursor: pointer;
  user-select: none;
  transition: transform 360ms cubic-bezier(.22, 1, .36, 1), opacity 300ms ease, border-color 220ms, box-shadow 220ms;
}
.agy-we-cover-card.selected {
  background: rgba(34, 42, 64, 0.72);
  border-color: var(--agy-we-accent, #669DF6);
  box-shadow: 0 0 0 1px rgba(102, 157, 246, 0.4), 0 12px 32px rgba(59, 130, 246, 0.25);
}
.agy-we-cover-card img { width: 112px; height: 150px; object-fit: contain; pointer-events: none; }
.agy-we-cover-label { font-size: 12px; font-weight: 600; color: rgba(255, 255, 255, 0.88); }
.agy-we-dots { display: flex; gap: 6px; margin-top: 8px; align-items: center; }
.agy-we-dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.24);
  cursor: pointer;
  transition: width 220ms, background 220ms;
}
.agy-we-dot.active { width: 22px; background: var(--agy-we-accent, #669DF6); }

/* ── Presets & Sub-cards ── */
.agy-we-preset-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(175px, 1fr)); gap: 10px; margin: 10px 0; }
.agy-we-preset-card {
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.05);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.agy-we-preset-card.active { border-color: var(--agy-we-accent, #669DF6); background: rgba(102, 157, 246, 0.12); }
.agy-we-swatch { width: 14px; height: 14px; border-radius: 50%; border: 1px solid rgba(255,255,255,0.4); display: inline-block; }

/* ── Native Antigravity Settings Nav Entry ── */
.agy-we-native-nav-btn {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  margin-top: 4px;
  border-radius: 8px;
  border: 1px solid rgba(102, 157, 246, 0.25);
  background: rgba(102, 157, 246, 0.10);
  color: inherit;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  text-align: left;
  transition: background 150ms, border-color 150ms;
}
.agy-we-native-nav-btn:hover { background: rgba(102, 157, 246, 0.22); border-color: rgba(102, 157, 246, 0.55); }
.agy-we-native-nav-btn img { width: 18px; height: 18px; border-radius: 4px; object-fit: cover; }

/* ── FX Canvas & Avatars ── */
#agy-we-fx-canvas {
  position: fixed;
  inset: 0;
  z-index: 9990;
  pointer-events: none;
}
.agy-we-msg-avatar {
  width: var(--agy-we-avatar-sz, 28px);
  height: var(--agy-we-avatar-sz, 28px);
  border-radius: 50%;
  object-fit: cover;
  border: 1px solid rgba(255,255,255,0.22);
  margin-right: 8px;
  flex-shrink: 0;
  vertical-align: middle;
}
`;
}

function createGlassLayer() {
  function ensureStyle(id, cssText) {
    let st = document.getElementById(id);
    if (!st) {
      st = document.createElement('style');
      st.id = id;
      stampNoTr(st);
      (document.head || document.documentElement).appendChild(st);
    }
    if (st.textContent !== cssText) st.textContent = cssText;
    return st;
  }

  ensureStyle('agy-we-ui-css', buildUiCss());
  ensureStyle('agy-we-wallpaper-css', buildWallpaperTransparencyCss());

  let lastOverlayKey = '';
  let overlayForceTimer = null;

  function computeDarkTheme() {
    const de = document.documentElement;
    return (
      de.getAttribute('data-ag-cs-theme') === 'dark' ||
      (!de.classList.contains('light') && !document.body?.classList.contains('theme-light'))
    );
  }

  function applyTitleBarOverlay(color, symbolColor, active) {
    state.titleBarOverlay = { color, symbolColor, active };
    const fn = window.electronNative?.setTitleBarOverlay;
    if (typeof fn === 'function') {
      Promise.resolve(fn({ color, symbolColor })).catch(() => {});
    }
  }

  function syncTitleBarOverlay(force = false) {
    const de = document.documentElement;
    const s = state.settings;
    const isDark = computeDarkTheme();
    const active = Boolean(s && s.enabled && s.activeId && de.getAttribute('data-agy-we-hole') !== '1');
    const color = active ? '#00000000' : (isDark ? '#121216' : '#f4f7fb');
    const symbolColor = isDark ? '#e5e7eb' : '#1e293b';
    const nextKey = `${active ? 1 : 0}|${color}|${symbolColor}`;
    if (!force && nextKey === lastOverlayKey) return;
    lastOverlayKey = nextKey;
    applyTitleBarOverlay(color, symbolColor, active);
  }

  const overlayObs = new MutationObserver(() => {
    syncTitleBarOverlay(false);
    if (overlayForceTimer) clearTimeout(overlayForceTimer);
    overlayForceTimer = setTimeout(() => {
      overlayForceTimer = null;
      syncTitleBarOverlay(true);
    }, 220);
  });
  overlayObs.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class', 'data-ag-cs-theme', 'data-agy-we-active', 'data-agy-we-hole'],
  });

  function sync(s) {
    if (!s) return;
    const de = document.documentElement;
    const isDark = computeDarkTheme();
    de.setAttribute('data-agy-we-theme', isDark ? 'dark' : 'light');

    const rgb = hexToRgbTuple(isDark ? s.glassColorDark : s.glassColorLight, isDark ? '17, 19, 26' : '244, 247, 251');
    de.style.setProperty('--agy-we-rgb', rgb);
    de.style.setProperty('--agy-we-alpha', (s.glassAlpha / 100).toFixed(2));
    de.style.setProperty('--agy-we-blur', `${s.blur}px`);
    de.style.setProperty('--agy-we-border', String(s.border));
    de.style.setProperty('--agy-we-sheen', (s.glassSheenStrength / 100).toFixed(2));
    de.style.setProperty('--agy-we-accent', s.accent || '#669DF6');
    de.style.setProperty('--agy-we-sb-alpha', (s.leftSidebarAlpha / 100).toFixed(2));
    de.style.setProperty('--agy-we-sb-blur', `${s.leftSidebarBlur}px`);
    de.style.setProperty('--agy-we-sb-radius', `${s.leftSidebarRadius}px`);
    de.style.setProperty('--agy-we-chat-alpha', (s.chatAlpha / 100).toFixed(2));
    de.style.setProperty('--agy-we-chat-blur', `${s.chatBlur}px`);
    de.style.setProperty('--agy-we-settings-alpha', (s.settingsGlassAlpha / 100).toFixed(2));
    de.style.setProperty('--agy-we-settings-blur', `${s.settingsGlassBlur}px`);
    de.style.setProperty('--agy-we-float-alpha', (s.floatersGlassAlpha / 100).toFixed(2));
    de.style.setProperty('--agy-we-float-blur', `${s.floatersGlassBlur}px`);

    if (s.glassEnabled) {
      ensureStyle('agy-we-glass-css', buildLiquidGlassCss());
      de.setAttribute('data-agy-we-glass', '1');
      de.setAttribute('data-agy-we-left-sb', s.leftSidebarGlass ? '1' : '0');
      de.setAttribute('data-agy-we-chat', s.chatGlass ? '1' : '0');
      de.setAttribute('data-agy-we-composer', s.composerGlass ? '1' : '0');
      de.setAttribute('data-agy-we-shadow', s.textShadow ? '1' : '0');
      de.setAttribute('data-agy-we-table', s.tableReadability ? '1' : '0');
    } else {
      ['data-agy-we-glass', 'data-agy-we-left-sb', 'data-agy-we-chat', 'data-agy-we-composer', 'data-agy-we-shadow', 'data-agy-we-table'].forEach((a) => de.removeAttribute(a));
      document.getElementById('agy-we-glass-css')?.remove();
    }

    syncTitleBarOverlay(false);
  }

  addCleanup(() => {
    overlayObs.disconnect();
    if (overlayForceTimer) {
      clearTimeout(overlayForceTimer);
      overlayForceTimer = null;
    }
    const isDark = computeDarkTheme();
    applyTitleBarOverlay(isDark ? '#121216' : '#f4f7fb', isDark ? '#e5e7eb' : '#1e293b', false);
    const de = document.documentElement;
    ['data-agy-we-active', 'data-agy-we-hole', 'data-agy-we-glass', 'data-agy-we-theme', 'data-agy-we-left-sb', 'data-agy-we-chat', 'data-agy-we-composer', 'data-agy-we-shadow', 'data-agy-we-table'].forEach((a) => de.removeAttribute(a));
    document.getElementById('agy-we-ui-css')?.remove();
    document.getElementById('agy-we-wallpaper-css')?.remove();
    document.getElementById('agy-we-glass-css')?.remove();
  });

  return { sync };
}

// ── client/wallpaper-layer.js ──
const WALLPAPER_FILTERS = {
  none: '',
  blur: 'blur(14px)',
  grayscale: 'grayscale(1)',
  sepia: 'sepia(0.75)',
  vivid: 'saturate(1.6)',
  warm: 'sepia(0.35) saturate(1.35) brightness(1.05)',
  cool: 'sepia(0.25) hue-rotate(175deg) saturate(1.3) brightness(1.03)',
  invert: 'invert(1)',
  brighten: 'brightness(1.3)',
  darken: 'brightness(0.72)',
  contrast: 'contrast(1.35)',
};

function createWallpaperLayer() {
  const layer = el('div', { id: 'agy-we-layer' });
  const scrim = el('div', { id: 'agy-we-scrim' });
  stampNoTr(layer);
  stampNoTr(scrim);
  document.body.prepend(scrim);
  document.body.prepend(layer);

  let currentKey = '';
  let currentType = '';
  let activeStage = null;
  let activeIframe = null;
  let activeVideo = null;
  let activeCanvasTimer = null;
  let activeSlideTimer = null;
  let rotationTimer = null;
  let onBattery = false;
  let winBlurred = false;
  let lastUserPropsJson = '';

  function sendIframeCmd(cmd, payload = {}) {
    if (!activeIframe || !activeIframe.contentWindow) return;
    try {
      activeIframe.contentWindow.postMessage({ __agyWe: 1, cmd, payload }, BASE_URL || '*');
    } catch { /* ignore */ }
  }

  function isOccluded(s) {
    if (!s) return true;
    if (s.paused) return true;
    if (s.pauseOnHidden && document.hidden) return true;
    if (s.pauseOnBlur && winBlurred) return true;
    if (s.pauseOnBattery && onBattery) return true;
    return false;
  }

  function syncHoleState() {
    const hole = Boolean(
      document.body?.getAttribute('data-has-browser-hole') === 'true' ||
      document.body?.getAttribute('data-has-drawer-browser-hole') === 'true'
    );
    if (hole) document.documentElement.setAttribute('data-agy-we-hole', '1');
    else document.documentElement.removeAttribute('data-agy-we-hole');
  }

  const holeObs = new MutationObserver(syncHoleState);
  holeObs.observe(document.body, { attributes: true, attributeFilter: ['data-has-browser-hole', 'data-has-drawer-browser-hole'] });
  syncHoleState();

  const onMsg = (evt) => {
    const data = evt.data;
    if (!data || typeof data !== 'object' || data.__agyWe !== 1) return;
    if (data.event === 'ready') {
      state.liveStats = { ...state.liveStats, ready: true, error: '', type: data.type || currentType };
      if (activeStage) {
        const poster = activeStage.querySelector('.agy-we-poster');
        if (poster) poster.style.opacity = '0';
      }
      const curProps = state.settings?.userProps?.[state.settings?.activeId];
      if (curProps && Object.keys(curProps).length) {
        sendIframeCmd('updateWebProps', { wire: Object.fromEntries(Object.entries(curProps).map(([k, v]) => [k, { value: v }])) });
      }
      notify('stats');
    } else if (data.event === 'error') {
      state.liveStats = { ...state.liveStats, ready: false, error: String(data.message || 'load error') };
      notify('stats');
    } else if (data.event === 'stats') {
      state.liveStats = {
        ...state.liveStats,
        fps: Number(data.fps) || 0,
        paused: Boolean(data.paused),
        type: data.type || currentType,
      };
      notify('stats');
    }
  };
  window.addEventListener('message', onMsg);

  function forwardPointer(cmd, e) {
    if (!activeIframe || (currentType !== 'scene' && currentType !== 'web')) return;
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 720;
    const u = Math.max(0, Math.min(1, e.clientX / w));
    const v = Math.max(0, Math.min(1, e.clientY / h));
    if (cmd === 'pushWheel') {
      sendIframeCmd('pushWheel', { dx: e.deltaX, dy: e.deltaY, mode: e.deltaMode });
    } else {
      sendIframeCmd('pushPointer', { u, v, buttons: e.buttons || 0 });
    }
  }
  const onPtrMove = (e) => forwardPointer('pushPointer', e);
  const onPtrDown = (e) => forwardPointer('pushPointer', e);
  const onPtrLeave = () => sendIframeCmd('pointerLeave');
  const onWheel = (e) => forwardPointer('pushWheel', e);
  document.addEventListener('pointermove', onPtrMove, { passive: true });
  document.addEventListener('pointerdown', onPtrDown, { passive: true });
  document.addEventListener('mouseleave', onPtrLeave, { passive: true });
  document.addEventListener('wheel', onWheel, { passive: true });

  const onVis = () => syncPlayback(state.settings);
  const onBlur = () => { winBlurred = true; syncPlayback(state.settings); };
  const onFocus = () => { winBlurred = false; syncPlayback(state.settings); };
  document.addEventListener('visibilitychange', onVis);
  window.addEventListener('blur', onBlur);
  window.addEventListener('focus', onFocus);

  if (typeof navigator.getBattery === 'function') {
    navigator.getBattery().then((bat) => {
      onBattery = !bat.charging;
      const onChg = () => { onBattery = !bat.charging; syncPlayback(state.settings); };
      bat.addEventListener('chargingchange', onChg);
      addCleanup(() => bat.removeEventListener('chargingchange', onChg));
    }).catch(() => {});
  }

  function clearActiveTimers() {
    if (activeCanvasTimer) { clearInterval(activeCanvasTimer); activeCanvasTimer = null; }
    if (activeSlideTimer) { clearInterval(activeSlideTimer); activeSlideTimer = null; }
  }

  function applyStageVisuals(stage, s) {
    if (!stage || !s) return;
    const flipX = s.flip ? 'scaleX(-1)' : '';
    const extraScale = s.parallaxEnabled ? 'scale(1.06)' : 'scale(1)';
    stage.style.transform = `${extraScale} ${flipX}`.trim();
    const filterParts = [];
    if (s.wallpaperBlur > 0) filterParts.push(`blur(${s.wallpaperBlur}px)`);
    if (s.backgroundBrightness !== 100) filterParts.push(`brightness(${s.backgroundBrightness}%)`);
    if (s.backgroundContrast !== 100) filterParts.push(`contrast(${s.backgroundContrast}%)`);
    if (s.backgroundSaturate !== 100) filterParts.push(`saturate(${s.backgroundSaturate}%)`);
    const baseFilter = WALLPAPER_FILTERS[s.filter] || '';
    if (baseFilter) filterParts.push(baseFilter);
    stage.style.filter = filterParts.join(' ');
    stage.style.opacity = String((s.wallpaperOpacity ?? 100) / 100);
  }

  function mountStage(item, s) {
    clearActiveTimers();
    const oldStage = activeStage;
    const stage = el('div', { className: 'agy-we-stage' });
    applyStageVisuals(stage, s);

    activeIframe = null;
    activeVideo = null;
    currentType = item.type;
    state.liveStats = { fps: 0, paused: false, type: item.type, ready: false, error: '' };

    const useLiveWebWallGl = (item.type === 'scene' || item.type === 'web') && s.sceneLive;

    if (useLiveWebWallGl) {
      const poster = el('img', {
        className: 'agy-we-media agy-we-poster',
        src: previewUrlFor(item),
        style: { objectFit: s.objectFit || 'cover', transition: 'opacity 320ms ease', opacity: '1' },
      });
      stage.appendChild(poster);

      const idEnc = encodeURIComponent(item.id);
      const q = new URLSearchParams({
        type: item.type,
        src: item.type === 'web' ? `${BASE_URL}/scene-files/${idEnc}/${item.file}` : idEnc,
        mediaBase: `${BASE_URL}/scene-files`,
        fit: s.objectFit || 'cover',
        sceneFps: String(s.sceneLiveFps || 30),
        muted: s.videoAudioEnabled && s.videoVolume > 0 ? 'false' : 'true',
        autoq: s.sceneAutoQuality ? '1' : '0',
        filter: s.filter || 'none',
      });
      const frame = el('iframe', {
        className: 'agy-we-media',
        src: `${BASE_URL}/scene-live/index.html?${q.toString()}`,
        sandbox: 'allow-scripts allow-same-origin',
      });
      activeIframe = frame;
      stage.appendChild(frame);
    } else if (item.type === 'video') {
      const vid = el('video', {
        className: 'agy-we-media',
        src: mediaUrlFor(item),
        autoplay: true,
        loop: true,
        playsinline: true,
        muted: !(s.videoAudioEnabled && s.videoVolume > 0),
        style: { objectFit: s.objectFit === 'stretch' ? 'fill' : (s.objectFit || 'cover') },
      });
      vid.playbackRate = Number(s.playbackRate) || 1;
      vid.volume = s.videoAudioEnabled ? (s.videoVolume || 0) / 100 : 0;
      activeVideo = vid;
      stage.appendChild(vid);

      if (s.edgeCompat || s.fpsCap > 0) {
        const cvs = el('canvas', { className: 'agy-we-media' });
        stage.appendChild(cvs);
        vid.style.opacity = '0.001';
        const fps = s.fpsCap > 0 ? s.fpsCap : 30;
        const ctx = cvs.getContext('2d');
        activeCanvasTimer = setInterval(() => {
          if (!ctx || vid.paused || vid.readyState < 2) return;
          const w = window.innerWidth || 1280;
          const h = window.innerHeight || 720;
          if (cvs.width !== w || cvs.height !== h) { cvs.width = w; cvs.height = h; }
          ctx.drawImage(vid, 0, 0, w, h);
        }, Math.round(1000 / fps));
      }
      if (!isOccluded(s)) vid.play().catch(() => {});
    } else {
      const slides = item.slides && item.slides.length ? item.slides : [item.file || item.preview];
      let slideIdx = 0;
      const img = el('img', {
        className: 'agy-we-media',
        src: slides[0] ? mediaUrlFor(item, slides[0]) : previewUrlFor(item),
        style: { objectFit: s.objectFit === 'stretch' ? 'fill' : (s.objectFit || 'cover'), transition: 'opacity 420ms ease' },
      });
      stage.appendChild(img);
      const sec = s.pictureSlideSeconds > 0 ? s.pictureSlideSeconds * 1000 : (item.slideIntervalMs || 0);
      if (slides.length > 1 && sec > 0) {
        activeSlideTimer = setInterval(() => {
          if (isOccluded(state.settings)) return;
          slideIdx = (slideIdx + 1) % slides.length;
          img.style.opacity = '0.3';
          setTimeout(() => {
            img.src = mediaUrlFor(item, slides[slideIdx]);
            img.style.opacity = '1';
          }, 200);
        }, sec);
      }
    }

    // Switch transition animation
    const tr = s.switchTransition || 'fade';
    const dur = s.switchTransitionSpeed === 'fast' ? 220 : s.switchTransitionSpeed === 'slow' ? 700 : 420;
    if (oldStage && tr !== 'cut') {
      const dirMap = { left: 'translateX(6%)', right: 'translateX(-6%)', up: 'translateY(6%)', down: 'translateY(-6%)' };
      stage.style.opacity = '0';
      if (tr === 'slide') stage.style.transform = `${stage.style.transform} ${dirMap[s.switchTransitionDir] || 'translateX(6%)'}`;
      else if (tr === 'zoom') stage.style.transform = `${stage.style.transform} scale(1.06)`;
      layer.appendChild(stage);
      requestAnimationFrame(() => {
        stage.style.transition = `opacity ${dur}ms ease, transform ${dur}ms cubic-bezier(.22,1,.36,1)`;
        oldStage.style.transition = `opacity ${dur}ms ease`;
        oldStage.style.opacity = '0';
        applyStageVisuals(stage, s);
        setTimeout(() => { oldStage.remove(); }, dur + 40);
      });
    } else {
      if (oldStage) oldStage.remove();
      layer.appendChild(stage);
    }

    activeStage = stage;
  }

  function syncPlayback(s) {
    if (!s) return;
    const paused = isOccluded(s);
    if (activeIframe) {
      sendIframeCmd(paused ? 'pause' : 'resume');
      sendIframeCmd('setVolume', { volume: s.videoAudioEnabled ? (s.videoVolume || 0) / 100 : 0 });
      sendIframeCmd('setFit', { fit: s.objectFit || 'cover' });
      sendIframeCmd('setSceneFps', { fps: s.sceneLiveFps || 30 });
      sendIframeCmd('setFilter', { filter: s.filter || 'none' });
    }
    if (activeVideo) {
      activeVideo.playbackRate = Number(s.playbackRate) || 1;
      activeVideo.muted = !(s.videoAudioEnabled && s.videoVolume > 0);
      activeVideo.volume = s.videoAudioEnabled ? (s.videoVolume || 0) / 100 : 0;
      activeVideo.style.objectFit = s.objectFit === 'stretch' ? 'fill' : (s.objectFit || 'cover');
      if (paused) activeVideo.pause();
      else activeVideo.play().catch(() => {});
    }
  }

  function syncRotation(s) {
    if (rotationTimer) { clearInterval(rotationTimer); rotationTimer = null; }
    if (!s || !s.enabled || !s.rotationEnabled) return;
    const intervalMs = Math.max(60000, (Number(s.rotationIntervalMin) || 15) * 60000);
    rotationTimer = setInterval(() => {
      const cur = state.settings;
      if (!cur || !cur.rotationEnabled || isOccluded(cur)) return;
      let pool = getFilteredLibrary(false);
      if (cur.rotationSource === 'favorites') {
        const favs = new Set(cur.favorites || []);
        pool = pool.filter((x) => favs.has(x.id));
      } else if (cur.rotationSource === 'playlist' && cur.rotationPlaylist) {
        const pl = state.playlists.find((p) => p.name === cur.rotationPlaylist);
        if (pl) {
          const ids = new Set(pl.items);
          pool = pool.filter((x) => ids.has(x.rawDirName) || ids.has(x.id));
        }
      }
      if (!pool.length) return;
      if (cur.rotationMode === 'random') {
        const cands = pool.length > 1 ? pool.filter((x) => x.id !== cur.activeId) : pool;
        const pick = cands[Math.floor(Math.random() * cands.length)];
        if (pick) patchSettings({ activeId: pick.id }, true);
      } else {
        const idx = pool.findIndex((x) => x.id === cur.activeId);
        const next = pool[(idx + 1) % pool.length];
        if (next) patchSettings({ activeId: next.id }, true);
      }
    }, intervalMs);
  }

  function sync(s) {
    if (!s) return;
    const item = s.enabled && s.activeId ? state.byId.get(s.activeId) : null;
    if (!item) {
      document.documentElement.removeAttribute('data-agy-we-active');
      currentKey = '';
      currentType = '';
      clearActiveTimers();
      if (activeStage) { activeStage.remove(); activeStage = null; }
      activeIframe = null;
      activeVideo = null;
      syncRotation(s);
      return;
    }

    document.documentElement.setAttribute('data-agy-we-active', '1');
    const isDark = document.documentElement.getAttribute('data-agy-we-theme') !== 'light';
    const scrimBase = isDark ? '6, 8, 14' : '244, 247, 252';
    scrim.style.background = `rgba(${scrimBase}, ${Number(s.scrim ?? 0.35)})`;

    const key = `${item.id}|${item.type}|${s.sceneLive ? 1 : 0}|${s.edgeCompat ? 1 : 0}|${s.fpsCap || 0}`;
    if (key !== currentKey) {
      currentKey = key;
      mountStage(item, s);
    } else {
      applyStageVisuals(activeStage, s);
    }

    const propsJson = JSON.stringify(s.userProps?.[item.id] || {});
    if (propsJson !== lastUserPropsJson) {
      lastUserPropsJson = propsJson;
      if (activeIframe && state.liveStats.ready) {
        const curProps = s.userProps?.[item.id] || {};
        sendIframeCmd('updateWebProps', { wire: Object.fromEntries(Object.entries(curProps).map(([k, v]) => [k, { value: v }])) });
      }
    }

    syncPlayback(s);
    syncRotation(s);
  }

  addCleanup(() => {
    clearActiveTimers();
    if (rotationTimer) clearInterval(rotationTimer);
    holeObs.disconnect();
    window.removeEventListener('message', onMsg);
    document.removeEventListener('pointermove', onPtrMove);
    document.removeEventListener('pointerdown', onPtrDown);
    document.removeEventListener('mouseleave', onPtrLeave);
    document.removeEventListener('wheel', onWheel);
    document.removeEventListener('visibilitychange', onVis);
    window.removeEventListener('blur', onBlur);
    window.removeEventListener('focus', onFocus);
    layer.remove();
    scrim.remove();
  });

  return { sync, getStageEl: () => activeStage };
}

// ── client/extensions.js ──
function createExtensions(wallpaperLayer) {
  // ── 1. Click & Trail FX Canvas (0fps when idle) ──
  const canvas = el('canvas', { id: 'agy-we-fx-canvas' });
  stampNoTr(canvas);
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  const particles = [];
  let fxRaf = 0;
  let lastTrailAt = 0;

  function resizeFx() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 720;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  function fxColor() {
    const s = state.settings;
    return (s && s.fxColor) || (s && s.accent) || '#669DF6';
  }

  function stepFx() {
    fxRaf = 0;
    const s = state.settings;
    if (!ctx || !s || !s.fxEnabled) {
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
      particles.length = 0;
      return;
    }
    resizeFx();
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 720;
    ctx.clearRect(0, 0, w, h);

    const now = performance.now();
    const alphaMul = (s.fxOpacity ?? 85) / 100;
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      const t = (now - p.t0) / p.life;
      if (t >= 1) {
        particles.splice(i, 1);
        continue;
      }
      const ease = 1 - t;
      ctx.save();
      ctx.globalAlpha = ease * alphaMul;
      ctx.strokeStyle = p.color;
      ctx.fillStyle = p.color;
      if (p.glow > 0) {
        ctx.shadowColor = p.color;
        ctx.shadowBlur = p.glow * 0.3;
      }
      if (p.kind === 'ripple') {
        ctx.lineWidth = 2.2 * ease + 0.6;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 6 + t * p.size * 0.55, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === 'spark' || p.kind === 'star') {
        const px = p.x + p.vx * t;
        const py = p.y + p.vy * t;
        ctx.beginPath();
        ctx.arc(px, py, Math.max(1.2, p.r * ease), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'trail') {
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.8, p.r * ease), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    if (particles.length > 0) {
      fxRaf = requestAnimationFrame(stepFx);
    }
  }

  function kickFx() {
    if (!fxRaf && particles.length > 0) fxRaf = requestAnimationFrame(stepFx);
  }

  const onFxDown = (e) => {
    const s = state.settings;
    if (!s || !s.fxEnabled || !s.fxClick) return;
    const color = fxColor();
    const now = performance.now();
    if (s.fxClickStyle === 'ripple') {
      particles.push({ kind: 'ripple', x: e.clientX, y: e.clientY, size: s.fxClickSize || 120, glow: s.fxClickGlow || 60, color, t0: now, life: 520 });
    } else {
      const cnt = s.fxClickStyle === 'star' ? 10 : 14;
      const spread = (s.fxClickSize || 120) * 0.6;
      for (let i = 0; i < cnt; i++) {
        const ang = (Math.PI * 2 * i) / cnt + Math.random() * 0.4;
        const spd = spread * (0.45 + Math.random() * 0.7);
        particles.push({
          kind: s.fxClickStyle,
          x: e.clientX,
          y: e.clientY,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          r: s.fxClickStyle === 'star' ? 4 : 3,
          glow: s.fxClickGlow || 60,
          color,
          t0: now,
          life: 460,
        });
      }
    }
    kickFx();
  };

  const onFxMove = (e) => {
    const s = state.settings;
    if (!s || !s.fxEnabled || !s.fxTrail) return;
    const now = performance.now();
    if (now - lastTrailAt < 14) return;
    lastTrailAt = now;
    const life = s.fxTrailLength || 320;
    const jx = s.fxTrailStyle === 'sparkle' ? (Math.random() - 0.5) * 14 : 0;
    const jy = s.fxTrailStyle === 'sparkle' ? (Math.random() - 0.5) * 14 : 0;
    particles.push({
      kind: 'trail',
      x: e.clientX + jx,
      y: e.clientY + jy,
      r: (s.fxTrailWidth || 3) * (s.fxTrailStyle === 'dots' ? 1.3 : 1),
      glow: s.fxTrailGlow || 60,
      color: fxColor(),
      t0: now,
      life,
    });
    if (particles.length > 220) particles.splice(0, particles.length - 220);
    kickFx();
  };

  document.addEventListener('pointerdown', onFxDown, { passive: true });
  document.addEventListener('pointermove', onFxMove, { passive: true });

  // ── 2. 3D Parallax (0fps when settled) ──
  let targetNx = 0;
  let targetNy = 0;
  let curNx = 0;
  let curNy = 0;
  let pxRaf = 0;

  function stepParallax() {
    pxRaf = 0;
    const s = state.settings;
    const stage = wallpaperLayer.getStageEl();
    if (!s || !s.parallaxEnabled) {
      if (stage) stage.style.translate = '';
      const rope = document.getElementById('agy-we-rope');
      if (rope) rope.style.translate = '';
      return;
    }
    const factor = 1 / Math.max(2, Number(s.parallaxSmoothness) || 12);
    curNx += (targetNx - curNx) * factor;
    curNy += (targetNy - curNy) * factor;
    if (stage) {
      const d = Number(s.parallaxWallpaperDepth) || 18;
      stage.style.translate = `${(-curNx * d).toFixed(2)}px ${(-curNy * d).toFixed(2)}px`;
    }
    const rope = document.getElementById('agy-we-rope');
    if (rope && !rope.classList.contains('dragging')) {
      const md = Number(s.parallaxMascotDepth) || 26;
      rope.style.translate = `${(curNx * md).toFixed(2)}px ${(curNy * md * 0.5).toFixed(2)}px`;
    }
    if (Math.abs(targetNx - curNx) > 0.002 || Math.abs(targetNy - curNy) > 0.002) {
      pxRaf = requestAnimationFrame(stepParallax);
    }
  }

  const onParallaxMove = (e) => {
    const s = state.settings;
    if (!s || !s.parallaxEnabled) return;
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 720;
    targetNx = (e.clientX / w - 0.5) * 2;
    targetNy = (e.clientY / h - 0.5) * 2;
    if (!pxRaf) pxRaf = requestAnimationFrame(stepParallax);
  };
  document.addEventListener('pointermove', onParallaxMove, { passive: true });

  // ── 3. Custom Fonts & Caret ──
  function syncFonts(s) {
    const existing = document.getElementById('agy-we-font-css');
    if (!s || (!s.fontCustom && !s.caretColor)) {
      existing?.remove();
      return;
    }
    const rules = [];
    if (s.fontCustom) {
      if (s.chatFont) {
        const f = JSON.stringify(s.chatFont);
        rules.push(`:is([data-testid="conversation-view"], [data-testid="planner-response-text"], [data-testid="user-message-content"]) { font-family: ${f}, system-ui, sans-serif !important; }`);
      }
      if (s.codeFont) {
        const cf = JSON.stringify(s.codeFont);
        rules.push(`:is(pre, code, .monaco-editor) { font-family: ${cf}, ui-monospace, monospace !important; }`);
      }
      if (s.fontSizeScale && s.fontSizeScale !== 100) {
        rules.push(`[data-testid="conversation-view"] { font-size: ${(s.fontSizeScale / 100).toFixed(2)}rem !important; }`);
      }
    }
    if (s.caretColor) {
      rules.push(`body textarea, body input, body [contenteditable="true"] { caret-color: ${s.caretColor} !important; }`);
    }
    if (!rules.length) {
      existing?.remove();
      return;
    }
    const st = existing || document.createElement('style');
    st.id = 'agy-we-font-css';
    stampNoTr(st);
    st.textContent = rules.join('\n');
    if (!st.parentNode) (document.head || document.documentElement).appendChild(st);
  }

  // ── 4. Session Avatars ──
  let avatarTimer = null;
  function syncAvatars(s) {
    document.documentElement.style.setProperty('--agy-we-avatar-sz', `${s?.avatarSize || 28}px`);
    if (!s || !s.avatarEnabled) {
      document.querySelectorAll('.agy-we-msg-avatar').forEach((n) => n.remove());
      return;
    }
    const injectInto = (selector, side) => {
      for (const node of document.querySelectorAll(selector)) {
        if (node.querySelector(':scope > .agy-we-msg-avatar')) continue;
        const img = el('img', {
          className: 'agy-we-msg-avatar',
          src: `${BASE_URL}/avatar/${side}?v=${encodeURIComponent(side === 'user' ? s.userAvatarFile || '' : s.assistantAvatarFile || '')}`,
        });
        stampNoTr(img);
        node.prepend(img);
      }
    };
    injectInto('[data-testid="user-message-bubble"]', 'user');
    injectInto('[data-testid="agent-response"]', 'assistant');
  }

  const avatarObs = new MutationObserver(() => {
    if (!state.settings?.avatarEnabled) return;
    if (avatarTimer) clearTimeout(avatarTimer);
    avatarTimer = setTimeout(() => syncAvatars(state.settings), 120);
  });
  avatarObs.observe(document.body, { childList: true, subtree: true });

  function sync(s) {
    if (!s) return;
    if (!s.fxEnabled && fxRaf) {
      cancelAnimationFrame(fxRaf);
      fxRaf = 0;
      particles.length = 0;
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    if (!s.parallaxEnabled) {
      if (pxRaf) { cancelAnimationFrame(pxRaf); pxRaf = 0; }
      const stage = wallpaperLayer.getStageEl();
      if (stage) stage.style.translate = '';
      const rope = document.getElementById('agy-we-rope');
      if (rope) rope.style.translate = '';
    }
    syncFonts(s);
    syncAvatars(s);
  }

  addCleanup(() => {
    if (fxRaf) cancelAnimationFrame(fxRaf);
    if (pxRaf) cancelAnimationFrame(pxRaf);
    if (avatarTimer) clearTimeout(avatarTimer);
    avatarObs.disconnect();
    document.removeEventListener('pointerdown', onFxDown);
    document.removeEventListener('pointermove', onFxMove);
    document.removeEventListener('pointermove', onParallaxMove);
    document.getElementById('agy-we-font-css')?.remove();
    document.querySelectorAll('.agy-we-msg-avatar').forEach((n) => n.remove());
    canvas.remove();
  });

  return { sync };
}

// ── client/rope-dock.js ──
const ROPE_BASE_BOX = {
  gemini: { w: 64, h: 83 },
  claude: { w: 64, h: 76 },
  gpt: { w: 64, h: 77 },
  custom: { w: 68, h: 82 },
};

const ROPE_REST_Y = 0;
const ROPE_MAX_PULL_Y = 44;
const ROPE_PREVIEW_DY = 20;
const ROPE_OPEN_DY = 64;
const ROPE_CLOSE_DY = -48;

function createRopeDock(onOpenSettings) {
  const rope = el('div', { id: 'agy-we-rope', title: '点击打开壁纸仓库 / 下拉展开 / 拖动调整位置' });
  const ropeImg = el('img', { alt: 'Mascot' });
  rope.appendChild(ropeImg);
  stampNoTr(rope);
  document.body.appendChild(rope);

  const backdrop = el('div', { id: 'agy-we-drawer-backdrop' });
  const drawer = el('aside', { id: 'agy-we-drawer' });
  stampNoTr(backdrop);
  stampNoTr(drawer);
  document.body.appendChild(backdrop);
  document.body.appendChild(drawer);

  let drawerOpen = false;
  let searchQuery = '';
  let filterMode = 'all'; // all | fav | scene | video | web | image
  let lastMascotSrc = '';

  function setDrawerOpen(next) {
    drawerOpen = Boolean(next);
    drawer.classList.toggle('open', drawerOpen);
    backdrop.classList.toggle('open', drawerOpen);
    drawer.style.transform = '';
    drawer.style.visibility = '';
    if (drawerOpen) renderDrawer();
  }

  backdrop.addEventListener('click', () => setDrawerOpen(false));

  // ── Dragging & Pull-Down Gesture on Hanging Rope ──
  let drag = null;

  function clampX(x, box) {
    const vw = window.innerWidth || 1280;
    return Math.max(8, Math.min(Math.max(8, vw - box.w - 8), x));
  }

  function clampPullY(dy) {
    if (dy <= 0) return ROPE_REST_Y;
    return Math.min(ROPE_MAX_PULL_Y, Math.round(dy * 0.42));
  }

  function currentBox() {
    const s = state.settings || {};
    const base = ROPE_BASE_BOX[s.ropeForm] || ROPE_BASE_BOX.gemini;
    const sc = Number(s.ropeScale) || 1;
    return { w: Math.round(base.w * sc), h: Math.round(base.h * sc) };
  }

  function applyPosition() {
    const s = state.settings || {};
    const box = currentBox();
    rope.style.width = `${box.w}px`;
    rope.style.height = `${box.h}px`;
    const vw = window.innerWidth || 1280;
    const saved = s.ropePos;
    const defX = vw - box.w - 152;
    const x = clampX(saved && Number.isFinite(Number(saved.x)) ? Number(saved.x) : defX, box);
    rope.style.left = `${x}px`;
    rope.style.top = `${ROPE_REST_Y}px`;
  }

  rope.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    try { rope.setPointerCapture(e.pointerId); } catch {}
    const rect = rope.getBoundingClientRect();
    const box = currentBox();
    const bx = clampX(rect.left, box);
    drag = {
      id: e.pointerId,
      sx: e.clientX,
      sy: e.clientY,
      bx,
      moved: false,
      lastX: bx,
    };
    rope.classList.add('dragging');
    rope.classList.remove('settling');
    e.preventDefault();
  });

  rope.addEventListener('pointermove', (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.sx;
    const dy = e.clientY - drag.sy;
    if (!drag.moved && dx * dx + dy * dy < 12) return;
    drag.moved = true;
    const box = currentBox();
    const x = clampX(drag.bx + dx, box);
    const y = clampPullY(dy);
    drag.lastX = x;
    rope.style.left = `${x}px`;
    rope.style.top = `${y}px`;

    // Live pull preview for drawer regardless of prior horizontal drag
    if (!drawerOpen && dy > ROPE_PREVIEW_DY) {
      const p = Math.min(1, (dy - ROPE_PREVIEW_DY) / (ROPE_OPEN_DY - ROPE_PREVIEW_DY));
      drawer.style.visibility = 'visible';
      drawer.style.transform = `translateX(${((1 - p) * 108).toFixed(1)}%)`;
    } else if (drawerOpen && dy < -ROPE_PREVIEW_DY) {
      const p = Math.max(0, 1 - (-dy - ROPE_PREVIEW_DY) / (Math.abs(ROPE_CLOSE_DY) - ROPE_PREVIEW_DY));
      drawer.style.visibility = 'visible';
      drawer.style.transform = `translateX(${((1 - p) * 108).toFixed(1)}%)`;
    } else {
      drawer.style.transform = '';
      drawer.style.visibility = '';
    }
  });

  function endDrag(e) {
    if (!drag || drag.id !== e.pointerId) return;
    const d = drag;
    const canceled = e.type === 'pointercancel';
    drag = null;
    try { rope.releasePointerCapture(e.pointerId); } catch {}
    rope.classList.remove('dragging');
    rope.classList.add('settling');
    const dy = e.clientY - d.sy;
    const box = currentBox();
    const finalX = Math.round(clampX(d.lastX, box));

    // Unconditionally anchor rope back to the top ceiling on release
    rope.style.left = `${finalX}px`;
    rope.style.top = `${ROPE_REST_Y}px`;
    drawer.style.transform = '';
    drawer.style.visibility = '';

    if (!canceled && !d.moved) {
      setDrawerOpen(!drawerOpen);
      return;
    }
    if (!canceled) {
      if (!drawerOpen && dy >= ROPE_OPEN_DY) setDrawerOpen(true);
      else if (drawerOpen && dy <= ROPE_CLOSE_DY) setDrawerOpen(false);
      patchSettings({ ropePos: { x: finalX, y: ROPE_REST_Y } }, true);
    }
  }
  rope.addEventListener('pointerup', endDrag);
  rope.addEventListener('pointercancel', endDrag);

  function renderDrawer() {
    if (!drawerOpen) return;
    const s = state.settings || {};
    const cur = s.activeId ? state.byId.get(s.activeId) : null;
    const favSet = new Set(s.favorites || []);
    const hiddenSet = new Set(s.hidden || []);

    let list = getFilteredLibrary(false);
    if (filterMode === 'fav') list = list.filter((x) => favSet.has(x.id));
    else if (filterMode !== 'all') list = list.filter((x) => x.type === filterMode);
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      list = list.filter((x) => x.title.toLowerCase().includes(q) || x.id.toLowerCase().includes(q));
    }

    drawer.innerHTML = '';

    // Header
    drawer.appendChild(
      el('div', { className: 'agy-we-head' }, [
        el('div', { className: 'agy-we-title-wrap' }, [
          el('img', { className: 'agy-we-title-logo', src: `${BASE_URL}/assets/logo.jpg` }),
          el('div', {}, [
            el('div', { style: { fontWeight: '700', fontSize: '14px' }, textContent: '壁纸仓库' }),
            el('div', { style: { fontSize: '11px', opacity: '0.62' }, textContent: `共 ${state.inventory.length} 张 · ${s.ropeForm === 'gemini' ? 'Gemini' : s.ropeForm === 'claude' ? 'Claude' : s.ropeForm === 'gpt' ? 'ChatGPT' : '自定义'}` }),
          ]),
        ]),
        el('div', { style: { display: 'flex', gap: '6px' } }, [
          el('button', { className: 'agy-we-btn primary', textContent: '完整设置', onClick: () => { setDrawerOpen(false); onOpenSettings('library'); } }),
          el('button', { className: 'agy-we-btn', textContent: '×', onClick: () => setDrawerOpen(false) }),
        ]),
      ])
    );

    const body = el('div', { className: 'agy-we-scroll' });

    // Current Wallpaper Card
    const curCard = el('div', {
      style: {
        padding: '10px',
        borderRadius: '12px',
        background: 'rgba(255,255,255,0.06)',
        border: '1px solid rgba(255,255,255,0.10)',
        marginBottom: '12px',
      },
    });
    if (cur) {
      curCard.appendChild(
        el('div', { style: { display: 'flex', gap: '10px', alignItems: 'center', marginBottom: '10px' } }, [
          el('img', { src: previewUrlFor(cur), style: { width: '78px', height: '48px', borderRadius: '8px', objectFit: 'cover', flexShrink: '0' } }),
          el('div', { style: { minWidth: '0', flex: '1' } }, [
            el('div', { style: { fontWeight: '600', fontSize: '13px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }, textContent: cur.title }),
            el('div', { style: { fontSize: '11px', opacity: '0.68', marginTop: '2px' }, textContent: `${cur.type.toUpperCase()} · ${s.paused ? '已暂停' : '播放中'}${state.liveStats.fps ? ` · ${state.liveStats.fps} FPS` : ''}` }),
          ]),
        ])
      );
    } else {
      curCard.appendChild(el('div', { style: { fontSize: '12px', opacity: '0.7', marginBottom: '8px' }, textContent: '当前未选择壁纸，点击下方任意缩略图立即应用。' }));
    }

    curCard.appendChild(
      el('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } }, [
        el('button', { className: 'agy-we-btn', textContent: s.paused ? '▶ 继续' : '⏸ 暂停', onClick: () => patchSettings({ paused: !s.paused }, true) }),
        el('button', { className: 'agy-we-btn', textContent: '⏮ 上一张', onClick: () => stepWallpaper(-1) }),
        el('button', { className: 'agy-we-btn', textContent: '⏭ 下一张', onClick: () => stepWallpaper(1) }),
        el('button', { className: 'agy-we-btn', textContent: '🎲 随机', onClick: () => randomWallpaper() }),
        cur ? el('button', { className: 'agy-we-btn danger', textContent: '清除', onClick: () => patchSettings({ activeId: '' }, true) }) : null,
      ])
    );
    body.appendChild(curCard);

    // Quick Sliders
    const mkQuickSlider = (label, key, min, max, step, fmt) => {
      const valNode = el('span', { className: 'agy-we-pill-val', style: { minWidth: '42px', fontSize: '11px' }, textContent: fmt(s[key]) });
      const inp = el('input', {
        type: 'range',
        className: 'agy-we-slider',
        min, max, step,
        value: s[key],
        onInput: (e) => {
          const v = Number(e.target.value);
          valNode.textContent = fmt(v);
          patchSettings({ [key]: v }, false);
        },
      });
      return el('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' } }, [
        el('span', { style: { fontSize: '11.5px', width: '68px', opacity: '0.78' }, textContent: label }),
        inp,
        valNode,
      ]);
    };
    body.appendChild(
      el('div', { style: { marginBottom: '12px', padding: '8px 10px', borderRadius: '10px', background: 'rgba(255,255,255,0.03)' } }, [
        mkQuickSlider('壁纸不透明', 'wallpaperOpacity', 5, 100, 1, (v) => `${v}%`),
        mkQuickSlider('壁纸模糊', 'wallpaperBlur', 0, 40, 1, (v) => `${v}px`),
        mkQuickSlider('暗角遮罩', 'scrim', 0, 0.9, 0.05, (v) => `${Math.round(v * 100)}%`),
        mkQuickSlider('玻璃不透明', 'glassAlpha', 5, 98, 1, (v) => `${v}%`),
      ])
    );

    // Search + Filter Chips
    const searchInp = el('input', {
      type: 'search',
      className: 'agy-we-input',
      placeholder: '搜索壁纸标题 / ID...',
      value: searchQuery,
      style: { width: '100%', marginBottom: '8px' },
      onInput: (e) => { searchQuery = e.target.value; renderDrawer(); },
    });
    body.appendChild(searchInp);

    const chips = [
      ['all', '全部'],
      ['fav', '⭐ 收藏'],
      ['scene', '场景'],
      ['video', '视频'],
      ['web', '网页'],
      ['image', '图片'],
    ];
    body.appendChild(
      el('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '5px', marginBottom: '10px' } },
        chips.map(([k, lbl]) => el('button', {
          className: `agy-we-btn ${filterMode === k ? 'primary' : ''}`,
          style: { padding: '4px 9px', fontSize: '11px' },
          textContent: lbl,
          onClick: () => { filterMode = k; renderDrawer(); },
        }))
      )
    );

    // Grid
    const grid = el('div', { className: `agy-we-grid ${s.compactLayout ? 'compact' : ''}` });
    for (const item of list) {
      const isFav = favSet.has(item.id);
      const isAct = s.activeId === item.id;
      const card = el('div', {
        className: `agy-we-card ${isAct ? 'active' : ''}`,
        onClick: () => patchSettings({ activeId: item.id, enabled: true, paused: false }, true),
      }, [
        el('img', { src: previewUrlFor(item), loading: 'lazy' }),
        el('div', { className: 'agy-we-card-actions' }, [
          el('button', {
            className: `agy-we-mini-icon ${isFav ? 'fav' : ''}`,
            title: isFav ? '取消收藏' : '收藏',
            textContent: isFav ? '★' : '☆',
            onClick: (e) => {
              e.stopPropagation();
              const nextFavs = isFav ? (s.favorites || []).filter((id) => id !== item.id) : [...(s.favorites || []), item.id];
              patchSettings({ favorites: nextFavs }, true);
            },
          }),
          el('button', {
            className: 'agy-we-mini-icon',
            title: '从列表隐藏',
            textContent: '✕',
            onClick: (e) => {
              e.stopPropagation();
              const nextHid = hiddenSet.has(item.id) ? [...hiddenSet] : [...hiddenSet, item.id];
              patchSettings({ hidden: nextHid }, true);
            },
          }),
        ]),
        el('div', { className: 'agy-we-card-meta' }, [
          el('span', { className: 'agy-we-card-title', textContent: item.title }),
          el('span', { className: 'agy-we-badge', textContent: item.type }),
        ]),
      ]);
      grid.appendChild(card);
    }
    if (!list.length) {
      grid.appendChild(el('div', { style: { gridColumn: '1 / -1', textAlign: 'center', padding: '24px 0', opacity: '0.6', fontSize: '12px' }, textContent: '暂无匹配的壁纸，可前往「完整设置 → 壁纸库」添加目录或上传本地壁纸。' }));
    }
    body.appendChild(grid);
    drawer.appendChild(body);
  }

  function sync(s) {
    if (!s) return;
    rope.style.display = s.ropeShown ? 'block' : 'none';
    const nextSrc = ropeUrlFor(s.ropeForm || 'gemini');
    if (nextSrc !== lastMascotSrc) {
      lastMascotSrc = nextSrc;
      ropeImg.src = nextSrc;
    }
    applyPosition();
    if (drawerOpen) renderDrawer();
  }

  const onResize = () => applyPosition();
  window.addEventListener('resize', onResize);

  addCleanup(() => {
    window.removeEventListener('resize', onResize);
    rope.remove();
    drawer.remove();
    backdrop.remove();
  });

  return {
    sync,
    openDrawer: () => setDrawerOpen(true),
    closeDrawer: () => setDrawerOpen(false),
  };
}

// ── client/settings-ui.js ──
const TABS = [
  ['library', '壁纸库'],
  ['appearance', '外观'],
  ['playback', '播放'],
  ['system', '系统'],
  ['extensions', '扩展'],
  ['about', '关于'],
];

const MASCOT_OPTIONS = [
  { id: 'claude', label: 'Claude' },
  { id: 'gemini', label: 'Gemini' },
  { id: 'gpt', label: 'ChatGPT' },
  { id: 'custom', label: '自定义' },
];

function createSettingsUi(ropeDock) {
  const backdrop = el('div', { id: 'agy-we-modal-backdrop' });
  const modal = el('div', { id: 'agy-we-modal' });
  backdrop.appendChild(modal);
  stampNoTr(backdrop);
  document.body.appendChild(backdrop);

  let isOpen = false;
  let activeTab = 'system';
  let libFilter = 'all';
  let libSearch = '';
  let activePropsCache = { id: '', props: [] };
  let diagLogs = [];

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });

  function open(tab = null) {
    if (tab && TABS.some(([id]) => id === tab)) activeTab = tab;
    isOpen = true;
    backdrop.classList.add('open');
    render();
    if (activeTab === 'appearance' && !state.systemFonts.length) {
      apiGet('/api/system-fonts').then((r) => { state.systemFonts = r.fonts || []; if (isOpen) render(); }).catch(() => {});
    }
    if (activeTab === 'library' && state.settings?.activeId) {
      loadPropsFor(state.settings.activeId);
    }
    if (activeTab === 'extensions') {
      apiGet('/api/diag').then((r) => { diagLogs = r.entries || []; if (isOpen) render(); }).catch(() => {});
    }
  }

  function close() {
    isOpen = false;
    backdrop.classList.remove('open');
  }

  function loadPropsFor(id) {
    if (!id || activePropsCache.id === id) return;
    apiGet(`/api/props/${encodeURIComponent(id)}`)
      .then((res) => {
        activePropsCache = { id, props: res.props || [] };
        if (isOpen && activeTab === 'library') render();
      })
      .catch(() => {});
  }

  function mkSwitchRow(title, desc, checked, onChange) {
    const sw = el('button', {
      type: 'button',
      className: `agy-we-switch ${checked ? 'on' : ''}`,
      onClick: () => onChange(!checked),
    });
    return el('div', { className: 'agy-we-row' }, [
      el('div', { className: 'agy-we-row-info' }, [
        el('div', { className: 'agy-we-row-title', textContent: title }),
        desc ? el('div', { className: 'agy-we-row-desc', textContent: desc }) : null,
      ]),
      sw,
    ]);
  }

  function mkSliderRow(title, desc, key, min, max, step, fmt) {
    const s = state.settings || {};
    const valPill = el('span', { className: 'agy-we-pill-val', textContent: fmt(s[key]) });
    const slider = el('input', {
      type: 'range',
      className: 'agy-we-slider',
      min, max, step,
      value: s[key],
      onInput: (e) => {
        const v = Number(e.target.value);
        valPill.textContent = fmt(v);
        patchSettings({ [key]: v }, false);
      },
    });
    return el('div', { className: 'agy-we-row' }, [
      el('div', { className: 'agy-we-row-info', style: { maxWidth: '230px' } }, [
        el('div', { className: 'agy-we-row-title', textContent: title }),
        desc ? el('div', { className: 'agy-we-row-desc', textContent: desc }) : null,
      ]),
      el('div', { className: 'agy-we-slider-wrap' }, [slider, valPill]),
    ]);
  }

  function mkSelectRow(title, desc, value, options, onChange) {
    const sel = el('select', {
      className: 'agy-we-select',
      onChange: (e) => onChange(e.target.value),
    }, options.map(([val, lbl]) => {
      const opt = el('option', { value: val, textContent: lbl });
      if (String(val) === String(value)) opt.selected = true;
      return opt;
    }));
    return el('div', { className: 'agy-we-row' }, [
      el('div', { className: 'agy-we-row-info' }, [
        el('div', { className: 'agy-we-row-title', textContent: title }),
        desc ? el('div', { className: 'agy-we-row-desc', textContent: desc }) : null,
      ]),
      sel,
    ]);
  }

  function uploadFile(kind, accept, onDone) {
    const input = el('input', { type: 'file', accept, style: { display: 'none' } });
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      input.remove();
      if (!file) return;
      const buf = await file.arrayBuffer();
      const res = await fetch(`${BASE_URL}/api/uploads`, {
        method: 'POST',
        headers: {
          'X-Kind': kind,
          'X-Filename': encodeURIComponent(file.name),
        },
        body: buf,
      });
      const json = await res.json().catch(() => ({}));
      if (json?.settings) state.settings = json.settings;
      await refreshAll(false);
      if (typeof onDone === 'function') onDone(json);
    });
    document.body.appendChild(input);
    input.click();
  }

  function renderSystemTab(body) {
    const s = state.settings || {};
    body.appendChild(el('div', { className: 'agy-we-sec-h', textContent: '聊天吉祥物' }));
    body.appendChild(mkSwitchRow('显示吉祥物', '关闭后隐藏吉祥物与壁纸仓库抽屉', s.ropeShown, (v) => patchSettings({ ropeShown: v }, true)));

    // 3D Coverflow Mascot Selector (Default Gemini, backups Claude & ChatGPT)
    body.appendChild(el('div', { className: 'agy-we-row-title', style: { marginTop: '10px' }, textContent: '吉祥物形态' }));
    const forms = s.customMascotFile ? MASCOT_OPTIONS : MASCOT_OPTIONS.filter((m) => m.id !== 'custom');
    const selectedIdx = Math.max(0, forms.findIndex((m) => m.id === (s.ropeForm || 'gemini')));

    const stage = el('div', { className: 'agy-we-coverflow-stage' });
    forms.forEach((m, idx) => {
      const offset = idx - selectedIdx;
      const abs = Math.abs(offset);
      const tx = offset * 158;
      const scale = abs === 0 ? 1 : Math.max(0.68, 1 - abs * 0.17);
      const rotY = offset === 0 ? 0 : (offset < 0 ? 22 : -22);
      const opacity = abs > 2 ? 0 : abs === 0 ? 1 : abs === 1 ? 0.86 : 0.45;
      const card = el('div', {
        className: `agy-we-cover-card ${offset === 0 ? 'selected' : ''}`,
        style: {
          transform: `translateX(${tx}px) scale(${scale}) rotateY(${rotY}deg)`,
          opacity: String(opacity),
          zIndex: String(10 - abs),
        },
        onClick: () => patchSettings({ ropeForm: m.id }, true),
      }, [
        el('img', { src: ropeUrlFor(m.id) }),
        el('div', { className: 'agy-we-cover-label', textContent: m.label }),
      ]);
      stage.appendChild(card);
    });

    const dots = el('div', { className: 'agy-we-dots' }, forms.map((m, idx) =>
      el('div', {
        className: `agy-we-dot ${idx === selectedIdx ? 'active' : ''}`,
        title: m.label,
        onClick: () => patchSettings({ ropeForm: m.id }, true),
      })
    ));

    body.appendChild(el('div', { className: 'agy-we-coverflow-wrap' }, [stage, dots]));

    body.appendChild(
      el('div', { style: { display: 'flex', gap: '8px', justifyContent: 'center', marginBottom: '12px' } }, [
        el('button', { className: 'agy-we-btn', textContent: '上传自定义吉祥物 PNG', onClick: () => uploadFile('mascot', '.png,.webp,.gif', () => render()) }),
        el('button', { className: 'agy-we-btn', textContent: '重置吉祥物位置', onClick: () => patchSettings({ ropePos: null }, true) }),
      ])
    );

    body.appendChild(mkSliderRow('吉祥物大小', '缩放右上角拉绳吉祥物尺寸', 'ropeScale', 0.5, 2.0, 0.05, (v) => `${Math.round(v * 100)}%`));
    body.appendChild(mkSwitchRow('紧凑布局', '常规网格 · 分页紧凑显示更多壁纸缩略图', s.compactLayout, (v) => patchSettings({ compactLayout: v }, true)));
    body.appendChild(mkSwitchRow('Edge 兼容', '视频壁纸走 canvas 限帧渲染以提升兼容性', s.edgeCompat, (v) => patchSettings({ edgeCompat: v }, true)));
    body.appendChild(mkSelectRow('适配目标', '自动检测 · 手选可覆盖宿主样式优先级', s.adapterTarget, [
      ['auto', '自动检测'],
      ['obsidian-prism', 'Obsidian Prism 协同'],
      ['native', 'Antigravity 原生'],
    ], (v) => patchSettings({ adapterTarget: v }, true)));
    body.appendChild(mkSwitchRow('主题随壁纸', '切换壁纸后自动参考壁纸明暗偏好', s.themeFollow, (v) => patchSettings({ themeFollow: v }, true)));
  }

  function renderLibraryTab(body) {
    const s = state.settings || {};
    const cur = s.activeId ? state.byId.get(s.activeId) : null;
    if (cur) loadPropsFor(cur.id);

    body.appendChild(
      el('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', marginBottom: '12px' } }, [
        el('button', { className: 'agy-we-btn primary', textContent: '🔄 重新扫描壁纸', onClick: () => refreshAll(true) }),
        el('button', { className: 'agy-we-btn', textContent: '📤 上传图片/视频壁纸', onClick: () => uploadFile('wallpaper', 'image/*,video/mp4,video/webm') }),
        el('button', { className: 'agy-we-btn', textContent: '🎲 随机换一张', onClick: () => randomWallpaper() }),
        cur ? el('button', { className: 'agy-we-btn danger', textContent: '清除当前壁纸', onClick: () => patchSettings({ activeId: '' }, true) }) : null,
      ])
    );

    // Extra folder management
    const dirInput = el('input', { className: 'agy-we-input', placeholder: '添加额外本地壁纸目录路径...', style: { flex: '1' } });
    body.appendChild(
      el('div', { style: { display: 'flex', gap: '8px', marginBottom: '10px' } }, [
        dirInput,
        el('button', {
          className: 'agy-we-btn',
          textContent: '添加目录',
          onClick: async () => {
            const p = dirInput.value.trim();
            if (!p) return;
            await patchSettings({ extraDirs: [...(s.extraDirs || []), p] }, true);
            await refreshAll(true);
            render();
          },
        }),
      ])
    );
    if ((s.extraDirs || []).length) {
      body.appendChild(
        el('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '10px' } },
          s.extraDirs.map((d) => el('span', { className: 'agy-we-pill-val', style: { display: 'inline-flex', alignItems: 'center', gap: '6px' } }, [
            d,
            el('button', {
              className: 'agy-we-mini-icon',
              textContent: '×',
              onClick: async () => {
                await patchSettings({ extraDirs: s.extraDirs.filter((x) => x !== d) }, true);
                await refreshAll(true);
              },
            }),
          ]))
        )
      );
    }

    // Inline project.json properties editor for current wallpaper
    if (cur && activePropsCache.id === cur.id && activePropsCache.props.length) {
      const visibleProps = activePropsCache.props.filter((p) => !p.hidden && p.ptype !== 'text' && p.ptype !== 'group');
      if (visibleProps.length) {
        const propBox = el('div', { style: { padding: '10px 12px', borderRadius: '12px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.10)', marginBottom: '14px' } });
        propBox.appendChild(el('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' } }, [
          el('strong', { style: { fontSize: '13px' }, textContent: `壁纸属性 · ${cur.title}` }),
          el('button', {
            className: 'agy-we-btn',
            textContent: '恢复默认属性',
            onClick: () => apiPost(`/api/props/${encodeURIComponent(cur.id)}`, { reset: true }).then((r) => { activePropsCache = { id: cur.id, props: r.props || [] }; render(); }),
          }),
        ]));
        for (const p of visibleProps.slice(0, 14)) {
          const sendVal = (val) => apiPost(`/api/props/${encodeURIComponent(cur.id)}`, { values: { [p.name]: val } }).then((r) => {
            if (r.settings) state.settings = r.settings;
            activePropsCache = { id: cur.id, props: r.props || [] };
          });
          if (p.ptype === 'bool') {
            propBox.appendChild(mkSwitchRow(p.text, '', Boolean(p.value), (v) => { p.value = v; sendVal(v); render(); }));
          } else if (p.ptype === 'slider') {
            const pill = el('span', { className: 'agy-we-pill-val', textContent: String(p.value) });
            const rng = el('input', {
              type: 'range', className: 'agy-we-slider',
              min: p.min ?? 0, max: p.max ?? 100, step: p.step ?? 0.01, value: Number(p.value) || 0,
              onInput: (e) => { const v = Number(e.target.value); pill.textContent = String(v); sendVal(v); },
            });
            propBox.appendChild(el('div', { className: 'agy-we-row' }, [el('div', { className: 'agy-we-row-title', textContent: p.text }), el('div', { className: 'agy-we-slider-wrap' }, [rng, pill])]));
          } else if (p.ptype === 'combo' && p.options?.length) {
            propBox.appendChild(mkSelectRow(p.text, '', String(p.value), p.options.map((o) => [String(o.value), o.label]), (val) => {
              const matched = p.options.find((o) => String(o.value) === val);
              sendVal(matched ? matched.value : val);
            }));
          }
        }
        body.appendChild(propBox);
      }
    }

    // Switch transition & Rotation
    body.appendChild(el('div', { className: 'agy-we-sec-h', textContent: '切换过场与自动轮播' }));
    body.appendChild(mkSelectRow('切换动画', '更换壁纸时的过渡方式', s.switchTransition, [['cut', '立即切换'], ['fade', '淡入淡出'], ['slide', '滑动过渡'], ['zoom', '缩放过渡']], (v) => patchSettings({ switchTransition: v }, true)));
    body.appendChild(mkSwitchRow('自动轮播', '按设定间隔自动切换壁纸', s.rotationEnabled, (v) => patchSettings({ rotationEnabled: v }, true)));
    if (s.rotationEnabled) {
      body.appendChild(mkSliderRow('轮播间隔', '每次切换壁纸的分钟数', 'rotationIntervalMin', 1, 180, 1, (v) => `${v} 分钟`));
      body.appendChild(mkSelectRow('轮播顺序', '', s.rotationMode, [['sequential', '顺序轮播'], ['random', '随机轮播']], (v) => patchSettings({ rotationMode: v }, true)));
      body.appendChild(mkSelectRow('轮播范围', '', s.rotationSource, [['all', '全部壁纸'], ['favorites', '仅收藏'], ['playlist', 'WE 播放列表']], (v) => patchSettings({ rotationSource: v }, true)));
    }

    // Grid
    body.appendChild(el('div', { className: 'agy-we-sec-h', style: { marginTop: '14px' }, textContent: `壁纸列表 (${state.inventory.length})` }));
    const filterBar = el('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '10px', alignItems: 'center' } }, [
      el('input', { type: 'search', className: 'agy-we-input', placeholder: '筛选标题...', value: libSearch, style: { width: '180px' }, onInput: (e) => { libSearch = e.target.value; render(); } }),
      ...[['all', '全部'], ['fav', '收藏'], ['scene', '场景'], ['video', '视频'], ['web', '网页'], ['image', '图片']].map(([k, lbl]) =>
        el('button', { className: `agy-we-btn ${libFilter === k ? 'primary' : ''}`, textContent: lbl, onClick: () => { libFilter = k; render(); } })
      ),
      (s.hidden || []).length ? el('button', { className: 'agy-we-btn', textContent: `恢复已隐藏 (${s.hidden.length})`, onClick: () => patchSettings({ hidden: [] }, true) }) : null,
    ]);
    body.appendChild(filterBar);

    const favSet = new Set(s.favorites || []);
    let items = getFilteredLibrary(false);
    if (libFilter === 'fav') items = items.filter((x) => favSet.has(x.id));
    else if (libFilter !== 'all') items = items.filter((x) => x.type === libFilter);
    if (libSearch.trim()) {
      const q = libSearch.trim().toLowerCase();
      items = items.filter((x) => x.title.toLowerCase().includes(q) || x.id.toLowerCase().includes(q));
    }

    const grid = el('div', { className: 'agy-we-grid', style: { gridTemplateColumns: s.compactLayout ? 'repeat(4, minmax(0, 1fr))' : 'repeat(3, minmax(0, 1fr))' } });
    for (const item of items) {
      grid.appendChild(
        el('div', {
          className: `agy-we-card ${s.activeId === item.id ? 'active' : ''}`,
          onClick: () => patchSettings({ activeId: item.id, enabled: true, paused: false }, true),
        }, [
          el('img', { src: previewUrlFor(item), loading: 'lazy' }),
          el('div', { className: 'agy-we-card-meta' }, [
            el('span', { className: 'agy-we-card-title', textContent: item.title }),
            el('span', { className: 'agy-we-badge', textContent: item.type }),
          ]),
        ])
      );
    }
    body.appendChild(grid);
  }

  function renderAppearanceTab(body) {
    const s = state.settings || {};
    body.appendChild(el('div', { className: 'agy-we-sec-h', textContent: '液态玻璃预设' }));
    body.appendChild(mkSwitchRow('启用液态玻璃界面', '关闭后仅保留壁纸与吉祥物，界面恢复宿主/Obsidian Prism 原样', s.glassEnabled, (v) => patchSettings({ glassEnabled: v }, true)));

    const presetGrid = el('div', { className: 'agy-we-preset-grid' });
    for (const p of state.presets) {
      const isAct = s.activePresetId === p.id;
      presetGrid.appendChild(
        el('div', { className: `agy-we-preset-card ${isAct ? 'active' : ''}` }, [
          el('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' } }, [
            el('span', { style: { fontWeight: '600', fontSize: '12.5px' }, textContent: p.name }),
            el('span', { className: 'agy-we-swatch', style: { background: p.values?.accent || '#669DF6' } }),
          ]),
          el('div', { style: { display: 'flex', gap: '6px' } }, [
            el('button', {
              className: `agy-we-btn ${isAct ? 'primary' : ''}`,
              style: { flex: '1', justifyContent: 'center' },
              textContent: isAct ? '使用中' : '应用',
              onClick: () => patchSettings({ ...p.values, activePresetId: p.id }, true),
            }),
            !p.builtin ? el('button', { className: 'agy-we-btn danger', textContent: '删', onClick: () => apiDelete(`/api/presets/${encodeURIComponent(p.id)}`).then((r) => { state.presets = r.presets || []; render(); }) }) : null,
          ]),
        ])
      );
    }
    body.appendChild(presetGrid);

    const newName = el('input', { className: 'agy-we-input', placeholder: '新预设名称...', style: { width: '160px' } });
    body.appendChild(
      el('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '14px' } }, [
        newName,
        el('button', {
          className: 'agy-we-btn',
          textContent: '保存当前为预设',
          onClick: () => apiPost('/api/presets', { name: newName.value || '我的预设', values: s }).then((r) => { state.presets = r.presets || []; patchSettings({ activePresetId: r.preset.id }, true); }),
        }),
        el('button', {
          className: 'agy-we-btn',
          textContent: '导出当前 JSON',
          onClick: () => {
            const blob = new Blob([JSON.stringify({ name: 'AGY Wallpaper Preset', values: s }, null, 2)], { type: 'application/json' });
            const a = el('a', { href: URL.createObjectURL(blob), download: 'agy-we-preset.json' });
            a.click();
          },
        }),
      ])
    );

    body.appendChild(el('div', { className: 'agy-we-sec-h', textContent: '壁纸画面与玻璃调校' }));
    body.appendChild(mkSliderRow('壁纸不透明度', '', 'wallpaperOpacity', 5, 100, 1, (v) => `${v}%`));
    body.appendChild(mkSliderRow('壁纸模糊', '', 'wallpaperBlur', 0, 40, 1, (v) => `${v}px`));
    body.appendChild(mkSliderRow('暗角压暗 (Scrim)', '', 'scrim', 0, 0.9, 0.05, (v) => `${Math.round(v * 100)}%`));
    body.appendChild(mkSliderRow('画面亮度', '', 'backgroundBrightness', 20, 180, 5, (v) => `${v}%`));
    body.appendChild(mkSliderRow('画面饱和度', '', 'backgroundSaturate', 0, 220, 5, (v) => `${v}%`));
    body.appendChild(mkSelectRow('壁纸滤镜', '', s.filter, [
      ['none', '原色'], ['blur', '柔和模糊'], ['vivid', '鲜艳'], ['warm', '暖阳'], ['cool', '冷调'], ['grayscale', '黑白'], ['darken', '暗调'],
    ], (v) => patchSettings({ filter: v }, true)));

    body.appendChild(mkSliderRow('全局玻璃不透明度', '', 'glassAlpha', 5, 98, 1, (v) => `${v}%`));
    body.appendChild(mkSliderRow('全局玻璃模糊半径', '', 'blur', 0, 48, 1, (v) => `${v}px`));
    body.appendChild(mkSliderRow('高光边框强度', '', 'border', 0, 1.5, 0.05, (v) => v.toFixed(2)));
    body.appendChild(mkSwitchRow('左侧栏液态玻璃', '', s.leftSidebarGlass, (v) => patchSettings({ leftSidebarGlass: v }, true)));
    body.appendChild(mkSliderRow('左侧栏透明度', '', 'leftSidebarAlpha', 5, 98, 1, (v) => `${v}%`));
    body.appendChild(mkSliderRow('左侧栏圆角', '', 'leftSidebarRadius', 0, 32, 1, (v) => `${v}px`));
    body.appendChild(mkSwitchRow('对话区玻璃', '', s.chatGlass, (v) => patchSettings({ chatGlass: v }, true)));
    body.appendChild(mkSliderRow('对话区透明度', '', 'chatAlpha', 5, 98, 1, (v) => `${v}%`));

    body.appendChild(el('div', { className: 'agy-we-sec-h', textContent: '字体与光标' }));
    body.appendChild(mkSwitchRow('启用自定义字体', '', s.fontCustom, (v) => patchSettings({ fontCustom: v }, true)));
    const fontOpts = [['', '跟随系统/宿主'], ...(state.systemFonts || []).map((f) => [f, f])];
    body.appendChild(mkSelectRow('正文字体', '', s.chatFont, fontOpts, (v) => patchSettings({ chatFont: v }, true)));
    body.appendChild(mkSelectRow('代码字体', '', s.codeFont, fontOpts, (v) => patchSettings({ codeFont: v }, true)));
    body.appendChild(mkSliderRow('对话字号缩放', '', 'fontSizeScale', 80, 130, 2, (v) => `${v}%`));
    body.appendChild(
      el('div', { className: 'agy-we-row' }, [
        el('div', { className: 'agy-we-row-title', textContent: '输入光标颜色' }),
        el('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } }, [
          el('input', { type: 'color', value: s.caretColor || '#669DF6', onInput: (e) => patchSettings({ caretColor: e.target.value }, false) }),
          el('button', { className: 'agy-we-btn', textContent: '恢复默认', onClick: () => patchSettings({ caretColor: '' }, true) }),
        ]),
      ])
    );
  }

  function renderPlaybackTab(body) {
    const s = state.settings || {};
    body.appendChild(el('div', { className: 'agy-we-sec-h', textContent: '渲染与播放控制' }));
    body.appendChild(mkSwitchRow('场景 / 网页实时渲染 (WebWallGL)', '使用内置 WebWallGL 引擎实时渲染 Wallpaper Engine Scene/Web 壁纸', s.sceneLive, (v) => patchSettings({ sceneLive: v }, true)));
    body.appendChild(mkSelectRow('实时渲染帧率', '', String(s.sceneLiveFps), [['15', '15 FPS (省电)'], ['30', '30 FPS (均衡)'], ['60', '60 FPS (丝滑)']], (v) => patchSettings({ sceneLiveFps: Number(v) }, true)));
    body.appendChild(mkSwitchRow('自动画质缩放', '负载过高时由引擎动态调节分辨率', s.sceneAutoQuality, (v) => patchSettings({ sceneAutoQuality: v }, true)));
    body.appendChild(mkSelectRow('铺放模式', '', s.objectFit, [['cover', '填充裁切 (Cover)'], ['contain', '完整居中 (Contain)'], ['stretch', '拉伸填满']], (v) => patchSettings({ objectFit: v }, true)));
    body.appendChild(mkSwitchRow('水平镜像翻转', '', s.flip, (v) => patchSettings({ flip: v }, true)));
    body.appendChild(mkSliderRow('视频倍速', '', 'playbackRate', 0.25, 2.5, 0.05, (v) => `${v.toFixed(2)}x`));
    body.appendChild(mkSwitchRow('启用壁纸音频', '', s.videoAudioEnabled, (v) => patchSettings({ videoAudioEnabled: v }, true)));
    body.appendChild(mkSliderRow('壁纸音量', '', 'videoVolume', 0, 100, 1, (v) => `${v}%`));
    body.appendChild(mkSliderRow('图片幻灯片切换间隔', '0 表示遵循 project.json 默认周期', 'pictureSlideSeconds', 0, 300, 5, (v) => (v === 0 ? '默认' : `${v} 秒`)));
    body.appendChild(el('div', { className: 'agy-we-sec-h', textContent: '省电与遮挡暂停' }));
    body.appendChild(mkSwitchRow('最小化 / 切换标签时暂停', '', s.pauseOnHidden, (v) => patchSettings({ pauseOnHidden: v }, true)));
    body.appendChild(mkSwitchRow('窗口失去焦点时暂停', '', s.pauseOnBlur, (v) => patchSettings({ pauseOnBlur: v }, true)));
    body.appendChild(mkSwitchRow('电池供电时暂停', '', s.pauseOnBattery, (v) => patchSettings({ pauseOnBattery: v }, true)));
    body.appendChild(mkSwitchRow('启动时保持暂停', '', s.startPaused, (v) => patchSettings({ startPaused: v }, true)));
  }

  function renderExtensionsTab(body) {
    const s = state.settings || {};
    body.appendChild(el('div', { className: 'agy-we-sec-h', textContent: '点击与鼠标拖尾特效' }));
    body.appendChild(mkSwitchRow('启用特效画布', '静止时自动休眠 0fps', s.fxEnabled, (v) => patchSettings({ fxEnabled: v }, true)));
    body.appendChild(mkSwitchRow('点击波纹 / 粒子', '', s.fxClick, (v) => patchSettings({ fxClick: v }, true)));
    body.appendChild(mkSelectRow('点击样式', '', s.fxClickStyle, [['ripple', '水波扩散'], ['spark', '火花粒子'], ['star', '星芒散射']], (v) => patchSettings({ fxClickStyle: v }, true)));
    body.appendChild(mkSwitchRow('鼠标拖尾', '', s.fxTrail, (v) => patchSettings({ fxTrail: v }, true)));
    body.appendChild(mkSelectRow('拖尾样式', '', s.fxTrailStyle, [['comet', '彗星流光'], ['sparkle', '星尘闪烁'], ['dots', '光点轨迹']], (v) => patchSettings({ fxTrailStyle: v }, true)));
    body.appendChild(mkSliderRow('特效不透明度', '', 'fxOpacity', 10, 100, 5, (v) => `${v}%`));

    body.appendChild(el('div', { className: 'agy-we-sec-h', textContent: '3D 视差' }));
    body.appendChild(mkSwitchRow('启用鼠标 3D 视差', '移动鼠标时壁纸与吉祥物产生景深错位', s.parallaxEnabled, (v) => patchSettings({ parallaxEnabled: v }, true)));
    body.appendChild(mkSliderRow('壁纸视差幅度', '', 'parallaxWallpaperDepth', 0, 60, 2, (v) => `${v}px`));
    body.appendChild(mkSliderRow('吉祥物视差幅度', '', 'parallaxMascotDepth', 0, 60, 2, (v) => `${v}px`));

    body.appendChild(el('div', { className: 'agy-we-sec-h', textContent: '会话头像' }));
    body.appendChild(mkSwitchRow('显示会话头像', '', s.avatarEnabled, (v) => patchSettings({ avatarEnabled: v }, true)));
    body.appendChild(
      el('div', { style: { display: 'flex', gap: '8px', marginBottom: '12px' } }, [
        el('button', { className: 'agy-we-btn', textContent: '上传用户头像', onClick: () => uploadFile('avatar-user', 'image/*', () => render()) }),
        el('button', { className: 'agy-we-btn', textContent: '上传助手头像', onClick: () => uploadFile('avatar-assistant', 'image/*', () => render()) }),
      ])
    );

    body.appendChild(el('div', { className: 'agy-we-sec-h', textContent: '实时诊断' }));
    body.appendChild(
      el('div', { style: { fontSize: '12px', opacity: '0.78', padding: '10px', borderRadius: '10px', background: 'rgba(0,0,0,0.28)', fontFamily: 'monospace' } }, [
        el('div', { textContent: `Status: ${state.liveStats.ready ? 'READY' : 'IDLE'} | Type: ${state.liveStats.type || '-'} | FPS: ${state.liveStats.fps || 0}` }),
        state.liveStats.error ? el('div', { style: { color: '#f87171', marginTop: '4px' }, textContent: `Last Error: ${state.liveStats.error}` }) : null,
        ...diagLogs.slice(-5).map((d) => el('div', { style: { marginTop: '3px', opacity: '0.75' }, textContent: `[${d.lvl}] ${d.msg}` })),
      ])
    );
  }

  function renderAboutTab(body) {
    body.appendChild(
      el('div', { style: { display: 'flex', alignItems: 'center', gap: '16px', padding: '14px', borderRadius: '14px', background: 'rgba(255,255,255,0.05)', marginBottom: '14px' } }, [
        el('img', { src: `${BASE_URL}/assets/logo.jpg`, style: { width: '76px', height: '76px', borderRadius: '16px', objectFit: 'cover', border: '1px solid rgba(255,255,255,0.2)' } }),
        el('div', {}, [
          el('div', { style: { fontSize: '17px', fontWeight: '700' }, textContent: 'AGY 壁纸引擎 (Wallpaper Engine)' }),
          el('div', { style: { fontSize: '12px', opacity: '0.72', marginTop: '4px' }, textContent: '版本 v1.0.0 · 移植自 elysia395/dsh-wallpaper-engine (MIT)' }),
          el('div', { style: { fontSize: '12px', opacity: '0.72', marginTop: '2px' }, textContent: `WE 根目录: ${state.weInstallDir || '未检测到'}` }),
        ]),
      ])
    );
    body.appendChild(
      el('div', { style: { display: 'flex', gap: '8px' } }, [
        el('button', { className: 'agy-we-btn', textContent: '打开配置文件', onClick: () => apiPost('/api/open-config', {}) }),
        el('button', { className: 'agy-we-btn danger', textContent: '重置全部设置', onClick: () => apiPost('/api/settings/reset', {}).then((r) => { state.settings = r.settings; notify('settings'); }) }),
      ])
    );
  }

  function render() {
    if (!isOpen) return;
    modal.innerHTML = '';

    modal.appendChild(
      el('div', { className: 'agy-we-modal-top' }, [
        el('div', { className: 'agy-we-modal-title-row' }, [
          el('h2', { textContent: '壁纸引擎' }),
          el('span', { className: 'agy-we-count', textContent: String(state.inventory.length) }),
        ]),
        el('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } }, [
          el('span', { className: 'agy-we-sub', textContent: '本地 Wallpaper Engine 壁纸 · 液态玻璃主题' }),
          el('button', { className: 'agy-we-btn', textContent: '打开配置文件', onClick: () => apiPost('/api/open-config', {}) }),
          el('button', { className: 'agy-we-btn', textContent: '×', onClick: close }),
        ]),
      ])
    );

    modal.appendChild(
      el('div', { className: 'agy-we-tabs' }, TABS.map(([id, lbl]) =>
        el('button', {
          className: `agy-we-tab ${activeTab === id ? 'active' : ''}`,
          textContent: lbl,
          onClick: () => open(id),
        })
      ))
    );

    const body = el('div', { className: 'agy-we-modal-body' });
    if (activeTab === 'system') renderSystemTab(body);
    else if (activeTab === 'library') renderLibraryTab(body);
    else if (activeTab === 'appearance') renderAppearanceTab(body);
    else if (activeTab === 'playback') renderPlaybackTab(body);
    else if (activeTab === 'extensions') renderExtensionsTab(body);
    else renderAboutTab(body);
    modal.appendChild(body);
  }

  // Inject「壁纸引擎」button into Antigravity's native Settings dialog nav list
  function injectNativeSettingsEntry() {
    for (const dlg of document.querySelectorAll('[role="dialog"]')) {
      if (dlg.querySelector('[data-agy-we-nav="1"]')) continue;
      const buttons = [...dlg.querySelectorAll('button')];
      const anchor = buttons.find((b) => {
        const txt = (b.textContent || '').trim();
        return txt === 'Appearance' || txt === '外观' || txt === 'General' || txt === '通用设置';
      });
      if (!anchor || !anchor.parentElement) continue;
      const btn = el('button', {
        type: 'button',
        className: 'agy-we-native-nav-btn',
        'data-agy-we-nav': '1',
        onClick: () => open('system'),
      }, [
        el('img', { src: `${BASE_URL}/assets/logo.jpg` }),
        el('span', { textContent: '壁纸引擎' }),
      ]);
      stampNoTr(btn);
      anchor.parentElement.appendChild(btn);
    }
  }

  const dlgObs = new MutationObserver(() => injectNativeSettingsEntry());
  dlgObs.observe(document.body, { childList: true, subtree: true });
  injectNativeSettingsEntry();

  const onKey = (e) => {
    if (e.altKey && e.shiftKey && e.key.toLowerCase() === 'w') {
      e.preventDefault();
      if (isOpen) close();
      else open('system');
    } else if (e.key === 'Escape' && isOpen) {
      close();
    }
  };
  window.addEventListener('keydown', onKey);

  addCleanup(() => {
    dlgObs.disconnect();
    window.removeEventListener('keydown', onKey);
    document.querySelectorAll('[data-agy-we-nav="1"]').forEach((n) => n.remove());
    backdrop.remove();
  });

  return {
    open,
    close,
    sync: () => { if (isOpen) render(); },
  };
}

// ── Bootstrap Runtime ──
(function bootAgyWallpaperEngine() {
  const glassLayer = createGlassLayer();
  const wallpaperLayer = createWallpaperLayer();
  const extensions = createExtensions(wallpaperLayer);
  const ropeDock = createRopeDock((tab) => settingsUi.open(tab));
  const settingsUi = createSettingsUi(ropeDock);

  subscribe((st) => {
    glassLayer.sync(st.settings);
    wallpaperLayer.sync(st.settings);
    extensions.sync(st.settings);
    ropeDock.sync(st.settings);
    settingsUi.sync(st.settings);
  });

  window.__agyWe = {
    codeHash: CODE_HASH,
    baseUrl: BASE_URL,
    openSettings: (tab = 'system') => settingsUi.open(tab),
    closeSettings: () => settingsUi.close(),
    openDrawer: () => ropeDock.openDrawer(),
    closeDrawer: () => ropeDock.closeDrawer(),
    togglePause: () => patchSettings({ paused: !(state.settings?.paused) }, true),
    nextWallpaper: () => stepWallpaper(1),
    prevWallpaper: () => stepWallpaper(-1),
    getState: () => ({
      connected: state.connected,
      baseUrl: BASE_URL,
      codeHash: CODE_HASH,
      inventoryCount: state.inventory.length,
      weInstallDir: state.weInstallDir,
      activeId: state.settings?.activeId || '',
      ropeForm: state.settings?.ropeForm || 'gemini',
      ropeShown: Boolean(state.settings?.ropeShown),
      glassEnabled: Boolean(state.settings?.glassEnabled),
      liveStats: state.liveStats,
    }),
    destroy: () => {
      while (cleanups.length) {
        const fn = cleanups.pop();
        try { fn(); } catch {}
      }
      try { delete window.__agyWe; } catch {}
    },
  };

  startSse();
  refreshAll(false).catch(() => {});
})();

})();
