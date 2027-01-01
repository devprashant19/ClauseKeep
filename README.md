# ClauseKeep — Search Engine for Agents

> **ClauseKeep helps AI agents discover the conditions that change a decision, verify them against their sources, and act only when the evidence supports it.**

[Live Dashboard](https://clausekeep-518372760875.asia-south1.run.app) · [Demo Video](https://youtu.be/1c-Qz8FoP_Q) · [OpenAPI 3.1.0 Spec](https://clausekeep-518372760875.asia-south1.run.app/api/v1/openapi.json) · [104-Case Evaluation](https://clausekeep-518372760875.asia-south1.run.app/api/v1/evaluation?budget=512) · [MCP Endpoint](https://clausekeep-518372760875.asia-south1.run.app/mcp)

## [Start the 90-second judge tour](https://clausekeep-518372760875.asia-south1.run.app/?tour=judge)

> **Watch the Demo:** [ClauseKeep — Search Engine for Agents (< 3 min Video)](https://youtu.be/1c-Qz8FoP_Q)

Would you approve a $9 plan with a $10 monthly cap? The advertised price requires a year upfront. Month-to-month service costs $15. The five-step tour shows how the linked footnote changes the decision, then checks a price revision and the evaluation results. It uses built-in examples and requires no account, key or paid calls.

- Open [Investigation](https://clausekeep-518372760875.asia-south1.run.app) and select a candidate to inspect the exact passages behind the decision. Remove a required clause, then restore it and compare outcomes.
- Open [Produck Intelligence](https://clausekeep-518372760875.asia-south1.run.app/?view=proof) for the dated registry status, agent-reviewed checks and recorded API timings. The optional live replay button uses credits.
- Choose **Full Tour Guide** for all 16 features. To reproduce the evaluation, open the [256-token report](https://clausekeep-518372760875.asia-south1.run.app/api/v1/evaluation?budget=256).

## Architecture

```
User / Agent Question
        │
        ▼
┌──────────────────────────────┐
│ Constraint Reasoning Engine  │  constraints.js (ranges, tolerances,
│ (AND / OR / NOT, 3-valued    │  currencies, seats, intro/renewal,
│  Kleene logic, INVALID_QUERY)│  contradiction detection)
└──────────────┬───────────────┘
               │
               ▼
┌──────────────────────────────┐
│ Multi-Document Ingestion     │  live.js + indexer.js
│ (HTML, MD, CSV, unpdf PDF,   │  (parse5 DOM walker, rowspan/colspan
│  SSRF-guarded public HTTPS)  │   tables, footnotes, WeakMap lineage)
└──────────────┬───────────────┘
               │
               ▼
┌──────────────────────────────┐
│ Cross-Document Solver        │  investigator.js + contradictions.js
│ (Alias resolution, conflict  │  (5 ranking modes, dependency graph,
│  detection, trust report)    │   counterfactual Explain-Why)
└──────────────┬───────────────┘
               │
     ┌─────────┴──────────┐
     ▼                    ▼
cl100k_base Budget   Strict Abstention
Packed Evidence      (INSUFFICIENT_EVIDENCE,
Packet + Citation    NEEDS_CONTEXT, CONFLICT,
Lineage (REST/MCP)   INVALID_QUERY, AMBIGUOUS)
```

## Key Modules

- [`constraints.js`](constraints.js): Numerical bounds parser (`<`, `<=`, `>`, `>=`, `between`, `above..but below`, `exactly`, `± %`), Kleene 3-valued Boolean AST (`allOf`/`anyOf`/`not`), contradictory/ambiguous query detection, multi-currency parsing (`USD`, `EUR`, `GBP`, `INR`), per-seat/min-seat & intro/renewal pricing, and refund/SLA extractors.
- [`indexer.js`](indexer.js): `parse5` DOM walker indexing headings, paragraphs, `<dl>/<dt>/<dd>`, complex `rowspan`/`colspan` tables, Markdown `[^fn]` notes, `#anchor`/`aria-describedby`/`See terms` links, and non-bloating `WeakMap` evidence lineage (`docId`, `docName`, `pageNumber`, `section`, `tableRowCol`, `charOffsets`, `fingerprint`).
- [`live.js`](live.js): Allowlisted live docs (`GitHub`, `Vite 6`/`Vite 7`, `Cloudflare`, `GitLab`) plus SSRF-guarded Bring Your Own Evidence (`HTML`, `Markdown`, `CSV`, `plain text`, and `unpdf` multi-page PDF extraction with scanned-PDF OCR warnings).
- [`investigator.js`](investigator.js): Isolated session multi-document workspace (`indexDocuments`, `investigateDocuments`, `buildExplainWhy`, `verifyWorkspaceEvidence`), conservative alias resolution, 5 sort modes, dependency SVG graph generation, and quantitative Trust Indicators.
- [`contradictions.js`](contradictions.js): Source-precedence claim classifier distinguishing compatible billing periods, outdated promos, unverified external summaries, and direct conflicts.
- [`engine.js`](engine.js): `cl100k_base` token accounting (`js-tiktoken`), login-wall/empty-shell detection, and prompt-injection isolation (`safetyWarnings`).
- [`produck.js`](produck.js): Hosted Produck MCP client (`https://agentic.tryproduck.com/mcp`) supporting `search({ code })` + `execute({ code })` across `Tavily`, `Exa`, `Firecrawl`, `Frankfurter`, and `OSV`, plus repeated warm-replay measurement (`runProduckReplay`).
- [`evaluation/`](evaluation/runner.js): Independently labeled **104-case, 10-domain evaluation harness** across `regression` (45), `challenge` (31), and `holdout` (28) splits.
- [`server.js`](server.js): Express 5 REST + NDJSON streaming API, OpenAPI 3.1.0 spec, and stateless Streamable HTTP MCP server (`/mcp`) exposing 6 agent tools.

## API & MCP Reference

### REST Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/health`, `/ready` | Instance health and readiness probe |
| `GET` | `/api/v1/openapi.json` | Machine-readable OpenAPI 3.1.0 specification |
| `GET` | `/api/v1/schema` | Validation schema, decision states, and allowlisted sources |
| `POST` | `/api/v1/documents/index` | Index 1–12 multi-format documents into an isolated session |
| `POST` | `/api/v1/investigate` | Cross-document constraint solver, entity resolution & dependency graph |
| `POST` | `/api/v1/compare` | Candidate comparison matrix across indexed documents |
| `POST` | `/api/v1/explain` | Candidate selection rationale & counterfactual remediation |
| `POST` | `/api/v1/search` | Single-document/fixture/live/Produck query under `cl100k_base` budget |
| `POST` | `/api/v1/search/stream` | NDJSON pipeline execution stream |
| `POST` | `/api/v1/challenge` | Independent Conventional vs ClauseKeep dual-agent challenge + ablation |
| `POST` | `/api/v1/arena` | Uniform-tokenizer 4-strategy Search Battle 2.0 |
| `POST` | `/api/v1/contradictions` | Multi-source claim conflict & precedence analysis |
| `POST` | `/api/v1/time-machine` | Custom V1-vs-V2 document revision diff & simulated snapshot timeline |
| `POST` | `/api/v1/report` | Downloadable Markdown or JSON evidence audit report |
| `GET` | `/api/v1/evaluation?budget=512&split=all` | 104-case 10-domain independent precision/recall/F1 evaluation |
| `GET` | `/api/v1/benchmark?budget=256` | Controlled regression, holdout, diverse, blind, and baseline suites |
| `GET` | `/api/v1/produck/status` | Produck MCP endpoint & shared-preset availability |
| `GET` | `/api/v1/produck/intelligence` | Development harness status & runtime Produck cold/replay telemetry |
| `POST` | `/api/v1/produck/workflow`, `/replay` | Hosted Produck MCP workflow discovery & warm execute-only replay |

### MCP Tools (`POST /mcp`)

`search_evidence` · `list_sources` · `investigate_documents` · `compare_candidates` · `explain_decision` · `verify_evidence`

## Quick Start (Local)

Requires **Node.js >= 22.15**.

```bash
npm ci --ignore-scripts
npm run check
npm test
npm start
```

Open `http://localhost:8080`. For local Produck MCP calls, set `PRODUCK_API_KEY` or pass `x-produck-key` in request headers.

## Evaluation results

The same 104 labeled cases were run at each budget. Decision accuracy measures the final answer. Evidence F1 measures how well the returned passages match the annotated evidence.

| Tokens | Decision accuracy | Evidence F1 | False approvals | Budget refusals |
| ---: | ---: | ---: | ---: | ---: |
| 64 | 65.4% | 58.9% | 0% | 36 |
| 128 | 95.2% | 78.6% | 0% | 5 |
| 256 | 100% | 81.0% | 0% | 0 |
| 512 | 100% | 80.2% | 0% | 0 |

### Reproduction notes

Observed local test & evaluation outputs (`npm test`, `npm audit --omit=dev`, `evaluation/runner.js`):

- **Test suites**: 58 tests passing with `node --test`, **0** runtime vulnerabilities (`npm audit --omit=dev`), `npm run check` passing across all backend and client scripts.
- **104-Case 10-Domain Independent Evaluation (`evaluation/runner.js`)**:
  - Reproduce results with `GET /api/v1/evaluation?budget=256` and `?budget=512`. MATCH cases require the complete annotated candidate set and payable prices. Status accuracy is reported separately. These are curated fixtures, not a field accuracy estimate.
  - The controlled suites use the requested budget. The two-plan comparison passes at 256 tokens with compact evidence. Custom challenge coverage estimates overlap with the top three source passages and their linked dependencies. It cannot establish that all relevant facts were found.
- **Produck MCP Cold vs. Repeated Replay (`produck-verified-replay.json`)**:
  - *Runtime Produck MCP* (`https://agentic.tryproduck.com/mcp`, `n = 3` warm replays after `1` cold run): Cold `10300 ms` (`2` RPCs) -> Warm replay avg `6282 ms` (`5911 / 6974 / 5961 ms`, `1` RPC, **50% fewer RPCs**, **39% latency lift**) across `Tavily`, `Exa`, `Firecrawl`, and `frankfurter` with `SUPPORTED` parity and matching SHA-256 evidence fingerprint.
  - **Development replay** is reported separately in `developmentVerification`. The diagnostic snapshot contains installation checks. Only a saved workflow with recorded `produck check` results can establish development replay. Hosted API timings cannot establish development reuse lift.

## Known Limitations & FAQ

- **Why does exception recall reach 81% at 256 tokens?** Some non-pricing documents express conditional exceptions across disconnected prose paragraphs without HTML `#anchor` links or explicit Markdown `[^fn]` markers; ClauseKeep recovers explicitly linked/structural exceptions deterministically and abstains cleanly when ambiguity remains rather than guessing.
- **Do scanned image-only PDFs work without OCR?** `unpdf` extracts text layers across multi-page Unicode PDFs accurately, and explicitly warns users when a PDF contains 0 extractable text characters (indicating OCR is required) instead of fabricating an approval.
- **How are Produck API costs & SSRF controlled?** Public URL fetching blocks loopback/private IPv4/IPv6 ranges and redirects (`3xx` rejected). Hosted shared Produck keys on Cloud Run accept only two curated preset queries (`3` attempts/IP/hr, `12` total/hr per instance).
- **What security hardening is enabled?** Strict Zod validation, Express `8kb` JSON body limit on standard search (with scoped limits on `/investigate` and `/documents/index`), extraction concurrency cap (`MAX_EXTRACTION_JOBS = 8`), `helmet`-equivalent CSP/HSTS/X-Frame headers, same-origin POST enforcement, and non-root `node:22-bookworm-slim` container execution.

### Produck registry snapshot

Run `./refresh-produck.ps1` in PowerShell from the trusted workstation after Produck has processed a release QA run. It reads `produck journeys` and refreshes only the public registry snapshot in produck-verified-replay.json. The script stops if multiple release QA variants need review. Inspect the diff before publishing. The public service has no connection to the local registry. The stored QA check output and the registry snapshot can have different timestamps and versions.

### Tight evidence budgets

If full graph records exceed the requested budget, packet.evidence uses ordered [id, kind, text] tuples. Each tuple preserves the original span verbatim. Check Array.isArray(row) before reading a row or use readEvidence(packet) in engine.js. The full trace keeps dependency links. Only the serialized packet is budgeted. When neither representation fits, no packet is returned.

### Durable workspace copies

Open Saved workspaces under Investigation. Save a copy explicitly to IndexedDB or download a private JSON backup. Restore or import stages files locally. Select Investigate to re-index and refresh URL sources. Copies include the original documents, query, exclusions, sort and budget. They are not encrypted by ClauseKeep. Delete a copy from the same browser profile or clear site data. For API clients, POST the backup's documents array inside a documents object to /api/v1/documents/index to obtain a new private sessionId, or POST the backup directly to /api/v1/investigate. Server sessions remain transient and expire after 15 minutes or a restart.
