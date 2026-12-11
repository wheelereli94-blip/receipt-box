// The BY5 note after results takes its wording from config.by5CtaText (one place to change it).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CONFIG } from '../js/config.js';
import { applyBy5Cta } from '../js/cta.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
const decode = (s) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, "'").replace(/\s+/g, ' ').trim();

test('config holds the BY5 call-to-action wording', () => {
  assert.equal(typeof CONFIG.by5CtaText, 'string');
  assert.ok(CONFIG.by5CtaText.trim().length > 10);
});

test('applyBy5Cta puts config.by5CtaText on the element', () => {
  const el = { textContent: 'old words' };
  assert.equal(applyBy5Cta(el, CONFIG), CONFIG.by5CtaText);
  assert.equal(el.textContent, CONFIG.by5CtaText);
  const el2 = { textContent: 'kept' };
  assert.equal(applyBy5Cta(el2, { by5CtaText: '  ' }), '');
  assert.equal(el2.textContent, 'kept');
  assert.equal(applyBy5Cta(null, CONFIG), CONFIG.by5CtaText);
});

test('the rendered CTA uses config.by5CtaText', () => {
  const m = html.match(/id="by5-cta-text"[^>]*>([\s\S]*?)<\/(p|span)>/);
  assert.ok(m, 'index.html has an element with id="by5-cta-text"');
  assert.equal(decode(m[1]), CONFIG.by5CtaText, 'static fallback matches the config wording');
  assert.match(app, /import \{ applyBy5Cta \} from '\.\/cta\.js'/);
  assert.match(app, /applyBy5Cta\(.*by5-cta-text.*CONFIG\)/);
});

test('the page does not claim the tool is inside BY5 unless config says so', () => {
  if (/get this free in by5/i.test(CONFIG.by5CtaText)) return;
  assert.doesNotMatch(html, /get this free in by5/i);
  assert.doesNotMatch(app, /get this free in by5/i);
});
