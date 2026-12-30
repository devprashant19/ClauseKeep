# ClauseKeep

[Open the dashboard](https://clausekeep-mzvdwt6zcq-el.a.run.app) · [Check a GitHub Actions limit](https://clausekeep-mzvdwt6zcq-el.a.run.app/#mode=live&site=GitHub&q=GITHUB_TOKEN+rate+limit&ownership=enterprise&budget=512) · [API schema](https://clausekeep-mzvdwt6zcq-el.a.run.app/api/v1/schema)

### Try the decision in 60 seconds

1. Open Pricing replay. The Starter headline says $9, but the linked note says $15 for monthly billing. Inspect the yellow footnote.
2. Click **Test one token short**. The packet disappears. Restore the minimum budget and switch to annual billing.
3. Remove the footnote. ClauseKeep refuses to return the incomplete packet. Restore it and try revised pricing.
4. In Live docs, change GitHub resource ownership. The response changes using two limits from the same paragraph.
5. Compare 64 and 256 tokens in Benchmarks. Export the raw cases. Check the cases where the contiguous window loses the note.

**Evidence-aware search for agents.** ClauseKeep extracts structured HTML passages along with their binding footnotes, headings, table headers/row keys, definition terms, and conflicting claims—measuring the complete evidence bundle against an explicit `cl100k_base` token budget before returning a decision or refusing cleanly.

## Why ClauseKeep

Standard search snippets and fixed-window RAG chunks often omit the footnote, heading, or table column that reverses a claim (for example, `"Starter costs $9/mo*"` when the footnote `*` specifies `"$9 requires annual billing; monthly billing costs $15"`), or accidentally leak adjacent plans into the prompt. ClauseKeep builds a deterministic dependency graph over HTML nodes (`indexer.js`) and packs the transitive closure of required context (`engine.js`) within the caller's token budget.

## Controlled Fixture vs. Live Docs vs. Produck MCP

ClauseKeep separates **controlled replay**, **allowlisted live documentation**, and **Produck MCP multi-service workflows**:

- **Controlled Fixture (`mode: "fixture"`)**: Uses an in-memory HTML catalog (`Northstar Subscription pricing`) with deterministic mutations (`normal`, `revised`, `missing`, `conflict`) and billing/limit parameters to test complete evidence bundling, compatible vs. contradictory claim detection, budget enforcement, and refusal behavior.
- **Live Public Docs (`mode: "live"`)**: Fetches from four fixed, allowlisted public documentation URLs (`GitHub`, `Vite`, `Cloudflare`, `GitLab`) with redirect rejection, transient retry/backoff, login-wall/empty-shell detection, a 2 MB byte cap, an 8.5s timeout, and a 2-minute per-instance cache.
  - Unsupported live queries return `REVIEW` with ranked passages and their resolved context—ClauseKeep does **not** fabricate deterministic answers from arbitrary prose.
  - Where exact conditions are structurally recoverable—GitHub Actions `GITHUB_TOKEN` rate limits (`ownership`: `standard` | `enterprise`), Cloudflare Workers CPU limits (`planTier`: `free` | `paid`), and Vite 7 Node.js requirements (`runtimeVersion`: e.g. `22.15.1`)—ClauseKeep resolves `NEEDS_CONTEXT` vs. `SUPPORTED` / `UNSUPPORTED`.
- **Produck MCP Router (`mode: "produck"`)**: Connects to `https://agentic.tryproduck.com/mcp` via `@modelcontextprotocol/sdk` (`StreamableHTTPClientTransport` with `Authorization: Bearer ...`), dynamically discovers routes using the configured Produck router using `search({ code })`, executes multi-service calls using `execute({ code })` once per request with clean `401 AUTH_REQUIRED` handling, and packs the returned evidence under the caller's `cl100k_base` token budget.

### Shared demo

Choose **Produck MCP** and press **Search**. This sends the preset through the hosted router and can consume owner credits. Opening a link alone never executes that workflow. A real request can fail if a provider is offline or the demo quota is exhausted. Pricing replay, fixed live docs, and benchmarks work without Produck credentials.

Approved preset strings:

- `GitHub GITHUB_TOKEN rate limit per repository`
- `Cloudflare Workers Paid plan USD pricing`

Use `GET /api/v1/produck/status` to see availability. The production secret is supplied through Secret Manager as `CLAUSEKEEP_DEMO_SECRET`. Keep keys out of links, commits, logs and screenshots.

## Architecture

- [indexer.js](indexer.js): `parse5` DOM walker extracting headings, paragraphs, list items, blockquotes, definition lists (`<dl>/<dt>/<dd>`), complex tables (`rowspan`, multi-level `colspan`, `<td>` row-key binding, cell-inline footnotes), multi-paragraph `<aside>` notes, semantic `#anchor` links (`*`, `[fn]`, `See terms`, `aria-describedby`), and explicit evidence lineage graphs (`buildLineage()`); cycle-safe transitive closure with X-Ray span exclusion (`expand()`); role-weighted BM25 ranking (`rank()`).
- [constraints.js](constraints.js): Natural-language query interpretation with strict vs. inclusive price boundaries (`<`, `<=`, `>`, `>=`), multi-currency parsing (`USD`, `EUR`, `GBP`, `INR`), open-vocabulary dynamic term matching, and contractual exception extraction (`ELIGIBLE`, `REJECTED`, `OVER_BUDGET`, `NEEDS_EVIDENCE`).
- [contradictions.js](contradictions.js): Multi-source contradiction analyzer (source precedence, compatible billing periods vs. direct conflicts, outdated promos, unverified external claims) and quantitative Agent Trust Report builder.
- [engine.js](engine.js): `cl100k_base` token metering (`js-tiktoken`), login-wall/empty-shell detection (`isInaccessiblePage()`), dependency completeness checks, Vite 6 vs. Vite 7 & Cloudflare Workers & GitHub scoped rules, exact source span mapping, and Standard Retrieval vs. ClauseKeep Decision Simulator comparison.
- [live.js](live.js): Allowlisted live retrieval (`GitHub`, `Vite 6`, `Vite 7`, `Cloudflare`, `GitLab`) plus SSRF-guarded Bring Your Own Evidence (`HTML`, `Markdown` tables & footnotes, `CSV`, pure-JS `PDF` text extraction, public `HTTPS` URL).
- [produck.js](produck.js): Produck MCP client (`https://agentic.tryproduck.com/mcp`) running `search({ code })` + `execute({ code })` across `Tavily`, `Exa`, `Firecrawl`, `Frankfurter`, and `OSV` plus verified cold-vs-replay workflow execution (`runProduckReplay()`).
- [bench.js](bench.js): **30-case controlled regression suite**, **10-case curated checks**, **12-case diverse unseen-layout suite**, **10-case blind unseen evaluation suite**, **equal-budget fixed-window baseline**, **uniform-tokenizer Search Battle Arena**, **Live Agent Challenge** dual-agent comparator (`runAgentChallenge()`), and **Markdown/JSON audit reports** (`buildAuditMarkdown()`).
- [server.js](server.js): Express 5 REST + NDJSON streaming API, stateless Streamable HTTP MCP server (`/mcp`), Live Agent Challenge (`/api/v1/challenge`), Audit Report export (`/api/v1/report`), Decision Simulator, BYOE, X-Ray ablation, Time Machine, Contradictions, Battle Arena, and Produck Intelligence & Replay endpoints.
- [public/](public/): Zero-build sidebar workspace anchored by the interactive **Live Agent Challenge** centerpiece (`Search Studio`, `Decision Simulator`, `Bring Your Own Evidence`, `Evidence X-Ray`, `Time Machine`, `Contradictions`, `Search Arena`, `Benchmarks`, `API & MCP`, `Produck Intelligence`) with light/dark theme toggle.
- [.github/workflows/ci.yml](.github/workflows/ci.yml): Automated CI running syntax checks (`npm run check`), `npm test`, and `npm audit --omit=dev`.

## Quick Start (Local)

Requires **Node.js >= 22.15**.

```bash
npm ci --ignore-scripts
npm run check
npm test
npm start
```

For local development only, set `PRODUCK_API_KEY` in the environment (grab a key at `https://agentic.tryproduck.com/quickstart`), or pass `x-produck-key` per request / in the UI `Produck MCP` tab.

Open `http://localhost:8080`.

## API & MCP Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/health`, `/ready` | Instance health and readiness probe |
| `GET` | `/api/v1/schema` | Machine-readable JSON Schema, statuses, and allowlisted sources |
| `GET` | `/api/v1/produck/status` | Produck MCP endpoint & server-key configuration status |
| `GET` | `/api/v1/produck/intelligence` | Live Produck runtime telemetry & verified test/commit metadata |
| `GET` | `/api/v1/benchmark?budget=256` | Regression, curated, diverse unseen-layout, blind unseen, and baseline benchmarks |
| `POST` | `/api/v1/search` | Compact agent decision + evidence packet (`fixture`, `live`, `produck`, `byoe`) |
| `POST` | `/api/v1/search/stream` | NDJSON stream of trace events + final result |
| `POST` | `/api/v1/challenge` | Independent dual-agent Live Agent Challenge + source spans + ablation |
| `POST` | `/api/v1/report` | Downloadable Markdown or JSON evidence audit report |
| `POST` | `/api/v1/arena` | Uniform-tokenizer Search Battle Arena across retrieval strategies |
| `POST` | `/api/v1/contradictions` | Multi-source contradiction & precedence analyzer |
| `POST` | `/api/v1/time-machine` | Snapshot timeline & prior fingerprint validator |
| `POST` | `/api/v1/produck/workflow` | Multi-service Produck MCP `search()` + `execute()` evidence workflow |
| `POST` | `/api/v1/produck/replay` | Reuses discovered Produck recipe (`execute()` only) & logs reuse lift |
| `POST` | `/mcp` | Stateless Streamable HTTP MCP server (`search_evidence`, `list_sources`) |

### Decision Statuses

`MATCH` · `EXCEEDS_LIMIT` · `SUPPORTED` · `UNSUPPORTED` · `REVIEW` · `NEEDS_CONTEXT` · `CONFLICT` · `BUDGET_TOO_SMALL` · `INSUFFICIENT_EVIDENCE`

### Example Produck MCP Workflow Request

```bash
curl -X POST http://localhost:8080/api/v1/produck/workflow \
  -H "Content-Type: application/json" \
  -H "x-produck-key: YOUR_PRODUCK_API_KEY" \
  -d '{"query":"Discover GitHub and weather API routes via Produck MCP","budget":512}'
```

## Security & Operational Boundaries

- **No arbitrary URL fetching**: Live mode only fetches the 4 hardcoded documentation URLs (`redirect: 'error'`, 2 MB cap, `text/html` content-type check).
- **Privacy**: Share links include the query and settings in the fragment. Anyone with a link can read them. A submitted Produck request sends the supplied key through the backend to Produck, and query text can reach downstream providers. Public custom searches require your own key. Two preset queries can use the shared demo secret mounted by Cloud Run. These are limited to 3 attempts per IP and 12 overall per rolling hour per process. Quotas reset on container replacement and are not a hard spending cap. A supplied key takes precedence. The app does not persist query history server-side. Keep sensitive material out of searches.
- **Hardened HTTP**: Content-Security-Policy, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, same-origin `POST` enforcement, `8kb` JSON body limit, request/header timeouts, and rate limiting (`429` + `Retry-After`).
- **Non-root container**: `Dockerfile` uses `node:22-bookworm-slim` running as `USER node` on port `8080` with a built-in `HEALTHCHECK`.

## Verification

- `npm run check` and `npm test`: **35 / 35 tests passing** across `constraints.test.js`, `indexer.test.js`, `engine.test.js`, `scope.test.js`, `bench.test.js`, `produck.test.js`, `server.test.js`, and `mcp.test.js`.
- `npm audit --omit=dev`: **0 vulnerabilities**.
- Controlled benchmark @ `budget=256`: **30 / 30** regression, **10 / 10** curated checks, **12 / 12** diverse unseen-layout checks, **10 / 10** blind unseen checks, **8 / 8** separated-footnote completeness with **0** observed cross-plan leaks (vs. **0 / 8** complete and **7 / 8** cross-plan leaks for an equal-budget fixed window).
- Verified Produck MCP cold-vs-replay (`produck-verified-replay.json`): `10078 ms` (`2` RPCs) -> `6281 ms` (`1` RPC, **50% fewer RPCs**, **38% latency lift**) across `Tavily`, `Exa`, `Firecrawl`, and `Frankfurter` with matching SHA-256 evidence fingerprint and `SUPPORTED` decision parity.

## Interpretation

The 256-token run saves 72% across 26 complete pricing packets versus extracted text. Token counts include serialized evidence metadata and exclude the decision envelope. Four missing-reference refusals are excluded from savings. Neither the synthetic fixtures nor the curated checks estimate web-wide accuracy. The baseline starts on the same pricing passage and moves forward through the HTML. The separated-note layout is intentionally challenging for this baseline.

The evidence view summarizes relationships. Inspect each node’s reference IDs for direct dependencies. Live source matching is lexical, version and plan rules are deliberately narrow, and directive warnings are heuristic. The Produck integration runs at query time. It is distinct from replaying a saved development workflow.
