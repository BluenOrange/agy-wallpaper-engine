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
