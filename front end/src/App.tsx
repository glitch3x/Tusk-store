import { Suspense, lazy, useState, useEffect } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { toast } from 'sonner';
import './index.css';
const BrowsePage = lazy(() => import('./pages/BrowsePage'));
const ListAgentPage = lazy(() => import('./pages/ListAgentPage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const AgentDetailsPage = lazy(() => import('./pages/AgentDetailsPage'));
const CreatorPage = lazy(() => import('./pages/CreatorPage'));
import {
  OnChainAgent,
  PLATFORM_FEE_BPS,
  PlatformStats,
  SAMPLE_AGENTS,
  buildBuyAgentTransaction,
  fetchListedAgents,
  fetchMyReceipts,
  fetchPlatformStats,
  getAgentDeliveryMode,
  recordCreatorPayout,
  saveReceipt,
} from './lib/contract';
import { SOLANA_NETWORK } from './lib/solana-client';
import { downloadAgentBundle } from './lib/storage';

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
const SolanaIcon = () => (
  <svg viewBox="0 0 397.7 311.7" width="18" height="18" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M64.6 237.9c2.4-2.4 5.7-3.8 9.2-3.8h317.4c5.8 0 8.7 7 4.6 11.1l-62.7 62.7c-2.4 2.4-5.7 3.8-9.2 3.8H6.5c-5.8 0-8.7-7-4.6-11.1l62.7-62.7z" fill="#7C3AED"/>
    <path d="M64.6 3.8C67.1 1.4 70.4 0 73.8 0h317.4c5.8 0 8.7 7 4.6 11.1l-62.7 62.7c-2.4 2.4-5.7 3.8-9.2 3.8H6.5c-5.8 0-8.7-7-4.6-11.1L64.6 3.8z" fill="#9333EA"/>
    <path d="M333.1 120.1c-2.4-2.4-5.7-3.8-9.2-3.8H6.5c-5.8 0-8.7 7-4.6 11.1l62.7 62.7c2.4 2.4 5.7 3.8 9.2 3.8h317.4c5.8 0 8.7-7 4.6-11.1l-62.7-62.7z" fill="#A855F7"/>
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

// ── Main App ──────────────────────────────────────────────────────────────────
function App() {
  const { connection } = useConnection();
  const { publicKey, disconnect, sendTransaction } = useWallet();
  const { setVisible: setShowConnectModal } = useWalletModal();
  const navigate = useNavigate();
  const location = useLocation();

  const walletAddress = publicKey?.toBase58() ?? null;

  const [searchQuery, setSearchQuery] = useState('');
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [selectedAgent, setSelectedAgent] = useState<OnChainAgent | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isBuying, setIsBuying] = useState(false);
  const [myReceipts, setMyReceipts] = useState<Record<string, string>>({});
  const [liveAgents, setLiveAgents] = useState<OnChainAgent[]>(SAMPLE_AGENTS);
  const [platformStats, setPlatformStats] = useState<PlatformStats>({
    initialized: false,
    deployed: false,
    authority: null,
    totalAgentsListed: SAMPLE_AGENTS.length,
  });

  useEffect(() => {
    fetchListedAgents(connection).then(setLiveAgents).catch(console.error);
    fetchPlatformStats(connection).then(setPlatformStats).catch(console.error);
  }, [connection]);

  useEffect(() => {
    if (walletAddress) {
      fetchMyReceipts(walletAddress, connection).then(setMyReceipts).catch(console.error);
    } else {
      setMyReceipts({});
    }
  }, [walletAddress, connection]);

  const handleInstall = (agent: OnChainAgent | any) => {
    setSelectedAgent(agent as OnChainAgent);
    setShowInstallModal(true);
  };

  const handleSearchSubmit = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && searchQuery.trim()) {
      navigate(`/browse?q=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  const handleBuyAndDownload = async () => {
    if (!selectedAgent || !publicKey || !walletAddress) return;
    const downloadUrl = selectedAgent.fileDataUrl || selectedAgent.appInstallUrl;

    setIsBuying(true);
    try {
      const { transaction, alreadyOwned, receiptAddress } = await buildBuyAgentTransaction(
        connection,
        publicKey,
        selectedAgent,
      );

      let receiptRef = receiptAddress;
      if (!alreadyOwned && transaction) {
        const signature = await sendTransaction(transaction, connection);
        await connection.confirmTransaction(signature, 'confirmed');
        receiptRef = receiptAddress || signature;
      }

      if (receiptRef) {
        saveReceipt(walletAddress, selectedAgent.id, receiptRef);
        setMyReceipts((prev) => ({ ...prev, [selectedAgent.id]: receiptRef }));

        const gross = parseFloat(selectedAgent.price || '0');
        if (!alreadyOwned && !isNaN(gross) && gross > 0 && selectedAgent.creator !== 'system') {
          const fee = Number(((gross * PLATFORM_FEE_BPS) / 10_000).toFixed(6));
          recordCreatorPayout({
            id: receiptRef,
            agentId: selectedAgent.id,
            agentName: selectedAgent.name,
            creator: selectedAgent.creator,
            buyer: walletAddress,
            grossAmount: gross,
            creatorAmount: Number((gross - fee).toFixed(6)),
            feeAmount: fee,
            currency: selectedAgent.paymentCurrency || 'SOL',
            txSignature: receiptRef,
            timestampMs: Date.now(),
          });
        }
      }

      if (downloadUrl) {
        await downloadAgentBundle(downloadUrl, selectedAgent.fileName || selectedAgent.name);
      }
      toast.success(
        alreadyOwned
          ? `${selectedAgent.name} is ready in your library.`
          : `${selectedAgent.name} unlocked and added to My Library!`,
      );
    } catch (e: any) {
      console.error(e);
      toast.error('Transaction failed or was rejected. ' + (e?.message ?? ''));
    } finally {
      setIsBuying(false);
    }
  };

  const navLinks: { label: string; path: string }[] = [
    { label: 'Home', path: '/' },
    { label: 'Browse', path: '/browse' },
    { label: 'List Agent', path: '/list' },
    { label: 'Dashboard', path: '/dashboard' },
  ];

  const openAgentDetails = (agent: OnChainAgent) => {
    setSelectedAgent(agent);
    navigate(`/agent/${encodeURIComponent(agent.id)}`);
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">

      {/* ── Header ── */}
      <header className="border-b border-border bg-white/90 backdrop-blur sticky top-0 z-40">
        <div className="mx-auto max-w-[1280px] px-6 h-16 flex items-center justify-between gap-4">
          {/* Logo */}
          <Link
            to="/"
            className="flex items-center gap-2.5 flex-shrink-0"
          >
            <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center">
              <SolanaIcon />
            </div>
            <span className="font-bold text-lg tracking-tight text-foreground">Tusk</span>
          </Link>

          {/* Desktop Nav */}
          <nav className="hidden md:flex items-center gap-6 text-sm">
            {navLinks.map(({ label, path }) => {
              const active = path === '/' ? location.pathname === '/' : location.pathname.startsWith(path);
              return (
                <Link
                  key={path}
                  to={path}
                  className={`relative py-1 transition-colors ${
                    active ? 'text-primary font-semibold' : 'text-on-surface-variant hover:text-primary'
                  }`}
                >
                  {label}
                </Link>
              );
            })}
          </nav>

          {/* Search Bar — desktop */}
          <div className="hidden md:flex flex-1 max-w-sm mx-4 relative">
            <div className="absolute inset-y-0 left-3 flex items-center text-on-surface-variant pointer-events-none">
              <SearchIcon />
            </div>
            <input
              type="text"
              placeholder="Search Solana agents, dApps..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={handleSearchSubmit}
              className="w-full bg-surface-container border border-border rounded-md py-1.5 pl-10 pr-4 text-sm outline-none focus:border-primary transition-colors"
            />
          </div>

          <div className="flex items-center gap-4">
            {/* Wallet Button */}
            {walletAddress ? (
              <button
                onClick={() => disconnect()}
                title="Click to disconnect Solana wallet"
                className="h-10 px-5 rounded-md border border-primary/30 bg-primary/5 text-primary text-sm font-semibold hover:bg-primary/10 transition flex items-center gap-2"
              >
                <span className="w-2 h-2 rounded-full bg-primary" />
                {walletAddress.slice(0, 4)}...{walletAddress.slice(-4)}
              </button>
            ) : (
              <button
                onClick={() => setShowConnectModal(true)}
                className="h-10 px-5 rounded-md bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition shadow-sm"
              >
                Connect Wallet
              </button>
            )}

            {/* Mobile menu */}
            <button
              className="md:hidden p-2 text-on-surface-variant hover:text-primary"
              onClick={() => setMobileMenuOpen((v) => !v)}
            >
              <MenuIcon />
            </button>
          </div>
        </div>

        {/* Mobile Menu */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-border bg-white py-2">
            {navLinks.map(({ label, path }) => {
              const active = path === '/' ? location.pathname === '/' : location.pathname.startsWith(path);
              return (
                <Link
                  key={path}
                  to={path}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`block w-full text-left px-6 py-3 text-sm font-medium hover:bg-surface-container ${
                    active ? 'text-primary font-semibold' : 'text-foreground'
                  }`}
                >
                  {label}
                </Link>
              );
            })}
          </div>
        )}
      </header>

      {/* ── Page Content ── */}
      <main className="flex-1">
        <Suspense
          fallback={
            <div className="mx-auto max-w-[1280px] px-6 py-24 text-center text-sm text-on-surface-variant">
              Loading Tusk...
            </div>
          }
        >
          <Routes>
            <Route
              path="/"
              element={
                <HomePage
                  agents={liveAgents}
                  stats={platformStats}
                  myReceipts={myReceipts}
                  onInstall={handleInstall}
                  onViewDetails={openAgentDetails}
                />
              }
            />
            <Route
              path="/browse"
              element={
                <div className="mx-auto max-w-[1280px] px-6 py-12">
                  <BrowsePage
                    initialSearch={searchQuery}
                    myReceipts={myReceipts}
                    onInstall={handleInstall}
                    onViewDetails={openAgentDetails}
                  />
                </div>
              }
            />
            <Route
              path="/dashboard"
              element={
                <div className="mx-auto max-w-[1280px] px-6 py-12">
                  <DashboardPage
                    onListNew={() => navigate('/list')}
                    onInstall={handleInstall}
                    onViewDetails={openAgentDetails}
                    myReceipts={myReceipts}
                  />
                </div>
              }
            />
            <Route
              path="/list"
              element={
                <div className="mx-auto max-w-[1280px] px-6 py-12">
                  <ListAgentPage
                    onConnectWallet={() => setShowConnectModal(true)}
                    onSuccess={() => {
                      fetchListedAgents(connection).then(setLiveAgents).catch(console.error);
                      fetchPlatformStats(connection).then(setPlatformStats).catch(console.error);
                      navigate('/browse');
                    }}
                  />
                </div>
              }
            />
            <Route
              path="/agent/:id"
              element={
                <div className="mx-auto max-w-[1280px] px-6 py-12">
                  <AgentDetailsPage
                    agent={selectedAgent}
                    onInstall={handleInstall}
                    onBack={() => navigate('/browse')}
                    myReceipts={myReceipts}
                  />
                </div>
              }
            />
            <Route
              path="/creator/:wallet"
              element={
                <div className="mx-auto max-w-[1280px] px-6 py-12">
                  <CreatorPage
                    onInstall={handleInstall}
                    onViewDetails={openAgentDetails}
                    onBack={() => navigate('/browse')}
                    myReceipts={myReceipts}
                  />
                </div>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </main>

      {/* ── Footer ── */}
      <footer className="border-t border-border mt-auto bg-surface-low">
        <div className="mx-auto max-w-[1280px] px-6 py-12 grid grid-cols-1 md:grid-cols-4 gap-8">
          <div className="md:col-span-1">
            <div className="flex items-center gap-2.5 mb-4">
              <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center">
                <SolanaIcon />
              </div>
              <span className="font-bold text-lg tracking-tight text-foreground">Tusk</span>
            </div>
            <p className="text-sm text-on-surface-variant max-w-xs leading-relaxed">
              Discover the best AI agents and decentralized apps in the Solana ecosystem. Precision engineered for high-speed workflows.
            </p>
            <p className="text-label-mono mt-6 text-primary">© 2026 Tusk. Built on Solana.</p>
          </div>
          <div>
            <h4 className="text-label-caps text-on-surface-variant mb-4">Platform</h4>
            <ul className="space-y-3">
              <li><Link to="/browse" className="text-sm underline-offset-4 hover:underline hover:text-primary">Explore</Link></li>
              <li><Link to="/list" className="text-sm underline-offset-4 hover:underline hover:text-primary">Post an Agent</Link></li>
              <li><Link to="/dashboard" className="text-sm underline-offset-4 hover:underline hover:text-primary">Dashboard</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="text-label-caps text-on-surface-variant mb-4">Resources</h4>
            <ul className="space-y-3">
              <li><a href="https://solana.com/docs" target="_blank" rel="noopener noreferrer" className="text-sm underline-offset-4 hover:underline hover:text-primary">Solana Docs</a></li>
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

      {/* ── Install Modal ── */}
      {showInstallModal && selectedAgent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-white/80 backdrop-blur-sm" onClick={() => setShowInstallModal(false)} />
          <div className="relative bg-white border border-border shadow-[0_8px_40px_-12px_rgba(124,58,237,0.22)] rounded-xl p-8 max-w-md w-full">
            <button
              onClick={() => setShowInstallModal(false)}
              className="absolute top-4 right-4 text-on-surface-variant hover:text-primary transition-colors"
            >
              <XIcon />
            </button>

            <div className="text-center mb-6">
              <img
                src={(selectedAgent as any).imageUrl || (selectedAgent as any).image || `https://api.dicebear.com/7.x/identicon/svg?seed=${selectedAgent.id}&backgroundColor=7c3aed`}
                alt={selectedAgent.name}
                className="w-20 h-20 mx-auto mb-4 rounded-xl object-cover border border-border shadow-sm"
              />
              <h3 className="text-xl font-semibold text-foreground mb-1">{selectedAgent.name}</h3>
              <p className="text-xs font-semibold uppercase text-primary bg-primary/10 px-2.5 py-0.5 rounded inline-block">{selectedAgent.category}</p>
            </div>

            <p className="text-sm text-on-surface-variant text-center mb-8">{selectedAgent.description}</p>

            <div className="bg-surface-container border border-border rounded-lg p-4 mb-8 space-y-3 text-sm">
              <div className="flex items-center justify-between border-b border-border pb-2">
                <span className="text-on-surface-variant font-medium">Price</span>
                <span className="font-semibold text-foreground">
                  {selectedAgent.price && selectedAgent.price !== 'Free'
                    ? `${selectedAgent.price} ${selectedAgent.paymentCurrency || 'SOL'}`
                    : 'Free'}
                </span>
              </div>
              {selectedAgent.websiteUrl && selectedAgent.websiteUrl !== '#' && (
                <div className="flex items-center justify-between border-b border-border pb-2">
                  <span className="text-on-surface-variant font-medium">Website</span>
                  <a
                    href={selectedAgent.websiteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 text-primary hover:underline font-medium"
                  >
                    <GlobeIcon /> VISIT ↗
                  </a>
                </div>
              )}
              {selectedAgent.appInstallUrl && (
                <div className="flex items-center justify-between">
                  <span className="text-on-surface-variant font-medium">App</span>
                  <a
                    href={selectedAgent.appInstallUrl}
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
              {walletAddress ? (
                <>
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
                      ? 'Processing on Solana...'
                      : myReceipts[selectedAgent.id]
                        ? ((selectedAgent.fileDataUrl || selectedAgent.appInstallUrl) ? 'Download Bundle (Owned)' : 'Access Verified ✓')
                        : (!selectedAgent.price || selectedAgent.price === 'Free')
                          ? ((selectedAgent.fileDataUrl || selectedAgent.appInstallUrl) ? 'Claim & Download Agent' : 'Claim Free Access')
                          : `Buy for ${selectedAgent.price} ${selectedAgent.paymentCurrency || 'SOL'}`}
                  </button>
                  {myReceipts[selectedAgent.id] && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = selectedAgent;
                        setShowInstallModal(false);
                        openAgentDetails(target);
                      }}
                      className="w-full h-11 rounded-md border border-primary/30 bg-primary/5 text-primary font-semibold flex items-center justify-center gap-2 hover:bg-primary/10 transition text-sm"
                    >
                      Open in Runner / Install Config →
                    </button>
                  )}
                </>
              ) : (
                <button
                  onClick={() => { setShowInstallModal(false); setShowConnectModal(true); }}
                  className="w-full h-12 rounded-md bg-primary text-primary-foreground font-semibold flex items-center justify-center gap-2 hover:opacity-90 transition"
                >
                  <WalletIcon /> Connect Solana Wallet
                </button>
              )}

              {selectedAgent.websiteUrl && selectedAgent.websiteUrl !== '#' && (
                <a
                  href={selectedAgent.websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full h-12 rounded-md font-semibold flex items-center justify-center gap-2 transition border border-border bg-white text-foreground hover:border-primary/40"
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
function HomePage({
  agents,
  stats,
  myReceipts,
  onInstall,
  onViewDetails,
}: {
  agents: OnChainAgent[];
  stats: PlatformStats;
  myReceipts: Record<string, string>;
  onInstall: (agent: OnChainAgent) => void;
  onViewDetails: (agent: OnChainAgent) => void;
}) {
  const totalReviews = agents.reduce((sum, a) => sum + a.reviewCount, 0);
  const displayAgents = agents.filter((a) => a.status !== 'Delisted').slice(0, 4);

  return (
    <>
      {/* Hero */}
      <section className="relative grid-bg-lg border-b border-border">
        <div className="mx-auto max-w-[1280px] px-6 py-24 text-center">
          <span className="inline-block text-label-mono px-3 py-1 rounded-full bg-primary/10 text-primary border border-primary/20 mb-6">
            LIVE ON SOLANA {SOLANA_NETWORK.toUpperCase()}
          </span>
          <h1 className="text-display mt-2 mb-6 text-foreground">
            Explore Agents<br />
            <span className="text-primary">& Solana Trends</span>
          </h1>
          <p className="mt-6 text-on-surface-variant max-w-2xl mx-auto text-lg leading-relaxed">
            Discover decentralized apps and AI agents across the Solana ecosystem. Buy, sell, and deploy at lightning speed.
          </p>
          <div className="flex flex-wrap justify-center gap-4 mt-10">
            <Link
              to="/browse"
              className="h-12 px-8 rounded-md bg-primary text-primary-foreground font-semibold inline-flex items-center gap-2 hover:opacity-90 transition shadow-sm"
            >
              Explore Agents <ArrowRightIcon />
            </Link>
            <Link
              to="/list"
              className="h-12 px-8 rounded-md border border-primary/30 bg-white font-semibold inline-flex items-center hover:bg-primary/5 transition text-primary"
            >
              List Your Agent
            </Link>
          </div>

          <div className="mt-20 grid grid-cols-1 sm:grid-cols-3 gap-6 max-w-4xl mx-auto">
            {[
              { value: String(stats.deployed ? stats.totalAgentsListed : agents.length), label: 'Listed Agents' },
              { value: String(totalReviews), label: 'Verified Reviews' },
              { value: stats.deployed ? 'Anchor PDA' : 'Devnet Ready', label: 'Settlement Layer' },
            ].map(({ value, label }) => (
              <div key={label} className="bg-white border border-border rounded-xl p-8 shadow-sm hover:border-primary/40 transition-colors">
                <div className="text-4xl font-bold text-primary mb-2">{value}</div>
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
            <p className="mt-3 text-on-surface-variant">Simple, fast, and decentralized on Solana.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {[
              { title: 'Discover', desc: 'Browse AI agents across categories with live on-chain ratings and metadata.' },
              { title: 'Install', desc: 'Connect Phantom or Solflare and claim or purchase agents with SOL receipts.' },
              { title: 'List', desc: 'Publish your own AI agent bundle and metadata directly on Solana with zero listing fee.' },
            ].map(({ title, desc }) => (
              <div key={title} className="bg-white border border-border rounded-xl p-8 hover:-translate-y-1 hover:border-primary/40 transition-all shadow-sm">
                <div className="w-8 h-1 rounded-full bg-primary mb-4" />
                <h3 className="font-semibold text-lg mb-3 text-foreground">{title}</h3>
                <p className="text-sm text-on-surface-variant leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Featured Agents */}
      <section className="py-24 bg-white">
        <div className="mx-auto max-w-[1280px] px-6">
          <div className="flex items-end justify-between mb-10">
            <div>
              <h2 className="text-headline-lg">Featured Agents</h2>
              <p className="mt-2 text-on-surface-variant">Top rated Solana AI agents hand-picked by the community.</p>
            </div>
            <Link
              to="/browse"
              className="hidden sm:inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline underline-offset-4"
            >
              View All <ArrowRightIcon />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {displayAgents.map((agent) => {
              const rating = agent.reviewCount > 0 ? (agent.totalRating / agent.reviewCount).toFixed(1) : 'New';
              const isOwned = Boolean(myReceipts[agent.id]);
              const isPaid = Boolean(agent.price && agent.price !== 'Free' && parseFloat(agent.price) > 0);
              const mode = getAgentDeliveryMode(agent);
              const creatorLabel =
                agent.creator !== 'system'
                  ? `${agent.creator.slice(0, 4)}...${agent.creator.slice(-4)}`
                  : 'Verified Solana';
              return (
                <div
                  key={agent.id}
                  className="bg-white border border-border rounded-xl p-6 shadow-sm hover:shadow-md hover:border-primary/40 transition-all flex flex-col cursor-pointer"
                  onClick={() => onViewDetails(agent)}
                >
                  <div className="flex items-start gap-4 mb-4">
                    <img
                      src={agent.imageUrl}
                      alt={agent.name}
                      className="w-14 h-14 rounded-lg object-cover border border-border bg-surface-container"
                    />
                    <div className="flex-1 min-w-0">
                      <h4 className="font-semibold text-foreground truncate">{agent.name}</h4>
                      <p className="text-xs text-on-surface-variant mb-1 truncate">{creatorLabel}</p>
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

                  <p className="text-sm text-on-surface-variant mb-6 line-clamp-2 leading-relaxed">
                    {agent.description}
                  </p>

                  <div className="flex items-center justify-between mt-auto mb-6 bg-surface-container rounded-md px-3 py-2 border border-border">
                    <div className="flex items-center gap-1 text-primary">
                      <StarIcon />
                      <span className="text-sm font-semibold text-foreground">{rating}</span>
                    </div>
                    <span className="text-xs font-semibold text-primary">
                      {isOwned
                        ? 'Owned ✓'
                        : isPaid
                          ? `${agent.price} ${agent.paymentCurrency || 'SOL'}`
                          : 'Free'}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (isPaid && !isOwned) {
                        onInstall(agent);
                      } else {
                        onViewDetails(agent);
                      }
                    }}
                    className={`w-full h-10 rounded-md text-sm font-semibold flex items-center justify-center gap-2 transition ${
                      isOwned
                        ? 'bg-primary/10 border border-primary/30 text-primary hover:bg-primary/15'
                        : isPaid
                          ? 'bg-primary text-primary-foreground hover:opacity-90'
                          : 'border border-primary/25 bg-primary/5 text-primary hover:bg-primary hover:text-white'
                    }`}
                  >
                    {isOwned
                      ? 'Open / Run ✓'
                      : isPaid
                        ? `Buy • ${agent.price} ${agent.paymentCurrency || 'SOL'}`
                        : mode === 'MCP Plugin'
                          ? 'Install MCP'
                          : mode === 'Hosted AI'
                            ? 'Run Agent'
                            : 'Open Agent'}
                  </button>
                </div>
              );
            })}
          </div>

          <div className="mt-8 text-center sm:hidden">
            <Link
              to="/browse"
              className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline underline-offset-4"
            >
              View All <ArrowRightIcon />
            </Link>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-24 border-t border-border bg-surface-low">
        <div className="mx-auto max-w-4xl px-6 text-center">
          <h2 className="text-headline-lg mb-6">Ready to list your AI agent?</h2>
          <p className="text-on-surface-variant text-lg mb-10 leading-relaxed">
            Join developers publishing on the Solana AI marketplace. List your agent today and reach users across the ecosystem.
          </p>
          <Link
            to="/list"
            className="h-12 px-8 rounded-md bg-primary text-primary-foreground font-semibold inline-flex items-center gap-2 hover:opacity-90 transition shadow-sm"
          >
            List Your Agent Now
          </Link>
        </div>
      </section>
    </>
  );
}

export default App;
