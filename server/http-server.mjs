/**
 * Localhost-only (127.0.0.1:0) HTTP media, WebWallGL, preset, upload, and SSE server.
 */
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { URL } from 'node:url';
import { isInside } from './steam-we.mjs';
import { filterKnownOverrides } from './we-props.mjs';

const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.pkg': 'application/octet-stream',
  '.wasm': 'application/wasm',
};

const FALLBACK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#172038"/><stop offset="100%" stop-color="#2c1d45"/></linearGradient></defs>
  <rect width="320" height="180" fill="url(#g)"/>
  <circle cx="160" cy="84" r="28" fill="none" stroke="#669DF6" stroke-width="2.5" opacity="0.7"/>
  <path d="M153 74l18 10-18 10z" fill="#669DF6" opacity="0.85"/>
</svg>`;

function mimeFor(filePath) {
  return MIME_MAP[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
}

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Range, X-Filename, X-Kind');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length, Accept-Ranges');
}

function sendJson(res, status, obj) {
  setCors(res);
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readRawBody(req, maxBytes = 140 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        req.destroy();
        reject(new Error('Payload too large'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJsonBody(req, maxBytes = 24 * 1024 * 1024) {
  const buf = await readRawBody(req, maxBytes);
  if (!buf.length) return {};
  return JSON.parse(buf.toString('utf8'));
}

function serveFileWithRange(req, res, absPath, extraHeaders = {}) {
  let st;
  try {
    const real = fs.realpathSync(absPath);
    st = fs.statSync(real);
    if (!st.isFile()) throw new Error('not file');
    absPath = real;
  } catch {
    setCors(res);
    res.writeHead(404);
    res.end('Not found');
    return;
  }

  const etag = `W/"${st.size.toString(16)}-${Math.round(st.mtimeMs).toString(16)}"`;
  setCors(res);
  res.setHeader('ETag', etag);
  res.setHeader('Accept-Ranges', 'bytes');
  for (const [k, v] of Object.entries(extraHeaders)) res.setHeader(k, v);

  if (req.headers['if-none-match'] === etag && !req.headers.range) {
    res.writeHead(304);
    res.end();
    return;
  }

  const ctype = mimeFor(absPath);
  const rangeHeader = req.headers.range;
  if (rangeHeader && /^bytes=\d*-\d*$/i.test(rangeHeader.trim())) {
    const [rawStart, rawEnd] = rangeHeader.trim().slice(6).split('-');
    let start = rawStart ? parseInt(rawStart, 10) : 0;
    let end = rawEnd ? parseInt(rawEnd, 10) : st.size - 1;
    if (!rawStart && rawEnd) {
      start = Math.max(0, st.size - parseInt(rawEnd, 10));
      end = st.size - 1;
    }
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end >= st.size || start > end) {
      res.writeHead(416, { 'Content-Range': `bytes */${st.size}` });
      res.end();
      return;
    }
    res.writeHead(206, {
      'Content-Type': ctype,
      'Content-Length': end - start + 1,
      'Content-Range': `bytes ${start}-${end}/${st.size}`,
      'Cache-Control': 'public, max-age=300',
    });
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(absPath, { start, end }).pipe(res);
    return;
  }

  res.writeHead(200, {
    'Content-Type': ctype,
    'Content-Length': st.size,
    'Cache-Control': 'public, max-age=300',
  });
  if (req.method === 'HEAD') { res.end(); return; }
  fs.createReadStream(absPath).pipe(res);
}

function injectHtmlHead(html, scriptContent) {
  if (!scriptContent) return html;
  const tag = `<script>${scriptContent.replace(/<\/script>/gi, '<\\/script>')}</script>`;
  const headMatch = /<head\b[^>]*>/i.exec(html);
  if (headMatch) {
    const idx = headMatch.index + headMatch[0].length;
    return html.slice(0, idx) + tag + html.slice(idx);
  }
  return tag + html;
}

export function createWallpaperHttpServer({ pluginRoot, settingsStore, steamWe }) {
  const sseClients = new Set();
  const diagBuffer = [];
  let port = 0;

  function broadcastEvent(eventName, data) {
    const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of sseClients) {
      try { res.write(payload); } catch { sseClients.delete(res); }
    }
  }

  function pushDiag(lvl, msg) {
    diagBuffer.push({ ts: new Date().toISOString(), lvl: String(lvl || 'info'), msg: String(msg || '').slice(0, 600) });
    if (diagBuffer.length > 120) diagBuffer.shift();
  }

  const server = http.createServer(async (req, res) => {
    try {
      if (req.method === 'OPTIONS') {
        setCors(res);
        res.writeHead(204);
        res.end();
        return;
      }

      const urlObj = new URL(req.url || '/', `http://127.0.0.1:${port || 80}`);
      const pathname = decodeURIComponent(urlObj.pathname);

      // ── Health & Diagnostics ──
      if (pathname === '/api/health') {
        const inv = await steamWe.buildInventory(false);
        return sendJson(res, 200, {
          ok: true,
          port,
          version: '1.0.0',
          weFound: Boolean(inv.weInstallDir),
          weInstallDir: inv.weInstallDir || null,
          inventoryCount: inv.items.length,
          dataDir: settingsStore.dataDir,
        });
      }

      if (pathname === '/diag') {
        pushDiag(urlObj.searchParams.get('lvl'), urlObj.searchParams.get('msg'));
        setCors(res);
        res.writeHead(204);
        res.end();
        return;
      }

      if (pathname === '/api/diag') {
        return sendJson(res, 200, { ok: true, entries: diagBuffer });
      }

      // ── SSE live settings/inventory updates ──
      if (pathname === '/api/events') {
        setCors(res);
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
        });
        res.write(`event: hello\ndata: ${JSON.stringify({ ok: true, port })}\n\n`);
        sseClients.add(res);
        req.on('close', () => sseClients.delete(res));
        return;
      }

      // ── Settings ──
      if (pathname === '/api/settings') {
        if (req.method === 'GET') {
          return sendJson(res, 200, { ok: true, settings: settingsStore.get() });
        }
        if (req.method === 'POST') {
          const patch = await readJsonBody(req);
          const next = settingsStore.savePatch(patch);
          broadcastEvent('settings', next);
          return sendJson(res, 200, { ok: true, settings: next });
        }
      }

      if (pathname === '/api/settings/reset' && req.method === 'POST') {
        const next = settingsStore.reset();
        broadcastEvent('settings', next);
        return sendJson(res, 200, { ok: true, settings: next });
      }

      // ── Inventory ──
      if (pathname === '/api/inventory' && req.method === 'GET') {
        const inv = await steamWe.buildInventory(false);
        return sendJson(res, 200, {
          ok: true,
          weInstallDir: inv.weInstallDir,
          libraries: inv.libraries,
          playlists: inv.playlists,
          items: inv.items.map(({ dir: _drop, ...pub }) => pub),
        });
      }

      if (pathname === '/api/rescan' && req.method === 'POST') {
        steamWe.invalidateCache();
        const inv = await steamWe.buildInventory(true);
        const items = inv.items.map(({ dir: _drop, ...pub }) => pub);
        broadcastEvent('inventory', { count: items.length });
        return sendJson(res, 200, {
          ok: true,
          weInstallDir: inv.weInstallDir,
          libraries: inv.libraries,
          playlists: inv.playlists,
          items,
        });
      }

      // ── Presets ──
      if (pathname === '/api/presets' && req.method === 'GET') {
        return sendJson(res, 200, { ok: true, presets: settingsStore.listAllPresets() });
      }

      if (pathname === '/api/presets' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const created = settingsStore.saveUserPreset(body.name, body.values, body.id || null);
        return sendJson(res, 200, { ok: true, preset: created, presets: settingsStore.listAllPresets() });
      }

      if (pathname === '/api/presets/import' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const imported = settingsStore.saveUserPreset(body.name || '导入预设', body.values || body, null);
        return sendJson(res, 200, { ok: true, preset: imported, presets: settingsStore.listAllPresets() });
      }

      if (pathname.startsWith('/api/presets/')) {
        const rest = pathname.slice('/api/presets/'.length);
        if (rest.endsWith('/export') && req.method === 'GET') {
          const id = rest.slice(0, -'/export'.length);
          const preset = settingsStore.listAllPresets().find((p) => p.id === id);
          if (!preset) return sendJson(res, 404, { ok: false, error: 'Preset not found' });
          setCors(res);
          const payload = JSON.stringify(preset, null, 2) + '\n';
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Disposition': `attachment; filename="${id.replace(/[^a-z0-9_-]/gi, '_')}.json"`,
            'Content-Length': Buffer.byteLength(payload),
          });
          res.end(payload);
          return;
        }
        if (req.method === 'DELETE') {
          const removed = settingsStore.deleteUserPreset(rest);
          return sendJson(res, removed ? 200 : 404, { ok: removed, presets: settingsStore.listAllPresets() });
        }
      }

      // ── Wallpaper project.json User Properties ──
      if (pathname.startsWith('/api/props/')) {
        const id = decodeURIComponent(pathname.slice('/api/props/'.length));
        if (req.method === 'GET') {
          const props = await steamWe.getPropsForWallpaper(id);
          return sendJson(res, 200, { ok: true, id, props });
        }
        if (req.method === 'POST') {
          const body = await readJsonBody(req);
          const item = await steamWe.getWallpaperById(id);
          if (!item) return sendJson(res, 404, { ok: false, error: 'Wallpaper not found' });
          let pj = null;
          try { pj = JSON.parse(fs.readFileSync(path.join(item.dir, 'project.json'), 'utf8')); } catch {}
          const cur = settingsStore.get();
          const nextMap = { ...(cur.userProps || {}) };
          if (body.reset) {
            delete nextMap[id];
          } else {
            const merged = { ...(nextMap[id] || {}), ...(body.values || {}) };
            nextMap[id] = pj ? filterKnownOverrides(pj, merged) : merged;
          }
          const next = settingsStore.savePatch({ userProps: nextMap });
          broadcastEvent('settings', next);
          const props = await steamWe.getPropsForWallpaper(id);
          return sendJson(res, 200, { ok: true, id, props, settings: next });
        }
      }

      // ── Uploads (Wallpaper / Custom Mascot / Avatars) ──
      if (pathname === '/api/uploads' && req.method === 'POST') {
        const ct = String(req.headers['content-type'] || '').toLowerCase();
        let kind = String(req.headers['x-kind'] || 'wallpaper');
        let rawFilename = String(req.headers['x-filename'] || 'upload.bin');
        let buf;
        if (ct.includes('application/json')) {
          const body = await readJsonBody(req, 180 * 1024 * 1024);
          kind = String(body.kind || kind);
          rawFilename = String(body.filename || rawFilename);
          buf = Buffer.from(String(body.dataBase64 || '').replace(/^data:[^;]+;base64,/, ''), 'base64');
        } else {
          buf = await readRawBody(req, 140 * 1024 * 1024);
        }

        const ext = path.extname(rawFilename).toLowerCase();
        const allowedExts = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif', '.mp4', '.webm']);
        if (!allowedExts.has(ext) || buf.length === 0) {
          return sendJson(res, 400, { ok: false, error: 'Unsupported file type or empty payload' });
        }

        const prefix =
          kind === 'mascot'
            ? 'mascot-'
            : kind === 'avatar-user'
              ? 'avatar-user-'
              : kind === 'avatar-assistant'
                ? 'avatar-assistant-'
                : 'wp-';
        const safeBase = path.basename(rawFilename, ext).replace(/[^a-zA-Z0-9_\u4e00-\u9fa5-]/g, '_').slice(0, 48) || 'media';
        const stamp = Date.now().toString(36);
        const storedName = `${prefix}${stamp}-${safeBase}${ext}`;
        const dstPath = path.join(settingsStore.uploadsDir, storedName);
        fs.writeFileSync(dstPath, buf, { mode: 0o600 });

        let nextSettings = settingsStore.get();
        if (kind === 'mascot') {
          nextSettings = settingsStore.savePatch({ customMascotFile: storedName, ropeForm: 'custom' });
          broadcastEvent('settings', nextSettings);
        } else if (kind === 'avatar-user') {
          nextSettings = settingsStore.savePatch({ userAvatarFile: storedName });
          broadcastEvent('settings', nextSettings);
        } else if (kind === 'avatar-assistant') {
          nextSettings = settingsStore.savePatch({ assistantAvatarFile: storedName });
          broadcastEvent('settings', nextSettings);
        } else {
          steamWe.invalidateCache();
          const inv = await steamWe.buildInventory(true);
          broadcastEvent('inventory', { count: inv.items.length });
        }
        return sendJson(res, 200, { ok: true, filename: storedName, id: `upload:${storedName}`, settings: nextSettings });
      }

      if (pathname.startsWith('/api/uploads/') && req.method === 'DELETE') {
        const id = decodeURIComponent(pathname.slice('/api/uploads/'.length));
        const fname = id.startsWith('upload:') ? id.slice(7) : id;
        const target = path.resolve(settingsStore.uploadsDir, path.basename(fname));
        if (!isInside(target, settingsStore.uploadsDir) || !fs.existsSync(target)) {
          return sendJson(res, 404, { ok: false, error: 'Upload not found' });
        }
        fs.unlinkSync(target);
        steamWe.invalidateCache();
        const cur = settingsStore.get();
        if (cur.activeId === `upload:${path.basename(fname)}`) {
          const next = settingsStore.savePatch({ activeId: '' });
          broadcastEvent('settings', next);
        }
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/system-fonts' && req.method === 'GET') {
        const force = urlObj.searchParams.get('rescan') === '1';
        const fonts = await steamWe.getSystemFonts(force);
        return sendJson(res, 200, { ok: true, fonts });
      }

      if (pathname === '/api/open-config' && req.method === 'POST') {
        const target = fs.existsSync(settingsStore.settingsPath) ? settingsStore.settingsPath : settingsStore.dataDir;
        try {
          if (process.platform === 'win32') {
            execFile('explorer.exe', [`/select,${target}`], { windowsHide: false });
          }
        } catch { /* ignore */ }
        return sendJson(res, 200, { ok: true, path: target });
      }

      // ── Static Assets (Icon, Rope Mascots, Avatars) ──
      if (pathname === '/assets/logo.jpg') {
        return serveFileWithRange(req, res, path.join(pluginRoot, 'assets', 'logo.jpg'));
      }

      if (pathname.startsWith('/rope-art/')) {
        const form = pathname.slice('/rope-art/'.length).replace(/\.png$/i, '');
        if (form === 'custom') {
          const fname = settingsStore.get().customMascotFile;
          if (fname) {
            const fp = path.resolve(settingsStore.uploadsDir, fname);
            if (isInside(fp, settingsStore.uploadsDir) && fs.existsSync(fp)) {
              return serveFileWithRange(req, res, fp);
            }
          }
        }
        const safeForm = ['gemini', 'claude', 'gpt'].includes(form) ? form : 'gemini';
        return serveFileWithRange(req, res, path.join(pluginRoot, 'assets', 'rope', `${safeForm}.png`));
      }

      if (pathname.startsWith('/avatar/')) {
        const side = pathname.slice('/avatar/'.length);
        const s = settingsStore.get();
        const fname = side === 'user' ? s.userAvatarFile : s.assistantAvatarFile;
        if (fname) {
          const fp = path.resolve(settingsStore.uploadsDir, fname);
          if (isInside(fp, settingsStore.uploadsDir) && fs.existsSync(fp)) {
            return serveFileWithRange(req, res, fp);
          }
        }
        return serveFileWithRange(req, res, path.join(pluginRoot, 'assets', 'logo.jpg'));
      }

      if (pathname === '/client/bundle.js') {
        return serveFileWithRange(req, res, path.join(pluginRoot, 'dist', 'client-bundle.js'), {
          'Cache-Control': 'no-store',
        });
      }

      // ── WebWallGL Renderer & Engine ──
      if (pathname === '/scene-live/engine/webwallgl.global.min.js') {
        return serveFileWithRange(req, res, path.join(pluginRoot, 'vendor', 'webwallgl', 'webwallgl.global.min.js'));
      }
      if (pathname === '/scene-live' || pathname.startsWith('/scene-live/')) {
        const rel = pathname === '/scene-live' || pathname === '/scene-live/' ? 'index.html' : pathname.slice('/scene-live/'.length);
        const target = path.resolve(pluginRoot, 'webwallgl', rel);
        if (!isInside(target, path.join(pluginRoot, 'webwallgl'))) {
          setCors(res); res.writeHead(403); res.end('Forbidden'); return;
        }
        return serveFileWithRange(req, res, target);
      }

      // ── Wallpaper Preview Thumbnail ──
      if (pathname.startsWith('/preview/')) {
        const id = decodeURIComponent(pathname.slice('/preview/'.length));
        const item = await steamWe.getWallpaperById(id);
        if (item && item.preview) {
          const abs = path.resolve(item.dir, item.preview);
          if (isInside(abs, item.dir) && fs.existsSync(abs)) {
            return serveFileWithRange(req, res, abs);
          }
        }
        setCors(res);
        res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' });
        res.end(FALLBACK_SVG);
        return;
      }

      // ── Direct Media (Video / Image / Slideshow) ──
      if (pathname.startsWith('/media/')) {
        const rest = pathname.slice('/media/'.length);
        const slashIdx = rest.indexOf('/');
        const id = decodeURIComponent(slashIdx === -1 ? rest : rest.slice(0, slashIdx));
        const subRel = slashIdx === -1 ? '' : rest.slice(slashIdx + 1);
        const item = await steamWe.getWallpaperById(id);
        if (!item) { setCors(res); res.writeHead(404); res.end('Not found'); return; }
        const rel = subRel || item.file;
        const abs = path.resolve(item.dir, rel);
        if (!isInside(abs, item.dir)) { setCors(res); res.writeHead(403); res.end('Forbidden'); return; }
        return serveFileWithRange(req, res, abs);
      }

      // ── Scene / Web Wallpaper Files (Injects WE shim + seed on HTML entry) ──
      if (pathname.startsWith('/scene-files/')) {
        const rest = pathname.slice('/scene-files/'.length);
        const slashIdx = rest.indexOf('/');
        const id = decodeURIComponent(slashIdx === -1 ? rest : rest.slice(0, slashIdx));
        const subRel = slashIdx === -1 ? '' : rest.slice(slashIdx + 1);
        const item = await steamWe.getWallpaperById(id);
        if (!item) { setCors(res); res.writeHead(404); res.end('Not found'); return; }
        const rel = subRel || item.file;
        const abs = path.resolve(item.dir, rel);
        if (!isInside(abs, item.dir) || !fs.existsSync(abs)) {
          setCors(res); res.writeHead(404); res.end('Not found'); return;
        }
        if (item.type === 'web' && /\.(?:html?|htm)$/i.test(rel) && rel.replace(/\\/g, '/') === item.file) {
          const html = fs.readFileSync(abs, 'utf8');
          const shim = steamWe.readWebShim();
          const seed = await steamWe.buildWebSeedScript(item);
          const injected = injectHtmlHead(html, `${shim}\n${seed}`);
          setCors(res);
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Length': Buffer.byteLength(injected),
            'Cache-Control': 'no-store',
          });
          res.end(injected);
          return;
        }
        return serveFileWithRange(req, res, abs);
      }

      sendJson(res, 404, { ok: false, error: 'Not found', path: pathname });
    } catch (err) {
      pushDiag('error', `HTTP error: ${err?.message || err}`);
      if (!res.headersSent) sendJson(res, 500, { ok: false, error: String(err?.message || err) });
    }
  });

  async function start() {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        port = typeof addr === 'object' && addr ? addr.port : 0;
        resolve(port);
      });
    });
    const serverMetaPath = path.join(settingsStore.dataDir, 'server.json');
    const tmp = `${serverMetaPath}.tmp.${process.pid}.${crypto.randomBytes(4).toString('hex')}`;
    fs.writeFileSync(tmp, JSON.stringify({ port, pid: process.pid, startedAt: new Date().toISOString() }, null, 2) + '\n', { mode: 0o600 });
    fs.renameSync(tmp, serverMetaPath);
    return port;
  }

  async function stop() {
    for (const res of sseClients) {
      try { res.end(); } catch {}
    }
    sseClients.clear();
    if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
    await new Promise((resolve) => server.close(() => resolve()));
  }

  return {
    server,
    start,
    stop,
    getPort: () => port,
    broadcastEvent,
  };
}
