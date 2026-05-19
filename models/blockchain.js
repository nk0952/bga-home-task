/**
 * Domain model for the in-memory blockchain.
 *
 * Three classes are exported:
 *   - Block          a mined block (timestamp, transactions, previousHash, nonce, hash)
 *   - Transaction    a value transfer between two wallet addresses, with an ECDSA signature
 *   - Blockchain     the ordered chain of blocks plus a pool of pending transactions
 *
 * Cryptography:
 *   Addresses are secp256k1 public keys in compressed hex form (66 chars).
 *   Signatures are ECDSA DER-encoded hex strings produced by the `elliptic`
 *   library. The same library is used on the frontend so that signing can
 *   happen client-side and the server only ever sees the public key.
 *
 * Events (Blockchain extends EventEmitter):
 *   - 'transaction-added'  fired after a pending transaction is accepted
 *   - 'block-mined'        fired after a block has been mined and appended
 *   The persistence layer subscribes to these events; nothing else should.
 */

'use strict';

const crypto = require('crypto');
const { EventEmitter } = require('events');
const EC = require('elliptic').ec;

const ec = new EC('secp256k1');

// -----------------------------------------------------------------------------
// Block
// -----------------------------------------------------------------------------

class Block {
  /**
   * @param {number} timestamp           Unix ms
   * @param {Transaction[]} transactions Transactions sealed in this block
   * @param {string} previousHash        Hash of the parent block
   */
  constructor(timestamp, transactions, previousHash = '') {
    this.timestamp = timestamp;
    this.transactions = transactions;
    this.previousHash = previousHash;
    this.nonce = 0;
    this.hash = this.calculateHash();
  }

  /**
   * Deterministic SHA-256 of every field that contributes to the block's identity.
   * @returns {string} hex digest
   */
  calculateHash() {
    return crypto
      .createHash('sha256')
      .update(
        this.previousHash +
          this.timestamp +
          JSON.stringify(this.transactions) +
          this.nonce
      )
      .digest('hex');
  }

  /**
   * Proof-of-work: increments `nonce` until the hash begins with `difficulty` zeros.
   * @param {number} difficulty Number of leading hex zeros required.
   */
  mineBlock(difficulty) {
    const target = '0'.repeat(difficulty);
    while (this.hash.substring(0, difficulty) !== target) {
      this.nonce++;
      this.hash = this.calculateHash();
    }
  }

  /**
   * @returns {boolean} true when every transaction in the block validates.
   */
  hasValidTransactions() {
    return this.transactions.every((tx) => tx.isValid());
  }

  /**
   * Rebuilds a Block (with Transaction instances inside) from its serialised form.
   * The original hash/nonce are preserved so the block keeps its identity.
   *
   * @param {object} obj Plain object as produced by JSON.parse(JSON.stringify(block))
   * @returns {Block}
   */
  static fromJSON(obj) {
    const txs = (obj.transactions || []).map((tx) => Transaction.fromJSON(tx));
    const block = new Block(obj.timestamp, txs, obj.previousHash);
    block.nonce = obj.nonce;
    block.hash = obj.hash;
    return block;
  }
}

// -----------------------------------------------------------------------------
// Transaction
// -----------------------------------------------------------------------------

class Transaction {
  /**
   * @param {string|null} fromAddress Public key hex, or null for a coinbase tx
   * @param {string} toAddress        Public key hex
   * @param {number} amount           Positive amount
   * @param {number} [timestamp]      Optional override (used when re-hydrating
   *                                  a signed tx from the client; the client
   *                                  signs the hash including this timestamp,
   *                                  so the server must not generate a fresh one).
   */
  constructor(fromAddress, toAddress, amount, timestamp) {
    this.fromAddress = fromAddress;
    this.toAddress = toAddress;
    this.amount = amount;
    this.timestamp = typeof timestamp === 'number' ? timestamp : Date.now();
    this.signature = '';
  }

  /**
   * Stable SHA-256 over the four immutable fields. The signature signs *this*
   * exact digest, so the field order and concatenation must never change.
   * @returns {string} hex digest
   */
  calculateHash() {
    return crypto
      .createHash('sha256')
      .update(this.fromAddress + this.toAddress + this.amount + this.timestamp)
      .digest('hex');
  }

  /**
   * Signs the transaction hash with the private key of `fromAddress`. The
   * caller must hold the matching private key -- the method refuses to sign
   * for a different wallet.
   *
   * @param {string} privateKeyHex 32-byte secp256k1 private scalar as hex.
   * @throws if the derived public key does not match `fromAddress`.
   */
  signTransaction(privateKeyHex) {
    const key = ec.keyFromPrivate(privateKeyHex, 'hex');
    const derivedPublicKey = key.getPublic(true, 'hex');

    if (derivedPublicKey !== this.fromAddress) {
      throw new Error('Cannot sign a transaction for another wallet.');
    }

    const sig = key.sign(this.calculateHash(), 'base64');
    this.signature = sig.toDER('hex');
  }

  /**
   * @returns {boolean} true when:
   *   - the tx is a coinbase (mining reward, fromAddress=null), OR
   *   - the tx carries a valid ECDSA signature for its current hash.
   *
   * The old `return true` short-circuit for empty signatures has been removed:
   * an unsigned transaction is now invalid.
   */
  isValid() {
    if (this.fromAddress === null) return true;

    if (!this.signature || this.signature.length === 0) {
      return false;
    }

    try {
      const key = ec.keyFromPublic(this.fromAddress, 'hex');
      return key.verify(this.calculateHash(), this.signature);
    } catch (_) {
      return false;
    }
  }

  /**
   * Rebuilds a Transaction from its serialised form, preserving timestamp
   * and signature so the original hash continues to verify.
   * @param {object} obj
   * @returns {Transaction}
   */
  static fromJSON(obj) {
    const tx = new Transaction(
      obj.fromAddress,
      obj.toAddress,
      obj.amount,
      obj.timestamp
    );
    tx.signature = obj.signature || '';
    return tx;
  }
}

// -----------------------------------------------------------------------------
// Blockchain
// -----------------------------------------------------------------------------

class Blockchain extends EventEmitter {
  /**
   * @param {number} [difficulty=2]
   * @param {number} [miningReward=100]
   */
  constructor(difficulty, miningReward) {
    super();
    this.chain = [this.createGenesisBlock()];
    this.difficulty = difficulty || 2;
    this.pendingTransactions = [];
    this.miningReward = miningReward || 100;
  }

  /**
   * @returns {Block} the immutable first block.
   */
  createGenesisBlock() {
    return new Block(0, [], '0');
  }

  /**
   * @returns {Block}
   */
  getLatestBlock() {
    return this.chain[this.chain.length - 1];
  }

  /**
   * Seals all pending transactions into a new block, appends a coinbase
   * reward transaction, mines the block, and emits `block-mined`.
   *
   * @param {string} miningRewardAddress Public key (compressed hex) to credit
   */
  minePendingTransactions(miningRewardAddress) {
    const rewardTx = new Transaction(null, miningRewardAddress, this.miningReward);
    this.pendingTransactions.push(rewardTx);

    const block = new Block(
      Date.now(),
      this.pendingTransactions,
      this.getLatestBlock().hash
    );
    block.mineBlock(this.difficulty);

    this.chain.push(block);
    this.pendingTransactions = [];

    this.emit('block-mined', block);
  }

  /**
   * Validates a transaction and adds it to the pending pool. Rejects:
   *   - missing addresses
   *   - non-positive amount
   *   - unsigned transactions
   *   - transactions whose signature does not verify against `fromAddress`
   *
   * On success emits `transaction-added` with the accepted transaction.
   *
   * @param {Transaction} transaction
   * @throws {Error} on any validation failure
   */
  addTransaction(transaction) {
    if (!transaction.fromAddress || !transaction.toAddress) {
      throw new Error('Transaction must include from and to address.');
    }

    if (typeof transaction.amount !== 'number' || transaction.amount <= 0) {
      throw new Error('Transaction amount must be a positive number.');
    }

    if (!transaction.signature || transaction.signature.length === 0) {
      throw new Error('Transaction must be signed before it can be added.');
    }

    if (!transaction.isValid()) {
      throw new Error('Cannot add invalid transaction to chain.');
    }

    this.pendingTransactions.push(transaction);
    this.emit('transaction-added', transaction);
  }

  /**
   * Walks the chain, summing credits and debits for an address.
   *
   * NOTE: only confirmed (mined) transactions count -- pending transactions
   * are not included. This matches the existing API contract.
   *
   * @param {string} address
   * @returns {number} balance (can be negative)
   */
  getBalanceOfAddress(address) {
    let balance = 0;

    for (const block of this.chain) {
      for (const trans of block.transactions) {
        if (trans.fromAddress === address) balance -= trans.amount;
        if (trans.toAddress === address) balance += trans.amount;
      }
    }

    return balance;
  }

  /**
   * Verifies that every block has:
   *   - valid transactions
   *   - a hash that matches its computed hash
   *   - a `previousHash` pointer that matches the parent's hash
   *
   * @returns {boolean}
   */
  isChainValid() {
    for (let i = 1; i < this.chain.length; i++) {
      const current = this.chain[i];
      const previous = this.chain[i - 1];

      if (!current.hasValidTransactions()) return false;
      if (current.hash !== current.calculateHash()) return false;
      if (current.previousHash !== previous.hash) return false;
    }

    return true;
  }

  /**
   * @returns {Transaction[]} every confirmed transaction across all blocks.
   */
  getAllTransactions() {
    return this.chain.flatMap((block) => block.transactions);
  }

  /**
   * Returns a snapshot suitable for JSON serialisation. The default
   * `JSON.stringify(blockchain)` would also include EventEmitter internals;
   * this method strips them out.
   *
   * @returns {{chain: object[], pendingTransactions: object[], difficulty: number, miningReward: number}}
   */
  toJSON() {
    return {
      chain: this.chain,
      pendingTransactions: this.pendingTransactions,
      difficulty: this.difficulty,
      miningReward: this.miningReward,
    };
  }

  /**
   * Rebuilds a Blockchain from a previously-saved snapshot. Used by the
   * persistence layer.
   *
   * @param {object} state Plain object with chain, pendingTransactions, difficulty, miningReward
   * @returns {Blockchain}
   */
  static fromState(state) {
    const bc = new Blockchain(state.difficulty, state.miningReward);
    bc.chain = (state.chain || []).map((b) => Block.fromJSON(b));
    bc.pendingTransactions = (state.pendingTransactions || []).map((t) =>
      Transaction.fromJSON(t)
    );
    return bc;
  }
}

module.exports = { Blockchain, Block, Transaction };
