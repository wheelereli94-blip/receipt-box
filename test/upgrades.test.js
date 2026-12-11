// Tests for the install, share, photo and backup-reminder upgrades. Run with: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  isLikelyHeic, photoOpenErrorMessage, safeFilePart, totalsShareText, receiptShareText,
  appShareUrl, PUBLIC_APP_URL, backupNudge, computeTotals,
} from '../js/logic.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

test('isLikelyHeic spots iPhone photos by type or name', () => {
  assert.equal(isLikelyHeic('IMG_0001.HEIC', ''), true);
  assert.equal(isLikelyHeic('photo.heif', ''), true);
  assert.equal(isLikelyHeic('x', 'image/heic'), true);
  assert.equal(isLikelyHeic('x', 'IMAGE/HEIF'), true);
  assert.equal(isLikelyHeic('receipt.jpg', 'image/jpeg'), false);
  assert.equal(isLikelyHeic(null, undefined), false);
});

test('photoOpenErrorMessage asks for a JPG or screenshot', () => {
  assert.match(photoOpenErrorMessage('IMG_1.HEIC', ''), /HEIC/);
  assert.match(photoOpenErrorMessage('IMG_1.HEIC', ''), /screenshot/);
  const other = photoOpenErrorMessage('a.webp', 'image/webp');
  assert.doesNotMatch(other, /HEIC/);
  assert.match(other, /JPG/);
});

test('safeFilePart keeps file names tidy', () => {
  assert.equal(safeFilePart("Joe's Hardware #12"), 'joe-s-hardware-12');
  assert.equal(safeFilePart('   '), 'file');
  assert.equal(safeFilePart('', 'store'), 'store');
  assert.equal(safeFilePart('../../etc'), 'etc');
  assert.ok(safeFilePart('a'.repeat(100)).length <= 40);
});

test('totalsShareText lists categories, miles and total', () => {
  const receipts = [
    { date: '2026-02-01', totalCents: 1250, category: 'Supplies' },
    { date: '2026-03-01', totalCents: 100000, category: 'Tools/equipment' },
    { date: '2025-03-01', totalCents: 999, category: 'Meals' },
  ];
  const trips = [{ date: '2026-02-02', miles: 10, rate: 0.725 }];
  const text = totalsShareText(computeTotals(receipts, trips, 2026), 2026);
  assert.match(text, /^Business expenses for 2026/);
  assert.match(text, /Supplies: \$12\.50 \(1\)/);
  assert.match(text, /Tools\/equipment: \$1,000\.00 \(1\)/);
  assert.doesNotMatch(text, /Meals/);
  assert.match(text, /Business miles: 10\.0 mi, deduction \$7\.25/);
  assert.match(text, /Total: \$1,019\.75/);
  assert.match(text, /Not tax advice/);
  assert.match(totalsShareText(null, 2024), /Total: \$0\.00/);
});

test('receiptShareText describes one receipt', () => {
  assert.equal(
    receiptShareText({ vendor: 'Home Depot', date: '2026-01-05', totalCents: 4599, category: 'supplies', notes: '' }),
    'Home Depot · 2026-01-05 · $45.99 · Supplies',
  );
  assert.equal(receiptShareText({}), 'Receipt · Other');
  assert.equal(
    receiptShareText({ vendor: 'Gas', totalCents: null, category: 'Car and truck', notes: 'Fill up  for job' }),
    'Gas · Car and truck\nFill up for job',
  );
});

test('appShareUrl shares the public folder, never localhost', () => {
  assert.equal(appShareUrl('https://wheelereli94-blip.github.io/receipt-box/'), PUBLIC_APP_URL);
  assert.equal(appShareUrl('https://wheelereli94-blip.github.io/receipt-box/index.html?x=1#totals'), PUBLIC_APP_URL);
  assert.equal(appShareUrl('https://example.org/apps/rb/'), 'https://example.org/apps/rb/');
  assert.equal(appShareUrl('http://localhost:8000/'), PUBLIC_APP_URL);
  assert.equal(appShareUrl('https://127.0.0.1/'), PUBLIC_APP_URL);
  assert.equal(appShareUrl('http://example.org/'), PUBLIC_APP_URL);
  assert.equal(appShareUrl('not a url'), PUBLIC_APP_URL);
});

test('backupNudge reminds only when it matters', () => {
  const now = new Date('2026-06-30T12:00:00Z');
  assert.equal(backupNudge({ lastBackup: null, itemCount: 4, now }), '');
  assert.match(backupNudge({ lastBackup: null, itemCount: 5, now }), /5 items/);
  assert.match(backupNudge({ lastBackup: 'garbage', itemCount: 9, now }), /9 items/);
  assert.equal(backupNudge({ lastBackup: '2026-06-10T12:00:00Z', itemCount: 50, now }), '');
  assert.match(backupNudge({ lastBackup: '2026-05-01T12:00:00Z', itemCount: 50, now }), /60 days ago/);
  assert.equal(backupNudge(), '');
});

test('manifest is valid and points at real icons', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  assert.equal(m.start_url, './');
  assert.equal(m.scope, './');
  assert.equal(m.display, 'standalone');
  assert.ok(m.name && m.short_name);
  assert.ok(m.theme_color && m.background_color);
  const sizes = m.icons.map((i) => i.sizes);
  assert.ok(sizes.includes('192x192') && sizes.includes('512x512'));
  for (const icon of m.icons) {
    assert.ok(!icon.src.startsWith('/'), `icon path should be relative: ${icon.src}`);
    assert.ok(existsSync(join(ROOT, icon.src)), `missing icon ${icon.src}`);
  }
});

test('service worker precaches real files with relative paths and skips Gemini', () => {
  const sw = read('sw.js');
  const list = sw.match(/const APP_SHELL = \[([\s\S]*?)\];/);
  assert.ok(list, 'APP_SHELL list not found');
  const paths = [...list[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.ok(paths.includes('./') && paths.includes('index.html'));
  for (const p of paths) {
    assert.ok(!p.startsWith('/') && !/^https?:/.test(p), `path should be relative: ${p}`);
    if (p !== './') assert.ok(existsSync(join(ROOT, p)), `missing precached file ${p}`);
  }
  // Every script and the stylesheet the page loads must be cached for offline use.
  for (const f of ['styles.css', 'js/app.js', 'js/db.js', 'js/gemini.js', 'js/image.js', 'js/logic.js', 'js/share.js']) {
    assert.ok(paths.includes(f), `${f} is not precached`);
  }
  assert.match(sw, /generativelanguage\.googleapis\.com/);
  assert.match(sw, /CACHE_VERSION = '/);
});

test('page has link previews, manifest and the BY5 credit', () => {
  const html = read('index.html');
  assert.match(html, /<link rel="manifest" href="manifest.webmanifest">/);
  assert.match(html, /property="og:type" content="website"/);
  assert.match(html, /property="og:title"/);
  assert.match(html, /property="og:description"/);
  assert.match(html, /property="og:image" content="https:\/\/wheelereli94-blip\.github\.io\/receipt-box\/og-image\.png"/);
  assert.match(html, /name="twitter:card" content="summary_large_image"/);
  assert.ok(existsSync(join(ROOT, 'og-image.png')));
  assert.match(html, /<a href="https:\/\/by5\.app\/\?utm_source=receipt-box[^"]*" target="_blank" rel="noopener">Made with BY5<\/a>/);
  assert.doesNotMatch(html, /PLACEHOLDER/);
  for (const m of html.matchAll(/<input[^>]*type="file"[^>]*accept="([^"]+)"/g)) {
    if (!m[1].includes('json')) assert.equal(m[1], 'image/*');
  }
  const app = read('js/app.js');
  assert.match(app, /register\('\.\/sw\.js'\)/);
});
