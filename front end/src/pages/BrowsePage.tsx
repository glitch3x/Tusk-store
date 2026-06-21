import { useState, useEffect } from 'react';
import { fetchListedAgents, OnChainAgent } from '../lib/contract';
import { BadgeCheckIcon } from '../App';

// ── Icons ────────────────────────────────────────────────────────────────────
const SearchIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>
  </svg>
);
const StarIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
  </svg>
);
const GridIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/>
    <rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>
  </svg>
);
const ListViewIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <line x1="8" x2="21" y1="6" y2="6"/><line x1="8" x2="21" y1="12" y2="12"/>
    <line x1="8" x2="21" y1="18" y2="18"/><line x1="3" x2="3.01" y1="6" y2="6"/>
    <line x1="3" x2="3.01" y1="12" y2="12"/><line x1="3" x2="3.01" y1="18" y2="18"/>
  </svg>
);
const GlobeIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/>
    <path d="M2 12h20"/>
  </svg>
);

// ── Mock fallback data (shown while loading / if no on-chain agents yet) ─────
const MOCK_AGENTS: OnChainAgent[] = [
  { id: 'm1', name: 'SUI Agents', description: 'Premier AI agent launchpad on Sui. Create, customize, and tokenize AI agents with zero-code infrastructure.', imageUrl: 'https://api.dicebear.com/7.x/identicon/svg?seed=suiagents&backgroundColor=3b82f6', blobId: '', category: 'Development', creator: '0x0', txDigest: '', timestampMs: 0, totalRating: 245, reviewCount: 50, price: 'Free', websiteUrl: 'https://suia.io' },
  { id: 'm2', name: 'WaterX AI', description: 'An AI-native trading engine built on Sui for automated DeFi market making and advanced arbitrage strategies.', imageUrl: 'https://api.dicebear.com/7.x/identicon/svg?seed=waterx&backgroundColor=06b6d4', blobId: '', category: 'Finance', creator: '0x0', txDigest: '', timestampMs: 0, totalRating: 576, reviewCount: 120, price: 'Free', websiteUrl: 'https://waterx.app' },
  { id: 'm3', name: 'Swarm Network', description: 'Decentralized AI swarm intelligence designed for data verification, market monitoring, and intelligence gathering.', imageUrl: 'https://api.dicebear.com/7.x/identicon/svg?seed=swarm&backgroundColor=f59e0b', blobId: '', category: 'Data', creator: '0x0', txDigest: '', timestampMs: 0, totalRating: 920, reviewCount: 200, price: 'Free', websiteUrl: 'https://swarmnetwork.ai' },
  { id: 'm4', name: 'Sentient AI', description: 'Advanced AI-driven chatbots and personal assistants optimizing scalability and on-chain interactions on the Sui network.', imageUrl: 'https://api.dicebear.com/7.x/identicon/svg?seed=sentient&backgroundColor=ef4444', blobId: '', category: 'Support', creator: '0x0', txDigest: '', timestampMs: 0, totalRating: 392, reviewCount: 80, price: 'Free', websiteUrl: 'https://sentient.ai' },
];

const CATEGORIES = ['All', 'Analytics', 'Development', 'Finance', 'Creative', 'Security', 'Research', 'Marketing', 'Support', 'Data', 'Health', 'Education'];

export default function BrowsePage({ 
  onInstall, 
  onViewDetails 
}: { 
  onInstall: (a: OnChainAgent) => void;
  onViewDetails?: (a: OnChainAgent) => void;
}) {
  const [agents, setAgents] = useState<OnChainAgent[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [sortBy, setSortBy] = useState<'Newest' | 'Highest Rated'>('Newest');
  const [isGrid, setIsGrid] = useState(true);

  useEffect(() => {
    setLoading(true);
    fetchListedAgents()
      .then((data) => {
        setAgents(data.length > 0 ? data : MOCK_AGENTS as any);
      })
      .catch(() => setAgents(MOCK_AGENTS as any))
      .finally(() => setLoading(false));
  }, []);

  const filtered = agents.filter((a) => {
    const matchesCat = category === 'All' || a.category === category;
    const q = search.toLowerCase();
    const matchesSearch = a.name.toLowerCase().includes(q) ||
      a.description.toLowerCase().includes(q) ||
      a.category.toLowerCase().includes(q);
    return matchesCat && matchesSearch;
  }).sort((a, b) => {
    if (sortBy === 'Highest Rated') {
      const ratingA = a.reviewCount > 0 ? a.totalRating / a.reviewCount : 0;
      const ratingB = b.reviewCount > 0 ? b.totalRating / b.reviewCount : 0;
      return ratingB - ratingA;
    } else {
      return b.timestampMs - a.timestampMs;
    }
  });

  return (
    <div className="relative z-10 w-full py-8">
      {/* Page Header */}
      <div className="mb-10 text-center">
        <h2 className="text-4xl sm:text-5xl font-semibold text-foreground mb-4 tracking-tight">
          Browse Agents
        </h2>
        <p className="text-on-surface-variant text-lg">Discover and install AI agents listed on Sui Network.</p>
      </div>

      {/* Search + Controls */}
      <div className="flex flex-col sm:flex-row gap-4 mb-8">
        <div className="bg-card border border-border rounded-lg px-4 py-3 flex items-center gap-3 flex-1 shadow-sm focus-within:border-primary transition-colors">
          <SearchIcon />
          <input
            type="text"
            placeholder="Search agents, categories, developers..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex-1 bg-transparent outline-none text-sm text-foreground placeholder-on-surface-variant"
          />
        </div>
        <div className="flex items-center gap-3">
          <select 
            value={sortBy} 
            onChange={(e) => setSortBy(e.target.value as any)}
            className="px-4 py-3 border border-border rounded-lg bg-card text-foreground text-sm outline-none shadow-sm cursor-pointer hover:border-primary/40 transition-colors appearance-none"
          >
            <option>Newest</option>
            <option>Highest Rated</option>
          </select>
          <button
            onClick={() => setIsGrid(true)}
            className={`p-3 rounded-lg border transition-colors shadow-sm ${isGrid ? 'bg-primary border-primary text-primary-foreground' : 'bg-card border-border text-on-surface-variant hover:border-primary/40'}`}
          >
            <GridIcon />
          </button>
          <button
            onClick={() => setIsGrid(false)}
            className={`p-3 rounded-lg border transition-colors shadow-sm ${!isGrid ? 'bg-primary border-primary text-primary-foreground' : 'bg-card border-border text-on-surface-variant hover:border-primary/40'}`}
          >
            <ListViewIcon />
          </button>
        </div>
      </div>

      {/* Category Pills */}
      <div className="flex gap-2 overflow-x-auto pb-4 mb-8 scrollbar-hide snap-x">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            onClick={() => setCategory(cat)}
            className={`snap-start whitespace-nowrap px-4 py-2 rounded-full border text-sm font-medium transition-colors ${category === cat ? 'bg-primary border-primary text-primary-foreground' : 'bg-card border-border text-on-surface-variant hover:border-primary/40'}`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Count */}
      <div className="flex items-center justify-between mb-8">
        <span className="text-on-surface-variant font-medium text-sm">
          {loading ? 'Loading agents...' : `${filtered.length} agent${filtered.length !== 1 ? 's' : ''} found`}
        </span>
        {!loading && agents === MOCK_AGENTS as any && (
          <span className="text-xs font-semibold text-primary bg-primary/10 px-3 py-1 rounded-md">
            Showing Sample Agents — Be the first to list on-chain!
          </span>
        )}
      </div>

      {/* Loading Skeleton */}
      {loading && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="bg-card border border-border rounded-xl p-6 shadow-sm animate-pulse">
              <div className="flex gap-4 mb-4">
                <div className="w-14 h-14 rounded-lg bg-surface-container" />
                <div className="flex-1 space-y-3 pt-1">
                  <div className="h-4 bg-surface-container rounded w-3/4" />
                  <div className="h-3 bg-surface-container rounded w-1/2" />
                </div>
              </div>
              <div className="space-y-3">
                <div className="h-3 bg-surface-container rounded" />
                <div className="h-3 bg-surface-container rounded w-4/5" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Grid View */}
      {!loading && isGrid && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {filtered.map((agent, i) => (
            <AgentCard key={agent.id} agent={agent} index={i} onInstall={onInstall} onViewDetails={onViewDetails} />
          ))}
        </div>
      )}

      {/* List View */}
      {!loading && !isGrid && (
        <div className="space-y-4">
          {filtered.map((agent) => (
            <AgentListRow key={agent.id} agent={agent} onInstall={onInstall} onViewDetails={onViewDetails} />
          ))}
        </div>
      )}

      {/* Empty state */}
      {!loading && filtered.length === 0 && (
        <div className="text-center py-20 border border-border bg-card rounded-xl shadow-sm mt-8">
          <div className="text-4xl mb-4">🤖</div>
          <h3 className="text-xl font-semibold text-foreground mb-2">No agents found</h3>
          <p className="text-on-surface-variant">Try a different search or category.</p>
        </div>
      )}
    </div>
  );
}

// ── Agent Card (Grid) ────────────────────────────────────────────────────────
export function AgentCard({ 
  agent, index, onInstall, onEdit, onViewDetails 
}: { 
  agent: OnChainAgent; index: number; onInstall: (a: OnChainAgent) => void; onEdit?: (a: OnChainAgent) => void; onViewDetails?: (a: OnChainAgent) => void; 
}) {
  const shortAddr = agent.creator !== '0x0'
    ? `${agent.creator.slice(0, 6)}...${agent.creator.slice(-4)}`
    : 'Sample Agent';

  return (
    <div
      onClick={() => onViewDetails && onViewDetails(agent)}
      className="bg-card border border-border rounded-xl p-6 shadow-sm hover:shadow-md transition-shadow flex flex-col cursor-pointer"
    >
      <div className="flex items-start gap-4 mb-4">
        <img
          src={agent.imageUrl || `https://api.dicebear.com/7.x/identicon/svg?seed=${agent.id}&backgroundColor=3b82f6`}
          alt={agent.name}
          className="w-14 h-14 rounded-lg object-cover border border-border bg-surface-container"
        />
        <div className="flex-1 min-w-0">
          <h4 className="font-semibold text-foreground truncate text-base flex items-center gap-1">
            {agent.name}
            {(agent.id === 'm1' || agent.id === 'm2' || agent.id === 'm3') && <BadgeCheckIcon className="text-primary w-4 h-4 flex-shrink-0" />}
          </h4>
          <p className="text-xs text-on-surface-variant mb-2 truncate">{shortAddr}</p>
          <span className="text-[10px] font-semibold uppercase text-primary bg-primary/10 px-2 py-0.5 rounded">
            {agent.category}
          </span>
        </div>
      </div>

      <p className="text-sm text-on-surface-variant mb-6 line-clamp-2 leading-relaxed">{agent.description}</p>

      <div className="flex items-center justify-between mt-auto mb-5 bg-surface-container rounded-md px-3 py-2 border border-border">
        <div className="flex items-center gap-1 font-semibold">
          <StarIcon />
          <span className="text-sm text-foreground">
            {agent.reviewCount > 0 ? (agent.totalRating / agent.reviewCount).toFixed(1) : '4.8'}
          </span>
        </div>
      </div>

      <div className="flex flex-col gap-2 w-full">
        {onEdit ? (
          <button
            onClick={(e) => { e.stopPropagation(); onEdit(agent); }}
            className="w-full h-10 rounded-md bg-primary text-primary-foreground font-semibold flex items-center justify-center gap-2 hover:opacity-90 transition text-sm"
          >
            Edit
          </button>
        ) : (
          <a
            href={(agent as any).websiteUrl || '#'}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="w-full h-10 rounded-md border border-border bg-card text-foreground font-semibold flex items-center justify-center gap-2 hover:border-primary/40 transition text-sm"
          >
            <GlobeIcon /> Live Website
          </a>
        )}
      </div>
    </div>
  );
}

// ── Agent List Row ───────────────────────────────────────────────────────────
function AgentListRow({ 
  agent, onInstall, onViewDetails 
}: { 
  agent: OnChainAgent; onInstall: (a: OnChainAgent) => void; onViewDetails?: (a: OnChainAgent) => void;
}) {
  const shortAddr = agent.creator !== '0x0'
    ? `${agent.creator.slice(0, 6)}...${agent.creator.slice(-4)}`
    : 'Sample Agent';

  return (
    <div 
      onClick={() => onViewDetails && onViewDetails(agent)}
      className="bg-card border border-border rounded-xl p-5 flex flex-col sm:flex-row items-start sm:items-center gap-5 shadow-sm hover:shadow-md transition-shadow cursor-pointer"
    >
      <img
        src={agent.imageUrl || `https://api.dicebear.com/7.x/identicon/svg?seed=${agent.id}&backgroundColor=3b82f6`}
        alt={agent.name}
        className="w-16 h-16 rounded-lg object-cover border border-border bg-surface-container flex-shrink-0"
      />
      <div className="flex-1 min-w-0 w-full">
        <div className="flex flex-wrap items-center gap-3 mb-1">
          <h4 className="font-semibold text-foreground text-lg flex items-center gap-1">
            {agent.name}
            {(agent.id === 'm1' || agent.id === 'm2' || agent.id === 'm3') && <BadgeCheckIcon className="text-primary w-4 h-4 flex-shrink-0" />}
          </h4>
          <span className="text-[10px] font-semibold uppercase text-primary bg-primary/10 px-2 py-0.5 rounded">
            {agent.category}
          </span>
        </div>
        <p className="text-xs text-on-surface-variant mb-2">{shortAddr}</p>
        <p className="text-sm text-on-surface-variant line-clamp-1">{agent.description}</p>
      </div>
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-shrink-0 w-full sm:w-auto mt-3 sm:mt-0">
        <a
          href={(agent as any).websiteUrl || '#'}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="h-10 px-4 rounded-md border border-border bg-card text-foreground font-semibold flex items-center justify-center gap-2 hover:border-primary/40 transition text-sm"
        >
          <GlobeIcon /> Live Website
        </a>
      </div>
    </div>
  );
}
