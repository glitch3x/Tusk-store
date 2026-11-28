import { useEffect, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import {
  CreatorPayoutRecord,
  OnChainAgent,
  fetchCreatorPayouts,
  fetchListedAgents,
  getSolscanTxUrl,
} from '../lib/contract';
import { AgentCard } from './BrowsePage';
import EditAgentModal from '../components/EditAgentModal';

interface DashboardPageProps {
  onInstall: (agent: any) => void;
  onListNew: () => void;
  onViewDetails?: (agent: OnChainAgent) => void;
  myReceipts?: Record<string, string>;
}

export default function DashboardPage({ onInstall, onListNew, onViewDetails, myReceipts = {} }: DashboardPageProps) {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const walletAddress = publicKey?.toBase58() ?? null;

  const [agents, setAgents] = useState<OnChainAgent[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedEditAgent, setSelectedEditAgent] = useState<OnChainAgent | null>(null);

  const load = async () => {
    try {
      const fetched = await fetchListedAgents(connection);
      setAgents(fetched);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [connection]);

  const myListedAgents = agents.filter((a) => a.creator === walletAddress);
  const myPurchasedAgents = agents.filter((a) => myReceipts[a.id]);
  const payouts: CreatorPayoutRecord[] = walletAddress ? fetchCreatorPayouts(walletAddress) : [];
  const totalSolEarned = payouts
    .filter((p) => p.currency === 'SOL')
    .reduce((sum, p) => sum + p.creatorAmount, 0);
  const totalUsdcEarned = payouts
    .filter((p) => p.currency === 'USDC')
    .reduce((sum, p) => sum + p.creatorAmount, 0);
  const totalCreatorReviews = myListedAgents.reduce((sum, a) => sum + a.reviewCount, 0);
  const totalCreatorRatingPoints = myListedAgents.reduce((sum, a) => sum + a.totalRating, 0);
  const avgCreatorRating =
    totalCreatorReviews > 0 ? (totalCreatorRatingPoints / totalCreatorReviews).toFixed(1) : 'New';

  if (!walletAddress) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-24 text-center">
        <h2 className="text-3xl font-semibold text-foreground mb-4">Dashboard</h2>
        <p className="text-on-surface-variant mb-8">Connect your Solana wallet to view your dashboard.</p>
      </div>
    );
  }

  return (
    <div className="w-full py-8">
      <div className="mb-10 border-b border-border pb-6">
        <h1 className="text-4xl font-semibold text-foreground mb-2">My Dashboard</h1>
        <p className="text-on-surface-variant">
          Manage your listed Solana AI agents and library.
        </p>
      </div>

      <div className="space-y-12">
        {/* Analytics Overview */}
        <section>
          <h2 className="text-2xl font-semibold text-foreground mb-6">Analytics & Earnings</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="bg-white border border-border rounded-xl p-6 shadow-sm flex flex-col justify-center items-center">
              <div className="text-3xl font-bold text-primary mb-1">{myListedAgents.length}</div>
              <div className="text-sm font-medium text-on-surface-variant">Listed Agents</div>
            </div>
            <div className="bg-white border border-border rounded-xl p-6 shadow-sm flex flex-col justify-center items-center">
              <div className="text-3xl font-bold text-primary mb-1">{totalSolEarned.toFixed(3)} SOL</div>
              <div className="text-sm font-medium text-on-surface-variant">SOL Payouts</div>
            </div>
            <div className="bg-white border border-border rounded-xl p-6 shadow-sm flex flex-col justify-center items-center">
              <div className="text-3xl font-bold text-primary mb-1">${totalUsdcEarned.toFixed(2)}</div>
              <div className="text-sm font-medium text-on-surface-variant">USDC Payouts</div>
            </div>
            <div className="bg-white border border-border rounded-xl p-6 shadow-sm flex flex-col justify-center items-center">
              <div className="text-3xl font-bold text-primary mb-1">{avgCreatorRating}</div>
              <div className="text-sm font-medium text-on-surface-variant">Avg Rating ({totalCreatorReviews})</div>
            </div>
          </div>

          {payouts.length > 0 && (
            <div className="mt-6 bg-white border border-border rounded-xl p-6 shadow-sm">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-on-surface-variant mb-4">
                Recent Creator Payouts
              </h3>
              <div className="space-y-3">
                {payouts.slice(0, 5).map((p) => (
                  <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 text-sm border-b border-border pb-2 last:border-0 last:pb-0">
                    <div>
                      <span className="font-semibold text-foreground">{p.agentName}</span>
                      <span className="text-xs text-on-surface-variant ml-2">
                        from {p.buyer.slice(0, 4)}...{p.buyer.slice(-4)}
                      </span>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="font-semibold text-primary">
                        +{p.creatorAmount} {p.currency}
                      </span>
                      <a
                        href={getSolscanTxUrl(p.txSignature)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-primary hover:underline"
                      >
                        Solscan ↗
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* My Listed Agents */}
        <section>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <h2 className="text-2xl font-semibold text-foreground">My Listed Agents</h2>
            <button
              onClick={onListNew}
              className="h-10 px-5 rounded-md bg-primary text-primary-foreground font-semibold hover:opacity-90 transition text-sm"
            >
              + List New Agent
            </button>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="bg-white border border-border rounded-xl p-6 shadow-sm animate-pulse">
                  <div className="w-14 h-14 bg-surface-container rounded-lg mb-4" />
                  <div className="h-4 bg-surface-container rounded w-3/4 mb-3" />
                  <div className="h-3 bg-surface-container rounded w-1/2" />
                </div>
              ))}
            </div>
          ) : myListedAgents.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
              {myListedAgents.map((agent, i) => (
                <AgentCard
                  key={agent.id}
                  agent={agent}
                  index={i}
                  onInstall={onInstall}
                  onEdit={(a) => setSelectedEditAgent(a)}
                  onViewDetails={onViewDetails}
                />
              ))}
            </div>
          ) : (
            <div className="bg-white border border-border rounded-xl p-10 text-center shadow-sm">
              <p className="text-foreground font-medium mb-6">You haven't listed any Solana agents yet.</p>
              <button
                onClick={onListNew}
                className="h-12 px-6 rounded-md bg-primary text-primary-foreground font-semibold hover:opacity-90 transition"
              >
                List Your First Agent
              </button>
            </div>
          )}
        </section>

        {/* My Purchased Agents */}
        {myPurchasedAgents.length > 0 && (
          <section>
            <h2 className="text-2xl font-semibold text-foreground mb-6">My Library</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
              {myPurchasedAgents.map((agent, i) => (
                <AgentCard
                  key={agent.id}
                  agent={agent}
                  index={i}
                  isOwned={true}
                  onInstall={onInstall}
                  onViewDetails={onViewDetails}
                />
              ))}
            </div>
          </section>
        )}
      </div>

      {selectedEditAgent && (
        <EditAgentModal
          agent={selectedEditAgent}
          onClose={() => setSelectedEditAgent(null)}
          onSuccess={() => {
            setSelectedEditAgent(null);
            load();
          }}
        />
      )}
    </div>
  );
}
