import { StrictMode, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ConnectionProvider, WalletProvider } from '@solana/wallet-adapter-react';
import { WalletModalProvider } from '@solana/wallet-adapter-react-ui';
import { Toaster } from 'sonner';
import '@solana/wallet-adapter-react-ui/styles.css';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { SOLANA_RPC_URL } from './lib/solana-client.ts';
import './index.css';
import App from './App.tsx';

const queryClient = new QueryClient();

function Root() {
  const wallets = useMemo(() => [], []);

  return (
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <ConnectionProvider endpoint={SOLANA_RPC_URL}>
          <WalletProvider wallets={wallets} autoConnect>
            <WalletModalProvider>
              <ErrorBoundary>
                <BrowserRouter>
                  <App />
                  <Toaster position="bottom-right" richColors />
                </BrowserRouter>
              </ErrorBoundary>
            </WalletModalProvider>
          </WalletProvider>
        </ConnectionProvider>
      </QueryClientProvider>
    </StrictMode>
  );
}

createRoot(document.getElementById('root')!).render(<Root />);
