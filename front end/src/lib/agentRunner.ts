import { Connection, LAMPORTS_PER_SOL, PublicKey } from '@solana/web3.js';
import type { OnChainAgent } from './contract';

const INDEXER_API_URL = (import.meta.env.VITE_INDEXER_API_URL || '').replace(/\/+$/, '');

export interface AgentChatMessage {
  role: 'user' | 'assistant';
  content: string;
  meta?: string;
  latencyMs?: number;
}

function extractReplyFromJson(data: any): string {
  if (!data) return '';
  if (typeof data === 'string') return data;
  if (typeof data.reply === 'string') return data.reply;
  if (typeof data.output === 'string') return data.output;
  if (typeof data.response === 'string') return data.response;
  if (typeof data.message === 'string') return data.message;
  const openaiContent = data?.choices?.[0]?.message?.content;
  if (typeof openaiContent === 'string') return openaiContent;
  return JSON.stringify(data, null, 2);
}

async function runClientSolanaFallback(params: {
  agent: OnChainAgent;
  prompt: string;
  walletAddress: string | null;
  connection: Connection;
}): Promise<{ reply: string; meta: string }> {
  const { agent, prompt, walletAddress, connection } = params;
  const lower = prompt.toLowerCase();

  const [slot, epochInfo] = await Promise.all([
    connection.getSlot('confirmed'),
    connection.getEpochInfo('confirmed'),
  ]);

  let walletSummary = 'No wallet connected.';
  if (walletAddress) {
    try {
      const pubkey = new PublicKey(walletAddress);
      const [lamports, sigs] = await Promise.all([
        connection.getBalance(pubkey, 'confirmed'),
        connection.getSignaturesForAddress(pubkey, { limit: 3 }),
      ]);
      const sol = (lamports / LAMPORTS_PER_SOL).toFixed(4);
      walletSummary =
        `Wallet ${walletAddress.slice(0, 4)}...${walletAddress.slice(-4)}: ` +
        `${sol} SOL, ${sigs.length} recent Devnet tx(s)` +
        (sigs[0] ? ` (latest: ${sigs[0].signature.slice(0, 12)}...)` : '');
    } catch {
      walletSummary = `Wallet ${walletAddress.slice(0, 4)}...${walletAddress.slice(-4)} connected.`;
    }
  }

  const lines = [
    `[${agent.name} • Live Solana Devnet Telemetry]`,
    `• Network Slot: ${slot.toLocaleString()} (Epoch ${epochInfo.epoch}, ${Math.round((epochInfo.slotIndex / epochInfo.slotsInEpoch) * 100)}% complete)`,
    `• ${walletSummary}`,
  ];

  if (lower.includes('install') || lower.includes('mcp') || lower.includes('cli')) {
    lines.push(
      `• Install: ${agent.installCommand || agent.appInstallUrl || agent.websiteUrl || 'Check Manifest tab'}`,
    );
  } else if (agent.features?.length) {
    lines.push(`• Active Capabilities: ${agent.features.slice(0, 3).join(' | ')}`);
  }

  lines.push(
    `• Note: Add an external API Endpoint URL when listing/editing this agent to route prompts directly to your own hosted AI backend.`,
  );

  return {
    reply: lines.join('\n'),
    meta: 'Solana Devnet RPC Fallback',
  };
}

export async function runAgentPrompt(params: {
  agent: OnChainAgent;
  prompt: string;
  history: AgentChatMessage[];
  walletAddress: string | null;
  receiptId?: string;
  connection: Connection;
}): Promise<{ reply: string; meta: string; latencyMs: number }> {
  const { agent, prompt, history, walletAddress, receiptId, connection } = params;
  const startedAt = performance.now();

  const isPaid = Boolean(agent.price && agent.price !== 'Free' && parseFloat(agent.price) > 0);
  if (isPaid && !receiptId) {
    throw new Error('Purchase or claim a receipt for this agent first to unlock live execution.');
  }

  // 1. Prefer the Tusk Runner / Indexer backend if configured
  if (INDEXER_API_URL) {
    try {
      const res = await fetch(`${INDEXER_API_URL}/agents/${encodeURIComponent(agent.id)}/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          history: history.map((m) => ({ role: m.role, content: m.content })),
          walletAddress,
          receiptId,
          apiEndpoint: agent.apiEndpoint,
          agentName: agent.name,
          category: agent.category,
          features: agent.features || [],
          price: agent.price || 'Free',
        }),
      });
      if (res.ok) {
        const data = await res.json();
        return {
          reply: extractReplyFromJson(data),
          meta: data.source || 'Tusk Agent Runner',
          latencyMs: Math.round(performance.now() - startedAt),
        };
      }
      if (res.status === 402 || res.status === 403) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || 'Receipt verification failed.');
      }
    } catch (err: any) {
      if (err?.message?.includes('Receipt') || err?.message?.includes('Purchase')) {
        throw err;
      }
      // Runner server offline; fall through to direct endpoint or RPC fallback
    }
  }

  // 2. Direct external agent API endpoint if provided
  if (agent.apiEndpoint) {
    const res = await fetch(agent.apiEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(receiptId ? { 'X-Tusk-Receipt': receiptId } : {}),
        ...(walletAddress ? { 'X-Solana-Wallet': walletAddress } : {}),
      },
      body: JSON.stringify({
        prompt,
        messages: [...history.map((m) => ({ role: m.role, content: m.content })), { role: 'user', content: prompt }],
        agentId: agent.id,
        walletAddress,
        receiptId,
      }),
    });

    if (!res.ok) {
      throw new Error(`Agent endpoint returned HTTP ${res.status}`);
    }

    const data = await res.json();
    return {
      reply: extractReplyFromJson(data),
      meta: 'External Agent API',
      latencyMs: Math.round(performance.now() - startedAt),
    };
  }

  // 3. Live Solana Devnet RPC fallback
  const fallback = await runClientSolanaFallback({ agent, prompt, walletAddress, connection });
  return {
    ...fallback,
    latencyMs: Math.round(performance.now() - startedAt),
  };
}
