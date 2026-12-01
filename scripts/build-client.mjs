#!/usr/bin/env node
/**
 * Concatenates modular client/*.js into dist/client-bundle.js inside a clean IIFE
 * and validates the generated JS syntax with `node --check`.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const ORDER = [
  'client/core.js',
  'client/glass-layer.js',
  'client/wallpaper-layer.js',
  'client/extensions.js',
  'client/rope-dock.js',
  'client/settings-ui.js',
];

const parts = ORDER.map((rel) => {
  const full = path.join(ROOT, rel);
  const src = fs.readFileSync(full, 'utf8');
  return `// ── ${rel} ──\n${src.trim()}\n`;
});

const outDir = path.join(ROOT, 'dist');
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, 'client-bundle.js');
const bundle = `(() => {\n'use strict';\n${parts.join('\n')}\n})();\n`;
fs.writeFileSync(outFile, bundle, 'utf8');

execFileSync(process.execPath, ['--check', outFile], { stdio: 'inherit' });
console.log(`[build-client] Built ${outFile} (${Buffer.byteLength(bundle)} bytes)`);
