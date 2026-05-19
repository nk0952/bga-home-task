/**
 * Singleton Blockchain instance + bootstrap.
 *
 * On startup we try, in order, to:
 *   1. Synchronously load a previously-persisted chain from disk.
 *   2. If the loaded chain validates, restore it in place.
 *   3. Otherwise (no file, corrupt file, invalid chain), seed demo data:
 *      generate two fresh wallets and submit one signed transaction
 *      between them so the UI has something to render.
 *
 * Once the blockchain is live, the persistence layer subscribes to its
 * `transaction-added` and `block-mined` events to keep `blockchain.json`
 * in sync with memory. No controller and no route is allowed to call the
 * persistence service directly.
 *
 * The bootstrap is fully synchronous so that any downstream module that
 * does `const { blockchain } = require('../models')` always sees the
 * fully-prepared instance, never a half-built one.
 */

'use strict';

const config = require('../config');
const logger = require('../utils/logger');
const { Blockchain, Block, Transaction } = require('./blockchain');
const { generateWallet } = require('../services/wallet.service');
const persistence = require('../services/persistence.service');

const blockchain = new Blockchain(
  config.blockchain.difficulty,
  config.blockchain.miningReward
);

/**
 * Mutates the singleton blockchain in place from a previously-saved snapshot.
 * Validates the result; on any failure leaves the blockchain at a fresh
 * genesis state and returns false so the caller can fall through to seeding.
 *
 * @param {object} saved
 * @returns {boolean} true on a clean restore.
 */
const restoreInPlace = (saved) => {
  try {
    const restoredChain = (saved.chain || []).map((b) => Block.fromJSON(b));
    const restoredPending = (saved.pendingTransactions || []).map((t) =>
      Transaction.fromJSON(t)
    );

    blockchain.chain = restoredChain;
    blockchain.pendingTransactions = restoredPending;
    if (typeof saved.difficulty === 'number') blockchain.difficulty = saved.difficulty;
    if (typeof saved.miningReward === 'number') blockchain.miningReward = saved.miningReward;

    if (!blockchain.isChainValid()) {
      logger.warn('Persistence: restored chain failed isChainValid(); starting fresh.');
      blockchain.chain = [blockchain.createGenesisBlock()];
      blockchain.pendingTransactions = [];
      return false;
    }

    logger.info(`Persistence: restored chain (${blockchain.chain.length} blocks)`);
    return true;
  } catch (err) {
    logger.warn(`Persistence: failed to rebuild Blockchain (${err.message}); starting fresh.`);
    blockchain.chain = [blockchain.createGenesisBlock()];
    blockchain.pendingTransactions = [];
    return false;
  }
};

/**
 * Seeds the chain with one mined block containing a single signed
 * transaction between two freshly generated wallets. Runs only on cold
 * starts when `SEED_DEMO_DATA` is not disabled.
 *
 * @returns {{alice: object, bob: object}|null}
 */
const seedDemoData = () => {
  if (!config.demoData.enabled) {
    logger.info('Demo seeding disabled (SEED_DEMO_DATA=false).');
    return null;
  }

  const alice = generateWallet();
  const bob = generateWallet();

  const tx = new Transaction(alice.publicKey, bob.publicKey, 25);
  tx.signTransaction(alice.privateKey);

  blockchain.addTransaction(tx);
  blockchain.minePendingTransactions(alice.publicKey);

  logger.info(
    `Seeded demo data -- alice=${alice.publicKey.slice(0, 16)}... bob=${bob.publicKey.slice(0, 16)}...`
  );
  return { alice, bob };
};

/**
 * Subscribes the persistence layer to the blockchain's events. Persistence
 * never runs synchronously inside a route handler -- the event listeners
 * fire after the relevant mutation has already completed.
 */
const wirePersistence = () => {
  const trigger = (reason) => () => {
    persistence.save(blockchain).catch((err) => {
      logger.error(`Persistence save (${reason}) rejected: ${err.message}`);
    });
  };

  blockchain.on('transaction-added', trigger('transaction-added'));
  blockchain.on('block-mined', trigger('block-mined'));
};

// Bootstrap (synchronous)
const saved = persistence.loadSync();
const restored = saved ? restoreInPlace(saved) : false;
if (!restored) {
  seedDemoData();
  persistence.save(blockchain).catch(() => {});
}
wirePersistence();

module.exports = {
  blockchain,
  Blockchain,
  Block,
  Transaction,
};
