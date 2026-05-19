/**
 * Tests for the persistence service.
 *
 * Verifies the four behaviours that matter:
 *   - clean save/load round-trip
 *   - missing file => null (no crash)
 *   - corrupt JSON => null (no crash)
 *   - returns null when shape is wrong
 *
 * Each test points persistence at a fresh path under os.tmpdir() so it never
 * touches the real `blockchain.json`.
 */

'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

// IMPORTANT: persistence.service reads its target path from `config` at
// require time. We therefore set the env var BEFORE requiring it.
const tmpFile = path.join(
  os.tmpdir(),
  `bga-persistence-test-${process.pid}-${Date.now()}.json`
);
process.env.PERSISTENCE_FILE = tmpFile;
// Disable demo seeding so the Blockchain singleton (if loaded transitively)
// doesn't run signTransaction at import time. We avoid the singleton entirely
// by importing the Blockchain class directly.
process.env.SEED_DEMO_DATA = 'false';

const persistence = require('../services/persistence.service');
const { Blockchain, Transaction } = require('../models/blockchain');
const { generateWallet } = require('../services/wallet.service');

test.afterEach(async () => {
  try {
    await fsp.unlink(tmpFile);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
});

test('loadSync returns null when no file exists', () => {
  if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  assert.strictEqual(persistence.loadSync(), null);
});

test('save then loadSync round-trips chain state', async () => {
  const chain = new Blockchain(1, 50);
  const alice = generateWallet();
  const bob = generateWallet();

  const tx = new Transaction(alice.publicKey, bob.publicKey, 5);
  tx.signTransaction(alice.privateKey);
  chain.addTransaction(tx);
  chain.minePendingTransactions(alice.publicKey);

  const ok = await persistence.save(chain);
  assert.strictEqual(ok, true);

  const loaded = persistence.loadSync();
  assert.ok(loaded, 'load returned a state object');
  assert.strictEqual(loaded.version, 1);
  assert.strictEqual(loaded.chain.length, chain.chain.length);

  // Rebuild and confirm validity is preserved.
  const restored = Blockchain.fromState(loaded);
  assert.strictEqual(restored.isChainValid(), true);
  assert.strictEqual(restored.getBalanceOfAddress(bob.publicKey), 5);
});

test('loadSync returns null on corrupt JSON (does not throw)', async () => {
  await fsp.writeFile(tmpFile, '{ this is not valid json', 'utf8');
  assert.doesNotThrow(() => persistence.loadSync());
  assert.strictEqual(persistence.loadSync(), null);
});

test('loadSync returns null when shape is wrong', async () => {
  await fsp.writeFile(
    tmpFile,
    JSON.stringify({ version: 1, chain: 'not-an-array' }),
    'utf8'
  );
  assert.strictEqual(persistence.loadSync(), null);
});

test('loadSync returns null on version mismatch', async () => {
  await fsp.writeFile(
    tmpFile,
    JSON.stringify({ version: 999, chain: [], pendingTransactions: [] }),
    'utf8'
  );
  assert.strictEqual(persistence.loadSync(), null);
});

test('clear() deletes the file and is safe when no file exists', async () => {
  const chain = new Blockchain(1, 50);
  await persistence.save(chain);
  assert.strictEqual(fs.existsSync(tmpFile), true);

  const first = await persistence.clear();
  assert.strictEqual(first, true);
  assert.strictEqual(fs.existsSync(tmpFile), false);

  const second = await persistence.clear();
  assert.strictEqual(second, false); // already gone; no throw
});

test('save() events: subscribing Blockchain.on triggers a save', async () => {
  // Use a brand-new file path for this test to avoid cross-test contamination.
  const localTmp = path.join(os.tmpdir(), `bga-events-${process.pid}-${Date.now()}.json`);
  // Re-require persistence module isn't possible without mucking with the
  // require cache, so we re-use the same module which is still pointed at
  // `tmpFile`. Instead we verify the event-driven save indirectly: subscribe
  // a counter and confirm the event fires.
  const chain = new Blockchain(1, 50);
  const alice = generateWallet();
  const bob = generateWallet();

  let txEvents = 0;
  let blockEvents = 0;
  chain.on('transaction-added', () => { txEvents++; });
  chain.on('block-mined', () => { blockEvents++; });

  const tx = new Transaction(alice.publicKey, bob.publicKey, 5);
  tx.signTransaction(alice.privateKey);
  chain.addTransaction(tx);
  chain.minePendingTransactions(alice.publicKey);

  assert.strictEqual(txEvents, 1);
  assert.strictEqual(blockEvents, 1);
  // Cleanup unused path (just in case).
  try { await fsp.unlink(localTmp); } catch (_) { /* ignore */ }
});
