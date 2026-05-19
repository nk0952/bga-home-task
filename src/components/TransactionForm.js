/**
 * TransactionForm component.
 *
 * Builds an unsigned transaction from form input, signs it client-side with
 * the connected wallet's private key, and POSTs the signed envelope to
 * `/api/transactions`. The form is disabled when no wallet is connected.
 *
 * The `fromAddress` field is read-only and tied to the connected wallet --
 * users cannot pretend to send from another address (the server would
 * reject the signature anyway, but this keeps the UI honest).
 */

import React, { useState } from 'react';
import './TransactionForm.css';
import { postSignedTransaction } from '../api/blockchain.api';
import { signTransaction } from '../crypto/transactionSigner';
import { truncateHash } from '../utils/formatters';

const TransactionForm = ({ wallet, onTransactionAdded }) => {
  const [toAddress, setToAddress] = useState('');
  const [amount, setAmount] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [messageKind, setMessageKind] = useState('info');

  const reset = () => {
    setToAddress('');
    setAmount('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage('');

    if (!wallet) {
      setMessageKind('error');
      setMessage('Connect a wallet first.');
      return;
    }
    const numericAmount = parseFloat(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setMessageKind('error');
      setMessage('Amount must be a positive number.');
      return;
    }
    if (!toAddress || toAddress.trim() === wallet.publicKey) {
      setMessageKind('error');
      setMessage('Recipient address must differ from your wallet.');
      return;
    }

    setLoading(true);
    try {
      const unsigned = {
        fromAddress: wallet.publicKey,
        toAddress: toAddress.trim(),
        amount: numericAmount,
        timestamp: Date.now(),
      };
      const signed = await signTransaction(unsigned, wallet.privateKey);
      await postSignedTransaction(signed);

      setMessageKind('success');
      setMessage('Transaction signed and submitted.');
      reset();
      onTransactionAdded && onTransactionAdded();
    } catch (err) {
      setMessageKind('error');
      setMessage(err.message || 'Failed to submit transaction.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="transaction-form">
      <h2 className="panel-title">Create Transaction</h2>

      <form onSubmit={handleSubmit}>
        <div className="form-group">
          <label htmlFor="fromAddress">From (your wallet)</label>
          <input
            type="text"
            id="fromAddress"
            name="fromAddress"
            value={wallet ? truncateHash(wallet.publicKey, 14) : ''}
            placeholder="Generate a wallet to sign transactions"
            readOnly
          />
        </div>

        <div className="form-group">
          <label htmlFor="toAddress">To Address</label>
          <input
            type="text"
            id="toAddress"
            name="toAddress"
            value={toAddress}
            onChange={(e) => setToAddress(e.target.value)}
            placeholder="Recipient public key (66 hex chars)"
            disabled={!wallet || loading}
            required
          />
        </div>

        <div className="form-group">
          <label htmlFor="amount">Amount</label>
          <input
            type="number"
            id="amount"
            name="amount"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="e.g., 10"
            step="0.01"
            min="0"
            disabled={!wallet || loading}
            required
          />
        </div>

        {message && (
          <div className={`form-message ${messageKind}`}>{message}</div>
        )}

        <button
          type="submit"
          className="submit-button"
          disabled={!wallet || loading}
        >
          {loading ? 'Signing & Sending...' : 'Sign & Send'}
        </button>
      </form>
    </div>
  );
};

export default TransactionForm;
