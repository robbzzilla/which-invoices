'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { analyze, MAX_BYTES } = require('./match.js');

function run(args, input) {
  const p = spawnSync(process.execPath, ['run.js', ...args],
    {cwd: __dirname, input, encoding: 'utf8', timeout: 10000});
  assert.ifError(p.error);
  return p;
}

test('same report from public file, stdin, dash and API', () => {
  const data = readFileSync(__dirname + '/sample.txt', 'utf8');
  const expected = analyze(data);
  for (const p of [run(['sample.txt']), run([], data), run(['-'], '\ufeff' + data)]) {
    assert.equal(p.status, 0);
    assert.equal(p.stderr, '');
    assert.deepEqual(JSON.parse(p.stdout), expected);
  }
  assert.equal(JSON.parse(run([], '2\nI 3').stdout).status, 'no-match');
  assert.match(run(['--help']).stdout, /node run\.js/);
});

test('errors use a distinct stream and exit code without echoing the input', () => {
  const limits = ['131072', ...Array.from({length:19}, (_, i) => 'A' + i + ' ' + 2 ** i)];
  for (const [args, input, code, line = null] of [
    [[], '', 'EMPTY'], [[], Buffer.from([0xff,0xfe]), 'ENCODING'],
    [['-'], '0\nPrivateRow 1.239', 'AMOUNT', 2],
    [['-'], '1\nX 1'.padEnd(MAX_BYTES + 1), 'SIZE'],
    [['-'], limits.join('\n'), 'COMPLEXITY'],
    [['missing-fixture-000.txt'], '', 'IO'], [['a', 'b'], '', 'USAGE']
  ]) {
    const p = run(args, input);
    assert.equal(p.status, code === 'COMPLEXITY' ? 3 : 2);
    assert.equal(p.stdout, '');
    const err = JSON.parse(p.stderr).error;
    assert.equal(err.code, code);
    assert.equal(err.line, line);
    assert.doesNotMatch(p.stderr, /PrivateRow|missing-fixture| at Object/);
  }
});
