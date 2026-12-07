# Handoff

Current state, known limits, risks, and the next sensible steps for `rag-three-ways`.

## Snapshot

| Item | State |
| --- | --- |
| Baseline | `main` at `d8d46bc` (2026-12-07), after #34 and the Dependabot batch |
| Status | v1 complete; retrieval evidence published |
| CI | Green on `main` after #33 (`checks`, `contract`, `image`, and Pages deploy); branch protection requires the three PR jobs |
| Runtime | Node 26 (`.nvmrc`), pnpm 12.25.1 |
| Corpus | 48 articles, 2,258 chunks, 384 dimensions |
| Model | `Xenova/all-MiniLM-L6-v2` at revision `751bff3`, `fp32`, CPU |
| Tests | 66 default (54 API unit/HTTP + 12 showcase), 41 contract |
| Coverage | 91.7% lines on the unit-testable surface (ADR 0027) |
| Images | `api` 1.64 GB, `mongo` 1.26 GB, `showcase` 103 MB |
| Stores | PostgreSQL 18 + pgvector 0.8.7, Atlas Local 8.0 derivative, Qdrant 1.20.3 |
| Evaluation | 30 questions, 67.8% Recall@5 / 0.669 MRR on all three; p50 15.8–17.4 ms; [evaluation](./evaluation.md) |

## What is done

- [x] pnpm workspace, multi-stage Dockerfile, compose stack, ADR process
- [x] 48-game corpus with sources and license
- [x] Shared chunker, embedder, extractive answer, and HTTP contract
- [x] Express 5 + Zod API with generated OpenAPI and Swagger UI
- [x] Seeding that embeds the corpus in bounded batches and loads an empty store
- [x] PostgreSQL + pgvector adapter
- [x] Qdrant adapter
- [x] MongoDB Atlas Local adapter with `$jsonSchema` validation
- [x] Compact MongoDB image (ADR 0025)
- [x] Illustrated showcase with architecture and sequence diagrams, querying the three APIs side by side
- [x] Per-store dev scripts, `stores:up/down`, and `stack:up/down`
- [x] Static sample-only showcase on GitHub Pages; live 3/3 stays local (ADR 0029)
- [x] Readable type scale and a three-path requirements card (no Docker, one store, full stack)
- [x] CI that runs lint, typecheck, tests, build, OpenAPI drift, contract tests, and image builds
- [x] Dependabot for npm, Docker, and GitHub Actions (ADR 0030)
- [x] API readiness healthchecks; the showcase starts after all three APIs (ADR 0031)
- [x] Branch protection on `main`: `checks`, `contract`, and `image` required; no force pushes or deletions
- [x] Repository rename to `rag-three-ways` and default branch `main`
- [x] Recorded showcase sample generated from a live 3/3 run and checked against the corpus (#28)
- [x] PostgreSQL filtered HNSW: strict-order iterative scans, pgvector 0.8.7 pin, forced-index regression (#29, ADR 0032)
- [x] Pinned ONNX model revision, dtype, and device in the runtime and the Docker prefetch (#30, ADR 0033)
- [x] 30-question retrieval evaluation with Recall@5, MRR, p50/p95, seed time, and topK fill (#31)
- [x] One-store dev scripts serve the port the showcase calls (#32)
- [x] README rewritten retrieval-first with the query flow, metrics, limitations, Nice to have, and a glossary (#33)

## Verify in 10 minutes

```bash
pnpm install
pnpm lint
pnpm typecheck
pnpm test
pnpm test:coverage
pnpm openapi && git diff --exit-code docs/openapi.yaml
```

For the real stores:

```bash
pnpm stores:up
pnpm test:int
pnpm stores:down
```

For the evaluation and the full showcase:

```bash
pnpm stack:up       # seven services, then open http://localhost:8080
pnpm eval:report && git diff --exit-code   # committed evidence regenerates cleanly
pnpm eval                                  # optional: fresh numbers on this machine
pnpm stack:down
```

`--wait` returns only after the three stores and three APIs are healthy; the showcase starts
last. The smallest readiness check is
`docker compose up -d --build --wait postgres api-postgres`.

`pnpm test:int` empties and re-seeds the stores it points at. Never run it against data you want
to keep. The fixture embedder keeps the suite offline and deterministic. If `test:int` ran since
the last full seed, run `pnpm eval:seed --yes` before `pnpm eval`.

## How to use it

- Run it: [README](../README.md).
- Explore the HTTP contract: Swagger UI at `http://localhost:3001/docs`, or the committed
  [`openapi.yaml`](./openapi.yaml).
- See the measured retrieval quality: [evaluation](./evaluation.md).
- Understand the shape: [architecture](./architecture.md).
- Look up a term: [glossary](./glossary.md).

Minimal request:

```bash
curl -s localhost:3001/api/v1/search \
  -H 'content-type: application/json' \
  -d '{"query":"Which Valve games are first-person shooters?","topK":3,"filters":{"developer":"Valve"}}'
```

## Architecture and code map

| Change | Start here |
| --- | --- |
| Chunking, embedding, answer selection | `apps/api/src/core/` |
| HTTP routes, schemas, errors | `apps/api/src/http/` |
| A store adapter | `apps/api/src/stores/`, `apps/api/test/contract/` |
| Seed and corpus loading | `apps/api/src/seed.ts`, `apps/api/src/corpus.ts`, `corpus/` |
| Retrieval evaluation | `apps/api/eval/`, `apps/api/scripts/eval*.ts`, `docs/evaluation.md` |
| Docker and compose | `Dockerfile`, `compose.yaml`, `docker/mongo/` |
| Showcase | `apps/showcase/src/` |
| CI | `.github/workflows/ci.yml`, ADR 0026 |

The rule that keeps the comparison honest: `core/` depends on the `Store` port, never on a
concrete adapter. `stores/index.ts` is the only module that knows all three exist. A new adapter
is done when the shared contract suite passes, not when its happy path works.

## Decisions

Read these first:

1. [0001](../memory/adrs/0001-one-api-three-adapters.md) — one API, three adapters.
2. [0002](../memory/adrs/0002-storage-matrix.md) — why these three stores.
3. [0004](../memory/adrs/0004-shared-pipeline.md) — one chunker and one embedder.
4. [0006](../memory/adrs/0006-http-contract.md) — contract and score semantics.
5. [0009](../memory/adrs/0009-one-image-three-services.md) — one image, three services.
6. [0012](../memory/adrs/0012-v1-scope.md) — v1 scope and deferred work.
7. [0020](../memory/adrs/0020-memory-store-for-development.md) — the memory store.
8. [0022](../memory/adrs/0022-postgres-schema-and-hnsw.md), [0023](../memory/adrs/0023-qdrant-point-model.md), [0024](../memory/adrs/0024-mongodb-atlas-vector-search.md) — the three store models.
9. [0025](../memory/adrs/0025-mongodb-image-weight.md) — the compact MongoDB image.
10. [0026](../memory/adrs/0026-ci-three-store-contract.md) — the CI contract job.
11. [0027](../memory/adrs/0027-coverage-scope.md) — what coverage measures.
12. [0028](../memory/adrs/0028-showcase-illustrated-tour.md) — the illustrated showcase.
13. [0029](../memory/adrs/0029-static-showcase-on-github-pages.md) — Pages preview, local live mode.
14. [0030](../memory/adrs/0030-dependabot-for-dependencies.md) — weekly dependency updates.
15. [0031](../memory/adrs/0031-api-readiness-healthchecks.md) — ordered startup with healthchecks.
16. [0032](../memory/adrs/0032-postgres-filtered-hnsw.md) — filtered HNSW needs strict-order iterative scans.
17. [0033](../memory/adrs/0033-reproducible-retrieval-evidence.md) — pin the model, publish the measurement.

ADR 0003 is superseded by 0019; ADR 0007 is superseded by 0018. The index has the full status.

## Limitations

These are deliberate v1 choices, not bugs. See ADR 0012.

**Product**

- Local-only API: no authentication, no multi-tenant model, no hosted backend. The static
  showcase is on Pages (ADR 0029).
- No ingestion API. The corpus is fixed and the demo seeds it; there is no upload or update path.
- No pagination. `topK` is capped at 50, and `GET /api/v1/documents/:id` returns the whole article.
- No LLM. Answers are extractive and come with citations.

**Retrieval**

- Dense vectors only. No BM25, hybrid search, RRF, or reranker.
- The evaluation is 30 author-written questions, one run on one machine. It is indicative, not
  statistically significant. Content questions rank well; metadata aggregation needs the
  explicit `filters` object because the API does not infer filters from the question.
- At 2,258 chunks, PostgreSQL and Qdrant use exact scans. ANN recall and latency at a larger
  corpus are not measured.
- Scores are store-native and not comparable across stores. Only `rank` is.
- No query-embedding cache; every search runs the model.
- The cold seed embeds 2,258 chunks in batches of 16. It is CPU-bound, so the first seed takes
  longer than one large batch, but peak memory stays bounded.

**Operations**

- No migration tool. `init()` creates or updates the schema; changing it needs a manual step.
- No metrics, traces, or request IDs. Logging is console output.
- No rate limiting. `POST /api/v1/chunk` and every search embed text on the CPU.
- The showcase is a demo, not monitoring. When an API is down it shows the recorded sample.
- `GET /health` reports the process, store name, and embedder. It does not ping the store after
  boot; a store that fails later shows up on the next search.
- The Pages build is sample-only: HTTPS cannot call the local HTTP APIs. Live retrieval requires
  the local stack (ADR 0029).
- The evaluation is manual and not in CI. It needs the pinned model, three seeded APIs, and the
  Docker stack; `eval:report` itself is deterministic and can run anywhere.

**Security**

- CORS is `*` for the local showcase (ADR 0021). There is no auth, no cookies, and no rate limit.
- Do not expose this stack to the public internet unchanged.

## Risks and mitigations

| Risk | Why it matters | Mitigation |
| --- | --- | --- |
| `pnpm test:int` wipes stores | It calls `reset()` before seeding | Run it only against the local compose project; never point it at shared data |
| `docker compose down -v` removes volumes | All three stores lose their seeded data | Expected; re-seed on the next boot. Do not run it on an environment you want to keep |
| MongoDB hostname and volume coupling | The Atlas runner names the replica set after the hostname; an old volume can fail to start | Keep `hostname: mongo` and the `mongoconfig` volume; use `down -v` when switching images (ADR 0025) |
| MongoDB derivative drifts from upstream | The compact image copies paths from `mongodb/mongodb-atlas-local:8.0`; a new upstream tag can break the build or `$vectorSearch` | CI builds and contract-tests the derivative; pin a digest or rebuild deliberately on upgrade |
| ONNX model changes | A different model or revision changes every vector and score | The revision is pinned in the runtime and the Docker prefetch (ADR 0033). Changing it requires a full reseed and a new evaluation |
| Pinned runtimes and images | Node 26, pnpm 12.25.1, pgvector 0.8.7-pg18, Qdrant 1.20.3, and Atlas Local 8.0 are exact; older environments fail | `.nvmrc`, `packageManager`, and compose tags are the contract. Upgrade deliberately |
| Port collisions | 3001–3003, 5432, 27017, 6333–6334, 8080, and 5173 are fixed defaults | Change `PORT` and compose mappings; `dev:mongo` and `dev:qdrant` pin 3002/3003 because the showcase calls those ports |
| CI cost and time | The contract job pulls a large source image and starts three stores; no layer cache | Acceptable for now; add `type=gha` cache if it becomes noisy (ADR 0026) |
| Branch protection scope | `main` requires the three CI jobs, but admins can bypass and the branch need not be up to date | Deliberate for a solo maintainer; turn on `enforce_admins` and strict checks when a second maintainer joins |
| Recorded sample goes stale | The hosted preview reads the committed `RECORDED` data | `pnpm record:sample` regenerates it from a live 3/3 run and refuses corpus ids that do not exist |
| Evaluation drift | Latency and rankings depend on the machine, the model revision, and the corpus | `results.json` records the host, model, corpus, commit, and raw per-question output; compare ranks and document ids, not scores |
| Dependabot majors | TypeScript 7 is open but blocked: `typescript-eslint` refuses to load with TS 7.0 | Keep it open; merge once typescript-eslint supports the TS 7 API (tracking issue #10940) |
| Public exposure | Wildcard CORS, no auth, CPU-bound embedding | Keep it local; put auth, limits, and an origin allowlist in front before exposing it |
| Corpus licensing | Article text is CC BY-SA 4.0; code is MIT | Keep `corpus/LICENSE` and `SOURCES.md` with any redistribution; share-alike applies to the text |

## Backlog

### P1 — repository hygiene

- Review the Dependabot queue after each weekly run; merge dev dependency and action bumps once
  CI passes, and give store image and toolchain majors a deliberate read (ADR 0030). TypeScript 7
  is the one open major, blocked on typescript-eslint; the workflow and Vite bumps are merged.
- Add request logging with request IDs and a `/metrics` endpoint.
- Add the evaluation to CI on a runner with a persistent model cache and a seeded stack.

### P2 — demo polish

- **Showcase GIFs** after the visual polish: record 2–3 short loops (pipeline, chunking, three
  vaults) with the three APIs live, store them under `docs/assets/showcase/`, and embed them in
  the README. Keep each GIF under ~5 MB and verify the page still respects
  `prefers-reduced-motion`.
- Before recording: 3/3 APIs live, responsive at mobile and desktop widths, no layout shift,
  correct badges, and a visible fallback when an API is down.
- Add a query-embedding cache if repeated queries become common.
- Expand the golden set and run it on a second machine; publish confidence intervals rather than
  a single run.

### P3 — v1.1 retrieval depth

From ADR 0012:

- Hybrid search (BM25 plus vectors, RRF).
- Reranker.
- Optional hosted LLM generator.
- 2D projection of the embedding space.
- Exact-versus-ANN comparison toggle.
- Six progressive lessons.

### Explicitly out of scope

Authentication, cloud deployment, npm publishing, and a CLI or project generator (ADR 0012).

## GitHub metadata

These settings live in GitHub, not in this repository.

**About**

```text
One RAG pipeline, three vector stores: PostgreSQL + pgvector, MongoDB Atlas Local, and Qdrant. Same corpus, chunker, embedder, and HTTP contract — only the storage adapter changes. Node 26 + TypeScript, with ADRs, contract tests, an illustrated showcase, and extractive answers (no LLM in v1).
```

**Topics**

```text
rag, retrieval-augmented-generation, vector-database, vector-search, pgvector, postgresql, mongodb, mongodb-atlas, qdrant, embeddings, semantic-search, typescript, nodejs, docker, openapi, onnx, ai-engineering, database-comparison, software-architecture, portfolio-project
```

Optional command if `gh` is authenticated:

```bash
gh repo edit christianjtr/rag-three-ways \
  --description "One RAG pipeline, three vector stores: PostgreSQL + pgvector, MongoDB Atlas Local, and Qdrant. Same corpus, chunker, embedder, and HTTP contract — only the storage adapter changes. Node 26 + TypeScript, with ADRs, contract tests, an illustrated showcase, and extractive answers (no LLM in v1)." \
  --add-topic rag,retrieval-augmented-generation,vector-database,vector-search,pgvector,postgresql,mongodb,mongodb-atlas,qdrant,embeddings,semantic-search,typescript,nodejs,docker,openapi,onnx,ai-engineering,database-comparison,software-architecture,portfolio-project
```

**Website:** `https://christianjtr.github.io/rag-three-ways/`; the API stays local.

**Branch protection:** `main` requires `checks`, `contract`, and `image`. Force pushes and
deletions are off. Admins may bypass, and strict up-to-date is off so a green branch does not need
a rebase after every merge.

**Social preview:** use a still from the showcase once the GIFs exist. Until then, the default is
fine.

## First tasks for the next owner

1. Run the verification commands above and confirm the CI baseline.
2. Read the decisions in the reading order above.
3. Pick one P1 item. Request logging and the metrics endpoint are the highest-value next steps;
   the dependency queue is automated, and the toolchain majors need a deliberate pass.
4. If you change architecture, stack, dependencies, or approach, add a new ADR in the same pull
   request. Existing ADRs are immutable.
5. If you change the corpus or the model, regenerate `SOURCES.md`, re-seed every store, run
   `pnpm record:sample`, and regenerate the evaluation.

## Docs map

| Document | What it answers |
| --- | --- |
| [README](../README.md) | How to run it, and what each piece implies |
| [Architecture](./architecture.md) | How the API, pipeline, and showcase fit together |
| [Evaluation](./evaluation.md) | Retrieval metrics, method, and per-question results |
| [Glossary](./glossary.md) | What the jargon means |
| [OpenAPI](./openapi.yaml) | The HTTP contract |
| [ADRs](../memory/adrs/README.md) | Why each decision was made |
| [Corpus README](../corpus/README.md) | Source, shape, and license of the corpus |
