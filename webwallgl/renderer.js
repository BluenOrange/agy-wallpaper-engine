/**
 * WebWallGL 渲染页（`/scene-live/index.html` 加载的模块）。
 * 适配自 elysia395/dsh-wallpaper-engine，并新增跨域 postMessage 控制与状态回传桥。
 */
if (!globalThis.WebWallGL) throw new Error('WebWallGL 引擎未加载（./engine/webwallgl.global.min.js）');
const { createScene, httpSource, fileSource, createMediaSource } = globalThis.WebWallGL;

const params = new URLSearchParams(location.search);
const pageType = (params.get('type') || 'scene').toLowerCase();
const pageSrc = params.get('src') || '';
const pageMediaBase = params.get('mediaBase') || '';
const FITS = new Set(['cover', 'contain', 'stretch']);
const fitOf = (v) => (FITS.has(v) ? v : 'cover');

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

const host = document.getElementById('wp');
let current = { type: pageType, src: pageSrc, mediaBase: pageMediaBase };

function postToParent(eventName, extra = {}) {
  try {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ __agyWe: 1, event: eventName, src: current.src, ...extra }, '*');
    }
  } catch { /* ignore */ }
}

function diagOrigin() {
  try {
    return current.mediaBase ? new URL(current.mediaBase, location.href).origin : '';
  } catch {
    return '';
  }
}

function reportDiag(msg, level) {
  const origin = diagOrigin();
  const lvl = level === 'error' || level === 'warn' ? level : 'info';
  const text = `scene ${current.src || '?'}: ${String(msg ?? '').slice(0, 500)}`;
  if (lvl === 'error') {
    postToParent('diag', { level: lvl, message: text });
  }
  if (!origin) return;
  try {
    new Image().src = `${origin}/diag?msg=${encodeURIComponent(text)}&lvl=${lvl}`;
  } catch { /* ignore */ }
}

function webSource(entryUrl) {
  const dir = entryUrl.replace(/[?#].*$/, '').replace(/\/[^/]*$/, '');
  let project = null;
  return {
    key: dir,
    project() {
      project ??= fetch(`${dir}/project.json`)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
        .then((p) => ({ ...(p && typeof p === 'object' ? p : {}), type: 'web' }));
      return project;
    },
    async webEntry() {
      return { url: entryUrl };
    },
    scenePkg() {
      return Promise.reject(new Error('网页壁纸没有 scene.pkg'));
    },
  };
}

function sourceOf(cfg) {
  if (cfg.type === 'web') return cfg.src ? webSource(cfg.src) : null;
  if (!cfg.mediaBase) return null;
  const mb = cfg.mediaBase.replace(/\/+$/, '');
  const s = String(cfg.src || '').replace(/^\/+/, '');
  return httpSource(s ? `${mb}/${s}` : mb);
}

const inst = createScene(host, {
  fit: fitOf(params.get('fit')),
  fps: Number(params.get('sceneFps')) || 30,
  volume: params.get('muted') === 'false' ? 1 : 0,
  renderDpr: Number(params.get('renderDpr')) || 0,
  videoTexScale: Number(params.get('vidscale')) || 0,
  ...(params.get('autoq') === '0' ? { autoQuality: false } : {}),
  ...(params.get('bake') === '0' ? { bake: false } : {}),
  onDiagnostic: reportDiag,
});

const webState = { loaded: false, error: null };
function watchWebFrame(frame) {
  if (frame.dataset.weWatched) return;
  frame.dataset.weWatched = '1';
  frame.addEventListener('load', () => {
    webState.loaded = true;
    postToParent('ready', { type: 'web' });
  });
  frame.addEventListener('error', () => {
    webState.error = 'iframe error';
    postToParent('error', { type: 'web', message: 'iframe error' });
  });
}
new MutationObserver(() => {
  for (const f of host.querySelectorAll('iframe:not(.we-fallback)')) watchWebFrame(f);
}).observe(host, { childList: true, subtree: true });

let fallbackFrame = null;
let loadGeneration = 0;
let loadSettled = false;
const LOAD_HANG_MS = 30000;
let loadWatchdog = null;

function disarmLoadWatchdog() {
  if (loadWatchdog !== null) {
    clearTimeout(loadWatchdog);
    loadWatchdog = null;
  }
}

function clearFallback() {
  fallbackFrame?.remove();
  fallbackFrame = null;
  window.frameElement?.classList.remove('we-live-fallback-ready');
}

function showFallback(errMsg) {
  if (fallbackFrame) return;
  loadSettled = false;
  disarmLoadWatchdog();
  try {
    inst.release();
  } catch { /* ignore */ }
  postToParent('error', { type: current.type, message: errMsg || 'load failed' });
  const f = document.createElement('iframe');
  f.className = 'we-fallback';
  f.setAttribute('sandbox', 'allow-scripts');
  f.src = new URL('./default-wallpaper/index.html', import.meta.url).href;
  fallbackFrame = f;
  host.appendChild(f);
}

function handleLoadError(err) {
  const msg = String(err?.message ?? err);
  if (current.type === 'web') webState.error = msg;
  reportDiag(`装配失败：${msg}`, 'error');
  showFallback(msg);
}

inst.on('error', (err) => {
  if (loadSettled) handleLoadError(err);
});

let volume = params.get('muted') === 'false' ? 1 : 0;

function loadCurrent(source) {
  const generation = ++loadGeneration;
  loadSettled = false;
  disarmLoadWatchdog();
  clearFallback();
  webState.loaded = false;
  webState.error = null;
  const src = source ?? sourceOf(current);
  if (!src) {
    reportDiag(current.type === 'web' ? '网页壁纸：缺少 src' : '场景壁纸缺少 mediaBase/src', 'error');
    showFallback('missing source');
    return;
  }
  loadWatchdog = setTimeout(() => {
    loadWatchdog = null;
    if (generation !== loadGeneration || loadSettled) return;
    handleLoadError(new Error(`load() ${LOAD_HANG_MS}ms 未落定，按装配失败处理`));
  }, LOAD_HANG_MS);
  inst
    .load(src)
    .then(() => {
      if (generation !== loadGeneration) return;
      disarmLoadWatchdog();
      loadSettled = true;
      inst.setVolume(volume);
      postToParent('ready', { type: current.type, stats: inst.stats || null });
    })
    .catch((err) => {
      if (generation !== loadGeneration) return;
      disarmLoadWatchdog();
      if (!fallbackFrame) handleLoadError(err);
    });
}

let mediaInit = null;
let mediaControls = null;
let mediaSrc = null;
function applyMedia(rebuild) {
  if (!mediaInit && !mediaControls) {
    mediaSrc = null;
    inst.setMedia(null);
    return;
  }
  const init = mediaInit ?? { hasMedia: false };
  if (mediaSrc && !rebuild) {
    mediaSrc.set(init);
    return;
  }
  mediaSrc = createMediaSource(init, mediaControls ?? undefined);
  inst.setMedia(mediaSrc);
}

function applyFilter(id) {
  host.style.filter = WALLPAPER_FILTERS[id] ?? '';
}

window.__wpStats = {
  frame: () => inst.stats,
};

window.__wp = {
  setWallpaper(cfg) {
    current = {
      type: String(cfg?.type || 'scene').toLowerCase(),
      src: cfg?.src || '',
      mediaBase: cfg?.mediaBase ?? current.mediaBase,
    };
    if (cfg?.fit) inst.setFit(fitOf(cfg.fit));
    if (cfg?.sceneFps) inst.setFps(Number(cfg.sceneFps));
    if ('filter' in (cfg ?? {})) applyFilter(cfg.filter);
    loadCurrent();
  },
  pause() { inst.pause(); },
  resume() { inst.resume(); },
  setFit(fit) { inst.setFit(fitOf(fit)); },
  setVolume(v) {
    volume = Math.max(0, Math.min(1, Number(v) || 0));
    inst.setVolume(volume);
  },
  release() {
    loadGeneration++;
    loadSettled = false;
    disarmLoadWatchdog();
    inst.release();
  },
  restore() {
    if (fallbackFrame) loadCurrent();
    else {
      loadSettled = true;
      inst.restore();
    }
  },
  setRenderDpr(dpr) { inst.setRenderDpr(Number(dpr) || 0); },
  setSceneFps(fps) { inst.setFps(Number(fps) || 60); },
  setQuality(patch) { inst.setQuality(patch ?? {}); },
  getQuality() { return inst.getQuality(); },
  setFilter(id) { applyFilter(id); },
  updateWebProps(wire) {
    const flat = {};
    for (const [k, w] of Object.entries(wire ?? {})) flat[k] = w && typeof w === 'object' ? w.value : w;
    inst.setProperties(flat);
  },
  pushPointer(u, v, buttons, mods) { inst.pushPointer(u, v, buttons, mods); },
  pointerLeave() { inst.pointerLeave(); },
  pushWheel(dx, dy, mode, mods) { inst.pushWheel(dx, dy, mode, mods); },
  loadSceneFile(file, project) {
    current = { ...current, type: 'scene' };
    loadCurrent(fileSource(file, project));
  },
  setAudioBridge(fn) {
    inst.setAudio(typeof fn === 'function' ? { snapshot: () => fn() } : null);
  },
  capture(maxWidth) {
    const src = inst.canvas instanceof HTMLCanvasElement ? inst.canvas : host.querySelector('canvas');
    if (!src || !src.width || !src.height) return null;
    try {
      const limit = maxWidth && maxWidth > 0 ? maxWidth : 0;
      if (!limit || src.width <= limit) return src.toDataURL('image/jpeg', 0.85);
      const off = document.createElement('canvas');
      off.width = limit;
      off.height = Math.max(1, Math.round(src.height * (limit / src.width)));
      const ctx = off.getContext('2d');
      if (!ctx) return src.toDataURL('image/jpeg', 0.85);
      ctx.drawImage(src, 0, 0, off.width, off.height);
      return off.toDataURL('image/jpeg', 0.85);
    } catch {
      return null;
    }
  },
  getProperties() { return inst.getProperties() ?? null; },
  setMedia(init) {
    mediaInit = init && typeof init === 'object' ? init : null;
    applyMedia(false);
  },
  setMediaControl(controls) {
    mediaControls = controls && typeof controls === 'object' ? controls : null;
    applyMedia(true);
  },
  setOcclusion(payload) { inst.setOcclusion(payload ?? null); },
  getOcclusion() { return null; },
  getState() {
    const isWeb = current.type === 'web';
    return {
      type: current.type || null,
      iframeLoaded: isWeb ? webState.loaded : null,
      webError: isWeb ? webState.error : null,
      paused: inst.paused === true,
      webFps: isWeb ? Math.round(inst.stats?.fps || 0) : null,
    };
  },
};

window.__weSetOcclusion = (payload) => {
  try { inst.setOcclusion(payload ?? null); } catch { /* ignore */ }
};

function isAllowedParentOrigin(origin) {
  if (!origin || origin === 'null') return false;
  return /^(?:https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?|(?:vscode-file|app|chrome-extension):\/\/[a-z0-9._-]+)$/i.test(origin);
}

window.addEventListener('message', (evt) => {
  if (!isAllowedParentOrigin(evt.origin)) return;
  const msg = evt.data;
  if (!msg || typeof msg !== 'object' || msg.__agyWe !== 1) return;
  const cmd = String(msg.cmd || '');
  const p = msg.payload || {};
  try {
    switch (cmd) {
      case 'setWallpaper': window.__wp.setWallpaper(p); break;
      case 'pause': window.__wp.pause(); break;
      case 'resume': window.__wp.resume(); break;
      case 'setFit': window.__wp.setFit(p.fit); break;
      case 'setVolume': window.__wp.setVolume(p.volume); break;
      case 'setSceneFps': window.__wp.setSceneFps(p.fps); break;
      case 'setFilter': window.__wp.setFilter(p.filter); break;
      case 'updateWebProps': window.__wp.updateWebProps(p.wire || p); break;
      case 'pushPointer': window.__wp.pushPointer(Number(p.u) || 0, Number(p.v) || 0, Number(p.buttons) || 0, Number(p.mods) || 0); break;
      case 'pointerLeave': window.__wp.pointerLeave(); break;
      case 'pushWheel': window.__wp.pushWheel(Number(p.dx) || 0, Number(p.dy) || 0, Number(p.mode) || 0, Number(p.mods) || 0); break;
      case 'setQuality': window.__wp.setQuality(p); break;
      case 'release': window.__wp.release(); break;
      case 'restore': window.__wp.restore(); break;
      case 'getState': postToParent('state', { state: window.__wp.getState(), stats: inst.stats || null }); break;
      default: break;
    }
  } catch (err) {
    postToParent('error', { message: String(err?.message || err) });
  }
});

const statsTimer = setInterval(() => {
  if (!loadSettled) return;
  try {
    postToParent('stats', {
      paused: inst.paused === true,
      fps: Math.round(inst.stats?.fps || 0),
      type: current.type,
    });
  } catch { /* ignore */ }
}, 2000);

document.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('pagehide', () => {
  clearInterval(statsTimer);
  loadGeneration++;
  loadSettled = false;
  disarmLoadWatchdog();
  clearFallback();
  inst.destroy();
});

if (params.get('filter')) applyFilter(params.get('filter'));
loadCurrent();
