#!/usr/bin/env node
// Builds private/dev-game.html (the password-protected DEVELOPER version) from the production game file.
//   node scripts/build-dev-game.mjs path/to/game-1-3.html
// Re-run this every time you ship a new production game. It strips music and the big stage image
// (keeps the page small and fast), flags the page as the developer build, and adds the DEV toolbar.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const input = process.argv[2];
if (!input) { console.error('usage: node scripts/build-dev-game.mjs <game.html>'); process.exit(1); }
let html = fs.readFileSync(input, 'utf8');
const before = html.length;

// 1. music (base64 mp3 inside <script type="application/octet-stream">) — the audio code skips tracks that are missing
html = html.replace(/<script type="application\/octet-stream" id="ffMusic(?:Menu|Game)">[\s\S]*?<\/script>/g, '');
// 2. any huge embedded image -> 1x1 transparent gif
const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
html = html.replace(/data:image\/(?:png|jpe?g|webp);base64,[A-Za-z0-9+/=]{100000,}/g, PIXEL);
// 3. developer flag BEFORE any game script runs + title
if (!/<head[^>]*>/i.test(html)) throw new Error('no <head> found');
html = html.replace(/<head([^>]*)>/i, '<head$1><script>window.__BB_DEV__=true;</script>');
html = html.replace(/<title>[\s\S]*?<\/title>/i, '<title>DEV \u2014 Story Editor</title>');
// 4. DEV toolbar + auto-open the main editor on the next free floor
const toolbar = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'dev-toolbar.html'), 'utf8');
if (!html.includes('</body>')) throw new Error('no </body> found');
html = html.replace('</body>', toolbar + '</body>');

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'private', 'dev-game.html');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log(`dev build written: ${out}\n  ${(before / 1e6).toFixed(2)} MB -> ${(html.length / 1e6).toFixed(2)} MB`);
if (html.length > 4_000_000) console.warn('WARNING: over 4 MB — Vercel functions cap responses at 4.5 MB.');
