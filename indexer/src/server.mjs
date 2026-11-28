import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { BorshCoder, EventParser } from '@coral-xyz/anchor';
import { Connection, LAMPORTS_PER_SOL, PublicKey, clusterApiUrl } from '@solana/web3.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, '..', 'data');
const STORAGE_DIR = path.join(DATA_DIR, 'storage');
const DB_PATH = path.join(DATA_DIR, 'index.json');
const LOCAL_IDL_PATH = path.join(__dirname, 'agent_store.json');
const FRONTEND_IDL_PATH = path.join(__dirname, '..', '..', 'front end', 'src', 'idl', 'agent_store.json');
const IDL_PATH = fs.existsSync(LOCAL_IDL_PATH) ? LOCAL_IDL_PATH : FRONTEND_IDL_PATH;

const ENV_PATH = path.join(__dirname, '..', '.env');
if (fs.existsSync(ENV_PATH) && typeof process.loadEnvFile === 'function') {
  try {
    process.loadEnvFile(ENV_PATH);
  } catch {
    // Ignore optional .env load errors
  }
}

const PORT = Number(process.env.PORT || 4001);
const RPC_URL = process.env.SOLANA_RPC_URL || clusterApiUrl('devnet');
const PROGRAM_ID = process.env.SOLANA_PROGRAM_ID || 'Edt6K7pNGkAhkuQNtNMDVZtJtNDm8CozJJrbMHZiHKaW';
const WEBHOOK_SECRET = process.env.HELIUS_WEBHOOK_SECRET || '';
const PUBLIC_BASE_URL = (
  process.env.PUBLIC_BASE_URL ||
  process.env.RENDER_EXTERNAL_URL ||
  `http://localhost:${PORT}`
).replace(/\/+$/, '');

const idl = JSON.parse(fs.readFileSync(IDL_PATH, 'utf8'));
const coder = new BorshCoder(idl);
const eventParser = new EventParser(new PublicKey(PROGRAM_ID), coder);
const connection = new Connection(RPC_URL, 'confirmed');

function loadDb() {
  try {
    if (!fs.existsSync(DB_PATH)) {
      return { agents: {}, stats: { totalAgentsListed: 0, totalPurchases: 0, lastSyncedAt: null } };
    }
    return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
  } catch {
    return { agents: {}, stats: { totalAgentsListed: 0, totalPurchases: 0, lastSyncedAt: null } };
  }
}

function saveDb(db) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}

function applyAnchorEvent(db, eventName, data) {
  if (eventName === 'AgentListed') {
    const id = data.listing.toBase58();
    const isUsdc = Boolean(data.paymentMint);
    const divisor = isUsdc ? 1e6 : 1e9;
    db.agents[id] = {
      id,
      listingPubkey: id,
      creator: data.creator.toBase58(),
      name: data.name,
      category: data.category,
      paymentCurrency: isUsdc ? 'USDC' : 'SOL',
      price: Number(data.priceAmount) > 0 ? String(Number(data.priceAmount) / divisor) : 'Free',
      totalRating: 0,
      reviewCount: 0,
      purchases: 0,
      status: 'Active',
      timestampMs: Date.now(),
      source: 'anchor',
    };
    db.stats.totalAgentsListed = Object.keys(db.agents).length;
  } else if (eventName === 'AgentPurchased') {
    const id = data.listing.toBase58();
    if (db.agents[id]) {
      db.agents[id].purchases = (db.agents[id].purchases || 0) + 1;
    }
    db.stats.totalPurchases = (db.stats.totalPurchases || 0) + 1;
  } else if (eventName === 'AgentRated') {
    const id = data.listing.toBase58();
    if (db.agents[id]) {
      db.agents[id].totalRating = (db.agents[id].totalRating || 0) + Number(data.score);
      db.agents[id].reviewCount = (db.agents[id].reviewCount || 0) + 1;
    }
  } else if (eventName === 'AgentFlagged') {
    const id = data.listing.toBase58();
    if (db.agents[id] && db.agents[id].status === 'Active') {
      db.agents[id].status = 'Flagged';
    }
  }
}

async function syncFromChain() {
  const programPubkey = new PublicKey(PROGRAM_ID);
  const info = await connection.getAccountInfo(programPubkey, 'confirmed');
  if (!info?.executable) {
    return { synced: 0, deployed: false };
  }

  const accounts = await connection.getProgramAccounts(programPubkey, 'confirmed');
  const db = loadDb();
  let synced = 0;

  for (const acc of accounts) {
    try {
      const decoded = coder.accounts.decode('AgentListing', acc.account.data);
      const id = acc.pubkey.toBase58();
      const isUsdc = Boolean(decoded.paymentMint);
      const divisor = isUsdc ? 1e6 : 1e9;
      const status = decoded.status?.delisted
        ? 'Delisted'
        : decoded.status?.flagged
          ? 'Flagged'
          : 'Active';
      db.agents[id] = {
        ...(db.agents[id] || {}),
        id,
        onChainId: Number(decoded.id.toString()),
        listingPubkey: id,
        creator: decoded.creator.toBase58(),
        name: decoded.name,
        description: decoded.description,
        imageUrl: decoded.imageUrl,
        metadataUri: decoded.metadataUri,
        category: decoded.category,
        paymentCurrency: isUsdc ? 'USDC' : 'SOL',
        price: Number(decoded.priceAmount) > 0 ? String(Number(decoded.priceAmount) / divisor) : 'Free',
        totalRating: Number(decoded.totalRating.toString()),
        reviewCount: Number(decoded.reviewCount.toString()),
        purchases: Number((decoded.totalPurchases || 0).toString()),
        status,
        timestampMs: db.agents[id]?.timestampMs || Date.now(),
        source: 'anchor',
      };
      synced += 1;
    } catch {
      // Skip non-AgentListing accounts
    }
  }

  db.stats.totalAgentsListed = Object.keys(db.agents).length;
  db.stats.lastSyncedAt = new Date().toISOString();
  saveDb(db);
  return { synced, deployed: true };
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-File-Name,X-Tusk-Receipt,X-Solana-Wallet',
  });
  res.end(JSON.stringify(payload));
}

async function readRawBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function verifyOnChainReceiptIfDeployed(agentId, walletAddress) {
  if (!walletAddress) return true;
  try {
    const programPubkey = new PublicKey(PROGRAM_ID);
    const info = await connection.getAccountInfo(programPubkey, 'confirmed');
    if (!info?.executable) return true; // Memo fallback mode
    const listingPubkey = new PublicKey(agentId);
    const buyerPubkey = new PublicKey(walletAddress);
    const [receiptPda] = PublicKey.findProgramAddressSync(
      [Buffer.from('receipt'), listingPubkey.toBuffer(), buyerPubkey.toBuffer()],
      programPubkey,
    );
    const receiptInfo = await connection.getAccountInfo(receiptPda, 'confirmed');
    return Boolean(receiptInfo);
  } catch {
    return false;
  }
}

async function runLiveSolanaTools({ agentName, category, features, prompt, walletAddress }) {
  const [slot, epochInfo, blockhashInfo] = await Promise.all([
    connection.getSlot('confirmed'),
    connection.getEpochInfo('confirmed'),
    connection.getLatestBlockhash('confirmed'),
  ]);

  let solBalance = null;
  let sigCount = 0;
  let latestSig = null;
  if (walletAddress) {
    try {
      const pubkey = new PublicKey(walletAddress);
      const [lamports, sigs] = await Promise.all([
        connection.getBalance(pubkey, 'confirmed'),
        connection.getSignaturesForAddress(pubkey, { limit: 5 }),
      ]);
      solBalance = (lamports / LAMPORTS_PER_SOL).toFixed(4);
      sigCount = sigs.length;
      latestSig = sigs[0]?.signature || null;
    } catch {
      // Ignore malformed address
    }
  }

  const lower = (prompt || '').toLowerCase();
  const isSecurity = category === 'Security' || lower.includes('audit') || lower.includes('anchor');
  const isDca = lower.includes('dca') || lower.includes('sniper') || lower.includes('swap');

  const lines = [
    `[${agentName || 'Tusk Agent'} • ${category || 'Solana'} Runner]`,
    `• Devnet Slot: ${slot.toLocaleString()} | Epoch ${epochInfo.epoch} | Blockhash ${blockhashInfo.blockhash.slice(0, 12)}...`,
    walletAddress
      ? `• Wallet ${walletAddress.slice(0, 6)}...${walletAddress.slice(-4)}: ${solBalance ?? '?'} SOL (${sigCount} recent Devnet tx${sigCount === 1 ? '' : 's'}${latestSig ? `, latest ${latestSig.slice(0, 10)}...` : ''})`
      : '• Wallet: Connect your Solana wallet for live balance & transaction context.',
  ];

  if (isSecurity) {
    lines.push(
      '• Security Checklist:',
      '  1. Verify every mutable/authority account uses has_one / constraint checks.',
      '  2. Use checked_add / checked_sub / checked_mul on lamports and token amounts.',
      '  3. Validate PDA seeds and bump constraints on every account.',
    );
  } else if (isDca) {
    const available = solBalance ? Number(solBalance) : 0;
    const perOrder = available > 0.05 ? (available * 0.2).toFixed(3) : '0.010';
    lines.push(
      `• Strategy Preview: Suggested Devnet test allocation = ${perOrder} SOL per interval with 50 bps slippage guard.`,
    );
  } else if (features?.length) {
    lines.push(`• Active Capabilities: ${features.slice(0, 3).join(' | ')}`);
  }

  return lines.join('\n');
}

async function runOptionalLlm({ agentName, category, features, prompt, history, telemetry }) {
  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
  const openaiKey = (process.env.OPENAI_API_KEY || '').trim();
  if (!geminiKey && !openaiKey) return null;

  const systemText = [
    `You are "${agentName || 'Tusk Agent'}", an AI agent in the ${category || 'Solana'} category on the Tusk Solana Agent Store.`,
    features?.length ? `Capabilities: ${features.join('; ')}.` : '',
    `Live Solana Devnet context:\n${telemetry}`,
    'Respond concisely, accurately, and practically based on the live Solana context.',
  ]
    .filter(Boolean)
    .join('\n\n');

  if (geminiKey) {
    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const contents = [
      ...history.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      })),
      { role: 'user', parts: [{ text: prompt }] },
    ];
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemText }] },
          contents,
        }),
      },
    );
    if (res.ok) {
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (text) return { reply: text, source: `Gemini (${model}) + Solana Devnet RPC` };
    }
  }

  if (openaiKey) {
    const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${openaiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemText },
          ...history,
          { role: 'user', content: prompt },
        ],
      }),
    });
    if (res.ok) {
      const data = await res.json();
      const text = data?.choices?.[0]?.message?.content;
      if (text) return { reply: text, source: `OpenAI (${model}) + Solana Devnet RPC` };
    }
  }

  return null;
}

if (process.argv.includes('--sync-only')) {
  syncFromChain()
    .then((result) => {
      console.log('Sync complete:', result);
      process.exit(0);
    })
    .catch((err) => {
      console.error('Sync failed:', err);
      process.exit(1);
    });
} else {
  const server = http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      sendJson(res, 204, {});
      return;
    }

    const url = new URL(req.url || '/', `http://localhost:${PORT}`);

    if (req.method === 'GET' && url.pathname === '/health') {
      sendJson(res, 200, { ok: true, programId: PROGRAM_ID, rpc: RPC_URL });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/stats') {
      const db = loadDb();
      sendJson(res, 200, {
        initialized: true,
        deployed: true,
        authority: null,
        totalAgentsListed: db.stats.totalAgentsListed || Object.keys(db.agents).length,
        totalPurchases: db.stats.totalPurchases || 0,
        lastSyncedAt: db.stats.lastSyncedAt,
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/storage/upload') {
      try {
        const raw = await readRawBody(req);
        const origName = decodeURIComponent(String(req.headers['x-file-name'] || 'upload.bin')).replace(/[^a-zA-Z0-9._-]/g, '_');
        const id = `${crypto.randomBytes(8).toString('hex')}-${origName}`;
        fs.mkdirSync(STORAGE_DIR, { recursive: true });
        fs.writeFileSync(path.join(STORAGE_DIR, id), raw);
        const sha256 = crypto.createHash('sha256').update(raw).digest('hex');
        sendJson(res, 200, {
          uri: `${PUBLIC_BASE_URL}/storage/${encodeURIComponent(id)}`,
          fileName: origName,
          sizeBytes: raw.length,
          sha256,
        });
      } catch (err) {
        sendJson(res, 500, { error: String(err) });
      }
      return;
    }

    if (req.method === 'GET' && url.pathname.startsWith('/storage/')) {
      const fileId = path.basename(decodeURIComponent(url.pathname.slice('/storage/'.length)));
      const filePath = path.join(STORAGE_DIR, fileId);
      if (!fs.existsSync(filePath)) {
        sendJson(res, 404, { error: 'Stored object not found' });
        return;
      }
      const isJson = fileId.endsWith('.json');
      res.writeHead(200, {
        'Content-Type': isJson ? 'application/json' : 'application/octet-stream',
        'Access-Control-Allow-Origin': '*',
        ...(isJson ? {} : { 'Content-Disposition': `attachment; filename="${fileId.replace(/^[a-f0-9]+-/, '')}"` }),
      });
      fs.createReadStream(filePath).pipe(res);
      return;
    }

    if (req.method === 'POST' && url.pathname.startsWith('/agents/') && url.pathname.endsWith('/run')) {
      try {
        const raw = await readRawBody(req);
        const body = JSON.parse(raw.toString('utf8'));
        const agentId = decodeURIComponent(url.pathname.slice('/agents/'.length, -'/run'.length));
        const { prompt, history = [], walletAddress, receiptId, apiEndpoint, agentName, category, features, price } = body;

        const isPaid = Boolean(price && price !== 'Free' && parseFloat(price) > 0);
        if (isPaid) {
          if (!receiptId) {
            sendJson(res, 402, { error: 'PurchaseReceipt required to execute paid agent.' });
            return;
          }
          const validPda = await verifyOnChainReceiptIfDeployed(agentId, walletAddress);
          if (!validPda) {
            sendJson(res, 403, { error: 'On-chain PurchaseReceipt PDA not found for this wallet.' });
            return;
          }
        }

        if (apiEndpoint) {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 15_000);
          try {
            const upstream = await fetch(apiEndpoint, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...(receiptId ? { 'X-Tusk-Receipt': receiptId } : {}),
                ...(walletAddress ? { 'X-Solana-Wallet': walletAddress } : {}),
              },
              body: JSON.stringify({
                prompt,
                messages: [...history, { role: 'user', content: prompt }],
                agentId,
                walletAddress,
                receiptId,
              }),
              signal: controller.signal,
            });
            clearTimeout(timer);
            const upstreamJson = await upstream.json();
            const reply =
              upstreamJson.reply ||
              upstreamJson.output ||
              upstreamJson.message ||
              upstreamJson?.choices?.[0]?.message?.content ||
              JSON.stringify(upstreamJson, null, 2);
            sendJson(res, 200, { reply, source: 'External Agent API (Verified)' });
            return;
          } catch (err) {
            clearTimeout(timer);
            sendJson(res, 502, { error: `External agent endpoint failed: ${String(err)}` });
            return;
          }
        }

        const telemetry = await runLiveSolanaTools({
          agentName,
          category,
          features,
          prompt,
          walletAddress,
        });
        const llmResult = await runOptionalLlm({
          agentName,
          category,
          features,
          prompt,
          history,
          telemetry,
        });
        if (llmResult) {
          sendJson(res, 200, llmResult);
          return;
        }
        sendJson(res, 200, { reply: telemetry, source: 'Tusk Runner + Solana Devnet RPC' });
      } catch (err) {
        sendJson(res, 400, { error: String(err) });
      }
      return;
    }

    if (req.method === 'GET' && url.pathname === '/agents') {
      const db = loadDb();
      const q = (url.searchParams.get('q') || '').toLowerCase();
      const category = url.searchParams.get('category') || 'All';
      const price = url.searchParams.get('price') || 'All';
      const sort = url.searchParams.get('sort') || 'newest';

      let list = Object.values(db.agents).filter((a) => {
        if (a.status === 'Delisted') return false;
        const matchesCat = category === 'All' || a.category === category;
        const isFree = !a.price || a.price === 'Free' || parseFloat(a.price) === 0;
        const matchesPrice =
          price === 'All' || (price === 'Free' && isFree) || (price === 'Paid' && !isFree);
        const matchesQ =
          !q ||
          (a.name || '').toLowerCase().includes(q) ||
          (a.description || '').toLowerCase().includes(q) ||
          (a.category || '').toLowerCase().includes(q);
        return matchesCat && matchesPrice && matchesQ;
      });

      list.sort((a, b) => {
        if (sort === 'rating') {
          const rA = a.reviewCount > 0 ? a.totalRating / a.reviewCount : 0;
          const rB = b.reviewCount > 0 ? b.totalRating / b.reviewCount : 0;
          return rB - rA;
        }
        if (sort === 'reviews') return (b.reviewCount || 0) - (a.reviewCount || 0);
        if (sort === 'purchases') return (b.purchases || 0) - (a.purchases || 0);
        return (b.timestampMs || 0) - (a.timestampMs || 0);
      });

      sendJson(res, 200, { agents: list });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/sync') {
      try {
        const result = await syncFromChain();
        sendJson(res, 200, result);
      } catch (err) {
        sendJson(res, 500, { error: String(err) });
      }
      return;
    }

    if (req.method === 'POST' && url.pathname === '/webhooks/helius') {
      if (WEBHOOK_SECRET && req.headers.authorization !== `Bearer ${WEBHOOK_SECRET}`) {
        sendJson(res, 401, { error: 'Unauthorized webhook' });
        return;
      }

      const raw = await readRawBody(req);
      try {
        const payload = JSON.parse(raw.toString('utf8'));
        const txs = Array.isArray(payload) ? payload : [payload];
        const db = loadDb();
        let processed = 0;

        for (const tx of txs) {
          const logs = tx?.meta?.logMessages || tx?.logMessages || [];
          for (const event of eventParser.parseLogs(logs)) {
            applyAnchorEvent(db, event.name, event.data);
            processed += 1;
          }
        }

        db.stats.lastSyncedAt = new Date().toISOString();
        saveDb(db);
        sendJson(res, 200, { ok: true, processed });
      } catch (err) {
        sendJson(res, 400, { error: String(err) });
      }
      return;
    }

    sendJson(res, 404, { error: 'Not found' });
  });

  server.listen(PORT, () => {
    console.log(`Tusk indexer & agent runner listening on http://localhost:${PORT} (RPC: ${RPC_URL})`);
  });
}
