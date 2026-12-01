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
