import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MODEL,
  DEFAULT_MODEL_REVISION,
  MODEL_OPTIONS,
} from '../../src/core/onnx-embedder.ts';

describe('onnx embedder pins', () => {
  it('pins the shipped model revision and execution settings', () => {
    expect(DEFAULT_MODEL).toBe('Xenova/all-MiniLM-L6-v2');
    expect(DEFAULT_MODEL_REVISION).toMatch(/^[0-9a-f]{40}$/);
    expect(MODEL_OPTIONS).toEqual({ dtype: 'fp32', device: 'cpu' });
  });
});
