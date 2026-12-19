'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parse, dollars, InputError, MAX_BYTES } = require('./match.js');

function rejects(text, code, line = null) {
  assert.throws(() => parse(text), error =>
    error instanceof InputError && error.code === code && error.line === line);
}

test('exact cents well beyond Number.MAX_SAFE_INTEGER', () => {
  const { deposit, rows } = parse('9999999999999999.99\nA 90071992547409.93');
  assert.equal(deposit, 999999999999999999n);
  assert.equal(rows[0].amount, 9007199254740993n);
  assert.equal(dollars(rows[0].amount), '90071992547409.93');
  for (const [token, expected] of [['00', '0.00'], ['1', '1.00'], ['0.1', '0.10'], ['0.01', '0.01']]) {
    assert.equal(dollars(parse(token + '\nA 1').deposit), expected);
  }
});

test('BOM, blank lines, tabs, CR, LF and CRLF work without losing line numbers', () => {
  const input = '\ufeff \r\n  0.30 \t\n+ A.1\t0.10\r- a_1  3\r\nB-9 0.20';
  assert.deepEqual(parse(input), {
    deposit: 30n, rows: [
      { id: 'A.1', amount: 10n, known: true },
      { id: 'B-9', amount: 20n, known: null },
      { id: 'a_1', amount: 300n, known: false }
    ]
  });
  rejects(input + '\n\r\nA.1 1', 'DUPLICATE', 7);
});

test('duplicate identity is an error, including contradictory confirmations', () => {
  rejects('5\n+ A 5\n- A 4', 'DUPLICATE', 3);
  const ids = ['x'.repeat(32), 'A', 'a', 'toString', 'constructor', '0'];
  assert.equal(parse('1\n' + ids.map(id => id + ' 1').join('\n')).rows.length, ids.length);
  for (const id of ['a'.repeat(33), '+A', '_A', 'a,b', '<img>', '.A', '=A']) {
    rejects('1\n' + id + ' 1', 'ID', 2);
  }
});

test('no rounding, silent locale conversion or exponent interpretation', () => {
  for (const token of ['.50', '1.', '-1', '+1', '$2', '1,25', '1e2', '0x01', '0.005',
    'Infinity', 'NaN', '1,000', '1'.repeat(17)]) {
    rejects(token + '\nA 1', 'AMOUNT', 1);
    rejects('1\nA ' + token, 'AMOUNT', 2);
  }
  rejects('0\nA 0.00', 'ZERO', 2);
});

test('bad structure and hidden characters fail at the offending line', () => {
  rejects(null, 'TEXT');
  for (const input of ['', '\n\t', '32\n\n', '\ufeff']) rejects(input, 'EMPTY');
  rejects('A 20\nB 20', 'DEPOSIT', 1);
  for (const row of ['A', 'A 1 A 1', '+ 5', '-- A 2', 'A 1 #paid']) {
    rejects('1\n' + row, 'ROW', 2);
  }
  for (const char of ['\0', '\u007f', '\u00a0', '\u200b', '\u2028', '\ufeff', '\u202e', 'Ａ', '🧾']) {
    rejects('1\nB' + char + ' 1', 'CHARACTER', 2);
  }
});

test('byte and row ceilings reject oversize input without truncation', () => {
  const batch = '0\nA 1'.padEnd(MAX_BYTES, ' ');
  assert.equal(parse(batch).rows.length, 1);
  rejects(batch + ' ', 'SIZE');
  rejects(batch.slice(0, -1) + 'é', 'SIZE');
  const rows = Array.from({ length: 201 }, (_, i) => i + ' 1');
  assert.equal(parse('0\n' + rows.slice(1).join('\n')).rows.length, 200);
  rejects('0\n' + rows.join('\n'), 'ROWS', 202);
});
