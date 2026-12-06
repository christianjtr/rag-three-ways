import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import os from 'node:os';

export const STORES = [
  { key: 'postgres', name: 'PostgreSQL', port: 3001 },
  { key: 'mongo', name: 'MongoDB', port: 3002 },
  { key: 'qdrant', name: 'Qdrant', port: 3003 },
] as const;

export type StoreKey = (typeof STORES)[number]['key'];

export const EXPECTED_CORPUS = {
  documents: 48,
  chunks: 2258,
  dimensions: 384,
};

export interface GoldenQuery {
  id: string;
  query: string;
  documents: string[];
}

export interface Meta {
  store: string;
  embedder: string;
  dimensions: number;
  documents: number;
  chunks: number;
}

export interface SearchResponse {
  store: string;
  tookMs: number;
  hits: Array<{ chunk: { documentId: string } }>;
}

export interface Environment {
  platform: string;
  arch: string;
  cpu: string;
  memoryGb: number;
  node: string;
}

export interface ModelInfo {
  id: string;
  revision: string;
  dtype: string;
  device: string;
}

export interface CorpusInfo {
  documents: number;
  chunks: number;
  dimensions: number;
}

export interface QueryStoreResult {
  retrieved: string[];
  recallAt5: number;
  mrr: number;
  latencyMs: number;
  serverTookMs: number;
  topKFill: boolean;
}

export interface QueryResult {
  id: string;
  query: string;
  relevant: string[];
  stores: Record<StoreKey, QueryStoreResult>;
}

export interface StoreSummary {
  recallAt5: number;
  mrr: number;
  latency: { p50: number; p95: number };
  serverTookMs: { p50: number; p95: number };
  topKFill: number;
}

export interface EvalResults {
  generatedAt: string;
  gitSha: string;
  environment: Environment;
  model: ModelInfo;
  corpus: CorpusInfo;
  topK: number;
  documentWindow: number;
  stores: Record<StoreKey, StoreSummary>;
  queries: QueryResult[];
}

export interface SeedStoreResult {
  chunks: number;
  documents: number;
  totalMs: number;
  chunksPerSecond: number;
}

export interface SeedResults {
  generatedAt: string;
  gitSha: string;
  environment: Environment;
  model: ModelInfo;
  corpus: CorpusInfo;
  stores: Record<StoreKey, SeedStoreResult>;
}

export async function loadGolden(
  path = new URL('./golden.jsonl', import.meta.url),
): Promise<GoldenQuery[]> {
  const text = await readFile(path, 'utf8');
  return text
    .split('\n')
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as GoldenQuery);
}

export function environment(): Environment {
  const cpu = os.cpus()[0]?.model.replace(/\s+/g, ' ').trim() ?? 'unknown CPU';
  return {
    platform: process.platform,
    arch: process.arch,
    cpu,
    memoryGb: Math.round(os.totalmem() / 1024 ** 3),
    node: process.version,
  };
}

export function gitSha(): string {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
}

/** Nearest-rank percentile: the smallest value at or above p% of the samples. */
export function percentile(values: number[], percentage: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((left, right) => left - right);
  const rank = Math.ceil((percentage / 100) * sorted.length);
  return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1] ?? 0;
}

export function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** First `limit` unique documents, preserving the order of their best chunk. */
export function dedupeDocuments(
  hits: Array<{ chunk: { documentId: string } }>,
  limit: number,
): string[] {
  const seen = new Set<string>();
  const documents: string[] = [];
  for (const hit of hits) {
    const id = hit.chunk.documentId;
    if (seen.has(id)) continue;
    seen.add(id);
    documents.push(id);
    if (documents.length === limit) break;
  }
  return documents;
}

export function formatEnvironment(value: Environment): string {
  return `${value.platform} ${value.arch} · ${value.cpu} · ${value.memoryGb} GB · Node ${value.node}`;
}

export function formatModel(value: ModelInfo): string {
  return `${value.id} @ ${value.revision.slice(0, 7)} · ${value.dtype} · ${value.device}`;
}

export function formatCorpus(value: CorpusInfo): string {
  return `${value.documents} documents · ${value.chunks.toLocaleString('en-US')} chunks · ${value.dimensions} dimensions`;
}
