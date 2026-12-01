/**
 * Steam & Wallpaper Engine discovery, inventory scanner, playlists, system fonts,
 * and web-shim / user-property seed extractor.
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { entryDirPrefix, parseUserPropDefs } from './we-props.mjs';

const WE_APPID = '431960';
const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|bmp|avif)$/i;
const VIDEO_EXT_RE = /\.(mp4|webm|mkv|avi|mov|m4v)$/i;
const KINDS = new Set(['scene', 'video', 'web', 'image', 'application']);
const SLIDE_SWITCH_MS = { 1: 60000, 2: 300000, 3: 600000, 4: 1800000, 5: 3600000 };

const STEAM_PROBE_DIRS = [
  'C:\\Program Files (x86)\\Steam',
  'C:\\Program Files\\Steam',
  'D:\\Steam',
  'D:\\SteamLibrary',
  'E:\\SteamLibrary',
  'D:\\Origin\\Steam',
];

async function pathExists(p) {
  try { await fs.promises.access(p); return true; } catch { return false; }
}
async function isFile(p) {
  try { return (await stat(p)).isFile(); } catch { return false; }
}
async function isDirectory(p) {
  try { return (await stat(p)).isDirectory(); } catch { return false; }
}

function queryRegAsync(key, valueName = null) {
  return new Promise((resolve) => {
    const regExe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe');
    const args = valueName ? ['query', key, '/v', valueName] : ['query', key];
    try {
      execFile(regExe, args, { encoding: 'utf8', windowsHide: true, timeout: 6000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => {
        resolve(err ? '' : String(stdout || ''));
      });
    } catch {
      resolve('');
    }
  });
}

function inferType(file) {
  if (VIDEO_EXT_RE.test(file)) return 'video';
  if (/\.(html?|js)$/i.test(file)) return 'web';
  if (IMAGE_EXT_RE.test(file)) return 'image';
  return 'scene';
}

function schemeToCss(val) {
  if (typeof val !== 'string') return null;
  const parts = val.trim().split(/\s+/).map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const [r, g, b] = parts.map((n) => Math.max(0, Math.min(255, Math.round(n * 255))));
  if (r === 0 && g === 0 && b === 0) return null;
  return `rgb(${r}, ${g}, ${b})`;
}

async function listImages(dir) {
  const out = [];
  async function walk(current, prefix, depth) {
    let entries;
    try { entries = await readdir(current, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      if (out.length >= 2000) return;
      if (entry.name.startsWith('.')) continue;
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (depth < 3) await walk(path.join(current, entry.name), rel, depth + 1);
      } else if (IMAGE_EXT_RE.test(entry.name)) {
        out.push(rel);
      }
    }
  }
  await walk(dir, '', 0);
  out.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  return out;
}

async function readPictureProject(dir, project) {
  const preset = project && project.preset && typeof project.preset === 'object' ? project.preset : null;
  if (!preset) return null;
  const mode = Number(preset.wallpapermode);
  const custom = typeof preset.customdirectory === 'string' ? preset.customdirectory.trim() : '';
  const single = typeof preset.image === 'string' ? preset.image.trim() : '';
  const slides = [];
  if (custom && (mode === 1 || mode === 2)) {
    const prefix = custom.replace(/\\/g, '/').replace(/\/+$/, '');
    const targetDir = path.resolve(dir, custom);
    if (isInside(targetDir, dir)) {
      for (const name of await listImages(targetDir)) {
        slides.push(prefix ? `${prefix}/${name}` : name);
      }
    }
  } else if (single && IMAGE_EXT_RE.test(single)) {
    const singleAbs = path.resolve(dir, single);
    if (isInside(singleAbs, dir) && await isFile(singleAbs)) slides.push(single);
  }
  if (!slides.length) return null;
  const interval = Number(preset.imageswitchtimes);
  return { file: slides[0], slides, slideIntervalMs: SLIDE_SWITCH_MS[interval] || null };
}

export function isInside(candidate, baseDir) {
  const rCand = path.resolve(candidate);
  const rBase = path.resolve(baseDir);
  if (process.platform === 'win32') {
    const lc = rCand.toLowerCase();
    const lb = rBase.toLowerCase();
    return lc === lb || lc.startsWith(lb.endsWith(path.sep) ? lb : lb + path.sep);
  }
  return rCand === rBase || rCand.startsWith(rBase.endsWith(path.sep) ? rBase : rBase + path.sep);
}

function cookTemplateLiteral(raw) {
  const simple = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', 0: '\0' };
  return raw.replace(/\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|\r\n|[\s\S])/g, (_, e) => {
    if (e[0] === 'u' && e.length > 1) return String.fromCodePoint(parseInt(e[1] === '{' ? e.slice(2, -1) : e.slice(1), 16));
    if (e[0] === 'x' && e.length === 3) return String.fromCharCode(parseInt(e.slice(1), 16));
    if (e === '\n' || e === '\r\n' || e === '\r') return '';
    return e in simple ? simple[e] : e;
  });
}

function extractWebShim(bundle) {
  const m = /const shimSource = \x60((?:\\[\s\S]|[^\x60\\])*)\x60;/.exec(bundle);
  return m && !/(^|[^\\])\$\{/.test(m[1]) ? cookTemplateLiteral(m[1]) : '';
}

export function createSteamWeService({ pluginRoot, uploadsDir, getSettings }) {
  let steamCache = null;
  let inventoryCache = null;
  let fontsCache = null;
  let webShimCache;

  function readWebShim() {
    if (webShimCache !== undefined && webShimCache !== '') return webShimCache;
    try {
      const mjsPath = path.join(pluginRoot, 'vendor', 'webwallgl', 'webwallgl.mjs');
      webShimCache = fs.existsSync(mjsPath) ? extractWebShim(fs.readFileSync(mjsPath, 'utf8')) : '';
    } catch {
      webShimCache = '';
    }
    return webShimCache;
  }

  async function discoverSteamAndWe() {
    if (steamCache && Date.now() - steamCache.ts < 60000) return steamCache;

    const candidates = [];
    const envRaw = (process.env.AGY_WE_STEAM_ROOT || process.env.DSH_WE_STEAM_ROOT || '').trim();
    if (envRaw) {
      for (const s of envRaw.split(/[,;]/)) {
        const t = s.trim();
        if (t) candidates.push(path.normalize(t));
      }
    }
    const regOut = await queryRegAsync('HKCU\\Software\\Valve\\Steam', 'SteamPath');
    const regMatch = /SteamPath\s+REG_SZ\s+(.+)/i.exec(regOut);
    if (regMatch && regMatch[1]) {
      candidates.push(path.normalize(regMatch[1].trim()));
    }
    candidates.push(...STEAM_PROBE_DIRS);

    const seenSteam = new Set();
    const libraries = [];
    const addLibrary = async (libPath) => {
      if (!libPath) return;
      const norm = path.resolve(libPath);
      const key = process.platform === 'win32' ? norm.toLowerCase() : norm;
      if (seenSteam.has(key)) return;
      if (await pathExists(path.join(norm, 'steamapps'))) {
        seenSteam.add(key);
        libraries.push(norm);
      }
    };

    for (const root of candidates) {
      await addLibrary(root);
      const vdfPath = path.join(root, 'steamapps', 'libraryfolders.vdf');
      try {
        const text = await readFile(vdfPath, 'utf8');
        const re = /"path"\s+"([^"]+)"/gi;
        let m;
        while ((m = re.exec(text)) !== null) {
          await addLibrary(m[1].replace(/\\\\/g, '\\'));
        }
      } catch { /* ignore */ }
    }

    let weInstallDir = '';
    for (const lib of libraries) {
      const weCand = path.join(lib, 'steamapps', 'common', 'wallpaper_engine');
      if (
        (await isFile(path.join(weCand, 'wallpaper64.exe'))) ||
        (await isFile(path.join(weCand, 'wallpaper32.exe'))) ||
        (await isFile(path.join(weCand, 'distribution', 'version.json'))) ||
        (await isDirectory(path.join(weCand, 'projects')))
      ) {
        weInstallDir = weCand;
        break;
      }
    }

    const scanRoots = [];
    const seenRoots = new Set();
    const addRoot = async (dir, sourceLabel) => {
      const norm = path.resolve(dir);
      const key = process.platform === 'win32' ? norm.toLowerCase() : norm;
      if (seenRoots.has(key)) return;
      if (await isDirectory(norm)) {
        seenRoots.add(key);
        scanRoots.push({ dir: norm, sourceLabel });
      }
    };

    for (const lib of libraries) {
      await addRoot(path.join(lib, 'steamapps', 'workshop', 'content', WE_APPID), 'workshop');
    }
    if (weInstallDir) {
      await addRoot(path.join(weInstallDir, 'projects', 'myprojects'), 'myprojects');
      await addRoot(path.join(weInstallDir, 'projects', 'defaultprojects'), 'defaultprojects');
    }

    steamCache = { ts: Date.now(), libraries, weInstallDir, scanRoots };
    return steamCache;
  }

  async function readPlaylists(weInstallDir) {
    if (!weInstallDir) return [];
    const cfgPath = path.join(weInstallDir, 'config.json');
    try {
      const raw = JSON.parse(await readFile(cfgPath, 'utf8'));
      const userKey = Object.keys(raw).find((k) => k !== '?install' && raw[k]?.general?.playlists);
      const list = userKey ? raw[userKey].general.playlists : null;
      if (!Array.isArray(list)) return [];
      return list
        .filter((pl) => pl && typeof pl.name === 'string' && Array.isArray(pl.items))
        .map((pl) => ({
          name: pl.name,
          items: pl.items.map((item) => String(item).replace(/\\/g, '/').split('/').filter(Boolean).slice(-2, -1)[0] || String(item)),
        }));
    } catch {
      return [];
    }
  }

  async function hiddenEntryNames(rootDir) {
    try {
      const obj = JSON.parse(await readFile(path.join(rootDir, 'visibility.json'), 'utf8'));
      const out = new Set();
      const walk = (node) => {
        if (!node || typeof node !== 'object' || Array.isArray(node)) return;
        for (const [k, v] of Object.entries(node)) {
          if (v === false) {
            out.add(String(k));
            out.add(String(k).split(/[\\/]/).pop());
          } else if (v && typeof v === 'object') walk(v);
        }
      };
      walk(obj);
      return out;
    } catch {
      return new Set();
    }
  }

  async function resolveSceneMainFile(dir, declared) {
    for (const cand of [declared, 'scene.pkg', 'scene.json']) {
      if (!cand) continue;
      const resolved = path.resolve(dir, cand);
      if (isInside(resolved, dir) && await isFile(resolved)) return cand.replace(/\\/g, '/');
    }
    try {
      const pkgs = (await readdir(dir)).filter((n) => n.toLowerCase().endsWith('.pkg'));
      return pkgs.length === 1 ? pkgs[0] : null;
    } catch {
      return null;
    }
  }

  async function parseProjectDir(dir, sourceLabel) {
    const pjPath = path.join(dir, 'project.json');
    if (!(await isFile(pjPath))) return null;
    let o;
    try { o = JSON.parse(await readFile(pjPath, 'utf8')); } catch { return null; }
    if (!o || typeof o !== 'object') return null;

    const declared = typeof o.type === 'string' ? o.type.toLowerCase() : '';
    let file = typeof o.file === 'string' && o.file.trim() !== '' ? o.file.trim().replace(/\\/g, '/') : null;
    let type;
    let slides = [];
    let slideIntervalMs = null;

    if (file) {
      type = declared ? (KINDS.has(declared) ? declared : 'scene') : inferType(file);
      if (type === 'image') slides = [file];
    } else {
      const pic = await readPictureProject(dir, o);
      if (!pic) return null;
      file = pic.file.replace(/\\/g, '/');
      slides = pic.slides.map((s) => s.replace(/\\/g, '/'));
      slideIntervalMs = pic.slideIntervalMs;
      type = 'image';
    }

    if (type === 'application') return null;

    if (type === 'scene') {
      const resolvedMain = await resolveSceneMainFile(dir, file);
      if (!resolvedMain) return null;
      file = resolvedMain;
    } else {
      const mainAbs = path.resolve(dir, file);
      if (!isInside(mainAbs, dir) || !(await isFile(mainAbs))) return null;
    }

    const previewRel = typeof o.preview === 'string' && o.preview.trim() ? o.preview.trim().replace(/\\/g, '/') : (type === 'image' ? file : null);
    let previewFile = null;
    if (previewRel) {
      const pAbs = path.resolve(dir, previewRel);
      if (isInside(pAbs, dir) && await isFile(pAbs)) previewFile = previewRel;
    }

    const ratingRaw = typeof o.contentrating === 'string' ? o.contentrating.toLowerCase().replace(/[^a-z0-9]/g, '') : 'unrated';
    const contentrating = ratingRaw === 'everyone' || ratingRaw === 'g'
      ? 'everyone'
      : ratingRaw === 'pg13' || ratingRaw === 'questionable'
        ? 'pg13'
        : ratingRaw === 'mature' || ratingRaw === 'r'
          ? 'mature'
          : 'unrated';

    const id = `${sourceLabel === 'workshop' ? '' : sourceLabel + ':'}${path.basename(dir)}`;
    const hasProps = Boolean(o.general && o.general.properties && Object.keys(o.general.properties).length > 0);
    return {
      id,
      rawDirName: path.basename(dir),
      title: typeof o.title === 'string' && o.title.trim() ? o.title.trim() : path.basename(dir),
      type,
      source: sourceLabel,
      dir,
      file,
      preview: previewFile,
      slides,
      slideIntervalMs,
      contentrating,
      tags: Array.isArray(o.tags) ? o.tags.slice(0, 12).map(String) : [],
      schemeColor: schemeToCss(o.general?.properties?.schemecolor?.value),
      hasAudioProcessing: Boolean(o.general?.supportsaudioprocessing),
      hasProps,
    };
  }

  async function scanUploads() {
    const out = [];
    if (!uploadsDir || !(await isDirectory(uploadsDir))) return out;
    let entries;
    try { entries = await readdir(uploadsDir, { withFileTypes: true }); } catch { return out; }
    for (const ent of entries) {
      if (!ent.isFile()) continue;
      if (!ent.name.startsWith('wp-')) continue;
      const isVid = VIDEO_EXT_RE.test(ent.name);
      const isImg = IMAGE_EXT_RE.test(ent.name);
      if (!isVid && !isImg) continue;
      const displayName = ent.name.replace(/^wp-[a-z0-9]+-/i, '');
      out.push({
        id: `upload:${ent.name}`,
        rawDirName: ent.name,
        title: displayName,
        type: isVid ? 'video' : 'image',
        source: 'upload',
        dir: uploadsDir,
        file: ent.name,
        preview: isImg ? ent.name : null,
        slides: isImg ? [ent.name] : [],
        slideIntervalMs: null,
        contentrating: 'everyone',
        tags: ['custom-upload'],
        schemeColor: null,
        hasAudioProcessing: false,
        hasProps: false,
      });
    }
    return out;
  }

  async function buildInventory(force = false) {
    if (!force && inventoryCache && Date.now() - inventoryCache.ts < 60000) {
      return inventoryCache;
    }
    const steam = await discoverSteamAndWe();
    const settings = getSettings();
    const roots = [...steam.scanRoots];
    for (const extra of settings.extraDirs || []) {
      const norm = path.resolve(extra);
      if (await isDirectory(norm)) roots.push({ dir: norm, sourceLabel: 'extra' });
    }

    const foundMap = new Map();
    for (const r of roots) {
      // Allow extra directory to itself be a wallpaper project
      if (r.sourceLabel === 'extra' && await isFile(path.join(r.dir, 'project.json'))) {
        const directItem = await parseProjectDir(r.dir, 'extra');
        if (directItem && !foundMap.has(directItem.id)) foundMap.set(directItem.id, directItem);
      }
      let entries;
      try { entries = await readdir(r.dir, { withFileTypes: true }); } catch { continue; }
      const visHidden = await hiddenEntryNames(r.dir);
      const dirs = entries
        .filter((e) => e.isDirectory() && !visHidden.has(e.name))
        .map((e) => path.join(r.dir, e.name));
      for (let i = 0; i < dirs.length; i += 24) {
        const chunk = dirs.slice(i, i + 24);
        const parsed = await Promise.all(chunk.map((d) => parseProjectDir(d, r.sourceLabel)));
        for (const item of parsed) {
          if (item && !foundMap.has(item.id)) foundMap.set(item.id, item);
        }
      }
    }

    for (const up of await scanUploads()) {
      foundMap.set(up.id, up);
    }

    const items = [...foundMap.values()].sort((a, b) => a.title.localeCompare(b.title, 'zh-CN'));
    const playlists = await readPlaylists(steam.weInstallDir);
    const byId = new Map(items.map((it) => [it.id, it]));

    inventoryCache = {
      ts: Date.now(),
      weInstallDir: steam.weInstallDir,
      libraries: steam.libraries,
      items,
      byId,
      playlists,
    };
    return inventoryCache;
  }

  async function getWallpaperById(id) {
    const inv = await buildInventory(false);
    return inv.byId.get(id) || null;
  }

  async function getPropsForWallpaper(id) {
    const item = await getWallpaperById(id);
    if (!item || item.source === 'upload') return [];
    let pj = null;
    try { pj = JSON.parse(await readFile(path.join(item.dir, 'project.json'), 'utf8')); } catch { return []; }
    let files = [];
    try {
      const entries = await readdir(item.dir, { withFileTypes: true });
      files = entries.filter((e) => e.isFile()).map((e) => e.name);
    } catch { /* ignore */ }
    const overrides = getSettings().userProps?.[id] || {};
    return parseUserPropDefs(pj, overrides, {
      filePrefix: item.type === 'web' ? entryDirPrefix(item.file) : '',
      listFiles: files,
    });
  }

  async function buildWebSeedScript(item) {
    if (!item || item.source === 'upload') return '';
    try {
      const pj = JSON.parse(await readFile(path.join(item.dir, 'project.json'), 'utf8'));
      const overrides = getSettings().userProps?.[item.id] || {};
      const defs = parseUserPropDefs(pj, overrides, { filePrefix: entryDirPrefix(item.file) });
      const wire = {};
      for (const d of defs) {
        if (d.value !== null) wire[d.name] = { value: d.value };
      }
      if (!Object.keys(wire).length) return '';
      return `window.__weSeedProps && window.__weSeedProps(${JSON.stringify(wire)});`;
    } catch {
      return '';
    }
  }

  async function getSystemFonts(force = false) {
    if (!force && fontsCache && Date.now() - fontsCache.ts < 300000) return fontsCache.fonts;
    const rawList = await Promise.all([
      queryRegAsync('HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts'),
      queryRegAsync('HKCU\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts'),
    ]);
    const families = new Set([
      'Inter',
      'Segoe UI',
      'Microsoft YaHei UI',
      'PingFang SC',
      'Noto Sans SC',
      'JetBrains Mono',
      'Cascadia Code',
      'Consolas',
    ]);
    for (const out of rawList) {
      for (const line of out.split(/\r?\n/)) {
        const m = /^\s*(.+?)\s+REG_SZ\s+/i.exec(line);
        if (!m) continue;
        let name = m[1].trim()
          .replace(/\s*\((?:TrueType|OpenType|All Res|VGA res).*?\)\s*$/i, '')
          .replace(/\s*&\s*.*$/, '')
          .trim();
        if (name && name.length <= 64 && !name.startsWith('@')) {
          families.add(name);
        }
      }
    }
    const fonts = [...families].sort((a, b) => a.localeCompare(b));
    fontsCache = { ts: Date.now(), fonts };
    return fonts;
  }

  function invalidateCache() {
    steamCache = null;
    inventoryCache = null;
  }

  return {
    buildInventory,
    getWallpaperById,
    getPropsForWallpaper,
    buildWebSeedScript,
    readWebShim,
    getSystemFonts,
    invalidateCache,
  };
}
