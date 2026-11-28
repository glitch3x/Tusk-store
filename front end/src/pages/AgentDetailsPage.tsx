import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { toast } from 'sonner';
import {
  AgentReview,
  ListingStatusType,
  OnChainAgent,
  applyMetadataToAgent,
  buildRateAgentTransaction,
  buildReportListingTransaction,
  buildSetListingStatusTransaction,
  fetchAgentById,
  fetchAgentReviews,
  fetchPlatformStats,
  getAgentDeliveryMode,
  getSolscanTxUrl,
  isModeratorWallet,
  isVerifiedPublisher,
  recordAgentRating,
  saveAgentReview,
  setLocalModerationStatus,
} from '../lib/contract';
import {
  generateMcpManifest,
  generateTuskManifest,
  resolveAgentMetadata,
  resolveUriToHttp,
} from '../lib/storage';
import { AgentChatMessage, runAgentPrompt } from '../lib/agentRunner';
import { BadgeCheckIcon } from '../App';

interface AgentDetailsPageProps {
  agent?: OnChainAgent | null;
  onInstall: (a: OnChainAgent) => void;
  onBack: () => void;
  myReceipts?: Record<string, string>;
}

const StarIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
  </svg>
);

const GlobeIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>
  </svg>
);

const ArrowLeftIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M19 12H5"/><path d="M12 19l-7-7 7-7"/>
  </svg>
);

export default function AgentDetailsPage({
  agent: initialAgent,
  onInstall,
  onBack,
  myReceipts = {},
}: AgentDetailsPageProps) {
  const { id: routeId } = useParams<{ id: string }>();
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const [agent, setAgent] = useState<OnChainAgent | null>(initialAgent ?? null);
  const [loadingAgent, setLoadingAgent] = useState(!initialAgent);
  const [ratingHover, setRatingHover] = useState(0);
  const [selectedScore, setSelectedScore] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviews, setReviews] = useState<AgentReview[]>([]);
  const [ratingSubmitting, setRatingSubmitting] = useState(false);
  const [hasRated, setHasRated] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [manifestTab, setManifestTab] = useState<'mcp' | 'cli' | 'manifest' | 'sandbox'>('sandbox');
  const [sandboxPrompt, setSandboxPrompt] = useState('Check current Solana Devnet status and my wallet balance.');
  const [chatHistory, setChatHistory] = useState<AgentChatMessage[]>([]);
  const [sandboxRunning, setSandboxRunning] = useState(false);
  const [sandboxError, setSandboxError] = useState<string | null>(null);
  const [storeAuthority, setStoreAuthority] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState('Suspicious or broken agent');
  const [moderating, setModerating] = useState(false);

  useEffect(() => {
    fetchPlatformStats(connection).then((s) => setStoreAuthority(s.authority)).catch(() => {});
  }, [connection]);

  useEffect(() => {
    const targetId = routeId ? decodeURIComponent(routeId) : initialAgent?.id;
    const selectTabForAgent = (a: OnChainAgent) => {
      const mode = getAgentDeliveryMode(a);
      setManifestTab(mode === 'MCP Plugin' ? 'mcp' : mode === 'Bot Bundle' ? 'cli' : 'sandbox');
    };

    if (initialAgent && (!targetId || initialAgent.id === targetId)) {
      setAgent(initialAgent);
      setLoadingAgent(false);
      setReviews(fetchAgentReviews(initialAgent.id));
      selectTabForAgent(initialAgent);
      if (initialAgent.metadataUri) {
        resolveAgentMetadata(initialAgent.metadataUri).then((meta) => {
          if (meta) setAgent((prev) => (prev ? applyMetadataToAgent(prev, meta) : prev));
        });
      }
      return;
    }

    if (!targetId) {
      setLoadingAgent(false);
      return;
    }

    setLoadingAgent(true);
    fetchAgentById(targetId, connection)
      .then((found) => {
        setAgent(found);
        if (found) {
          setReviews(fetchAgentReviews(found.id));
          selectTabForAgent(found);
        }
      })
      .finally(() => setLoadingAgent(false));
  }, [initialAgent, routeId, connection]);

  if (loadingAgent) {
    return (
      <div className="w-full py-16 text-center text-on-surface-variant">
        Loading agent details...
      </div>
    );
  }

  if (!agent) {
    return (
      <div className="w-full py-16 text-center">
        <h2 className="text-2xl font-semibold text-foreground mb-3">Agent not found</h2>
        <p className="text-on-surface-variant mb-6">This listing may not exist or has not been synced yet.</p>
        <button
          onClick={onBack}
          className="h-11 px-6 rounded-md bg-primary text-primary-foreground font-semibold hover:opacity-90 transition"
        >
          Back to Browse
        </button>
      </div>
    );
  }

  const receiptId = myReceipts[agent.id];

  const featureList =
    agent.features && agent.features.length > 0
      ? agent.features
      : [
          'Sub-second execution powered by Solana',
          'Seamless SPL token & wallet integration',
          'Autonomous workflow orchestration',
          'Verifiable on-chain activity on Solscan',
        ];

  const handleCopyText = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 2000);
  };

  const handleRunSandbox = async (overridePrompt?: string) => {
    const promptToRun = (overridePrompt ?? sandboxPrompt).trim();
    if (!promptToRun || sandboxRunning) return;

    setSandboxRunning(true);
    setSandboxError(null);
    const nextHistory: AgentChatMessage[] = [
      ...chatHistory,
      { role: 'user', content: promptToRun },
    ];
    setChatHistory(nextHistory);
    if (!overridePrompt) setSandboxPrompt('');

    try {
      const result = await runAgentPrompt({
        agent,
        prompt: promptToRun,
        history: chatHistory,
        walletAddress: publicKey?.toBase58() ?? null,
        receiptId,
        connection,
      });
      setChatHistory([
        ...nextHistory,
        {
          role: 'assistant',
          content: result.reply,
          meta: result.meta,
          latencyMs: result.latencyMs,
        },
      ]);
    } catch (e: any) {
      setSandboxError(e?.message ?? 'Failed to execute agent.');
    } finally {
      setSandboxRunning(false);
    }
  };

  const handleReportListing = async () => {
    if (!publicKey || reporting || !reportReason.trim()) return;
    setReporting(true);
    try {
      const tx = await buildReportListingTransaction(connection, publicKey, agent, reportReason.trim());
      const sig = await sendTransaction(tx, connection);
      await connection.confirmTransaction(sig, 'confirmed');
      if (agent.source !== 'anchor') {
        setLocalModerationStatus(agent.id, 'Flagged');
      }
      setAgent((prev) => (prev ? { ...prev, status: 'Flagged' } : prev));
      setShowReportModal(false);
      toast.success('Listing flagged for moderation review.');
    } catch (e: any) {
      toast.error('Failed to report listing: ' + (e?.message ?? ''));
    } finally {
      setReporting(false);
    }
  };

  const handleModerate = async (nextStatus: ListingStatusType) => {
    if (!publicKey || moderating) return;
    setModerating(true);
    try {
      const tx = await buildSetListingStatusTransaction(connection, publicKey, agent, nextStatus);
      const sig = await sendTransaction(tx, connection);
      await connection.confirmTransaction(sig, 'confirmed');
      if (agent.source !== 'anchor') {
        setLocalModerationStatus(agent.id, nextStatus);
      }
      setAgent((prev) => (prev ? { ...prev, status: nextStatus } : prev));
      toast.success(`Listing status updated to ${nextStatus}.`);
    } catch (e: any) {
      toast.error('Moderation failed: ' + (e?.message ?? ''));
    } finally {
      setModerating(false);
    }
  };

  const canModerate = isModeratorWallet(publicKey?.toBase58() ?? null, storeAuthority);
  const mcpJson = JSON.stringify(generateMcpManifest(agent), null, 2);
  const tuskJson = JSON.stringify(generateTuskManifest(agent), null, 2);
  const cliText = agent.installCommand || `npx -y @tusk-agents/${agent.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

  const shortAddr = agent.creator !== 'system'
    ? `${agent.creator.slice(0, 4)}...${agent.creator.slice(-4)}`
    : 'Verified Solana';

  const avgRating = agent.reviewCount > 0
    ? (agent.totalRating / agent.reviewCount).toFixed(1)
    : 'New';

  const handleSubmitReview = async () => {
    if (!receiptId || !publicKey || ratingSubmitting || !selectedScore) return;
    setRatingSubmitting(true);
    try {
      const tx = await buildRateAgentTransaction(
        connection,
        publicKey,
        agent,
        selectedScore,
        reviewComment,
      );
      const signature = await sendTransaction(tx, connection);
      await connection.confirmTransaction(signature, 'confirmed');
      if (agent.source !== 'anchor') {
        recordAgentRating(agent.id, selectedScore);
      }
      const newReview: AgentReview = {
        id: signature,
        agentId: agent.id,
        reviewer: publicKey.toBase58(),
        score: selectedScore,
        comment: reviewComment.trim(),
        txSignature: signature,
        timestampMs: Date.now(),
      };
      saveAgentReview(newReview);
      setReviews((prev) => [newReview, ...prev]);
      setAgent((prev) =>
        prev
          ? {
              ...prev,
              totalRating: prev.totalRating + selectedScore,
              reviewCount: prev.reviewCount + 1,
            }
          : prev,
      );
      setReviewComment('');
      setHasRated(true);
      toast.success('Review published to Solana!');
    } catch (e: any) {
      console.error('Failed to rate agent:', e);
      toast.error('Failed to rate agent: ' + (e?.message ?? 'Please try again.'));
    } finally {
      setRatingSubmitting(false);
    }
  };

  return (
    <div className="w-full py-8 fade-in">
      <button
        onClick={onBack}
        className="inline-flex items-center gap-2 mb-8 text-sm font-medium text-on-surface-variant hover:text-primary transition-colors"
      >
        <ArrowLeftIcon /> Back to Browse
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">

        {/* Main Content (Left) */}
        <div className="lg:col-span-2 space-y-8">

          {/* Header Card */}
          <div className="bg-white border border-border rounded-xl p-8 sm:p-10 shadow-sm relative overflow-hidden">
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-6 relative z-10">
              <img
                src={agent.imageUrl || `https://api.dicebear.com/7.x/identicon/svg?seed=${agent.id}&backgroundColor=7c3aed`}
                alt={agent.name}
                className="w-32 h-32 rounded-2xl border border-border bg-surface-container object-cover"
              />

              <div className="flex-1">
                <div className="flex flex-wrap items-center gap-3 mb-3">
                  <span className="px-2.5 py-0.5 rounded text-xs font-semibold bg-primary/10 text-primary">
                    {agent.category}
                  </span>
                  <span className="px-2.5 py-0.5 rounded text-xs font-semibold bg-surface-container border border-border text-on-surface-variant">
                    {getAgentDeliveryMode(agent)}
                  </span>
                  <div className="flex items-center gap-1 text-sm font-medium text-foreground bg-surface-container px-2.5 py-0.5 rounded border border-border">
                    <span className="text-primary"><StarIcon /></span>
                    <span>{avgRating}</span>
                    {agent.reviewCount > 0 && <span className="text-on-surface-variant">({agent.reviewCount})</span>}
                  </div>
                </div>

                <h1 className="text-3xl sm:text-4xl font-semibold text-foreground mb-3 tracking-tight flex items-center gap-3 flex-wrap">
                  {agent.name}
                  {isVerifiedPublisher(agent) && <BadgeCheckIcon className="text-primary w-6 h-6 flex-shrink-0" />}
                  {agent.status && agent.status !== 'Active' && (
                    <span className="text-xs font-semibold px-2.5 py-0.5 rounded bg-destructive/10 text-destructive border border-destructive/20">
                      {agent.status}
                    </span>
                  )}
                </h1>
                <p className="text-sm font-medium text-on-surface-variant mb-3">
                  Created by{' '}
                  <Link
                    to={`/creator/${encodeURIComponent(agent.creator)}`}
                    className="font-mono text-primary hover:underline"
                  >
                    {shortAddr}
                  </Link>
                </p>
                {agent.runtimes && agent.runtimes.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {agent.runtimes.map((runtime) => (
                      <span key={runtime} className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-surface-container border border-border text-foreground">
                        {runtime}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Description Card */}
          <div className="bg-white border border-border rounded-xl p-8 shadow-sm">
            <h2 className="text-xl font-semibold text-foreground mb-6">About this Agent</h2>
            <div className="prose prose-sm max-w-none">
              <p className="text-on-surface-variant leading-relaxed whitespace-pre-line text-base">
                {agent.description}
              </p>
            </div>
          </div>

          {/* Standardized One-Click Install, Manifest & Sandbox */}
          <div className="bg-white border border-border rounded-xl p-8 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h2 className="text-xl font-semibold text-foreground">One-Click Install & Manifest</h2>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'mcp', label: 'MCP Config' },
                    { id: 'cli', label: 'CLI' },
                    { id: 'manifest', label: 'tusk-agent.json' },
                    { id: 'sandbox', label: 'Live Agent Chat' },
                  ] as const
                ).map((tab) => (
                  <button
                    type="button"
                    key={tab.id}
                    onClick={() => setManifestTab(tab.id)}
                    className={`px-3 py-1 rounded-md text-xs font-semibold transition ${
                      manifestTab === tab.id
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-surface-container text-on-surface-variant hover:text-primary'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {manifestTab !== 'sandbox' ? (
              <div>
                <div className="flex justify-end mb-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyText(
                        manifestTab === 'mcp' ? mcpJson : manifestTab === 'cli' ? cliText : tuskJson,
                      )
                    }
                    className="text-xs font-semibold px-3 py-1 rounded-md bg-primary/10 text-primary hover:bg-primary/20 transition"
                  >
                    {copiedCmd ? 'Copied ✓' : 'Copy Snippet'}
                  </button>
                </div>
                <pre className="bg-surface-container border border-border rounded-lg p-4 text-xs sm:text-sm font-mono text-foreground overflow-x-auto">
                  {manifestTab === 'mcp' ? mcpJson : manifestTab === 'cli' ? cliText : tuskJson}
                </pre>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-on-surface-variant">
                  <span>
                    {agent.apiEndpoint
                      ? `Connected Endpoint: ${agent.apiEndpoint}`
                      : 'Running via Tusk Runner + Live Solana Devnet RPC'}
                  </span>
                  {agent.price && agent.price !== 'Free' && !receiptId && (
                    <span className="text-destructive font-semibold">
                      Paid agent — purchase required to execute
                    </span>
                  )}
                </div>

                {agent.samplePrompts && agent.samplePrompts.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {agent.samplePrompts.map((sp) => (
                      <button
                        type="button"
                        key={sp}
                        onClick={() => handleRunSandbox(sp)}
                        disabled={sandboxRunning}
                        className="text-xs px-2.5 py-1 rounded-full bg-primary/10 text-primary hover:bg-primary/20 transition text-left"
                      >
                        {sp}
                      </button>
                    ))}
                  </div>
                )}

                {chatHistory.length > 0 && (
                  <div className="space-y-3 max-h-72 overflow-y-auto bg-surface-container border border-border rounded-lg p-4">
                    {chatHistory.map((msg, idx) => (
                      <div
                        key={idx}
                        className={`p-3 rounded-lg text-sm ${
                          msg.role === 'user'
                            ? 'bg-primary text-primary-foreground ml-8'
                            : 'bg-white border border-border text-foreground mr-4'
                        }`}
                      >
                        <pre className="whitespace-pre-wrap font-sans text-xs sm:text-sm leading-relaxed">
                          {msg.content}
                        </pre>
                        {msg.meta && (
                          <div className="mt-2 text-[11px] text-on-surface-variant flex items-center justify-between">
                            <span>{msg.meta}</span>
                            {msg.latencyMs !== undefined && <span>{msg.latencyMs}ms</span>}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {sandboxError && (
                  <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs font-medium">
                    {sandboxError}
                  </div>
                )}

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={sandboxPrompt}
                    onChange={(e) => setSandboxPrompt(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleRunSandbox();
                      }
                    }}
                    placeholder="Ask this agent something..."
                    className="flex-1 bg-surface-container border border-border rounded-md px-3 py-2 text-sm text-foreground focus:outline-none focus:border-primary"
                  />
                  <button
                    type="button"
                    onClick={() => handleRunSandbox()}
                    disabled={sandboxRunning || !sandboxPrompt.trim()}
                    className="h-10 px-4 rounded-md bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 transition disabled:opacity-50"
                  >
                    {sandboxRunning ? 'Running...' : 'Run Agent'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Features */}
          <div className="bg-white border border-border rounded-xl p-8 shadow-sm">
            <h2 className="text-xl font-semibold text-foreground mb-6">Features & Capabilities</h2>
            <ul className="space-y-4">
              {featureList.map((feature, i) => (
                <li key={i} className="flex items-center gap-3 text-on-surface-variant font-medium text-sm">
                  <div className="w-2 h-2 rounded-full bg-primary flex-shrink-0" />
                  {feature}
                </li>
              ))}
            </ul>
          </div>

          {/* Version History */}
          {agent.versions && agent.versions.length > 0 && (
            <div className="bg-white border border-border rounded-xl p-8 shadow-sm">
              <h2 className="text-xl font-semibold text-foreground mb-6">Release History</h2>
              <div className="space-y-4">
                {agent.versions.map((v, idx) => (
                  <div key={`${v.version}-${idx}`} className="flex items-start justify-between gap-4 border-b border-border pb-3 last:border-0 last:pb-0">
                    <div>
                      <span className="font-mono text-sm font-semibold text-primary">v{v.version}</span>
                      <p className="text-sm text-on-surface-variant mt-1">{v.notes}</p>
                    </div>
                    <span className="text-xs text-on-surface-variant whitespace-nowrap">
                      {new Date(v.releasedAt).toLocaleDateString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Verified Reviews */}
          <div className="bg-white border border-border rounded-xl p-8 shadow-sm">
            <h2 className="text-xl font-semibold text-foreground mb-6">
              Verified Reviews ({reviews.length})
            </h2>
            {reviews.length === 0 ? (
              <p className="text-sm text-on-surface-variant">
                No written reviews yet. Claim or purchase this agent to leave the first verified review.
              </p>
            ) : (
              <div className="space-y-4">
                {reviews.map((rev) => (
                  <div key={rev.id} className="border-b border-border pb-4 last:border-0 last:pb-0">
                    <div className="flex items-center justify-between gap-3 mb-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-foreground">
                          {rev.reviewer.slice(0, 4)}...{rev.reviewer.slice(-4)}
                        </span>
                        <span className="text-xs font-semibold text-primary bg-primary/10 px-2 py-0.5 rounded">
                          {'★'.repeat(rev.score)} ({rev.score}/5)
                        </span>
                      </div>
                      <a
                        href={getSolscanTxUrl(rev.txSignature)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-primary hover:underline"
                      >
                        Solscan ↗
                      </a>
                    </div>
                    {rev.comment && (
                      <p className="text-sm text-on-surface-variant leading-relaxed">{rev.comment}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

        </div>

        {/* Sidebar (Right) */}
        <div className="lg:col-span-1 space-y-8">

          {/* Action Card */}
          <div className="bg-white border border-border rounded-xl p-6 shadow-sm sticky top-24">

            <div className="space-y-3">
              {!receiptId ? (
                <button
                  onClick={() => onInstall(agent)}
                  className="w-full h-12 rounded-md bg-primary text-primary-foreground font-semibold flex items-center justify-center gap-2 hover:opacity-90 transition text-sm"
                >
                  {agent.price && agent.price !== 'Free'
                    ? `Buy for ${agent.price} ${agent.paymentCurrency || 'SOL'}`
                    : (agent.fileDataUrl || agent.appInstallUrl ? 'Install Free Agent' : 'Claim Free Access')}
                </button>
              ) : (
                <button
                  onClick={() => onInstall(agent)}
                  className="w-full h-12 rounded-md bg-primary/10 text-primary border border-primary/25 font-semibold flex items-center justify-center gap-2 hover:bg-primary/15 transition text-sm"
                >
                  {agent.fileDataUrl || agent.appInstallUrl ? 'Download / Re-open Agent' : 'Access Verified ✓'}
                </button>
              )}
              <a
                href={agent.websiteUrl || '#'}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full h-12 rounded-md border border-primary/25 bg-primary/5 text-primary font-semibold flex items-center justify-center gap-2 hover:bg-primary hover:text-white transition text-sm"
              >
                <GlobeIcon /> Live Website
              </a>
              {agent.githubUrl && (
                <a
                  href={agent.githubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full h-12 rounded-md border border-border bg-white text-foreground font-semibold flex items-center justify-center gap-2 hover:border-primary/40 transition text-sm"
                >
                  GitHub Repository ↗
                </a>
              )}
            </div>

            <hr className="border-t border-border my-6" />

            <div className="space-y-4">
              <h3 className="text-sm font-semibold text-foreground mb-4 uppercase tracking-wider">Agent Stats</h3>
              <div className="flex justify-between items-center text-sm font-medium pb-3 border-b border-border">
                <span className="text-on-surface-variant">Network</span>
                <span className="text-primary font-semibold">Solana Devnet</span>
              </div>
              <div className="flex justify-between items-center text-sm font-medium pb-3 border-b border-border">
                <span className="text-on-surface-variant">Reviews</span>
                <span className="text-foreground">{agent.reviewCount}</span>
              </div>
              <div className="flex justify-between items-center text-sm font-medium pb-3 border-b border-border">
                <span className="text-on-surface-variant">Version</span>
                <span className="text-foreground">{agent.version || '1.0.0'}</span>
              </div>
              {agent.metadataUri && (
                <div className="flex justify-between items-center text-sm font-medium pb-3 border-b border-border">
                  <span className="text-on-surface-variant">Metadata</span>
                  {agent.metadataUri.startsWith('ipfs://') || agent.metadataUri.startsWith('http') ? (
                    <a
                      href={resolveUriToHttp(agent.metadataUri)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary hover:underline truncate max-w-[160px]"
                    >
                      {agent.metadataUri}
                    </a>
                  ) : (
                    <span className="font-mono text-xs text-foreground truncate max-w-[160px]">
                      {agent.metadataUri}
                    </span>
                  )}
                </div>
              )}
              <div className="flex justify-between items-center text-sm font-medium">
                <span className="text-on-surface-variant">Publisher</span>
                <span className="text-foreground font-semibold">
                  {isVerifiedPublisher(agent) ? 'Verified ✓' : 'Community'}
                </span>
              </div>
            </div>

            {publicKey && (
              <div className="mt-6 pt-4 border-t border-border flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => setShowReportModal(true)}
                  disabled={reporting}
                  className="w-full h-9 rounded-md border border-border text-xs font-semibold text-on-surface-variant hover:border-destructive/40 hover:text-destructive transition"
                >
                  {reporting ? 'Reporting...' : 'Flag / Report Listing'}
                </button>
                {canModerate && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleModerate('Active')}
                      disabled={moderating}
                      className="flex-1 h-9 rounded-md bg-primary/10 text-primary text-xs font-semibold hover:bg-primary/20 transition"
                    >
                      Restore Active
                    </button>
                    <button
                      type="button"
                      onClick={() => handleModerate('Delisted')}
                      disabled={moderating}
                      className="flex-1 h-9 rounded-md bg-destructive/10 text-destructive text-xs font-semibold hover:bg-destructive/20 transition"
                    >
                      Delist
                    </button>
                  </div>
                )}
              </div>
            )}

          </div>

          {/* Rating Card (Only for buyers) */}
          {receiptId && (
            <div className="bg-primary/5 border border-primary/20 rounded-xl p-6 shadow-sm sticky top-[450px]">
              <h2 className="text-lg font-semibold text-foreground mb-1">Leave a Review</h2>
              <p className="text-sm font-medium text-on-surface-variant mb-6">How was your experience?</p>

              {hasRated ? (
                <div className="bg-primary/10 text-primary p-3 rounded-lg text-center text-sm font-semibold">
                  Thanks! Your review is on Solana.
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex gap-1 items-center justify-center">
                    {[1, 2, 3, 4, 5].map((score) => (
                      <button
                        type="button"
                        key={score}
                        disabled={ratingSubmitting}
                        onMouseEnter={() => setRatingHover(score)}
                        onMouseLeave={() => setRatingHover(0)}
                        onClick={() => setSelectedScore(score)}
                        className="p-1.5 transition-transform hover:-translate-y-1 disabled:opacity-50"
                      >
                        <svg
                          xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24"
                          fill={((ratingHover || selectedScore) >= score) ? 'currentColor' : 'none'}
                          stroke="currentColor"
                          strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
                          className="text-primary"
                        >
                          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
                        </svg>
                      </button>
                    ))}
                  </div>
                  <textarea
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder="Share a quick review (optional, anchored via Solana Memo)..."
                    rows={3}
                    maxLength={280}
                    className="w-full bg-white border border-border rounded-md px-3 py-2 text-sm text-foreground focus:outline-none focus:border-primary resize-none"
                  />
                  <button
                    type="button"
                    onClick={handleSubmitReview}
                    disabled={ratingSubmitting}
                    className="w-full h-10 rounded-md bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition disabled:opacity-50"
                  >
                    {ratingSubmitting ? 'Submitting to Solana...' : `Submit ${selectedScore}-Star Review`}
                  </button>
                </div>
              )}
              {ratingSubmitting && <p className="text-center text-primary text-sm font-medium mt-4 animate-pulse">Submitting...</p>}
            </div>
          )}

        </div>

      </div>

      {showReportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-white/80 backdrop-blur-sm" onClick={() => setShowReportModal(false)} />
          <div className="relative bg-white border border-border rounded-xl p-6 max-w-md w-full shadow-lg">
            <h3 className="text-lg font-semibold text-foreground mb-2">Flag Listing</h3>
            <p className="text-xs text-on-surface-variant mb-4">
              Describe why this listing should be reviewed (max 128 characters).
            </p>
            <textarea
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              maxLength={128}
              rows={3}
              className="w-full bg-surface-container border border-border rounded-md p-3 text-sm text-foreground focus:outline-none focus:border-primary resize-none mb-4"
            />
            <div className="flex gap-3 justify-end">
              <button
                type="button"
                onClick={() => setShowReportModal(false)}
                className="h-9 px-4 rounded-md border border-border text-xs font-semibold text-foreground"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleReportListing}
                disabled={reporting || !reportReason.trim()}
                className="h-9 px-4 rounded-md bg-destructive text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50"
              >
                {reporting ? 'Submitting...' : 'Submit Report'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
