# 0033. Reproducible retrieval evidence: pinned model, golden set, generated sample

- Status: Accepted
- Date: 2026-12-06
- Deciders: Christian Torrealba
- Supersedes: —

## Context

The project compares three vector stores behind one embedder. If the embedder changes between
runs, scores, rankings, and the recorded showcase sample change with it. Before this decision:

- The ONNX model was referenced by name only (`Xenova/all-MiniLM-L6-v2`). A model repository
  update, a different `dtype` default, or a different execution device could silently change
  every vector.
- The showcase's committed fallback was written by hand. It listed documents the sample query
  did not actually rank in the top 3 and scores that matched no store.
- There was no retrieval metric. "It works" rested on a handful of contract assertions and a
  visual demo, not on a labeled question set.

The comparison is retrieval-first (ADR 0012): it ends at chunks, scores, and an extractive
answer. Generation is out of scope, so the evidence must be retrieval evidence.

## Decision

**Pin the model.** Runtime and the Docker prefetch script share one set of constants in
`apps/api/src/core/onnx-embedder.ts`:

- model `Xenova/all-MiniLM-L6-v2`
- revision `751bff37182d3f1213fa05d7196b954e230abad9`
- `dtype: fp32`
- `device: cpu`

`MODEL_ID` can still override the model for an experiment. A custom model keeps the explicit
`fp32`/CPU settings but is not revision-pinned; the pin belongs to the shipped model. The Docker
build runs `fetch-model`, which uses the same constants, and copies the resulting cache into the
runtime image.

**Record a real sample.** `pnpm record:sample` queries the three live APIs with the committed
sample query and writes `apps/showcase/src/recorded.ts`. A test validates every recorded
`documentId` and URL against `corpus/games.jsonl`. The hosted preview continues to say that the
results are recorded.

**Label a golden set.** `apps/api/eval/golden.jsonl` holds 30 questions with document-level
labels. Labels name the corpus article, not a chunk, because chunk boundaries are an
implementation detail and a relevant article can match in more than one section. A test checks
every label against the corpus.

**Publish measured results.** `pnpm eval` reports Recall@5 (deduplicated by `documentId`), MRR,
latency p50/p95, and topK fill for each store. `pnpm eval:seed --yes` reports reset plus seed
time. The runners write machine-readable results; one generator renders the README table, the
showcase section, and `docs/evaluation.md`, including date, hardware, git SHA, corpus, and model
revision. PostgreSQL and Qdrant use exact scans at 2,258 chunks, so ranking parity is a valid
result; the documentation publishes parity rather than inventing a winner. MongoDB uses an ANN
index and native scores, so its scores differ even when its documents match.

## Consequences

- Changing the model, revision, `dtype`, or device changes every vector. It requires re-seeding
  all three stores and a new ADR; there is no dual-index migration.
- The Docker build needs network access once to fetch the pinned model. The runtime image does
  not download it again.
- The golden set is 30 author-labeled questions. It is an auditable sample, not statistical
  significance, and it can be gamed by tuning to those questions. It is deliberately small
  enough to read in one sitting.
- Latency and seed numbers are single-machine measurements, not a load test. The report says so.
- Generated files (`recorded.ts`, the metrics table) drift if the corpus or sample query
  changes. The tests fail on stale corpus IDs, and the report's date/SHA make drift visible.
- The sample and the evaluation depend on the Docker stack being up. Neither runs in the
  default unit-test job.
