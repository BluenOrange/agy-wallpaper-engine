#!/usr/bin/env node
/**
 * AGY Wallpaper Engine Sidecar Daemon
 * - Runs the localhost media / WebWallGL / preset / settings HTTP server
 * - Watches Antigravity CDP targets and injects/re-attaches dist/client-bundle.js
 */
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWallpaperHttpServer } from '../../server/http-server.mjs';
import { createSettingsStore, getDataDir } from '../../server/settings.mjs';
import { createSteamWeService } from '../../server/steam-we.mjs';
import { CdpSession, listEligiblePages, readActiveCdpPort } from './cdp.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PLUGIN_ROOT = path.resolve(__dirname, '..', '..');
const PID_FILE = path.join(PLUGIN_ROOT, '.daemon.pid');
const LOG_FILE = path.join(PLUGIN_ROOT, 'daemon.log');
const BUNDLE_PATH = path.join(PLUGIN_ROOT, 'dist', 'client-bundle.js');

function logLine(msg) {
  const line = `[${new Date().toISOString()}] ${msg}\n`;
  try {
    if (fs.existsSync(LOG_FILE) && fs.statSync(LOG_FILE).size > 512 * 1024) {
      fs.writeFileSync(LOG_FILE, line, 'utf8');
    } else {
      fs.appendFileSync(LOG_FILE, line, 'utf8');
    }
  } catch { /* ignore */ }
}

function isPidAlive(pid) {
  const n = Number(pid);
  if (!Number.isInteger(n) || n <= 0) return false;
  try {
    process.kill(n, 0);
    return true;
  } catch (err) {
    return Boolean(err && err.code === 'EPERM');
  }
}

function isOurDaemonPid(pid) {
  if (!isPidAlive(pid)) return false;
  if (process.platform !== 'win32') return true;
  try {
    const out = execFileSync(
      'wmic',
      ['process', 'where', `ProcessId=${Number(pid)}`, 'get', 'CommandLine'],
      { encoding: 'utf8', windowsHide: true, timeout: 1500, stdio: ['ignore', 'pipe', 'ignore'] }
    );
    if (out && out.includes('agy-wallpaper-engine') && out.includes('main.mjs')) return true;
    if (out && /sidecar_sdk[\\/]register_loader\.js/i.test(out) && /\bmain\.mjs\b/i.test(out)) return true;
    return false;
  } catch {
    return isPidAlive(pid);
  }
}

async function takeOverPidLock() {
  try {
    if (fs.existsSync(PID_FILE)) {
      const old = JSON.parse(fs.readFileSync(PID_FILE, 'utf8'));
      const oldPid = Number(old?.pid);
      if (oldPid && oldPid !== process.pid && isOurDaemonPid(oldPid)) {
        logLine(`[boot] Stopping previous daemon pid=${oldPid}`);
        try { process.kill(oldPid, 'SIGTERM'); } catch {}
        const deadline = Date.now() + 1800;
        while (Date.now() < deadline && isPidAlive(oldPid)) {
          await new Promise((r) => setTimeout(r, 60));
        }
        if (isPidAlive(oldPid)) {
          try { process.kill(oldPid, 'SIGKILL'); } catch {}
        }
      }
    }
  } catch { /* ignore */ }
  fs.writeFileSync(
    PID_FILE,
    JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }, null, 2) + '\n',
    { mode: 0o600 }
  );
}

function readBundleWithHash() {
  const code = fs.readFileSync(BUNDLE_PATH, 'utf8');
  const hash = crypto.createHash('sha256').update(code).digest('hex').slice(0, 16);
  return { code, hash };
}

function buildInjectExpr(port, bundle) {
  const base = `http://127.0.0.1:${port}`;
  return `(() => {
  try {
    const targetBase = ${JSON.stringify(base)};
    const targetHash = ${JSON.stringify(bundle.hash)};
    const cur = window.__agyWe;
    if (cur && cur.codeHash === targetHash && cur.baseUrl === targetBase) {
      return { ok: true, status: 'reused', hash: targetHash };
    }
    try { cur?.destroy?.(); } catch {}
    window.__AGY_WE_BASE__ = targetBase;
    window.__AGY_WE_CODE_HASH__ = targetHash;
    ${bundle.code}
    return { ok: true, status: 'injected', hash: targetHash };
  } catch (err) {
    return { ok: false, error: String(err && err.stack ? err.stack : err) };
  }
})()`;
}

async function runDaemon() {
  await takeOverPidLock();

  const dataDir = getDataDir();
  const settingsStore = createSettingsStore(dataDir);
  settingsStore.get();
  const steamWe = createSteamWeService({
    pluginRoot: PLUGIN_ROOT,
    uploadsDir: settingsStore.uploadsDir,
    getSettings: () => settingsStore.get(),
  });
  const httpServer = createWallpaperHttpServer({
    pluginRoot: PLUGIN_ROOT,
    settingsStore,
    steamWe,
  });

  const httpPort = await httpServer.start();
  logLine(`[boot] AGY Wallpaper Engine daemon pid=${process.pid} httpPort=${httpPort} dataDir=${dataDir}`);

  // Warm inventory in background so first drawer open is instant
  steamWe.buildInventory(false).catch((e) => logLine(`[warn] inventory warmup failed: ${e?.message || e}`));

  const attached = new Map(); // targetId -> { hash, scriptId }
  let cachedBundle = readBundleWithHash();
  let lastMtimeMs = 0;
  try { lastMtimeMs = fs.statSync(BUNDLE_PATH).mtimeMs; } catch {}

  let shuttingDown = false;
  let timer = null;

  async function syncTargets() {
    if (shuttingDown) return;
    try {
      const st = fs.statSync(BUNDLE_PATH);
      if (st.mtimeMs !== lastMtimeMs) {
        lastMtimeMs = st.mtimeMs;
        cachedBundle = readBundleWithHash();
        logLine(`[bundle] Reloaded client-bundle.js hash=${cachedBundle.hash}`);
      }
    } catch { /* ignore */ }

    const cdpPort = readActiveCdpPort();
    if (!cdpPort) return false;

    let pages;
    try {
      pages = await listEligiblePages(cdpPort);
    } catch {
      return false;
    }

    const activeIds = new Set(pages.map((p) => p.id));
    for (const id of attached.keys()) {
      if (!activeIds.has(id)) attached.delete(id);
    }

    const expr = buildInjectExpr(httpPort, cachedBundle);
    let anyInjected = false;

    for (const page of pages) {
      let sess = null;
      try {
        sess = await CdpSession.connect(page.webSocketDebuggerUrl, 3000);
        const rec = attached.get(page.id);
        const state = await sess.evaluate(
          `(() => ({ has: Boolean(window.__agyWe), hash: window.__agyWe?.codeHash || null, base: window.__agyWe?.baseUrl || null }))()`,
          false,
          2000
        );
        if (state && state.has && state.hash === cachedBundle.hash && state.base === `http://127.0.0.1:${httpPort}`) {
          continue;
        }
        try {
          if (rec && rec.scriptId) {
            await sess.call('Page.removeScriptToEvaluateOnNewDocument', { identifier: rec.scriptId }, 2000).catch(() => {});
          }
          await sess.call('Page.enable', {}, 2000).catch(() => {});
          const added = await sess.call('Page.addScriptToEvaluateOnNewDocument', { source: expr }, 2500);
          attached.set(page.id, { hash: cachedBundle.hash, scriptId: added?.identifier || null });
        } catch {
          attached.set(page.id, { hash: cachedBundle.hash, scriptId: null });
        }
        const res = await sess.evaluate(expr, false, 5000);
        if (res && res.ok) {
          anyInjected = true;
          logLine(`[attach] ${res.status} on ${page.title || page.id}`);
        } else {
          logLine(`[warn] inject returned error on ${page.title || page.id}: ${res?.error || 'unknown'}`);
        }
      } catch (err) {
        logLine(`[warn] CDP attach error (${page.id}): ${err?.message || err}`);
      } finally {
        if (sess) sess.close();
      }
    }
    return anyInjected;
  }

  async function loop() {
    if (shuttingDown) return;
    await syncTargets();
    if (!shuttingDown) {
      timer = setTimeout(loop, 2500);
    }
  }

  async function shutdown(sig) {
    if (shuttingDown) return;
    shuttingDown = true;
    logLine(`[shutdown] Received ${sig}`);
    if (timer) clearTimeout(timer);
    try { await httpServer.stop(); } catch {}
    try {
      if (fs.existsSync(PID_FILE)) {
        const cur = JSON.parse(fs.readFileSync(PID_FILE, 'utf8'));
        if (Number(cur?.pid) === process.pid) fs.unlinkSync(PID_FILE);
      }
    } catch {}
    process.exit(0);
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  await loop();
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isMain) {
  runDaemon().catch((err) => {
    logLine(`[fatal] ${err?.stack || err}`);
    process.exit(1);
  });
}
