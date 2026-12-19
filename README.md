# Which Invoices Fit?

**Code Olympics Winter 2026 · Precision**

A deposit of **$684.95** lands with no remittance note. Ten invoices could
belong to that payer. Six combinations balance to the cent. Which invoice
should you ask about first?

Open `index.html` to try the fictional batch. Expand **Compare two possible
matches**. Both lists total $684.95. One contains INV-405 and one does not.
Choose **Yes** for INV-405 and then **Yes** for INV-402. Six possibilities
become three and then one. **Undo last answer** lets you explore the other
branch.

| What the sample establishes | Why it matters |
| --- | --- |
| INV-401 appears in 6 of 6 combinations. | It is required under the assumptions. |
| INV-410 appears in 0 of 6. | Its amount cannot fit with the other rows. |
| INV-405 appears in 3 of 6. | A yes or a no rules out at least three combinations. |
| INV-404 appears in 1 of 6. | A no would rule out only one. |

This tool checks arithmetic. Verify any allocation with the payer. It cannot
establish that money settled.

## Run

The browser app and CLI share one solver. No packages, build step, account
or API keys. Use a modern browser with BigInt or Node.js 20 or later.

- For the browser, open the extracted `index.html` with its adjacent scripts and
  stylesheet. If local scripts are disabled, use a static web server or
  the CLI. **Save JSON** creates a report on your device.
- For a terminal, run `node run.js sample.txt` or pipe a batch to `node run.js -`.
- **Run the tests from the repository root.**

```sh
node --test
```

The app makes no outbound requests for your input. Use anonymous labels.
Saved JSON includes invoice IDs and amounts. Keep real records private.

## Input

```text
125.00
+ INV-A 25.00
INV-B 100.00
INV-C 100.00
- INV-D 125.00
```

The first nonblank line is the deposit. Each later line is one ID and
one amount. A separate `+` fixes an invoice in the payment. A separate
`-` fixes it out. Unmarked IDs are undecided. The example has two possible
matches, A with B or A with C. Equal amounts remain distinct.

* Use USD, up to 16 whole digits with zero, one or two decimal places.
  Write `0.50` for fifty cents. The deposit may be zero. Invoices must
  be positive. No currency marks, thousands separators, exponents or rounding.
* IDs are unique and case-sensitive, 1–32 ASCII characters. Start with a
  letter or digit. Dots, underscores and hyphens are allowed afterward.
* Separate fields with spaces or tabs. Use UTF-8 with an optional initial
  BOM and LF, CRLF or CR line breaks. Only plain ASCII is accepted after
  the BOM. Blank lines are ignored.
* Use one complete group of 1–200 invoices, up to 65,536 bytes of text.
  Browser text areas normalize line endings. No fees, credits, partial
  payments, adjustments, currency exchange or repeated use of an invoice.

## What the report means

A successfully analyzed batch exits **0**, including when no combination
works. A zero deposit can have a unique empty allocation. Each row shows
how often it occurs across all matches. Amounts and counts are decimal
strings so even very large integers survive a JSON round trip.

| Status | Result |
| --- | --- |
| `unique` | One example gives the only set of invoice IDs. |
| `ambiguous` | Two examples show a valid set for each answer to the best next question. |
| `no-match` | Zero combinations. Every row is unresolved. Recheck the inputs and assumptions. |

A bad input or file read exits **2** with a JSON error on stderr and a
line number where available. A work limit exits **3** without a partial
answer. Unexpected internal failures use exit **1**.

## How it works

1. Parse money as integer cents using `BigInt`. Subtract confirmed invoices
   and set aside exclusions. If the amount left exceeds the available
   total, or is negative, there is no match.
2. Count reachable totals. Start with one way to make zero. For each
   invoice, keep the old totals and add its value once to each old total.
   Copy the old counts before making additions so an invoice cannot
   appear twice. For a large deposit it can be cheaper to count the
   omitted invoices. Each omitted set has exactly one included complement.
3. Count the matches that use each ID. Suppose invoice A is worth 5.
   Let F(s) count all ways to make s and G(s) count ways without A.
   Each set either omits A or adds A to a set worth five less, so
   **F(s) = G(s) + G(s − 5)**. To count sets that use A at 12, find
   G(7) = F(7) − G(2) = F(7) − F(2). Stop when the next sum is negative
   or unreachable. Equal-value IDs have equal counts but keep their own
   identities.
4. Pick the question minimizing the larger of the yes and no counts.
   Break ties by ASCII ID order. This limits the worst case after one
   answer. It makes no probability assumption or promise about the fewest
   questions over a whole conversation.
5. For examples, leave the chosen invoice aside. Save the first way to
   reach each subtotal using the rest. Walk backward from the requested
   amount for a no and from that amount minus the invoice for a yes.
   Reverse inclusion when counting complements, then restore confirmed IDs.

After sorting n invoice IDs in O(n log n), let S be the number of distinct
reachable totals. Expected time for the solver is O(nS) with map lookups.
Space is O(S + n), apart from integer bit costs and input/output. S can grow exponentially. The first pass stops
above 120,000 reachable totals or 3,000,000 prior-total visits. When a
limit is reached, supply confirmed evidence or a smaller independently
complete batch. Splitting a payment arbitrarily can discard valid matches.

## Reproduce the checks

| File | What it exercises |
| --- | --- |
| `parse.test.js` | Exact cents, BOMs, ambiguous formatting, duplicate IDs, unusual characters, size and row boundaries. |
| `match.test.js` | Sample decisions, complements, no solution, identical amounts, large totals, permutations and both work limits. |
| `oracle.test.js` | Independent enumeration of all subsets for 3,888 exhaustive cases and 600 seeded cases. Checks counts, roles, optimal questions and the actual example sets. |
| `cli.test.js` | File and pipe input, malformed bytes, JSON output, error streams and exit codes. |

For a manual browser check, change a row. The old report disappears.
Duplicate an ID and select **Check deposit** to see the line number.
Load the example again, answer **No**, then undo. Save the six-match
report and compare its JSON with `node run.js sample.txt`.

## AI disclosure

OpenAI Codex designed the approach, wrote the implementation,
fixtures, tests and documentation, and ran the automated and browser
checks. All sample IDs and amounts are fictional. This project is
independent of any commercial software and uses no private records.
