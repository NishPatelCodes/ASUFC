const test = require('node:test');
const assert = require('node:assert/strict');
const {csvCell, toCsv, csvDollars} = require('../.test-build/csv.cjs');

test('csv cells neutralise spreadsheet formulas in untrusted text', () => {
  for (const bad of ['=SUM(A1)', '+1', '-2+3', '@cmd', '\tx', '\rx'])
    assert.equal(csvCell(bad).replace(/^"|"$/g, '').startsWith("'"), true, bad);
  assert.equal(csvCell('Fictional Bakery'), 'Fictional Bakery');
  assert.equal(csvCell('a, "b"'), '"a, ""b"""');
  assert.equal(csvCell(-12.5), '-12.5');
  assert.equal(csvCell(null), '');
});

test('csv rows use CRLF and dollars from cents', () => {
  assert.equal(toCsv(['A', 'B'], [['x', csvDollars(1234)]]), 'A,B\r\nx,12.34\r\n');
});
