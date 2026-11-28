export type AgentRuntime = 'Web App' | 'MCP' | 'CLI' | 'API' | 'Solana Agent Kit';

export const AGENT_RUNTIMES: AgentRuntime[] = [
  'Web App',
  'MCP',
  'CLI',
  'API',
  'Solana Agent Kit',
];

export interface AgentVersionEntry {
  version: string;
  notes: string;
  releasedAt: string;
}

export interface AgentBundleInfo {
  uri: string;
  fileName: string;
  sizeBytes: number;
  mimeType?: string;
  sha256?: string;
}

export interface AgentMetadataJson {
  schemaVersion: '1.0.0';
  name: string;
  description: string;
  category: string;
  image?: string;
  version: string;
  paymentCurrency?: 'SOL' | 'USDC';
  features: string[];
  runtimes: AgentRuntime[];
  links: {
    website?: string;
    github?: string;
    appInstall?: string;
    apiEndpoint?: string;
  };
  installCommand?: string;
  samplePrompts?: string[];
  bundle?: AgentBundleInfo;
  versions?: AgentVersionEntry[];
}

export function generateMcpManifest(agent: {
  name: string;
  installCommand?: string;
  websiteUrl?: string;
  metadataUri?: string;
}) {
  const slug = agent.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'tusk-agent';
  const cmdParts = (agent.installCommand || `npx -y @tusk-agents/${slug}`).trim().split(/\s+/);
  return {
    mcpServers: {
      [slug]: {
        command: cmdParts[0],
        args: cmdParts.slice(1),
        env: {
          SOLANA_RPC_URL: 'https://api.devnet.solana.com',
          ...(agent.metadataUri ? { TUSK_METADATA_URI: agent.metadataUri } : {}),
        },
      },
    },
  };
}

export function generateTuskManifest(agent: {
  id: string;
  name: string;
  version?: string;
  category: string;
  creator: string;
  price?: string;
  paymentCurrency?: 'SOL' | 'USDC';
  runtimes?: AgentRuntime[];
  installCommand?: string;
  githubUrl?: string;
  websiteUrl?: string;
  apiEndpoint?: string;
  metadataUri?: string;
}) {
  return {
    schema: 'https://tusk.solana.org/schemas/agent-manifest-v1.json',
    id: agent.id,
    name: agent.name,
    version: agent.version || '1.0.0',
    category: agent.category,
    creator: agent.creator,
    pricing: {
      amount: !agent.price || agent.price === 'Free' ? '0' : agent.price,
      currency: agent.paymentCurrency || 'SOL',
    },
    runtimes: agent.runtimes?.length ? agent.runtimes : ['Web App'],
    install: {
      command: agent.installCommand || null,
      repository: agent.githubUrl || null,
      homepage: agent.websiteUrl || null,
      apiEndpoint: agent.apiEndpoint || null,
      metadataUri: agent.metadataUri || null,
    },
  };
}

const DB_NAME = 'tusk_agent_storage_v1';
const DB_VERSION = 1;
const BLOB_STORE = 'blobs';
const META_STORE = 'metadata';

const IPFS_GATEWAY = (
  import.meta.env.VITE_IPFS_GATEWAY || 'https://gateway.pinata.cloud/ipfs/'
).replace(/\/?$/, '/');

const PINATA_JWT = (import.meta.env.VITE_PINATA_JWT || '').trim();
const CUSTOM_UPLOAD_URL = (import.meta.env.VITE_STORAGE_UPLOAD_URL || '').trim();

const metadataCache = new Map<string, AgentMetadataJson>();

export function getStorageModeLabel(): string {
  if (PINATA_JWT) return 'IPFS (Pinata)';
  if (CUSTOM_UPLOAD_URL) return 'Tusk Storage Server';
  return 'Local IndexedDB (set VITE_PINATA_JWT for IPFS)';
}

export function resolveUriToHttp(uri?: string): string {
  if (!uri) return '';
  if (uri.startsWith('ipfs://')) {
    return `${IPFS_GATEWAY}${uri.slice('ipfs://'.length)}`;
  }
  return uri;
}

function openStorageDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(BLOB_STORE)) {
        db.createObjectStore(BLOB_STORE);
      }
      if (!db.objectStoreNames.contains(META_STORE)) {
        db.createObjectStore(META_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

async function idbPut(storeName: string, key: string, value: unknown): Promise<void> {
  const db = await openStorageDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value, key);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('IndexedDB write failed'));
    };
  });
}

async function idbGet<T>(storeName: string, key: string): Promise<T | null> {
  const db = await openStorageDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => {
      db.close();
      resolve((req.result as T | undefined) ?? null);
    };
    req.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('IndexedDB read failed'));
    };
  });
}

export async function computeSha256Hex(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function makeShortId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export async function uploadFileToStorage(file: File): Promise<AgentBundleInfo> {
  const sha256 = await computeSha256Hex(file);

  if (PINATA_JWT) {
    const formData = new FormData();
    formData.append('file', file, file.name);
    formData.append(
      'pinataMetadata',
      JSON.stringify({ name: `tusk-bundle-${file.name}` }),
    );

    const res = await fetch('https://api.pinata.cloud/pinning/pinFileToIPFS', {
      method: 'POST',
      headers: { Authorization: `Bearer ${PINATA_JWT}` },
      body: formData,
    });

    if (!res.ok) {
      throw new Error(`Pinata file upload failed (${res.status})`);
    }
    const data = await res.json();
    return {
      uri: `ipfs://${data.IpfsHash}`,
      fileName: file.name,
      sizeBytes: file.size,
      mimeType: file.type || 'application/octet-stream',
      sha256,
    };
  }

  if (CUSTOM_UPLOAD_URL) {
    try {
      const buffer = await file.arrayBuffer();
      const res = await fetch(CUSTOM_UPLOAD_URL, {
        method: 'POST',
        headers: {
          'Content-Type': file.type || 'application/octet-stream',
          'X-File-Name': encodeURIComponent(file.name),
        },
        body: buffer,
      });
      if (res.ok) {
        const data = await res.json();
        return {
          uri: data.uri || data.url,
          fileName: file.name,
          sizeBytes: file.size,
          mimeType: file.type || 'application/octet-stream',
          sha256,
        };
      }
    } catch {
      // Server offline: fall back seamlessly to IndexedDB
    }
  }

  const key = makeShortId();
  const buffer = await file.arrayBuffer();
  await idbPut(BLOB_STORE, key, {
    fileName: file.name,
    mimeType: file.type || 'application/octet-stream',
    buffer,
  });

  return {
    uri: `tusk-blob://${key}`,
    fileName: file.name,
    sizeBytes: file.size,
    mimeType: file.type || 'application/octet-stream',
    sha256,
  };
}

export async function uploadMetadataJson(metadata: AgentMetadataJson): Promise<string> {
  if (PINATA_JWT) {
    const res = await fetch('https://api.pinata.cloud/pinning/pinJSONToIPFS', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${PINATA_JWT}`,
      },
      body: JSON.stringify({
        pinataMetadata: { name: `tusk-meta-${metadata.name}` },
        pinataContent: metadata,
      }),
    });

    if (!res.ok) {
      throw new Error(`Pinata metadata upload failed (${res.status})`);
    }
    const data = await res.json();
    const uri = `ipfs://${data.IpfsHash}`;
    metadataCache.set(uri, metadata);
    return uri;
  }

  if (CUSTOM_UPLOAD_URL) {
    try {
      const res = await fetch(CUSTOM_UPLOAD_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-File-Name': 'metadata.json',
        },
        body: JSON.stringify(metadata),
      });
      if (res.ok) {
        const data = await res.json();
        const uri = data.uri || data.url;
        metadataCache.set(uri, metadata);
        return uri;
      }
    } catch {
      // Server offline: fall back seamlessly to IndexedDB
    }
  }

  const key = makeShortId();
  await idbPut(META_STORE, key, metadata);
  const uri = `tusk-meta://${key}`;
  metadataCache.set(uri, metadata);
  return uri;
}

export async function resolveAgentMetadata(metadataUri?: string): Promise<AgentMetadataJson | null> {
  if (!metadataUri) return null;
  if (metadataCache.has(metadataUri)) {
    return metadataCache.get(metadataUri)!;
  }

  try {
    if (metadataUri.startsWith('tusk-meta://')) {
      const key = metadataUri.slice('tusk-meta://'.length);
      const stored = await idbGet<AgentMetadataJson>(META_STORE, key);
      if (stored) metadataCache.set(metadataUri, stored);
      return stored;
    }

    const url = resolveUriToHttp(metadataUri);
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      return null;
    }
    const res = await fetch(url);
    if (!res.ok) return null;
    const json = (await res.json()) as AgentMetadataJson;
    metadataCache.set(metadataUri, json);
    return json;
  } catch {
    return null;
  }
}

export async function downloadAgentBundle(
  uriOrUrl: string,
  fallbackFileName = 'tusk-agent-bundle',
): Promise<boolean> {
  if (!uriOrUrl) return false;

  if (uriOrUrl.startsWith('tusk-blob://')) {
    const key = uriOrUrl.slice('tusk-blob://'.length);
    const stored = await idbGet<{ fileName: string; mimeType: string; buffer: ArrayBuffer }>(
      BLOB_STORE,
      key,
    );
    if (!stored) return false;

    const blob = new Blob([stored.buffer], { type: stored.mimeType });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = stored.fileName || fallbackFileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
    return true;
  }

  if (uriOrUrl.startsWith('data:')) {
    const link = document.createElement('a');
    link.href = uriOrUrl;
    link.download = fallbackFileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    return true;
  }

  const target = resolveUriToHttp(uriOrUrl);
  window.open(target, '_blank', 'noopener,noreferrer');
  return true;
}
