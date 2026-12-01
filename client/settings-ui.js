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
