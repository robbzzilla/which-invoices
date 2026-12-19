'use strict';

(() => {
  const el = id => document.getElementById(id);
  const batch = el('batch');
  const sample = batch.defaultValue;
  const history = [];
  const roleNames = {always: 'Always', sometimes: 'Sometimes', never: 'Never', unresolved: 'Unknown'};
  let result = null;
  let checked = null;
  let fictional = batch.value === sample;

  function item(tag, text, className) {
    const node = document.createElement(tag);
    node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  // Formatting is only for display. Keep the exact digits from the report.
  function number(value) {
    const [whole, part] = value.split('.');
    return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (part ? '.' + part : '');
  }

  function status(text, error = false) {
    result = null;
    checked = null;
    el('report').hidden = true;
    el('notice').textContent = text;
    el('notice').hidden = false;
    el('notice').className = error ? 'error' : '';
    batch.setAttribute('aria-invalid', String(error));
  }

  function showRows() {
    const tbody = el('rows');
    tbody.replaceChildren();
    for (const row of result.invoices) {
      const tr = document.createElement('tr');
      if (result.question?.id === row.id) tr.className = 'selected';
      const id = item('th', row.id);
      id.scope = 'row';
      const included = document.createElement('td');
      const label = row.known === null ? roleNames[row.role] : row.known ? 'Marked in' : 'Marked out';
      included.append(item('span', label, 'badge ' + row.role));
      tr.append(id, item('td', '$' + number(row.amount)), item('td', number(row.uses)), included);
      tbody.append(tr);
    }
  }

  function showExamples() {
    const box = el('witnesses');
    box.replaceChildren();
    el('proof').open = result.status === 'unique';
    el('proof').hidden = !result.examples.length;
    el('proofLabel').textContent = result.question ? 'Compare two possible matches' : 'Matching invoices';
    const amounts = new Map(result.invoices.map(i => [i.id, number(i.amount)]));
    for (const example of result.examples) {
      const section = document.createElement('section');
      const title = result.question ?
        (example.answer ? 'Yes · includes ' : 'No · excludes ') + result.question.id : 'Only combination';
      const parts = example.ids.map(id => id + ' ($' + amounts.get(id) + ')');
      section.append(item('h4', title), item('p', parts.join(' + ') || 'No invoices included'),
        item('p', 'Total $' + number(result.deposit)));
      box.append(section);
    }
  }

  function showDecision() {
    const q = result.question;
    el('decision').dataset.state = result.status;
    el('choices').hidden = !q;
    if (q) {
      const amount = result.invoices.find(row => row.id === q.id).amount;
      el('decisionTag').textContent = 'Best next question';
      el('ask').textContent = 'Was ' + q.id + ' ($' + number(amount) + ') included?';
      el('explain').textContent = 'Either answer removes at least ' + number(q.guaranteedRemoved) +
        (q.guaranteedRemoved === '1' ? ' possibility.' : ' possibilities.') + ' Confirm with the payer before choosing.';
      el('yes').textContent = 'Yes · ' + number(q.yes) + ' left';
      el('no').textContent = 'No · ' + number(q.no) + ' left';
    } else if (result.status === 'unique') {
      el('decisionTag').textContent = 'One combination';
      el('ask').textContent = 'The amounts balance exactly.';
      el('explain').textContent = 'Check the IDs below against independent payment records before posting.';
    } else {
      el('decisionTag').textContent = 'No combination';
      el('ask').textContent = 'These invoices do not add up to the deposit.';
      el('explain').textContent = 'Check for missing rows, fees, partial payments or a mistaken inclusion or exclusion.';
    }
  }

  function check(focus = true) {
    el('undo').hidden = history.length === 0;
    el('context').textContent = (fictional ? 'Fictional example' : 'Local input') +
      (history.length ? ' · ' + history.length + (history.length === 1 ? ' answer' : ' answers') : '');
    try {
      result = InvoiceMatch.analyze(batch.value);
    } catch (e) {
      const reason = e instanceof InvoiceMatch.InputError ? e.message : 'Unable to analyze this batch.';
      status((e.line ? 'Line ' + e.line + '. ' : '') + reason, true);
      if (focus) el('notice').focus();
      return;
    }
    checked = batch.value;
    batch.removeAttribute('aria-invalid');
    el('notice').hidden = true;
    el('report').hidden = false;
    el('totalLabel').textContent = '$' + number(result.deposit) + ' deposit';
    el('count').textContent = result.matches === '1' ? '1 exact match' : number(result.matches) + ' possible matches';
    showDecision();
    showExamples();
    showRows();
    if (focus) {
      el('headline').focus({preventScroll: true});
      el('headline').scrollIntoView({block: window.innerWidth <= 800 ? 'start' : 'nearest'});
    }
  }

  function edited() {
    history.length = 0;
    fictional = batch.value === sample;
    el('context').textContent = fictional ? 'Fictional example' : 'Local input';
    el('undo').hidden = true;
    status('The batch has changed. Check the deposit to see new results.');
  }

  function answer(yes) {
    if (!result || batch.value !== checked) return edited();
    if (!result.question) return;
    history.push(checked);
    // Reuse the input format, including for undo. Preserve earlier confirmations.
    const lines = result.invoices.map(row => {
      const known = row.id === result.question.id ? yes : row.known;
      return (known === null ? '' : known ? '+ ' : '- ') + row.id + ' ' + row.amount;
    });
    batch.value = [result.deposit, ...lines].join('\n');
    check();
  }

  batch.addEventListener('input', edited);
  batch.addEventListener('keydown', event => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      check();
    }
  });
  el('run').onclick = () => check();
  el('yes').onclick = () => answer(true);
  el('no').onclick = () => answer(false);
  el('undo').onclick = () => {
    if (history.length) {
      batch.value = history.pop();
      check();
    }
  };
  el('sample').onclick = () => {
    if (!fictional && batch.value && !window.confirm('Replace your current input with the fictional batch?')) return;
    batch.value = sample;
    fictional = true;
    history.length = 0;
    check();
  };
  el('download').onclick = () => {
    if (!result || batch.value !== checked) return edited();
    const blob = new Blob([JSON.stringify(result, null, 2) + '\n'], {type: 'application/json'});
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'invoice-matches.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  check(false);
})();
