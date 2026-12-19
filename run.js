#!/usr/bin/env node
'use strict';
const { createReadStream } = require('node:fs');
const { analyze, InputError, MAX_BYTES } = require('./match.js');

async function readBatch(input) {
  const chunks = [];
  let size = 0;
  for await (const chunk of input) {
    size += chunk.length;
    if (size > MAX_BYTES) throw new InputError('SIZE', 'Batch exceeds 65,536 bytes.');
    chunks.push(chunk);
  }
  try {
    // Leave an optional BOM for the shared parser. Never replace unreadable bytes.
    return new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(Buffer.concat(chunks));
  } catch {
    throw new InputError('ENCODING', 'Expected UTF-8 text.');
  }
}

async function main(args) {
  if (args.length === 1 && args[0] === '--help') {
    console.log('node run.js [path|-]\nFirst line: USD deposit. Following lines: ID amount.');
    console.log('Optional prefixes: + for confirmed in, - for confirmed out. Separate with spaces.');
    console.log('Exit 0 for all complete analyses. Exit 2 for input errors. Exit 3 for work limits.');
    return;
  }
  if (args.length > 1) throw new InputError('USAGE', 'Pass one file or use - for standard input.');
  const file = args[0];
  const input = !file || file === '-' ? process.stdin : createReadStream(file, {end: MAX_BYTES});
  let text;
  try {
    text = await readBatch(input);
  } catch (error) {
    if (error instanceof InputError) throw error;
    throw new InputError('IO', 'Could not read that input. Check the file or stream.');
  }
  const result = analyze(text);
  console.log(JSON.stringify(result, null, 2));
}

main(process.argv.slice(2)).catch(error => {
  const problem = error instanceof InputError ? error :
    new InputError('INTERNAL', 'Analysis did not finish.');
  const { code, message, line } = problem;
  console.error(JSON.stringify({error: {code, message, line}}));
  process.exitCode = code === 'INTERNAL' ? 1 : code === 'COMPLEXITY' ? 3 : 2;
});
