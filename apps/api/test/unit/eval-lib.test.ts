import { describe, expect, it } from 'vitest';
import { dedupeDocuments, mean, percentile } from '../../eval/lib.ts';

describe('evaluation helpers', () => {
  it('keeps the first five unique documents in order', () => {
    const hits = ['a', 'b', 'a', 'c', 'd', 'e', 'f'].map((documentId) => ({
      chunk: { documentId },
    }));
    expect(dedupeDocuments(hits, 5)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('uses nearest-rank percentiles', () => {
    const values = [40, 10, 30, 20];
    expect(percentile(values, 50)).toBe(20);
    expect(percentile(values, 95)).toBe(40);
    expect(percentile([], 95)).toBe(0);
  });

  it('averages an empty list to zero', () => {
    expect(mean([])).toBe(0);
    expect(mean([1, 2, 3])).toBe(2);
  });
});
