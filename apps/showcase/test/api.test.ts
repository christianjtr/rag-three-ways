import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  canUseLiveApis,
  RECORDED,
  STORES,
  searchStore,
  type StoreInfo,
} from '../src/api.ts';

const store = STORES[0] as StoreInfo;

function stubFetch(handler: () => Promise<Response>): () => void {
  const original = globalThis.fetch;
  globalThis.fetch = handler;
  return () => {
    globalThis.fetch = original;
  };
}

test('maps a search hit to a row', async () => {
  const restore = stubFetch(async () =>
    Response.json({
      store: store.key,
      hits: [
        {
          rank: 2,
          score: 0.5,
          chunk: {
            title: 'Portal 2',
            section: 'Gameplay',
            documentId: 'portal-2',
            url: 'https://example.test/portal-2',
          },
        },
      ],
    }),
  );

  try {
    assert.deepEqual(await searchStore(store, 'portal'), [
      {
        rank: 2,
        score: 0.5,
        title: 'Portal 2',
        section: 'Gameplay',
        documentId: 'portal-2',
        url: 'https://example.test/portal-2',
      },
    ]);
  } finally {
    restore();
  }
});

test('fills defaults for an unexpected hit shape', async () => {
  const restore = stubFetch(async () => Response.json({ store: store.key, hits: [{}] }));

  try {
    assert.deepEqual(await searchStore(store, 'portal'), [
      { rank: 1, score: 0, title: 'Unknown', section: '—', documentId: '—', url: '#' },
    ]);
  } finally {
    restore();
  }
});

test('rejects a response from another store so the caller can fall back', async () => {
  const restore = stubFetch(async () => Response.json({ store: 'memory', hits: [] }));

  try {
    await assert.rejects(searchStore(store, 'portal'), /Expected postgres, got memory/);
  } finally {
    restore();
  }
});

test('rejects a non-2xx response so the caller can fall back', async () => {
  const restore = stubFetch(async () => new Response('down', { status: 503 }));

  try {
    await assert.rejects(searchStore(store, 'portal'), /HTTP 503/);
  } finally {
    restore();
  }
});

test('every store has a recorded fallback', () => {
  for (const entry of STORES) {
    assert.ok(RECORDED[entry.key].length > 0, `${entry.key} needs a recorded sample`);
  }
});

test('recorded fallback points at real corpus documents', async () => {
  const lines = (await readFile(new URL('../../../corpus/games.jsonl', import.meta.url), 'utf8'))
    .trim()
    .split('\n');
  const corpus = new Map(
    lines.map((line) => {
      const document = JSON.parse(line) as { id: string; url: string };
      return [document.id, document.url];
    }),
  );

  for (const entry of STORES) {
    const rows = RECORDED[entry.key];
    assert.equal(rows.length, 3, `${entry.key} records three hits`);
    rows.forEach((row, index) => {
      assert.equal(row.rank, index + 1);
      assert.equal(row.url, corpus.get(row.documentId), `${row.documentId} is in the corpus`);
      assert.ok(row.title.length > 0 && row.section.length > 0);
      const previous = rows[index - 1];
      if (previous) assert.ok(previous.score >= row.score, 'scores descend');
    });
  }
});

test('enables live calls only on an http localhost page', () => {
  assert.equal(canUseLiveApis({ protocol: 'http:', hostname: 'localhost' }), true);
  assert.equal(canUseLiveApis({ protocol: 'http:', hostname: '127.0.0.1' }), true);
  assert.equal(canUseLiveApis({ protocol: 'http:', hostname: '[::1]' }), true);
  assert.equal(canUseLiveApis({ protocol: 'https:', hostname: 'localhost' }), false);
  assert.equal(canUseLiveApis({ protocol: 'https:', hostname: 'christianjtr.github.io' }), false);
  assert.equal(canUseLiveApis({ protocol: 'http:', hostname: '192.168.1.10' }), false);
});

test('uses relative asset paths so the build works under a project subpath', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /href="\.\/styles\.css"/);
  assert.match(html, /src="\.\/main\.js"/);
});
