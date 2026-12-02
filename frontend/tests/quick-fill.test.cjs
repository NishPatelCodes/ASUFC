const assert = require('node:assert/strict');
const test = require('node:test');
const {shortcuts, repeatable} = require('../.test-build/quick-fill.cjs');
const {weekRows} = require('../.test-build/chart-math.cjs');

const budget = (id, year = '2026-2027') => ({id, academic_year: year});
let next = 1;
const purchase = (date, supplier, type, budgetId, extra = {}) => ({
  id: next++, purchase_date: date, supplier, purchase_type: type, description: '', cents: 1000, status: 'confirmed',
  allocations: [{budget_id: budgetId, academic_year: '2026-2027', cents: 1000}], ...extra,
});
// Wednesdays: 2026-11-04, 11-11, 11-18. A Friday: 11-20.
const data = {
  budgets: [budget(1), budget(2), budget(9, '2025-2026')],
  transactions: [
    purchase('2026-11-04', 'Fictional Bakery', 'Breakfast', 2),
    purchase('2026-11-11', 'Fictional Bakery', 'Breakfast', 2),
    purchase('2026-11-18', 'fictional bakery ', 'Breakfast', 2),
    purchase('2026-11-06', 'Fictional Grocer', 'Groceries', 1),
    purchase('2026-11-20', 'Fictional Grocer', 'Groceries', 1),
    purchase('2026-11-21', 'Fictional Grocer', 'Groceries', 1),
    purchase('2026-11-22', 'Fictional Grocer', 'Groceries', 1),
    purchase('2026-11-23', 'One-off Shop', 'Supplies', 1),
    purchase('2026-11-24', 'Fictional Grocer', 'Groceries', 1, {status: 'voided'}),
    purchase('2026-11-25', 'Old Year Shop', 'Groceries', 9),
  ],
};

test('quick fill puts the habit for today first and skips one-offs', () => {
  const wednesday = new Date(2026, 10, 25);
  const rows = shortcuts(data, '2026-2027', wednesday);
  assert.deepEqual(rows.map(r => [r.supplier, r.count, r.weekday]), [
    ['fictional bakery ', 3, 3],
    ['Fictional Grocer', 4, null],
  ]);
  const monday = shortcuts(data, '2026-2027', new Date(2026, 10, 23));
  assert.equal(monday[0].supplier, 'Fictional Grocer');
});

test('repeat only offers confirmed purchases from open budgets in the year', () => {
  const rows = repeatable(data, '2026-2027');
  assert.equal(rows[0].supplier, 'One-off Shop');
  assert.ok(rows.every(r => r.status === 'confirmed' && r.supplier !== 'Old Year Shop'));
});

test('demo weekly numbers match the server rules', () => {
  const week = weekRows({'2026-11-18': 30000, '2026-11-11': 10000, '2026-11-24': 50000, '2026-11-27': 99999},
    '2026-09-01', '2026-11-26');
  assert.equal(week.from, '2026-11-23');
  assert.equal(week.spent_cents, 50000);
  assert.equal(week.average_cents, 5000);
  assert.equal(week.status, 'high');
  assert.equal(weekRows({'2026-09-02': 1000}, '2026-09-01', '2026-09-03').status, 'unknown');
});
