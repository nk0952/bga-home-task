/**
 * Tests for the wallet service + Transaction signing/verification.
 *
 * Runs under Node's built-in test runner:
 *
 *   npm run test:backend
 *
 * These tests exercise the cryptographic guarantees we care about:
 * real signatures, tamper detection, and refusal to add unsigned or
 * mismatched transactions.
 */

'use strict';

const test = require('node:test');
const assert = require('node:assert');

const { generateWallet } = require('../services/wallet.service');
const { Transaction, Blockchain } = require('../models/blockchain');

test('generateWallet returns a 66-char public key and 64-char private key in hex', () => {
  const w = generateWallet();

  assert.match(w.publicKey, /^[0-9a-f]{66}$/);
  assert.match(w.privateKey, /^[0-9a-f]{64}$/);
  // The first byte of a compressed secp256k1 public key is 0x02 or 0x03.
  assert.ok(w.publicKey.startsWith('02') || w.publicKey.startsWith('03'));
});

test('two consecutive generateWallet() calls produce different keys', () => {
  const a = generateWallet();
  const b = generateWallet();
  assert.notStrictEqual(a.publicKey, b.publicKey);
  assert.notStrictEqual(a.privateKey, b.privateKey);
});

test('Transaction.signTransaction + isValid() round-trip', () => {
  const alice = generateWallet();
  const bob = generateWallet();

  const tx = new Transaction(alice.publicKey, bob.publicKey, 42);
  tx.signTransaction(alice.privateKey);

  assert.ok(tx.signature.length > 0, 'signature was set');
  assert.strictEqual(tx.isValid(), true);
});

test('Transaction signed by the wrong key cannot be created (throws)', () => {
  const alice = generateWallet();
  const bob = generateWallet();
  const mallory = generateWallet();

  const tx = new Transaction(alice.publicKey, bob.publicKey, 10);

  assert.throws(
    () => tx.signTransaction(mallory.privateKey),
    /Cannot sign a transaction for another wallet/
  );
});

test('Tampering with the amount after signing invalidates the transaction', () => {
  const alice = generateWallet();
  const bob = generateWallet();

  const tx = new Transaction(alice.publicKey, bob.publicKey, 10);
  tx.signTransaction(alice.privateKey);
  assert.strictEqual(tx.isValid(), true);

  tx.amount = 99999;
  assert.strictEqual(tx.isValid(), false, 'mutated tx should fail verification');
});

test('Unsigned transactions are NOT valid (the old demo bypass is gone)', () => {
  const alice = generateWallet();
  const bob = generateWallet();

  const tx = new Transaction(alice.publicKey, bob.publicKey, 5);
  assert.strictEqual(tx.signature, '');
  assert.strictEqual(tx.isValid(), false);
});

test('Blockchain.addTransaction rejects unsigned transactions', () => {
  const chain = new Blockchain(1, 100);
  const alice = generateWallet();
  const bob = generateWallet();

  const tx = new Transaction(alice.publicKey, bob.publicKey, 5);

  assert.throws(() => chain.addTransaction(tx), /must be signed/);
});

test('Blockchain.addTransaction accepts a properly signed transaction and emits event', () => {
  const chain = new Blockchain(1, 100);
  const alice = generateWallet();
  const bob = generateWallet();

  const tx = new Transaction(alice.publicKey, bob.publicKey, 5);
  tx.signTransaction(alice.privateKey);

  let emitted = null;
  chain.on('transaction-added', (t) => { emitted = t; });

  chain.addTransaction(tx);
  assert.strictEqual(chain.pendingTransactions.length, 1);
  assert.strictEqual(emitted, tx);
});

test('Mining produces a block with a valid coinbase reward + emits block-mined', () => {
  const chain = new Blockchain(1, 100);
  const alice = generateWallet();
  const bob = generateWallet();

  const tx = new Transaction(alice.publicKey, bob.publicKey, 30);
  tx.signTransaction(alice.privateKey);
  chain.addTransaction(tx);

  let mined = null;
  chain.on('block-mined', (b) => { mined = b; });

  chain.minePendingTransactions(alice.publicKey);

  assert.strictEqual(chain.chain.length, 2);
  assert.ok(mined, 'block-mined was emitted');
  // Alice paid 30 to Bob, got 100 reward => 70.
  assert.strictEqual(chain.getBalanceOfAddress(alice.publicKey), 70);
  assert.strictEqual(chain.getBalanceOfAddress(bob.publicKey), 30);
  assert.strictEqual(chain.isChainValid(), true);
});

test('Tampering with a mined transaction invalidates the chain', () => {
  const chain = new Blockchain(1, 100);
  const alice = generateWallet();
  const bob = generateWallet();

  const tx = new Transaction(alice.publicKey, bob.publicKey, 30);
  tx.signTransaction(alice.privateKey);
  chain.addTransaction(tx);
  chain.minePendingTransactions(alice.publicKey);

  // Mutate a confirmed transaction directly in the chain.
  chain.chain[1].transactions[0].amount = 99999;
  assert.strictEqual(chain.isChainValid(), false);
});
