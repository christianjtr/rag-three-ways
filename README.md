# rag-three-ways

[![CI](https://github.com/christianjtr/rag-three-ways/actions/workflows/ci.yml/badge.svg)](https://github.com/christianjtr/rag-three-ways/actions/workflows/ci.yml)

One retrieval-augmented generation API, three places to keep the vectors: **PostgreSQL +
pgvector**, **MongoDB Atlas Local**, and **Qdrant**. Same corpus, same chunker, same embedder,
same HTTP contract. Only the storage adapter changes.

The goal is not to crown a winner. It is to make the differences visible: how each engine models
a chunk, how filtering works, what the query looks like, and what you give up.

> **Status: complete.** The workspace, Docker shape, the core pipeline (chunker, embedder,
> extractive answer), the 48-game corpus, the HTTP API with generated OpenAPI, the illustrated
> showcase, all three storage adapters, and a CI pipeline that runs the contract suite against
> each store. `pnpm dev` defaults to the in-memory store (ADR 0020), so no Docker is needed;
> `pnpm dev:postgres|mongo|qdrant` runs one store, its API, and the showcase. The
> [Pages build](https://christianjtr.github.io/rag-three-ways/) uses recorded results; the live
> 3/3 comparison runs locally. See [Roadmap](#roadmap).

## Motivation

RAG demos usually change three things at once: the chunker, the embedding model, and the vector
store. When the answers differ, you cannot tell which change caused it. I wanted a fair
comparison: one corpus, one chunker, one embedder, one HTTP contract, and only the storage
adapter swapped.

The second motivation is didactic. The interesting work is not "call a vector database"; it is
how each engine represents a chunk, how metadata filters interact with the vector index, what
the similarity score actually means, and what operational cost you accept. This repository makes
those differences readable in code and in the ADRs, and keeps them honest with a shared contract
suite.

It is a portfolio project, not a product: it runs locally, has no auth, and deliberately stops at
extractive answers. The point is to show the trade-offs clearly, not hide them behind a
framework.

## The idea

```
                   ┌──────────────────────────┐
  corpus/games.jsonl│  chunker  →  embedder    │  384d, local ONNX model
                   └────────────┬─────────────┘
                                │ same vectors
              ┌─────────────────┼─────────────────┐
              ▼                 ▼                 ▼
        PostgreSQL          MongoDB            Qdrant
        + pgvector        Atlas Local         (native)
              └─────────────────┼─────────────────┘
                                ▼
                 one HTTP API, one contract
                 STORE=postgres | mongo | qdrant
```

| Flavor | Image | Why it is here |
| --- | --- | --- |
| `postgres` | `pgvector/pgvector:pg18` | Vectors next to relational data, SQL filters, HNSW |
| `mongo` | compact derivative of `mongodb/mongodb-atlas-local:8.0` | Documents, `$vectorSearch`, filter fields in the index |
| `qdrant` | `qdrant/qdrant:v1.20.3` | Purpose-built vector DB, payload filters, native scoring |

## Results

Retrieval first: the same corpus, chunker, pinned embedder, and HTTP contract go to all three
stores; only the store changes. The pipeline embeds the question, ranks chunks, and quotes them.
It does not ask an LLM to rewrite the query or generate a free-form answer.

<!-- metrics:start -->
Measured 2026-12-06 · darwin arm64 · Apple M2 Pro · 32 GB · Node v25.8.2
Corpus: 48 documents · 2,258 chunks · 384 dimensions · Model: Xenova/all-MiniLM-L6-v2 @ 751bff3 · fp32 · cpu

| Store | Recall@5 | MRR | p50 | p95 | Seed |
| --- | ---: | ---: | ---: | ---: | ---: |
| PostgreSQL | 67.8% | 0.669 | 105.7 ms | 112.5 ms | 28.1 s |
| MongoDB | 67.8% | 0.669 | 104.5 ms | 202.5 ms | 25.6 s |
| Qdrant | 67.8% | 0.669 | 78.8 ms | 182.0 ms | 26.4 s |

All three stores returned the same five documents for every one of the 30 questions.
PostgreSQL and Qdrant use exact scans at this corpus size; MongoDB uses an approximate index. Scores are store-native and not comparable; document IDs and ranks are the comparison.

Method, per-question results, and caveats: [docs/evaluation.md](./docs/evaluation.md).
<!-- metrics:end -->

The average mixes two kinds of questions. Content questions — characters, places, mechanics —
usually put the right article first. Metadata questions — "Which games came out in 2017?" — ask
for a column scan: the embedding cannot see the `year` field, and the pipeline does not turn a
question into a filter. Use the explicit `filters` object for those (the example below does).
Every miss is listed in [docs/evaluation.md](./docs/evaluation.md#where-recall5-falls-short).

![Live 3/3 comparison in the showcase](./docs/assets/showcase-live.png)

The table is generated from `apps/api/eval/results.json` and `seed.json`; the method,
per-question results, and caveats are in [docs/evaluation.md](./docs/evaluation.md).

## Quickstart

`pnpm install` once. Pick a path:

| Path | Needs | Command | Open |
| --- | --- | --- | --- |
| No Docker | Node 26, pnpm 12.25.1 | `pnpm dev:memory` | http://localhost:5173 |
| One real store | + Docker Engine/Compose v2, 8 GB RAM | `pnpm dev:postgres` (or `mongo`, `qdrant`) | http://localhost:5173 |
| Full stack | + 16 GB RAM, ~6 GB disk | `pnpm stack:up` | http://localhost:8080 |

Node 26 is pinned in `.nvmrc`; pnpm 12.25.1 comes from Corepack. Docker is only needed for the
real stores. The first run downloads the Docker images and the 87 MB ONNX model; later runs
reuse the model cache and store volumes. Ports 3001–3003, 5432, 27017, 6333–6334, 8080, and 5173
are fixed defaults. Check `node -v`, `pnpm -v`, and `docker compose version` before the first
run.

```bash
pnpm dev            # API only, in-memory store
pnpm dev:memory     # API + showcase on http://localhost:5173
```

`pnpm dev` boots the API on an in-memory store seeded from the corpus, so it works without
containers. The first boot downloads the ONNX model into `.cache/models`; later boots reuse it.
To pre-fetch it, run `pnpm --filter @rag/api fetch-model`. One store plus its API and the
showcase:

```bash
pnpm dev:postgres   # or pnpm dev:mongo, pnpm dev:qdrant
```

For the real stores, the first boot embeds the corpus in bounded batches and seeds the empty
store; later boots reuse it. The seed only runs when the store is empty, so after changing the
corpus reset the store; `docker compose down -v` removes all three volumes. Each `pnpm dev:*`
script leaves its store container running; stop the three stores with `pnpm stores:down`.

`.env.example` documents every variable. Copy it to `.env` only if you want to change the
defaults; it starts with `STORE=memory`.

The `mongo` service builds a compact image instead of running the official one: 1.26 GB on disk
against 2.09 GB, built once from `mongodb/mongodb-atlas-local:8.0` by dropping `mongosh`, the
dump/restore tools and the JDK build files. It keeps `mongod`, `mongot` and the Atlas runner, so
`$vectorSearch` is unchanged. See
[ADR 0025](./memory/adrs/0025-mongodb-image-weight.md) for the numbers and the alternatives
rejected. Because the runner names the replica set after the hostname, compose pins
`hostname: mongo` and keeps `/data/configdb` in a named volume; the first boot after switching
from the official image needs a fresh volume (`docker compose down -v`).

Full stack (three stores, three APIs, and the showcase):

```bash
pnpm stack:up       # docker compose up -d --build --wait
pnpm stack:down     # stop and remove the containers
```

`--wait` returns only after the three stores and three APIs are healthy, so the showcase starts
last and its first load already has live APIs (ADR 0031).

| Service | URL |
| --- | --- |
| API (Postgres) | http://localhost:3001 |
| API (MongoDB) | http://localhost:3002 |
| API (Qdrant) | http://localhost:3003 |
| Showcase | http://localhost:8080 |

## Use the API

The API listens on `http://localhost:3001` by default. Swagger UI is at `/docs`; the spec is
served at `/openapi.json` and `/openapi.yaml`, and committed at
[`docs/openapi.yaml`](./docs/openapi.yaml).

| Method | Path | What it does |
| --- | --- | --- |
| `GET` | `/health` | Process, store, and embedder status |
| `GET` | `/api/v1/meta` | Store name, dimensions, document and chunk counts |
| `POST` | `/api/v1/search` | Embed the query and return ranked chunks |
| `POST` | `/api/v1/answer` | Return an extractive answer with citations |
| `GET` | `/api/v1/documents/:id` | Return one article and all of its chunks |
| `POST` | `/api/v1/chunk` | Preview how a text would be split |

```bash
curl -s localhost:3001/health

curl -s localhost:3001/api/v1/search \
  -H 'content-type: application/json' \
  -d '{"query":"Which Valve games are first-person shooters?","topK":3,"filters":{"developer":"Valve"}}'

curl -s localhost:3001/api/v1/answer \
  -H 'content-type: application/json' \
  -d '{"query":"Which Nintendo games are platformers?","topK":5}'

curl -s localhost:3001/api/v1/chunk \
  -H 'content-type: application/json' \
  -d '{"text":"A short paragraph to split.","maxChars":100}'
```

`score` is store-native and not comparable across stores; `rank` is the only cross-store ordering
signal (ADR 0006).

## Showcase

The showcase is a static one-page site: vanilla TypeScript, Motion, and SVG. Six chapters walk
from the retrieval loop to chunking, embeddings, the three stores, live retrieval, and the system
behind them; the last chapter has hand-authored architecture and request-sequence diagrams. In
local mode it calls the three APIs directly from the browser:

```bash
pnpm dev:showcase        # http://localhost:5173
```

It expects an API on `3001` (Postgres card), `3002` (MongoDB), and `3003` (Qdrant). Each card is
independent: if an API is unreachable or returns the wrong store, that card falls back to the
committed sample and shows `Offline`; the other cards stay live. Requests time out after 2.5 s,
and the animation respects `prefers-reduced-motion`. `pnpm dev:postgres|mongo|qdrant` starts one
API and the showcase; the full compose stack serves the same page at `http://localhost:8080`.

The Pages workflow publishes the same page at
[christianjtr.github.io/rag-three-ways](https://christianjtr.github.io/rag-three-ways/) in
sample-only mode. Pages is HTTPS and cannot call the local HTTP APIs, so the hosted copy hides
the query form and shows the recorded results. Run `pnpm stack:up` and open
`http://localhost:8080` for the live 3/3 comparison (ADR 0029).

With only `pnpm dev` (memory store on `3001`), the Postgres card is not live: the showcase rejects
a response whose `store` is not `postgres`.

## Commands

```bash
pnpm dev              # API only, in-memory store, no build step
pnpm dev:memory       # API + showcase on :5173, in-memory store
pnpm dev:postgres     # Postgres container + API + showcase
pnpm dev:mongo        # MongoDB container + API + showcase
pnpm dev:qdrant       # Qdrant container + API + showcase
pnpm stores:up        # the three stores, with healthchecks
pnpm stores:down      # stop the three stores
pnpm stack:up         # all seven compose services
pnpm stack:down       # stop and remove the stack
pnpm dev:showcase     # showcase only, esbuild serve on :5173
pnpm lint             # eslint
pnpm typecheck        # tsc --noEmit in every package
pnpm test             # unit + HTTP + showcase tests, no Docker
pnpm test:coverage    # line coverage for the unit-testable surface
pnpm test:int         # contract suite against the real stores
pnpm corpus           # regenerate corpus/games.jsonl and SOURCES.md from Wikipedia
pnpm openapi          # regenerate docs/openapi.yaml from the Zod schemas
pnpm build            # esbuild bundles
```

The contract suite writes to the stores it points at. Start them and wait for their healthchecks
before running it:

```bash
pnpm stores:up
pnpm test:int
```

`test:int` empties and re-seeds each store with three fixture articles, so never point it at data
you want to keep. CI uses the same command and the same healthchecks (ADR 0026).

## Layout

```
apps/api        one API, three store adapters (core is store-agnostic)
apps/showcase   one illustrated page, vanilla TS + Motion + SVG
corpus          snapshotted game articles (CC BY-SA 4.0) and sources
docs            architecture, glossary, handoff, generated OpenAPI spec
docker/         compact MongoDB Atlas Local derivative
deploy/         nginx config for the showcase
compose.yaml    three stores, three APIs, and the showcase
Dockerfile      api and showcase build targets
memory/adrs     every architecture, technology, and approach decision
```

## Documentation

| Document | What it answers |
| --- | --- |
| [Architecture](./docs/architecture.md) | How the API, pipeline, and showcase fit together |
| [Glossary](./docs/glossary.md) | What the jargon means |
| [Evaluation](./docs/evaluation.md) | Retrieval metrics, method, and per-question results |
| [Handoff](./docs/handoff.md) | Current state, risks, and next steps |
| [ADRs](./memory/adrs/README.md) | Why each decision was made |
| [OpenAPI](./docs/openapi.yaml) | The HTTP contract |

## Decisions

Every non-trivial choice is an [ADR](./memory/adrs/README.md), including the storage matrix and
what was rejected. Start with:

- [0001 — One API, three adapters](./memory/adrs/0001-one-api-three-adapters.md)
- [0002 — Storage matrix](./memory/adrs/0002-storage-matrix.md)
- [0006 — HTTP contract and score semantics](./memory/adrs/0006-http-contract.md)
- [0012 — v1 scope](./memory/adrs/0012-v1-scope.md)

## Roadmap

- [x] Workspace, Docker shape, ADRs
- [x] Corpus snapshot (48 games, 2,258 chunks)
- [x] Pipeline: chunker, embedder, extractive answer
- [x] HTTP API and generated OpenAPI (`/docs`)
- [x] Seed: embed the corpus and load it into a store
- [x] PostgreSQL + pgvector adapter
- [x] Qdrant adapter
- [x] MongoDB adapter
- [x] Illustrated showcase with architecture and sequence diagrams
- [x] CI and docs polish
- [x] GitHub Pages preview and local live mode
- [x] Repository rename to `rag-three-ways`

## License

Code: [MIT](./LICENSE). Corpus text: CC BY-SA 4.0, see [`corpus/`](./corpus).

---

### En español

Un solo API de RAG y tres formas de guardar los vectores: PostgreSQL + pgvector, MongoDB Atlas
Local y Qdrant. Mismo corpus, mismo chunker, mismo embedder, mismo contrato HTTP; solo cambia el
adaptador de almacenamiento (`STORE=postgres|mongo|qdrant`). El objetivo es comparar los motores
sin que las diferencias vengan del código de alrededor. Cada decisión está documentada como ADR en
[`memory/adrs`](./memory/adrs/README.md), en inglés, porque el repositorio es parte del portafolio.
