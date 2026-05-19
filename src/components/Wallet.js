/**
 * Wallet component.
 *
 * Lets the user generate a fresh secp256k1 wallet by calling the backend
 * (`POST /api/wallets`). The returned private key is kept ONLY in the
 * parent component's React state - it is never persisted to localStorage
 * or sent back to the server. The public key is treated as the wallet
 * "address" and is used for the balance lookup and as `fromAddress` on
 * signed transactions.
 *
 * The component is intentionally dumb: it receives `wallet` and
 * `onWalletChange` from the parent, so swapping wallets in tests or
 * stories doesn't require touching the component itself.
 */

import React, { useEffect, useState, useCallback } from 'react';
import './Wallet.css';
import { createWallet, fetchBalance } from '../api/blockchain.api';
import { truncateHash } from '../utils/formatters';

const Wallet = ({ wallet, onWalletChange }) => {
  const [busy, setBusy] = useState(false);
  const [balance, setBalance] = useState(null);
  const [error, setError] = useState('');
  const [showPrivate, setShowPrivate] = useState(false);
  const [copied, setCopied] = useState(false);

  const refreshBalance = useCallback(async () => {
    if (!wallet) {
      setBalance(null);
      return;
    }
    try {
      const data = await fetchBalance(wallet.publicKey);
      setBalance(data.balance);
      setError('');
    } catch (err) {
      setError(err.message || 'Failed to load balance.');
    }
  }, [wallet]);

  // Poll balance every 5s while a wallet is connected.
  useEffect(() => {
    refreshBalance();
    if (!wallet) return undefined;
    const id = setInterval(refreshBalance, 5000);
    return () => clearInterval(id);
  }, [wallet, refreshBalance]);

  const handleGenerate = async () => {
    setBusy(true);
    setError('');
    try {
      const data = await createWallet();
      onWalletChange(data.wallet);
      setShowPrivate(false);
    } catch (err) {
      setError(err.message || 'Failed to generate wallet.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyAddress = async () => {
    if (!wallet) return;
    try {
      await navigator.clipboard.writeText(wallet.publicKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* Clipboard API unavailable (e.g. http:// origin) - silently ignore. */
    }
  };

  return (
    <div className="wallet-panel">
      <h2 className="panel-title">Wallet</h2>

      {!wallet ? (
        <div className="wallet-empty">
          <p className="wallet-empty-msg">
            Generate a wallet to send transactions on the chain.
          </p>
          <button
            className="wallet-generate-btn"
            onClick={handleGenerate}
            disabled={busy}
          >
            {busy ? 'Generating…' : 'Generate Wallet'}
          </button>
        </div>
      ) : (
        <div className="wallet-content">
          <div className="wallet-row">
            <span className="wallet-label">Address</span>
            <div className="wallet-value">
              <code title={wallet.publicKey}>
                {truncateHash(wallet.publicKey, 12)}
              </code>
              <button
                type="button"
                className="wallet-copy"
                onClick={handleCopyAddress}
              >
                {copied ? 'Copied!' : 'Copy'}
              </button>
            </div>
          </div>

          <div className="wallet-row">
            <span className="wallet-label">Balance</span>
            <span className="wallet-balance">
              {balance === null ? '…' : balance}
            </span>
          </div>

          <div className="wallet-row wallet-row-stack">
            <div className="wallet-private-header">
              <span className="wallet-label">Private key</span>
              <button
                type="button"
                className="wallet-toggle"
                onClick={() => setShowPrivate((v) => !v)}
              >
                {showPrivate ? 'Hide' : 'Show'}
              </button>
            </div>
            {showPrivate && (
              <code className="wallet-private">{wallet.privateKey}</code>
            )}
            <p className="wallet-private-warning">
              Stored only in memory. Never sent back to the server. Refresh
              this page and the private key is gone.
            </p>
          </div>

          <div className="wallet-actions">
            <button
              type="button"
              className="wallet-generate-btn wallet-generate-btn-secondary"
              onClick={handleGenerate}
              disabled={busy}
            >
              {busy ? 'Generating…' : 'New Wallet'}
            </button>
          </div>
        </div>
      )}

      {error && <div className="wallet-error">{error}</div>}
    </div>
  );
};

export default Wallet;
