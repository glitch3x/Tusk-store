import { useState, useRef } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import {
  PaymentCurrency,
  buildListAgentTransaction,
  getSolscanTxUrl,
  saveListedAgent,
  OnChainAgent,
} from '../lib/contract';
import {
  AGENT_RUNTIMES,
  AgentBundleInfo,
  AgentMetadataJson,
  AgentRuntime,
  getStorageModeLabel,
  uploadFileToStorage,
  uploadMetadataJson,
} from '../lib/storage';

// ── Icons ─────────────────────────────────────────────────────────────────────
const CheckIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M20 6 9 17l-5-5"/>
  </svg>
);
const UploadIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
    <polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/>
  </svg>
);
const WalletIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 12V7H5a2 2 0 0 1 0-4h14v4"/>
    <path d="M3 5v14a2 2 0 0 0 2 2h16v-5"/>
    <path d="M18 12a2 2 0 0 0 0 4h4v-4Z"/>
  </svg>
);
const SpinnerIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="animate-spin">
    <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
  </svg>
);

const CATEGORIES = ['Analytics', 'Development', 'Finance', 'Creative', 'Security', 'Research', 'Marketing', 'Support', 'Data', 'Health', 'Education', 'Other'];

interface FormData {
  name: string;
  description: string;
  category: string;
  version: string;
  featuresText: string;
  samplePromptsText: string;
  runtimes: AgentRuntime[];
  websiteUrl: string;
  githubUrl: string;
  appInstallUrl: string;
  apiEndpoint: string;
  installCommand: string;
  imageUrl: string;
  price: string;
  paymentCurrency: PaymentCurrency;
  file: File | null;
}

interface ListAgentPageProps {
  onConnectWallet: () => void;
  onSuccess: () => void;
}

export default function ListAgentPage({ onConnectWallet, onSuccess }: ListAgentPageProps) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const walletAddress = publicKey?.toBase58() ?? null;

  const [step, setStep] = useState(1); // 1 = Details, 2 = Upload, 3 = Review & Pay
  const [form, setForm] = useState<FormData>({
    name: '',
    description: '',
    category: 'Analytics',
    version: '1.0.0',
    featuresText: '',
    samplePromptsText: '',
    runtimes: ['API', 'Web App'],
    websiteUrl: '',
    githubUrl: '',
    appInstallUrl: '',
    apiEndpoint: '',
    installCommand: '',
    imageUrl: '',
    price: 'Free',
    paymentCurrency: 'SOL',
    file: null,
  });
  const [dragOver, setDragOver] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [txResult, setTxResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const set = (key: keyof FormData, value: string | File | AgentRuntime[] | null) =>
    setForm((f) => ({ ...f, [key]: value }));

  const toggleRuntime = (runtime: AgentRuntime) => {
    setForm((f) => {
      const exists = f.runtimes.includes(runtime);
      const next = exists
        ? f.runtimes.filter((r) => r !== runtime)
        : [...f.runtimes, runtime];
      return { ...f, runtimes: next.length ? next : [runtime] };
    });
  };

  // ── Step validation ──────────────────────────────────────────────────────
  const step1Valid = form.name.trim().length >= 3 && form.description.trim().length >= 10 && form.category;

  // ── Submit to Solana ─────────────────────────────────────────────────────
  const handleSubmit = async () => {
    if (!publicKey || !walletAddress) { onConnectWallet(); return; }
    setSubmitting(true);
    setError(null);
    setUploadStatus(null);

    try {
      const imageUrl =
        form.imageUrl.trim() ||
        `https://api.dicebear.com/7.x/identicon/svg?seed=${encodeURIComponent(form.name)}&backgroundColor=7c3aed`;

      let bundle: AgentBundleInfo | undefined;
      if (form.file) {
        setUploadStatus(`Uploading ${form.file.name} to ${getStorageModeLabel()}...`);
        bundle = await uploadFileToStorage(form.file);
      }

      const features = form.featuresText
        .split(/\r?\n|,/)
        .map((s) => s.trim())
        .filter(Boolean);

      const samplePrompts = form.samplePromptsText
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);

      const metadataPayload: AgentMetadataJson = {
        schemaVersion: '1.0.0',
        name: form.name.trim(),
        description: form.description.trim(),
        category: form.category,
        image: imageUrl,
        version: form.version.trim() || '1.0.0',
        paymentCurrency: form.paymentCurrency,
        features,
        runtimes: form.runtimes,
        links: {
          website: form.websiteUrl.trim() || undefined,
          github: form.githubUrl.trim() || undefined,
          appInstall: form.appInstallUrl.trim() || undefined,
          apiEndpoint: form.apiEndpoint.trim() || undefined,
        },
        installCommand: form.installCommand.trim() || undefined,
        samplePrompts,
        bundle,
        versions: [
          {
            version: form.version.trim() || '1.0.0',
            notes: 'Initial release on Tusk',
            releasedAt: new Date().toISOString(),
          },
        ],
      };

      setUploadStatus(`Publishing metadata JSON to ${getStorageModeLabel()}...`);
      const metadataUri = await uploadMetadataJson(metadataPayload);

      setUploadStatus('Please approve the Solana transaction in your wallet...');
      const { transaction: tx, listingPubkey, mode } = await buildListAgentTransaction(connection, publicKey, {
        name: form.name,
        description: form.description,
        imageUrl,
        metadataUri,
        category: form.category,
        price: form.price || 'Free',
        paymentCurrency: form.paymentCurrency,
      });

      const signature = await sendTransaction(tx, connection);
      setUploadStatus('Confirming transaction on Solana...');
      await connection.confirmTransaction(signature, 'confirmed');

      const newAgent: OnChainAgent = {
        id: listingPubkey || signature,
        listingPubkey,
        name: form.name.trim(),
        description: form.description.trim(),
        imageUrl,
        metadataUri,
        category: form.category,
        creator: walletAddress,
        txSignature: signature,
        timestampMs: Date.now(),
        totalRating: 0,
        reviewCount: 0,
        websiteUrl: form.websiteUrl.trim(),
        githubUrl: form.githubUrl.trim(),
        appInstallUrl: form.appInstallUrl.trim(),
        apiEndpoint: form.apiEndpoint.trim(),
        installCommand: form.installCommand.trim(),
        version: metadataPayload.version,
        features,
        samplePrompts,
        runtimes: form.runtimes,
        versions: metadataPayload.versions,
        price: form.price.trim() || 'Free',
        paymentCurrency: form.paymentCurrency,
        status: 'Active',
        fileDataUrl: bundle?.uri || '',
        fileName: bundle?.fileName || '',
        bundleSha256: bundle?.sha256,
        source: mode === 'anchor' ? 'anchor' : 'local',
      };

      if (mode === 'memo') {
        saveListedAgent(newAgent);
      }
      setTxResult(signature);
    } catch (e: any) {
      setError(e?.message ?? 'Transaction failed. Please try again.');
    } finally {
      setSubmitting(false);
      setUploadStatus(null);
    }
  };

  // ── Success screen ───────────────────────────────────────────────────────
  if (txResult) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center">
        <div className="bg-white border border-border rounded-xl p-10 shadow-sm flex flex-col items-center">
          <div className="w-16 h-16 rounded-full bg-primary/10 text-primary flex items-center justify-center mb-6">
            <CheckIcon />
          </div>
          <h2 className="text-3xl font-semibold text-foreground mb-3">Agent Listed!</h2>
          <p className="text-on-surface-variant mb-8 text-lg">
            Your AI agent has been successfully published on the Solana Network marketplace.
          </p>
          <div className="w-full bg-surface-container rounded-lg border border-border p-4 mb-8 text-left">
            <p className="text-sm font-medium text-on-surface-variant mb-1">Solana Transaction Signature</p>
            <p className="text-sm text-foreground font-mono break-all">{txResult}</p>
          </div>
          <div className="w-full flex flex-col sm:flex-row gap-4">
            <a
              href={getSolscanTxUrl(txResult)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 h-12 rounded-md border border-primary/30 bg-white text-primary font-semibold flex items-center justify-center gap-2 hover:bg-primary/5 transition"
            >
              View on Solscan ↗
            </a>
            <button onClick={onSuccess} className="flex-1 h-12 rounded-md bg-primary text-primary-foreground font-semibold hover:opacity-90 transition">
              Browse Agents
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-3xl mx-auto py-8">
      {uploadStatus && (
        <div className="fixed inset-0 bg-white/80 backdrop-blur-sm z-[100] flex flex-col items-center justify-center p-6 text-center">
          <div className="bg-white border border-border rounded-xl p-8 max-w-md w-full shadow-lg">
            <div className="w-12 h-12 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto mb-4">
              <SpinnerIcon />
            </div>
            <h4 className="text-xl font-semibold text-foreground mb-2">Publishing to Solana</h4>
            <p className="text-sm text-on-surface-variant animate-pulse">{uploadStatus}</p>
          </div>
        </div>
      )}

      {/* Page Header */}
      <div className="mb-10 border-b border-border pb-6">
        <h1 className="text-4xl font-semibold text-foreground mb-2">
          List Your Agent
        </h1>
        <p className="text-on-surface-variant text-lg">
          Publish your AI agent on Solana Network.
        </p>
      </div>

      {/* Step Indicator */}
      <div className="flex items-center justify-between gap-2 mb-10 overflow-x-auto pb-4 scrollbar-hide snap-x">
        {[
          { n: 1, label: 'Details' },
          { n: 2, label: 'Upload' },
          { n: 3, label: 'Publish' },
        ].map(({ n, label }, i) => (
          <div key={n} className="flex items-center gap-4 snap-start shrink-0">
            <div className="flex items-center gap-3">
              <button
                onClick={() => n < step && setStep(n)}
                className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-semibold transition-colors
                  ${step === n ? 'bg-primary text-primary-foreground' : ''}
                  ${step > n ? 'bg-primary/20 text-primary hover:bg-primary hover:text-primary-foreground' : ''}
                  ${step < n ? 'bg-surface-container text-on-surface-variant' : ''}`}
              >
                {step > n ? <CheckIcon /> : n}
              </button>
              <span className={`text-sm font-semibold ${step === n ? 'text-foreground' : 'text-on-surface-variant'}`}>
                {label}
              </span>
            </div>
            {i < 2 && <div className={`h-0.5 rounded-full ${step > n ? 'bg-primary w-12 sm:w-24' : 'bg-border w-12 sm:w-24'}`} />}
          </div>
        ))}
      </div>

      <div className="bg-white border border-border rounded-xl p-8 shadow-sm">
        {/* ── STEP 1: Details ── */}
        {step === 1 && (
          <div className="space-y-6">
            <h3 className="text-2xl font-semibold text-foreground mb-4">Agent Details</h3>

            <div>
              <label className="block text-sm font-medium text-foreground mb-2">How Will Buyers Use This Agent?</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { label: 'Hosted AI', desc: 'Runs via API / Chat', runtimes: ['API', 'Web App'] as AgentRuntime[] },
                  { label: 'MCP Plugin', desc: 'For IDEs & Claude', runtimes: ['MCP', 'CLI'] as AgentRuntime[] },
                  { label: 'Bot Bundle', desc: 'Downloadable script', runtimes: ['CLI', 'Solana Agent Kit'] as AgentRuntime[] },
                  { label: 'Web App', desc: 'Hosted dApp URL', runtimes: ['Web App'] as AgentRuntime[] },
                ].map((preset) => {
                  const selected = preset.runtimes.every((r) => form.runtimes.includes(r)) && form.runtimes.length === preset.runtimes.length;
                  return (
                    <button
                      type="button"
                      key={preset.label}
                      onClick={() => set('runtimes', preset.runtimes)}
                      className={`p-3 rounded-lg border text-left transition-colors ${
                        selected
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-border bg-surface-container text-foreground hover:border-primary/40'
                      }`}
                    >
                      <div className="text-xs font-semibold">{preset.label}</div>
                      <div className="text-[11px] text-on-surface-variant mt-0.5">{preset.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-1.5">Agent Name *</label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => set('name', e.target.value)}
                placeholder="e.g. Nexus Solana Pro"
                className="w-full bg-surface-container border border-border rounded-md px-4 py-3 text-sm text-foreground focus:outline-none focus:border-primary transition-colors placeholder-on-surface-variant"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-1.5">Description *</label>
              <textarea
                value={form.description}
                onChange={(e) => set('description', e.target.value)}
                placeholder="Describe what your agent does, its capabilities, and use cases..."
                rows={4}
                className="w-full bg-surface-container border border-border rounded-md px-4 py-3 text-sm text-foreground focus:outline-none focus:border-primary transition-colors resize-none placeholder-on-surface-variant"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-foreground mb-1.5">Category *</label>
                <select
                  value={form.category}
                  onChange={(e) => set('category', e.target.value)}
                  className="w-full bg-surface-container border border-border rounded-md px-4 py-3 text-sm text-foreground focus:outline-none focus:border-primary transition-colors appearance-none cursor-pointer"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-foreground mb-1.5">Price & Currency</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={form.price}
                    onChange={(e) => set('price', e.target.value)}
                    placeholder="Free or 0.25"
                    className="flex-1 bg-surface-container border border-border rounded-md px-4 py-3 text-sm text-foreground focus:outline-none focus:border-primary transition-colors placeholder-on-surface-variant"
                  />
                  <select
                    value={form.paymentCurrency}
                    onChange={(e) => set('paymentCurrency', e.target.value as PaymentCurrency)}
                    className="bg-surface-container border border-border rounded-md px-3 py-3 text-sm font-semibold text-foreground focus:outline-none focus:border-primary cursor-pointer"
                  >
                    <option value="SOL">SOL</option>
                    <option value="USDC">USDC</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-foreground mb-1.5">Version</label>
                <input
                  type="text"
                  value={form.version}
                  onChange={(e) => set('version', e.target.value)}
                  placeholder="1.0.0"
                  className="w-full bg-surface-container border border-border rounded-md px-4 py-3 text-sm text-foreground focus:outline-none focus:border-primary transition-colors placeholder-on-surface-variant"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-foreground mb-1.5">Agent Image URL <span className="text-on-surface-variant">(Optional)</span></label>
                <input
                  type="url"
                  value={form.imageUrl}
                  onChange={(e) => set('imageUrl', e.target.value)}
                  placeholder="https://example.com/agent-icon.png"
                  className="w-full bg-surface-container border border-border rounded-md px-4 py-3 text-sm text-foreground focus:outline-none focus:border-primary transition-colors placeholder-on-surface-variant"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-2">Supported Runtimes</label>
              <div className="flex flex-wrap gap-2">
                {AGENT_RUNTIMES.map((runtime) => {
                  const active = form.runtimes.includes(runtime);
                  return (
                    <button
                      type="button"
                      key={runtime}
                      onClick={() => toggleRuntime(runtime)}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                        active
                          ? 'bg-primary border-primary text-primary-foreground'
                          : 'bg-surface-container border-border text-on-surface-variant hover:border-primary/40'
                      }`}
                    >
                      {runtime}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-1.5">
                Capabilities & Features <span className="text-on-surface-variant">(Optional — one per line)</span>
              </label>
              <textarea
                value={form.featuresText}
                onChange={(e) => set('featuresText', e.target.value)}
                placeholder={'Autonomous Jupiter swap routing\nReal-time Helius webhook triggers\nSupports MCP & CLI execution'}
                rows={3}
                className="w-full bg-surface-container border border-border rounded-md px-4 py-3 text-sm text-foreground focus:outline-none focus:border-primary transition-colors resize-none placeholder-on-surface-variant"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-1.5">
                Starter Prompts for Live Agent Chat <span className="text-on-surface-variant">(Optional — one per line)</span>
              </label>
              <textarea
                value={form.samplePromptsText}
                onChange={(e) => set('samplePromptsText', e.target.value)}
                placeholder={'Audit my Solana wallet activity\nGenerate a weekly DCA strategy'}
                rows={2}
                className="w-full bg-surface-container border border-border rounded-md px-4 py-3 text-sm text-foreground focus:outline-none focus:border-primary transition-colors resize-none placeholder-on-surface-variant"
              />
            </div>

            <button
              onClick={() => step1Valid && setStep(2)}
              disabled={!step1Valid}
              className={`w-full h-12 rounded-md font-semibold mt-6 transition-colors ${
                step1Valid
                  ? 'bg-primary text-primary-foreground hover:opacity-90'
                  : 'bg-surface-container text-on-surface-variant cursor-not-allowed'
              }`}
            >
              Continue to Upload
            </button>
          </div>
        )}

        {/* ── STEP 2: Upload ── */}
        {step === 2 && (
          <div className="space-y-6">
            <h3 className="text-2xl font-semibold text-foreground mb-4">Upload & Links</h3>

            <div>
              <label className="block text-sm font-medium text-foreground mb-1.5">
                Agent File <span className="text-on-surface-variant">(Optional — ZIP, PY, JS, EXE)</span>
              </label>
              <div
                className={`relative border-2 border-dashed rounded-lg p-12 text-center cursor-pointer transition-colors ${
                  dragOver ? 'border-primary bg-primary/5' : 'border-border bg-surface-container hover:border-primary/50'
                }`}
                onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault(); setDragOver(false);
                  const f = e.dataTransfer.files[0];
                  if (f) set('file', f);
                }}
                onClick={() => fileRef.current?.click()}
              >
                <input
                  ref={fileRef}
                  type="file"
                  className="hidden"
                  onChange={(e) => e.target.files?.[0] && set('file', e.target.files[0])}
                />
                {form.file ? (
                  <div>
                    <div className="text-4xl mb-3">📦</div>
                    <p className="text-foreground font-semibold text-sm mb-1">{form.file.name}</p>
                    <p className="text-on-surface-variant text-xs">{(form.file.size / 1024).toFixed(1)} KB</p>
                  </div>
                ) : (
                  <div>
                    <div className="flex justify-center mb-4 text-primary">
                      <UploadIcon />
                    </div>
                    <p className="text-foreground font-medium text-sm mb-1">Drag & drop your agent file here</p>
                    <p className="text-on-surface-variant text-xs">or click to browse</p>
                  </div>
                )}
              </div>
              <p className="text-xs text-on-surface-variant mt-2">
                * Bundle & rich JSON metadata are stored via {getStorageModeLabel()}, and the URI is anchored on Solana (`metadata_uri`).
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-1.5">
                GitHub Repository URL <span className="text-on-surface-variant">(Optional)</span>
              </label>
              <input
                type="url"
                value={form.githubUrl}
                onChange={(e) => set('githubUrl', e.target.value)}
                placeholder="https://github.com/org/my-solana-agent"
                className="w-full bg-surface-container border border-border rounded-md px-4 py-3 text-sm text-foreground focus:outline-none focus:border-primary transition-colors placeholder-on-surface-variant"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-1.5">
                CLI / MCP Install Command <span className="text-on-surface-variant">(Optional)</span>
              </label>
              <input
                type="text"
                value={form.installCommand}
                onChange={(e) => set('installCommand', e.target.value)}
                placeholder="npx @tusk/my-agent@latest"
                className="w-full bg-surface-container border border-border rounded-md px-4 py-3 text-sm font-mono text-foreground focus:outline-none focus:border-primary transition-colors placeholder-on-surface-variant"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-1.5">
                Agent API Endpoint URL <span className="text-on-surface-variant">(Optional — enables live in-browser chat)</span>
              </label>
              <input
                type="url"
                value={form.apiEndpoint}
                onChange={(e) => set('apiEndpoint', e.target.value)}
                placeholder="https://api.myagent.xyz/v1/chat"
                className="w-full bg-surface-container border border-border rounded-md px-4 py-3 text-sm text-foreground focus:outline-none focus:border-primary transition-colors placeholder-on-surface-variant"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-1.5">
                Website URL <span className="text-on-surface-variant">(Optional)</span>
              </label>
              <input
                type="url"
                value={form.websiteUrl}
                onChange={(e) => set('websiteUrl', e.target.value)}
                placeholder="https://myagent.xyz"
                className="w-full bg-surface-container border border-border rounded-md px-4 py-3 text-sm text-foreground focus:outline-none focus:border-primary transition-colors placeholder-on-surface-variant"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-1.5">
                App Install Link <span className="text-on-surface-variant">(Optional)</span>
              </label>
              <input
                type="url"
                value={form.appInstallUrl}
                onChange={(e) => set('appInstallUrl', e.target.value)}
                placeholder="https://apps.apple.com/... or https://github.com/..."
                className="w-full bg-surface-container border border-border rounded-md px-4 py-3 text-sm text-foreground focus:outline-none focus:border-primary transition-colors placeholder-on-surface-variant"
              />
              <p className="text-xs text-on-surface-variant mt-1.5">App Store, GitHub release, or direct download link</p>
            </div>

            <div className="flex flex-col sm:flex-row gap-4 mt-8">
              <button onClick={() => setStep(1)} className="flex-1 h-12 rounded-md border border-border bg-white text-foreground font-semibold hover:border-primary/40 transition">
                Back
              </button>
              <button onClick={() => setStep(3)} className="flex-1 h-12 rounded-md bg-primary text-primary-foreground font-semibold hover:opacity-90 transition">
                Review & Publish
              </button>
            </div>
          </div>
        )}

        {/* ── STEP 3: Review & Pay ── */}
        {step === 3 && (
          <div className="space-y-6">
            <h3 className="text-2xl font-semibold text-foreground mb-4">Review & Publish</h3>

            <div className="bg-surface-container border border-border rounded-lg p-5 flex flex-col sm:flex-row items-center sm:items-start gap-5">
              <img
                src={form.imageUrl || `https://api.dicebear.com/7.x/identicon/svg?seed=${encodeURIComponent(form.name)}&backgroundColor=7c3aed`}
                alt={form.name}
                className="w-20 h-20 rounded-lg object-cover border border-border bg-white flex-shrink-0"
              />
              <div className="flex-1 min-w-0 text-center sm:text-left">
                <div className="flex flex-col sm:flex-row items-center gap-3 mb-2">
                  <h4 className="font-semibold text-lg text-foreground">{form.name}</h4>
                  <span className="text-xs font-semibold px-2 py-0.5 bg-primary/10 text-primary rounded">
                    {form.category}
                  </span>
                </div>
                <p className="text-sm text-on-surface-variant line-clamp-2">{form.description}</p>
              </div>
            </div>

            <div className="bg-white border border-border rounded-lg p-5 space-y-3">
              <SummaryRow label="Price" value={form.price === 'Free' || !form.price ? 'Free' : `${form.price} ${form.paymentCurrency}`} />
              <SummaryRow label="Version" value={form.version || '1.0.0'} />
              <SummaryRow label="Runtimes" value={form.runtimes.join(', ')} />
              {form.websiteUrl && <SummaryRow label="Website" value={form.websiteUrl} link />}
              {form.githubUrl && <SummaryRow label="GitHub" value={form.githubUrl} link />}
              {form.appInstallUrl && <SummaryRow label="App Install" value={form.appInstallUrl} link />}
              {form.installCommand && <SummaryRow label="Install CLI" value={form.installCommand} />}
              {form.file && <SummaryRow label="Bundle File" value={`${form.file.name} (${(form.file.size / 1024).toFixed(1)} KB)`} />}
            </div>

            {!walletAddress ? (
              <div className="bg-surface-container border border-border rounded-lg p-8 text-center">
                <p className="text-foreground font-medium mb-4">Connect your Solana wallet to publish.</p>
                <button onClick={onConnectWallet} className="h-12 px-6 rounded-md border border-primary/30 bg-white text-primary font-semibold flex items-center justify-center gap-2 mx-auto hover:bg-primary/5 transition">
                  <WalletIcon /> Connect Wallet
                </button>
              </div>
            ) : (
              <div className="bg-surface-container border border-border rounded-lg p-5 flex items-center gap-4">
                <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary">
                  <span className="w-3 h-3 bg-primary rounded-full animate-pulse" />
                </div>
                <div>
                  <p className="text-xs font-medium text-on-surface-variant mb-0.5">Connected Solana Wallet</p>
                  <p className="text-sm font-mono text-foreground font-medium">{walletAddress.slice(0, 8)}...{walletAddress.slice(-6)}</p>
                </div>
              </div>
            )}

            {error && (
              <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-4">
                <p className="text-sm font-medium text-destructive">{error}</p>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-4 mt-8">
              <button onClick={() => setStep(2)} disabled={submitting} className="flex-1 h-12 rounded-md border border-border bg-white text-foreground font-semibold hover:border-primary/40 transition disabled:opacity-50">
                Back
              </button>
              <button
                onClick={handleSubmit}
                disabled={submitting || !walletAddress}
                className={`flex-[2] h-12 rounded-md font-semibold flex items-center justify-center gap-2 transition-colors ${
                  walletAddress && !submitting ? 'bg-primary text-primary-foreground hover:opacity-90' : 'bg-surface-container text-on-surface-variant cursor-not-allowed'
                }`}
              >
                {submitting ? (
                  <><SpinnerIcon /> Publishing...</>
                ) : (
                  <>🚀 Publish on Solana</>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function SummaryRow({ label, value, link }: { label: string; value: string; link?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2 border-b border-border last:border-0 last:pb-0">
      <span className="text-sm font-medium text-on-surface-variant">{label}</span>
      {link ? (
        <a href={value} target="_blank" rel="noopener noreferrer"
          className="text-sm font-medium text-primary hover:underline truncate max-w-xs text-right">
          {value} ↗
        </a>
      ) : (
        <span className="text-sm font-medium text-foreground truncate max-w-xs text-right">
          {value}
        </span>
      )}
    </div>
  );
}
