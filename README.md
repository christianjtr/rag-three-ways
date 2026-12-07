# rag-three-ways

[![CI](https://github.com/christianjtr/rag-three-ways/actions/workflows/ci.yml/badge.svg)](https://github.com/christianjtr/rag-three-ways/actions/workflows/ci.yml)

**Retrieval first.** One corpus, one chunker, one pinned embedder, one HTTP contract, and three
places to keep the vectors: **PostgreSQL + pgvector**, **MongoDB Atlas Local**, and **Qdrant**.
The pipeline turns a question into a vector, asks the store for the nearest chunks, and returns
them ranked; the answer endpoint quotes those chunks with citations. There is no query rewriting,
no prompt builder, and no LLM generation.

The goal is not to crown a winner. It is to make the differences visible: how each engine models
a chunk, how filters meet the index, what a similarity score means, and what you give up.

> **Status: complete for the retrieval scope.** The workspace, Docker shape, pipeline (chunker,
> pinned embedder, extractive answer), the 48-game corpus, the HTTP API with generated OpenAPI,
> the illustrated showcase, all three storage adapters, and a CI contract suite against each
> store are in place. The [30-question evaluation](#results) is published. `pnpm dev` defaults to
> the in-memory store (ADR 0020), so no Docker is needed. The
> [Pages build](https://christianjtr.github.io/rag-three-ways/) uses recorded results; the live
> 3/3 comparison runs locally. Generation is out of scope; see [Why no generation?](#why-no-generation).

## Motivation

RAG demos usually change three things at once: the chunker, the embedding model, and the vector
store. When the answers differ, you cannot tell which change caused it. This repository changes
one thing: the storage adapter. Everything above it is shared and pinned.

The second motivation is didactic. The interesting work is not "call a vector database"; it is how
each engine represents a chunk, how metadata filters interact with the vector index, what the
similarity score actually means, and what operational cost you accept. Those differences are
readable in the adapters and the ADRs, and the contract suite keeps them honest.

It is a portfolio project, not a product: it runs locally, has no auth, and stops at retrieval
plus extractive citations. The point is to show the trade-offs clearly, not hide them behind a
framework.

## The idea

```
                    ┌──────────────────────────┐
corpus/games.jsonl  │  chunker  →  embedder    │  384d, local ONNX model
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
| `postgres` | `pgvector/pgvector:0.8.7-pg18` | Vectors next to relational data, SQL filters, HNSW |
| `mongo` | compact derivative of `mongodb/mongodb-atlas-local:8.0` | Documents, `$vectorSearch`, filter fields in the index |
| `qdrant` | `qdrant/qdrant:v1.20.3` | Purpose-built vector DB, payload filters, native scoring |

What each piece implies:

| Piece | What it is | What it implies |
| --- | --- | --- |
| Corpus | 48 Wikipedia game articles, snapshotted as JSONL, 2,258 chunks | Every run sees the same text. There is no ingestion pipeline, and the numbers describe this corpus only. |
| Chunker | Section-aware splits, about 900 characters with 180 characters of overlap | A result is a **chunk**, not an article: several hits can come from one document, and a fact cut at a boundary can be harder to find. |
| Embedder | `Xenova/all-MiniLM-L6-v2`, revision `751bff3`, 384 dimensions, `fp32` on CPU, pinned | It matches meaning, not exact keywords. It runs locally with no API key. Changing the model or revision changes every vector and needs a full reseed. |
| Store | One adapter per engine behind the same `Store` port | The contract is shared; the index, filter execution, and score scale are not. |
| API | `POST /api/v1/search`, `POST /api/v1/answer`, document and chunk endpoints | One client works against all three. `rank` is comparable across stores; `score` is not. |
| Evaluation | 30 labeled questions, same requests to every store | Ties are expected when the engines see the same vectors. The evaluation publishes that instead of inventing a winner. |

## How a query flows

1. **The client asks.** `POST /api/v1/search` with a question, an optional `topK` (default 5,
   maximum 50), and optional metadata `filters` such as `{"developer":"Valve"}`.
2. **The question becomes a vector.** The pinned ONNX MiniLM model tokenizes the text and returns
   384 numbers. The same weights run on every store.
3. **The adapter translates the request.** PostgreSQL uses the `<=>` distance operator plus SQL
   predicates; MongoDB builds a `$vectorSearch` stage with an index filter; Qdrant sends the
   vector and a payload filter. Each engine decides whether to use its HNSW index or an exact
   scan.
4. **The store ranks its candidates.** The adapter returns rows in the engine's order and numbers
   them `1..n`. Those numbers become `rank`; the engine's similarity number becomes `score`.
5. **The API returns chunks.** Each hit carries the text, document id, section, URL, metadata,
   `score`, and `rank`. There is no document de-duplication: two chunks from the same article can
   appear in one result.
6. **`/answer` quotes.** The extractive endpoint reads the top three chunks, splits them into
   sentences, prefers sentences that share tokens with the question, and returns up to four of
   them with citations. No model writes new text.

## Results

Retrieval first: the same corpus, chunker, pinned embedder, and HTTP contract go to all three
stores; only the store changes. The pipeline embeds the question, ranks chunks, and quotes them.
It does not ask an LLM to rewrite the query or generate a free-form answer.

<!-- metrics:start -->
Measured 2026-12-07 · darwin arm64 · Apple M2 Pro · 32 GB · Node v25.8.2
Corpus: 48 documents · 2,258 chunks · 384 dimensions · Model: Xenova/all-MiniLM-L6-v2 @ 751bff3 · fp32 · cpu

| Store | Recall@5 | MRR | p50 | p95 | Seed |
| --- | ---: | ---: | ---: | ---: | ---: |
| PostgreSQL | 67.8% | 0.669 | 17.4 ms | 24.5 ms | 28.7 s |
| MongoDB | 67.8% | 0.669 | 17.1 ms | 25.3 ms | 26.7 s |
| Qdrant | 67.8% | 0.669 | 15.8 ms | 29.2 ms | 26.1 s |

All three stores returned the same five documents for every one of the 30 questions.
PostgreSQL and Qdrant use exact scans at this corpus size; MongoDB uses an approximate index. Scores are store-native and not comparable; document IDs and ranks are the comparison.

Method, per-question results, and caveats: [docs/evaluation.md](./docs/evaluation.md).
<!-- metrics:end -->

The average mixes two kinds of questions. Content questions — characters, places, mechanics —
usually put the right article first. Metadata questions — "Which games came out in 2017?" — ask
for a column scan: the embedding cannot see the `year` field, and the pipeline does not turn a
question into a filter. Use the explicit `filters` object for those (the example below does).
Every miss is listed in [docs/evaluation.md](./docs/evaluation.md#where-recall5-falls-short).

What the columns mean:

| Metric | Reading |
| --- | --- |
| **Recall@5** | Of the articles labeled relevant for a question, the fraction found in the first five unique documents. Averaged over 30 questions. |
| **MRR** | Mean reciprocal rank of the first relevant article: `1` when it is first, `0.5` when it is second, `0` when it is absent. |
| **p50 / p95** | Wall time around the HTTP call: half, respectively 95%, of questions finished faster than this. |
| **Seed** | Reset, embed, and upsert the whole corpus into an empty store. It is a fill cost, not a query cost. |
| **TopK fill** | Share of requests that returned the full 25 chunks. Shown in the full table in [docs/evaluation.md](./docs/evaluation.md). |

The stores tie because they receive identical vectors and, at 2,258 chunks, PostgreSQL and Qdrant
scan exactly. MongoDB uses its vector index and could diverge at a larger scale. A tie is the
finding, not a bug. Scores are native to each engine, so compare ranks and document ids, never
raw scores.

![The live showcase on localhost:8080: all three cards measured, with the recorded metrics below](docs/assets/showcase-live.png)

*Live 3/3 mode after `pnpm stack:up`: every card answered from its own store, and the measured
table closes the chapter.*

## Quickstart

`pnpm install` once. Pick a path:

| Path | Needs | Command | Open |
| --- | --- | --- | --- |
| No Docker | Node 26, pnpm 12.25.1 | `pnpm dev:memory` | http://localhost:5173 |
| One real store | + Docker Engine/Compose v2, 8 GB RAM | `pnpm dev:postgres` (or `mongo`, `qdrant`) | http://localhost:5173 |
| Full stack | + 16 GB RAM, ~6 GB disk | `pnpm stack:up` | http://localhost:8080 |

Node 26 is pinned in `.nvmrc`; pnpm 12.25.1 comes from Corepack. Docker is only needed for the
real stores. The first run downloads the Docker images and the ~86 MB ONNX model; later runs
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

Full stack (three stores, three APIs, and the showcase):

```bash
pnpm stack:up       # docker compose up -d --build --wait
pnpm stack:down     # stop and remove the containers
```

`--wait` returns only after the three stores and three APIs are healthy, so the showcase starts
last and its first load already has live APIs (ADR 0031). The first boot embeds 2,258 chunks in
each API container; after the model is loaded, expect about 26 seconds per store and a busy CPU
for a few minutes. The MongoDB service is a compact derivative of Atlas Local; switching from the
official image needs a fresh volume (`docker compose down -v`). See
[ADR 0025](./memory/adrs/0025-mongodb-image-weight.md).

| Service | URL |
| --- | --- |
| API (Postgres) | http://localhost:3001 |
| API (MongoDB) | http://localhost:3002 |
| API (Qdrant) | http://localhost:3003 |
| Showcase | http://localhost:8080 |

### What you will see

The showcase calls all three API ports. It does not guess or fake a live card: a card either gets
a response from the store it expects, or it says `Offline` and shows the committed sample.

| Run | APIs started | Page | Live cards after Run query | What that looks like |
| --- | --- | --- | ---: | --- |
| `pnpm dev:memory` | memory on `:3001` | `:5173` | 0/3 | Every card says `Offline` and keeps the sample rows; the rest of the page works. |
| `pnpm dev:postgres` | PostgreSQL on `:3001` | `:5173` | 1/3 | The PostgreSQL card is live; MongoDB and Qdrant say `Offline` and show the sample. |
| `pnpm dev:mongo` | MongoDB on `:3002` | `:5173` | 1/3 | The MongoDB card is live; the other two fall back to the sample. |
| `pnpm dev:qdrant` | Qdrant on `:3003` | `:5173` | 1/3 | The Qdrant card is live; the other two fall back to the sample. |
| `pnpm dev:showcase` | none | `:5173` | 0/3 | UI only; all cards stay on the sample. |
| `pnpm stack:up` | all three | `:8080` | 3/3 | The screenshot in [Results](#results). |
| [GitHub Pages](https://christianjtr.github.io/rag-three-ways/) | none, static | public URL | 0/3 | Hosted preview: recorded results, query form hidden. |

The 3/3 agreement line also tells you whether the stores picked the same #1 article and how many
articles the three top-3 lists share. With 3/3 you can press Run query and compare rankings; with
1/3 only one card is a real measurement.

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
signal (ADR 0006). Filters are explicit: the API does not infer `year`, `genre`, or `developer`
from the question. Pass them in `filters` when the question is about metadata.

## Showcase

The showcase is a static one-page site: vanilla TypeScript, Motion, and SVG. Six chapters walk
from the retrieval loop to chunking, embeddings, the three stores, live retrieval, and the system
behind them; the last chapter has hand-authored architecture and request-sequence diagrams. The
live chapter ends with the "Measured, not claimed" table, generated from the same evaluation run
as [Results](#results). In local mode it calls the three APIs directly from the browser:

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

![The hosted showcase on GitHub Pages: hidden query form, recorded sample cards, and the published metrics](docs/assets/showcase-pages.png)

*The hosted build at [christianjtr.github.io/rag-three-ways](https://christianjtr.github.io/rag-three-ways/):
the query form is gone, every card says `Sample`, and the page states that the results are
recorded. The live comparison above needs the local stack.*

## Why no generation?

Generation is deliberately out of scope. The variable under test is the store: if an LLM rewrote
the query or wrote the answer, two runs could differ for reasons unrelated to PostgreSQL, MongoDB,
or Qdrant, and the comparison would stop being about storage.

This is still a RAG pipeline in the retrieval half of RAG. It embeds, searches, filters, ranks,
and quotes. `POST /answer` is **extractive**: it selects sentences that already exist in the
retrieved chunks and cites them. There is no prompt, no model call, and no free-form text.

That choice keeps the evaluation cheap to reproduce and the claims narrow. Generation, query
rewriting, hybrid retrieval, and reranking are listed in [Nice to have](#nice-to-have) instead of
being hidden behind a demo.

## Common confusions

- **"All three stores tie. Did the comparison fail?"** No. They receive identical vectors, and at
  2,258 chunks PostgreSQL and Qdrant use exact scans. Ties are the expected result; MongoDB's
  approximate index is the one that could diverge at scale.
- **"MongoDB shows 0.81 and Qdrant 0.61. Is MongoDB better?"** No. Each engine has its own score
  scale. Compare `rank` and document ids across stores, never raw `score`.
- **"Why doesn't 'Which games came out in 2017?' work?"** A vector is not a table scan, and the
  API does not infer filters. Use `"filters":{"year":2017}`.
- **"Does `topK: 5` return five articles?"** No, five chunks. Several chunks can belong to the
  same article; the response does not de-duplicate documents.
- **"Is the answer generated?"** No. `/answer` quotes sentences from the top chunks and cites
  them. It can sound terse because it never writes a transition.
- **"Why does one-store mode show only 1/3 live?"** The showcase always calls all three ports.
  One real API answers; the other two are unreachable and fall back to the sample.
- **"Can I change the model?"** Yes, but every vector changes. Re-seed all stores and regenerate
  the evaluation; the published numbers only describe the pinned revision.

## Current limitations

| Area | Limitation | Why it is acceptable here |
| --- | --- | --- |
| Corpus | 48 articles, fixed snapshot, no ingestion or incremental update | Reproducibility matters more than freshness for a storage comparison. |
| Scale | 2,258 chunks; PostgreSQL and Qdrant use exact scans | The project measures engines, not a production load. ANN behavior at scale is [Nice to have](#nice-to-have). |
| Model | English MiniLM, 256-token limit; chunks stay under ~900 characters | It runs locally on CPU with no API key or per-query cost. |
| Generation | None; `/answer` is extractive | Keeps the comparison about retrieval, not prompt wording. |
| Hybrid / rerank | No keyword retrieval, fusion, or cross-encoder | One variable at a time: the store. |
| Auth | None; local-only API | It is a portfolio demo, not a multi-tenant service. |
| Hosted demo | Pages is static and cannot call local HTTP APIs | The recorded sample is disclosed; live 3/3 runs locally. |
| Observability | Health endpoint and logs, no metrics or tracing | The evaluation covers quality and latency; operations are out of scope. |
| Operations | Single machine, Docker Compose, no HA or backups | The goal is a readable comparison, not production deployment. |
| Evaluation | 30 author-labeled questions, one run, one machine | Indicative, not statistical significance; the method and every miss are published. |

## Nice to have

Explicitly out of scope for this repository, in rough order of value:

- **Grounded generation** over the retrieved chunks, with the same citations.
- **Query rewriting and filter inference** so metadata questions work without hand-written filters.
- **Hybrid search**: BM25 or another lexical retriever fused with the vector results.
- **Reranking** the top candidates with a cross-encoder before returning them.
- **Ingestion and incremental updates** instead of a snapshotted corpus.
- **Auth, rate limits, and per-user collections** for a hosted version.
- **Live hosted APIs** so the Pages preview can run the real comparison.
- **Observability**: request traces, latency histograms, and per-store dashboards.
- **Larger-corpus ANN study**: recall and latency as the exact-scan threshold is crossed.
- **More questions and languages**, with inter-annotator agreement.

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
pnpm eval             # 30 questions against all three running APIs
pnpm eval:seed        # reset + reseed all three stores (destructive; add --yes)
pnpm eval:report      # regenerate docs/evaluation.md, the README table, and showcase metrics
pnpm record:sample    # regenerate the showcase fallback from a live 3/3 run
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
you want to keep. `eval:seed` does the same to the full corpus. CI uses the same contract command
and the same healthchecks (ADR 0026).

## Layout

```
apps/api        one API, three store adapters (core is store-agnostic)
apps/api/eval   golden questions, raw results, and seed measurements
apps/showcase   one illustrated page, vanilla TS + Motion + SVG
corpus          snapshotted game articles (CC BY-SA 4.0) and sources
docs            architecture, evaluation, glossary, handoff, generated OpenAPI spec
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
| [Evaluation](./docs/evaluation.md) | Retrieval metrics, method, and per-question results |
| [Glossary](./docs/glossary.md) | What the jargon means |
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
- [0032 — PostgreSQL filtered HNSW](./memory/adrs/0032-postgres-filtered-hnsw.md)
- [0033 — Reproducible retrieval evidence](./memory/adrs/0033-reproducible-retrieval-evidence.md)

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
- [x] Pinned model revision and reproducible sample
- [x] PostgreSQL filtered HNSW regression
- [x] 30-question retrieval evaluation across the three stores

## License

Code: [MIT](./LICENSE). Corpus text: CC BY-SA 4.0, see [`corpus/`](./corpus).

## Glossary

<details>
<summary>Ten terms this README uses (click to expand)</summary>

| Term | Meaning |
| --- | --- |
| Chunk | A slice of an article small enough to embed and retrieve. The unit of search. |
| Embedding | A fixed-length vector that represents meaning; similar text gets nearby numbers. |
| Top-K | How many nearest chunks to ask for. Default 5, maximum 50. |
| Exact scan | Compare the query with every vector. Slower, guaranteed nearest neighbors. |
| ANN | Approximate nearest neighbor: use an index to avoid a full scan, possibly missing a true neighbor. |
| HNSW | The graph index PostgreSQL and Qdrant use for ANN. |
| Filter | A metadata constraint (`year`, `genre`, `developer`) applied with the vector search. |
| Score / rank | `score` is native to the engine; `rank` is the position and the only cross-store signal. |
| Extractive answer | An answer assembled from sentences already in the retrieved chunks, with citations. |
| Recall@5 / MRR | Retrieval quality: how many labeled articles appear in the top five, and how early the first one appears. |

The full vocabulary is in [docs/glossary.md](./docs/glossary.md).

</details>

---

### En español

Un solo API de recuperación (**retrieval first**) y tres formas de guardar los vectores:
PostgreSQL + pgvector, MongoDB Atlas Local y Qdrant. Mismo corpus, mismo chunker, mismo embedder
fijado por revisión, mismo contrato HTTP; solo cambia el adaptador de almacenamiento
(`STORE=postgres|mongo|qdrant`). El pipeline busca, filtra, ordena y cita fragmentos; no reescribe
la consulta ni genera texto con un LLM. La evaluación de 30 preguntas está publicada en
[Results](#results): los tres motores empatan en calidad, como predice la arquitectura, y difieren
en latencia y tiempo de carga. Cada decisión está documentada como ADR en
[`memory/adrs`](./memory/adrs/README.md), en inglés, porque el repositorio es parte del portafolio.
