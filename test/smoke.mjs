import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWallpaperHttpServer } from '../server/http-server.mjs';
import { createSettingsStore } from '../server/settings.mjs';
import { createSteamWeService } from '../server/steam-we.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

async function main() {
  const bundlePath = path.join(ROOT, 'dist', 'client-bundle.js');
  assert.ok(fs.existsSync(bundlePath), 'dist/client-bundle.js must exist');
  execFileSync(process.execPath, ['--check', bundlePath]);

  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-we-test-'));
  try {
    const settingsStore = createSettingsStore(tmpData);
    const defaults = settingsStore.get();
    assert.equal(defaults.ropeForm, 'gemini', 'Default mascot must be gemini');
    assert.equal(defaults.ropeShown, true);
    assert.equal(defaults.glassEnabled, true);

    const steamWe = createSteamWeService({
      pluginRoot: ROOT,
      uploadsDir: settingsStore.uploadsDir,
      getSettings: () => settingsStore.get(),
    });
    const httpServer = createWallpaperHttpServer({
      pluginRoot: ROOT,
      settingsStore,
      steamWe,
    });
    const port = await httpServer.start();
    const base = `http://127.0.0.1:${port}`;

    try {
      const healthRes = await fetch(`${base}/api/health`);
      assert.equal(healthRes.status, 200);
      const health = await healthRes.json();
      assert.equal(health.ok, true);
      assert.ok(health.inventoryCount >= 14, `Expected >=14 wallpapers, got ${health.inventoryCount}`);

      const invRes = await fetch(`${base}/api/inventory`);
      const inv = await invRes.json();
      assert.equal(inv.ok, true);
      assert.ok(inv.items.some((x) => x.type === 'scene'), 'Expected at least 1 Scene wallpaper');
      const videoItem = inv.items.find((x) => x.type === 'video');
      assert.ok(videoItem, 'Expected at least 1 Video wallpaper');

      const preRes = await fetch(`${base}/api/presets`);
      const pre = await preRes.json();
      assert.ok(pre.presets.length >= 7);

      const liveHtml = await fetch(`${base}/scene-live/index.html`);
      assert.equal(liveHtml.status, 200);

      const engineJs = await fetch(`${base}/scene-live/engine/webwallgl.global.min.js`);
      assert.equal(engineJs.status, 200);

      const ropeGem = await fetch(`${base}/rope-art/gemini.png`);
      assert.equal(ropeGem.status, 200);

      const logoRes = await fetch(`${base}/assets/logo.jpg`);
      assert.equal(logoRes.status, 200);

      const rangeRes = await fetch(`${base}/media/${encodeURIComponent(videoItem.id)}`, {
        headers: { Range: 'bytes=0-1023' },
      });
      assert.equal(rangeRes.status, 206, 'Video media endpoint must return HTTP 206 Partial Content');
      const buf = await rangeRes.arrayBuffer();
      assert.equal(buf.byteLength, 1024);

      console.log(JSON.stringify({
        ok: true,
        port,
        inventoryCount: health.inventoryCount,
        weInstallDir: health.weInstallDir,
        presetsCount: pre.presets.length,
        rangeBytes: buf.byteLength,
      }, null, 2));
    } finally {
      await httpServer.stop();
    }
  } finally {
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
