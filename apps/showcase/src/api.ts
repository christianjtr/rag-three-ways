export type StoreKey = 'postgres' | 'mongo' | 'qdrant';

export interface PageLocation {
  protocol: string;
  hostname: string;
}

/** The live APIs only exist on the visitor's machine, so the hosted copy must not call them. */
export function canUseLiveApis(location: PageLocation): boolean {
  return (
    location.protocol === 'http:' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
  );
}

export interface StoreInfo {
  key: StoreKey;
  name: string;
  flavor: string;
  port: number;
}

export interface ResultRow {
  rank: number;
  score: number;
  title: string;
  section: string;
  documentId: string;
  url: string;
}

export const SAMPLE_QUERY = 'Which games did Nintendo develop?';

export const STORES: StoreInfo[] = [
  { key: 'postgres', name: 'PostgreSQL', flavor: 'pgvector · cosine', port: 3001 },
  { key: 'mongo', name: 'MongoDB', flavor: 'Atlas Local · $vectorSearch', port: 3002 },
  { key: 'qdrant', name: 'Qdrant', flavor: 'cosine · payload filter', port: 3003 },
];

/** Committed sample so the retrieval scene explains itself without Docker. */
export { RECORDED } from './recorded.ts';

interface RawHit {
  rank?: unknown;
  score?: unknown;
  chunk?: {
    title?: unknown;
    section?: unknown;
    documentId?: unknown;
    url?: unknown;
  };
}

function toRow(hit: RawHit, index: number): ResultRow {
  const chunk = hit.chunk ?? {};
  return {
    rank: typeof hit.rank === 'number' ? hit.rank : index + 1,
    score: typeof hit.score === 'number' ? hit.score : 0,
    title: typeof chunk.title === 'string' ? chunk.title : 'Unknown',
    section: typeof chunk.section === 'string' ? chunk.section : '—',
    documentId: typeof chunk.documentId === 'string' ? chunk.documentId : '—',
    url: typeof chunk.url === 'string' ? chunk.url : '#',
  };
}

export async function searchStore(
  store: StoreInfo,
  query: string,
  timeoutMs = 2500,
): Promise<ResultRow[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`http://localhost:${store.port}/api/v1/search`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query, topK: 3 }),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = (await response.json()) as { store?: unknown; hits?: unknown };
    if (payload.store !== store.key) {
      throw new Error(`Expected ${store.key}, got ${String(payload.store)}`);
    }
    if (!Array.isArray(payload.hits)) throw new Error('Malformed search response');
    return (payload.hits as RawHit[]).map(toRow);
  } finally {
    clearTimeout(timer);
  }
}
