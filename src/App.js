/**
 * Root App component.
 *
 * Owns the single source of truth for the connected wallet (it lives here
 * rather than in a context provider because there is only ever one consumer
 * tree). The wallet is `{ publicKey, privateKey }` in memory only -- a page
 * refresh discards it.
 *
 * The "Mine" button uses the connected wallet's public key as the mining
 * reward address. If no wallet is connected we surface a friendly message
 * instead of letting the request fail at the API.
 */

import React, { useState } from 'react';
import './App.css';

import BlockchainViewer from './components/BlockchainViewer';
import TransactionForm from './components/TransactionForm';
import StatsPanel from './components/StatsPanel';
import Header from './components/Header';
import Wallet from './components/Wallet';

import useBlockchain from './hooks/useBlockchain';
import { mineBlock } from './api/blockchain.api';

function App() {
  const { chain, stats, loading, error, refresh } = useBlockchain();
  const [wallet, setWallet] = useState(null);
  const [mineError, setMineError] = useState('');

  const handleMine = async () => {
    setMineError('');
    if (!wallet) {
      setMineError('Generate a wallet first -- the reward needs an address.');
      return;
    }
    try {
      await mineBlock(wallet.publicKey);
      await refresh();
    } catch (err) {
      setMineError(err.message || 'Mining failed.');
    }
  };

  if (loading) {
    return (
      <div className="app-loading">
        <div className="spinner"></div>
        <p>Loading Blockchain...</p>
      </div>
    );
  }

  return (
    <div className="App">
      <Header />
      <div className="app-container">
        {error && (
          <div className="error-banner">
            <p>{error}</p>
          </div>
        )}

        <div className="main-content">
          <div className="left-panel">
            <Wallet wallet={wallet} onWalletChange={setWallet} />
            <StatsPanel stats={stats} onMine={handleMine} />
            {mineError && (
              <div className="error-banner inline-error">{mineError}</div>
            )}
            <TransactionForm wallet={wallet} onTransactionAdded={refresh} />
          </div>

          <div className="right-panel">
            <BlockchainViewer blockchain={chain} />
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;
