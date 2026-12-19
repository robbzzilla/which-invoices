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

  // Each value counts identity-distinct subsets of the processed rows.
  // Freeze the previous layer so a row cannot pay for itself twice.
  function counts(rows, target) {
    const ways = new Map([[0n, 1n]]);
    let visits = 0;
    for (const { amount } of rows) {
      if (amount > target) continue;
      visits += ways.size;
      if (visits > 3000000) tooLarge();
      for (const [sum, count] of Array.from(ways)) {
        const next = sum + amount;
        if (next > target) continue;
        ways.set(next, (ways.get(next) || 0n) + count);
        if (ways.size > 120000) tooLarge();
      }
    }
    return ways;
  }

  function tooLarge() {
    throw new InputError('COMPLEXITY',
      'Too many candidate totals. Confirm specific invoices or check a smaller complete batch.');
  }

  // F(s) counts all subsets, G(s) those excluding one particular invoice of value a.
  // F(s) = G(s) + G(s-a). The count including that invoice is G(target-a).
  function including(ways, target, amount) {
    let answer = 0n;
    let sign = 1n;
    for (let sum = target - amount; sum >= 0n; sum -= amount) {
      const all = ways.get(sum);
      if (!all) break; // G(sum) is zero too. No need to scan a huge empty gap.
      answer += sign * all;
      sign = -sign;
    }
    return answer;
  }

  // Remove the question row, then keep just the first way to reach each sum.
  // Both answers use this same map. Its states are a subset of the first pass.
  function examples(rows, open, target, invert, ask) {
    const path = new Map([[0n, null]]);
    for (const row of open) {
      if (row.id === ask || row.amount > target) continue;
      for (const sum of Array.from(path.keys())) {
        const next = sum + row.amount;
        if (next <= target && !path.has(next)) path.set(next, row);
      }
    }
    const question = open.find(row => row.id === ask);
    return (ask ? [true, false] : [null]).map(answer => {
      const picked = new Set();
      let sum = target;
      if (question && answer !== invert) {
        picked.add(ask);
        sum -= question.amount;
      }
      while (sum > 0n) {
        const row = path.get(sum);
        picked.add(row.id);
        sum -= row.amount;
      }
      const ids = rows.filter(row => row.known ?? (picked.has(row.id) !== invert))
        .map(row => row.id);
      return { answer, ids };
    });
  }

  function analyze(text) {
    const { deposit, rows } = parse(text);
    const open = rows.filter(row => row.known === null);
    let remaining = deposit;
    let available = 0n;
    for (const row of rows) {
      if (row.known === true) remaining -= row.amount;
      if (row.known === null) available += row.amount;
    }

    // Choosing a subset and choosing its complement are in one-to-one correspondence.
    // Count the smaller total, then translate everything back to included invoices.
    const invert = remaining > available - remaining;
    const target = invert ? available - remaining : remaining;
    const ways = target < 0n ? new Map() : counts(open, target);
    const total = ways.get(target) || 0n;
    const cache = new Map();
    let question = null;
    let balance = 0n;
    const invoices = rows.map(({ id, amount, known }) => {
      let uses = known ? total : 0n;
      if (total && known === null) {
        if (!cache.has(amount)) cache.set(amount, including(ways, target, amount));
        uses = invert ? total - cache.get(amount) : cache.get(amount);
      }
      const other = total - uses;
      const smaller = uses < other ? uses : other;
      // Maximize the smaller side, so even the less helpful answer eliminates it.
      // Rows are in ID order. Keep the first question on ties.
      if (smaller > balance) {
        balance = smaller;
        question = { id, yes: String(uses), no: String(other), guaranteedRemoved: String(smaller) };
      }
      const role = !total ? 'unresolved' : !uses ? 'never' : !other ? 'always' : 'sometimes';
      return { id, amount: dollars(amount), known, uses: String(uses), role };
    });
    const status = !total ? 'no-match' : total === 1n ? 'unique' : 'ambiguous';
    return {
      status, deposit: dollars(deposit), matches: String(total), invoices, question,
      examples: total ? examples(rows, open, target, invert, question?.id) : []
    };
  }

  return { parse, dollars, analyze, InputError, MAX_BYTES };
})();

if (typeof module === 'object') module.exports = InvoiceMatch;
