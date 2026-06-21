import { useState } from 'react';
import { OnChainAgent, PACKAGE_ID } from '../lib/contract';
import { useCurrentAccount, useSignAndExecuteTransaction } from '@mysten/dapp-kit';
import { Transaction } from '@mysten/sui/transactions';
import { BadgeCheckIcon } from '../App';

interface AgentDetailsPageProps {
  agent: OnChainAgent;
  onInstall: (a: OnChainAgent) => void;
  onBack: () => void;
  receiptId?: string;
}

const StarIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
  </svg>
);

const GlobeIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>
  </svg>
);

const ArrowLeftIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M19 12H5"/><path d="M12 19l-7-7 7-7"/>
  </svg>
);

export default function AgentDetailsPage({ agent, onInstall, onBack, receiptId }: AgentDetailsPageProps) {
  const account = useCurrentAccount();
  const { mutateAsync: signAndExecute } = useSignAndExecuteTransaction();
  const [ratingHover, setRatingHover] = useState(0);
  const [ratingSubmitting, setRatingSubmitting] = useState(false);
  const [hasRated, setHasRated] = useState(false); // simple local state to prevent spam

  const shortAddr = agent.creator !== '0x0' 
    ? `${agent.creator.slice(0, 6)}...${agent.creator.slice(-4)}` 
    : 'System Agent';

  const avgRating = agent.reviewCount > 0 
    ? (agent.totalRating / agent.reviewCount).toFixed(1) 
    : 'New';

  const handleRate = async (score: number) => {
    if (!receiptId || ratingSubmitting) return;
    setRatingSubmitting(true);
    try {
      const tx = new Transaction();
      tx.moveCall({
        target: `${PACKAGE_ID}::store::rate_agent`,
        arguments: [
          tx.object(agent.id),
          tx.object(receiptId),
          tx.pure.u8(score),
        ],
      });
      await signAndExecute({ transaction: tx });
      setHasRated(true);
    } catch (e) {
      console.error('Failed to rate agent:', e);
      alert('Failed to rate agent. Please try again.');
    } finally {
      setRatingSubmitting(false);
    }
  };

  return (
    <div className="w-full py-8 fade-in">
      <button 
        onClick={onBack}
        className="inline-flex items-center gap-2 mb-8 text-sm font-medium text-on-surface-variant hover:text-foreground transition-colors"
      >
        <ArrowLeftIcon /> Back to Browse
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* Main Content (Left) */}
        <div className="lg:col-span-2 space-y-8">
          
          {/* Header Card */}
          <div className="bg-card border border-border rounded-xl p-8 sm:p-10 shadow-sm relative overflow-hidden">
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-6 relative z-10">
              <img 
                src={agent.imageUrl || `https://api.dicebear.com/7.x/identicon/svg?seed=${agent.id}&backgroundColor=3b82f6`} 
                alt={agent.name}
                className="w-32 h-32 rounded-2xl border border-border bg-surface-container object-cover"
              />
              
              <div className="flex-1">
                <div className="flex flex-wrap items-center gap-3 mb-3">
                  <span className="px-2 py-0.5 rounded text-xs font-semibold bg-primary/10 text-primary">
                    {agent.category}
                  </span>
                  <div className="flex items-center gap-1 text-sm font-medium text-foreground bg-surface-container px-2 py-0.5 rounded border border-border">
                    <StarIcon />
                    <span>{avgRating}</span>
                    {agent.reviewCount > 0 && <span className="text-on-surface-variant">({agent.reviewCount})</span>}
                  </div>
                </div>
                
                <h1 className="text-3xl sm:text-4xl font-semibold text-foreground mb-3 tracking-tight flex items-center gap-3 flex-wrap">
                  {agent.name}
                  {(agent.id === 'm1' || agent.id === 'm2' || agent.id === 'm3') && <BadgeCheckIcon className="text-primary w-6 h-6 flex-shrink-0" />}
                </h1>
                <p className="text-sm font-medium text-on-surface-variant">Created by <span className="font-mono text-foreground">{shortAddr}</span></p>
              </div>
            </div>
          </div>

          {/* Description Card */}
          <div className="bg-card border border-border rounded-xl p-8 shadow-sm">
            <h2 className="text-xl font-semibold text-foreground mb-6">About this Agent</h2>
            <div className="prose prose-sm max-w-none">
              <p className="text-on-surface-variant leading-relaxed whitespace-pre-line text-base">
                {agent.description}
              </p>
            </div>
          </div>

          {/* Additional Details placeholders */}
          <div className="bg-card border border-border rounded-xl p-8 shadow-sm">
            <h2 className="text-xl font-semibold text-foreground mb-6">Features & Capabilities</h2>
            <ul className="space-y-4">
              {[
                'Autonomous execution of defined workflows',
                'Seamless on-chain asset management',
                'Advanced data processing and synthesis',
                'Secure decentralized storage integration'
              ].map((feature, i) => (
                <li key={i} className="flex items-center gap-3 text-on-surface-variant font-medium text-sm">
                  <div className="w-2 h-2 rounded-full bg-primary flex-shrink-0" />
                  {feature}
                </li>
              ))}
            </ul>
          </div>

        </div>

        {/* Sidebar (Right) */}
        <div className="lg:col-span-1 space-y-8">
          
          {/* Action Card */}
          <div className="bg-card border border-border rounded-xl p-6 shadow-sm sticky top-24">

            <div className="space-y-4">
              <a
                href={agent.websiteUrl || '#'}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full h-12 rounded-md border border-border bg-card text-foreground font-semibold flex items-center justify-center gap-2 hover:border-primary/40 transition text-sm"
              >
                <GlobeIcon /> Live Website
              </a>
            </div>

            <hr className="border-t border-border my-6" />

            <div className="space-y-4">
              <h3 className="text-sm font-semibold text-foreground mb-4 uppercase tracking-wider">Agent Stats</h3>
              <div className="flex justify-between items-center text-sm font-medium pb-3 border-b border-border">
                <span className="text-on-surface-variant">Downloads</span>
                <span className="text-foreground">1,204</span>
              </div>
              <div className="flex justify-between items-center text-sm font-medium pb-3 border-b border-border">
                <span className="text-on-surface-variant">Version</span>
                <span className="text-foreground">1.0.0</span>
              </div>
              <div className="flex justify-between items-center text-sm font-medium">
                <span className="text-on-surface-variant">Last Updated</span>
                <span className="text-foreground">Just now</span>
              </div>
            </div>

          </div>

          {/* Rating Card (Only for buyers) */}
          {receiptId && (
            <div className="bg-primary/5 border border-primary/20 rounded-xl p-6 shadow-sm sticky top-[450px]">
              <h2 className="text-lg font-semibold text-foreground mb-1">Leave a Review</h2>
              <p className="text-sm font-medium text-on-surface-variant mb-6">How was your experience?</p>
              
              {hasRated ? (
                <div className="bg-primary/10 text-primary p-3 rounded-lg text-center text-sm font-semibold">
                  Thanks! Your review is on-chain.
                </div>
              ) : (
                <div className="flex gap-1 items-center justify-center">
                  {[1, 2, 3, 4, 5].map((score) => (
                    <button
                      key={score}
                      disabled={ratingSubmitting}
                      onMouseEnter={() => setRatingHover(score)}
                      onMouseLeave={() => setRatingHover(0)}
                      onClick={() => handleRate(score)}
                      className="p-1.5 transition-transform hover:-translate-y-1 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0"
                    >
                      <svg 
                        xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" 
                        fill={(ratingHover >= score) ? "currentColor" : "none"} 
                        stroke="currentColor" 
                        strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
                        className="text-primary"
                      >
                        <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
                      </svg>
                    </button>
                  ))}
                </div>
              )}
              {ratingSubmitting && <p className="text-center text-primary text-sm font-medium mt-4 animate-pulse">Submitting...</p>}
            </div>
          )}

        </div>

      </div>
    </div>
  );
}
