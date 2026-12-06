import { writeFile } from 'node:fs/promises';
import { DEFAULT_MODEL, DEFAULT_MODEL_REVISION, MODEL_OPTIONS } from '../src/core/onnx-embedder.ts';
import {
  EXPECTED_CORPUS,
  STORES,
  dedupeDocuments,
  environment,
  formatEnvironment,
  formatModel,
  gitSha,
  loadGolden,
  mean,
  percentile,
  type EvalResults,
  type Meta,
  type QueryResult,
  type QueryStoreResult,
  type SearchResponse,
  type StoreKey,
  type StoreSummary,
} from '../eval/lib.ts';

const TOP_K = 25;
const DOCUMENT_WINDOW = 5;
const WARMUPS = 2;

async function request<T>(url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, {
    ...(body === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    throw new Error(`${url}: HTTP ${response.status} ${await response.text()}`);
  }
  return (await response.json()) as T;
}

async function meta(store: (typeof STORES)[number]): Promise<Meta> {
  const value = await request<Meta>(`http://localhost:${store.port}/api/v1/meta`);
  if (value.store !== store.key) {
    throw new Error(`${store.key}: meta reported ${value.store}`);
  }
  if (value.embedder !== 'onnx') {
    throw new Error(`${store.key}: expected the onnx embedder, got ${value.embedder}`);
  }
  if (
    value.documents !== EXPECTED_CORPUS.documents ||
    value.chunks !== EXPECTED_CORPUS.chunks ||
    value.dimensions !== EXPECTED_CORPUS.dimensions
  ) {
    throw new Error(
      `${store.key}: expected ${EXPECTED_CORPUS.documents} documents, ` +
        `${EXPECTED_CORPUS.chunks} chunks, ${EXPECTED_CORPUS.dimensions} dimensions; got ` +
        `${value.documents}, ${value.chunks}, ${value.dimensions}. Re-seed with pnpm eval:seed --yes.`,
    );
  }
  return value;
}

async function search(
  store: (typeof STORES)[number],
  query: string,
): Promise<{ response: SearchResponse; latencyMs: number }> {
  const started = performance.now();
  const response = await request<SearchResponse>(
    `http://localhost:${store.port}/api/v1/search`,
    { query, topK: TOP_K },
  );
  const latencyMs = performance.now() - started;
  if (response.store !== store.key) {
    throw new Error(`${store.key}: search reported ${response.store}`);
  }
  return { response, latencyMs };
}

const golden = await loadGolden();
const metas = await Promise.all(STORES.map(meta));
const first = metas[0];
if (
  !first ||
  metas.some(
    (value) =>
      value.documents !== first.documents ||
      value.chunks !== first.chunks ||
      value.dimensions !== first.dimensions,
  )
) {
  throw new Error('The three APIs do not serve the same corpus');
}

console.log(`corpus: ${first.documents} documents, ${first.chunks} chunks, ${first.dimensions}d`);
console.log(`queries: ${golden.length} · topK ${TOP_K} · document window ${DOCUMENT_WINDOW}`);
console.log(`warming up ${WARMUPS} requests per store…`);
for (const store of STORES) {
  for (let index = 0; index < WARMUPS; index++) {
    const warmup = golden[index % golden.length];
    if (!warmup) continue;
    await search(store, warmup.query);
  }
}

const queries: QueryResult[] = [];
for (const item of golden) {
  const relevant = new Set(item.documents);
  const stores = {} as Record<StoreKey, QueryStoreResult>;
  for (const store of STORES) {
    const { response, latencyMs } = await search(store, item.query);
    const retrieved = dedupeDocuments(response.hits, DOCUMENT_WINDOW);
    const found = retrieved.filter((id) => relevant.has(id));
    const firstMatch = retrieved.findIndex((id) => relevant.has(id));
    stores[store.key] = {
      retrieved,
      recallAt5: relevant.size === 0 ? 0 : found.length / relevant.size,
      mrr: firstMatch === -1 ? 0 : 1 / (firstMatch + 1),
      latencyMs,
      serverTookMs: response.tookMs,
      topKFill: response.hits.length === TOP_K,
    };
  }
  queries.push({ id: item.id, query: item.query, relevant: item.documents, stores });
}

const summaries = {} as Record<StoreKey, StoreSummary>;
for (const store of STORES) {
  const results = queries.map((query) => query.stores[store.key]);
  summaries[store.key] = {
    recallAt5: mean(results.map((result) => result.recallAt5)),
    mrr: mean(results.map((result) => result.mrr)),
    latency: {
      p50: percentile(
        results.map((result) => result.latencyMs),
        50,
      ),
      p95: percentile(
        results.map((result) => result.latencyMs),
        95,
      ),
    },
    serverTookMs: {
      p50: percentile(
        results.map((result) => result.serverTookMs),
        50,
      ),
      p95: percentile(
        results.map((result) => result.serverTookMs),
        95,
      ),
    },
    topKFill: mean(results.map((result) => (result.topKFill ? 1 : 0))),
  };
}

const results: EvalResults = {
  generatedAt: new Date().toISOString(),
  gitSha: gitSha(),
  environment: environment(),
  model: {
    id: DEFAULT_MODEL,
    revision: DEFAULT_MODEL_REVISION,
    dtype: MODEL_OPTIONS.dtype,
    device: MODEL_OPTIONS.device,
  },
  corpus: EXPECTED_CORPUS,
  topK: TOP_K,
  documentWindow: DOCUMENT_WINDOW,
  stores: summaries,
  queries,
};

await writeFile(
  new URL('../eval/results.json', import.meta.url),
  `${JSON.stringify(results, null, 2)}\n`,
);

console.log(`\n${formatEnvironment(results.environment)}`);
console.log(`${formatModel(results.model)}\n`);
console.log('store       recall@5   MRR     p50 wall   p95 wall   p50 server   topK fill');
for (const store of STORES) {
  const summary = summaries[store.key];
  console.log(
    [
      store.name.padEnd(11),
      `${(summary.recallAt5 * 100).toFixed(1)}%`.padEnd(10),
      summary.mrr.toFixed(3).padEnd(7),
      `${summary.latency.p50.toFixed(1)} ms`.padEnd(10),
      `${summary.latency.p95.toFixed(1)} ms`.padEnd(10),
      `${summary.serverTookMs.p50.toFixed(0)} ms`.padEnd(12),
      `${(summary.topKFill * 100).toFixed(0)}%`,
    ].join(' '),
  );
}
console.log('\nwrote apps/api/eval/results.json');
