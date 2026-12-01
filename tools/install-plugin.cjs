'use strict';

const { execFileSync, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const SOURCE_ROOT = path.resolve(__dirname, '..');
const PLUGIN_ID = 'agy-wallpaper-engine';
const TARGET_ROOT = path.join(os.homedir(), '.gemini', 'config', 'plugins', PLUGIN_ID);
const DATA_DIR = path.join(os.homedir(), '.gemini', 'antigravity', 'sidecar_data', PLUGIN_ID);

const SYNC_FILES = ['plugin.json', 'README.md', 'package.json'];
const SYNC_DIRS = ['assets', 'dist', 'server', 'sidecars', 'skills', 'vendor', 'webwallgl', 'tools'];

function isPidAlive(pid) {
  const n = Number(pid);
  if (!Number.isInteger(n) || n <= 0) return false;
  try { process.kill(n, 0); return true; } catch (e) { return Boolean(e && e.code === 'EPERM'); }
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
    return Boolean(
      out &&
      ((out.includes(PLUGIN_ID) && out.includes('main.mjs')) ||
        (/sidecar_sdk[\\/]register_loader\.js/i.test(out) && /\bmain\.mjs\b/i.test(out)))
    );
  } catch {
    return isPidAlive(pid);
  }
}

async function stopDaemon(dir) {
  const pidPath = path.join(dir, '.daemon.pid');
  if (!fs.existsSync(pidPath)) return null;
  let killed = null;
  try {
    const obj = JSON.parse(fs.readFileSync(pidPath, 'utf8'));
    const pid = Number(obj && obj.pid);
    if (pid && isOurDaemonPid(pid)) {
      try { process.kill(pid, 'SIGTERM'); killed = pid; } catch {}
      const deadline = Date.now() + 2000;
      while (Date.now() < deadline && isPidAlive(pid)) {
        await new Promise((r) => setTimeout(r, 80));
      }
      if (isPidAlive(pid)) {
        try { process.kill(pid, 'SIGKILL'); } catch {}
      }
    }
  } catch {}
  try { fs.unlinkSync(pidPath); } catch {}
  return killed;
}

function copyDirRecursive(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  let count = 0;
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, ent.name);
    const d = path.join(dst, ent.name);
    if (ent.isDirectory()) {
      count += copyDirRecursive(s, d);
    } else if (ent.isFile()) {
      fs.copyFileSync(s, d);
      count += 1;
    }
  }
  return count;
}

function readServerPort() {
  try {
    const meta = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'server.json'), 'utf8'));
    return Number(meta && meta.port) || null;
  } catch {
    return null;
  }
}

async function probeHealth(port) {
  if (!port) return null;
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(2000) });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function getStatus() {
  const pidPath = path.join(TARGET_ROOT, '.daemon.pid');
  let daemonPid = null;
  let daemonAlive = false;
  if (fs.existsSync(pidPath)) {
    try {
      const obj = JSON.parse(fs.readFileSync(pidPath, 'utf8'));
      daemonPid = Number(obj && obj.pid) || null;
      daemonAlive = Boolean(daemonPid && isOurDaemonPid(daemonPid));
    } catch {}
  }
  const serverPort = readServerPort();
  const health = daemonAlive ? await probeHealth(serverPort) : null;
  return {
    installed: fs.existsSync(path.join(TARGET_ROOT, 'plugin.json')) && fs.existsSync(path.join(TARGET_ROOT, 'dist', 'client-bundle.js')),
    targetDir: TARGET_ROOT,
    dataDir: DATA_DIR,
    hasLogo: fs.existsSync(path.join(TARGET_ROOT, 'assets', 'logo.jpg')),
    hasWebWallGl: fs.existsSync(path.join(TARGET_ROOT, 'vendor', 'webwallgl', 'webwallgl.global.min.js')),
    hasGeminiMascot: fs.existsSync(path.join(TARGET_ROOT, 'assets', 'rope', 'gemini.png')),
    daemonPid,
    daemonAlive,
    httpPort: serverPort,
    health,
  };
}

async function install() {
  if (!fs.existsSync(path.join(SOURCE_ROOT, 'dist', 'client-bundle.js'))) {
    throw new Error('Missing dist/client-bundle.js. Run `npm run build` first.');
  }
  await stopDaemon(TARGET_ROOT);

  fs.mkdirSync(TARGET_ROOT, { recursive: true });
  let copiedFiles = 0;
  for (const rel of SYNC_FILES) {
    const s = path.join(SOURCE_ROOT, rel);
    if (fs.existsSync(s)) {
      fs.copyFileSync(s, path.join(TARGET_ROOT, rel));
      copiedFiles += 1;
    }
  }
  for (const dir of SYNC_DIRS) {
    const s = path.join(SOURCE_ROOT, dir);
    const d = path.join(TARGET_ROOT, dir);
    if (fs.existsSync(d)) fs.rmSync(d, { recursive: true, force: true });
    if (fs.existsSync(s)) copiedFiles += copyDirRecursive(s, d);
  }

  const daemonEntry = path.join(TARGET_ROOT, 'sidecars', 'daemon', 'main.mjs');
  const child = spawn(process.execPath, [daemonEntry], {
    cwd: path.dirname(daemonEntry),
    detached: true,
    windowsHide: true,
    stdio: 'ignore',
  });
  child.unref();

  let status = null;
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 200));
    status = await getStatus();
    if (status.daemonAlive && status.health && status.health.ok) break;
  }

  return { ok: true, copiedFiles, status };
}

async function uninstall(purgeData = false) {
  // Best-effort live UI teardown via CDP
  try {
    const { readActiveCdpPort, listEligiblePages, CdpSession } = await import(
      'file://' + path.join(SOURCE_ROOT, 'sidecars', 'daemon', 'cdp.mjs').replace(/\\/g, '/')
    );
    const port = readActiveCdpPort();
    if (port) {
      const pages = await listEligiblePages(port).catch(() => []);
      for (const p of pages) {
        let sess = null;
        try {
          sess = await CdpSession.connect(p.webSocketDebuggerUrl, 2000);
          await sess.evaluate(`(() => { try { window.__agyWe?.destroy?.(); } catch {} return true; })()`, false, 2000);
        } catch {} finally {
          if (sess) sess.close();
        }
      }
    }
  } catch {}

  const stoppedPid = await stopDaemon(TARGET_ROOT);
  if (fs.existsSync(TARGET_ROOT)) {
    fs.rmSync(TARGET_ROOT, { recursive: true, force: true });
  }
  if (purgeData && fs.existsSync(DATA_DIR)) {
    fs.rmSync(DATA_DIR, { recursive: true, force: true });
  }
  return { ok: true, stoppedPid, removedTarget: !fs.existsSync(TARGET_ROOT), purgedData: purgeData };
}

(async () => {
  const args = process.argv.slice(2);
  if (args.includes('--status')) {
    console.log(JSON.stringify(await getStatus(), null, 2));
  } else if (args.includes('--uninstall')) {
    console.log(JSON.stringify(await uninstall(args.includes('--purge-data')), null, 2));
  } else {
    console.log(JSON.stringify(await install(), null, 2));
  }
})().catch((err) => {
  console.error(err && err.stack ? err.stack : String(err));
  process.exit(1);
});
