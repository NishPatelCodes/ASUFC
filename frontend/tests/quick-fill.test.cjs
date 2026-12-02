const assert = require('node:assert/strict');
const test = require('node:test');
const {shortcuts, repeatable} = require('../.test-build/quick-fill.cjs');
const {weekRows, programWeeks} = require('../.test-build/chart-math.cjs');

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

test('program weeks match the server: allowance per week until the year ends', () => {
  const programs = [
    {code: 'BRK', name: 'Breakfast', allocated_cents: 100000, spent_cents: 60000},
    {code: 'EVT', name: 'Events', allocated_cents: 50000, spent_cents: 10000},
    {code: 'OVR', name: 'Over', allocated_cents: 1000, spent_cents: 1500},
  ];
  const daily = {BRK: {'2026-11-16': 16000, '2026-11-24': 2000}, EVT: {'2026-11-25': 9000, '2026-11-17': 1000}};
  const rows = Object.fromEntries(programWeeks(programs, daily, '2026-09-01', '2026-12-23', '2026-11-26').map((r) => [r.code, r]));
  assert.equal(rows.BRK.per_week_cents, 10000);
  assert.equal(rows.BRK.weeks_left, 4);
  assert.equal(rows.BRK.status, 'ok');
  assert.equal(rows.EVT.status, 'high');
  assert.equal(rows.OVR.status, 'over');
  const tight = programWeeks([{code: 'BRK', name: 'B', allocated_cents: 20000, spent_cents: 16000}],
    {BRK: {'2026-11-16': 16000}}, '2026-09-01', '2026-12-23', '2026-11-26')[0];
  assert.equal(tight.status, 'tight');
  assert.equal(programWeeks(programs.slice(0, 1), {}, '2026-09-01', '2026-11-01', '2026-11-26')[0].note, '$400.00 left.');
});
