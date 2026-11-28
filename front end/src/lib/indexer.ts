import type { OnChainAgent, PlatformStats } from './contract';

const INDEXER_API_URL = (import.meta.env.VITE_INDEXER_API_URL || '').replace(/\/+$/, '');
const CACHE_TTL_MS = 30_000;

let agentsCache: { data: OnChainAgent[]; expiresAt: number } | null = null;

export function isIndexerConfigured(): boolean {
  return Boolean(INDEXER_API_URL);
}

export function invalidateAgentsCache() {
  agentsCache = null;
}

export function getCachedAgents(): OnChainAgent[] | null {
  if (!agentsCache || Date.now() > agentsCache.expiresAt) return null;
  return agentsCache.data;
}

export function setCachedAgents(agents: OnChainAgent[]) {
  agentsCache = {
    data: agents,
    expiresAt: Date.now() + CACHE_TTL_MS,
  };
}

export async function fetchIndexedAgents(params?: {
  q?: string;
  category?: string;
  price?: string;
  sort?: string;
}): Promise<OnChainAgent[] | null> {
  if (!INDEXER_API_URL) return null;
  try {
    const query = new URLSearchParams();
    if (params?.q) query.set('q', params.q);
    if (params?.category) query.set('category', params.category);
    if (params?.price) query.set('price', params.price);
    if (params?.sort) query.set('sort', params.sort);

    const qs = query.toString();
    const res = await fetch(`${INDEXER_API_URL}/agents${qs ? `?${qs}` : ''}`);
    if (!res.ok) return null;
    const body = await res.json();
    return Array.isArray(body?.agents) ? (body.agents as OnChainAgent[]) : null;
  } catch {
    return null;
  }
}

export async function fetchIndexedStats(): Promise<PlatformStats | null> {
  if (!INDEXER_API_URL) return null;
  try {
    const res = await fetch(`${INDEXER_API_URL}/stats`);
    if (!res.ok) return null;
    return (await res.json()) as PlatformStats;
  } catch {
    return null;
  }
}
