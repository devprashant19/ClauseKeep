# ClauseKeep

**Evidence-aware search for agents.** ClauseKeep extracts structured HTML passages along with their binding footnotes, headings, table headers/row keys, definition terms, and conflicting claims—measuring the complete evidence bundle against an explicit `cl100k_base` token budget before returning a decision or refusing cleanly.

## Why ClauseKeep

Standard search snippets and fixed-window RAG chunks often omit the footnote, heading, or table column that reverses a claim (for example, `"Starter costs $9/mo*"` when the footnote `*` specifies `"$9 requires annual billing; monthly billing costs $15"`), or accidentally leak adjacent plans into the prompt. ClauseKeep builds a deterministic dependency graph over HTML nodes (`indexer.js`) and packs the transitive closure of required context (`engine.js`) within the caller's token budget.

## Controlled Fixture vs. Live Documentation

ClauseKeep intentionally separates **controlled replay** from **live public documentation**:

- **Controlled Fixture (`mode: "fixture"`)**: Uses an in-memory HTML catalog (`Northstar Subscription pricing`) with deterministic mutations (`normal`, `revised`, `missing`, `conflict`) and billing/limit parameters to test complete evidence bundling, compatible vs. contradictory claim detection, budget enforcement, and refusal behavior.
- **Live Public Docs (`mode: "live"`)**: Fetches from four fixed, allowlisted public documentation URLs (`GitHub`, `Vite`, `Cloudflare`, `GitLab`) with redirect rejection, a 2 MB byte cap, an 8.5s timeout, and a 2-minute per-instance cache.
  - Unsupported live queries return `REVIEW` with ranked passages and their resolved context—ClauseKeep does **not** fabricate deterministic answers from arbitrary prose.
  - Where exact conditions are structurally recoverable—specifically GitHub Actions `GITHUB_TOKEN` per-repository rate limits—ClauseKeep resolves `NEEDS_CONTEXT` vs. `SUPPORTED` based on explicit `ownership` (`standard` vs. `enterprise`).

## Architecture

- [indexer.js](indexer.js): `parse5` DOM walker extracting headings, paragraphs, list items, blockquotes, definition lists (`<dl>/<dt>/<dd>`), tables (column headers, `<td>` row-key binding, `colspan` alignment), and footnote anchor links; cycle-safe transitive closure via `expand()`; header/phrase/identifier-aware BM25 ranking via `rank()`.
- [engine.js](engine.js): `cl100k_base` token metering (`js-tiktoken`), dependency completeness checks, compatible vs. contradictory claim comparison, alternative-candidate budget fallback, SHA-256 evidence fingerprinting, and strict decision status evaluation.
- [live.js](live.js): Allowlisted live retrieval (`GitHub`, `Vite`, `Cloudflare`, `GitLab`) with 2-minute in-memory promise caching, cross-source alternatives, and 8-stage execution trace events.
- [bench.js](bench.js):
  - **30-case controlled regression suite** across budgets (`64`, `128`, `256`, `512`).
  - **10-case independent holdout suite** covering separated footnotes with cross-plan isolation, `<td>` row-key table inheritance, `<dl>/<dt>/<dd>` binding, unresolved reference refusal, cycles, compatible vs. contradictory claims, scoped GitHub rules, and alternative candidate fallback.
  - **Equal-budget fixed-window baseline** comparing ClauseKeep against contiguous chunking on separated footnotes.
- [server.js](server.js): Express 5 REST + NDJSON streaming API, stateless Streamable HTTP MCP server (`/mcp`), Zod v4 validation + JSON Schema discovery (`/api/v1/schema`), security headers, per-IP and global rate limiting, structured JSON logging, HTTP timeouts, and graceful shutdown.
- [public/](public/): Zero-build client workspace with quickstart presets, interactive dependency graph & inspector, span-level freshness diffing, live execution trace, benchmark laboratory, and developer portal.
- [.github/workflows/ci.yml](.github/workflows/ci.yml): Automated CI running syntax checks (`npm run check`), `npm test`, and `npm audit --omit=dev`.

## Quick Start (Local)

Requires **Node.js >= 22.15**.

```bash
npm ci --ignore-scripts
npm run check
npm test
npm start
```

Open `http://localhost:8080`.

## API & MCP Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/health`, `/ready` | Instance health and readiness probe |
| `GET` | `/api/v1/schema` | Machine-readable JSON Schema, statuses, and allowlisted sources |
| `GET` | `/api/v1/benchmark?budget=256` | Regression, holdout, and equal-budget baseline benchmark (`64`, `128`, `256`, `512`) |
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
- **Hardened HTTP**: Content-Security-Policy, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, same-origin `POST` enforcement, `8kb` JSON body limit, request/header timeouts, and rate limiting (`429` + `Retry-After`).
- **Non-root container**: `Dockerfile` uses `node:22-bookworm-slim` running as `USER node` on port `8080` with a built-in `HEALTHCHECK`.

## Verification

- `npm run check` and `npm test`: **15 / 15 tests passing** across `indexer.test.js`, `engine.test.js`, `scope.test.js`, `bench.test.js`, `server.test.js`, and `mcp.test.js`.
- `npm audit --omit=dev`: **0 vulnerabilities**.
- Controlled benchmark @ `budget=256`: **30 / 30** regression, **10 / 10** independent holdout, **8 / 8** separated-footnote completeness with **0** cross-plan leaks (vs. **0 / 8** complete and **7 / 8** cross-plan leaks for an equal-budget fixed window).
