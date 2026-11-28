import { Connection, clusterApiUrl } from '@solana/web3.js';

export const SOLANA_NETWORK = (import.meta.env.VITE_SOLANA_NETWORK || 'devnet') as 'devnet' | 'testnet' | 'mainnet-beta';
export const SOLANA_RPC_URL = import.meta.env.VITE_SOLANA_RPC_URL || clusterApiUrl(SOLANA_NETWORK);

export const solanaConnection = new Connection(SOLANA_RPC_URL, 'confirmed');
export type { Connection };
