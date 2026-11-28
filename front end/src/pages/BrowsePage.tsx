import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useConnection } from '@solana/wallet-adapter-react';
import {
  AgentDeliveryMode,
  fetchListedAgents,
  getAgentDeliveryMode,
  isVerifiedPublisher,
  OnChainAgent,
  SAMPLE_AGENTS,
} from '../lib/contract';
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

const CATEGORIES = ['All', 'Analytics', 'Development', 'Finance', 'Creative', 'Security', 'Research', 'Marketing', 'Support', 'Data', 'Health', 'Education'];

export default function BrowsePage({
  initialSearch = '',
  onInstall,
  onViewDetails,
  myReceipts = {},
}: {
  initialSearch?: string;
  onInstall: (a: OnChainAgent) => void;
  onViewDetails?: (a: OnChainAgent) => void;
  myReceipts?: Record<string, string>;
}) {
  const { connection } = useConnection();
  const [searchParams, setSearchParams] = useSearchParams();
  const [agents, setAgents] = useState<OnChainAgent[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(searchParams.get('q') ?? initialSearch);
  const [category, setCategory] = useState(searchParams.get('category') || 'All');
  const [priceFilter, setPriceFilter] = useState<'All' | 'Free' | 'Paid'>(
    (searchParams.get('price') as 'All' | 'Free' | 'Paid') || 'All',
  );
  const [modeFilter, setModeFilter] = useState<'All' | AgentDeliveryMode>(
    (searchParams.get('mode') as 'All' | AgentDeliveryMode) || 'All',
  );
  const [sortBy, setSortBy] = useState<'Newest' | 'Highest Rated' | 'Most Reviewed'>('Newest');
  const [isGrid, setIsGrid] = useState(true);

  useEffect(() => {
    const paramQ = searchParams.get('q');
    if (paramQ !== null && paramQ !== search) {
      setSearch(paramQ);
    }
  }, [searchParams]);

  const syncUrl = (
    nextSearch: string,
    nextCategory: string,
    nextPrice: 'All' | 'Free' | 'Paid',
    nextMode: 'All' | AgentDeliveryMode,
  ) => {
    const next = new URLSearchParams();
    if (nextSearch.trim()) next.set('q', nextSearch.trim());
    if (nextCategory !== 'All') next.set('category', nextCategory);
    if (nextPrice !== 'All') next.set('price', nextPrice);
    if (nextMode !== 'All') next.set('mode', nextMode);
    setSearchParams(next, { replace: true });
  };

  useEffect(() => {
    setLoading(true);
    fetchListedAgents(connection)
      .then((data) => {
        setAgents(data.length > 0 ? data : SAMPLE_AGENTS);
      })
      .catch(() => setAgents(SAMPLE_AGENTS))
      .finally(() => setLoading(false));
  }, [connection]);

  const filtered = agents
    .filter((a) => {
      if (a.status === 'Delisted') return false;
      const matchesCat = category === 'All' || a.category === category;
      const isFree = !a.price || a.price === 'Free' || parseFloat(a.price) === 0;
      const matchesPrice =
        priceFilter === 'All' ||
        (priceFilter === 'Free' && isFree) ||
        (priceFilter === 'Paid' && !isFree);
      const matchesMode =
        modeFilter === 'All' || getAgentDeliveryMode(a) === modeFilter;
      const q = search.toLowerCase();
      const matchesSearch =
        a.name.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q);
      return matchesCat && matchesPrice && matchesMode && matchesSearch;
    })
    .sort((a, b) => {
      if (sortBy === 'Highest Rated') {
        const ratingA = a.reviewCount > 0 ? a.totalRating / a.reviewCount : 0;
        const ratingB = b.reviewCount > 0 ? b.totalRating / b.reviewCount : 0;
        return ratingB - ratingA;
      }
      if (sortBy === 'Most Reviewed') {
        return b.reviewCount - a.reviewCount;
      }
      return b.timestampMs - a.timestampMs;
    });

  return (
    <div className="relative z-10 w-full py-8">
      {/* Page Header */}
      <div className="mb-10 text-center">
        <h2 className="text-4xl sm:text-5xl font-semibold text-foreground mb-4 tracking-tight">
          Browse Agents
        </h2>
        <p className="text-on-surface-variant text-lg">Discover and install AI agents listed on Solana Network.</p>
      </div>

      {/* Search + Controls */}
      <div className="flex flex-col sm:flex-row gap-4 mb-8">
        <div className="bg-white border border-border rounded-lg px-4 py-3 flex items-center gap-3 flex-1 shadow-sm focus-within:border-primary transition-colors">
          <SearchIcon />
          <input
            type="text"
            placeholder="Search agents, categories, developers..."
            value={search}
            onChange={(e) => {
              const val = e.target.value;
              setSearch(val);
              syncUrl(val, category, priceFilter, modeFilter);
            }}
            className="flex-1 bg-transparent outline-none text-sm text-foreground placeholder-on-surface-variant"
          />
        </div>
        <div className="flex items-center gap-3">
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="px-4 py-3 border border-border rounded-lg bg-white text-foreground text-sm outline-none shadow-sm cursor-pointer hover:border-primary/40 transition-colors appearance-none"
          >
            <option>Newest</option>
            <option>Highest Rated</option>
            <option>Most Reviewed</option>
          </select>
          <button
            onClick={() => setIsGrid(true)}
            className={`p-3 rounded-lg border transition-colors shadow-sm ${isGrid ? 'bg-primary border-primary text-primary-foreground' : 'bg-white border-border text-on-surface-variant hover:border-primary/40'}`}
          >
            <GridIcon />
          </button>
          <button
            onClick={() => setIsGrid(false)}
            className={`p-3 rounded-lg border transition-colors shadow-sm ${!isGrid ? 'bg-primary border-primary text-primary-foreground' : 'bg-white border-border text-on-surface-variant hover:border-primary/40'}`}
          >
            <ListViewIcon />
          </button>
        </div>
      </div>

      {/* Category + Price + Delivery Mode Pills */}
      <div className="flex flex-col gap-3 mb-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-hide snap-x">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                onClick={() => {
                  setCategory(cat);
                  syncUrl(search, cat, priceFilter, modeFilter);
                }}
                className={`snap-start whitespace-nowrap px-4 py-2 rounded-full border text-sm font-medium transition-colors ${category === cat ? 'bg-primary border-primary text-primary-foreground' : 'bg-white border-border text-on-surface-variant hover:border-primary/40 hover:text-primary'}`}
              >
                {cat}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5 flex-shrink-0">
            {(['All', 'Free', 'Paid'] as const).map((pf) => (
              <button
                key={pf}
                onClick={() => {
                  setPriceFilter(pf);
                  syncUrl(search, category, pf, modeFilter);
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors ${
                  priceFilter === pf
                    ? 'bg-primary/10 border-primary/40 text-primary'
                    : 'bg-white border-border text-on-surface-variant hover:border-primary/30'
                }`}
              >
                {pf}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-on-surface-variant mr-1">Format:</span>
          {(['All', 'Hosted AI', 'MCP Plugin', 'Bot Bundle', 'Web App'] as const).map((mf) => (
            <button
              key={mf}
              onClick={() => {
                setModeFilter(mf);
                syncUrl(search, category, priceFilter, mf);
              }}
              className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
                modeFilter === mf
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-white border-border text-on-surface-variant hover:border-primary/40'
              }`}
            >
              {mf}
            </button>
          ))}
        </div>
      </div>

      {/* Count */}
      <div className="flex items-center justify-between mb-8">
        <span className="text-on-surface-variant font-medium text-sm">
          {loading ? 'Loading agents...' : `${filtered.length} agent${filtered.length !== 1 ? 's' : ''} found`}
        </span>
        {!loading && agents.every((a) => a.creator === 'system') && (
          <span className="text-xs font-semibold text-primary bg-primary/10 px-3 py-1 rounded-md">
            Solana Ecosystem Agents
          </span>
        )}
      </div>

      {/* Loading Skeleton */}
      {loading && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="bg-white border border-border rounded-xl p-6 shadow-sm animate-pulse">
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

      {/* List View */}
      {!loading && !isGrid && (
        <div className="space-y-4">
          {filtered.map((agent) => (
            <AgentListRow
              key={agent.id}
              agent={agent}
              isOwned={Boolean(myReceipts[agent.id])}
              onInstall={onInstall}
              onViewDetails={onViewDetails}
            />
          ))}
        </div>
      )}

      {/* Empty state */}
      {!loading && filtered.length === 0 && (
        <div className="text-center py-20 border border-border bg-white rounded-xl shadow-sm mt-8">
          <div className="text-4xl mb-4">🤖</div>
          <h3 className="text-xl font-semibold text-foreground mb-2">No agents found</h3>
          <p className="text-on-surface-variant">Try a different search or category.</p>
        </div>
      )}
    </div>
  );
}

// ── Agent Card (Grid) ────────────────────────────────────────────────────────
function getCardCta(agent: OnChainAgent, isOwned: boolean): { label: string; opensInstall: boolean } {
  const isPaid = Boolean(agent.price && agent.price !== 'Free' && parseFloat(agent.price) > 0);
  const mode = getAgentDeliveryMode(agent);
  if (isOwned) {
    return {
      label: mode === 'Bot Bundle' ? 'Download Owned ✓' : 'Open / Run ✓',
      opensInstall: mode === 'Bot Bundle',
    };
  }
  if (isPaid) {
    return {
      label: `Buy • ${agent.price} ${agent.paymentCurrency || 'SOL'}`,
      opensInstall: true,
    };
  }
  if (mode === 'MCP Plugin') return { label: 'Install MCP', opensInstall: false };
  if (mode === 'Hosted AI') return { label: 'Run Agent', opensInstall: false };
  if (mode === 'Bot Bundle') return { label: 'Get Free Bot', opensInstall: true };
  return { label: 'Open Agent', opensInstall: false };
}

export function AgentCard({
  agent, isOwned = false, onInstall, onEdit, onViewDetails,
}: {
  agent: OnChainAgent; index: number; isOwned?: boolean; onInstall: (a: OnChainAgent) => void; onEdit?: (a: OnChainAgent) => void; onViewDetails?: (a: OnChainAgent) => void;
}) {
  const shortAddr = agent.creator !== 'system'
    ? `${agent.creator.slice(0, 4)}...${agent.creator.slice(-4)}`
    : 'Verified Solana';
  const mode = getAgentDeliveryMode(agent);
  const cta = getCardCta(agent, isOwned);

  return (
    <div
      onClick={() => onViewDetails && onViewDetails(agent)}
      className="bg-white border border-border rounded-xl p-6 shadow-sm hover:shadow-md hover:border-primary/40 transition-all flex flex-col cursor-pointer"
    >
      <div className="flex items-start gap-4 mb-4">
        <img
          src={agent.imageUrl || `https://api.dicebear.com/7.x/identicon/svg?seed=${agent.id}&backgroundColor=7c3aed`}
          alt={agent.name}
          className="w-14 h-14 rounded-lg object-cover border border-border bg-surface-container"
        />
        <div className="flex-1 min-w-0">
          <h4 className="font-semibold text-foreground truncate text-base flex items-center gap-1">
            {agent.name}
            {isVerifiedPublisher(agent) && <BadgeCheckIcon className="text-primary w-4 h-4 flex-shrink-0" />}
          </h4>
          <p className="text-xs text-on-surface-variant mb-2 truncate">{shortAddr}</p>
          <div className="flex flex-wrap gap-1.5">
            <span className="text-[10px] font-semibold uppercase text-primary bg-primary/10 px-2 py-0.5 rounded">
              {agent.category}
            </span>
            <span className="text-[10px] font-semibold text-on-surface-variant bg-surface-container border border-border px-2 py-0.5 rounded">
              {mode}
            </span>
          </div>
        </div>
      </div>

      <p className="text-sm text-on-surface-variant mb-4 line-clamp-2 leading-relaxed">{agent.description}</p>

      {agent.runtimes && agent.runtimes.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-4">
          {agent.runtimes.slice(0, 2).map((r) => (
            <span key={r} className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-surface-container text-foreground border border-border">
              {r}
            </span>
          ))}
          {agent.runtimes.length > 2 && (
            <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-surface-container text-on-surface-variant">
              +{agent.runtimes.length - 2}
            </span>
          )}
        </div>
      )}

      <div className="flex items-center justify-between mt-auto mb-5 bg-surface-container rounded-md px-3 py-2 border border-border">
        <div className="flex items-center gap-1 font-semibold text-primary">
          <StarIcon />
          <span className="text-sm text-foreground">
            {agent.reviewCount > 0 ? (agent.totalRating / agent.reviewCount).toFixed(1) : 'New'}
          </span>
        </div>
        <span className="text-xs font-semibold text-primary">
          {isOwned
            ? 'Owned ✓'
            : agent.price && agent.price !== 'Free'
              ? `${agent.price} ${agent.paymentCurrency || 'SOL'}`
              : 'Free'}
        </span>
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
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (cta.opensInstall) {
                onInstall(agent);
              } else if (onViewDetails) {
                onViewDetails(agent);
              } else {
                onInstall(agent);
              }
            }}
            className={`w-full h-10 rounded-md font-semibold flex items-center justify-center gap-2 transition text-sm ${
              isOwned
                ? 'bg-primary/10 border border-primary/30 text-primary hover:bg-primary/15'
                : agent.price && agent.price !== 'Free'
                  ? 'bg-primary text-primary-foreground hover:opacity-90'
                  : 'border border-primary/25 bg-primary/5 text-primary hover:bg-primary hover:text-white'
            }`}
          >
            {cta.label}
          </button>
        )}
      </div>
    </div>
  );
}

// ── Agent List Row ───────────────────────────────────────────────────────────
function AgentListRow({
  agent, isOwned = false, onInstall, onViewDetails,
}: {
  agent: OnChainAgent; isOwned?: boolean; onInstall: (a: OnChainAgent) => void; onViewDetails?: (a: OnChainAgent) => void;
}) {
  const shortAddr = agent.creator !== 'system'
    ? `${agent.creator.slice(0, 4)}...${agent.creator.slice(-4)}`
    : 'Verified Solana';
  const mode = getAgentDeliveryMode(agent);
  const cta = getCardCta(agent, isOwned);

  return (
    <div
      onClick={() => onViewDetails && onViewDetails(agent)}
      className="bg-white border border-border rounded-xl p-5 flex flex-col sm:flex-row items-start sm:items-center gap-5 shadow-sm hover:shadow-md hover:border-primary/40 transition-all cursor-pointer"
    >
      <img
        src={agent.imageUrl || `https://api.dicebear.com/7.x/identicon/svg?seed=${agent.id}&backgroundColor=7c3aed`}
        alt={agent.name}
        className="w-16 h-16 rounded-lg object-cover border border-border bg-surface-container flex-shrink-0"
      />
      <div className="flex-1 min-w-0 w-full">
        <div className="flex flex-wrap items-center gap-2.5 mb-1">
          <h4 className="font-semibold text-foreground text-lg flex items-center gap-1">
            {agent.name}
            {isVerifiedPublisher(agent) && <BadgeCheckIcon className="text-primary w-4 h-4 flex-shrink-0" />}
          </h4>
          <span className="text-[10px] font-semibold uppercase text-primary bg-primary/10 px-2 py-0.5 rounded">
            {agent.category}
          </span>
          <span className="text-[10px] font-semibold text-on-surface-variant bg-surface-container border border-border px-2 py-0.5 rounded">
            {mode}
          </span>
        </div>
        <p className="text-xs text-on-surface-variant mb-2">{shortAddr}</p>
        <p className="text-sm text-on-surface-variant line-clamp-1">{agent.description}</p>
      </div>
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-shrink-0 w-full sm:w-auto mt-3 sm:mt-0">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (cta.opensInstall) {
              onInstall(agent);
            } else if (onViewDetails) {
              onViewDetails(agent);
            } else {
              onInstall(agent);
            }
          }}
          className={`h-10 px-5 rounded-md font-semibold flex items-center justify-center gap-2 transition text-sm ${
            isOwned
              ? 'bg-primary/10 border border-primary/30 text-primary hover:bg-primary/15'
              : agent.price && agent.price !== 'Free'
                ? 'bg-primary text-primary-foreground hover:opacity-90'
                : 'border border-primary/25 bg-primary/5 text-primary hover:bg-primary hover:text-white'
          }`}
        >
          {cta.label}
        </button>
      </div>
    </div>
  );
}
