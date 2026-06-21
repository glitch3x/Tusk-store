import { useState } from 'react';
import { Transaction } from '@mysten/sui/transactions';
import { useSignAndExecuteTransaction } from '@mysten/dapp-kit';
import { PACKAGE_ID, OnChainAgent } from '../lib/contract';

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
  const { mutateAsync: signAndExecute } = useSignAndExecuteTransaction();

  const [form, setForm] = useState({
    name: agent.name,
    description: agent.description,
    websiteUrl: agent.websiteUrl || '',
    appInstallUrl: agent.appInstallUrl || '',
    imageUrl: agent.imageUrl,
    price: agent.price || 'Free',
  });
  
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);

  const set = (key: string, value: string | File | null) =>
    setForm((f) => ({ ...f, [key]: value }));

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
      throw new Error(`Failed to upload to Walrus: ${response.statusText}`);
    }

    const result = await response.json();
    return result.newlyCreated?.blobObject?.blobId ?? result.alreadyCertified?.blobId;
  };

  const handleUpdate = async () => {
    try {
      setSubmitting(true);
      setError(null);

      let fileBlobId = agent.fileBlobId || '';
      let fileName = agent.fileName || '';

      if (file) {
        setUploadStatus(`Uploading new file ${file.name}...`);
        fileBlobId = await uploadToWalrus(file);
        fileName = file.name;
      }

      setUploadStatus('Updating metadata...');
      const metadata = {
        name: form.name,
        description: form.description,
        imageUrl: form.imageUrl,
        websiteUrl: form.websiteUrl,
        appInstallUrl: form.appInstallUrl,
        price: form.price || 'Free',
        fileName,
        fileBlobId,
        category: agent.category, // Keep original
      };
      
      const metadataBlobId = await uploadToWalrus(JSON.stringify(metadata));

      setUploadStatus('Please approve the transaction...');
      const tx = new Transaction();

      let priceMist = 0n;

      tx.moveCall({
        target: `${PACKAGE_ID}::store::update_agent`,
        arguments: [
          tx.object(agent.id),
          tx.pure.string(form.name),
          tx.pure.string(form.description),
          tx.pure.string(form.imageUrl),
          tx.pure.string(metadataBlobId),
          tx.pure.u64(priceMist),
        ],
      });

      await signAndExecute({ transaction: tx });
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
      <div className="absolute inset-0 bg-background/80 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-card border border-border shadow-lg rounded-xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
        <div className="p-6 border-b border-border flex justify-between items-center">
          <h2 className="text-xl font-semibold text-foreground">Edit Agent</h2>
          <button 
            onClick={onClose} 
            className="text-on-surface-variant hover:text-foreground transition-colors p-1"
          >
            <XIcon />
          </button>
        </div>

        <div className="p-6 overflow-y-auto custom-scrollbar bg-card">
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
                className="block w-full text-sm text-foreground file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-medium file:bg-surface-container file:text-foreground hover:file:bg-border transition-colors border border-border rounded-md bg-card p-1"
              />
            </div>
          </div>
        </div>

        <div className="p-6 border-t border-border bg-card">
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
