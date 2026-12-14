// Your own expense categories, and the one-file CSV of receipts plus mileage.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CATEGORIES, MAX_CUSTOM_CATEGORIES, cleanCategoryName, isDefaultCategory, cleanCustomCategories,
  parseCustomCategories, allCategories, addCustomCategory, renameCustomCategory, removeCustomCategory,
  relabelReceipts, normalizeCategory, computeTotals, receiptsCsv, combinedCsv, parseBackup,
  receiptSchema, buildReceiptRequest, buildReceiptPrompt, RECEIPT_PROMPT, parseReceiptJson, csvCell,
  SUGGESTED_CATEGORIES,
} from '../js/logic.js';

test('defaults are kept and "Other" stays last', () => {
  assert.equal(CATEGORIES.length, 14);
  assert.deepEqual(allCategories([]), CATEGORIES);
  const all = allCategories(['Software']);
  assert.equal(all.at(-1), 'Other');
  assert.equal(all.at(-2), 'Software');
  for (const c of CATEGORIES) assert.ok(all.includes(c));
});

test('category names are tidied', () => {
  assert.equal(cleanCategoryName('  Dog   food\n'), 'Dog food');
  assert.equal(cleanCategoryName('a\u0000b'), 'a b');
  assert.equal(cleanCategoryName('x'.repeat(60)).length, 40);
  assert.equal(cleanCategoryName(42), '');
  assert.ok(isDefaultCategory('meals'));
  assert.ok(!isDefaultCategory('Software'));
});

test('saved lists are cleaned: junk, duplicates, defaults and too many are dropped', () => {
  assert.deepEqual(cleanCustomCategories(['Software', 'software', ' ', 'Meals', null, 7, 'Gym']), ['Software', 'Gym']);
  assert.deepEqual(cleanCustomCategories('nope'), []);
  const many = Array.from({ length: 50 }, (_, i) => `Cat ${i}`);
  assert.equal(cleanCustomCategories(many).length, MAX_CUSTOM_CATEGORIES);
});

test('migration: missing or broken saved data means no custom categories', () => {
  assert.deepEqual(parseCustomCategories(null), []);
  assert.deepEqual(parseCustomCategories(''), []);
  assert.deepEqual(parseCustomCategories('{not json'), []);
  assert.deepEqual(parseCustomCategories('{"a":1}'), []);
  assert.deepEqual(parseCustomCategories('["Software"]'), ['Software']);
});

test('add, rename and delete', () => {
  let out = addCustomCategory([], '  Software ');
  assert.deepEqual(out, { list: ['Software'], name: 'Software' });
  assert.match(addCustomCategory(out.list, 'software').error, /already/);
  assert.match(addCustomCategory(out.list, 'Meals').error, /already/);
  assert.match(addCustomCategory(out.list, '   ').error, /Type a name/);
  const full = Array.from({ length: MAX_CUSTOM_CATEGORIES }, (_, i) => `C${i}`);
  assert.match(addCustomCategory(full, 'One more').error, /up to 30/);

  out = renameCustomCategory(['Software', 'Gym'], 'software', 'Apps');
  assert.deepEqual(out, { list: ['Apps', 'Gym'], from: 'Software', name: 'Apps' });
  assert.match(renameCustomCategory(['Software', 'Gym'], 'Software', 'gym').error, /already/);
  assert.match(renameCustomCategory(['Software'], 'Meals', 'Food').error, /Only your own/);
  assert.match(renameCustomCategory(['Software'], 'Software', 'Travel').error, /already/);
  assert.equal(renameCustomCategory(['Software'], 'Software', 'SOFTWARE').name, 'SOFTWARE');

  assert.deepEqual(removeCustomCategory(['Software', 'Gym'], 'gym'), ['Software']);
  assert.deepEqual(removeCustomCategory(['Software'], 'Meals'), ['Software']);
});

test('relabelReceipts returns only changed copies', () => {
  const receipts = [{ id: 'a', category: 'Software' }, { id: 'b', category: 'Meals' }, { id: 'c', category: 'software ' }];
  const out = relabelReceipts(receipts, 'Software', 'Apps');
  assert.deepEqual(out.map((r) => r.id), ['a', 'c']);
  assert.equal(out[0].category, 'Apps');
  assert.equal(receipts[0].category, 'Software');
  assert.deepEqual(relabelReceipts(receipts, '', 'Other'), []);
});

test('normalizeCategory knows your categories and still maps defaults', () => {
  assert.equal(normalizeCategory('software', ['Software']), 'Software');
  assert.equal(normalizeCategory('Software'), 'Other');
  assert.equal(normalizeCategory('gas'), 'Car and truck');
  // An exact custom name wins over a default alias.
  assert.equal(normalizeCategory('Utilities', ['Utilities']), 'Utilities');
  assert.equal(normalizeCategory('Utilities'), 'Phone/internet');
});

test('totals and CSV use your categories', () => {
  const receipts = [
    { date: '2026-02-01', vendor: 'Adobe', category: 'Software', totalCents: 2000, taxCents: 0 },
    { date: '2026-02-02', vendor: 'Diner', category: 'Meals', totalCents: 1500, taxCents: 100 },
    { date: '2026-02-03', vendor: 'Old', category: 'Gone', totalCents: 500, taxCents: null },
  ];
  const t = computeTotals(receipts, [], 2026, ['Software']);
  assert.deepEqual(t.categories.map((c) => c.category), ['Meals', 'Software', 'Other']);
  const csv = receiptsCsv(receipts, 2026, ['Software']).trim().split('\r\n');
  assert.match(csv[1], /,Software,20\.00,/);
  assert.match(csv[3], /,Other,5\.00,/);
});

test('combined CSV has receipts and mileage, sorted, with a category on every row', () => {
  const receipts = [
    { date: '2026-03-02', vendor: 'Home Depot, Inc.', category: 'Supplies', totalCents: 12345, taxCents: 700, notes: 'said "rush"\nline two' },
    { date: '2026-03-04', vendor: '=HYPERLINK("x")', category: 'Software', totalCents: 999, taxCents: null, notes: '' },
    { date: '2025-12-31', vendor: 'Last year', category: 'Meals', totalCents: 100, taxCents: null },
  ];
  const trips = [{ date: '2026-03-03', from: 'Sanford', to: 'Portsmouth', purpose: 'Job, site visit', miles: 30, rate: 0.725 }];
  const csv = combinedCsv(receipts, trips, 2026, ['Software']);
  assert.ok(csv.endsWith('\r\n'));
  const lines = csv.trim().split('\r\n');
  assert.equal(lines[0], 'Date,Type,Vendor or route,Category,Amount,Tax,Miles,Notes or purpose');
  // Row 1: comma in vendor quoted, quotes doubled, newline kept inside quotes.
  assert.equal(lines[1], '2026-03-02,Receipt,"Home Depot, Inc.",Supplies,123.45,7.00,,"said ""rush""\nline two"');
  assert.equal(lines[2], '2026-03-03,Mileage,Sanford to Portsmouth,Business miles,21.75,,30.0,"Job, site visit"');
  // Formula-looking text is defused and then quoted because it has quotes.
  assert.equal(lines[3], `2026-03-04,Receipt,"'=HYPERLINK(""x"")",Software,9.99,,,`);
  assert.equal(lines.length, 4);
  assert.equal(combinedCsv(receipts, trips, null, []).trim().split('\r\n').length, 5);
});

test('csvCell escapes carriage returns, tabs and leading @ or +', () => {
  assert.equal(csvCell('a\rb'), '"a\rb"');
  assert.equal(csvCell('@sum'), "'@sum");
  assert.equal(csvCell('+1'), "'+1");
  assert.equal(csvCell('\tx'), "'\tx");
  assert.equal(csvCell(null), '');
  assert.equal(csvCell(12.5, false), '12.5');
});

test('backups carry your categories; old backups still restore', () => {
  const b = parseBackup({
    app: 'receipt-box', version: 1,
    settings: { categories: ['Software', 'Meals', 'software'] },
    receipts: [{ date: '2026-01-01', category: 'Software', totalCents: 100 }, { date: '2026-01-01', category: 'Nope', totalCents: 100 }],
    trips: [],
  });
  assert.deepEqual(b.settings.categories, ['Software']);
  assert.equal(b.receipts[0].category, 'Software');
  assert.equal(b.receipts[1].category, 'Other');
  const old = parseBackup({ app: 'receipt-box', version: 1, receipts: [{ date: '2026-01-01', category: 'Software', totalCents: 1 }] });
  assert.deepEqual(old.settings.categories, []);
  assert.equal(old.receipts[0].category, 'Other');
});

test('the AI is offered your categories', () => {
  assert.equal(buildReceiptPrompt([]), RECEIPT_PROMPT);
  assert.match(RECEIPT_PROMPT, /Never make up information/);
  assert.match(buildReceiptPrompt(['Software']), /"Software"/);
  assert.ok(receiptSchema(['Software']).properties.category.enum.includes('Software'));
  const req = buildReceiptRequest('AAAA', ['Software']);
  assert.match(req.contents[0].parts[1].text, /Software/);
  assert.equal(parseReceiptJson('{"category":"software","total":5}', ['Software']).category, 'Software');
});

test('suggested categories are not defaults', () => {
  for (const c of SUGGESTED_CATEGORIES) assert.ok(!isDefaultCategory(c), c);
});
