# ClauseKeep

**Evidence-aware search for agents.** ClauseKeep extracts structured HTML passages along with their binding footnotes, headings, table headers, and conflicting claims—measuring the complete evidence bundle against an explicit `cl100k_base` token budget before returning a decision or refusing cleanly.

## Why ClauseKeep

Standard search snippets often omit the footnote, heading, or table column that reverses a claim (for example, `"Starter costs $9/mo*"` when the footnote `*` specifies `"$9 requires annual billing; monthly billing costs $15"`). ClauseKeep builds a deterministic dependency graph over HTML nodes (`indexer.js`) and packs the transitive closure of required context (`engine.js`) within the caller's token budget.

## Controlled Fixture vs. Live Documentation

ClauseKeep intentionally separates **controlled replay** from **live public documentation**:

- **Controlled Fixture (`mode: "fixture"`)**: Uses an in-memory HTML catalog (`Northstar Subscription pricing`) with deterministic mutations (`normal`, `revised`, `missing`, `conflict`) and billing/limit parameters to test complete evidence bundling, conflict detection, budget enforcement, and refusal behavior.
- **Live Public Docs (`mode: "live"`)**: Fetches from four fixed, allowlisted public documentation URLs (`GitHub`, `Vite`, `Cloudflare`, `GitLab`) with redirect rejection, a 2 MB byte cap, an 8.5s timeout, and a 2-minute per-instance cache.
  - Unsupported live queries return `REVIEW` with ranked passages and their resolved context—ClauseKeep does **not** fabricate deterministic answers from arbitrary prose.
  - Where exact conditions are structurally recoverable—specifically GitHub Actions `GITHUB_TOKEN` per-repository rate limits—ClauseKeep resolves `NEEDS_CONTEXT` vs. `SUPPORTED` based on explicit `ownership` (`standard` vs. `enterprise`).

## Architecture

- [indexer.js](indexer.js): `parse5` DOM walker extracting headings, paragraphs, list items, blockquotes, tables (inheriting row/column headers), and footnote anchor links; transitive closure via `expand()`; header-aware BM25 ranking via `rank()`.
- [engine.js](engine.js): `cl100k_base` token metering (`js-tiktoken`), dependency completeness checks, conflict detection, SHA-256 evidence fingerprinting, and strict decision status evaluation.
- [live.js](live.js): Allowlisted live retrieval (`GitHub`, `Vite`, `Cloudflare`, `GitLab`) with 2-minute in-memory promise caching and 8-stage execution trace events.
- [bench.js](bench.js): 30-case controlled regression benchmark comparing packet tokens against full-document tokens across budgets (`64`, `128`, `256`, `512`).
- [server.js](server.js): Express 5 REST + NDJSON streaming API, stateless Streamable HTTP MCP server (`/mcp`), Zod v4 validation + JSON Schema discovery (`/api/v1/schema`), security headers, per-IP and global rate limiting, structured JSON logging, and graceful shutdown.
- [public/](public/): Zero-build client workspace with quickstart presets, interactive dependency graph & inspector, live execution trace, benchmark laboratory, and developer portal.

## Quick Start (Local)

Requires **Node.js >= 22.15**.

```bash
npm ci --ignore-scripts
npm test
npm start
```

Open `http://localhost:8080`.

## API & MCP Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/health`, `/ready` | Instance health and readiness probe |
| `GET` | `/api/v1/schema` | Machine-readable JSON Schema, statuses, and allowlisted sources |
| `GET` | `/api/v1/benchmark?budget=256` | 30-case controlled benchmark (`64`, `128`, `256`, `512`) |
| `POST` | `/api/v1/search` | Compact agent decision + evidence packet |
| `POST` | `/api/v1/search/stream` | NDJSON stream of trace events + final result |
| `POST` | `/mcp` | Stateless Streamable HTTP MCP server (`search_evidence`, `list_sources`) |

### Decision Statuses

`MATCH` · `EXCEEDS_LIMIT` · `SUPPORTED` · `REVIEW` · `NEEDS_CONTEXT` · `CONFLICT` · `BUDGET_TOO_SMALL` · `INSUFFICIENT_EVIDENCE`

### Example REST Request

```bash
curl -X POST http://localhost:8080/api/v1/search \
  -H "Content-Type: application/json" \
  -d '{"query":"Starter","mode":"fixture","billing":"monthly","limit":10,"budget":512}'
```

### Example Live GitHub Ownership Request

```bash
curl -X POST http://localhost:8080/api/v1/search \
  -H "Content-Type: application/json" \
  -d '{"query":"GitHub GITHUB_TOKEN rate limit per repository","mode":"live","site":"GitHub","ownership":"enterprise","budget":512}'
```

## Security & Operational Boundaries

- **No arbitrary URL fetching**: Live mode only fetches the 4 hardcoded documentation URLs (`redirect: 'error'`, 2 MB cap, `text/html` content-type check).
- **No persistence or credentials**: Queries and session history stay in-memory/per-tab and are never logged or stored in a database.
- **Hardened HTTP**: Content-Security-Policy, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, same-origin `POST` enforcement, `8kb` JSON body limit, and rate limiting (`429` + `Retry-After`).
- **Non-root container**: `Dockerfile` uses `node:22-bookworm-slim` running as `USER node` on port `8080`.

## Verification

Run the automated test suite (`node --test`):

- **12 / 12 tests passing** across `indexer.test.js`, `engine.test.js`, `scope.test.js`, `bench.test.js`, `server.test.js`, and `mcp.test.js`.
- Controlled 30-case regression benchmark achieves **30 / 30** at `budget=512` and `budget=256`, and correctly refuses oversized packets when `budget=64`.
