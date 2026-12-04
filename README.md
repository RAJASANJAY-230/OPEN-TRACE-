# OPEN TRACE

**Funding archaeology for open source.** Enter who contributed to an open-source
project, decide how much each person's work counted, and see exactly how the
money divides — with every number traceable back to a judgement you made.

The core question OPEN TRACE answers: *a fund is being split across several
organisations and dozens of developers. Who gets what, and why does that split
hold up?* You supply the pool, the organisations, the developers, and a rating
for each developer's activity and impact. The application derives every rupee,
sub-rupee remainder included, and shows the arithmetic behind it.

Blockchain explorers show you wallet transfers. Repository tools show you commits
and dependencies. Neither reconstructs the complete economic story that connects
grants, treasuries, contributors and critical software dependencies. OPEN TRACE
is an evidence and analysis application that puts those pieces in one trace and
keeps the provenance of every link explicit.

> **This is not a payments product.** OPEN TRACE never holds funds, never signs or
> sends a transaction, never asks for a private key or seed phrase, and does not
> deploy contracts. A proposed allocation is a *plan*. A blockchain transaction can
> prove that a transfer happened; it cannot prove that a person's work was good.

---

## Contents

- [Quick start](#quick-start)
- [What you can do](#what-you-can-do)
- [Provenance rules](#provenance-rules) — the core of the product
- [Allocation formula](#allocation-formula)
- [Dependency analysis and risk simulation](#dependency-analysis-and-risk-simulation)
- [Optional EVM verification](#optional-evm-verification)
- [Environment configuration](#environment-configuration)
- [Data model and local persistence](#data-model-and-local-persistence)
- [Imports and exports](#imports-and-exports)
- [Demo data limitations](#demo-data-limitations)
- [Testing](#testing)
- [Assumptions](#assumptions)
- [Project structure](#project-structure)

---

## Quick start

Requires Node 20+ (developed and tested on Node 22).

```bash
npm install
npm run dev        # http://localhost:5173
```

Production build and local preview:

```bash
npm run build      # type-check + bundle to dist/
npm run preview    # serve the built app
```

Other scripts:

```bash
npm test           # run the full test suite (Vitest)
npm run test:watch # watch mode
npm run typecheck  # tsc project build, no emit
```

The app starts with three fictional sample projects and needs **no configuration
and no network access** to be fully usable. EVM verification is an optional extra.

---

## What you can do

**Nothing is pre-filled.** A first run opens directly on the guided setup, with
no sample numbers loaded. Examples exist, but you have to ask for them, and they
are labelled as fictional everywhere they appear.

| Journey | Where |
| --- | --- |
| Enter a pool, organisations and developers from scratch | **New distribution** in the header → guided four-step setup |
| Search and open an example project | Project picker in the header, after loading examples from setup |
| Inspect funding, treasury, organisations, contributors, dependencies | **Overview** and **Trace Map** |
| Add or edit every record by hand | **Project Data** (funding, wallets, organisations, contributors) |
| Import a dependency graph | **Project Data → Dependencies** |
| Review the proposed allocation and payout plan | **Contributors** (with CSV export) |
| Run a maintenance-risk counterfactual and generate a report | **Risk & Report** |
| Restore a backup, import contributors via CSV | **New project** |

### The guided setup

Four steps, in the order the information actually exists:

1. **The pool** — the amount being distributed, and its currency.
2. **Organisations** — a count. Typing “5” materialises five real, named
   organisations.
3. **Developers** — how many people each organisation brought.
4. **Contribution** — activity and impact per developer, with a live preview of
   the resulting split that updates as you type.

The counts in steps 2 and 3 are only a convenience. They immediately become real
rows, and every total downstream is computed from those rows — so the displayed
headcount can never disagree with the ledger.

### The three graph modes

The **Trace Map** is the primary visual surface. Each mode answers a different
question, and every node and edge is clickable to open the evidence inspector.

1. **Money flow** — source wallet → treasury → organisation → contributor.
   Executed transfers, documented claims and proposed allocations are drawn with
   different line styles and labelled with their provenance.
2. **Contributions** (the default view) — a true radial layout: the project sits
   at the centre, organisations ring it, and each organisation's developers fan
   outward in their own angular wedge. Wedge size follows the organisation's
   score, so the organisation that earned the most is also the most visually
   prominent. Large organisations collapse to a clickable “+N more” node; every
   individual contributor remains one click away.

   The geometry is unit-tested, not eyeballed: the project must be centred, all
   organisations must sit on one ring, every developer must be farther out than
   its organisation, and no two nodes may share a coordinate.
3. **Dependencies** — the project and its direct/transitive packages, with
   funding status on each node and a focus filter for a single dependency.

### Keyboard and accessibility

- Every control is reachable by keyboard and shows a visible focus ring.
- Provenance is always conveyed as **text plus a shape mark**, never colour alone
  (WCAG 1.4.1).
- Tables use real `<table>` semantics; form inputs have associated labels and
  `aria-invalid` / `role="alert"` error states.
- The graph canvas has an `aria-label` describing the current mode and project.

---

## Provenance rules

Every edge carries exactly one of three labels. The rules below are enforced in
code (`src/lib/provenance.ts`) and covered by tests, not just documented here.

| Label | Earned when | What it proves |
| --- | --- | --- |
| **On-chain verified** | A transaction **and its receipt** were fetched from a configured EVM RPC, and the receipt status is `success`. | A transfer occurred. Not *why*, and not what work it funded. |
| **Source verified** | A public `https://` document is cited and has been explicitly reviewed. | A claim was documented. Documentation is not chain proof. |
| **Inferred** | Anything manually entered or calculated, or an evidence record that cannot meet the two rules above. | A hypothesis. Treat it as a lead, not a fact. |

Automatic downgrades (all tested):

- A record claiming `on-chain` with **no live verification in this session**
  becomes **Inferred**.
- A record claiming `source` **without a usable `http(s)` URL** becomes
  **Inferred**.
- An edge with **no evidence attached at all** is **Inferred**.
- A **reverted** transaction never counts as verified.
- Demo records keep `simulated: true`, rendering as
  **`Demo · On-chain verified (simulated)`** with a `DEMO` tag — and are drawn
  dashed so they cannot be confused with a solid executed transfer.

### The inspector answers five questions

Clicking any edge shows, in order: what the relationship is; how strong the
evidence is; exactly what supports it (record, source URL, transaction hash,
from/to, value, block); what calculation or assumption produced any number; and
when it was recorded.

### Demo labelling

Any project with `isSample: true` shows a persistent banner:
**“Demo data — simulated, not live chain evidence”**. Demo transaction hashes use
the reserved `demo-simulated:` prefix and demo wallets use the `0xDEMO…` prefix,
which is *not* a valid 20-byte EVM address. Tests assert that no sample data can
ever produce a plausible live address or hash.

---

## Allocation formula

The contribution-weighted allocation is a **transparent planning model**. It is
labelled Inferred / proposed everywhere, because the inputs are human judgements.

**Weights**

| Activity | Weight | | Impact | Multiplier |
| --- | --- | --- | --- | --- |
| Active | 1.00 | | High | 1.50 |
| Moderate | 0.65 | | Standard | 1.00 |
| Limited / occasional | 0.30 | | Low | 0.60 |

**Arithmetic**

```
contributor score    = activity weight × impact multiplier
organisation score   = Σ eligible contributor scores
proposed allocation  = planning pool × contributor score ÷ total eligible score
organisation total   = Σ its contributors' proposed allocations
```

So an Active / High contributor scores 1.50 and a Limited / Low contributor
scores 0.18 — a ratio of 8.33 : 1.

**Money handling**

- All amounts are **integer minor units** (paise / cents), stored as decimal
  strings and computed with `BigInt`. No float arithmetic touches money.
- Scores are held as integers out of 10,000 (`active × high = 15,000`), so the
  division is exact integer arithmetic.
- Rounding uses the **largest-remainder method**: floor every exact share, then
  distribute the leftover minor units one at a time to the largest remainders.
  The ledger therefore sums **exactly** to the pool, verified by a test that
  sweeps hundreds of awkward pool sizes. Ties break deterministically by
  organisation name, then contributor name, then id.
- Different currencies are never combined. Each figure carries its currency and
  the UI states it.

**Payment status** is deliberately conservative:

| Status | Meaning |
| --- | --- |
| **Planned** | A proposed allocation. Nothing has been paid. |
| **Needs wallet / details** | Allocated, but no wallet is on file, so it cannot be paid. Still shown in the ledger. |
| **Reported paid** | A payout record exists but is not backed by a verified transaction. |
| **Paid — on-chain verified** | A payout record points at a transaction whose receipt was verified. |

A contributor is **never** shown as paid on the strength of an allocation alone.

---

## Dependency analysis and risk simulation

### Supported import formats

1. **`package.json`** — direct dependencies only. The UI says so; it does not
   pretend to know the transitive tree from that file.
2. **`package-lock.json`** — lockfile v2/v3 via the `packages` table
   (direct **and** transitive, with nested duplicates resolved nearest-first),
   or legacy v1 via the `dependencies` tree.
3. **Documented JSON graph**:

   ```json
   {
     "format": "open-trace-graph@1",
     "root": "aurora-ledger",
     "packages": [
       { "name": "aurora-ledger", "version": "4.2.0" },
       { "name": "bytecode-trie", "version": "3.1.0" }
     ],
     "edges": [
       { "from": "aurora-ledger", "to": "bytecode-trie", "range": "^3.0.0" }
     ]
   }
   ```

   `nodes`/`links` are accepted as aliases for `packages`/`edges`, and
   `source`/`target` for `from`/`to`. The format is auto-detected from the file
   name, then from the JSON shape.

### Metrics

- **Depth** — shortest path length from the project root (edges, not nodes).
- **Dependents** — the number of *distinct* packages that transitively depend on
  a package. Computed by reachability over the reverse graph, with cycles
  handled and a package never counted as its own dependent.
- **Reach** (0–1) — `log10`-scaled share of downstream dependents, plus a
  direct-dependency bump. A triage heuristic, not a vulnerability score.

### Funding status — what is and is not claimed

| Status | Condition |
| --- | --- |
| **Funding unknown** | No documented funding figure. Explicitly *not* called underfunded. |
| **Insufficient evidence** | Funding is documented but no maintenance need was supplied. |
| **Underfunded** | Both figures exist and documented funding is below estimated need. |
| **Funded** | Documented funding meets or exceeds estimated need. |

Coverage is `documented funding ÷ estimated annual maintenance need`, capped at 1.

### Counterfactual simulation

One control: **maintenance-capacity reduction**, 0–90%.

```
risk before = reach × (1 − coverage)
risk after  = reach × (1 − coverage × (1 − reduction))
```

Results are labelled **heuristic / inferred** and every assumption is listed next
to the output, including the affected downstream packages. With **unknown
coverage** the risk cannot move on evidence, so it stays at the reach-only value
and the UI says so rather than inventing a funding gap.

---

## Optional EVM verification

**Project Data → Chain verification** lets you paste a transaction hash and read
its chain ID, transaction, receipt status, from/to, value, block, gas used and
block time. ERC-20 `Transfer` logs are decoded and listed with their **raw** token
units (decimals are not read from the token contract, so the UI tells you not to
convert them).

- Everything is **read-only**. There is no key input, no signing and no sending
  anywhere in the codebase.
- If no RPC is configured the panel is disabled and explains how to enable it.
  Nothing in the app will claim on-chain verification without it.
- A configured `VITE_EVM_CHAIN_ID` causes verification to **refuse** a
  transaction whose chain differs from the expected one.
- A verified transaction can be attached to the project, which creates both the
  transaction record and an `on-chain` evidence record with the hash as its
  reference.
- **Historical address indexing is not implemented.** OPEN TRACE does not scan a
  chain for an address's history; you add or verify individual transactions. The
  README says so, and the UI never implies otherwise.

---

## Environment configuration

Copy `.env.example` to `.env` (or `.env.local`) and restart the dev server.

| Variable | Required | Purpose |
| --- | --- | --- |
| `VITE_EVM_RPC_URL` | No | Read-only `https://` RPC for transaction verification. Blank disables it. |
| `VITE_EVM_EXPLORER_URL` | No | Explorer base URL for "view on explorer" links (e.g. `https://etherscan.io`). |
| `VITE_EVM_CHAIN_LABEL` | No | Human label shown in the UI (e.g. `Ethereum mainnet`). |
| `VITE_EVM_CHAIN_ID` | No | Expected chain id; verification refuses a mismatch. |

### Security note on `VITE_*` variables

Vite **embeds `VITE_*` variables in the client bundle** — anyone can read them.
Therefore:

- Put **only a public, read-only RPC URL** in `VITE_EVM_RPC_URL`.
- **Never** put a private API key, secret, or credential in any `VITE_*` variable.
- This is why the app does not ship a server-side provider integration: there is
  no backend, and baking an explorer or provider key into a browser bundle would
  expose it. If you need an authenticated provider, host a small read-only proxy
  of your own and point `VITE_EVM_RPC_URL` at *that* URL.

Additionally, a public RPC may reject browser requests via CORS. If verification
fails with an unhelpful error, check the browser console for a CORS message and
use an endpoint that permits browser access.

---

## Data model and local persistence

- User-created projects are stored in **`localStorage`** under
  `open-trace:state:v1`.
- **Sample projects are never persisted**; they are regenerated from code on every
  load so a demo can never drift into looking like real data. Their allocation
  ranking is asserted by tests.
- Corrupt or unreadable saved data is ignored with a visible message rather than
  crashing the app. Quota/private-mode failures are surfaced, and the user is told
  to export a JSON backup.
- Money is stored as integer minor units in decimal strings (`"1000000000"` =
  ₹1,00,00,000.00). On-chain values are stored in wei.
- An error boundary catches render failures and states clearly that local data is
  still on disk.

---

## Imports and exports

| Direction | Format | Where |
| --- | --- | --- |
| Import | `package.json`, `package-lock.json`, JSON graph | Project Data → Dependencies |
| Import | Contributors CSV | Add project |
| Import / restore | JSON backup | Add project |
| Export | Proposed payout plan CSV (with formula + disclaimer comments) | Contributors |
| Export | Evidence-linked report JSON | Risk & Report |
| Export | Single-project JSON backup | Project Data |
| Export | Print / PDF (clean print stylesheet) | Risk & Report → Print |

CSV is RFC 4180-quoted, written with a UTF-8 BOM so Excel opens ₹ amounts
correctly, and parsed tolerantly (BOM, CRLF, quoted newlines).

The contributor CSV header is:

```
organisation, contributor, activity, impact, wallet, profile_url, notes
```

`activity` accepts Active / Moderate / Limited (or occasional); `impact` accepts
High / Standard / Low (or Medium). Rows with an unreadable wallet are **skipped
and counted**, never silently dropped from the allocation.

---

## Demo data limitations

Read this before citing any figure from the app.

- All three sample projects are **fictional**. Every wallet, transaction hash,
  source URL, organisation and contributor in them is invented for demonstration.
- Demo transaction hashes use the `demo-simulated:` prefix; demo wallets use the
  `0xDEMO…` prefix and are deliberately **not** valid EVM addresses.
- Every demo evidence record carries `simulated: true` and renders with the
  `Demo ·` prefix and a `DEMO` tag.
- The scenario project's ₹1,00,00,000 is a **planning pool modelling a promised
  grant**, not money received. Only ₹62,00,000 is reported received, and the
  Overview explicitly contrasts the two.
- Contributor activity and impact ratings are **hand-entered judgements**. They
  are not measured, not objective, and not on-chain facts — and this is just as
  true of the ratings you enter yourself as it is of the examples. The
  application's value is that it makes those judgements explicit and then does
  the arithmetic transparently, not that it discovers an objective truth about
  who worked hardest.
- Dependency funding and maintenance-need figures are simulated, and only for a
  minority of packages — the rest correctly report **Funding unknown**.
- The aggregate risk figure is a mean over the packages that have evidence. The UI
  states how many packages that is, so it is never read as a whole-graph number.

The default scenario is built to demonstrate both outcomes honestly:

- `bytecode-trie` is depended on by five packages **and** documented as only 25%
  covered → **underfunded critical**.
- `endian-safe` is even more widely depended on but has **no funding record** →
  **Funding unknown**, not “underfunded”.

---

## Testing

```bash
npm test
```

**178 tests** across 13 suites. Coverage focuses on the logic where a bug would
produce a *wrong number or a false claim*:

| Suite | What it protects |
| --- | --- |
| `allocation.test.ts` | Weights, exact proportionality, largest-remainder exactness over many pool sizes, determinism, wallet-less contributors, zero/negative pools, exclusions |
| `money.test.ts` | Parsing/formatting, BigInt sums beyond `Number.MAX_SAFE_INTEGER`, locale grouping, rejects bad input |
| `dependencies.test.ts` | All three parsers, nested-duplicate resolution, cycles, transitive dependent counts, coverage, risk, simulation |
| `provenance.test.ts` | Every downgrade rule, demo prefixes, `chainBacking` three-state model |
| `evm.test.ts` | Config parsing, hash validation, ERC-20 log decoding, explorer safety, refusal without an RPC |
| `radial.test.ts` | Contributions-layout geometry: centre, ring, outward branches, no two nodes on one point, wedge sized by score |
| `pages/Setup.test.tsx` | The whole guided flow: counts materialise real rows, preview recomputes, invalid input is refused, saved allocation matches the engine, no developer is dropped for a missing wallet |
| `evm.integration.test.ts` | The real viem path against a local stub JSON-RPC: it issues `eth_chainId`, `eth_getTransactionByHash`, `eth_getTransactionReceipt`, `eth_getBlockByNumber`, maps them to the verification shape, decodes Transfer logs, and refuses a chain mismatch |
| `csv.test.ts` | Quoting, BOM, CRLF, round-trip |
| `validation.test.ts` | Address/URL/amount validation, `javascript:` rejection |
| `sampleProjects.test.ts` | Demo safety (no fake live addresses/hashes), the exact A>B>C=E>D ranking, balanced ledger, underfunded-critical story |
| `app.test.tsx` | Pages render, ledger rows, statuses, graph builder invariants, report contents |
| `app.e2e.test.tsx` | Full app boots on every route, picker switching, create/persist/reload, corrupt-storage recovery |

Bugs these tests actually caught during development (each now fixed):

1. A package inside a dependency **cycle counted itself as its own dependent**,
   inflating its reach and risk score.
2. Selecting a project in the picker updated state but **not the URL**, so the
   previous project's content stayed on screen.
3. Demo transfers that simulate a verified receipt were **understated as
   “reported”** instead of labelled “demo · verified”.
4. The Overview said “4 underfunded critical” when only two packages were
   actually critical — **underfunded and critical were conflated**.
5. An aggregate risk figure drawn from **4 of 18 packages** was presented as a
   whole-graph number; the denominator is now disclosed.
6. Reloading the app jumped back to the first sample project and **overwrote the
   saved “last project” pointer**, so a user lost their place on every refresh.

---

## Assumptions

- **Input first, examples opt-in.** The application is a tool for reasoning about
  a real distribution, so it opens empty and asks for your figures. Shipping a
  pre-loaded scenario as the default was the wrong shape: it presented numbers
  the user had not entered, which is exactly the confusion this product exists to
  remove. Example projects are available on request and are labelled fictional
  everywhere they surface.
- **A typed count is not a source of truth.** Asking "how many organisations?"
  and "how many developers each?" matches how people hold the information, but
  the answers immediately become editable rows, and all arithmetic reads the
  rows. The count can never drift from the ledger because it is not stored after
  the rows exist.

Decisions made where the brief left room, all documented here rather than asked
about:

1. **No backend.** The brief requires that private API keys never reach
   client-side code. With a static SPA the only safe integration is a *public*
   read-only RPC. A hosted explorer API key would be exposed, so explorer
   integration is limited to link-building from a configured base URL.
2. **Currencies are separate namespaces.** No FX conversion is performed anywhere,
   because doing so would require a rate source and a timestamp the app does not
   have. The project carries exactly one currency.
3. **`package.json` is direct-only.** Inferring a transitive tree from a manifest
   that does not contain one would be fabrication; the UI states the limitation and
   points at `package-lock.json`.
4. **Funding figures are separate from the planning pool.** The pool is explicitly
   a modelled budget with its own provenance note, so a user can model the full
   promised grant while the received figure stays at what was actually reported.
5. **Activity/impact ratings are inputs, never inferences.** The app does not try to
   derive them from commits, because that would manufacture an objective-looking
   number from incomplete public data.
6. **Risk is an ordering heuristic.** It ranks dependencies for attention; it is not
   a probability of failure and not a security assessment.
7. **Demo data is regenerated from code**, so it is reproducible and testable, and
   can never be edited into something that looks live.

---

## Project structure

```
src/
  types.ts                 Domain model; money is integer minor units as strings
  lib/
    money.ts               BigInt money parsing/formatting, compact display
    allocation.ts          Weights, scores, largest-remainder allocation
    provenance.ts          Provenance rules, downgrades, chain backing
    dependencies.ts        package.json / lockfile / JSON parsers, metrics, risk, simulation
    evm.ts                 Read-only verification (viem, dynamically imported)
    csv.ts                 RFC 4180 reader/writer with BOM handling
    validation.ts          Field validation, address/URL checks
    graph.ts               Builds the three graph modes with edge provenance
    report.ts              Evidence-linked report model + JSON export
    download.ts            Client-side file download helper
    id.ts                  Collision-resistant ids
  data/sampleProjects.ts   Three fictional sample projects (all simulated)
  store/useAppStore.ts     localStorage persistence, sample regeneration, error states
  components/
    AppShell.tsx           Wordmark, picker, nav, demo banner
    ProjectPicker.tsx      Searchable project selector
    primitives.tsx         Provenance chips, metrics, money, callouts
    ErrorBoundary.tsx      Render-failure recovery
    graph/                 GraphCanvas, TraceNode, TraceEdge, Inspector + legend
    data/                  OrgEditor, DependencyImporter, EvmVerifier
  pages/                   Setup (guided intake), Overview, TraceMap, Contributors,
                           RiskReport, ProjectData, NewProject, NotFound
  styles.css               Design tokens, layout, print stylesheet
```

---

## License

ISC.
