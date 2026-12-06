import type { Embedder } from './embedder.ts';

export interface OnnxEmbedderOptions {
  modelId?: string | undefined;
  cacheDir?: string | undefined;
}

const DIMENSIONS = 384;

/** Pinned so a rebuild cannot silently change embeddings (ADR 0033). */
export const DEFAULT_MODEL = 'Xenova/all-MiniLM-L6-v2';
export const DEFAULT_MODEL_REVISION = '751bff37182d3f1213fa05d7196b954e230abad9';
export const MODEL_OPTIONS = { dtype: 'fp32', device: 'cpu' } as const;

interface TensorLike {
  tolist(): number[][];
}

type FeatureExtractor = (
  texts: string[],
  options: { pooling: 'mean'; normalize: true },
) => Promise<TensorLike>;

export async function createOnnxEmbedder(options: OnnxEmbedderOptions = {}): Promise<Embedder> {
  const { env, pipeline } = await import('@huggingface/transformers');
  env.cacheDir = options.cacheDir ?? '.cache/models';

  const modelId = options.modelId ?? DEFAULT_MODEL;
  const revision = modelId === DEFAULT_MODEL ? DEFAULT_MODEL_REVISION : undefined;
  const extractor = (await pipeline('feature-extraction', modelId, {
    ...MODEL_OPTIONS,
    ...(revision ? { revision } : {}),
  })) as unknown as FeatureExtractor;

  const embedBatch = async (texts: string[]): Promise<number[][]> => {
    if (texts.length === 0) return [];
    const output = await extractor(texts, { pooling: 'mean', normalize: true });
    return output.tolist().map((vector) => {
      if (vector.length !== DIMENSIONS) {
        throw new Error(`Expected ${DIMENSIONS} dimensions, got ${vector.length}`);
      }
      return vector;
    });
  };

  return {
    name: 'onnx',
    dimensions: DIMENSIONS,
    embed: async (text) => (await embedBatch([text]))[0] ?? [],
    embedBatch,
  };
}
