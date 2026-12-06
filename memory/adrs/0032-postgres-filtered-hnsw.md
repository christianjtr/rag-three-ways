# 0032. PostgreSQL filtered search uses strict-order iterative HNSW scans

- Status: Accepted
- Date: 2026-12-06
- Deciders: Christian Torrealba
- Supersedes: the filtered-scan consequence of ADR 0022

## Context

ADR 0022 accepted HNSW with metadata filters applied as SQL `WHERE` clauses. pgvector
evaluates that filter **after** the index returns its candidate list. With the default
`hnsw.ef_search = 40`, a query whose 40 nearest chunks do not match the filter returns fewer
rows than `topK`, even when matching rows exist.

At the current corpus size (48 articles, 2,258 chunks) the planner chooses a Seq Scan, so the
bug is invisible in normal use. Forcing the index (`SET enable_seqscan = off`) reproduced it:
a filtered query with `topK` 3, 10, or 12 returned **zero** rows. The benchmark's 2,258 chunks
are smaller than Qdrant's exact-scan threshold, so Qdrant did not show the same failure; this
is a pgvector-specific gap.

pgvector 0.8 added iterative index scans. `hnsw.iterative_scan = strict_order` resumes graph
traversal until enough filtered rows are found (bounded by `hnsw.max_scan_tuples`, default
20,000) and guarantees results in exact distance order. `relaxed_order` has better recall but
allows slight reordering. The HTTP contract (ADR 0006) promises ranked hits, so strict order
is the smaller semantic change.

## Decision

**Connection setting.** Every pooled connection starts with
`-c hnsw.iterative_scan=strict_order`, passed through the `pg` pool's libpq `options`. The
setting lives in the adapter (`apps/api/src/stores/postgres.ts`), not in compose or the
database, so a direct `DATABASE_URL` gets the same behavior.

**Defensive ordering.** `search()` still sorts hits by score before assigning ranks. Strict
mode already returns exact order; the sort keeps the adapter's contract explicit if the
setting is ever changed or overridden.

**Image pin.** Compose uses `pgvector/pgvector:0.8.7-pg18` instead of the floating `pg18`
tag. Iterative scans need 0.8 or newer, and the exact tag prevents a background image update
from changing search semantics.

**Regression test.** `test/contract/postgres.int.test.ts` seeds 200 Nintendo chunks and 3
Valve chunks, then forces the planner onto HNSW by setting `enable_seqscan = off` at the
database level for the duration of the test. It asserts the control store with
`iterative_scan=off` returns zero Valve hits, while the adapter with its default settings
returns the requested three. The database setting and seeded rows are reset in `finally`.

## Consequences

- A selective filtered query scans more of the index, so its latency can grow. At 2,258
  chunks this is negligible; a much larger corpus would need to tune `hnsw.max_scan_tuples`
  or add B-tree indexes on the filter columns.
- Results stay in exact distance order, so ranks and scores remain comparable with the other
  stores at this scale.
- The setting is per connection, not per query. A future non-pgvector Postgres would reject
  the `options` string, but `init()` already requires the extension.
- The contract suite still exercises a Seq Scan at fixture scale. The forced-HNSW test is the
  only test that covers the filtered path; it runs with the real store in `pnpm test:int`.
- The floating-tag risk is gone for pgvector. MongoDB's `8.0` base and the Qdrant patch tag
  remain separate decisions.
