/**
 * Chrome DevTools Protocol (CDP) helper using Node 26 native fetch + WebSocket.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function getPortFileCandidates() {
  const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  if (process.platform === 'win32') {
    return [
      path.join(appData, 'Antigravity', 'DevToolsActivePort'),
      path.join(localAppData, 'Antigravity', 'DevToolsActivePort'),
    ];
  }
  if (process.platform === 'darwin') {
    return [path.join(os.homedir(), 'Library', 'Application Support', 'Antigravity', 'DevToolsActivePort')];
  }
  return [path.join(os.homedir(), '.config', 'Antigravity', 'DevToolsActivePort')];
}

export function readActiveCdpPort() {
  for (const fp of getPortFileCandidates()) {
    try {
      if (!fs.existsSync(fp)) continue;
      const lines = fs.readFileSync(fp, 'utf8').split(/\r?\n/);
      const p = parseInt(String(lines[0] || '').trim(), 10);
      if (Number.isInteger(p) && p > 0 && p <= 65535) return p;
    } catch { /* ignore */ }
  }
  return null;
}

export function isEligibleTarget(target) {
  if (!target || target.type !== 'page' || !target.webSocketDebuggerUrl) return false;
  const url = String(target.url || '').trim();
  const title = String(target.title || '').trim();
  if (!url) return false;
  const low = url.toLowerCase();
  if (
    low.startsWith('devtools://') ||
    low.startsWith('data:') ||
    low.startsWith('about:') ||
    low.startsWith('chrome:') ||
    low.startsWith('chrome-extension:') ||
    low.startsWith('edge:') ||
    low.startsWith('blob:') ||
    low.startsWith('plugin:')
  ) {
    return false;
  }
  if (/^(?:untitled|launchpad)$/i.test(title) || /\/launchpad(?:\.html)?(?:[?#]|$)/i.test(low)) return false;
  if (low.startsWith('vscode-file://') || low.startsWith('app://')) return true;
  if (low.startsWith('file://')) return /workbench|antigravity/i.test(low) || /\bantigravity\b/i.test(title);
  const m = /^(https?):\/\/(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(\/[^?#]*)?(?:[?#]|$)/i.exec(url);
  if (!m) return false;
  const pathname = (m[3] || '/').toLowerCase();
  if (/^\/(?:viewer(?:\/|$)|sandbox(?:\/|$)|stream(?:\/|$)|api(?:\/|$))/.test(pathname)) return false;
  if (/\bantigravity\b/i.test(title)) return true;
  if (m[1].toLowerCase() === 'https' && (!title || /^127\.0\.0\.1(?::\d+)?/.test(title))) return true;
  return false;
}

export async function listEligiblePages(port) {
  const res = await fetch(`http://127.0.0.1:${port}/json/list`, {
    signal: AbortSignal.timeout(2500),
  });
  if (!res.ok) throw new Error(`CDP /json/list HTTP ${res.status}`);
  const targets = await res.json();
  return Array.isArray(targets) ? targets.filter(isEligibleTarget) : [];
}

export class CdpSession {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.closed = false;
    this.pending = new Map();

    ws.addEventListener('message', (evt) => {
      try {
        const msg = JSON.parse(typeof evt.data === 'string' ? evt.data : String(evt.data));
        if (msg && msg.id && this.pending.has(msg.id)) {
          const item = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          clearTimeout(item.timer);
          if (msg.error) item.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
          else item.resolve(msg.result);
        }
      } catch { /* ignore */ }
    });

    ws.addEventListener('close', () => {
      this.closed = true;
      for (const [, item] of this.pending) {
        clearTimeout(item.timer);
        item.reject(new Error('CDP socket closed'));
      }
      this.pending.clear();
    });
  }

  static connect(wsUrl, timeoutMs = 3500) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const ws = new WebSocket(wsUrl);
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try { ws.close(); } catch {}
        reject(new Error('CDP connect timeout'));
      }, timeoutMs);

      ws.addEventListener('open', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(new CdpSession(ws));
      }, { once: true });

      ws.addEventListener('error', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(new Error('CDP connect error'));
      }, { once: true });
    });
  }

  call(method, params = {}, timeoutMs = 5000) {
    if (this.closed) return Promise.reject(new Error('CDP session closed'));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pending.delete(id)) {
          reject(new Error(`CDP ${method} timeout`));
        }
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.ws.send(JSON.stringify({ id, method, params }));
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(err);
      }
    });
  }

  async evaluate(expression, awaitPromise = false, timeoutMs = 5000) {
    const res = await this.call('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise,
    }, timeoutMs);
    if (res && res.exceptionDetails) {
      const desc = res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'Evaluation error';
      throw new Error(desc);
    }
    return res?.result?.value;
  }

  close() {
    this.closed = true;
    try { this.ws.close(); } catch {}
  }
}
