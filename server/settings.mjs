/**
 * Settings schema, sanitization, built-in liquid-glass presets, and atomic persistence.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const PLUGIN_ID = 'agy-wallpaper-engine';

export function getDataDir(explicitDir = null) {
  if (explicitDir && typeof explicitDir === 'string') return path.resolve(explicitDir);
  if (process.env.AGY_WE_DATA_DIR && process.env.AGY_WE_DATA_DIR.trim()) {
    return path.resolve(process.env.AGY_WE_DATA_DIR.trim());
  }
  return path.join(os.homedir(), '.gemini', 'antigravity', 'sidecar_data', PLUGIN_ID);
}

const VALID_ROPE_FORMS = new Set(['gemini', 'claude', 'gpt', 'custom']);
const VALID_FITS = new Set(['cover', 'contain', 'stretch']);
const VALID_FILTERS = new Set(['none', 'blur', 'grayscale', 'sepia', 'vivid', 'warm', 'cool', 'invert', 'brighten', 'darken', 'contrast']);
const VALID_TRANSITIONS = new Set(['cut', 'fade', 'slide', 'zoom']);
const VALID_TRANSITION_DIRS = new Set(['left', 'right', 'up', 'down']);
const VALID_TRANSITION_SPEEDS = new Set(['fast', 'normal', 'slow']);
const VALID_ROT_MODES = new Set(['sequential', 'random']);
const VALID_ROT_SOURCES = new Set(['all', 'favorites', 'playlist']);
const VALID_ADAPTER_TARGETS = new Set(['auto', 'obsidian-prism', 'native']);
const VALID_CLICK_STYLES = new Set(['ripple', 'spark', 'star']);
const VALID_TRAIL_STYLES = new Set(['comet', 'sparkle', 'dots']);
const VALID_RATINGS = new Set(['everyone', 'pg13', 'mature', 'unrated']);
const VALID_TYPES = new Set(['scene', 'video', 'web', 'image']);

export const DEFAULT_SETTINGS = Object.freeze({
  // Active wallpaper & playback
  activeId: '',
  enabled: true,
  paused: false,
  startPaused: false,
  sceneLive: true,
  sceneLiveFps: 30,
  sceneAutoQuality: true,
  objectFit: 'cover',
  flip: false,
  playbackRate: 1,
  videoVolume: 0,
  videoAudioEnabled: false,
  fpsCap: 0,
  edgeCompat: false,
  pictureSlideSeconds: 0,
  pauseOnHidden: true,
  pauseOnBlur: false,
  pauseOnBattery: false,
  filter: 'none',
  wallpaperOpacity: 100,
  wallpaperBlur: 0,
  backgroundBrightness: 100,
  backgroundContrast: 100,
  backgroundSaturate: 100,
  scrim: 0.22,

  // Transitions & rotation
  switchTransition: 'fade',
  switchTransitionDir: 'left',
  switchTransitionSpeed: 'normal',
  rotationEnabled: false,
  rotationIntervalMin: 15,
  rotationMode: 'sequential',
  rotationSource: 'all',
  rotationPlaylist: '',

  // Library & filters
  extraDirs: [],
  favorites: [],
  hidden: [],
  userProps: {},
  contentRatingFilter: ['everyone', 'pg13', 'mature', 'unrated'],
  typeFilter: ['scene', 'video', 'web', 'image'],
  compactLayout: false,
  adapterTarget: 'auto',

  // Liquid Glass & Appearance
  glassEnabled: true,
  glassAlpha: 78,
  blur: 12,
  border: 0.75,
  glassSheenStrength: 80,
  accent: '#669DF6',
  glassColorDark: '#11131a',
  glassColorLight: '#f4f7fb',
  leftSidebarGlass: true,
  leftSidebarAlpha: 72,
  leftSidebarBlur: 14,
  leftSidebarRadius: 14,
  chatGlass: true,
  chatAlpha: 55,
  chatBlur: 10,
  composerGlass: true,
  settingsGlassAlpha: 82,
  settingsGlassBlur: 18,
  floatersGlassAlpha: 85,
  floatersGlassBlur: 14,
  textShadow: false,
  tableReadability: true,
  themeFollow: false,
  activePresetId: 'default',

  // Hanging Mascot (default Gemini, backups Claude & ChatGPT)
  ropeShown: true,
  ropeForm: 'gemini',
  ropeScale: 1.0,
  ropePos: null,
  customMascotFile: '',

  // Typography & Caret
  fontCustom: false,
  chatFont: '',
  codeFont: '',
  fontSizeScale: 100,
  caretColor: '',

  // Extensions: FX / Parallax / Session Avatars
  fxEnabled: false,
  fxClick: true,
  fxClickStyle: 'ripple',
  fxClickSize: 120,
  fxClickGlow: 60,
  fxTrail: true,
  fxTrailStyle: 'comet',
  fxTrailLength: 320,
  fxTrailWidth: 3,
  fxTrailGlow: 60,
  fxOpacity: 85,
  fxColor: '',

  parallaxEnabled: false,
  parallaxWallpaperDepth: 18,
  parallaxMascotDepth: 26,
  parallaxSmoothness: 12,

  avatarEnabled: false,
  userAvatarFile: '',
  assistantAvatarFile: '',
  avatarSize: 28,
});

export const BUILTIN_PRESETS = Object.freeze([
  {
    id: 'default',
    name: '默认液态玻璃',
    builtin: true,
    values: {
      glassEnabled: true,
      glassAlpha: 78,
      blur: 12,
      border: 0.75,
      glassSheenStrength: 80,
      accent: '#669DF6',
      glassColorDark: '#11131a',
      glassColorLight: '#f4f7fb',
      leftSidebarGlass: true,
      leftSidebarAlpha: 72,
      leftSidebarBlur: 14,
      chatGlass: true,
      chatAlpha: 55,
      chatBlur: 10,
      scrim: 0.22,
      backgroundBrightness: 100,
      backgroundContrast: 100,
      backgroundSaturate: 100,
      ropeForm: 'gemini',
    },
  },
  {
    id: 'hacker-green',
    name: '黑客绿 (Fish)',
    builtin: true,
    values: {
      glassEnabled: true,
      glassAlpha: 80,
      blur: 9,
      border: 0.9,
      glassSheenStrength: 100,
      accent: '#00c800',
      glassColorDark: '#132a1c',
      glassColorLight: '#266d3c',
      leftSidebarGlass: true,
      leftSidebarAlpha: 78,
      leftSidebarBlur: 8,
      chatGlass: true,
      chatAlpha: 64,
      chatBlur: 8,
      scrim: 0.6,
      backgroundBrightness: 100,
      backgroundContrast: 100,
      backgroundSaturate: 150,
      ropeForm: 'gemini',
    },
  },
  {
    id: 'frosted',
    name: '重磨砂',
    builtin: true,
    values: {
      glassEnabled: true,
      glassAlpha: 45,
      blur: 32,
      border: 0.4,
      glassSheenStrength: 100,
      accent: '#4f8cff',
      glassColorDark: '#181c28',
      glassColorLight: '#ffffff',
      leftSidebarGlass: true,
      leftSidebarAlpha: 50,
      leftSidebarBlur: 28,
      chatGlass: true,
      chatAlpha: 46,
      chatBlur: 24,
      scrim: 0.25,
      backgroundBrightness: 100,
      backgroundContrast: 100,
      backgroundSaturate: 100,
      ropeForm: 'gemini',
    },
  },
  {
    id: 'night',
    name: '暗夜釉色',
    builtin: true,
    values: {
      glassEnabled: true,
      glassAlpha: 62,
      blur: 20,
      border: 0.45,
      glassSheenStrength: 95,
      accent: '#4f8cff',
      glassColorDark: '#0d1524',
      glassColorLight: '#1c2638',
      leftSidebarGlass: true,
      leftSidebarAlpha: 58,
      leftSidebarBlur: 22,
      chatGlass: true,
      chatAlpha: 52,
      chatBlur: 18,
      scrim: 0.28,
      backgroundBrightness: 95,
      backgroundContrast: 105,
      backgroundSaturate: 105,
      ropeForm: 'gemini',
    },
  },
  {
    id: 'readable',
    name: '可读优先',
    builtin: true,
    values: {
      glassEnabled: true,
      glassAlpha: 82,
      blur: 22,
      border: 0.55,
      glassSheenStrength: 70,
      accent: '#4f8cff',
      glassColorDark: '#12151e',
      glassColorLight: '#ffffff',
      leftSidebarGlass: true,
      leftSidebarAlpha: 78,
      leftSidebarBlur: 20,
      chatGlass: true,
      chatAlpha: 76,
      chatBlur: 18,
      scrim: 0.42,
      tableReadability: true,
      backgroundBrightness: 90,
      backgroundContrast: 100,
      backgroundSaturate: 100,
      ropeForm: 'gemini',
    },
  },
  {
    id: 'vivid',
    name: '原色直出',
    builtin: true,
    values: {
      glassEnabled: true,
      glassAlpha: 46,
      blur: 14,
      border: 0.45,
      glassSheenStrength: 100,
      accent: '#67DCE7',
      glassColorDark: '#10202b',
      glassColorLight: '#e8f9fc',
      leftSidebarGlass: true,
      leftSidebarAlpha: 52,
      leftSidebarBlur: 14,
      chatGlass: true,
      chatAlpha: 40,
      chatBlur: 12,
      scrim: 0.2,
      backgroundBrightness: 105,
      backgroundContrast: 105,
      backgroundSaturate: 120,
      ropeForm: 'gemini',
    },
  },
  {
    id: 'purple-mood',
    name: '紫色心情',
    builtin: true,
    values: {
      glassEnabled: true,
      glassAlpha: 76,
      blur: 12,
      border: 0.85,
      glassSheenStrength: 100,
      accent: '#b388ff',
      glassColorDark: '#261b3a',
      glassColorLight: '#f3ebff',
      leftSidebarGlass: true,
      leftSidebarAlpha: 74,
      leftSidebarBlur: 12,
      chatGlass: true,
      chatAlpha: 62,
      chatBlur: 10,
      scrim: 0.45,
      backgroundBrightness: 100,
      backgroundContrast: 100,
      backgroundSaturate: 145,
      ropeForm: 'gemini',
    },
  },
]);

function clampNum(v, min, max, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function boolVal(v, fallback) {
  if (typeof v === 'boolean') return v;
  if (v === 'true' || v === 1 || v === 'on') return true;
  if (v === 'false' || v === 0 || v === 'off') return false;
  return fallback;
}

function hexColor(v, fallback, allowEmpty = false) {
  if (typeof v !== 'string') return fallback;
  const t = v.trim();
  if (allowEmpty && t === '') return '';
  return /^#[0-9a-fA-F]{3,8}$/.test(t) ? t : fallback;
}

function safeStr(v, maxLen = 200) {
  if (typeof v !== 'string') return '';
  return v.replace(/[\0\r\n]/g, '').trim().slice(0, maxLen);
}

function stringList(v, allowedSet = null, maxLen = 500) {
  if (!Array.isArray(v)) return [];
  const out = [];
  const seen = new Set();
  for (const item of v) {
    if (typeof item !== 'string') continue;
    const s = item.trim();
    if (!s || seen.has(s)) continue;
    if (allowedSet && !allowedSet.has(s)) continue;
    seen.add(s);
    out.push(s);
    if (out.length >= maxLen) break;
  }
  return out;
}

export function sanitizeSettings(raw, base = DEFAULT_SETTINGS) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const d = { ...DEFAULT_SETTINGS, ...(base && typeof base === 'object' ? base : {}) };
  const s = { ...d };

  if ('activeId' in src) s.activeId = safeStr(src.activeId, 256);
  if ('enabled' in src) s.enabled = boolVal(src.enabled, d.enabled);
  if ('paused' in src) s.paused = boolVal(src.paused, d.paused);
  if ('startPaused' in src) s.startPaused = boolVal(src.startPaused, d.startPaused);
  if ('sceneLive' in src) s.sceneLive = boolVal(src.sceneLive, d.sceneLive);
  if ('sceneLiveFps' in src) {
    const fps = Number(src.sceneLiveFps);
    s.sceneLiveFps = [15, 30, 60].includes(fps) ? fps : clampNum(fps, 10, 60, d.sceneLiveFps);
  }
  if ('sceneAutoQuality' in src) s.sceneAutoQuality = boolVal(src.sceneAutoQuality, d.sceneAutoQuality);
  if ('objectFit' in src && VALID_FITS.has(src.objectFit)) s.objectFit = src.objectFit;
  if ('flip' in src) s.flip = boolVal(src.flip, d.flip);
  if ('playbackRate' in src) s.playbackRate = clampNum(src.playbackRate, 0.25, 2.5, d.playbackRate);
  if ('videoVolume' in src) s.videoVolume = clampNum(src.videoVolume, 0, 100, d.videoVolume);
  if ('videoAudioEnabled' in src) s.videoAudioEnabled = boolVal(src.videoAudioEnabled, d.videoAudioEnabled);
  if ('fpsCap' in src) s.fpsCap = clampNum(src.fpsCap, 0, 60, d.fpsCap);
  if ('edgeCompat' in src) s.edgeCompat = boolVal(src.edgeCompat, d.edgeCompat);
  if ('pictureSlideSeconds' in src) s.pictureSlideSeconds = clampNum(src.pictureSlideSeconds, 0, 3600, d.pictureSlideSeconds);
  if ('pauseOnHidden' in src) s.pauseOnHidden = boolVal(src.pauseOnHidden, d.pauseOnHidden);
  if ('pauseOnBlur' in src) s.pauseOnBlur = boolVal(src.pauseOnBlur, d.pauseOnBlur);
  if ('pauseOnBattery' in src) s.pauseOnBattery = boolVal(src.pauseOnBattery, d.pauseOnBattery);
  if ('filter' in src && VALID_FILTERS.has(src.filter)) s.filter = src.filter;
  if ('wallpaperOpacity' in src) s.wallpaperOpacity = clampNum(src.wallpaperOpacity, 5, 100, d.wallpaperOpacity);
  if ('wallpaperBlur' in src) s.wallpaperBlur = clampNum(src.wallpaperBlur, 0, 40, d.wallpaperBlur);
  if ('backgroundBrightness' in src) s.backgroundBrightness = clampNum(src.backgroundBrightness, 20, 180, d.backgroundBrightness);
  if ('backgroundContrast' in src) s.backgroundContrast = clampNum(src.backgroundContrast, 50, 180, d.backgroundContrast);
  if ('backgroundSaturate' in src) s.backgroundSaturate = clampNum(src.backgroundSaturate, 0, 220, d.backgroundSaturate);
  if ('scrim' in src) s.scrim = clampNum(src.scrim, 0, 0.92, d.scrim);

  if ('switchTransition' in src && VALID_TRANSITIONS.has(src.switchTransition)) s.switchTransition = src.switchTransition;
  if ('switchTransitionDir' in src && VALID_TRANSITION_DIRS.has(src.switchTransitionDir)) s.switchTransitionDir = src.switchTransitionDir;
  if ('switchTransitionSpeed' in src && VALID_TRANSITION_SPEEDS.has(src.switchTransitionSpeed)) s.switchTransitionSpeed = src.switchTransitionSpeed;
  if ('rotationEnabled' in src) s.rotationEnabled = boolVal(src.rotationEnabled, d.rotationEnabled);
  if ('rotationIntervalMin' in src) s.rotationIntervalMin = clampNum(src.rotationIntervalMin, 1, 1440, d.rotationIntervalMin);
  if ('rotationMode' in src && VALID_ROT_MODES.has(src.rotationMode)) s.rotationMode = src.rotationMode;
  if ('rotationSource' in src && VALID_ROT_SOURCES.has(src.rotationSource)) s.rotationSource = src.rotationSource;
  if ('rotationPlaylist' in src) s.rotationPlaylist = safeStr(src.rotationPlaylist, 120);

  if ('extraDirs' in src) s.extraDirs = stringList(src.extraDirs, null, 30);
  if ('favorites' in src) s.favorites = stringList(src.favorites, null, 1000);
  if ('hidden' in src) s.hidden = stringList(src.hidden, null, 1000);
  if ('userProps' in src && src.userProps && typeof src.userProps === 'object' && !Array.isArray(src.userProps)) {
    const cleanProps = {};
    for (const [k, v] of Object.entries(src.userProps)) {
      if (v && typeof v === 'object' && !Array.isArray(v)) cleanProps[safeStr(k, 256)] = v;
    }
    s.userProps = cleanProps;
  }
  if ('contentRatingFilter' in src) {
    const cr = stringList(src.contentRatingFilter, VALID_RATINGS, 10);
    if (cr.length) s.contentRatingFilter = cr;
  }
  if ('typeFilter' in src) {
    const tf = stringList(src.typeFilter, VALID_TYPES, 10);
    if (tf.length) s.typeFilter = tf;
  }
  if ('compactLayout' in src) s.compactLayout = boolVal(src.compactLayout, d.compactLayout);
  if ('adapterTarget' in src && VALID_ADAPTER_TARGETS.has(src.adapterTarget)) s.adapterTarget = src.adapterTarget;

  if ('glassEnabled' in src) s.glassEnabled = boolVal(src.glassEnabled, d.glassEnabled);
  if ('glassAlpha' in src) s.glassAlpha = clampNum(src.glassAlpha, 5, 98, d.glassAlpha);
  if ('blur' in src) s.blur = clampNum(src.blur, 0, 48, d.blur);
  if ('border' in src) s.border = clampNum(src.border, 0, 1.5, d.border);
  if ('glassSheenStrength' in src) s.glassSheenStrength = clampNum(src.glassSheenStrength, 0, 100, d.glassSheenStrength);
  if ('accent' in src) s.accent = hexColor(src.accent, d.accent);
  if ('glassColorDark' in src) s.glassColorDark = hexColor(src.glassColorDark, d.glassColorDark);
  if ('glassColorLight' in src) s.glassColorLight = hexColor(src.glassColorLight, d.glassColorLight);
  if ('leftSidebarGlass' in src) s.leftSidebarGlass = boolVal(src.leftSidebarGlass, d.leftSidebarGlass);
  if ('leftSidebarAlpha' in src) s.leftSidebarAlpha = clampNum(src.leftSidebarAlpha, 5, 98, d.leftSidebarAlpha);
  if ('leftSidebarBlur' in src) s.leftSidebarBlur = clampNum(src.leftSidebarBlur, 0, 48, d.leftSidebarBlur);
  if ('leftSidebarRadius' in src) s.leftSidebarRadius = clampNum(src.leftSidebarRadius, 0, 32, d.leftSidebarRadius);
  if ('chatGlass' in src) s.chatGlass = boolVal(src.chatGlass, d.chatGlass);
  if ('chatAlpha' in src) s.chatAlpha = clampNum(src.chatAlpha, 5, 98, d.chatAlpha);
  if ('chatBlur' in src) s.chatBlur = clampNum(src.chatBlur, 0, 48, d.chatBlur);
  if ('composerGlass' in src) s.composerGlass = boolVal(src.composerGlass, d.composerGlass);
  if ('settingsGlassAlpha' in src) s.settingsGlassAlpha = clampNum(src.settingsGlassAlpha, 15, 98, d.settingsGlassAlpha);
  if ('settingsGlassBlur' in src) s.settingsGlassBlur = clampNum(src.settingsGlassBlur, 0, 48, d.settingsGlassBlur);
  if ('floatersGlassAlpha' in src) s.floatersGlassAlpha = clampNum(src.floatersGlassAlpha, 15, 98, d.floatersGlassAlpha);
  if ('floatersGlassBlur' in src) s.floatersGlassBlur = clampNum(src.floatersGlassBlur, 0, 48, d.floatersGlassBlur);
  if ('textShadow' in src) s.textShadow = boolVal(src.textShadow, d.textShadow);
  if ('tableReadability' in src) s.tableReadability = boolVal(src.tableReadability, d.tableReadability);
  if ('themeFollow' in src) s.themeFollow = boolVal(src.themeFollow, d.themeFollow);
  if ('activePresetId' in src) s.activePresetId = safeStr(src.activePresetId, 80);

  if ('ropeShown' in src) s.ropeShown = boolVal(src.ropeShown, d.ropeShown);
  if ('ropeForm' in src && VALID_ROPE_FORMS.has(src.ropeForm)) s.ropeForm = src.ropeForm;
  if ('ropeScale' in src) s.ropeScale = clampNum(src.ropeScale, 0.5, 2.0, d.ropeScale);
  if ('ropePos' in src) {
    if (src.ropePos === null) {
      s.ropePos = null;
    } else if (src.ropePos && typeof src.ropePos === 'object' && Number.isFinite(Number(src.ropePos.x)) && Number.isFinite(Number(src.ropePos.y))) {
      s.ropePos = { x: Math.round(Number(src.ropePos.x)), y: Math.round(Number(src.ropePos.y)) };
    }
  }
  if ('customMascotFile' in src) s.customMascotFile = safeStr(path.basename(src.customMascotFile || ''), 120);

  if ('fontCustom' in src) s.fontCustom = boolVal(src.fontCustom, d.fontCustom);
  if ('chatFont' in src) s.chatFont = safeStr(src.chatFont, 120);
  if ('codeFont' in src) s.codeFont = safeStr(src.codeFont, 120);
  if ('fontSizeScale' in src) s.fontSizeScale = clampNum(src.fontSizeScale, 80, 130, d.fontSizeScale);
  if ('caretColor' in src) s.caretColor = hexColor(src.caretColor, d.caretColor, true);

  if ('fxEnabled' in src) s.fxEnabled = boolVal(src.fxEnabled, d.fxEnabled);
  if ('fxClick' in src) s.fxClick = boolVal(src.fxClick, d.fxClick);
  if ('fxClickStyle' in src && VALID_CLICK_STYLES.has(src.fxClickStyle)) s.fxClickStyle = src.fxClickStyle;
  if ('fxClickSize' in src) s.fxClickSize = clampNum(src.fxClickSize, 40, 280, d.fxClickSize);
  if ('fxClickGlow' in src) s.fxClickGlow = clampNum(src.fxClickGlow, 0, 100, d.fxClickGlow);
  if ('fxTrail' in src) s.fxTrail = boolVal(src.fxTrail, d.fxTrail);
  if ('fxTrailStyle' in src && VALID_TRAIL_STYLES.has(src.fxTrailStyle)) s.fxTrailStyle = src.fxTrailStyle;
  if ('fxTrailLength' in src) s.fxTrailLength = clampNum(src.fxTrailLength, 80, 800, d.fxTrailLength);
  if ('fxTrailWidth' in src) s.fxTrailWidth = clampNum(src.fxTrailWidth, 1, 10, d.fxTrailWidth);
  if ('fxTrailGlow' in src) s.fxTrailGlow = clampNum(src.fxTrailGlow, 0, 100, d.fxTrailGlow);
  if ('fxOpacity' in src) s.fxOpacity = clampNum(src.fxOpacity, 10, 100, d.fxOpacity);
  if ('fxColor' in src) s.fxColor = hexColor(src.fxColor, d.fxColor, true);

  if ('parallaxEnabled' in src) s.parallaxEnabled = boolVal(src.parallaxEnabled, d.parallaxEnabled);
  if ('parallaxWallpaperDepth' in src) s.parallaxWallpaperDepth = clampNum(src.parallaxWallpaperDepth, 0, 60, d.parallaxWallpaperDepth);
  if ('parallaxMascotDepth' in src) s.parallaxMascotDepth = clampNum(src.parallaxMascotDepth, 0, 60, d.parallaxMascotDepth);
  if ('parallaxSmoothness' in src) s.parallaxSmoothness = clampNum(src.parallaxSmoothness, 2, 40, d.parallaxSmoothness);

  if ('avatarEnabled' in src) s.avatarEnabled = boolVal(src.avatarEnabled, d.avatarEnabled);
  if ('userAvatarFile' in src) s.userAvatarFile = safeStr(path.basename(src.userAvatarFile || ''), 120);
  if ('assistantAvatarFile' in src) s.assistantAvatarFile = safeStr(path.basename(src.assistantAvatarFile || ''), 120);
  if ('avatarSize' in src) s.avatarSize = clampNum(src.avatarSize, 20, 56, d.avatarSize);

  return s;
}

export function atomicWriteJsonSync(filePath, obj) {
  const resolved = path.resolve(filePath);
  const dir = path.dirname(resolved);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${resolved}.tmp.${process.pid}.${crypto.randomBytes(6).toString('hex')}`;
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, resolved);
}

export function createSettingsStore(dataDir = getDataDir()) {
  const resolvedDataDir = path.resolve(dataDir);
  const settingsPath = path.join(resolvedDataDir, 'settings.json');
  const presetsDir = path.join(resolvedDataDir, 'presets');
  const uploadsDir = path.join(resolvedDataDir, 'uploads');
  fs.mkdirSync(presetsDir, { recursive: true });
  fs.mkdirSync(uploadsDir, { recursive: true });

  let cache = null;

  function load() {
    if (cache) return cache;
    try {
      if (fs.existsSync(settingsPath)) {
        const raw = JSON.parse(fs.readFileSync(settingsPath, 'utf8').replace(/^\uFEFF/, ''));
        cache = sanitizeSettings(raw, DEFAULT_SETTINGS);
        if (cache.startPaused) cache.paused = true;
        return cache;
      }
    } catch { /* fall through to defaults */ }
    cache = { ...DEFAULT_SETTINGS };
    atomicWriteJsonSync(settingsPath, cache);
    return cache;
  }

  function savePatch(patch) {
    const cur = load();
    const next = sanitizeSettings(patch, cur);
    atomicWriteJsonSync(settingsPath, next);
    cache = next;
    return next;
  }

  function reset() {
    const next = { ...DEFAULT_SETTINGS };
    atomicWriteJsonSync(settingsPath, next);
    cache = next;
    return next;
  }

  function listUserPresets() {
    const out = [];
    try {
      for (const name of fs.readdirSync(presetsDir)) {
        if (!name.endsWith('.json')) continue;
        try {
          const parsed = JSON.parse(fs.readFileSync(path.join(presetsDir, name), 'utf8'));
          if (parsed && typeof parsed === 'object' && parsed.id && parsed.values) {
            out.push({ id: String(parsed.id), name: String(parsed.name || parsed.id), builtin: false, values: parsed.values });
          }
        } catch { /* ignore malformed preset */ }
      }
    } catch { /* ignore */ }
    return out;
  }

  function listAllPresets() {
    return [...BUILTIN_PRESETS.map((p) => ({ ...p })), ...listUserPresets()];
  }

  function saveUserPreset(name, values, explicitId = null) {
    const cleanName = safeStr(name, 60) || '自定义预设';
    const id = safeStr(explicitId, 60).replace(/[^a-zA-Z0-9_-]/g, '') || `user-${Date.now().toString(36)}`;
    if (BUILTIN_PRESETS.some((p) => p.id === id)) {
      throw new Error('Cannot overwrite built-in preset');
    }
    const sanitized = sanitizeSettings(values || load(), DEFAULT_SETTINGS);
    const presetObj = {
      $schema: 'agy-we/preset@1',
      id,
      name: cleanName,
      createdAt: new Date().toISOString(),
      values: sanitized,
    };
    atomicWriteJsonSync(path.join(presetsDir, `${id}.json`), presetObj);
    return { id, name: cleanName, builtin: false, values: sanitized };
  }

  function deleteUserPreset(id) {
    const cleanId = safeStr(id, 60).replace(/[^a-zA-Z0-9_-]/g, '');
    if (!cleanId) return false;
    const fp = path.join(presetsDir, `${cleanId}.json`);
    if (fs.existsSync(fp)) {
      fs.unlinkSync(fp);
      return true;
    }
    return false;
  }

  return {
    dataDir: resolvedDataDir,
    settingsPath,
    presetsDir,
    uploadsDir,
    get: load,
    savePatch,
    reset,
    listAllPresets,
    saveUserPreset,
    deleteUserPreset,
  };
}
