import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useConnection } from '@solana/wallet-adapter-react';
import { OnChainAgent, fetchListedAgents } from '../lib/contract';
import { AgentCard } from './BrowsePage';

export default function CreatorPage({
  onInstall,
  onViewDetails,
  onBack,
  myReceipts = {},
}: {
  onInstall: (a: OnChainAgent) => void;
  onViewDetails: (a: OnChainAgent) => void;
  onBack: () => void;
  myReceipts?: Record<string, string>;
}) {
  const { wallet } = useParams<{ wallet: string }>();
  const { connection } = useConnection();
  const [agents, setAgents] = useState<OnChainAgent[]>([]);
  const [loading, setLoading] = useState(true);

  const creatorWallet = wallet ? decodeURIComponent(wallet) : '';

  useEffect(() => {
    setLoading(true);
    fetchListedAgents(connection)
      .then((all) =>
        setAgents(
          all.filter((a) => a.creator === creatorWallet && a.status !== 'Delisted'),
        ),
      )
      .finally(() => setLoading(false));
  }, [connection, creatorWallet]);

  const totalReviews = agents.reduce((sum, a) => sum + a.reviewCount, 0);
  const totalScore = agents.reduce((sum, a) => sum + a.totalRating, 0);
  const avgRating = totalReviews > 0 ? (totalScore / totalReviews).toFixed(1) : 'New';

  return (
    <div className="w-full py-8">
      <button
        onClick={onBack}
        className="inline-flex items-center gap-2 mb-8 text-sm font-medium text-on-surface-variant hover:text-primary transition-colors"
      >
        ← Back to Browse
      </button>

      <div className="bg-white border border-border rounded-xl p-8 shadow-sm mb-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-primary bg-primary/10 px-2.5 py-1 rounded">
            Creator Profile
          </span>
          <h1 className="text-2xl sm:text-3xl font-semibold text-foreground mt-3 font-mono break-all">
            {creatorWallet === 'system'
              ? 'Verified Solana Ecosystem'
              : creatorWallet}
          </h1>
        </div>
        <div className="flex gap-6">
          <div className="text-center">
            <div className="text-2xl font-bold text-primary">{agents.length}</div>
            <div className="text-xs text-on-surface-variant font-medium">Agents</div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-primary">{avgRating}</div>
            <div className="text-xs text-on-surface-variant font-medium">Avg Rating</div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-primary">{totalReviews}</div>
            <div className="text-xs text-on-surface-variant font-medium">Reviews</div>
          </div>
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-on-surface-variant">Loading creator agents...</p>
      ) : agents.length === 0 ? (
        <div className="bg-white border border-border rounded-xl p-10 text-center">
          <p className="text-on-surface-variant">No active agents found for this creator.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {agents.map((agent, i) => (
            <AgentCard
              key={agent.id}
              agent={agent}
              index={i}
              isOwned={Boolean(myReceipts[agent.id])}
              onInstall={onInstall}
              onViewDetails={onViewDetails}
            />
          ))}
        </div>
      )}
    </div>
  );
}
