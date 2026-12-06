import { describe, expect, it } from 'vitest';
import { loadCorpus } from '../../src/corpus.ts';
import { loadGolden } from '../../eval/lib.ts';

describe('golden retrieval set', () => {
  it('labels 30 unique questions with real corpus documents', async () => {
    const [golden, corpus] = await Promise.all([loadGolden(), loadCorpus()]);
    const corpusIds = new Set(corpus.map((document) => document.id));
    const ids = new Set<string>();

    expect(golden).toHaveLength(30);
    for (const item of golden) {
      expect(ids.has(item.id), `duplicate id ${item.id}`).toBe(false);
      ids.add(item.id);
      expect(item.query.trim().length).toBeGreaterThan(0);
      expect(item.documents.length).toBeGreaterThan(0);
      expect(new Set(item.documents).size, `${item.id} repeats a label`).toBe(
        item.documents.length,
      );
      for (const documentId of item.documents) {
        expect(corpusIds.has(documentId), `${item.id} labels unknown ${documentId}`).toBe(true);
      }
    }
  });
});
