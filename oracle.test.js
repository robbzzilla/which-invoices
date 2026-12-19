'use strict';
// Independent oracle for small batches: list every bit mask. No DP, BigInt,
// complementary targets, or summing methods from the production code.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { analyze } = require('./match.js');

function compare(values, signs, target) {
  const label = i => 'I' + i;
  const input = [String(target), ...values.map((v, i) => signs[i] + label(i) + ' ' + v)].join('\n');
  const r = analyze(input);
  const solutions = [];
  const uses = values.map(() => 0);
  for (let mask = 0; mask < 2 ** values.length; mask++) {
    const ids = [];
    let sum = 0;
    let valid = true;
    for (let i = 0; i < values.length; i++) {
      const selected = (mask & (1 << i)) !== 0;
      if ((signs[i] === '+ ' && !selected) || (signs[i] === '- ' && selected)) valid = false;
      if (selected) {
        ids.push(label(i));
        sum += values[i];
      }
    }
    if (!valid || sum !== target) continue;
    solutions.push(ids);
    for (let i = 0; i < values.length; i++) if (ids.includes(label(i))) uses[i]++;
  }

  const n = solutions.length;
  assert.equal(r.matches, String(n), input);
  assert.equal(r.status, ['no-match', 'unique'][n] || 'ambiguous', input);
  assert.deepEqual(r.invoices.map(x => x.uses), uses.map(String), input);
  const roles = uses.map(u => !n ? 'unresolved' : u === n ? 'always' : u ? 'sometimes' : 'never');
  assert.deepEqual(r.invoices.map(x => x.role), roles, input);
  assert.equal(r.examples.length, Math.min(n, 2), input);
  for (const x of r.examples) assert.ok(solutions.some(s => s.join() === x.ids.join()), input);

  if (n < 2) {
    assert.equal(r.question, null, input);
    return;
  }
  const worst = uses.map(u => Math.max(u, n - u));
  const best = Math.min(...worst);
  const winner = worst.indexOf(best);
  assert.deepEqual(r.question, {
    id: label(winner), yes: String(uses[winner]), no: String(n - uses[winner]),
    guaranteedRemoved: String(n - best)
  }, input);
  assert.deepEqual(r.examples.map(x => x.answer), [true, false], input);
  for (const x of r.examples) assert.equal(x.ids.includes(r.question.id), x.answer, input);
}

test('3,888 exhaustive comparisons across five invoices of 1–3 dollars and deposits of 0–15', () => {
  for (let code = 0; code < 3 ** 5; code++) {
    const values = Array.from({length: 5}, (_, i) => Math.floor(code / 3 ** i) % 3 + 1);
    for (let target = 0; target <= 15; target++) compare(values, Array(5).fill(''), target);
  }
});

test('600 seeded batches with confirmations, exclusions and repeated amounts', () => {
  let seed = 24018;
  function draw(n) {
    seed = (seed * 48271) % 2147483647;
    return seed % n;
  }
  for (let i = 0; i < 600; i++) {
    const values = Array.from({length: 1 + draw(10)}, () => 1 + draw(15));
    const signs = values.map(() => ['+ ', '- ', '', '', ''][draw(5)]);
    compare(values, signs, draw(values.reduce((a, b) => a + b) + 2));
  }
});
