/**
 * Typed wrappers around `client` for every backend endpoint.
 *
 * Components import these functions instead of calling `client` directly,
 * so URL shapes and request bodies live in one place.
 */

import client from './client';
import ENDPOINTS from './endpoints';

export const fetchChain = () => client.get(ENDPOINTS.CHAIN);

export const fetchChainValidity = () => client.get(ENDPOINTS.CHAIN_VALID);

export const fetchStats = () => client.get(ENDPOINTS.STATS);

export const fetchPendingTransactions = () =>
  client.get(ENDPOINTS.TRANSACTIONS_PENDING);

export const fetchAllTransactions = () =>
  client.get(ENDPOINTS.TRANSACTIONS_ALL);

/**
 * Submits a transaction that has already been signed on the client.
 *
 * @param {object} signedTx
 * @param {string} signedTx.fromAddress
 * @param {string} signedTx.toAddress
 * @param {number} signedTx.amount
 * @param {number} signedTx.timestamp
 * @param {string} signedTx.signature
 */
export const postSignedTransaction = (signedTx) =>
  client.post(ENDPOINTS.TRANSACTIONS, signedTx);

export const mineBlock = (miningRewardAddress) =>
  client.post(ENDPOINTS.MINE, { miningRewardAddress });

export const fetchBalance = (address) =>
  client.get(ENDPOINTS.balance(address));

export const createWallet = () => client.post(ENDPOINTS.WALLETS, {});

export const fetchDashboard = () =>
  Promise.all([fetchChain(), fetchStats()]).then(([chainData, statsData]) => ({
    chainData,
    statsData,
  }));
