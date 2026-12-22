// Receipt Box: UI wiring. Data stays in this browser (IndexedDB + localStorage).

import * as db from './db.js';
import { shrinkImage, blobToBase64, blobToDataUrl, dataUrlToBlob } from './image.js';
import { readReceipt } from './gemini.js';
import { reportMailto } from './report-link.js';
import { by5SignupLink } from './by5-link.js';
import { applyBy5Cta } from './cta.js';
import { shareNow, copyText } from './share.js';
import { CONFIG } from './config.js';
import { track, trackResult, trackShare, countBucket } from './track.js';
import { errorCategory } from './errors.js';
import { referralUrl } from './referral.js';
import { setupEmbed, postEmbedResult } from './embed.js';
import { keyOrFreeTries } from './freetries.js';
import { setupExtras, sendToWebhook, forgetExtras, trackKeySaved } from './extras.js';
import {
  DEFAULT_RATES, DEFAULT_MODEL, BACKUP_APP, BACKUP_VERSION,
  toCents, formatMoney, normalizeDate, yearOf, cleanText, cleanMiles, cleanRate,
  mileageDeductionCents, cleanRates, rateForDate, yearsPresent, computeTotals,
  receiptsCsv, mileageCsv, parseBackup, cleanModelId, todayLocal, normalizeCategory,
  totalsShareText, receiptShareText, appShareUrl, safeFilePart, backupNudge,
  allCategories, parseCustomCategories, addCustomCategory, renameCustomCategory, removeCustomCategory,
  relabelReceipts, SUGGESTED_CATEGORIES, combinedCsv, isDefaultCategory, cleanCustomCategories,
} from './logic.js';

const $ = (sel) => document.querySelector(sel);
const LS_KEY = 'rb.apiKey';
const LS_MODEL = 'rb.model';
const LS_RATES = 'rb.rates';
const SS_YEAR = 'rb.year';
const LS_LAST_BACKUP = 'rb.lastBackup';
const SS_NUDGE_LATER = 'rb.nudgeLater';
const LS_BY5_HIDDEN = 'rb.by5Hidden';
const LS_CATS = 'rb.categories';

const state = {
  receipts: [],
  trips: [],
  year: new Date().getFullYear(),
  thumbUrls: [],
};

// ---------- small helpers ----------

function lsGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } }
function lsDel(k) { try { localStorage.removeItem(k); } catch { /* ignore */ } }

function getKey() { return (lsGet(LS_KEY) || '').trim(); }
function getModel() { return cleanModelId(lsGet(LS_MODEL)) || DEFAULT_MODEL; }
// Your own categories. A missing or unreadable value means none, so older installs just keep working.
function getCats() { return parseCustomCategories(lsGet(LS_CATS)); }
const cat = (value) => normalizeCategory(value, getCats());

function getRates() {
  const raw = lsGet(LS_RATES);
  if (raw === null) return DEFAULT_RATES.slice();
  try { return cleanRates(JSON.parse(raw)); } catch { return DEFAULT_RATES.slice(); }
}

const money = (cents) => `$${formatMoney(cents)}`;

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

let toastTimer = null;
function toast(msg, ms = 4000) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}

function prettyDate(iso) {
  const d = normalizeDate(iso);
  if (!d) return 'No date';
  const [y, m, day] = d.split('-').map(Number);
  return new Date(y, m - 1, day).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function download(filename, text, type) {
  const blob = text instanceof Blob ? text : new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function sortByDateDesc(a, b) {
  return String(b.date || '').localeCompare(String(a.date || '')) || String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
}

// ---------- tabs ----------

const TABS = ['receipts', 'mileage', 'totals', 'settings'];

function showTab(name) {
  const tab = TABS.includes(name) ? name : 'receipts';
  for (const t of TABS) {
    $(`#tab-${t}`).hidden = t !== tab;
    const btn = document.querySelector(`.tab[data-tab="${t}"]`);
    if (t === tab) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  }
  if (tab === 'totals') renderTotals();
  if (tab === 'settings') renderSettings();
}

function goTab(name) {
  if (location.hash !== `#${name}`) location.hash = name;
  else showTab(name);
}

// ---------- year ----------

function renderYearSelect() {
  const sel = $('#year-select');
  const years = yearsPresent(state.receipts, state.trips, new Date().getFullYear());
  if (!years.includes(state.year)) years.push(state.year);
  years.sort((a, b) => b - a);
  sel.replaceChildren(...years.map((y) => el('option', { value: y, selected: y === state.year }, String(y))));
  for (const s of document.querySelectorAll('.year-label')) s.textContent = String(state.year);
}

function setYear(y) {
  state.year = Number(y) || new Date().getFullYear();
  try { sessionStorage.setItem(SS_YEAR, String(state.year)); } catch { /* ignore */ }
  renderAll();
}

// ---------- receipts list ----------

function renderReceipts() {
  for (const u of state.thumbUrls) URL.revokeObjectURL(u);
  state.thumbUrls = [];
  const list = $('#receipt-list');
  const rows = state.receipts.filter((r) => yearOf(r.date) === state.year).sort(sortByDateDesc);
  const undated = state.receipts.filter((r) => !yearOf(r.date));
  const all = rows.concat(undated);
  list.replaceChildren(...all.map((r) => {
    let thumb;
    if (r.image instanceof Blob) {
      const url = URL.createObjectURL(r.image);
      state.thumbUrls.push(url);
      thumb = el('img', { class: 'thumb', src: url, alt: '' });
    } else {
      thumb = el('span', { class: 'thumb none', 'aria-hidden': 'true' }, '$');
    }
    const btn = el('button', { type: 'button', class: 'item', 'data-id': r.id },
      thumb,
      el('span', { class: 'item-main' },
        el('span', { class: 'item-title' }, r.vendor || 'Receipt'),
        el('span', { class: 'item-sub' }, `${prettyDate(r.date)}, ${cat(r.category)}`)),
      el('span', { class: 'item-amt' }, money(r.totalCents)));
    btn.setAttribute('aria-label', `${r.vendor || 'Receipt'}, ${prettyDate(r.date)}, ${cat(r.category)}, ${money(r.totalCents)}. Edit`);
    return el('li', {}, btn);
  }));
  $('#receipts-empty').hidden = all.length > 0;
  const t = computeTotals(state.receipts, [], state.year, getCats());
  $('#receipts-summary').textContent = t.receiptCount
    ? `${t.receiptCount} receipt${t.receiptCount === 1 ? '' : 's'} in ${state.year}, ${money(t.receiptCents)}`
    : '';
  $('#key-hint').hidden = Boolean(getKey());
  renderBackupNudge();
}

// ---------- backup reminder ----------

function renderBackupNudge() {
  let later = false;
  try { later = sessionStorage.getItem(SS_NUDGE_LATER) === '1'; } catch { /* ignore */ }
  const msg = later ? '' : backupNudge({
    lastBackup: lsGet(LS_LAST_BACKUP),
    itemCount: state.receipts.length + state.trips.length,
  });
  $('#backup-nudge-text').textContent = msg;
  $('#backup-nudge').hidden = !msg;
}

// ---------- mileage list ----------

function renderTrips() {
  const list = $('#trip-list');
  const rows = state.trips.filter((t) => yearOf(t.date) === state.year).sort(sortByDateDesc);
  list.replaceChildren(...rows.map((t) => {
    const route = [t.from, t.to].filter(Boolean).join(' to ');
    const title = t.purpose || route || 'Trip';
    const sub = [prettyDate(t.date), `${(cleanMiles(t.miles) ?? 0).toFixed(1)} mi`, route && t.purpose ? route : '']
      .filter(Boolean).join(', ');
    const rateMissing = cleanRate(t.rate) === null;
    const btn = el('button', { type: 'button', class: 'item', 'data-id': t.id },
      el('span', { class: 'thumb none', 'aria-hidden': 'true' }, 'mi'),
      el('span', { class: 'item-main' },
        el('span', { class: 'item-title' }, title),
        el('span', { class: 'item-sub' }, rateMissing ? `${sub}, no rate yet` : sub)),
      el('span', { class: 'item-amt' }, money(mileageDeductionCents(t.miles, t.rate))));
    btn.setAttribute('aria-label', `${title}, ${sub}. Edit`);
    return el('li', {}, btn);
  }));
  $('#trips-empty').hidden = rows.length > 0;
  const tot = computeTotals([], state.trips, state.year);
  $('#mileage-summary').textContent = tot.tripCount
    ? `${tot.tripCount} trip${tot.tripCount === 1 ? '' : 's'} in ${state.year}, ${tot.miles.toFixed(1)} miles, ${money(tot.mileageCents)}`
    : '';
}

// ---------- totals ----------

function renderTotals() {
  const t = computeTotals(state.receipts, state.trips, state.year, getCats());
  $('#t-receipts').textContent = money(t.receiptCents);
  $('#t-mileage').textContent = money(t.mileageCents);
  $('#t-grand').textContent = money(t.grandCents);
  const rows = t.categories.map((c) => el('tr', {},
    el('td', {}, c.category), el('td', { class: 'num' }, String(c.count)), el('td', { class: 'num' }, money(c.cents))));
  rows.push(el('tr', {},
    el('td', {}, `Business miles (${t.miles.toFixed(1)} mi)`),
    el('td', { class: 'num' }, String(t.tripCount)),
    el('td', { class: 'num' }, money(t.mileageCents))));
  $('#totals-body').replaceChildren(...rows);
  $('#totals-foot').replaceChildren(el('tr', {},
    el('th', { scope: 'row' }, 'Total'), el('td', { class: 'num' }, String(t.receiptCount + t.tripCount)),
    el('td', { class: 'num' }, money(t.grandCents))));
  // Small BY5 note once there are totals to hand over. Never shown again after Hide.
  $('#by5-cta').hidden = !(t.receiptCount + t.tripCount) || lsGet(LS_BY5_HIDDEN) === '1';
}

function buildPrintArea() {
  const year = state.year;
  const t = computeTotals(state.receipts, state.trips, year, getCats());
  const receipts = state.receipts.filter((r) => yearOf(r.date) === year).sort((a, b) => sortByDateDesc(b, a));
  const trips = state.trips.filter((x) => yearOf(x.date) === year).sort((a, b) => sortByDateDesc(b, a));
  const area = $('#print-area');
  const catRows = t.categories.map((c) => el('tr', {},
    el('td', {}, c.category), el('td', { class: 'num' }, String(c.count)), el('td', { class: 'num' }, money(c.cents))));
  catRows.push(el('tr', {}, el('td', {}, `Business miles: ${t.miles.toFixed(1)} mi`),
    el('td', { class: 'num' }, String(t.tripCount)), el('td', { class: 'num' }, money(t.mileageCents))));
  area.replaceChildren(
    el('h1', {}, `Business expense summary: ${year}`),
    el('p', {}, `Made with Receipt Box on ${new Date().toLocaleDateString()}.`),
    el('table', { class: 'table' },
      el('thead', {}, el('tr', {}, el('th', {}, 'Category'), el('th', { class: 'num' }, 'Count'), el('th', { class: 'num' }, 'Amount'))),
      el('tbody', {}, ...catRows),
      el('tfoot', {}, el('tr', {}, el('th', {}, 'Total'), el('td', {}, ''), el('td', { class: 'num' }, money(t.grandCents))))),
    el('p', { class: 'note' }, `Receipts total ${money(t.receiptCents)} (sales tax included: ${money(t.taxCents)}). Mileage deduction ${money(t.mileageCents)}. Some categories, like meals, have limits; your tax professional will apply them.`),
    el('h2', {}, `Receipts (${receipts.length})`),
    receipts.length ? el('table', { class: 'table' },
      el('thead', {}, el('tr', {}, el('th', {}, 'Date'), el('th', {}, 'Vendor'), el('th', {}, 'Category'), el('th', {}, 'Notes'), el('th', { class: 'num' }, 'Tax'), el('th', { class: 'num' }, 'Total'))),
      el('tbody', {}, ...receipts.map((r) => el('tr', {},
        el('td', {}, r.date || ''), el('td', {}, r.vendor || ''), el('td', {}, cat(r.category)),
        el('td', {}, r.notes || ''), el('td', { class: 'num' }, r.taxCents === null || r.taxCents === undefined ? '' : money(r.taxCents)),
        el('td', { class: 'num' }, money(r.totalCents)))))) : el('p', {}, 'None.'),
    el('h2', {}, `Mileage log (${trips.length})`),
    trips.length ? el('table', { class: 'table' },
      el('thead', {}, el('tr', {}, el('th', {}, 'Date'), el('th', {}, 'From / to'), el('th', {}, 'Purpose'), el('th', { class: 'num' }, 'Miles'), el('th', { class: 'num' }, 'Rate'), el('th', { class: 'num' }, 'Deduction'))),
      el('tbody', {}, ...trips.map((x) => el('tr', {},
        el('td', {}, x.date || ''), el('td', {}, [x.from, x.to].filter(Boolean).join(' to ')), el('td', {}, x.purpose || ''),
        el('td', { class: 'num' }, (cleanMiles(x.miles) ?? 0).toFixed(1)),
        el('td', { class: 'num' }, cleanRate(x.rate) === null ? '' : `$${cleanRate(x.rate)}`),
        el('td', { class: 'num' }, money(mileageDeductionCents(x.miles, x.rate))))))) : el('p', {}, 'None.'),
    el('p', { class: 'note' }, el('strong', {}, 'Not tax advice. Check with a tax professional.')),
  );
}

// ---------- stats, webhook and embed after a save ----------
// Stats get only the kind and coarse counts. The visitor's own webhook (if they set one) gets the
// saved record they typed or checked, never the photo or key. The embed parent gets counts only.

function afterSave(kind, isNew, webhookResult, extra) {
  const count = kind === 'receipt' ? state.receipts.length : state.trips.length;
  trackResult({ kind, edit: !isNew, count: countBucket(count), ...extra });
  sendToWebhook(webhookResult);
  postEmbedResult({ kind, count: countBucket(count) });
}

// ---------- receipt editor ----------

const rd = { id: null, image: null, photoUrl: null, aiToken: 0, record: null };

function fillCategorySelect() {
  const sel = $('#r-category');
  const keep = sel.value;
  sel.replaceChildren(...allCategories(getCats()).map((c) => el('option', { value: c }, c)));
  if (keep) sel.value = cat(keep);
}

function setReceiptFields(f) {
  if (f.vendor !== undefined) $('#r-vendor').value = f.vendor || '';
  if (f.date !== undefined) $('#r-date').value = normalizeDate(f.date) || '';
  if (f.category !== undefined) $('#r-category').value = cat(f.category);
  if (f.totalCents !== undefined) $('#r-total').value = f.totalCents === null ? '' : formatMoney(f.totalCents).replace(/,/g, '');
  if (f.taxCents !== undefined) $('#r-tax').value = f.taxCents === null ? '' : formatMoney(f.taxCents).replace(/,/g, '');
  if (f.notes !== undefined) $('#r-notes').value = f.notes || '';
}

function openReceipt(record, newImage) {
  rd.id = record ? record.id : null;
  rd.record = record || null;
  rd.image = newImage || (record && record.image instanceof Blob ? record.image : null);
  rd.aiToken++;
  if (rd.photoUrl) URL.revokeObjectURL(rd.photoUrl);
  rd.photoUrl = rd.image ? URL.createObjectURL(rd.image) : null;
  $('#receipt-photo-wrap').hidden = !rd.photoUrl;
  if (rd.photoUrl) $('#receipt-photo').src = rd.photoUrl;
  else $('#receipt-photo').removeAttribute('src');
  $('#receipt-dialog-title').textContent = record ? 'Edit receipt' : 'New receipt';
  $('#receipt-delete').hidden = !record;
  $('#receipt-share').hidden = !record;
  $('#receipt-error').textContent = '';
  $('#ai-status').textContent = '';
  $('#ai-report-row').hidden = true;
  setReceiptFields(record || { vendor: '', date: todayLocal(), category: 'Other', totalCents: null, taxCents: null, notes: '' });
  const hasKey = Boolean(keyOrFreeTries(getKey()));
  $('#ai-row').hidden = !(rd.image && hasKey);
  if (rd.image && !hasKey && !record) {
    $('#ai-status').textContent = 'Add a free Gemini key in Settings to fill this in from the photo. For now, type the details.';
  }
  $('#receipt-dialog').showModal();
  // Never send a photo on its own: the privacy page promises it goes out only on this tap.
  if (newImage && hasKey) $('#ai-read').focus();
  else $('#r-vendor').focus();
}

async function runAi() {
  if (!rd.image) return;
  const token = ++rd.aiToken;
  const btn = $('#ai-read');
  const status = $('#ai-status');
  btn.disabled = true;
  status.textContent = 'Reading the receipt…';
  $('#ai-report-row').hidden = true;
  status.classList.remove('bad');
  try {
    const base64Jpeg = await blobToBase64(rd.image);
    const result = await readReceipt({ apiKey: keyOrFreeTries(getKey()), model: getModel(), base64Jpeg, categories: getCats() });
    if (token !== rd.aiToken || !$('#receipt-dialog').open) return;
    const fields = { category: result.category };
    if (result.vendor) fields.vendor = result.vendor;
    if (result.date) fields.date = result.date;
    if (result.totalCents !== null) fields.totalCents = result.totalCents;
    if (result.taxCents !== null) fields.taxCents = result.taxCents;
    if (result.notes) fields.notes = result.notes;
    setReceiptFields(fields);
    const missing = [];
    if (!result.date) missing.push('date');
    if (result.totalCents === null) missing.push('total');
    status.textContent = missing.length
      ? `Filled in what the AI could read. Please add the ${missing.join(' and ')}, then check every field.`
      : 'Filled in by AI. Please check every field before you save.';
    // Play AI content policy: let people flag a bad AI result. The email carries no receipt details or photo.
    $('#ai-report').href = reportMailto('Receipt Box');
    $('#ai-report-row').hidden = false;
    track('result_created', { kind: 'ai_read', success: true, complete: missing.length === 0 });
  } catch (e) {
    if (token !== rd.aiToken) return;
    track('result_failed', { kind: 'ai_read', error: errorCategory(e) });
    status.textContent = e && e.message ? e.message : 'Could not read the receipt. Type the details instead.';
    status.classList.add('bad');
  } finally {
    if (token === rd.aiToken) btn.disabled = false;
  }
}

function closeDialog(d) {
  if (d.open) d.close();
}

async function saveReceipt(ev) {
  ev.preventDefault();
  const err = $('#receipt-error');
  err.textContent = '';
  const date = normalizeDate($('#r-date').value);
  const totalCents = toCents($('#r-total').value);
  const taxRaw = $('#r-tax').value.trim();
  const taxCents = taxRaw === '' ? null : toCents(taxRaw);
  if (!date) { err.textContent = 'Please enter the date.'; $('#r-date').focus(); return; }
  if (totalCents === null) { err.textContent = 'Please enter the total as a number, like 24.99.'; $('#r-total').focus(); return; }
  if (taxRaw !== '' && taxCents === null) { err.textContent = 'Tax must be a number, like 1.50, or left blank.'; $('#r-tax').focus(); return; }
  if (taxCents !== null && taxCents > totalCents) { err.textContent = 'Tax cannot be more than the total.'; $('#r-tax').focus(); return; }
  const now = new Date().toISOString();
  const rec = {
    id: rd.id || db.newId(),
    createdAt: rd.record ? rd.record.createdAt : now,
    updatedAt: now,
    vendor: cleanText($('#r-vendor').value, 120),
    date,
    totalCents,
    taxCents,
    category: cat($('#r-category').value),
    notes: cleanText($('#r-notes').value, 300),
    image: rd.image || null,
  };
  try {
    await db.put('receipts', rec);
  } catch (e) {
    err.textContent = e.message || 'Could not save.';
    return;
  }
  const i = state.receipts.findIndex((r) => r.id === rec.id);
  const isNew = i < 0;
  if (i >= 0) state.receipts[i] = rec; else state.receipts.push(rec);
  rd.aiToken++;
  afterSave('receipt', isNew, {
    type: 'receipt',
    receipt: {
      id: rec.id, date: rec.date, vendor: rec.vendor, category: rec.category, total: formatMoney(rec.totalCents).replace(/,/g, ''),
      tax: rec.taxCents === null ? null : formatMoney(rec.taxCents).replace(/,/g, ''), notes: rec.notes, has_photo: Boolean(rec.image),
    },
  }, { has_photo: Boolean(rec.image) });
  closeDialog($('#receipt-dialog'));
  db.askPersist();
  if (yearOf(date) !== state.year) {
    toast(`Saved. Showing ${yearOf(date)}, the year of that receipt.`);
    setYear(yearOf(date));
  } else {
    toast('Receipt saved.');
    renderAll();
  }
}

async function deleteReceipt() {
  if (!rd.id) return;
  if (!confirm('Delete this receipt and its photo?')) return;
  try { await db.remove('receipts', rd.id); } catch (e) { $('#receipt-error').textContent = e.message; return; }
  state.receipts = state.receipts.filter((r) => r.id !== rd.id);
  rd.aiToken++;
  closeDialog($('#receipt-dialog'));
  toast('Receipt deleted.');
  renderAll();
}

async function onPhotoPicked(ev) {
  const input = ev.target;
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  if (file.type && !file.type.startsWith('image/')) { toast('That file is not a picture.'); return; }
  toast('Getting the photo ready…');
  try {
    const blob = await shrinkImage(file);
    $('#toast').hidden = true;
    openReceipt(null, blob);
  } catch (e) {
    toast(e.message || 'Could not open that photo.', 9000);
  }
}

// ---------- trip editor ----------

const td = { id: null, record: null, rateTouched: false };

function updateTripPreview() {
  let miles = cleanMiles($('#t-miles').value);
  if (miles !== null && $('#t-round').checked) miles = cleanMiles(miles * 2);
  const rate = cleanRate($('#t-rate').value);
  $('#t-deduction').textContent = formatMoney(mileageDeductionCents(miles, rate));
}

function updateRateNote() {
  const date = normalizeDate($('#t-date').value);
  const suggested = date ? rateForDate(getRates(), date) : null;
  if (!td.rateTouched && !td.record) {
    $('#t-rate').value = suggested === null ? '' : String(suggested);
  }
  const note = $('#t-rate-note');
  if (!date) note.textContent = '';
  else if (suggested === null) note.textContent = `No saved rate for ${date.slice(0, 4)}. Enter the current IRS rate (see irs.gov), or add it in Settings.`;
  else note.textContent = `Saved rate for this date: $${suggested} per mile.`;
  updateTripPreview();
}

function openTrip(record) {
  td.id = record ? record.id : null;
  td.record = record || null;
  td.rateTouched = false;
  $('#trip-dialog-title').textContent = record ? 'Edit trip' : 'New trip';
  $('#trip-delete').hidden = !record;
  $('#trip-error').textContent = '';
  $('#t-round').checked = false;
  $('#t-date').value = record ? record.date : todayLocal();
  $('#t-from').value = record ? record.from : '';
  $('#t-to').value = record ? record.to : '';
  $('#t-purpose').value = record ? record.purpose : '';
  $('#t-miles').value = record ? String(record.miles) : '';
  $('#t-rate').value = record && record.rate !== null ? String(record.rate) : '';
  updateRateNote();
  $('#trip-dialog').showModal();
  $('#t-date').focus();
}

async function saveTrip(ev) {
  ev.preventDefault();
  const err = $('#trip-error');
  err.textContent = '';
  const date = normalizeDate($('#t-date').value);
  let miles = cleanMiles($('#t-miles').value);
  const rateRaw = $('#t-rate').value.trim();
  const rate = rateRaw === '' ? null : cleanRate(rateRaw);
  if (!date) { err.textContent = 'Please enter the date.'; $('#t-date').focus(); return; }
  if (miles === null || miles <= 0) { err.textContent = 'Please enter the miles as a number, like 12.5.'; $('#t-miles').focus(); return; }
  if (rateRaw !== '' && rate === null) { err.textContent = 'The rate must be dollars per mile, like 0.725.'; $('#t-rate').focus(); return; }
  if ($('#t-round').checked) miles = cleanMiles(miles * 2);
  const now = new Date().toISOString();
  const trip = {
    id: td.id || db.newId(),
    createdAt: td.record ? td.record.createdAt : now,
    updatedAt: now,
    date,
    from: cleanText($('#t-from').value, 120),
    to: cleanText($('#t-to').value, 120),
    purpose: cleanText($('#t-purpose').value, 200),
    miles,
    rate,
  };
  try { await db.put('trips', trip); } catch (e) { err.textContent = e.message || 'Could not save.'; return; }
  const i = state.trips.findIndex((t) => t.id === trip.id);
  const isNew = i < 0;
  if (i >= 0) state.trips[i] = trip; else state.trips.push(trip);
  afterSave('trip', isNew, {
    type: 'trip',
    trip: {
      id: trip.id, date: trip.date, from: trip.from, to: trip.to, purpose: trip.purpose, miles: trip.miles, rate: trip.rate,
      deduction: formatMoney(mileageDeductionCents(trip.miles, trip.rate)).replace(/,/g, ''),
    },
  }, {});
  closeDialog($('#trip-dialog'));
  db.askPersist();
  const msg = rate === null ? 'Trip saved. Add a rate to count the deduction.' : 'Trip saved.';
  if (yearOf(date) !== state.year) { toast(`${msg} Showing ${yearOf(date)}.`); setYear(yearOf(date)); } else { toast(msg); renderAll(); }
}

async function deleteTrip() {
  if (!td.id) return;
  if (!confirm('Delete this trip?')) return;
  try { await db.remove('trips', td.id); } catch (e) { $('#trip-error').textContent = e.message; return; }
  state.trips = state.trips.filter((t) => t.id !== td.id);
  closeDialog($('#trip-dialog'));
  toast('Trip deleted.');
  renderAll();
}

// ---------- settings ----------

function rateRow(r) {
  const idx = Math.random().toString(36).slice(2, 8);
  return el('tr', {},
    el('td', {}, el('label', { class: 'sr-only', for: `rs-${idx}` }, 'Starts on'),
      el('input', { id: `rs-${idx}`, type: 'date', class: 'rate-start', value: r.start || '' })),
    el('td', {}, el('label', { class: 'sr-only', for: `rr-${idx}` }, 'Dollars per mile'),
      el('input', { id: `rr-${idx}`, type: 'text', inputmode: 'decimal', class: 'rate-val', value: r.rate ?? '', placeholder: 'enter the current IRS rate' })),
    el('td', {}, el('button', { type: 'button', class: 'btn small remove-rate', 'aria-label': 'Remove this rate' }, 'Remove')));
}

function renderRates(list) {
  const rows = list.length ? list : [{ start: '', rate: '' }];
  $('#rates-body').replaceChildren(...rows.map(rateRow));
}

function renderSettings() {
  renderCats();
  $('#api-key').value = getKey();
  $('#model-id').value = getModel();
  renderRates(getRates());
}

function saveKey(ev) {
  ev.preventDefault();
  const key = $('#api-key').value.trim();
  const modelRaw = $('#model-id').value.trim();
  const model = modelRaw === '' ? DEFAULT_MODEL : cleanModelId(modelRaw);
  if (!model) { toast('Model names use only letters, numbers, dots and dashes.'); $('#model-id').focus(); return; }
  if (key && /\s/.test(key)) { toast('The key should not contain spaces.'); return; }
  const ok = (key ? lsSet(LS_KEY, key) : (lsDel(LS_KEY), true)) && lsSet(LS_MODEL, model);
  toast(ok ? (key ? 'Key saved in this browser.' : 'Saved. No key set.') : 'This browser would not save settings (private mode?).');
  if (ok && key) trackKeySaved();
  renderReceipts();
}

function removeKey() {
  lsDel(LS_KEY);
  $('#api-key').value = '';
  toast('Key removed from this browser.');
  renderReceipts();
}

function readRatesForm() {
  const rows = [...document.querySelectorAll('#rates-body tr')];
  const out = [];
  let bad = false;
  for (const tr of rows) {
    const start = tr.querySelector('.rate-start').value;
    const val = tr.querySelector('.rate-val').value;
    if (!start && !val.trim()) continue;
    const s = normalizeDate(start);
    const r = cleanRate(val);
    if (!s || r === null) { bad = true; continue; }
    out.push({ start: s, rate: r });
  }
  return { list: cleanRates(out), bad };
}

function saveRates(ev) {
  ev.preventDefault();
  const { list, bad } = readRatesForm();
  if (bad) { toast('Each rate needs a start date and a number like 0.725.'); return; }
  lsSet(LS_RATES, JSON.stringify(list));
  renderRates(list);
  toast('Rates saved.');
}

async function makeBackup() {
  toast('Making the backup…');
  try {
    const receipts = await Promise.all(state.receipts.map(async (r) => ({
      ...r,
      image: r.image instanceof Blob ? await blobToDataUrl(r.image) : null,
    })));
    const data = {
      app: BACKUP_APP,
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      settings: { rates: getRates(), model: getModel(), categories: getCats() },
      receipts,
      trips: state.trips,
    };
    download(`receipt-box-backup-${todayLocal()}.json`, JSON.stringify(data), 'application/json');
    lsSet(LS_LAST_BACKUP, new Date().toISOString());
    renderBackupNudge();
    toast('Backup downloaded. Keep it somewhere safe.');
  } catch (e) {
    toast(e.message || 'Could not make the backup.');
  }
}

async function restoreBackup(ev) {
  const input = ev.target;
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  let parsed;
  try {
    parsed = parseBackup(JSON.parse(await file.text()));
  } catch (e) {
    toast(e instanceof SyntaxError ? 'That file is not a readable backup.' : (e.message || 'Could not read that file.'));
    return;
  }
  const msg = `Restore ${parsed.receipts.length} receipt(s) and ${parsed.trips.length} trip(s)? This replaces everything in Receipt Box on this device now.`;
  if (!confirm(msg)) return;
  try {
    const receipts = parsed.receipts.map((r) => ({ ...r, id: r.id || db.newId(), image: r.image ? dataUrlToBlob(r.image) : null }));
    const trips = parsed.trips.map((t) => ({ ...t, id: t.id || db.newId() }));
    await db.replaceAll(receipts, trips);
    if (parsed.settings.rates) lsSet(LS_RATES, JSON.stringify(parsed.settings.rates));
    if (parsed.settings.model) lsSet(LS_MODEL, parsed.settings.model);
    // Keep categories you already have and add any from the backup.
    const merged = cleanCustomCategories([...getCats(), ...(parsed.settings.categories || [])]);
    if (merged.length) lsSet(LS_CATS, JSON.stringify(merged));
    fillCategorySelect();
    await loadData();
    renderSettings();
    toast('Backup restored.');
  } catch (e) {
    toast(e.message || 'Could not restore that backup.');
  }
}

async function deleteAll() {
  if (!confirm('Delete ALL receipts, photos, trips, rates and your saved key from this browser? This cannot be undone.')) return;
  if (!confirm('Are you sure? Tip: download a backup first if you might want this later.')) return;
  try {
    await db.destroy();
  } catch (e) {
    toast(e.message || 'Could not delete everything. Try closing other tabs.');
    return;
  }
  for (const k of [LS_KEY, LS_MODEL, LS_RATES, LS_LAST_BACKUP, LS_BY5_HIDDEN, LS_CATS]) lsDel(k);
  forgetExtras();
  try { sessionStorage.removeItem(SS_YEAR); } catch { /* ignore */ }
  state.receipts = [];
  state.trips = [];
  state.year = new Date().getFullYear();
  fillCategorySelect();
  renderAll();
  renderSettings();
  toast('All your data was deleted from this browser.');
}

// ---------- your categories ----------

function catsMsg(text) { $('#cats-msg').textContent = text; }

function renderCats() {
  const mine = getCats();
  $('#cats-list').replaceChildren(...mine.map((c) => el('li', {},
    el('span', {}, c),
    el('button', { type: 'button', class: 'btn small', 'data-cat-rename': c, 'aria-label': `Rename ${c}` }, 'Rename'),
    el('button', { type: 'button', class: 'btn small danger', 'data-cat-delete': c, 'aria-label': `Delete ${c}` }, 'Delete'))));
  $('#cats-empty').hidden = mine.length > 0;
  const lower = new Set(mine.map((c) => c.toLowerCase()));
  const ideas = SUGGESTED_CATEGORIES.filter((c) => !lower.has(c.toLowerCase()) && !isDefaultCategory(c));
  $('#cats-suggest').replaceChildren(...ideas.map((c) => el('button', { type: 'button', class: 'btn small chip', 'data-cat-add': c }, `+ ${c}`)));
  $('#cats-suggest').closest('p').hidden = ideas.length === 0;
}

function saveCats(list) {
  if (!lsSet(LS_CATS, JSON.stringify(list))) { catsMsg('This browser would not save settings (private mode?).'); return false; }
  fillCategorySelect();
  renderCats();
  return true;
}

async function relabel(from, to) {
  const changed = relabelReceipts(state.receipts, from, to).map((r) => ({ ...r, updatedAt: new Date().toISOString() }));
  for (const r of changed) {
    await db.put('receipts', r);
    const i = state.receipts.findIndex((x) => x.id === r.id);
    if (i >= 0) state.receipts[i] = r;
  }
  return changed.length;
}

function addCat(name) {
  const out = addCustomCategory(getCats(), name);
  if (out.error) { catsMsg(out.error); return; }
  if (!saveCats(out.list)) return;
  $('#cat-name').value = '';
  catsMsg(`Added "${out.name}".`);
  track('feature_used', { feature: 'category_added', count: countBucket(out.list.length) });
}

async function renameCat(name) {
  const to = prompt(`New name for "${name}"`, name);
  if (to === null) return;
  const out = renameCustomCategory(getCats(), name, to);
  if (out.error) { catsMsg(out.error); return; }
  if (out.name === out.from) return;
  if (!saveCats(out.list)) return;
  try {
    const n = await relabel(out.from, out.name);
    catsMsg(`Renamed to "${out.name}"${n ? ` and updated ${n} receipt${n === 1 ? '' : 's'}` : ''}.`);
    track('feature_used', { feature: 'category_renamed', moved: countBucket(n) });
  } catch (e) {
    catsMsg(e.message || 'Renamed, but some receipts could not be updated.');
  }
  renderAll();
}

async function deleteCat(name) {
  const using = relabelReceipts(state.receipts, name, 'Other').length;
  const ask = using
    ? `Delete "${name}"? ${using} receipt${using === 1 ? '' : 's'} will move to "Other".`
    : `Delete "${name}"?`;
  if (!confirm(ask)) return;
  if (!saveCats(removeCustomCategory(getCats(), name))) return;
  try {
    const n = await relabel(name, 'Other');
    catsMsg(`Deleted "${name}".${n ? ` ${n} receipt${n === 1 ? '' : 's'} moved to "Other".` : ''}`);
    track('feature_used', { feature: 'category_deleted', moved: countBucket(n) });
  } catch (e) {
    catsMsg(e.message || 'Deleted, but some receipts could not be updated.');
  }
  renderAll();
}

// ---------- exports ----------

function exportReceiptsCsv(ev) {
  if (ev) trackShare('downloaded', { what: 'receipts_csv' });
  const rows = state.receipts.map((r) => ({ ...r, hasImage: r.image instanceof Blob }));
  download(`receipts-${state.year}.csv`, '﻿' + receiptsCsv(rows, state.year, getCats()), 'text/csv;charset=utf-8');
}

function exportAllCsv() {
  trackShare('downloaded', { what: 'all_csv' });
  download(`receipts-and-mileage-${state.year}.csv`, '﻿' + combinedCsv(state.receipts, state.trips, state.year, getCats()), 'text/csv;charset=utf-8');
}

function exportMileageCsv() {
  trackShare('downloaded', { what: 'mileage_csv' });
  download(`mileage-${state.year}.csv`, '﻿' + mileageCsv(state.trips, state.year), 'text/csv;charset=utf-8');
}

// ---------- sharing ----------
// Everything is built synchronously so navigator.share() runs inside the tap.

function csvFile(name, text) {
  return new File(['\uFEFF' + text], name, { type: 'text/csv' });
}

function shareTotals() {
  const year = state.year;
  const text = totalsShareText(computeTotals(state.receipts, state.trips, year, getCats()), year);
  const rows = state.receipts.map((r) => ({ ...r, hasImage: r.image instanceof Blob }));
  const files = [
    csvFile(`receipts-${year}.csv`, receiptsCsv(rows, year, getCats())),
    csvFile(`mileage-${year}.csv`, mileageCsv(state.trips, year)),
  ];
  shareNow({
    title: `Business expenses ${year}`,
    text,
    files,
    onFallback: async () => {
      if (await copyText(text)) {
        toast('Summary copied. Paste it into a text or email. Use the Download buttons for the spreadsheets.', 7000);
        return 'copied';
      }
      exportReceiptsCsv();
      toast('Sharing is not available here, so the receipts CSV was downloaded instead.', 7000);
      return 'downloaded';
    },
  }).then((outcome) => trackShare(outcome, { what: 'totals' }));
}

function currentReceiptForShare() {
  return {
    vendor: $('#r-vendor').value,
    date: $('#r-date').value,
    totalCents: toCents($('#r-total').value),
    category: $('#r-category').value,
    notes: $('#r-notes').value,
  };
}

function shareReceipt() {
  const r = currentReceiptForShare();
  const text = receiptShareText(r, getCats());
  const name = `receipt-${normalizeDate(r.date) || 'undated'}-${safeFilePart(r.vendor, 'store')}.jpg`;
  const files = rd.image ? [new File([rd.image], name, { type: 'image/jpeg' })] : [];
  shareNow({
    title: 'Receipt',
    text,
    files,
    onFallback: async () => {
      if (rd.image) {
        download(name, rd.image);
        toast('Sharing is not available here, so the photo was downloaded instead.', 6000);
        return 'downloaded';
      }
      const ok = await copyText(text);
      toast(ok ? 'Receipt details copied.' : 'Sharing is not available in this browser.');
      return ok ? 'copied' : 'failed';
    },
  }).then((outcome) => trackShare(outcome, { what: 'receipt' }));
}

function shareApp() {
  const url = referralUrl(appShareUrl(location.href), CONFIG.app);
  const text = 'Receipt Box: a free receipt and mileage tracker for 1099 workers. No account, and your data stays on your phone.';
  shareNow({
    title: 'Receipt Box',
    text,
    url,
    onFallback: async () => {
      const ok = await copyText(`${text} ${url}`);
      toast(ok ? 'Link copied. Paste it to a friend.' : `Share this link: ${url}`, 7000);
      return ok ? 'copied' : 'failed';
    },
  }).then((outcome) => trackShare(outcome, { what: 'app_link' }));
}

// ---------- install to home screen ----------

let installEvent = null;

function isStandalone() {
  return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
}

function setupInstall() {
  if (isStandalone()) { $('#install-box').hidden = true; return; }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installEvent = e;
    $('#install-btn').hidden = false;
  });
  window.addEventListener('appinstalled', () => {
    installEvent = null;
    $('#install-box').hidden = true;
    toast('Installed. Open Receipt Box from your home screen.');
  });
  $('#install-btn').addEventListener('click', async () => {
    if (!installEvent) return;
    const ev = installEvent;
    installEvent = null;
    $('#install-btn').hidden = true;
    try { await ev.prompt(); } catch { /* ignore */ }
  });
}

// ---------- offline support ----------

function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) toast('Receipt Box was updated. Reload to use the newest version.', 8000);
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => { /* app still works without it */ });
  });
}

// ---------- boot ----------

function renderAll() {
  renderYearSelect();
  renderReceipts();
  renderTrips();
  if (!$('#tab-totals').hidden) renderTotals();
}

async function loadData() {
  const [receipts, trips] = await Promise.all([db.getAll('receipts'), db.getAll('trips')]);
  state.receipts = receipts;
  state.trips = trips;
  renderAll();
}

function wire() {
  for (const b of document.querySelectorAll('.tab')) b.addEventListener('click', () => goTab(b.dataset.tab));
  document.addEventListener('click', (e) => {
    const link = e.target.closest('[data-goto]');
    if (link) { e.preventDefault(); goTab(link.dataset.goto); }
  });
  window.addEventListener('hashchange', () => showTab(location.hash.slice(1)));
  $('#year-select').addEventListener('change', (e) => setYear(e.target.value));

  $('#snap-input').addEventListener('change', onPhotoPicked);
  $('#pick-input').addEventListener('change', onPhotoPicked);
  $('#manual-btn').addEventListener('click', () => openReceipt(null, null));
  $('#receipt-list').addEventListener('click', (e) => {
    const b = e.target.closest('.item');
    if (!b) return;
    const rec = state.receipts.find((r) => r.id === b.dataset.id);
    if (rec) openReceipt(rec, null);
  });
  $('#receipt-form').addEventListener('submit', saveReceipt);
  $('#receipt-delete').addEventListener('click', deleteReceipt);
  $('#ai-read').addEventListener('click', runAi);

  $('#add-trip-btn').addEventListener('click', () => openTrip(null));
  $('#trip-list').addEventListener('click', (e) => {
    const b = e.target.closest('.item');
    if (!b) return;
    const t = state.trips.find((x) => x.id === b.dataset.id);
    if (t) openTrip(t);
  });
  $('#trip-form').addEventListener('submit', saveTrip);
  $('#trip-delete').addEventListener('click', deleteTrip);
  $('#t-date').addEventListener('change', updateRateNote);
  $('#t-rate').addEventListener('input', () => { td.rateTouched = true; updateTripPreview(); });
  $('#t-miles').addEventListener('input', updateTripPreview);
  $('#t-round').addEventListener('change', updateTripPreview);

  for (const d of document.querySelectorAll('dialog')) {
    d.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) closeDialog(d);
    });
    d.addEventListener('close', () => { if (d.id === 'receipt-dialog') rd.aiToken++; });
  }

  $('#csv-receipts').addEventListener('click', exportReceiptsCsv);
  $('#csv-mileage').addEventListener('click', exportMileageCsv);
  $('#csv-all').addEventListener('click', exportAllCsv);
  $('#cats-form').addEventListener('submit', (e) => { e.preventDefault(); addCat($('#cat-name').value); });
  $('#cats-form').addEventListener('click', (e) => {
    const add = e.target.closest('[data-cat-add]');
    const ren = e.target.closest('[data-cat-rename]');
    const del = e.target.closest('[data-cat-delete]');
    if (add) addCat(add.dataset.catAdd);
    else if (ren) renameCat(ren.dataset.catRename);
    else if (del) deleteCat(del.dataset.catDelete);
  });
  $('#print-btn').addEventListener('click', () => { buildPrintArea(); window.print(); });
  $('#share-totals').addEventListener('click', shareTotals);
  $('#receipt-share').addEventListener('click', shareReceipt);
  $('#share-app').addEventListener('click', shareApp);
  $('#nudge-backup-btn').addEventListener('click', makeBackup);
  $('#by5-cta-link').href = by5SignupLink('receipt-box', 'result');
  applyBy5Cta($('#by5-cta-text'), CONFIG);
  $('#by5-cta-close').addEventListener('click', () => {
    lsSet(LS_BY5_HIDDEN, '1');
    $('#by5-cta').hidden = true;
  });
  $('#nudge-later-btn').addEventListener('click', () => {
    try { sessionStorage.setItem(SS_NUDGE_LATER, '1'); } catch { /* ignore */ }
    $('#backup-nudge').hidden = true;
  });
  window.addEventListener('beforeprint', buildPrintArea);

  $('#key-form').addEventListener('submit', saveKey);
  $('#remove-key').addEventListener('click', removeKey);
  $('#toggle-key').addEventListener('click', (e) => {
    const input = $('#api-key');
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    e.currentTarget.textContent = show ? 'Hide' : 'Show';
    e.currentTarget.setAttribute('aria-pressed', String(show));
  });
  $('#rates-form').addEventListener('submit', saveRates);
  $('#add-rate').addEventListener('click', () => $('#rates-body').append(rateRow({ start: '', rate: '' })));
  $('#reset-rates').addEventListener('click', () => renderRates(DEFAULT_RATES.slice()));
  $('#rates-body').addEventListener('click', (e) => {
    const b = e.target.closest('.remove-rate');
    if (b) b.closest('tr').remove();
  });
  $('#backup-btn').addEventListener('click', makeBackup);
  $('#restore-input').addEventListener('change', restoreBackup);
  $('#delete-all').addEventListener('click', deleteAll);
}

async function boot() {
  fillCategorySelect();
  try {
    const saved = Number(sessionStorage.getItem(SS_YEAR));
    if (saved >= 1900 && saved <= 2200) state.year = saved;
  } catch { /* ignore */ }
  wire();
  setupExtras({
    hasKey: () => Boolean(getKey()),
    openSettings: () => goTab('settings'),
    saveKey: (key) => { $('#api-key').value = key; $('#key-form').requestSubmit(); },
  });
  setupEmbed({ app: CONFIG.app, onLoaded: () => track('embed_loaded') });
  setupInstall();
  registerServiceWorker();
  showTab(location.hash.slice(1));
  try {
    await loadData();
  } catch (e) {
    const box = $('#boot-error');
    box.textContent = e.message || 'Could not open saved data in this browser.';
    box.hidden = false;
    renderAll();
  }
}

boot();
