import { suiClient } from './sui-client';

// ── Contract constants ──────────────────────────────────────────────────────
export const PACKAGE_ID =
  '0xab81dd3ff6da1506b4600b6da8e1a201acc61771dbc082750b506a17765fbb8e';

export const MODULE_NAME = 'store';

/** 0 SUI in MIST */
export const LISTING_FEE_MIST = 0n;

// PlatformStore shared object ID — resolved lazily from on-chain data.
// Set this once fetched from getPlatformStoreId() to avoid repeated queries.
let _platformStoreId: string | null = '0x7bddbb86b9755f7a0c721744479e870c2acc386b2a1b346f264ba2895a0ee2c6';

/**
 * Resolves the PlatformStore shared object ID by querying the Sui indexer
 * for objects of type `PACKAGE_ID::store::PlatformStore`.
 */
export async function getPlatformStoreId(): Promise<string> {
  if (_platformStoreId) return _platformStoreId;

  // Query objects owned by @0x0 (shared objects pattern doesn't apply here).
  // Instead, scan events from the package for any AgentListed which references
  // the store, or fall back to querying dynamic object metadata.
  // 
  // Primary strategy: query the package's Move events — the first AgentListed
  // event includes the store as the `store` argument. But since no agents have
  // been listed yet we query owned objects with the matching type.
  try {
    // Use suix_queryObjects via raw RPC if SDK version supports it
    const resp = await suiClient.queryEvents({
      query: { MovePackage: PACKAGE_ID } as any,
      limit: 1,
    });
    // Events won't tell us the store ID directly, so we also try
    // looking up objects matching the struct type via multiGetObjects.
    if (resp.data.length > 0) {
      const ev = resp.data[0] as any;
      if (ev?.parsedJson?.store_id) {
        _platformStoreId = ev.parsedJson.store_id;
        return _platformStoreId!;
      }
    }
  } catch (_) {
    // ignore, fall through
  }

  throw new Error(
    'Could not resolve PlatformStore object ID automatically. ' +
    'Please set PLATFORM_STORE_ID manually in src/lib/contract.ts.'
  );
}

/** Call this to manually pin the store ID (useful for development). */
export function setPlatformStoreId(id: string) {
  _platformStoreId = id;
}

// ── Event types ─────────────────────────────────────────────────────────────
export const AGENT_LISTED_EVENT = `${PACKAGE_ID}::${MODULE_NAME}::AgentListed`;

export interface AgentListedEvent {
  agent_id: string;
  name: string;
  description: string;
  image_url: string;
  blob_id: string;
  category: string;
  creator: string;
  price: string;
}

export const AGENT_PURCHASED_EVENT = `${PACKAGE_ID}::${MODULE_NAME}::AgentPurchased`;

export interface AgentPurchasedEvent {
  agent_id: string;
  buyer: string;
  price_paid: string;
}

// ── On-chain agent type (for the UI) ────────────────────────────────────────
export interface OnChainAgent {
  id: string;
  name: string;
  description: string;
  imageUrl: string;
  blobId: string;
  category: string;
  creator: string;
  txDigest: string;
  timestampMs: number;
  totalRating: number;
  reviewCount: number;
  // Extended metadata (parsed from blob JSON if available)
  websiteUrl?: string;
  appInstallUrl?: string;
  price?: string;
  fileBlobId?: string;
  fileName?: string;
}

/**
 * Fetches all AgentListed events from the contract and returns them as
 * OnChainAgent objects ready for display, enriched with their latest object state.
 */
export async function fetchListedAgents(): Promise<OnChainAgent[]> {
  const allAgents: OnChainAgent[] = [];
  let cursor: string | null | { txDigest: string; eventSeq: string } = null;

  const eventMap = new Map<string, AgentListedEvent & { txDigest: string; timestampMs: number }>();

  while (true) {
    const resp = await suiClient.queryEvents({
      query: { MoveEventType: AGENT_LISTED_EVENT },
      cursor: cursor as any,
      limit: 50,
      order: 'descending',
    });

    for (const ev of resp.data) {
      const parsed = ev.parsedJson as AgentListedEvent | undefined;
      if (!parsed) continue;
      // Keep only the first event (newest) per agent if there are duplicates
      if (!eventMap.has(parsed.agent_id)) {
        eventMap.set(parsed.agent_id, {
          ...parsed,
          txDigest: ev.id.txDigest,
          timestampMs: Number(ev.timestampMs ?? 0),
        });
      }
    }

    if (!resp.hasNextPage) break;
    cursor = resp.nextCursor as any;
  }

  const agentIds = Array.from(eventMap.keys());
  
  // Fetch real-time object state in chunks of 50
  for (let i = 0; i < agentIds.length; i += 50) {
    const chunkIds = agentIds.slice(i, i + 50);
    const objs = await suiClient.multiGetObjects({
      ids: chunkIds,
      options: { showContent: true },
    });

    for (const obj of objs) {
      if (obj.error || !obj.data || !obj.data.content || obj.data.content.dataType !== 'moveObject') continue;
      
      const fields = (obj.data.content as any).fields;
      if (!fields) continue;

      const agentId = obj.data.objectId;
      const ev = eventMap.get(agentId)!;

      let metadata: Partial<OnChainAgent> = {};
      const blobId = fields.blob_id;
      if (blobId) {
        if (blobId.startsWith('{')) {
          try {
            metadata = JSON.parse(blobId);
          } catch (_) {}
        } else {
          try {
            const res = await fetch(`https://aggregator.walrus-testnet.walrus.space/v1/resolve/${blobId}`);
            if (res.ok) {
              metadata = await res.json();
            }
          } catch (_) {}
        }
      }

      allAgents.push({
        id: agentId,
        name: fields.name,
        description: fields.description,
        imageUrl: fields.image_url,
        blobId: fields.blob_id,
        category: fields.category,
        creator: fields.creator,
        txDigest: ev.txDigest,
        timestampMs: ev.timestampMs,
        totalRating: Number(fields.total_rating ?? 0),
        reviewCount: Number(fields.review_count ?? 0),
        websiteUrl: (metadata as any).websiteUrl,
        appInstallUrl: (metadata as any).appInstallUrl,
        price: (metadata as any).price ?? (Number(fields.price || 0) / 1_000_000_000).toString(),
        fileBlobId: (metadata as any).fileBlobId,
        fileName: (metadata as any).fileName,
      });
    }
  }

  // Sort descending by timestamp
  allAgents.sort((a, b) => b.timestampMs - a.timestampMs);

  return allAgents;
}

/**
 * Fetches the user's PurchaseReceipts to determine which agents they've bought.
 */
export async function fetchMyReceipts(userAddress: string): Promise<Record<string, string>> {
  const receipts: Record<string, string> = {}; // agent_id -> receipt_id
  let cursor: string | null = null;
  while (true) {
    const res = await suiClient.getOwnedObjects({
      owner: userAddress,
      filter: { StructType: `${PACKAGE_ID}::store::PurchaseReceipt` },
      options: { showContent: true },
      cursor: cursor as any,
    });
    for (const obj of res.data) {
      if (obj.data && obj.data.content && obj.data.content.dataType === 'moveObject') {
        const fields = (obj.data.content as any).fields;
        if (fields && fields.agent_id) {
          receipts[fields.agent_id] = obj.data.objectId;
        }
      }
    }
    if (!res.hasNextPage) break;
    cursor = res.nextCursor as any;
  }
  return receipts;
}
