import { AnchorProvider, BN, Idl, Program } from '@coral-xyz/anchor';
import {
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import {
  Connection,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from '@solana/web3.js';
import idlJson from '../idl/agent_store.json';
import { SOLANA_NETWORK, solanaConnection } from './solana-client';
import {
  AgentMetadataJson,
  AgentRuntime,
  AgentVersionEntry,
  resolveAgentMetadata,
} from './storage';
import {
  fetchIndexedAgents,
  fetchIndexedStats,
  getCachedAgents,
  invalidateAgentsCache,
  setCachedAgents,
} from './indexer';

// ── Solana Program Constants ─────────────────────────────────────────────────
export const PLACEHOLDER_PROGRAM_ID = 'Tusk111111111111111111111111111111111111111';
export const PROGRAM_ID = (import.meta.env.VITE_SOLANA_PROGRAM_ID || PLACEHOLDER_PROGRAM_ID).trim();
export const MEMO_PROGRAM_ID = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');

// Default Solana Devnet USDC Mint
export const USDC_MINT_ADDRESS = (
  import.meta.env.VITE_USDC_MINT || '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU'
).trim();
export const USDC_DECIMALS = 6;
export const PLATFORM_FEE_BPS = Math.min(
  1000,
  Math.max(0, Number(import.meta.env.VITE_PLATFORM_FEE_BPS || 250)),
);
export const PLATFORM_TREASURY = (import.meta.env.VITE_PLATFORM_TREASURY || '').trim();
export const ADMIN_WALLETS = String(import.meta.env.VITE_ADMIN_WALLETS || '')
  .split(',')
  .map((w) => w.trim())
  .filter(Boolean);

/** 0 SOL listing fee (network transaction fee only) */
export const LISTING_FEE_SOL = 0;
export const LISTING_FEE_LAMPORTS = 0;

const STORAGE_AGENTS_KEY = 'tusk_solana_agents_v1';
const STORAGE_RECEIPTS_KEY = 'tusk_solana_receipts_v1';
const STORAGE_REVIEWS_KEY = 'tusk_solana_reviews_v1';
const STORAGE_PAYOUTS_KEY = 'tusk_solana_payouts_v1';
const STORAGE_MODERATION_KEY = 'tusk_solana_moderation_v1';

export type PaymentCurrency = 'SOL' | 'USDC';
export type ListingStatusType = 'Active' | 'Flagged' | 'Delisted';

export interface CreatorPayoutRecord {
  id: string;
  agentId: string;
  agentName: string;
  creator: string;
  buyer: string;
  grossAmount: number;
  creatorAmount: number;
  feeAmount: number;
  currency: PaymentCurrency;
  txSignature: string;
  timestampMs: number;
}

export interface AgentReview {
  id: string;
  agentId: string;
  reviewer: string;
  score: number;
  comment: string;
  txSignature: string;
  timestampMs: number;
}

const STORE_SEED = Buffer.from('platform-store');
const AGENT_SEED = Buffer.from('agent');
const RECEIPT_SEED = Buffer.from('receipt');

// ── On-chain agent type (for the UI) ─────────────────────────────────────────
export interface OnChainAgent {
  id: string;
  onChainId?: number;
  listingPubkey?: string;
  name: string;
  description: string;
  imageUrl: string;
  metadataUri: string;
  category: string;
  creator: string;
  txSignature: string;
  timestampMs: number;
  totalRating: number;
  reviewCount: number;
  websiteUrl?: string;
  githubUrl?: string;
  appInstallUrl?: string;
  apiEndpoint?: string;
  price?: string;
  paymentCurrency?: PaymentCurrency;
  paymentMint?: string | null;
  status?: ListingStatusType;
  purchases?: number;
  revenue?: number;
  fileDataUrl?: string;
  fileName?: string;
  version?: string;
  features?: string[];
  runtimes?: AgentRuntime[];
  installCommand?: string;
  samplePrompts?: string[];
  bundleSha256?: string;
  versions?: AgentVersionEntry[];
  source?: 'anchor' | 'local' | 'sample';
}

export interface PlatformStats {
  initialized: boolean;
  deployed: boolean;
  authority: string | null;
  totalAgentsListed: number;
}

export interface BuyTransactionResult {
  transaction: Transaction | null;
  alreadyOwned: boolean;
  receiptAddress: string;
  mode: 'anchor' | 'memo';
}

export type AgentDeliveryMode = 'Hosted AI' | 'MCP Plugin' | 'Bot Bundle' | 'Web App';

export function getAgentDeliveryMode(agent: Pick<OnChainAgent, 'fileDataUrl' | 'appInstallUrl' | 'runtimes' | 'installCommand' | 'apiEndpoint' | 'websiteUrl'>): AgentDeliveryMode {
  if (agent.fileDataUrl || agent.appInstallUrl) return 'Bot Bundle';
  if (agent.apiEndpoint || (agent.runtimes?.includes('API') && !agent.websiteUrl)) return 'Hosted AI';
  if (agent.runtimes?.includes('MCP') && agent.installCommand && !agent.websiteUrl) return 'MCP Plugin';
  if (agent.runtimes?.includes('MCP') && agent.installCommand) return 'MCP Plugin';
  if (agent.runtimes?.includes('API')) return 'Hosted AI';
  return 'Web App';
}

const DCA_BOT_STARTER_SCRIPT = `// Solana DCA Sniper Bot — Tusk Starter Bundle
// Run: node solana-dca-bot.mjs
import { Connection, PublicKey, clusterApiUrl } from '@solana/web3.js';

const RPC_URL = process.env.SOLANA_RPC_URL || clusterApiUrl('devnet');
const WALLET = process.env.SOLANA_WALLET || '11111111111111111111111111111111';

async function main() {
  const connection = new Connection(RPC_URL, 'confirmed');
  const slot = await connection.getSlot();
  const lamports = await connection.getBalance(new PublicKey(WALLET));
  console.log({ network: RPC_URL, slot, balanceSol: lamports / 1e9, strategy: 'DCA_INTERVAL_15M' });
}

main().catch(console.error);
`;

export const SAMPLE_AGENTS: OnChainAgent[] = [
  {
    id: 'm1',
    name: 'Anchor Guard AI',
    description: 'Automated Rust & Anchor smart-contract security auditor. Scans PDA seeds, signer checks, integer math, and reentrancy risks in seconds.',
    imageUrl: 'https://api.dicebear.com/7.x/identicon/svg?seed=anchorguard&backgroundColor=6d28d9',
    metadataUri: '',
    category: 'Security',
    creator: 'system',
    txSignature: '',
    timestampMs: Date.now() - 1000 * 60 * 30,
    totalRating: 245,
    reviewCount: 50,
    price: '0.05',
    paymentCurrency: 'SOL',
    version: '1.3.0',
    githubUrl: 'https://github.com/coral-xyz/anchor',
    installCommand: 'npx -y @tusk-agents/anchor-guard-mcp',
    runtimes: ['API', 'MCP', 'CLI'],
    features: [
      'Detects missing has_one, signer, and PDA bump constraints in Anchor programs',
      'Checks checked_add / checked_mul overflow safety & account closing patterns',
      'Live Devnet program executable & upgrade-authority inspection',
      'Includes MCP server config for inline IDE audits',
    ],
    samplePrompts: [
      'Audit my Anchor BuyAgent instruction for missing signer or PDA checks',
      'Inspect Solana Devnet slot and my connected wallet balance',
    ],
    source: 'sample',
  },
  {
    id: 'm2',
    name: 'Solana DCA Sniper Bot',
    description: 'Downloadable Node.js automated DCA & limit-execution bot for Solana tokens with slippage guards and local key isolation.',
    imageUrl: 'https://api.dicebear.com/7.x/identicon/svg?seed=dcasniper&backgroundColor=7c3aed',
    metadataUri: '',
    category: 'Finance',
    creator: 'system',
    txSignature: '',
    timestampMs: Date.now() - 1000 * 60 * 60,
    totalRating: 192,
    reviewCount: 40,
    price: '0.15',
    paymentCurrency: 'SOL',
    version: '2.1.0',
    githubUrl: 'https://github.com/jup-ag/jupiter-quote-api-node',
    installCommand: 'node solana-dca-bot.mjs',
    fileDataUrl: `data:text/javascript;charset=utf-8,${encodeURIComponent(DCA_BOT_STARTER_SCRIPT)}`,
    fileName: 'solana-dca-bot.mjs',
    runtimes: ['CLI', 'Solana Agent Kit'],
    features: [
      'Runs 100% locally — your private keys never leave your machine',
      'Configurable interval DCA & max priority-fee ceiling',
      'Includes starter Node.js script ready for Devnet & Mainnet RPCs',
    ],
    samplePrompts: [
      'Simulate a 0.1 SOL weekly DCA plan and check my Devnet SOL balance',
      'Show CLI install instructions for running this bot locally',
    ],
    source: 'sample',
  },
  {
    id: 'm3',
    name: 'Whale Radar MCP',
    description: 'Real-time Solana wallet & whale-flow MCP plugin for Antigravity, Cursor, and Claude Desktop with instant signature decoding.',
    imageUrl: 'https://api.dicebear.com/7.x/identicon/svg?seed=whaleradar&backgroundColor=9333ea',
    metadataUri: '',
    category: 'Data',
    creator: 'system',
    txSignature: '',
    timestampMs: Date.now() - 1000 * 60 * 90,
    totalRating: 336,
    reviewCount: 70,
    price: '5',
    paymentCurrency: 'USDC',
    version: '1.1.0',
    githubUrl: 'https://github.com/helius-labs/helius-sdk',
    installCommand: 'npx -y @tusk-agents/whale-radar-mcp',
    runtimes: ['MCP', 'CLI'],
    features: [
      'One-click mcpServers JSON config for Antigravity, Cursor & Claude',
      'Tracks wallet balances, recent signatures, and token inflows',
      'Supports custom Helius RPC endpoints via SOLANA_RPC_URL',
    ],
    samplePrompts: [
      'Inspect recent Devnet signatures and balance for my connected wallet',
      'Show how to hook up this MCP server in my IDE',
    ],
    source: 'sample',
  },
  {
    id: 'm4',
    name: 'Solana Agent Kit',
    description: 'Open-source toolkit for connecting AI agents to Solana protocols, SPL tokens, Jupiter swaps, and NFTs.',
    imageUrl: 'https://api.dicebear.com/7.x/identicon/svg?seed=solanaagentkit&backgroundColor=7c3aed',
    metadataUri: '',
    category: 'Development',
    creator: 'system',
    txSignature: '',
    timestampMs: Date.now() - 1000 * 60 * 60 * 2,
    totalRating: 245,
    reviewCount: 50,
    price: 'Free',
    paymentCurrency: 'SOL',
    version: '2.0.0',
    websiteUrl: 'https://solana.com',
    githubUrl: 'https://github.com/sendaifun/solana-agent-kit',
    installCommand: 'npx -y solana-agent-kit',
    runtimes: ['MCP', 'CLI', 'Solana Agent Kit'],
    features: [
      '60+ prebuilt Solana protocol actions (SPL, Jupiter, Metaplex, Raydium)',
      'Native MCP server mode for Antigravity, Cursor, and Claude Desktop',
      'Non-custodial transaction signing & Devnet/Mainnet RPC support',
      'TypeScript SDK with LangChain & Vercel AI SDK adapters',
    ],
    samplePrompts: [
      'Check my connected Devnet SOL balance and recent transactions',
      'Show how to install this agent as an MCP server',
    ],
    source: 'sample',
  },
  {
    id: 'm5',
    name: 'Jupiter AI',
    description: 'Autonomous Solana DeFi routing and limit-order agent powered by Jupiter aggregation and MEV protection.',
    imageUrl: 'https://api.dicebear.com/7.x/identicon/svg?seed=jupiterai&backgroundColor=9333ea',
    metadataUri: '',
    category: 'Finance',
    creator: 'system',
    txSignature: '',
    timestampMs: Date.now() - 1000 * 60 * 60 * 4,
    totalRating: 576,
    reviewCount: 120,
    price: 'Free',
    paymentCurrency: 'SOL',
    version: '1.4.0',
    websiteUrl: 'https://jup.ag',
    githubUrl: 'https://github.com/jup-ag/jupiter-quote-api-node',
    installCommand: 'npx -y @jup-ag/mcp-server',
    runtimes: ['Web App', 'MCP', 'API'],
    features: [
      'Best-price swap routing across Solana DEX liquidity',
      'Limit orders, DCA automation, and slippage guards',
      'Priority-fee optimization for fast block inclusion',
    ],
    samplePrompts: [
      'Inspect current Devnet slot and wallet balance for swap readiness',
      'List active capabilities for Jupiter routing',
    ],
    source: 'sample',
  },
  {
    id: 'm6',
    name: 'Helius Swarm',
    description: 'Real-time Solana webhook intelligence and RPC monitoring agent for high-throughput on-chain automation.',
    imageUrl: 'https://api.dicebear.com/7.x/identicon/svg?seed=heliusswarm&backgroundColor=6d28d9',
    metadataUri: '',
    category: 'Data',
    creator: 'system',
    txSignature: '',
    timestampMs: Date.now() - 1000 * 60 * 60 * 6,
    totalRating: 920,
    reviewCount: 200,
    price: 'Free',
    paymentCurrency: 'SOL',
    version: '1.2.0',
    websiteUrl: 'https://helius.dev',
    githubUrl: 'https://github.com/helius-labs/helius-sdk',
    installCommand: 'npx -y helius-mcp',
    runtimes: ['API', 'MCP', 'CLI'],
    features: [
      'Enhanced transaction parsing & DAS NFT/token queries',
      'Real-time webhook alerts for Anchor program events',
      'Low-latency dedicated RPC telemetry',
    ],
    samplePrompts: [
      'Query current Solana Devnet epoch and latest blockhash',
      'Summarize recent signatures for my wallet',
    ],
    source: 'sample',
  },
  {
    id: 'm7',
    name: 'Tensor Mind',
    description: 'AI-driven Solana marketplace analytics, floor-sweeping insights, and portfolio execution assistant.',
    imageUrl: 'https://api.dicebear.com/7.x/identicon/svg?seed=tensormind&backgroundColor=a855f7',
    metadataUri: '',
    category: 'Analytics',
    creator: 'system',
    txSignature: '',
    timestampMs: Date.now() - 1000 * 60 * 60 * 8,
    totalRating: 392,
    reviewCount: 80,
    price: 'Free',
    paymentCurrency: 'SOL',
    version: '1.1.0',
    websiteUrl: 'https://tensor.trade',
    githubUrl: 'https://github.com/tensor-hq/tensor-common',
    installCommand: 'npx -y @tensor-hq/agent-cli',
    runtimes: ['Web App', 'CLI'],
    features: [
      'Real-time Solana collection floor & bid-depth tracking',
      'Portfolio valuation & rarity-weighted analytics',
      'Automated alert triggers for compressed NFTs',
    ],
    samplePrompts: [
      'Check Devnet slot & wallet activity',
      'Show CLI install instructions',
    ],
    source: 'sample',
  },
  {
    id: 'm8',
    name: 'Alpha Research Copilot',
    description: 'Hosted Solana ecosystem research agent that synthesizes protocol metrics, governance proposals, and on-chain wallet activity.',
    imageUrl: 'https://api.dicebear.com/7.x/identicon/svg?seed=alpharesearch&backgroundColor=5b21b6',
    metadataUri: '',
    category: 'Research',
    creator: 'system',
    txSignature: '',
    timestampMs: Date.now() - 1000 * 60 * 60 * 10,
    totalRating: 144,
    reviewCount: 30,
    price: 'Free',
    paymentCurrency: 'SOL',
    version: '1.0.0',
    githubUrl: 'https://github.com/solana-labs/solana',
    runtimes: ['API', 'Web App'],
    features: [
      'Live Devnet telemetry & wallet activity breakdown',
      'Instant protocol & governance synthesis',
      'Zero local setup — runs directly in Tusk Live Agent Chat',
    ],
    samplePrompts: [
      'Summarize my wallet activity and current Devnet epoch',
      'What can this research copilot analyze?',
    ],
    source: 'sample',
  },
];

// ── Anchor Helpers & PDA Derivation ──────────────────────────────────────────
export function getProgramPublicKey(): PublicKey | null {
  try {
    return new PublicKey(PROGRAM_ID);
  } catch {
    return null;
  }
}

export function getStorePda(programId: PublicKey): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync([STORE_SEED], programId);
  return pda;
}

export function getListingPda(id: number | BN, programId: PublicKey): PublicKey {
  const bnId = BN.isBN(id) ? id : new BN(id);
  const [pda] = PublicKey.findProgramAddressSync(
    [AGENT_SEED, bnId.toArrayLike(Buffer, 'le', 8)],
    programId,
  );
  return pda;
}

export function getReceiptPda(
  listingPubkey: PublicKey,
  buyerPubkey: PublicKey,
  programId: PublicKey,
): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync(
    [RECEIPT_SEED, listingPubkey.toBuffer(), buyerPubkey.toBuffer()],
    programId,
  );
  return pda;
}

function getReadOnlyProgram(connection: Connection): Program | null {
  const programPubkey = getProgramPublicKey();
  if (!programPubkey) return null;

  const dummyWallet = {
    publicKey: PublicKey.default,
    signTransaction: async <T,>(tx: T) => tx,
    signAllTransactions: async <T,>(txs: T[]) => txs,
  };

  const provider = new AnchorProvider(connection, dummyWallet as any, {
    commitment: 'confirmed',
  });

  const configuredIdl: Idl = {
    ...(idlJson as Idl),
    address: programPubkey.toBase58(),
  };

  return new Program(configuredIdl, provider);
}

let cachedDeploymentCheck: { programId: string; deployed: boolean; checkedAt: number } | null = null;

export async function isProgramDeployedOnChain(connection: Connection = solanaConnection): Promise<boolean> {
  if (PROGRAM_ID === PLACEHOLDER_PROGRAM_ID) return false;

  const now = Date.now();
  if (
    cachedDeploymentCheck &&
    cachedDeploymentCheck.programId === PROGRAM_ID &&
    now - cachedDeploymentCheck.checkedAt < 30_000
  ) {
    return cachedDeploymentCheck.deployed;
  }

  try {
    const programPubkey = getProgramPublicKey();
    if (!programPubkey) return false;
    const info = await connection.getAccountInfo(programPubkey, 'confirmed');
    const deployed = Boolean(info?.executable);
    cachedDeploymentCheck = { programId: PROGRAM_ID, deployed, checkedAt: now };
    return deployed;
  } catch {
    return false;
  }
}

export function parsePriceToBaseUnits(
  price?: string,
  currency: PaymentCurrency = 'SOL',
): BN {
  const cleaned = (price || '').trim();
  if (!cleaned || cleaned.toLowerCase() === 'free') return new BN(0);
  const parsed = parseFloat(cleaned);
  if (isNaN(parsed) || parsed <= 0) return new BN(0);
  const multiplier = currency === 'USDC' ? 10 ** USDC_DECIMALS : LAMPORTS_PER_SOL;
  return new BN(Math.round(parsed * multiplier));
}

export function formatBaseUnitsToPrice(
  amount: BN | number,
  currency: PaymentCurrency = 'SOL',
): string {
  const value = BN.isBN(amount) ? amount.toNumber() : amount;
  if (!value || value <= 0) return 'Free';
  const divisor = currency === 'USDC' ? 10 ** USDC_DECIMALS : LAMPORTS_PER_SOL;
  const display = value / divisor;
  return Number(display.toFixed(6)).toString();
}

export function getPaymentMintPubkey(currency: PaymentCurrency = 'SOL'): PublicKey | null {
  if (currency !== 'USDC') return null;
  try {
    return new PublicKey(USDC_MINT_ADDRESS);
  } catch {
    return null;
  }
}

export function isVerifiedPublisher(agent: Pick<OnChainAgent, 'id' | 'creator' | 'githubUrl'>): boolean {
  if (agent.creator === 'system') {
    return true;
  }
  return Boolean(
    agent.githubUrl && /^https:\/\/github\.com\/[^/]+\/[^/]+/i.test(agent.githubUrl.trim()),
  );
}

function clampString(value: string, maxBytes: number): string {
  const trimmed = (value || '').trim();
  if (Buffer.byteLength(trimmed, 'utf8') <= maxBytes) return trimmed;
  let out = trimmed;
  while (Buffer.byteLength(out, 'utf8') > maxBytes && out.length > 0) {
    out = out.slice(0, -1);
  }
  return out;
}

function isValidPublicKey(value?: string): boolean {
  if (!value) return false;
  try {
    new PublicKey(value);
    return true;
  } catch {
    return false;
  }
}

// ── Local Storage Fallback Helpers ───────────────────────────────────────────
function readStoredAgents(): OnChainAgent[] {
  try {
    const raw = localStorage.getItem(STORAGE_AGENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeStoredAgents(agents: OnChainAgent[]) {
  try {
    localStorage.setItem(STORAGE_AGENTS_KEY, JSON.stringify(agents));
  } catch (e) {
    console.warn('Could not persist agents to localStorage:', e);
  }
}

function readLocalReceipts(walletAddress: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(`${STORAGE_RECEIPTS_KEY}_${walletAddress}`);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function createMemoInstruction(signer: PublicKey, payload: Record<string, unknown>): TransactionInstruction {
  const data = Buffer.from(JSON.stringify(payload), 'utf-8');
  return new TransactionInstruction({
    keys: [{ pubkey: signer, isSigner: true, isWritable: false }],
    programId: MEMO_PROGRAM_ID,
    data,
  });
}

// ── Reads (Anchor PDAs + Fallback) ───────────────────────────────────────────
export async function fetchPlatformStats(
  connection: Connection = solanaConnection,
): Promise<PlatformStats> {
  const indexed = await fetchIndexedStats();
  if (indexed) return indexed;

  const deployed = await isProgramDeployedOnChain(connection);
  if (!deployed) {
    const localAgents = readStoredAgents();
    return {
      initialized: false,
      deployed: false,
      authority: null,
      totalAgentsListed: localAgents.length + SAMPLE_AGENTS.length,
    };
  }

  try {
    const program = getReadOnlyProgram(connection);
    if (!program) {
      return { initialized: false, deployed: false, authority: null, totalAgentsListed: 0 };
    }
    const storePda = getStorePda(program.programId);
    const storeAccount = await (program.account as any).platformStore.fetchNullable(storePda);
    if (!storeAccount) {
      return { initialized: false, deployed: true, authority: null, totalAgentsListed: 0 };
    }
    return {
      initialized: true,
      deployed: true,
      authority: storeAccount.authority.toBase58(),
      totalAgentsListed: Number(storeAccount.totalAgentsListed.toString()),
    };
  } catch {
    return { initialized: false, deployed, authority: null, totalAgentsListed: 0 };
  }
}

function readLocalModerationMap(): Record<string, ListingStatusType> {
  try {
    const raw = localStorage.getItem(STORAGE_MODERATION_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function isModeratorWallet(walletAddress: string | null, storeAuthority?: string | null): boolean {
  if (!walletAddress) return false;
  if (storeAuthority && storeAuthority === walletAddress) return true;
  return ADMIN_WALLETS.includes(walletAddress);
}

export function applyMetadataToAgent(
  agent: OnChainAgent,
  meta: AgentMetadataJson | null,
): OnChainAgent {
  if (!meta) return agent;
  return {
    ...agent,
    version: meta.version || agent.version,
    paymentCurrency: meta.paymentCurrency || agent.paymentCurrency || 'SOL',
    features: meta.features?.length ? meta.features : agent.features,
    runtimes: meta.runtimes?.length ? meta.runtimes : agent.runtimes,
    websiteUrl: meta.links?.website || agent.websiteUrl,
    githubUrl: meta.links?.github || agent.githubUrl,
    appInstallUrl: meta.links?.appInstall || agent.appInstallUrl,
    apiEndpoint: meta.links?.apiEndpoint || agent.apiEndpoint,
    installCommand: meta.installCommand || agent.installCommand,
    samplePrompts: meta.samplePrompts?.length ? meta.samplePrompts : agent.samplePrompts,
    fileDataUrl: meta.bundle?.uri || agent.fileDataUrl,
    fileName: meta.bundle?.fileName || agent.fileName,
    bundleSha256: meta.bundle?.sha256 || agent.bundleSha256,
    versions: meta.versions?.length ? meta.versions : agent.versions,
  };
}

export async function fetchListedAgents(
  connection: Connection = solanaConnection,
): Promise<OnChainAgent[]> {
  const moderationMap = readLocalModerationMap();
  const cached = getCachedAgents();
  if (cached) {
    return cached.map((a) => ({ ...a, status: moderationMap[a.id] || a.status || 'Active' }));
  }

  const indexed = await fetchIndexedAgents();
  if (indexed && indexed.length > 0) {
    const hydratedIndexed = await Promise.all(
      indexed.map(async (agent) => {
        if (!agent.metadataUri) return agent;
        const meta = await resolveAgentMetadata(agent.metadataUri);
        return applyMetadataToAgent(agent, meta);
      }),
    );
    const combined = [...hydratedIndexed, ...SAMPLE_AGENTS].map((a) => ({
      ...a,
      status: moderationMap[a.id] || a.status || 'Active',
    }));
    setCachedAgents(combined);
    return combined;
  }

  const localAgents = readStoredAgents().map((a) => ({ ...a, source: 'local' as const }));
  const deployed = await isProgramDeployedOnChain(connection);

  if (deployed) {
    try {
      const program = getReadOnlyProgram(connection);
      if (program) {
        const accounts = await (program.account as any).agentListing.all();
        const anchorAgents: OnChainAgent[] = await Promise.all(
          accounts.map(async (entry: any) => {
            const acc = entry.account;
            const pubkeyStr = entry.publicKey.toBase58();
            const numericId = Number(acc.id.toString());
            const paymentMintStr = acc.paymentMint ? acc.paymentMint.toBase58() : null;
            const currency: PaymentCurrency = paymentMintStr ? 'USDC' : 'SOL';
            const status: ListingStatusType = acc.status?.delisted
              ? 'Delisted'
              : acc.status?.flagged
                ? 'Flagged'
                : 'Active';
            const baseAgent: OnChainAgent = {
              id: pubkeyStr,
              onChainId: numericId,
              listingPubkey: pubkeyStr,
              name: acc.name,
              description: acc.description,
              imageUrl: acc.imageUrl,
              metadataUri: acc.metadataUri,
              category: acc.category,
              creator: acc.creator.toBase58(),
              txSignature: '',
              timestampMs: Date.now() - numericId,
              totalRating: Number(acc.totalRating.toString()),
              reviewCount: Number(acc.reviewCount.toString()),
              price: formatBaseUnitsToPrice(acc.priceAmount, currency),
              paymentCurrency: currency,
              paymentMint: paymentMintStr,
              purchases: Number((acc.totalPurchases || 0).toString()),
              revenue: Number((acc.totalRevenue || 0).toString()) / (currency === 'USDC' ? 10 ** USDC_DECIMALS : LAMPORTS_PER_SOL),
              status,
              source: 'anchor',
            };
            const meta = await resolveAgentMetadata(acc.metadataUri);
            return applyMetadataToAgent(baseAgent, meta);
          }),
        );

        const combined = [...anchorAgents, ...SAMPLE_AGENTS];
        combined.sort((a, b) => (b.onChainId ?? 0) - (a.onChainId ?? 0) || b.timestampMs - a.timestampMs);
        setCachedAgents(combined);
        return combined;
      }
    } catch (e) {
      console.warn('Anchor PDA fetch failed, falling back to local cache:', e);
    }
  }

  const hydratedLocal = await Promise.all(
    localAgents.map(async (agent) => {
      if (!agent.metadataUri) return agent;
      const meta = await resolveAgentMetadata(agent.metadataUri);
      return applyMetadataToAgent(agent, meta);
    }),
  );

  const combined = [...hydratedLocal, ...SAMPLE_AGENTS].map((a) => ({
    ...a,
    status: moderationMap[a.id] || a.status || 'Active',
  }));
  combined.sort((a, b) => b.timestampMs - a.timestampMs);
  setCachedAgents(combined);
  return combined;
}

export async function fetchMyReceipts(
  walletAddress: string,
  connection: Connection = solanaConnection,
): Promise<Record<string, string>> {
  const localReceipts = readLocalReceipts(walletAddress);
  const deployed = await isProgramDeployedOnChain(connection);

  if (!deployed || !isValidPublicKey(walletAddress)) {
    return localReceipts;
  }

  try {
    const program = getReadOnlyProgram(connection);
    if (!program) return localReceipts;

    const receipts = await (program.account as any).purchaseReceipt.all([
      {
        memcmp: {
          offset: 8,
          bytes: walletAddress,
        },
      },
    ]);

    const onChainReceipts: Record<string, string> = {};
    for (const item of receipts) {
      const listingId = item.account.listing.toBase58();
      onChainReceipts[listingId] = item.publicKey.toBase58();
    }

    return { ...localReceipts, ...onChainReceipts };
  } catch (e) {
    console.warn('Failed to fetch PurchaseReceipt PDAs:', e);
    return localReceipts;
  }
}

export function saveReceipt(walletAddress: string, agentId: string, signature: string) {
  try {
    const receipts = readLocalReceipts(walletAddress);
    receipts[agentId] = signature;
    localStorage.setItem(`${STORAGE_RECEIPTS_KEY}_${walletAddress}`, JSON.stringify(receipts));
  } catch (e) {
    console.warn('Could not save receipt:', e);
  }
}

// ── Write Transaction Builders ───────────────────────────────────────────────
export async function buildInitializeStoreTransaction(
  connection: Connection,
  authority: PublicKey,
  feeBps = PLATFORM_FEE_BPS,
): Promise<Transaction> {
  const program = getReadOnlyProgram(connection);
  if (!program) throw new Error('Invalid Anchor program configuration.');

  const storePda = getStorePda(program.programId);
  const tx = await program.methods
    .initializeStore(feeBps)
    .accounts({
      store: storePda,
      authority,
      systemProgram: SystemProgram.programId,
    })
    .transaction();

  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
  tx.feePayer = authority;
  tx.recentBlockhash = blockhash;
  tx.lastValidBlockHeight = lastValidBlockHeight;
  return tx;
}

export async function buildListAgentTransaction(
  connection: Connection,
  payer: PublicKey,
  agentData: {
    name: string;
    description?: string;
    imageUrl?: string;
    metadataUri?: string;
    category: string;
    price: string;
    paymentCurrency?: PaymentCurrency;
  },
): Promise<{ transaction: Transaction; listingPubkey?: string; mode: 'anchor' | 'memo' }> {
  const deployed = await isProgramDeployedOnChain(connection);
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
  const currency: PaymentCurrency = agentData.paymentCurrency || 'SOL';
  const paymentMint = getPaymentMintPubkey(currency);

  if (deployed) {
    const program = getReadOnlyProgram(connection);
    if (program) {
      const storePda = getStorePda(program.programId);
      const storeAccount = await (program.account as any).platformStore.fetchNullable(storePda);
      const nextId = storeAccount ? new BN(storeAccount.totalAgentsListed.toString()) : new BN(0);
      const listingPda = getListingPda(nextId, program.programId);

      const tx = new Transaction({
        feePayer: payer,
        blockhash,
        lastValidBlockHeight,
      });

      if (!storeAccount) {
        const initIx = await program.methods
          .initializeStore(PLATFORM_FEE_BPS)
          .accounts({
            store: storePda,
            authority: payer,
            systemProgram: SystemProgram.programId,
          })
          .instruction();
        tx.add(initIx);
      }

      const listIx = await program.methods
        .listAgent(
          clampString(agentData.name, 64),
          clampString(agentData.description || '', 512),
          clampString(agentData.imageUrl || '', 256),
          clampString(agentData.metadataUri || '', 256),
          clampString(agentData.category, 32),
          parsePriceToBaseUnits(agentData.price, currency),
          paymentMint,
        )
        .accounts({
          store: storePda,
          listing: listingPda,
          creator: payer,
          systemProgram: SystemProgram.programId,
        })
        .instruction();

      tx.add(listIx);
      return { transaction: tx, listingPubkey: listingPda.toBase58(), mode: 'anchor' };
    }
  }

  const tx = new Transaction({
    feePayer: payer,
    blockhash,
    lastValidBlockHeight,
  });

  tx.add(
    createMemoInstruction(payer, {
      app: 'tusk-solana',
      action: 'list_agent',
      name: agentData.name,
      category: agentData.category,
      price: agentData.price,
      currency,
      metadataUri: agentData.metadataUri || '',
    }),
  );

  return { transaction: tx, mode: 'memo' };
}

export function saveListedAgent(agent: OnChainAgent) {
  const existing = readStoredAgents();
  writeStoredAgents([agent, ...existing]);
  invalidateAgentsCache();
}

export async function buildUpdateAgentTransaction(
  connection: Connection,
  payer: PublicKey,
  agent: Pick<OnChainAgent, 'id' | 'listingPubkey' | 'name' | 'description' | 'imageUrl' | 'metadataUri' | 'price' | 'paymentCurrency'>,
): Promise<Transaction> {
  const deployed = await isProgramDeployedOnChain(connection);
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
  const currency: PaymentCurrency = agent.paymentCurrency || 'SOL';
  const paymentMint = getPaymentMintPubkey(currency);

  if (deployed && isValidPublicKey(agent.listingPubkey)) {
    const program = getReadOnlyProgram(connection);
    if (program) {
      const listingPda = new PublicKey(agent.listingPubkey!);
      const tx = await program.methods
        .updateAgent(
          clampString(agent.name, 64),
          clampString(agent.description, 512),
          clampString(agent.imageUrl, 256),
          clampString(agent.metadataUri || '', 256),
          parsePriceToBaseUnits(agent.price, currency),
          paymentMint,
        )
        .accounts({
          listing: listingPda,
          creator: payer,
        })
        .transaction();

      tx.feePayer = payer;
      tx.recentBlockhash = blockhash;
      tx.lastValidBlockHeight = lastValidBlockHeight;
      return tx;
    }
  }

  const tx = new Transaction({
    feePayer: payer,
    blockhash,
    lastValidBlockHeight,
  });

  tx.add(
    createMemoInstruction(payer, {
      app: 'tusk-solana',
      action: 'update_agent',
      agentId: agent.id,
      name: agent.name,
      currency,
      metadataUri: agent.metadataUri || '',
    }),
  );

  return tx;
}

export function updateStoredAgent(agentId: string, updates: Partial<OnChainAgent>) {
  const existing = readStoredAgents();
  const next = existing.map((a) => (a.id === agentId ? { ...a, ...updates } : a));
  writeStoredAgents(next);
  invalidateAgentsCache();
}

export async function buildBuyAgentTransaction(
  connection: Connection,
  buyer: PublicKey,
  agent: OnChainAgent,
): Promise<BuyTransactionResult> {
  const deployed = await isProgramDeployedOnChain(connection);
  const currency: PaymentCurrency = agent.paymentCurrency || 'SOL';

  if (deployed && isValidPublicKey(agent.listingPubkey) && isValidPublicKey(agent.creator)) {
    const program = getReadOnlyProgram(connection);
    if (program) {
      const storePda = getStorePda(program.programId);
      const listingPda = new PublicKey(agent.listingPubkey!);
      const creatorPubkey = new PublicKey(agent.creator);
      const receiptPda = getReceiptPda(listingPda, buyer, program.programId);

      const existingReceipt = await connection.getAccountInfo(receiptPda, 'confirmed');
      if (existingReceipt) {
        return {
          transaction: null,
          alreadyOwned: true,
          receiptAddress: receiptPda.toBase58(),
          mode: 'anchor',
        };
      }

      const storeAccount = await (program.account as any).platformStore.fetchNullable(storePda);
      const treasuryPubkey = storeAccount ? storeAccount.authority : creatorPubkey;

      let tx: Transaction;
      if (currency === 'USDC' && parseFloat(agent.price || '0') > 0) {
        const mint = getPaymentMintPubkey('USDC');
        if (!mint) throw new Error('Invalid USDC mint address.');
        const buyerAta = getAssociatedTokenAddressSync(mint, buyer);
        const creatorAta = getAssociatedTokenAddressSync(mint, creatorPubkey);
        const treasuryAta = getAssociatedTokenAddressSync(mint, treasuryPubkey);

        tx = new Transaction();
        tx.add(createAssociatedTokenAccountIdempotentInstruction(buyer, creatorAta, creatorPubkey, mint));
        tx.add(createAssociatedTokenAccountIdempotentInstruction(buyer, treasuryAta, treasuryPubkey, mint));
        const buySplIx = await program.methods
          .buyAgentSpl()
          .accounts({
            store: storePda,
            listing: listingPda,
            mint,
            buyerTokenAccount: buyerAta,
            creatorTokenAccount: creatorAta,
            treasuryTokenAccount: treasuryAta,
            receipt: receiptPda,
            buyer,
            tokenProgram: TOKEN_PROGRAM_ID,
            systemProgram: SystemProgram.programId,
          })
          .instruction();
        tx.add(buySplIx);
      } else {
        tx = await program.methods
          .buyAgent()
          .accounts({
            store: storePda,
            listing: listingPda,
            creator: creatorPubkey,
            treasury: treasuryPubkey,
            receipt: receiptPda,
            buyer,
            systemProgram: SystemProgram.programId,
          })
          .transaction();
      }

      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
      tx.feePayer = buyer;
      tx.recentBlockhash = blockhash;
      tx.lastValidBlockHeight = lastValidBlockHeight;

      return {
        transaction: tx,
        alreadyOwned: false,
        receiptAddress: receiptPda.toBase58(),
        mode: 'anchor',
      };
    }
  }

  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
  const tx = new Transaction({
    feePayer: buyer,
    blockhash,
    lastValidBlockHeight,
  });

  const parsedPrice = parseFloat(agent.price || '0');
  if (!isNaN(parsedPrice) && parsedPrice > 0 && agent.creator !== 'system' && isValidPublicKey(agent.creator)) {
    const creatorPubkey = new PublicKey(agent.creator);
    const treasuryPubkey = isValidPublicKey(PLATFORM_TREASURY) ? new PublicKey(PLATFORM_TREASURY) : null;

    if (currency === 'USDC') {
      const mint = getPaymentMintPubkey('USDC');
      if (!mint) throw new Error('Invalid USDC mint address.');
      const totalUnits = BigInt(Math.round(parsedPrice * 10 ** USDC_DECIMALS));
      const feeUnits = treasuryPubkey ? (totalUnits * BigInt(PLATFORM_FEE_BPS)) / BigInt(10_000) : BigInt(0);
      const creatorUnits = totalUnits - feeUnits;

      const buyerAta = getAssociatedTokenAddressSync(mint, buyer);
      const creatorAta = getAssociatedTokenAddressSync(mint, creatorPubkey);
      tx.add(createAssociatedTokenAccountIdempotentInstruction(buyer, creatorAta, creatorPubkey, mint));
      if (creatorUnits > 0n) {
        tx.add(
          createTransferCheckedInstruction(buyerAta, mint, creatorAta, buyer, creatorUnits, USDC_DECIMALS),
        );
      }
      if (feeUnits > 0n && treasuryPubkey) {
        const treasuryAta = getAssociatedTokenAddressSync(mint, treasuryPubkey);
        tx.add(createAssociatedTokenAccountIdempotentInstruction(buyer, treasuryAta, treasuryPubkey, mint));
        tx.add(
          createTransferCheckedInstruction(buyerAta, mint, treasuryAta, buyer, feeUnits, USDC_DECIMALS),
        );
      }
    } else {
      const totalLamports = Math.round(parsedPrice * LAMPORTS_PER_SOL);
      const feeLamports = treasuryPubkey ? Math.floor((totalLamports * PLATFORM_FEE_BPS) / 10_000) : 0;
      const creatorLamports = totalLamports - feeLamports;

      if (creatorLamports > 0) {
        tx.add(
          SystemProgram.transfer({
            fromPubkey: buyer,
            toPubkey: creatorPubkey,
            lamports: creatorLamports,
          }),
        );
      }
      if (feeLamports > 0 && treasuryPubkey) {
        tx.add(
          SystemProgram.transfer({
            fromPubkey: buyer,
            toPubkey: treasuryPubkey,
            lamports: feeLamports,
          }),
        );
      }
    }
  }

  tx.add(
    createMemoInstruction(buyer, {
      app: 'tusk-solana',
      action: 'buy_agent',
      agentId: agent.id,
      price: agent.price || 'Free',
      currency,
    }),
  );

  return {
    transaction: tx,
    alreadyOwned: false,
    receiptAddress: '',
    mode: 'memo',
  };
}

export function recordCreatorPayout(payout: CreatorPayoutRecord) {
  try {
    const raw = localStorage.getItem(STORAGE_PAYOUTS_KEY);
    const existing: CreatorPayoutRecord[] = raw ? JSON.parse(raw) : [];
    localStorage.setItem(STORAGE_PAYOUTS_KEY, JSON.stringify([payout, ...existing]));
  } catch (e) {
    console.warn('Could not save payout record:', e);
  }
}

export function fetchCreatorPayouts(creatorWallet: string): CreatorPayoutRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_PAYOUTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p: CreatorPayoutRecord) => p.creator === creatorWallet)
      .sort((a: CreatorPayoutRecord, b: CreatorPayoutRecord) => b.timestampMs - a.timestampMs);
  } catch {
    return [];
  }
}

export async function buildReportListingTransaction(
  connection: Connection,
  reporter: PublicKey,
  agent: Pick<OnChainAgent, 'id' | 'listingPubkey'>,
  reason: string,
): Promise<Transaction> {
  const deployed = await isProgramDeployedOnChain(connection);
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
  const trimmedReason = clampString(reason || 'Suspicious or broken listing', 128);

  if (deployed && isValidPublicKey(agent.listingPubkey)) {
    const program = getReadOnlyProgram(connection);
    if (program) {
      const tx = await program.methods
        .reportListing(trimmedReason)
        .accounts({
          listing: new PublicKey(agent.listingPubkey!),
          reporter,
        })
        .transaction();
      tx.feePayer = reporter;
      tx.recentBlockhash = blockhash;
      tx.lastValidBlockHeight = lastValidBlockHeight;
      return tx;
    }
  }

  const tx = new Transaction({ feePayer: reporter, blockhash, lastValidBlockHeight });
  tx.add(
    createMemoInstruction(reporter, {
      app: 'tusk-solana',
      action: 'report_listing',
      agentId: agent.id,
      reason: trimmedReason,
    }),
  );
  return tx;
}

export async function buildSetListingStatusTransaction(
  connection: Connection,
  authority: PublicKey,
  agent: Pick<OnChainAgent, 'id' | 'listingPubkey'>,
  status: ListingStatusType,
): Promise<Transaction> {
  const deployed = await isProgramDeployedOnChain(connection);
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');

  if (deployed && isValidPublicKey(agent.listingPubkey)) {
    const program = getReadOnlyProgram(connection);
    if (program) {
      const statusArg =
        status === 'Delisted'
          ? { delisted: {} }
          : status === 'Flagged'
            ? { flagged: {} }
            : { active: {} };
      const tx = await program.methods
        .setListingStatus(statusArg as any)
        .accounts({
          store: getStorePda(program.programId),
          listing: new PublicKey(agent.listingPubkey!),
          authority,
        })
        .transaction();
      tx.feePayer = authority;
      tx.recentBlockhash = blockhash;
      tx.lastValidBlockHeight = lastValidBlockHeight;
      return tx;
    }
  }

  const tx = new Transaction({ feePayer: authority, blockhash, lastValidBlockHeight });
  tx.add(
    createMemoInstruction(authority, {
      app: 'tusk-solana',
      action: 'set_listing_status',
      agentId: agent.id,
      status,
    }),
  );
  return tx;
}

export function setLocalModerationStatus(agentId: string, status: ListingStatusType) {
  const current = readLocalModerationMap();
  current[agentId] = status;
  localStorage.setItem(STORAGE_MODERATION_KEY, JSON.stringify(current));
  invalidateAgentsCache();
}

export async function fetchAgentById(
  agentId: string,
  connection: Connection = solanaConnection,
): Promise<OnChainAgent | null> {
  const all = await fetchListedAgents(connection);
  return all.find((a) => a.id === agentId || a.listingPubkey === agentId) ?? null;
}

export function fetchAgentReviews(agentId: string): AgentReview[] {
  try {
    const raw = localStorage.getItem(STORAGE_REVIEWS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((r: AgentReview) => r.agentId === agentId)
      .sort((a: AgentReview, b: AgentReview) => b.timestampMs - a.timestampMs);
  } catch {
    return [];
  }
}

export function saveAgentReview(review: AgentReview) {
  try {
    const raw = localStorage.getItem(STORAGE_REVIEWS_KEY);
    const existing: AgentReview[] = raw ? JSON.parse(raw) : [];
    localStorage.setItem(STORAGE_REVIEWS_KEY, JSON.stringify([review, ...existing]));
  } catch (e) {
    console.warn('Could not save review:', e);
  }
}

export async function buildRateAgentTransaction(
  connection: Connection,
  rater: PublicKey,
  agent: Pick<OnChainAgent, 'id' | 'listingPubkey'>,
  score: number,
  comment = '',
): Promise<Transaction> {
  const deployed = await isProgramDeployedOnChain(connection);
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
  const trimmedComment = comment.trim().slice(0, 280);

  if (deployed && isValidPublicKey(agent.listingPubkey)) {
    const program = getReadOnlyProgram(connection);
    if (program) {
      const listingPda = new PublicKey(agent.listingPubkey!);
      const receiptPda = getReceiptPda(listingPda, rater, program.programId);
      const receiptInfo = await connection.getAccountInfo(receiptPda, 'confirmed');
      if (receiptInfo) {
        const tx = await program.methods
          .rateAgent(score)
          .accounts({
            listing: listingPda,
            receipt: receiptPda,
            buyer: rater,
          })
          .transaction();

        if (trimmedComment) {
          tx.add(
            createMemoInstruction(rater, {
              app: 'tusk-solana',
              action: 'review_comment',
              agentId: agent.id,
              score,
              comment: trimmedComment,
            }),
          );
        }

        tx.feePayer = rater;
        tx.recentBlockhash = blockhash;
        tx.lastValidBlockHeight = lastValidBlockHeight;
        return tx;
      }
    }
  }

  const tx = new Transaction({
    feePayer: rater,
    blockhash,
    lastValidBlockHeight,
  });

  tx.add(
    createMemoInstruction(rater, {
      app: 'tusk-solana',
      action: 'rate_agent',
      agentId: agent.id,
      score,
      ...(trimmedComment ? { comment: trimmedComment } : {}),
    }),
  );

  return tx;
}

export function recordAgentRating(agentId: string, score: number) {
  const existing = readStoredAgents();
  const next = existing.map((a) =>
    a.id === agentId
      ? { ...a, totalRating: a.totalRating + score, reviewCount: a.reviewCount + 1 }
      : a,
  );
  writeStoredAgents(next);
  invalidateAgentsCache();
}

export function getSolscanTxUrl(signature: string): string {
  const clusterQuery = SOLANA_NETWORK === 'mainnet-beta' ? '' : `?cluster=${SOLANA_NETWORK}`;
  return `https://solscan.io/tx/${signature}${clusterQuery}`;
}
