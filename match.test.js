'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { analyze, InputError } = require('./match.js');

const sample = fs.readFileSync(__dirname + '/sample.txt', 'utf8');

test('the example separates unavoidable, ambiguous and impossible invoices', () => {
  const result = analyze(sample);
  assert.equal(result.status, 'ambiguous');
  assert.equal(result.matches, '6');
  assert.deepEqual(result.question, { id: 'INV-405', yes: '3', no: '3', guaranteedRemoved: '3' });
  assert.deepEqual(result.invoices.map(i => i.uses), ['6','2','4','1','3','2','2','1','2','0']);
  assert.equal(result.invoices[0].role, 'always');
  assert.equal(result.invoices[9].role, 'never');
  assert.equal(result.invoices[4].role, 'sometimes');
  for (const mark of ['+ ', '- ']) {
    const answered = analyze(sample.replace('INV-405', mark + 'INV-405'));
    assert.equal(answered.matches, '3');
    assert.equal(answered.question.id, 'INV-402');
  }
  const only = analyze(sample.replace('INV-405', '+ INV-405').replace('INV-402', '+ INV-402'));
  assert.equal(only.status, 'unique');
  assert.deepEqual(only.examples[0].ids, ['INV-401', 'INV-402', 'INV-403', 'INV-405', 'INV-406']);
});

test('one cent matters even at the upper amount boundary', () => {
  const data = '9999999999999999.99\nA 9999999999999999.98\nB 0.01\nC 9999999999999999.99';
  const result = analyze(data);
  assert.equal(result.matches, '2');
  assert.deepEqual(result.examples.map(x => x.ids), [['A', 'B'], ['C']]);
  assert.equal(analyze('0.30\nx 0.10\ny 0.20').status, 'unique');
  assert.equal(analyze('0.31\nx 0.10\ny 0.20').status, 'no-match');
});

test('no match has no invented recommendation or vacuously required invoices', () => {
  for (const data of ['1\n+ A 2', '3\n- A 3', '9\nA 4\nB 6', '1\nA 2\nB 2', '0\n+ A 1']) {
    const r = analyze(data);
    assert.deepEqual([r.status, r.matches, r.question, r.examples], ['no-match', '0', null, []]);
    assert.ok(r.invoices.every(x => x.role === 'unresolved' && x.uses === '0'));
  }
});

test('zero target, all exclusions, all selected and confirmed inputs', () => {
  assert.deepEqual(analyze('0\nA 0.01').examples, [{answer: null, ids: []}]);
  assert.deepEqual(analyze('0\n- A 1').examples[0].ids, []);
  assert.deepEqual(analyze('4\n+ A 1\nB 3\n- C 4').examples[0].ids, ['A', 'B']);
  assert.deepEqual(analyze('4\n+ A 4\n- B 4').examples[0].ids, ['A']);
  assert.deepEqual(analyze('5\nB 3\nA 2').examples[0].ids, ['A', 'B']);
});

test('complement counts preserve evidence, witnesses and the best question', () => {
  const result = analyze('19\n+ A 10\nZ 1\nB 1\nM 8\n- N 9');
  assert.equal(result.question.id, 'B');
  assert.deepEqual(result.examples, [
    {answer: true, ids: ['A', 'B', 'M']},
    {answer: false, ids: ['A', 'M', 'Z']}
  ]);
  assert.deepEqual(result.invoices.map(i => i.known), [true, null, null, false, null]);
});

test('200 equal amounts are distinct, with exact counts above 2^53', () => {
  const lines = Array.from({ length: 200 }, (_, i) => 'R' + i + ' 1.00');
  const r = analyze('100\n' + lines.join('\n'));
  // Compute binomial(200, 100) directly, independently of the solver.
  let choose = 1n;
  for (let i = 1n; i <= 100n; i++) choose = choose * (100n + i) / i;
  assert.equal(r.matches, String(choose));
  assert.ok(r.invoices.every(x => x.uses === String(choose / 2n)));
  assert.equal(r.question.id, 'R0');
  assert.ok(r.examples.every(x => x.ids.length === 100));
  assert.equal(JSON.parse(JSON.stringify(r)).matches, String(choose));
});

test('row permutations and harmless formatting leave the entire report unchanged', () => {
  const [deposit, ...rows] = sample.trim().split('\n');
  const reversed = [deposit, ...rows.reverse()].map(x => '\t' + x.replace(' ', '\t') + '  ').join('\r');
  assert.deepEqual(analyze(reversed), analyze(sample));
});

test('a huge numeric target with few states needs no dense array', () => {
  const r = analyze('4000000000000000\nA 0.01\nB 4000000000000000\nC 4000000000000000');
  assert.equal(r.matches, '2');
  assert.equal(r.question.id, 'B');
});

test('both resource limits fail explicitly and a later small batch still works', () => {
  const powers = n => Array.from({ length: n }, (_, i) => 'P' + i + ' ' + (2 ** i));
  function limited(lines) {
    assert.throws(() => analyze(lines.join('\n')), e =>
      e instanceof InputError && e.code === 'COMPLEXITY');
  }
  limited(['131072', ...powers(19)]);
  limited(['65535', ...powers(16),
    ...Array.from({ length: 55 }, (_, i) => 'Q' + i + ' 1250')]);
  assert.equal(analyze('1\nA 1').status, 'unique');
});
