import { useState, useRef } from 'react';
import { Transaction } from '@mysten/sui/transactions';
import { useCurrentAccount, useSignAndExecuteTransaction } from '@mysten/dapp-kit';
import { PACKAGE_ID, LISTING_FEE_MIST, getPlatformStoreId } from '../lib/contract';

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
  websiteUrl: string;
  appInstallUrl: string;
  imageUrl: string;
  price: string;
  file: File | null;
}

interface ListAgentPageProps {
  onConnectWallet: () => void;
  onSuccess: () => void;
}

export default function ListAgentPage({ onConnectWallet, onSuccess }: ListAgentPageProps) {
  const account = useCurrentAccount();
  const { mutateAsync: signAndExecute } = useSignAndExecuteTransaction();

  const [step, setStep] = useState(1); // 1 = Details, 2 = Upload, 3 = Review & Pay
  const [form, setForm] = useState<FormData>({
    name: '', description: '', category: 'Analytics',
    websiteUrl: '', appInstallUrl: '', imageUrl: '', price: 'Free', file: null,
  });
  const [dragOver, setDragOver] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [txResult, setTxResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [walrusBlobId, setWalrusBlobId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const set = (key: keyof FormData, value: string | File | null) =>
    setForm((f) => ({ ...f, [key]: value }));

  // ── Step validation ──────────────────────────────────────────────────────
  const step1Valid = form.name.trim().length >= 3 && form.description.trim().length >= 10 && form.category;
  const step2Valid = true; // file is optional (blob_id = metadata JSON)
  const step3Valid = !!account;

  // ── Upload helper for Walrus ─────────────────────────────────────────────
  const uploadToWalrus = async (data: File | string): Promise<string> => {
    let body: any;
    if (data instanceof File) {
      body = data;
    } else {
      body = new Blob([data], { type: 'application/json' });
    }

    const response = await fetch('https://publisher.walrus-testnet.walrus.space/v1/store?epochs=5', {
      method: 'PUT',
      body: body,
    });

    if (!response.ok) {
      throw new Error(`Failed to upload to Walrus network: ${response.statusText}`);
    }

    const result = await response.json();
    const blobId = result.newlyCreated?.blobObject?.blobId ?? result.alreadyCertified?.blobId;
    
    if (!blobId) {
      throw new Error('Walrus upload did not return a blob ID.');
    }
    
    return blobId;
  };

  // ── Submit to chain ──────────────────────────────────────────────────────
  const handleSubmit = async () => {
    if (!account) { onConnectWallet(); return; }
    setSubmitting(true);
    setError(null);
    setUploadStatus(null);

    try {
      let fileBlobId = '';
      if (form.file) {
        setUploadStatus('Uploading agent binary file to Walrus decentralized storage...');
        fileBlobId = await uploadToWalrus(form.file);
      }

      setUploadStatus('Uploading agent metadata to Walrus decentralized storage...');
      const metadata = {
        name: form.name,
        description: form.description,
        imageUrl: form.imageUrl || `https://api.dicebear.com/7.x/identicon/svg?seed=${encodeURIComponent(form.name)}&backgroundColor=3b82f6`,
        websiteUrl: form.websiteUrl,
        appInstallUrl: form.appInstallUrl,
        price: form.price || 'Free',
        fileName: form.file?.name ?? '',
        fileBlobId: fileBlobId,
        category: form.category,
      };
      
      const metadataBlobId = await uploadToWalrus(JSON.stringify(metadata));
      setWalrusBlobId(metadataBlobId);

      setUploadStatus('Please approve the transaction in your wallet...');
      const tx = new Transaction();

      // Split the listing fee from the gas coin
      const [feeCoin] = tx.splitCoins(tx.gas, [LISTING_FEE_MIST]);

      // Get the PlatformStore shared object ID
      const platformStoreId = await getPlatformStoreId();

      let priceMist = 0n;
      tx.moveCall({
        target: `${PACKAGE_ID}::store::list_agent`,
        arguments: [
          tx.object(platformStoreId),
          feeCoin,
          tx.pure.string(form.name),
          tx.pure.string(form.description),
          tx.pure.string(metadata.imageUrl),
          tx.pure.string(metadataBlobId),
          tx.pure.string(form.category),
          tx.pure.u64(priceMist),
        ],
      });

      const result = await signAndExecute({ transaction: tx });
      const digest = 'digest' in result ? result.digest : '';
      setTxResult(digest);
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
        <div className="bg-card border border-border rounded-xl p-10 shadow-sm flex flex-col items-center">
          <div className="w-16 h-16 rounded-full bg-primary/10 text-primary flex items-center justify-center mb-6">
            <CheckIcon />
          </div>
          <h2 className="text-3xl font-semibold text-foreground mb-3">Agent Listed!</h2>
          <p className="text-on-surface-variant mb-8 text-lg">
            Your AI agent has been successfully listed on the Sui Network marketplace with decentralized storage on Walrus.
          </p>
          <div className="w-full bg-surface-container rounded-lg border border-border p-4 mb-4 text-left">
            <p className="text-sm font-medium text-on-surface-variant mb-1">Transaction Digest</p>
            <p className="text-sm text-foreground font-mono break-all">{txResult}</p>
          </div>
          {walrusBlobId && (
            <div className="w-full bg-surface-container rounded-lg border border-border p-4 mb-8 text-left">
              <p className="text-sm font-medium text-on-surface-variant mb-1 flex items-center gap-2">
                Walrus Storage Blob ID
              </p>
              <p className="text-sm text-foreground font-mono break-all mb-4">{walrusBlobId}</p>
              <a
                href={`https://aggregator.walrus-testnet.walrus.space/v1/resolve/${walrusBlobId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm font-medium text-primary hover:underline flex items-center gap-1"
              >
                View JSON on Walrus ↗
              </a>
            </div>
          )}
          <div className="w-full flex flex-col sm:flex-row gap-4">
            <a
              href={`https://suiscan.xyz/testnet/tx/${txResult}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 h-12 rounded-md border border-border bg-card text-foreground font-semibold flex items-center justify-center gap-2 hover:border-primary/40 transition"
            >
              View Explorer ↗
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
        <div className="fixed inset-0 bg-background/80 backdrop-blur-sm z-[100] flex flex-col items-center justify-center p-6 text-center">
          <div className="bg-card border border-border rounded-xl p-8 max-w-md w-full shadow-sm">
            <div className="w-12 h-12 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto mb-4">
              <SpinnerIcon />
            </div>
            <h4 className="text-xl font-semibold text-foreground mb-2">Walrus Storage Upload</h4>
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
          Publish your AI agent on Sui Network.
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

      <div className="bg-card border border-border rounded-xl p-8 shadow-sm">
        {/* ── STEP 1: Details ── */}
        {step === 1 && (
          <div className="space-y-6">
            <h3 className="text-2xl font-semibold text-foreground mb-4">Agent Details</h3>

            <div>
              <label className="block text-sm font-medium text-foreground mb-1.5">Agent Name *</label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => set('name', e.target.value)}
                placeholder="e.g. Nexus Analytics Pro"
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
              <label className="block text-sm font-medium text-foreground mb-1.5">Agent Image URL <span className="text-on-surface-variant">(Optional)</span></label>
              <input
                type="url"
                value={form.imageUrl}
                onChange={(e) => set('imageUrl', e.target.value)}
                placeholder="https://example.com/agent-icon.png"
                className="w-full bg-surface-container border border-border rounded-md px-4 py-3 text-sm text-foreground focus:outline-none focus:border-primary transition-colors placeholder-on-surface-variant"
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
                * Files are stored off-chain on Walrus. The on-chain listing stores metadata only.
              </p>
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
                placeholder="https://apps.apple.com/... or https://play.google.com/..."
                className="w-full bg-surface-container border border-border rounded-md px-4 py-3 text-sm text-foreground focus:outline-none focus:border-primary transition-colors placeholder-on-surface-variant"
              />
              <p className="text-xs text-on-surface-variant mt-1.5">App Store, Google Play, or direct download link</p>
            </div>

            <div className="flex flex-col sm:flex-row gap-4 mt-8">
              <button onClick={() => setStep(1)} className="flex-1 h-12 rounded-md border border-border bg-card text-foreground font-semibold hover:border-primary/40 transition">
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
                src={form.imageUrl || `https://api.dicebear.com/7.x/identicon/svg?seed=${encodeURIComponent(form.name)}&backgroundColor=3b82f6`}
                alt={form.name}
                className="w-20 h-20 rounded-lg object-cover border border-border bg-card flex-shrink-0"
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

            <div className="bg-card border border-border rounded-lg p-5 space-y-3">
              {form.websiteUrl && <SummaryRow label="Website" value={form.websiteUrl} link />}
              {form.appInstallUrl && <SummaryRow label="App Install" value={form.appInstallUrl} link />}
              {form.file && <SummaryRow label="File" value={form.file.name} />}
            </div>

            {!account ? (
              <div className="bg-surface-container border border-border rounded-lg p-8 text-center">
                <p className="text-foreground font-medium mb-4">Connect your wallet to publish.</p>
                <button onClick={onConnectWallet} className="h-12 px-6 rounded-md border border-border bg-card text-foreground font-semibold flex items-center justify-center gap-2 mx-auto hover:border-primary/40 transition">
                  <WalletIcon /> Connect Wallet
                </button>
              </div>
            ) : (
              <div className="bg-surface-container border border-border rounded-lg p-5 flex items-center gap-4">
                <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary">
                  <span className="w-3 h-3 bg-primary rounded-full animate-pulse" />
                </div>
                <div>
                  <p className="text-xs font-medium text-on-surface-variant mb-0.5">Connected Wallet</p>
                  <p className="text-sm font-mono text-foreground font-medium">{account.address.slice(0, 10)}...{account.address.slice(-6)}</p>
                </div>
              </div>
            )}

            {error && (
              <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-4">
                <p className="text-sm font-medium text-destructive">{error}</p>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-4 mt-8">
              <button onClick={() => setStep(2)} disabled={submitting} className="flex-1 h-12 rounded-md border border-border bg-card text-foreground font-semibold hover:border-primary/40 transition disabled:opacity-50">
                Back
              </button>
              <button
                onClick={handleSubmit}
                disabled={submitting || !account}
                className={`flex-[2] h-12 rounded-md font-semibold flex items-center justify-center gap-2 transition-colors ${
                  account && !submitting ? 'bg-primary text-primary-foreground hover:opacity-90' : 'bg-surface-container text-on-surface-variant cursor-not-allowed'
                }`}
              >
                {submitting ? (
                  <><SpinnerIcon /> Publishing...</>
                ) : (
                  <>🚀 Pay 5 SUI & Publish</>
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
