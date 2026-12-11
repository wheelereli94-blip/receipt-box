// Run with: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CATEGORIES, DEFAULT_RATES, toCents, formatMoney, centsToPlain, normalizeDate, yearOf,
  normalizeCategory, parseReceiptJson, extractGeminiText, geminiErrorMessage,
  cleanMiles, cleanRate, mileageDeductionCents, cleanRates, rateForDate, yearsPresent,
  computeTotals, csvCell, receiptsCsv, mileageCsv, parseBackup, cleanModelId,
  buildReceiptRequest, clamp, todayLocal,
} from '../js/logic.js';

test('clamp', () => {
  assert.equal(clamp(5, 0, 3), 3);
  assert.equal(clamp(-1, 0, 3), 0);
  assert.equal(clamp('x', 0, 3), 0);
});

test('toCents parses money text and numbers', () => {
  assert.equal(toCents('$1,234.56'), 123456);
  assert.equal(toCents('12'), 1200);
  assert.equal(toCents(12.345), 1235);
  assert.equal(toCents(0.1 + 0.2), 30);
  assert.equal(toCents('.5'), 50);
  assert.equal(toCents('-4'), 0);
  assert.equal(toCents('abc'), null);
  assert.equal(toCents(''), null);
  assert.equal(toCents(null), null);
  assert.equal(toCents('1e9'), null);
  assert.equal(toCents(5e9), 100_000_000);
});

test('formatMoney and centsToPlain', () => {
  assert.equal(formatMoney(123456), '1,234.56');
  assert.equal(formatMoney(5), '0.05');
  assert.equal(formatMoney(0), '0.00');
  assert.equal(centsToPlain(123456), '1234.56');
});

test('normalizeDate', () => {
  assert.equal(normalizeDate('2026-03-05'), '2026-03-05');
  assert.equal(normalizeDate('2026/3/5'), '2026-03-05');
  assert.equal(normalizeDate('03/05/2026'), '2026-03-05');
  assert.equal(normalizeDate('3/5/26'), '2026-03-05');
  assert.equal(normalizeDate('2026-02-30'), '');
  assert.equal(normalizeDate('2024-02-29'), '2024-02-29');
  assert.equal(normalizeDate('2026-03-05T10:00:00Z'), '2026-03-05');
  assert.equal(normalizeDate('March 5'), '');
  assert.equal(normalizeDate(null), '');
  assert.equal(yearOf('2026-07-01'), 2026);
  assert.equal(yearOf('nope'), null);
});

test('normalizeCategory', () => {
  assert.equal(normalizeCategory('Meals'), 'Meals');
  assert.equal(normalizeCategory('meals'), 'Meals');
  assert.equal(normalizeCategory('Gas'), 'Car and truck');
  assert.equal(normalizeCategory('office supplies'), 'Office');
  assert.equal(normalizeCategory('Tools and equipment'), 'Tools/equipment');
  assert.equal(normalizeCategory('zzz'), 'Other');
  assert.equal(normalizeCategory(42), 'Other');
  for (const c of CATEGORIES) assert.equal(normalizeCategory(c), c);
});

test('parseReceiptJson handles clean JSON', () => {
  const r = parseReceiptJson('{"vendor":" Hardware  Store ","date":"2026-04-02","total":54.21,"tax":3.07,"category":"Supplies","notes":"screws"}');
  assert.deepEqual(r, { vendor: 'Hardware Store', date: '2026-04-02', totalCents: 5421, taxCents: 307, category: 'Supplies', notes: 'screws' });
});

test('parseReceiptJson handles fences, strings, junk', () => {
  const r = parseReceiptJson('```json\n{"vendor":"Diner","date":"4/2/2026","total":"$18.50","tax":"","category":"food"}\n```');
  assert.equal(r.totalCents, 1850);
  assert.equal(r.taxCents, null);
  assert.equal(r.date, '2026-04-02');
  assert.equal(r.category, 'Meals');
  const r2 = parseReceiptJson('Here you go: {"vendor":"X","total":10,"tax":50} thanks');
  assert.equal(r2.taxCents, null, 'tax larger than total is dropped');
  assert.equal(r2.date, '');
  assert.equal(r2.category, 'Other');
  const r3 = parseReceiptJson([{ vendor: 'Arr', total: 1 }]);
  assert.equal(r3.vendor, 'Arr');
  assert.throws(() => parseReceiptJson('not json'), /not readable/);
  assert.throws(() => parseReceiptJson('null'), /empty/);
});

test('extractGeminiText', () => {
  assert.equal(extractGeminiText({ candidates: [{ content: { parts: [{ text: '{"a":' }, { text: '1}' }] }, finishReason: 'STOP' }] }), '{"a":1}');
  assert.throws(() => extractGeminiText({ promptFeedback: { blockReason: 'SAFETY' } }), /blocked/);
  assert.throws(() => extractGeminiText({ candidates: [{ finishReason: 'SAFETY' }] }), /blocked/);
  assert.throws(() => extractGeminiText({ candidates: [] }), /no answer/);
  assert.throws(() => extractGeminiText(null), /empty/);
});

test('geminiErrorMessage', () => {
  assert.match(geminiErrorMessage(400, { error: { message: 'API key not valid. Please pass a valid API key.' } }), /key did not work/);
  assert.match(geminiErrorMessage(429, null), /rate limit/);
  assert.match(geminiErrorMessage(403, null), /refused/);
  assert.match(geminiErrorMessage(404, null), /model/);
  assert.match(geminiErrorMessage(503, null), /busy/);
  assert.match(geminiErrorMessage(418, null), /418/);
});

test('miles and rates', () => {
  assert.equal(cleanMiles('12.34'), 12.3);
  assert.equal(cleanMiles('1,200'), 1200);
  assert.equal(cleanMiles('99999'), 10000);
  assert.equal(cleanMiles('-3'), 0);
  assert.equal(cleanMiles(''), null);
  assert.equal(cleanMiles('x'), null);
  assert.equal(cleanRate('0.725'), 0.725);
  assert.equal(cleanRate('$0.76'), 0.76);
  assert.equal(cleanRate('72.5c'), 0.725);
  assert.equal(cleanRate('72.5 cents'), 0.725);
  assert.equal(cleanRate('50'), null, 'more than $10/mile is rejected');
  assert.equal(cleanRate(''), null);
  assert.equal(mileageDeductionCents(100, 0.725), 7250);
  assert.equal(mileageDeductionCents(12.3, 0.76), 935);
  assert.equal(mileageDeductionCents(10, null), 0);
});

test('rate schedule', () => {
  assert.equal(rateForDate(DEFAULT_RATES, '2026-03-01'), 0.725);
  assert.equal(rateForDate(DEFAULT_RATES, '2026-06-30'), 0.725);
  assert.equal(rateForDate(DEFAULT_RATES, '2026-07-01'), 0.76);
  assert.equal(rateForDate(DEFAULT_RATES, '2026-12-31'), 0.76);
  assert.equal(rateForDate(DEFAULT_RATES, '2025-05-05'), 0.70);
  assert.equal(rateForDate(DEFAULT_RATES, '2027-01-02'), null, 'no 2027 rate saved yet');
  assert.equal(rateForDate(DEFAULT_RATES, '2020-01-01'), null);
  assert.equal(rateForDate([...DEFAULT_RATES, { start: '2027-01-01', rate: '0.8' }], '2027-01-02'), 0.8);
  assert.deepEqual(cleanRates([{ start: '2026-07-01', rate: 1 }, { start: 'bad', rate: 1 }, { start: '2026-01-01', rate: 0.5 }, { start: '2026-01-01', rate: 0.6 }]),
    [{ start: '2026-01-01', rate: 0.6 }, { start: '2026-07-01', rate: 1 }]);
});

const receipts = [
  { id: 'a', date: '2026-01-10', vendor: 'Store', totalCents: 1000, taxCents: 50, category: 'Supplies', notes: '' },
  { id: 'b', date: '2026-02-11', vendor: '=HYPERLINK("x")', totalCents: 2550, taxCents: null, category: 'Meals', notes: 'lunch, "client"' },
  { id: 'c', date: '2025-12-31', vendor: 'Old', totalCents: 999, taxCents: 0, category: 'Supplies', notes: '' },
];
const trips = [
  { id: 't1', date: '2026-03-01', from: 'Home', to: 'Job', purpose: 'Install', miles: 20, rate: 0.725 },
  { id: 't2', date: '2026-08-01', from: '', to: '', purpose: '', miles: 10, rate: 0.76 },
  { id: 't3', date: '2026-09-01', from: '', to: '', purpose: 'no rate', miles: 5, rate: null },
];

test('computeTotals by year', () => {
  const t = computeTotals(receipts, trips, 2026);
  assert.equal(t.receiptCents, 3550);
  assert.equal(t.taxCents, 50);
  assert.equal(t.receiptCount, 2);
  assert.equal(t.miles, 35);
  assert.equal(t.mileageCents, 1450 + 760);
  assert.equal(t.tripCount, 3);
  assert.equal(t.grandCents, 3550 + 2210);
  assert.deepEqual(t.categories.map((c) => c.category), ['Supplies', 'Meals']);
  const all = computeTotals(receipts, trips, null);
  assert.equal(all.receiptCents, 4549);
  assert.deepEqual(yearsPresent(receipts, trips, 2027), [2027, 2026, 2025]);
});

test('CSV building is safe and quoted', () => {
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('=1+1'), "'=1+1");
  assert.equal(csvCell('-5', false), '-5');
  const csv = receiptsCsv(receipts, 2026);
  const lines = csv.trim().split('\r\n');
  assert.equal(lines[0], 'Date,Vendor,Category,Total,Tax,Notes,Photo saved');
  assert.equal(lines.length, 3);
  assert.equal(lines[1], '2026-01-10,Store,Supplies,10.00,0.50,,no');
  assert.equal(lines[2], `2026-02-11,"'=HYPERLINK(""x"")",Meals,25.50,,"lunch, ""client""",no`);
  const m = mileageCsv(trips, 2026).trim().split('\r\n');
  assert.equal(m[0], 'Date,From,To,Purpose,Miles,Rate per mile,Deduction');
  assert.equal(m[1], '2026-03-01,Home,Job,Install,20.0,0.725,14.50');
  assert.equal(m[3], '2026-09-01,,,no rate,5.0,,0.00');
});

test('parseBackup validates and cleans', () => {
  assert.throws(() => parseBackup({ app: 'other' }), /not a Receipt Box backup/);
  assert.throws(() => parseBackup({ app: 'receipt-box', version: 99 }), /newer/);
  const b = parseBackup({
    app: 'receipt-box', version: 1,
    settings: { rates: [{ start: '2026-01-01', rate: 0.725 }], model: 'models/gemini-x' },
    receipts: [
      { id: 'a', date: '2026-01-01', vendor: 'V', totalCents: 100, taxCents: 5, category: 'gas', image: 'data:image/jpeg;base64,AAAA' },
      { id: 'b', date: 'bad', totalCents: -5, image: 'javascript:alert(1)' },
      null,
    ],
    trips: [{ id: 't', date: '2026-01-02', miles: '12.25', rate: '0.725' }],
  });
  assert.equal(b.receipts.length, 2);
  assert.equal(b.receipts[0].category, 'Car and truck');
  assert.equal(b.receipts[0].image, 'data:image/jpeg;base64,AAAA');
  assert.equal(b.receipts[1].image, null);
  assert.equal(b.receipts[1].totalCents, 0);
  assert.equal(b.receipts[1].date, '');
  assert.equal(b.trips[0].miles, 12.3);
  assert.equal(b.trips[0].rate, 0.725);
  assert.equal(b.settings.model, 'gemini-x');
  assert.deepEqual(b.settings.rates, [{ start: '2026-01-01', rate: 0.725 }]);
});

test('model id and request body', () => {
  assert.equal(cleanModelId('gemini-3.1-flash-lite'), 'gemini-3.1-flash-lite');
  assert.equal(cleanModelId('../evil?x'), '');
  const body = buildReceiptRequest('QUJD');
  assert.equal(body.generationConfig.responseMimeType, 'application/json');
  assert.equal(body.generationConfig.responseSchema.type, 'OBJECT');
  assert.deepEqual(body.generationConfig.responseSchema.properties.category.enum, CATEGORIES);
  assert.equal(body.contents[0].parts[0].inlineData.data, 'QUJD');
});

test('todayLocal format', () => {
  assert.equal(todayLocal(new Date(2026, 0, 5)), '2026-01-05');
});
