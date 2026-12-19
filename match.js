'use strict';

// Keep the browser and command line on exactly the same parser and solver.
const InvoiceMatch = (() => {
  const MAX_BYTES = 65536;
  const MAX_ROWS = 200;

  class InputError extends Error {
    constructor(code, message, line = null) {
      super(message);
      this.name = 'InputError';
      this.code = code;
      this.line = line;
    }
  }

  function cents(token, line) {
    const parts = /^([0-9]{1,16})(?:\.([0-9]{1,2}))?$/.exec(token);
    if (!parts) {
      throw new InputError('AMOUNT',
        'Use dollars with 1–16 digits and at most two decimal places, like 32.50.', line);
    }
    return BigInt(parts[1] + (parts[2] || '').padEnd(2, '0'));
  }

  function dollars(value) {
    const digits = value.toString().padStart(3, '0');
    return digits.slice(0, -2) + '.' + digits.slice(-2);
  }

  function parse(text) {
    if (typeof text !== 'string') throw new InputError('TEXT', 'Expected text.');
    if (text.length > MAX_BYTES || new TextEncoder().encode(text).length > MAX_BYTES) {
      throw new InputError('SIZE', 'Batch exceeds 65,536 bytes. Use a smaller complete batch.');
    }

    const lines = text.replace(/^\uFEFF/, '').split(/\r\n?|\n/);
    const ids = new Set();
    const rows = [];
    let deposit = null;

    for (let i = 0; i < lines.length; i++) {
      const line = i + 1;
      if (/[^\x20-\x7e\t]/.test(lines[i])) {
        throw new InputError('CHARACTER', 'Use plain ASCII characters, tabs and line breaks.', line);
      }
      const fields = lines[i].trim().split(/[ \t]+/);
      if (!fields[0]) continue;
      if (deposit === null) {
        if (fields.length !== 1) {
          throw new InputError('DEPOSIT', 'Put just the deposit amount on the first line.', line);
        }
        deposit = cents(fields[0], line);
        continue;
      }
      if (rows.length === MAX_ROWS) {
        throw new InputError('ROWS', 'At most 200 invoices are supported.', line);
      }
      let known = null;
      if (fields[0] === '+' || fields[0] === '-') known = fields.shift() === '+';
      if (fields.length !== 2) {
        throw new InputError('ROW', 'Use an invoice ID and amount. Separate + or - with a space.', line);
      }
      const [id, token] = fields;
      if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,31}$/.test(id)) {
        throw new InputError('ID', 'Use 1–32 letters, digits, dots, hyphens or underscores. Start with a letter or digit.', line);
      }
      if (ids.has(id)) throw new InputError('DUPLICATE', 'Each invoice ID must occur once.', line);
      ids.add(id);
      const amount = cents(token, line);
      if (!amount) throw new InputError('ZERO', 'An invoice must be greater than zero.', line);
      rows.push({ id, amount, known });
    }
    if (deposit === null || !rows.length) {
      throw new InputError('EMPTY', 'Enter a deposit and at least one invoice.');
    }
    rows.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    return { deposit, rows };
  }

  return { parse, dollars, InputError, MAX_BYTES };
})();

if (typeof module === 'object') module.exports = InvoiceMatch;
