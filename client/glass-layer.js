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
