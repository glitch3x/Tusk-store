import { useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import {
  OnChainAgent,
  PaymentCurrency,
  buildUpdateAgentTransaction,
  updateStoredAgent,
} from '../lib/contract';
import {
  AGENT_RUNTIMES,
  AgentMetadataJson,
  AgentRuntime,
  uploadFileToStorage,
  uploadMetadataJson,
} from '../lib/storage';

const XIcon = () => (
  <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M18 6L6 18M6 6l12 12"/>
  </svg>
);

const SpinnerIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="animate-spin">
    <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
  </svg>
);

interface EditAgentModalProps {
  agent: OnChainAgent;
  onClose: () => void;
  onSuccess: () => void;
}

export default function EditAgentModal({ agent, onClose, onSuccess }: EditAgentModalProps) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();

  const [form, setForm] = useState({
    name: agent.name,
    description: agent.description,
    version: agent.version || '1.0.0',
    featuresText: (agent.features || []).join('\n'),
    runtimes: (agent.runtimes && agent.runtimes.length ? agent.runtimes : ['Web App']) as AgentRuntime[],
    websiteUrl: agent.websiteUrl || '',
    githubUrl: agent.githubUrl || '',
    appInstallUrl: agent.appInstallUrl || '',
    apiEndpoint: agent.apiEndpoint || '',
    installCommand: agent.installCommand || '',
    imageUrl: agent.imageUrl,
    price: agent.price || 'Free',
    paymentCurrency: (agent.paymentCurrency || 'SOL') as PaymentCurrency,
  });

  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);

  const set = (key: string, value: string | File | AgentRuntime[] | null) =>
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

  const handleUpdate = async () => {
    if (!publicKey) {
      setError('Please connect your Solana wallet.');
      return;
    }

    try {
      setSubmitting(true);
      setError(null);

      let fileDataUrl = agent.fileDataUrl || '';
      let fileName = agent.fileName || '';
      let bundleSha256 = agent.bundleSha256;
      let uploadedBundle = undefined;

      if (file) {
        setUploadStatus(`Uploading ${file.name}...`);
        uploadedBundle = await uploadFileToStorage(file);
        fileDataUrl = uploadedBundle.uri;
        fileName = uploadedBundle.fileName;
        bundleSha256 = uploadedBundle.sha256;
      }

      const features = form.featuresText
        .split(/\r?\n|,/)
        .map((s) => s.trim())
        .filter(Boolean);

      const nextVersion = form.version.trim() || '1.0.0';
      const prevVersions = agent.versions || [];
      const versions =
        prevVersions[0]?.version === nextVersion
          ? prevVersions
          : [
              {
                version: nextVersion,
                notes: 'Updated listing metadata',
                releasedAt: new Date().toISOString(),
              },
              ...prevVersions,
            ];

      const metadataPayload: AgentMetadataJson = {
        schemaVersion: '1.0.0',
        name: form.name.trim(),
        description: form.description.trim(),
        category: agent.category,
        image: form.imageUrl.trim(),
        version: nextVersion,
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
        bundle:
          uploadedBundle ||
          (fileDataUrl
            ? {
                uri: fileDataUrl,
                fileName: fileName || 'agent-bundle',
                sizeBytes: 0,
                sha256: bundleSha256,
              }
            : undefined),
        versions,
      };

      setUploadStatus('Publishing updated metadata...');
      const metadataUri = await uploadMetadataJson(metadataPayload);

      setUploadStatus('Please approve the Solana transaction...');
      const tx = await buildUpdateAgentTransaction(connection, publicKey, {
        id: agent.id,
        listingPubkey: agent.listingPubkey,
        name: form.name,
        description: form.description,
        imageUrl: form.imageUrl,
        metadataUri,
        price: form.price || 'Free',
        paymentCurrency: form.paymentCurrency,
      });
      const signature = await sendTransaction(tx, connection);
      await connection.confirmTransaction(signature, 'confirmed');

      if (agent.source !== 'anchor') {
        updateStoredAgent(agent.id, {
          name: form.name,
          description: form.description,
          imageUrl: form.imageUrl,
          metadataUri,
          websiteUrl: form.websiteUrl,
          githubUrl: form.githubUrl,
          appInstallUrl: form.appInstallUrl,
          apiEndpoint: form.apiEndpoint,
          installCommand: form.installCommand,
          version: nextVersion,
          features,
          runtimes: form.runtimes,
          versions,
          price: form.price || 'Free',
          paymentCurrency: form.paymentCurrency,
          fileDataUrl,
          fileName,
          bundleSha256,
        });
      }

      onSuccess();
    } catch (e: any) {
      setError(e?.message ?? 'Transaction failed. Please try again.');
    } finally {
      setSubmitting(false);
      setUploadStatus(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-white/80 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white border border-border shadow-[0_8px_40px_-12px_rgba(124,58,237,0.22)] rounded-xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
        <div className="p-6 border-b border-border flex justify-between items-center">
          <h2 className="text-xl font-semibold text-foreground">Edit Agent</h2>
          <button
            onClick={onClose}
            className="text-on-surface-variant hover:text-primary transition-colors p-1"
          >
            <XIcon />
          </button>
        </div>

        <div className="p-6 overflow-y-auto custom-scrollbar bg-white">
          {error && (
            <div className="mb-6 p-4 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive font-medium text-sm">
              {error}
            </div>
          )}

          <div className="space-y-5">
            <div>
              <label className="block text-sm font-medium text-foreground mb-1.5">Name</label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => set('name', e.target.value)}
                className="w-full bg-surface-container border border-border rounded-md px-3 py-2.5 text-sm text-foreground focus:outline-none focus:border-primary transition-colors"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-1.5">Description</label>
              <textarea
                value={form.description}
                onChange={(e) => set('description', e.target.value)}
                rows={3}
                className="w-full bg-surface-container border border-border rounded-md px-3 py-2.5 text-sm text-foreground focus:outline-none focus:border-primary transition-colors resize-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-foreground mb-1.5">Version</label>
                <input
                  type="text"
                  value={form.version}
                  onChange={(e) => set('version', e.target.value)}
                  className="w-full bg-surface-container border border-border rounded-md px-3 py-2.5 text-sm text-foreground focus:outline-none focus:border-primary transition-colors"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-foreground mb-1.5">Price & Currency</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={form.price}
                    onChange={(e) => set('price', e.target.value)}
                    className="flex-1 bg-surface-container border border-border rounded-md px-3 py-2.5 text-sm text-foreground focus:outline-none focus:border-primary transition-colors"
                  />
                  <select
                    value={form.paymentCurrency}
                    onChange={(e) => set('paymentCurrency', e.target.value as PaymentCurrency)}
                    className="bg-surface-container border border-border rounded-md px-2.5 py-2.5 text-sm font-semibold text-foreground focus:outline-none focus:border-primary"
                  >
                    <option value="SOL">SOL</option>
                    <option value="USDC">USDC</option>
                  </select>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-1.5">Supported Runtimes</label>
              <div className="flex flex-wrap gap-1.5">
                {AGENT_RUNTIMES.map((runtime) => {
                  const active = form.runtimes.includes(runtime);
                  return (
                    <button
                      type="button"
                      key={runtime}
                      onClick={() => toggleRuntime(runtime)}
                      className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors ${
                        active
                          ? 'bg-primary border-primary text-primary-foreground'
                          : 'bg-surface-container border-border text-on-surface-variant'
                      }`}
                    >
                      {runtime}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-1.5">Capabilities <span className="text-on-surface-variant font-normal">(one per line)</span></label>
              <textarea
                value={form.featuresText}
                onChange={(e) => set('featuresText', e.target.value)}
                rows={3}
                className="w-full bg-surface-container border border-border rounded-md px-3 py-2.5 text-sm text-foreground focus:outline-none focus:border-primary transition-colors resize-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-1.5">Website URL <span className="text-on-surface-variant font-normal">(Optional)</span></label>
              <input
                type="text"
                value={form.websiteUrl}
                onChange={(e) => set('websiteUrl', e.target.value)}
                className="w-full bg-surface-container border border-border rounded-md px-3 py-2.5 text-sm text-foreground focus:outline-none focus:border-primary transition-colors"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-1.5">GitHub URL <span className="text-on-surface-variant font-normal">(Optional)</span></label>
              <input
                type="text"
                value={form.githubUrl}
                onChange={(e) => set('githubUrl', e.target.value)}
                className="w-full bg-surface-container border border-border rounded-md px-3 py-2.5 text-sm text-foreground focus:outline-none focus:border-primary transition-colors"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-1.5">CLI / Install Command <span className="text-on-surface-variant font-normal">(Optional)</span></label>
              <input
                type="text"
                value={form.installCommand}
                onChange={(e) => set('installCommand', e.target.value)}
                className="w-full bg-surface-container border border-border rounded-md px-3 py-2.5 text-sm font-mono text-foreground focus:outline-none focus:border-primary transition-colors"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-1.5">Agent API Endpoint URL <span className="text-on-surface-variant font-normal">(Optional)</span></label>
              <input
                type="url"
                value={form.apiEndpoint}
                onChange={(e) => set('apiEndpoint', e.target.value)}
                placeholder="https://api.myagent.xyz/v1/chat"
                className="w-full bg-surface-container border border-border rounded-md px-3 py-2.5 text-sm text-foreground focus:outline-none focus:border-primary transition-colors"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-1.5">App Install URL <span className="text-on-surface-variant font-normal">(Optional)</span></label>
              <input
                type="text"
                value={form.appInstallUrl}
                onChange={(e) => set('appInstallUrl', e.target.value)}
                className="w-full bg-surface-container border border-border rounded-md px-3 py-2.5 text-sm text-foreground focus:outline-none focus:border-primary transition-colors"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-1.5">Update File <span className="text-on-surface-variant font-normal">(Optional)</span></label>
              <input
                type="file"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="block w-full text-sm text-foreground file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-medium file:bg-primary/10 file:text-primary hover:file:bg-primary/20 transition-colors border border-border rounded-md bg-white p-1"
              />
            </div>
          </div>
        </div>

        <div className="p-6 border-t border-border bg-white">
          <button
            onClick={handleUpdate}
            disabled={submitting || form.name.trim().length === 0}
            className="w-full h-11 rounded-md bg-primary text-primary-foreground font-semibold flex items-center justify-center gap-2 hover:opacity-90 transition disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting ? (
              <>
                <SpinnerIcon />
                {uploadStatus ? uploadStatus : 'Updating...'}
              </>
            ) : (
              'Save Changes'
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
