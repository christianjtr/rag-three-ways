import { env, pipeline } from '@huggingface/transformers';
import {
  DEFAULT_MODEL,
  DEFAULT_MODEL_REVISION,
  MODEL_OPTIONS,
} from '../src/core/onnx-embedder.ts';

env.cacheDir = process.env.MODEL_CACHE_DIR ?? '.cache/models';

const modelId = process.env.MODEL_ID ?? DEFAULT_MODEL;
const revision = modelId === DEFAULT_MODEL ? DEFAULT_MODEL_REVISION : undefined;

await pipeline('feature-extraction', modelId, {
  ...MODEL_OPTIONS,
  ...(revision ? { revision } : {}),
});

console.log(`model ready: ${modelId}${revision ? `@${revision}` : ''}`);
