import { Client } from 'pg';
import { describe, expect, it } from 'vitest';
import { FixtureEmbedder } from '../../src/core/fixture-embedder.ts';
import type { EmbeddedChunk } from '../../src/core/types.ts';
import { createPostgresStore, type PostgresStore } from '../../src/stores/postgres.ts';
import { describeStoreContract } from './store-contract.ts';

const connectionString = process.env.DATABASE_URL ?? 'postgres://rag:rag@localhost:5432/rag';

describeStoreContract('postgres', () => createPostgresStore(connectionString));

describe('postgres filtered HNSW', () => {
  it('fills topK when the filter is more selective than the scan window', async () => {
    const embedder = new FixtureEmbedder();
    const nintendoChunks = 200;
    const texts = [
      ...Array.from(
        { length: nintendoChunks },
        (_, index) => `Nintendo developed game number ${index}`,
      ),
      'Valve developed a Valve game',
      'Valve published a Valve game',
      'Valve released a Valve game',
    ];
    const vectors = await embedder.embedBatch(texts);
    const chunks: EmbeddedChunk[] = texts.map((text, index) => {
      const valve = index >= nintendoChunks;
      return {
        id: `filter-${index}:overview:1`,
        documentId: valve ? `valve-${index - nintendoChunks}` : `nintendo-${index}`,
        title: valve ? 'Valve game' : 'Nintendo game',
        url: 'https://example.test/filter',
        section: 'Overview',
        position: 1,
        text,
        metadata: { developer: valve ? 'Valve' : 'Nintendo' },
        vector: vectors[index] ?? [],
      };
    });
    const query = { vector: await embedder.embed('Nintendo game'), topK: 3 };
    const filtered = { ...query, filters: { developer: 'Valve' } };

    // The planner picks a Seq Scan at this size, which hides the filtered-HNSW
    // behaviour. Force new connections to use the index for this test only.
    const admin = new Client({ connectionString });
    await admin.connect();
    const { rows } = await admin.query<{ name: string }>('SELECT current_database() AS name');
    const database = admin.escapeIdentifier(rows[0]?.name ?? 'rag');
    await admin.query(`ALTER DATABASE ${database} SET enable_seqscan = off`);

    let store: PostgresStore | undefined;
    let withoutIteration: PostgresStore | undefined;
    try {
      store = createPostgresStore(connectionString);
      await store.init();
      await store.reset();
      await store.upsert(chunks);

      // Control: with iterative scans off, the 40 nearest rows are all Nintendo,
      // so the post-scan filter returns an empty list.
      const offUrl = new URL(connectionString);
      offUrl.searchParams.set('options', '-c hnsw.iterative_scan=off');
      withoutIteration = createPostgresStore(offUrl.toString());
      expect(await withoutIteration.search(filtered)).toEqual([]);

      const hits = await store.search(filtered);
      expect(hits).toHaveLength(3);
      expect(hits.every((hit) => hit.chunk.metadata.developer === 'Valve')).toBe(true);
      expect(hits.map((hit) => hit.rank)).toEqual([1, 2, 3]);
      for (let index = 1; index < hits.length; index++) {
        expect(hits[index - 1]?.score).toBeGreaterThanOrEqual(hits[index]?.score ?? 0);
      }
    } finally {
      await store?.reset().catch(() => {});
      await store?.close?.();
      await withoutIteration?.close?.();
      await admin.query(`ALTER DATABASE ${database} RESET enable_seqscan`);
      await admin.end();
    }
  });
});
