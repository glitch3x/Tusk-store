import { useEffect, useState } from 'react';
import { useCurrentAccount } from '@mysten/dapp-kit';
import { OnChainAgent, fetchListedAgents } from '../lib/contract';
import { AgentCard } from './BrowsePage';
import EditAgentModal from '../components/EditAgentModal';

interface DashboardPageProps {
  onInstall: (agent: any) => void;
  setPage: (page: any) => void;
  myReceipts?: Record<string, string>;
}

export default function DashboardPage({ onInstall, setPage, myReceipts = {} }: DashboardPageProps) {
  const account = useCurrentAccount();
  const [agents, setAgents] = useState<OnChainAgent[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedEditAgent, setSelectedEditAgent] = useState<OnChainAgent | null>(null);

  const load = async () => {
    try {
      const fetched = await fetchListedAgents();
      setAgents(fetched);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const myListedAgents = agents.filter((a) => a.creator === account?.address);
  const myPurchasedAgents = agents.filter((a) => myReceipts[a.id]);

  if (!account) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-24 text-center">
        <h2 className="text-3xl font-semibold text-foreground mb-4">Dashboard</h2>
        <p className="text-on-surface-variant mb-8">Connect your wallet to view your dashboard.</p>
      </div>
    );
  }

  return (
    <div className="w-full py-8">
      <div className="mb-10 border-b border-border pb-6">
        <h1 className="text-4xl font-semibold text-foreground mb-2">My Dashboard</h1>
        <p className="text-on-surface-variant">
          Manage your listed AI agents and library.
        </p>
      </div>

      <div className="space-y-12">
        {/* Analytics Overview (Mock) */}
        <section>
          <h2 className="text-2xl font-semibold text-foreground mb-6">Analytics Overview</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
            <div className="bg-card border border-border rounded-xl p-6 shadow-sm flex flex-col justify-center items-center">
              <div className="text-3xl font-bold text-foreground mb-1">1,420</div>
              <div className="text-sm font-medium text-on-surface-variant">Total Views</div>
            </div>
            <div className="bg-card border border-border rounded-xl p-6 shadow-sm flex flex-col justify-center items-center">
              <div className="text-3xl font-bold text-foreground mb-1">350</div>
              <div className="text-sm font-medium text-on-surface-variant">Website Clicks</div>
            </div>
            <div className="bg-card border border-border rounded-xl p-6 shadow-sm flex flex-col justify-center items-center">
              <div className="text-3xl font-bold text-foreground mb-1">4.9</div>
              <div className="text-sm font-medium text-on-surface-variant">Avg Rating</div>
            </div>
          </div>
        </section>

        {/* My Listed Agents */}
        <section>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <h2 className="text-2xl font-semibold text-foreground">My Listed Agents</h2>
            <button
              onClick={() => setPage('list')}
              className="h-10 px-5 rounded-md bg-primary text-primary-foreground font-semibold hover:opacity-90 transition text-sm"
            >
              + List New Agent
            </button>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="bg-card border border-border rounded-xl p-6 shadow-sm animate-pulse">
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
                />
              ))}
            </div>
          ) : (
            <div className="bg-card border border-border rounded-xl p-10 text-center shadow-sm">
              <p className="text-foreground font-medium mb-6">You haven't listed any agents yet.</p>
              <button
                onClick={() => setPage('list')}
                className="h-12 px-6 rounded-md bg-primary text-primary-foreground font-semibold hover:opacity-90 transition"
              >
                List Your First Agent
              </button>
            </div>
          )}
        </section>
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
