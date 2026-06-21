import { useState, useEffect } from 'react';
import { useCurrentAccount, useDisconnectWallet, ConnectModal, useSignAndExecuteTransaction } from '@mysten/dapp-kit';
import { Transaction } from '@mysten/sui/transactions';
import './index.css';
import BrowsePage from './pages/BrowsePage';
import ListAgentPage from './pages/ListAgentPage';
import DashboardPage from './pages/DashboardPage';
import AgentDetailsPage from './pages/AgentDetailsPage';
import { OnChainAgent, PACKAGE_ID, fetchMyReceipts } from './lib/contract';

// ── Page type ────────────────────────────────────────────────────────────────
type Page = 'home' | 'browse' | 'list' | 'dashboard' | 'agent';

// ── Icons ─────────────────────────────────────────────────────────────────────
const SearchIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>
  </svg>
);
const WalletIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 12V7H5a2 2 0 0 1 0-4h14v4"/>
    <path d="M3 5v14a2 2 0 0 0 2 2h16v-5"/>
    <path d="M18 12a2 2 0 0 0 0 4h4v-4Z"/>
  </svg>
);
const DownloadIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
    <polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>
  </svg>
);
const StarIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
  </svg>
);
const MenuIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="18" y2="18"/>
  </svg>
);
const SuiIcon = () => (
  <svg viewBox="0 0 100 100" width="18" height="18">
    <circle cx="50" cy="50" r="45" fill="#0070F3" stroke="none" />
    <path d="M35 25 L65 25 L75 50 L65 75 L35 75 L25 50 Z" fill="white" stroke="none" />
  </svg>
);
const XIcon = () => (
  <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M18 6L6 18M6 6l12 12"/>
  </svg>
);
const GlobeIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10"/>
    <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>
  </svg>
);
export const BadgeCheckIcon = ({ className }: { className?: string }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M10.415 1.556a3.5 3.5 0 0 1 3.17 0l2.67 1.42a3.5 3.5 0 0 0 2.296.38l2.97-.54a3.5 3.5 0 0 1 4.076 2.45l.89 2.88a3.5 3.5 0 0 0 1.637 1.99l2.58 1.57a3.5 3.5 0 0 1 1.258 4.6l-1.45 2.65a3.5 3.5 0 0 0 .157 2.32l1.19 2.76a3.5 3.5 0 0 1-2.03 4.43l-2.83 1.05a3.5 3.5 0 0 0-1.898 1.34l-1.74 2.48a3.5 3.5 0 0 1-4.54 1.1l-2.61-1.52a3.5 3.5 0 0 0-2.33-.24l-2.92.74a3.5 3.5 0 0 1-4.24-2.12l-1.05-2.83a3.5 3.5 0 0 0-1.53-1.83l-2.63-1.47a3.5 3.5 0 0 1-1.46-4.49l1.32-2.7a3.5 3.5 0 0 0-.05-2.32l-1.1-2.81a3.5 3.5 0 0 1 1.83-4.34l2.77-1.18a3.5 3.5 0 0 0 1.94-1.42l1.64-2.55a3.5 3.5 0 0 1 4.39-1.32ZM10.5 16l-4-4 1.41-1.41L10.5 13.17l6.59-6.59L18.5 8l-8 8Z"/>
  </svg>
);

const ArrowRightIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4"><path d="M5 12h14"></path><path d="m12 5 7 7-7 7"></path></svg>
);

// ── Featured agent data ───────────────────────────────────────────────────────
const featuredAgents = [
  { id: '1', name: 'SUI Agents', developer: 'SUIA Platform', description: 'Premier AI agent launchpad on Sui. Create, customize, and tokenize AI agents with zero-code infrastructure.', category: 'Development', rating: 4.9, downloads: '50K+', price: 'Free', image: 'https://api.dicebear.com/7.x/identicon/svg?seed=suiagents&backgroundColor=3b82f6', websiteUrl: 'https://suia.io' },
  { id: '2', name: 'WaterX AI', developer: 'WaterX', description: 'An AI-native trading engine built on Sui for automated DeFi market making and advanced arbitrage strategies.', category: 'Finance', rating: 4.8, downloads: '120K+', price: 'Free', image: 'https://api.dicebear.com/7.x/identicon/svg?seed=waterx&backgroundColor=06b6d4', websiteUrl: 'https://waterx.app' },
  { id: '3', name: 'Swarm Network', developer: 'Swarm Labs', description: 'Decentralized AI swarm intelligence designed for data verification, market monitoring, and intelligence gathering.', category: 'Data', rating: 4.6, downloads: '200K+', price: 'Free', image: 'https://api.dicebear.com/7.x/identicon/svg?seed=swarm&backgroundColor=f59e0b', websiteUrl: 'https://swarmnetwork.ai' },
  { id: '4', name: 'Sentient AI', developer: 'Sentient', description: 'Advanced AI-driven chatbots and personal assistants optimizing scalability and on-chain interactions on the Sui network.', category: 'Support', rating: 4.9, downloads: '80K+', price: 'Free', image: 'https://api.dicebear.com/7.x/identicon/svg?seed=sentient&backgroundColor=ef4444', websiteUrl: 'https://sentient.ai' },
];

// ── Main App ──────────────────────────────────────────────────────────────────
function App() {
  const account = useCurrentAccount();
  const { mutate: disconnect } = useDisconnectWallet();

  const [page, setPage] = useState<Page>('home');
  const [searchQuery, setSearchQuery] = useState('');
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [selectedAgent, setSelectedAgent] = useState<OnChainAgent | null>(null);
  const [showConnectModal, setShowConnectModal] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isBuying, setIsBuying] = useState(false);
  const [myReceipts, setMyReceipts] = useState<Record<string, string>>({});
  const { mutateAsync: signAndExecute } = useSignAndExecuteTransaction();

  useEffect(() => {
    if (account?.address) {
      fetchMyReceipts(account.address).then(setMyReceipts).catch(console.error);
    } else {
      setMyReceipts({});
    }
  }, [account?.address]);

  const handleInstall = (agent: OnChainAgent | any) => {
    setSelectedAgent(agent as OnChainAgent);
    setShowInstallModal(true);
  };

  const handleSearchSubmit = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && searchQuery.trim()) {
      setPage('browse');
    }
  };

  const handleBuyAndDownload = async () => {
    if (!selectedAgent || !account) return;
    const isFree = !selectedAgent.price || selectedAgent.price === 'Free';
    
    const downloadUrl = (selectedAgent as any).fileBlobId 
        ? `https://aggregator.walrus-testnet.walrus.space/v1/resolve/${(selectedAgent as any).fileBlobId}` 
        : (selectedAgent as any).appInstallUrl;

    if (isFree || isNaN(parseFloat(selectedAgent.price!))) {
      window.open(downloadUrl, '_blank');
      return;
    }

    setIsBuying(true);
    try {
      const tx = new Transaction();
      const priceMist = BigInt(Math.floor(parseFloat(selectedAgent.price!) * 1_000_000_000));
      const [paymentCoin] = tx.splitCoins(tx.gas, [priceMist]);

      tx.moveCall({
        target: `${PACKAGE_ID}::store::buy_agent`,
        arguments: [
          tx.object(selectedAgent.id),
          paymentCoin,
        ],
      });

      await signAndExecute({ transaction: tx });
      window.open(downloadUrl, '_blank');
    } catch (e: any) {
      console.error(e);
      alert('Transaction failed or was rejected. ' + e.message);
    } finally {
      setIsBuying(false);
    }
  };

  const navLinks: { label: string; page: Page }[] = [
    { label: 'Home', page: 'home' },
    { label: 'Browse', page: 'browse' },
    { label: 'List Agent', page: 'list' },
    { label: 'Dashboard', page: 'dashboard' },
  ];

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">

      {/* ── Header ── */}
      <header className="border-b border-border bg-background/80 backdrop-blur sticky top-0 z-40">
        <div className="mx-auto max-w-[1280px] px-6 h-16 flex items-center justify-between gap-4">
          {/* Logo */}
          <button
            onClick={() => setPage('home')}
            className="flex items-center gap-2 flex-shrink-0"
          >
            <img src="/logo.png" alt="Tusk Logo" className="w-8 h-8 object-contain" />
            <span className="font-semibold text-lg tracking-tight">Tusk</span>
          </button>

          {/* Desktop Nav */}
          <nav className="hidden md:flex items-center gap-6 text-sm">
            {navLinks.map(({ label, page: p }) => (
              <button
                key={p}
                onClick={() => setPage(p)}
                className={`relative py-1 transition-colors ${
                  page === p ? 'text-foreground font-semibold' : 'text-on-surface-variant hover:text-foreground'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          {/* Search Bar — desktop */}
          <div className="hidden md:flex flex-1 max-w-sm mx-4 relative">
            <div className="absolute inset-y-0 left-3 flex items-center text-on-surface-variant pointer-events-none">
              <SearchIcon />
            </div>
            <input
              type="text"
              placeholder="Search agents, dApps..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={handleSearchSubmit}
              className="w-full bg-surface-container border border-border rounded-md py-1.5 pl-10 pr-4 text-sm outline-none focus:border-primary transition-colors"
            />
          </div>

          <div className="flex items-center gap-4">
            {/* Wallet Button */}
            {account ? (
              <button
                onClick={() => disconnect()}
                className="h-10 px-5 rounded-md border border-border bg-surface-container text-foreground text-sm font-semibold hover:border-primary/40 transition"
              >
                {account.address.slice(0, 6)}...{account.address.slice(-4)}
              </button>
            ) : (
              <button
                onClick={() => setShowConnectModal(true)}
                className="h-10 px-5 rounded-md bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition"
              >
                Connect Wallet
              </button>
            )}

            {/* Mobile menu */}
            <button
              className="md:hidden p-2 text-on-surface-variant hover:text-foreground"
              onClick={() => setMobileMenuOpen((v) => !v)}
            >
              <MenuIcon />
            </button>
          </div>
        </div>

        {/* Mobile Menu */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-border bg-background py-2">
            {navLinks.map(({ label, page: p }) => (
              <button
                key={p}
                onClick={() => { setPage(p); setMobileMenuOpen(false); }}
                className="block w-full text-left px-6 py-3 text-sm font-medium hover:bg-surface-container"
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </header>

      {/* ── Page Content ── */}
      <main className="flex-1">
        {page === 'home' && <HomePage setPage={setPage} onInstall={handleInstall} />}
        {page === 'browse' && (
          <div className="mx-auto max-w-[1280px] px-6 py-12">
            <BrowsePage 
              onInstall={handleInstall} 
              onViewDetails={(agent: OnChainAgent) => {
                setSelectedAgent(agent);
                setPage('agent');
              }}
            />
          </div>
        )}
        {page === 'dashboard' && (
          <div className="mx-auto max-w-[1280px] px-6 py-12">
            <DashboardPage setPage={setPage} onInstall={handleInstall} myReceipts={myReceipts} />
          </div>
        )}
        {page === 'list' && (
          <div className="mx-auto max-w-[1280px] px-6 py-12">
            <ListAgentPage
              onConnectWallet={() => setShowConnectModal(true)}
              onSuccess={() => setPage('browse')}
            />
          </div>
        )}
        {page === 'agent' && selectedAgent && (
          <div className="mx-auto max-w-[1280px] px-6 py-12">
            <AgentDetailsPage
              agent={selectedAgent}
              onInstall={handleInstall}
              onBack={() => setPage('browse')}
              receiptId={myReceipts[selectedAgent.id]}
            />
          </div>
        )}
      </main>

      {/* ── Footer ── */}
      <footer className="border-t border-border mt-auto bg-surface-low">
        <div className="mx-auto max-w-[1280px] px-6 py-12 grid grid-cols-1 md:grid-cols-4 gap-8">
          <div className="md:col-span-1">
            <div className="flex items-center gap-2 mb-4">
              <img src="/logo.png" alt="Tusk Logo" className="w-8 h-8 object-contain" />
              <span className="font-semibold text-lg tracking-tight">Tusk</span>
            </div>
            <p className="text-sm text-on-surface-variant max-w-xs leading-relaxed">
              Discover the best AI agents and decentralized apps in the Sui ecosystem. Precision engineered for high-stakes workflows.
            </p>
            <p className="text-label-mono mt-6 text-on-surface-variant">© 2026 Tusk. Built on Sui.</p>
          </div>
          <div>
            <h4 className="text-label-caps text-on-surface-variant mb-4">Platform</h4>
            <ul className="space-y-3">
              <li><button onClick={() => setPage('browse')} className="text-sm underline-offset-4 hover:underline hover:text-primary">Explore</button></li>
              <li><button onClick={() => setPage('list')} className="text-sm underline-offset-4 hover:underline hover:text-primary">Post an Agent</button></li>
              <li><button onClick={() => setPage('dashboard')} className="text-sm underline-offset-4 hover:underline hover:text-primary">Dashboard</button></li>
            </ul>
          </div>
          <div>
            <h4 className="text-label-caps text-on-surface-variant mb-4">Resources</h4>
            <ul className="space-y-3">
              <li><a href="#" className="text-sm underline-offset-4 hover:underline hover:text-primary">Docs</a></li>
              <li><a href="#" className="text-sm underline-offset-4 hover:underline hover:text-primary">Terms of Service</a></li>
              <li><a href="#" className="text-sm underline-offset-4 hover:underline hover:text-primary">Privacy Policy</a></li>
            </ul>
          </div>
          <div>
            <h4 className="text-label-caps text-on-surface-variant mb-4">Connect</h4>
            <ul className="space-y-3">
              <li><a href="#" className="text-sm underline-offset-4 hover:underline hover:text-primary">Twitter</a></li>
              <li><a href="#" className="text-sm underline-offset-4 hover:underline hover:text-primary">Discord</a></li>
              <li><a href="#" className="text-sm underline-offset-4 hover:underline hover:text-primary">GitHub</a></li>
            </ul>
          </div>
        </div>
      </footer>

      {/* ── Wallet Connect Modal (dapp-kit) ── */}
      <ConnectModal
        trigger={<span />}
        open={showConnectModal}
        onOpenChange={setShowConnectModal}
      />

      {/* ── Install Modal ── */}
      {showInstallModal && selectedAgent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-background/80 backdrop-blur-sm" onClick={() => setShowInstallModal(false)} />
          <div className="relative bg-card border border-border shadow-[0_8px_40px_-12px_rgba(0,112,243,0.15)] rounded-xl p-8 max-w-md w-full">
            <button
              onClick={() => setShowInstallModal(false)}
              className="absolute top-4 right-4 text-on-surface-variant hover:text-foreground transition-colors"
            >
              <XIcon />
            </button>

            <div className="text-center mb-6">
              <img
                src={(selectedAgent as any).imageUrl || (selectedAgent as any).image || `https://api.dicebear.com/7.x/identicon/svg?seed=${selectedAgent.id}`}
                alt={selectedAgent.name}
                className="w-20 h-20 mx-auto mb-4 rounded-xl object-cover border border-border shadow-sm"
              />
              <h3 className="text-xl font-semibold text-foreground mb-1">{selectedAgent.name}</h3>
              <p className="text-xs font-semibold uppercase text-primary bg-primary/10 px-2 py-0.5 rounded inline-block">{selectedAgent.category}</p>
            </div>

            <p className="text-sm text-on-surface-variant text-center mb-8">{selectedAgent.description}</p>

            <div className="bg-surface-container border border-border rounded-lg p-4 mb-8 space-y-3 text-sm">
              <div className="flex items-center justify-between border-b border-border pb-2">
                <span className="text-on-surface-variant font-medium">Price</span>
                <span className="font-semibold text-foreground">{(selectedAgent as any).price ?? 'Free'}</span>
              </div>
              {(selectedAgent as any).websiteUrl && (selectedAgent as any).websiteUrl !== '#' && (
                <div className="flex items-center justify-between border-b border-border pb-2">
                  <span className="text-on-surface-variant font-medium">Website</span>
                  <a
                    href={(selectedAgent as any).websiteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 text-primary hover:underline font-medium"
                  >
                    <GlobeIcon /> VISIT ↗
                  </a>
                </div>
              )}
              {(selectedAgent as any).appInstallUrl && (
                <div className="flex items-center justify-between">
                  <span className="text-on-surface-variant font-medium">App</span>
                  <a
                    href={(selectedAgent as any).appInstallUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary hover:underline font-medium"
                  >
                    DOWNLOAD APP ↗
                  </a>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-3">
              {((selectedAgent as any).fileBlobId || (selectedAgent as any).appInstallUrl) ? (
                account ? (
                  <button
                    onClick={handleBuyAndDownload}
                    disabled={isBuying}
                    className="w-full h-12 rounded-md bg-primary text-primary-foreground font-semibold flex items-center justify-center gap-2 hover:opacity-90 transition"
                  >
                    {isBuying ? (
                      <span className="animate-spin text-xl mr-2">↻</span>
                    ) : (
                      <DownloadIcon />
                    )}
                    {isBuying 
                      ? 'Processing...' 
                      : (!selectedAgent.price || selectedAgent.price === 'Free') 
                        ? 'Download Agent'
                        : `Buy for ${(selectedAgent as any).price}`}
                  </button>
                ) : (
                  <button
                    onClick={() => { setShowInstallModal(false); setShowConnectModal(true); }}
                    className="w-full h-12 rounded-md bg-primary text-primary-foreground font-semibold flex items-center justify-center gap-2 hover:opacity-90 transition"
                  >
                    <WalletIcon /> Connect Wallet to Download
                  </button>
                )
              ) : null}

              {(selectedAgent as any).websiteUrl && (selectedAgent as any).websiteUrl !== '#' && (
                <a
                  href={(selectedAgent as any).websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`w-full h-12 rounded-md font-semibold flex items-center justify-center gap-2 transition ${
                    ((selectedAgent as any).fileBlobId || (selectedAgent as any).appInstallUrl)
                      ? 'border border-border bg-card text-foreground hover:border-primary/40'
                      : 'bg-primary text-primary-foreground hover:opacity-90'
                  }`}
                >
                  <GlobeIcon /> Visit Website ↗
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Home Page ─────────────────────────────────────────────────────────────────
function HomePage({ setPage, onInstall }: { setPage: (p: Page) => void; onInstall: (a: any) => void }) {
  return (
    <>
      {/* Hero */}
      <section className="relative grid-bg-lg border-b border-border">
        <div className="mx-auto max-w-[1280px] px-6 py-24 text-center">
          <span className="inline-block text-label-mono px-3 py-1 rounded-sm bg-primary/10 text-primary border border-primary/20 mb-6">
            LIVE ON SUI TESTNET
          </span>
          <h1 className="text-display mt-2 mb-6">
            Explore Agents<br />
            <span className="text-primary">& Sui Trends</span>
          </h1>
          <p className="mt-6 text-on-surface-variant max-w-2xl mx-auto text-lg leading-relaxed">
            Discover decentralized apps and AI agents across the Sui ecosystem. Buy, sell, and deploy securely.
          </p>
          <div className="flex flex-wrap justify-center gap-4 mt-10">
            <button
              onClick={() => setPage('browse')}
              className="h-12 px-8 rounded-md bg-primary text-primary-foreground font-semibold inline-flex items-center gap-2 hover:opacity-90 transition"
            >
              Explore Agents <ArrowRightIcon />
            </button>
            <button
              onClick={() => setPage('list')}
              className="h-12 px-8 rounded-md border border-border bg-card font-semibold inline-flex items-center hover:border-primary/40 transition text-foreground"
            >
              List Your Agent
            </button>
          </div>

          <div className="mt-20 grid grid-cols-1 sm:grid-cols-3 gap-6 max-w-4xl mx-auto">
            {[
              { value: '500+', label: 'AI Agents' },
              { value: '50K+', label: 'Active Users' },
              { value: '$2M+', label: 'Transactions' },
            ].map(({ value, label }) => (
              <div key={label} className="bg-card border border-border rounded-xl p-8 shadow-sm">
                <div className="text-4xl font-bold text-foreground mb-2">{value}</div>
                <div className="text-sm font-semibold uppercase text-on-surface-variant tracking-wider">{label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="py-24 border-b border-border bg-surface-low">
        <div className="mx-auto max-w-[1280px] px-6">
          <div className="text-center mb-16">
            <h2 className="text-headline-lg">How It Works</h2>
            <p className="mt-3 text-on-surface-variant">Simple, secure, and fully decentralized on Sui.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {[
              { title: 'Discover', desc: 'Browse hundreds of AI agents across dozens of categories on the Sui Network.' },
              { title: 'Install', desc: 'Connect your Sui wallet and install agents instantly with SUI token payments.' },
              { title: 'List', desc: 'Publish your own AI agent with a one-time 5 SUI listing fee.' },
            ].map(({ title, desc }) => (
              <div key={title} className="bg-card border border-border rounded-xl p-8 hover:-translate-y-1 transition-transform shadow-sm">
                <h3 className="font-semibold text-lg mb-3 text-foreground">{title}</h3>
                <p className="text-sm text-on-surface-variant leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Featured Agents */}
      <section className="py-24">
        <div className="mx-auto max-w-[1280px] px-6">
          <div className="flex items-end justify-between mb-10">
            <div>
              <h2 className="text-headline-lg">Featured Agents</h2>
              <p className="mt-2 text-on-surface-variant">Top rated AI agents hand-picked by the community.</p>
            </div>
            <button
              onClick={() => setPage('browse')}
              className="hidden sm:inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline underline-offset-4"
            >
              View All <ArrowRightIcon />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {featuredAgents.map((agent) => (
              <div
                key={agent.id}
                className="bg-card border border-border rounded-xl p-6 shadow-sm hover:shadow-md transition-shadow flex flex-col cursor-pointer"
                onClick={() => {}}
              >
                <div className="flex items-start gap-4 mb-4">
                  <img
                    src={agent.image}
                    alt={agent.name}
                    className="w-14 h-14 rounded-lg object-cover border border-border bg-surface-container"
                  />
                  <div className="flex-1 min-w-0">
                    <h4 className="font-semibold text-foreground truncate">{agent.name}</h4>
                    <p className="text-xs text-on-surface-variant mb-1 truncate">{agent.developer}</p>
                    <span className="text-[10px] font-semibold uppercase text-primary bg-primary/10 px-2 py-0.5 rounded">
                      {agent.category}
                    </span>
                  </div>
                </div>

                <p className="text-sm text-on-surface-variant mb-6 line-clamp-2 leading-relaxed">
                  {agent.description}
                </p>

                <div className="flex items-center justify-between mt-auto mb-6 bg-surface-container rounded-md px-3 py-2 border border-border">
                  <div className="flex items-center gap-1">
                    <StarIcon />
                    <span className="text-sm font-semibold text-foreground">{agent.rating}</span>
                  </div>
                  <span className="text-xs text-on-surface-variant">{agent.downloads}</span>
                </div>

                <a
                  href={(agent as any).websiteUrl || '#'}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="w-full h-10 rounded-md border border-border bg-surface-container text-foreground text-sm font-medium flex items-center justify-center gap-2 hover:border-primary/40 transition"
                >
                  <GlobeIcon /> Live Website
                </a>
              </div>
            ))}
          </div>
          
          <div className="mt-8 text-center sm:hidden">
            <button
              onClick={() => setPage('browse')}
              className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline underline-offset-4"
            >
              View All <ArrowRightIcon />
            </button>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-24 border-t border-border bg-surface-low">
        <div className="mx-auto max-w-4xl px-6 text-center">
          <h2 className="text-headline-lg mb-6">Ready to list your AI agent?</h2>
          <p className="text-on-surface-variant text-lg mb-10 leading-relaxed">
            Join hundreds of developers publishing on the Sui AI marketplace. List your agent today and reach thousands of users.
          </p>
          <button
            onClick={() => setPage('list')}
            className="h-12 px-8 rounded-md bg-primary text-primary-foreground font-semibold inline-flex items-center gap-2 hover:opacity-90 transition"
          >
            List Your Agent Now
          </button>
        </div>
      </section>
    </>
  );
}

export default App;