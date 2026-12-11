// Pure logic for Receipt Box. No DOM, no browser APIs, so it can be tested
// with plain `node --test`. Money is kept as whole cents to avoid rounding drift.

export const CATEGORIES = [
  'Supplies',
  'Car and truck',
  'Meals',
  'Office',
  'Tools/equipment',
  'Phone/internet',
  'Insurance',
  'Advertising',
  'Travel',
  'Rent or lease',
  'Repairs',
  'Contract labor',
  'Licenses and fees',
  'Other',
];

// Words people (or the model) might use, mapped to our categories.
const CATEGORY_ALIASES = {
  supply: 'Supplies', supplies: 'Supplies', materials: 'Supplies',
  car: 'Car and truck', truck: 'Car and truck', vehicle: 'Car and truck',
  fuel: 'Car and truck', gas: 'Car and truck', gasoline: 'Car and truck',
  parking: 'Car and truck', tolls: 'Car and truck', 'car and truck expenses': 'Car and truck',
  meal: 'Meals', meals: 'Meals', food: 'Meals', restaurant: 'Meals', 'meals and entertainment': 'Meals',
  office: 'Office', 'office expense': 'Office', 'office supplies': 'Office',
  tools: 'Tools/equipment', tool: 'Tools/equipment', equipment: 'Tools/equipment',
  'tools and equipment': 'Tools/equipment',
  phone: 'Phone/internet', internet: 'Phone/internet', utilities: 'Phone/internet',
  'phone and internet': 'Phone/internet',
  insurance: 'Insurance',
  advertising: 'Advertising', marketing: 'Advertising', ads: 'Advertising',
  travel: 'Travel', lodging: 'Travel', hotel: 'Travel', airfare: 'Travel',
  rent: 'Rent or lease', lease: 'Rent or lease', 'rent or lease': 'Rent or lease',
  repair: 'Repairs', repairs: 'Repairs', maintenance: 'Repairs', 'repairs and maintenance': 'Repairs',
  'contract labor': 'Contract labor', labor: 'Contract labor', subcontractor: 'Contract labor',
  license: 'Licenses and fees', licenses: 'Licenses and fees', fees: 'Licenses and fees',
  'taxes and licenses': 'Licenses and fees',
};

export const MILEAGE_LABEL = 'Business miles';

// ---------- your own categories ----------
// People can add their own expense categories on top of the defaults above (the defaults
// always stay). They live in localStorage as a JSON list of names and travel in backups.
// Ideas for the suggested extras came from TaxHacker's default category list (MIT, see CREDITS.md).

export const MAX_CUSTOM_CATEGORIES = 30;
export const CATEGORY_NAME_MAX = 40;
export const SUGGESTED_CATEGORIES = [
  'Software and subscriptions',
  'Education and training',
  'Gifts and donations',
  'Bank and card fees',
  'Utilities',
];

/** Tidy a category name: one line, no control characters, at most 40 characters. */
export function cleanCategoryName(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, CATEGORY_NAME_MAX).trim();
}

/** True when the name matches one of the built-in categories (any letter case). */
export function isDefaultCategory(name) {
  const s = cleanCategoryName(name).toLowerCase();
  return Boolean(s) && CATEGORIES.some((c) => c.toLowerCase() === s);
}

/** Clean a stored list of custom names: drop junk, duplicates and clashes with defaults, cap at 30. */
export function cleanCustomCategories(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    const name = cleanCategoryName(raw);
    const low = name.toLowerCase();
    if (!name || seen.has(low) || isDefaultCategory(name)) continue;
    seen.add(low);
    out.push(name);
    if (out.length >= MAX_CUSTOM_CATEGORIES) break;
  }
  return out;
}

/** Read the saved list (a JSON string or null). Anything unreadable becomes an empty list. */
export function parseCustomCategories(raw) {
  if (raw === null || raw === undefined || raw === '') return [];
  try { return cleanCustomCategories(JSON.parse(raw)); } catch { return []; }
}

/** Every category in picker order: defaults, then yours, with "Other" last. */
export function allCategories(custom = []) {
  return [...CATEGORIES.filter((c) => c !== 'Other'), ...cleanCustomCategories(custom), 'Other'];
}

function customMatch(custom, name) {
  const low = cleanCategoryName(name).toLowerCase();
  return cleanCustomCategories(custom).find((c) => c.toLowerCase() === low) || '';
}

/** Add a category. Returns { list, name } or { list, error } with a plain message. */
export function addCustomCategory(custom, name) {
  const list = cleanCustomCategories(custom);
  const clean = cleanCategoryName(name);
  if (!clean) return { list, error: 'Type a name for the category.' };
  if (isDefaultCategory(clean) || customMatch(list, clean)) return { list, error: `"${clean}" is already a category.` };
  if (list.length >= MAX_CUSTOM_CATEGORIES) return { list, error: `You can have up to ${MAX_CUSTOM_CATEGORIES} of your own categories.` };
  return { list: [...list, clean], name: clean };
}

/** Rename one of your categories. Returns { list, from, name } or { list, error }. */
export function renameCustomCategory(custom, from, to) {
  const list = cleanCustomCategories(custom);
  const old = customMatch(list, from);
  if (!old) return { list, error: 'Only your own categories can be renamed.' };
  const clean = cleanCategoryName(to);
  if (!clean) return { list, error: 'Type a new name for the category.' };
  const clash = isDefaultCategory(clean) || list.some((c) => c !== old && c.toLowerCase() === clean.toLowerCase());
  if (clash) return { list, error: `"${clean}" is already a category.` };
  return { list: list.map((c) => (c === old ? clean : c)), from: old, name: clean };
}

/** Remove one of your categories. Built-in ones are never removed. */
export function removeCustomCategory(custom, name) {
  const list = cleanCustomCategories(custom);
  const old = customMatch(list, name);
  return old ? list.filter((c) => c !== old) : list;
}

/**
 * Receipts whose category is `from`, relabelled to `to` (for a rename, or "Other" for a delete).
 * Returns only the receipts that changed, as new objects; the originals are not touched.
 */
export function relabelReceipts(receipts = [], from, to) {
  const low = cleanCategoryName(from).toLowerCase();
  if (!low) return [];
  return receipts
    .filter((r) => r && typeof r.category === 'string' && cleanCategoryName(r.category).toLowerCase() === low)
    .map((r) => ({ ...r, category: to }));
}

// Starting mileage rates in dollars per mile. Source: irs.gov
// https://www.irs.gov/tax-professionals/standard-mileage-rates
// 2026 changed mid-year (Announcement 2026-11): 72.5 cents through June 30, 76 cents from July 1.
// Users can edit these in Settings.
export const DEFAULT_RATES = [
  { start: '2025-01-01', rate: 0.70 },
  { start: '2026-01-01', rate: 0.725 },
  { start: '2026-07-01', rate: 0.76 },
];

export const MAX_CENTS = 100_000_000; // $1,000,000 per receipt is plenty
export const MAX_MILES = 10_000; // per trip
export const MAX_RATE = 10; // dollars per mile

/** Clamp a number into [min, max]. Non-numbers become min. */
export function clamp(n, min, max) {
  const x = Number(n);
  if (!Number.isFinite(x)) return min;
  return Math.min(max, Math.max(min, x));
}

/**
 * Turn user or model input ("$1,234.56", 12.3, "12") into whole cents.
 * Returns null when there is no usable number. Negative values become 0.
 */
export function toCents(value) {
  if (value === null || value === undefined) return null;
  let n;
  if (typeof value === 'number') {
    n = value;
  } else {
    const s = String(value).trim().replace(/[$\s,]/g, '');
    if (s === '' || !/^-?\d*\.?\d+$/.test(s)) return null;
    n = Number(s);
  }
  if (!Number.isFinite(n)) return null;
  return Math.round(clamp(n, 0, MAX_CENTS / 100) * 100);
}

/** Format cents as "1,234.56" (no currency sign). */
export function formatMoney(cents) {
  const c = Math.round(Number(cents) || 0);
  const sign = c < 0 ? '-' : '';
  const abs = Math.abs(c);
  const dollars = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${sign}${dollars}.${String(abs % 100).padStart(2, '0')}`;
}

/** Cents as a plain decimal string for CSV ("1234.56"). */
export function centsToPlain(cents) {
  const c = Math.round(Number(cents) || 0);
  return (c / 100).toFixed(2);
}

function isRealDate(y, m, d) {
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1) return false;
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return d <= days;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

/**
 * Normalize a date to "YYYY-MM-DD". Accepts YYYY-MM-DD, YYYY/MM/DD,
 * MM/DD/YYYY, MM-DD-YYYY and MM/DD/YY (US order). Returns '' if not valid.
 */
export function normalizeDate(value) {
  if (value === null || value === undefined) return '';
  const s = String(value).trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return isRealDate(y, mo, d) ? `${y}-${pad2(mo)}-${pad2(d)}` : '';
  }
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/);
  if (m) {
    let y = Number(m[3]);
    if (m[3].length === 2) y += 2000;
    const [mo, d] = [Number(m[1]), Number(m[2])];
    return isRealDate(y, mo, d) ? `${y}-${pad2(mo)}-${pad2(d)}` : '';
  }
  return '';
}

/** Year of a "YYYY-MM-DD" date as a number, or null. */
export function yearOf(date) {
  const d = normalizeDate(date);
  return d ? Number(d.slice(0, 4)) : null;
}

/** Map any category text to one of CATEGORIES or your own (falls back to "Other"). */
export function normalizeCategory(value, custom = []) {
  if (typeof value !== 'string') return 'Other';
  const s = value.trim().toLowerCase();
  if (!s) return 'Other';
  const mine = customMatch(custom, value);
  if (mine) return mine;
  const exact = CATEGORIES.find((c) => c.toLowerCase() === s);
  if (exact) return exact;
  if (CATEGORY_ALIASES[s]) return CATEGORY_ALIASES[s];
  for (const [alias, cat] of Object.entries(CATEGORY_ALIASES)) {
    if (s.includes(alias)) return cat;
  }
  return 'Other';
}

/** Trim and cap a text field. */
export function cleanText(value, max = 200) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/\s+/g, ' ').trim().slice(0, max);
}

/**
 * Parse the model's JSON answer for a receipt into safe, editable fields.
 * Accepts a string (possibly wrapped in ``` fences) or an object.
 * Throws an Error with a plain message if nothing usable is found.
 */
export function parseReceiptJson(input, custom = []) {
  let obj = input;
  if (typeof input === 'string') {
    let s = input.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    try {
      obj = JSON.parse(s);
    } catch {
      const start = s.indexOf('{');
      const end = s.lastIndexOf('}');
      if (start === -1 || end <= start) throw new Error('The AI answer was not readable. Please fill in the fields yourself.');
      try {
        obj = JSON.parse(s.slice(start, end + 1));
      } catch {
        throw new Error('The AI answer was not readable. Please fill in the fields yourself.');
      }
    }
  }
  if (Array.isArray(obj)) obj = obj[0];
  if (!obj || typeof obj !== 'object') {
    throw new Error('The AI answer was empty. Please fill in the fields yourself.');
  }
  const totalCents = toCents(obj.total ?? obj.totalAmount ?? obj.amount);
  let taxCents = toCents(obj.tax ?? obj.taxAmount);
  if (taxCents !== null && totalCents !== null && taxCents > totalCents) taxCents = null;
  return {
    vendor: cleanText(obj.vendor ?? obj.merchant ?? obj.store, 120),
    date: normalizeDate(obj.date),
    totalCents,
    taxCents,
    category: normalizeCategory(obj.category, custom),
    notes: cleanText(obj.notes ?? obj.description, 300),
  };
}

/**
 * Pull the text out of a Gemini generateContent response.
 * Throws an Error with a plain message if the answer was blocked or empty.
 */
export function extractGeminiText(data) {
  if (!data || typeof data !== 'object') throw new Error('Google sent back an empty answer. Try again.');
  const block = data.promptFeedback && data.promptFeedback.blockReason;
  if (block) throw new Error(`Google blocked this request (${block}). Try a clearer photo or enter it by hand.`);
  const cand = Array.isArray(data.candidates) ? data.candidates[0] : null;
  if (!cand) throw new Error('Google sent back no answer. Try again.');
  const parts = (cand.content && Array.isArray(cand.content.parts)) ? cand.content.parts : [];
  const text = parts.map((p) => (p && typeof p.text === 'string' ? p.text : '')).join('').trim();
  const reason = cand.finishReason;
  if (!text) {
    if (reason && !['STOP', 'MAX_TOKENS'].includes(reason)) {
      throw new Error(`Google blocked this answer (${reason}). Try a clearer photo or enter it by hand.`);
    }
    throw new Error('Google sent back an empty answer. Try again.');
  }
  return text;
}

/** Plain-words message for a failed Gemini call. body may be parsed JSON or null. */
export function geminiErrorMessage(status, body) {
  const err = body && body.error ? body.error : {};
  const msg = String(err.message || '');
  const details = JSON.stringify(err.details || '');
  if (status === 400 && /API_KEY_INVALID|API key not valid|API key expired/i.test(msg + details)) {
    return 'Your Gemini key did not work (it may be mistyped or expired). Check it in Settings, or make a new free key at aistudio.google.com/apikey.';
  }
  if (/RESOURCE_EXHAUSTED|quota/i.test(msg + details) && status !== 404) {
    return 'Your free Gemini key hit Google\'s rate limit or daily quota. Wait a minute (or until tomorrow) and try again.';
  }
  if (status === 401 || status === 403) {
    return 'Google refused this key. Check the key in Settings, or make sure the Gemini API is turned on for it.';
  }
  if (status === 404) {
    return 'That model name was not found. Check the model in Settings.';
  }
  if (status === 429) {
    return 'Too many requests for now (rate limit). Free Gemini keys allow a few requests a minute. Wait a minute and try again.';
  }
  if (status >= 500) {
    return 'Google is busy or having trouble. Try again in a moment.';
  }
  if (status === 400) {
    return `Google could not handle this request${msg ? `: ${msg.slice(0, 160)}` : '.'}`;
  }
  return `Something went wrong (error ${status}). Try again.`;
}

/** Miles rounded to 1 decimal and clamped. Returns null if not a number. */
export function cleanMiles(value) {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  const n = Number(String(value).replace(/,/g, '').trim());
  if (!Number.isFinite(n)) return null;
  return Math.round(clamp(n, 0, MAX_MILES) * 10) / 10;
}

/** Rate in dollars per mile, up to 4 decimals. Accepts "0.725", "$0.725", or cents like "72.5c". */
export function cleanRate(value) {
  if (value === null || value === undefined) return null;
  let s = String(value).trim().toLowerCase().replace(/[$\s]/g, '');
  if (s === '') return null;
  let cents = false;
  if (/(c|¢|cents?)$/.test(s)) {
    cents = true;
    s = s.replace(/(cents?|c|¢)$/, '');
  }
  let n = Number(s);
  if (!Number.isFinite(n) || n < 0) return null;
  if (cents) n /= 100;
  if (n > MAX_RATE) return null;
  return Math.round(n * 10000) / 10000;
}

/** Deduction in cents for a trip: miles x rate. */
export function mileageDeductionCents(miles, rate) {
  const m = cleanMiles(miles);
  const r = cleanRate(rate);
  if (m === null || r === null) return 0;
  return Math.round(m * r * 100);
}

/** Validate and sort a rate list [{start, rate}]. Bad rows are dropped. */
export function cleanRates(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const row of list) {
    if (!row) continue;
    const start = normalizeDate(row.start);
    const rate = cleanRate(row.rate);
    if (start && rate !== null) out.push({ start, rate });
  }
  out.sort((a, b) => a.start.localeCompare(b.start));
  // Keep the last entry for duplicate start dates.
  return out.filter((r, i) => i === out.length - 1 || out[i + 1].start !== r.start);
}

/**
 * The rate for a trip date: the latest period that started on or before it.
 * Returns null if no period covers it, or if the newest period is from an
 * earlier year (a new year's IRS rate has not been entered yet).
 */
export function rateForDate(rates, date) {
  const d = normalizeDate(date);
  if (!d) return null;
  const list = cleanRates(rates);
  let found = null;
  for (const r of list) {
    if (r.start <= d) found = r;
  }
  if (!found) return null;
  if (found.start.slice(0, 4) !== d.slice(0, 4)) return null;
  return found.rate;
}

/** Years that have any receipts or trips, newest first, always including `alsoYear`. */
export function yearsPresent(receipts = [], trips = [], alsoYear) {
  const set = new Set();
  for (const r of receipts) { const y = yearOf(r.date); if (y) set.add(y); }
  for (const t of trips) { const y = yearOf(t.date); if (y) set.add(y); }
  if (alsoYear) set.add(Number(alsoYear));
  return [...set].sort((a, b) => b - a);
}

/** Totals for one year (or all years when year is null). */
export function computeTotals(receipts = [], trips = [], year = null, custom = []) {
  const inYear = (item) => year === null || yearOf(item.date) === Number(year);
  const byCategory = {};
  let receiptCents = 0;
  let taxCents = 0;
  let receiptCount = 0;
  for (const r of receipts) {
    if (!inYear(r)) continue;
    const cat = normalizeCategory(r.category, custom);
    const cents = Math.round(Number(r.totalCents) || 0);
    if (!byCategory[cat]) byCategory[cat] = { count: 0, cents: 0, taxCents: 0 };
    byCategory[cat].count += 1;
    byCategory[cat].cents += cents;
    byCategory[cat].taxCents += Math.round(Number(r.taxCents) || 0);
    receiptCents += cents;
    taxCents += Math.round(Number(r.taxCents) || 0);
    receiptCount += 1;
  }
  let miles = 0;
  let mileageCents = 0;
  let tripCount = 0;
  for (const t of trips) {
    if (!inYear(t)) continue;
    miles += cleanMiles(t.miles) || 0;
    mileageCents += mileageDeductionCents(t.miles, t.rate);
    tripCount += 1;
  }
  miles = Math.round(miles * 10) / 10;
  const categories = allCategories(custom).filter((c) => byCategory[c]).map((c) => ({ category: c, ...byCategory[c] }));
  return {
    categories,
    receiptCents,
    taxCents,
    receiptCount,
    miles,
    mileageCents,
    tripCount,
    grandCents: receiptCents + mileageCents,
  };
}

/** Quote one CSV cell. Text cells that start like a formula get a leading quote mark. */
export function csvCell(value, isText = true) {
  let s = value === null || value === undefined ? '' : String(value);
  if (isText && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

/** Build CSV text from a header row and rows. numericCols lists column indexes that hold numbers. */
export function toCsv(header, rows, numericCols = []) {
  const num = new Set(numericCols);
  const lines = [header.map((h) => csvCell(h)).join(',')];
  for (const row of rows) {
    lines.push(row.map((v, i) => csvCell(v, !num.has(i))).join(','));
  }
  return lines.join('\r\n') + '\r\n';
}

const byDate = (a, b) => String(a.date || '').localeCompare(String(b.date || ''));

export function receiptsCsv(receipts = [], year = null, custom = []) {
  const rows = receipts
    .filter((r) => year === null || yearOf(r.date) === Number(year))
    .slice()
    .sort(byDate)
    .map((r) => [
      r.date || '',
      r.vendor || '',
      normalizeCategory(r.category, custom),
      centsToPlain(r.totalCents),
      r.taxCents === null || r.taxCents === undefined ? '' : centsToPlain(r.taxCents),
      r.notes || '',
      r.hasImage ? 'yes' : 'no',
    ]);
  return toCsv(['Date', 'Vendor', 'Category', 'Total', 'Tax', 'Notes', 'Photo saved'], rows, [3, 4]);
}

export function mileageCsv(trips = [], year = null) {
  const rows = trips
    .filter((t) => year === null || yearOf(t.date) === Number(year))
    .slice()
    .sort(byDate)
    .map((t) => [
      t.date || '',
      t.from || '',
      t.to || '',
      t.purpose || '',
      (cleanMiles(t.miles) ?? 0).toFixed(1),
      cleanRate(t.rate) === null ? '' : String(cleanRate(t.rate)),
      centsToPlain(mileageDeductionCents(t.miles, t.rate)),
    ]);
  return toCsv(['Date', 'From', 'To', 'Purpose', 'Miles', 'Rate per mile', 'Deduction'], rows, [4, 5, 6]);
}

/**
 * One CSV with receipts and mileage together, sorted by date, for a tax pro who wants a single file.
 * Mileage rows use the category "Business miles"; their amount is the deduction.
 */
export function combinedCsv(receipts = [], trips = [], year = null, custom = []) {
  const inYear = (x) => year === null || yearOf(x.date) === Number(year);
  const rows = [
    ...receipts.filter(inYear).map((r) => ({
      date: r.date || '',
      row: [r.date || '', 'Receipt', r.vendor || '', normalizeCategory(r.category, custom), centsToPlain(r.totalCents),
        r.taxCents === null || r.taxCents === undefined ? '' : centsToPlain(r.taxCents), '', r.notes || ''],
    })),
    ...trips.filter(inYear).map((t) => ({
      date: t.date || '',
      row: [t.date || '', 'Mileage', [t.from, t.to].filter(Boolean).join(' to '), MILEAGE_LABEL,
        centsToPlain(mileageDeductionCents(t.miles, t.rate)), '', (cleanMiles(t.miles) ?? 0).toFixed(1), t.purpose || ''],
    })),
  ].sort(byDate).map((x) => x.row);
  return toCsv(['Date', 'Type', 'Vendor or route', 'Category', 'Amount', 'Tax', 'Miles', 'Notes or purpose'], rows, [4, 5, 6]);
}

/** Clean one receipt record (from a form or a backup). Image handling is done elsewhere. */
export function cleanReceipt(r, custom = []) {
  const now = new Date().toISOString();
  const total = typeof r.totalCents === 'number' ? Math.round(clamp(r.totalCents, 0, MAX_CENTS)) : 0;
  const tax = typeof r.taxCents === 'number' ? Math.round(clamp(r.taxCents, 0, MAX_CENTS)) : null;
  return {
    id: cleanText(r.id, 64) || null,
    createdAt: cleanText(r.createdAt, 40) || now,
    updatedAt: cleanText(r.updatedAt, 40) || now,
    vendor: cleanText(r.vendor, 120),
    date: normalizeDate(r.date),
    totalCents: total,
    taxCents: tax,
    category: normalizeCategory(r.category, custom),
    notes: cleanText(r.notes, 300),
  };
}

/** Clean one trip record. */
export function cleanTrip(t) {
  const now = new Date().toISOString();
  return {
    id: cleanText(t.id, 64) || null,
    createdAt: cleanText(t.createdAt, 40) || now,
    updatedAt: cleanText(t.updatedAt, 40) || now,
    date: normalizeDate(t.date),
    from: cleanText(t.from, 120),
    to: cleanText(t.to, 120),
    purpose: cleanText(t.purpose, 200),
    miles: cleanMiles(t.miles) ?? 0,
    rate: cleanRate(t.rate),
  };
}

export const BACKUP_APP = 'receipt-box';
export const BACKUP_VERSION = 1;

/**
 * Check a parsed backup file and return cleaned data.
 * Images stay as data URL strings (only image/jpeg|png|webp) for the caller to turn into Blobs.
 */
export function parseBackup(obj) {
  if (!obj || typeof obj !== 'object' || obj.app !== BACKUP_APP) {
    throw new Error('This file is not a Receipt Box backup.');
  }
  if (Number(obj.version) > BACKUP_VERSION) {
    throw new Error('This backup is from a newer version of Receipt Box.');
  }
  const settings = obj.settings && typeof obj.settings === 'object' ? obj.settings : {};
  // Older backups have no categories list; that simply means no custom categories.
  const categories = cleanCustomCategories(settings.categories);
  const receipts = (Array.isArray(obj.receipts) ? obj.receipts : []).filter((r) => r && typeof r === 'object').map((r) => {
    const clean = cleanReceipt(r, categories);
    const img = typeof r.image === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(r.image) ? r.image : null;
    return { ...clean, image: img };
  });
  const trips = (Array.isArray(obj.trips) ? obj.trips : []).filter((t) => t && typeof t === 'object').map(cleanTrip);
  const rates = Array.isArray(settings.rates) ? cleanRates(settings.rates) : null;
  const model = typeof settings.model === 'string' ? cleanModelId(settings.model) : '';
  return { receipts, trips, settings: { rates, model, categories } };
}

export const DEFAULT_MODEL = 'gemini-3.1-flash-lite';

/** Keep a model id to safe characters so it can go into the URL path. */
export function cleanModelId(value) {
  const s = String(value || '').trim().replace(/^models\//, '');
  return /^[A-Za-z0-9._-]{1,80}$/.test(s) ? s : '';
}

/** JSON schema sent to Gemini for structured receipt output. */
export function receiptSchema(custom = []) {
  return {
    type: 'OBJECT',
    properties: {
      vendor: { type: 'STRING', description: 'Store or business name on the receipt' },
      date: { type: 'STRING', description: 'Purchase date as YYYY-MM-DD, or empty if not shown' },
      total: { type: 'NUMBER', description: 'Final amount paid, including tax' },
      tax: { type: 'NUMBER', description: 'Sales tax amount, or 0 if not shown' },
      category: { type: 'STRING', enum: allCategories(custom), description: 'Best matching business expense category' },
      notes: { type: 'STRING', description: 'Short description of what was bought (a few words)' },
    },
    required: ['vendor', 'date', 'total', 'category'],
  };
}

export const RECEIPT_PROMPT = [
  'Read this receipt photo for a self-employed person tracking business expenses.',
  'Return the vendor name, purchase date (YYYY-MM-DD), the final total paid, the sales tax,',
  'a short note of what was bought, and the best matching category from the list.',
  'Use "Car and truck" for fuel, parking, tolls and vehicle costs; "Meals" for food and drinks;',
  '"Tools/equipment" for tools and machines; "Supplies" for materials used up on jobs.',
  'If a value is not on the receipt, use an empty string or 0. Do not guess a date.',
  'Never make up information that is not on the receipt.',
].join(' ');

/** The prompt, plus a line about the person's own categories when they have any. */
export function buildReceiptPrompt(custom = []) {
  const mine = cleanCustomCategories(custom);
  if (!mine.length) return RECEIPT_PROMPT;
  return `${RECEIPT_PROMPT} The person also uses their own categories: ${mine.map((c) => `"${c}"`).join(', ')}. Pick one of those when it fits better than a default.`;
}

/** Build the generateContent request body. */
export function buildReceiptRequest(base64Jpeg, custom = []) {
  return {
    contents: [{
      role: 'user',
      parts: [
        { inlineData: { mimeType: 'image/jpeg', data: base64Jpeg } },
        { text: buildReceiptPrompt(custom) },
      ],
    }],
    generationConfig: {
      temperature: 0,
      responseMimeType: 'application/json',
      responseSchema: receiptSchema(custom),
    },
  };
}

/** Today's date as YYYY-MM-DD in local time. */
export function todayLocal(now = new Date()) {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

// ---------- photos ----------

/** True when a picked file looks like an iPhone HEIC/HEIF photo. */
export function isLikelyHeic(name, type) {
  const t = String(type || '').toLowerCase();
  if (t === 'image/heic' || t === 'image/heif' || t === 'image/heic-sequence' || t === 'image/heif-sequence') return true;
  return /\.(heic|heif)$/i.test(String(name || '').trim());
}

/** Plain message for a photo this browser could not open. */
export function photoOpenErrorMessage(name, type) {
  if (isLikelyHeic(name, type)) {
    return 'This browser can\'t open iPhone HEIC photos. Please pick a JPG, or take a screenshot of the receipt and use that.';
  }
  return 'Could not open that photo. Please use a JPG or PNG, or a screenshot of the receipt.';
}

// ---------- sharing ----------

/** Make text safe for a file name: letters, numbers and dashes only. */
export function safeFilePart(value, fallback = 'file') {
  const s = String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return s || fallback;
}

/** Short plain-text summary of a year's totals, for sharing or copying. */
export function totalsShareText(totals, year) {
  const t = totals || {};
  const lines = [`Business expenses for ${year}`];
  for (const c of t.categories || []) lines.push(`${c.category}: $${formatMoney(c.cents)} (${c.count})`);
  lines.push(`Business miles: ${(Number(t.miles) || 0).toFixed(1)} mi, deduction $${formatMoney(t.mileageCents)}`);
  lines.push(`Total: $${formatMoney(t.grandCents)}`);
  lines.push('Made with Receipt Box. Not tax advice.');
  return lines.join('\n');
}

/** One-line description of a receipt, for sharing. */
export function receiptShareText(r, custom = []) {
  const x = r || {};
  const parts = [x.vendor ? cleanText(x.vendor, 120) : 'Receipt'];
  const d = normalizeDate(x.date);
  if (d) parts.push(d);
  if (x.totalCents !== null && x.totalCents !== undefined) parts.push(`$${formatMoney(x.totalCents)}`);
  parts.push(normalizeCategory(x.category, custom));
  const notes = cleanText(x.notes, 300);
  return notes ? `${parts.join(' · ')}\n${notes}` : parts.join(' · ');
}

export const PUBLIC_APP_URL = 'https://wheelereli94-blip.github.io/receipt-box/';

/**
 * The link to share when someone taps "Share this app": the folder the app is
 * served from when that is a public https address, otherwise the public URL.
 */
export function appShareUrl(href) {
  let u;
  try { u = new URL(String(href)); } catch { return PUBLIC_APP_URL; }
  const local = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|0\.0\.0\.0)$/.test(u.hostname) || u.hostname.endsWith('.local');
  if (u.protocol !== 'https:' || local) return PUBLIC_APP_URL;
  return new URL('./', `${u.origin}${u.pathname}`).href;
}

// ---------- backup reminder ----------

export const BACKUP_NUDGE_DAYS = 30;
export const BACKUP_NUDGE_MIN_ITEMS = 5;

/**
 * Should we remind the visitor to download a backup? Returns a message or ''.
 * Reminds once there are a few items and no backup in the last 30 days.
 */
export function backupNudge({ lastBackup, itemCount, now = new Date() } = {}) {
  const count = Number(itemCount) || 0;
  if (count < BACKUP_NUDGE_MIN_ITEMS) return '';
  const last = lastBackup ? Date.parse(lastBackup) : NaN;
  if (!Number.isFinite(last)) {
    return `You have ${count} items saved only on this device. Download a backup so you don't lose them.`;
  }
  const days = Math.floor((now.getTime() - last) / 86_400_000);
  if (days < BACKUP_NUDGE_DAYS) return '';
  return `Your last backup was ${days} days ago. Download a fresh one so you don't lose new items.`;
}
