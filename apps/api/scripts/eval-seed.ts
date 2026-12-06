import { writeFile } from 'node:fs/promises';
import { loadCorpus } from '../src/corpus.ts';
import { createEmbedder } from '../src/core/embedder.ts';
import { DEFAULT_MODEL, DEFAULT_MODEL_REVISION, MODEL_OPTIONS } from '../src/core/onnx-embedder.ts';
import { seedStore } from '../src/seed.ts';
import { createStore } from '../src/stores/index.ts';
import {
  EXPECTED_CORPUS,
  STORES,
  environment,
  gitSha,
  type SeedResults,
  type SeedStoreResult,
  type StoreKey,
} from '../eval/lib.ts';

if (!process.argv.includes('--yes')) {
  console.error(
    'This resets and re-seeds PostgreSQL, MongoDB, and Qdrant. Re-run with --yes to confirm.',
  );
  process.exit(1);
}

const corpus = await loadCorpus();
const embedder = await createEmbedder({
  kind: 'onnx',
  cacheDir: process.env.MODEL_CACHE_DIR,
});

async function waitForApi(target: (typeof STORES)[number]): Promise<void> {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    try {
      const meta = (await fetch(`http://localhost:${target.port}/api/v1/meta`).then((response) =>
        response.json(),
      )) as { chunks?: unknown };
      if (meta.chunks === EXPECTED_CORPUS.chunks) {
        const search = (await fetch(`http://localhost:${target.port}/api/v1/search`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ query: 'Which games did Nintendo develop?', topK: 1 }),
        }).then((response) => response.json())) as { hits?: unknown };
        if (Array.isArray(search.hits) && search.hits.length > 0) return;
      }
    } catch {
      // The API may be restarting; retry until the deadline.
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`${target.name} API did not return the new corpus within 60 s`);
}

console.log('loading the embedder…');
await embedder.embed('warm up');

const stores = {} as Record<StoreKey, SeedStoreResult>;
for (const target of STORES) {
  console.log(`seeding ${target.name}…`);
  const store = createStore(target.key);
  await store.init();
  const started = performance.now();
  const chunks = await seedStore(store, embedder, corpus);
  const totalMs = performance.now() - started;
  const stats = await store.stats();
  await store.close?.();

  stores[target.key] = {
    chunks,
    documents: stats.documents,
    totalMs,
    chunksPerSecond: chunks / (totalMs / 1000),
  };
  console.log(
    `${target.name}: ${chunks} chunks in ${(totalMs / 1000).toFixed(1)} s ` +
      `(${stores[target.key].chunksPerSecond.toFixed(1)} chunks/s)`,
  );
  console.log(`waiting for the ${target.name} API to see the new corpus…`);
  await waitForApi(target);
}

const results: SeedResults = {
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
  stores,
};

await writeFile(
  new URL('../eval/seed.json', import.meta.url),
  `${JSON.stringify(results, null, 2)}\n`,
);

console.log('\nstore       chunks   documents   total     chunks/s');
for (const target of STORES) {
  const result = stores[target.key];
  console.log(
    [
      target.name.padEnd(11),
      String(result.chunks).padEnd(8),
      String(result.documents).padEnd(11),
      `${(result.totalMs / 1000).toFixed(1)} s`.padEnd(9),
      result.chunksPerSecond.toFixed(1),
    ].join(' '),
  );
}
console.log('\nwrote apps/api/eval/seed.json');
