/**
 * Wallet controller.
 *
 * Generates a new secp256k1 wallet on demand. The private key is returned
 * to the caller exactly once and is never stored on the server - the
 * frontend is responsible for keeping it in memory for as long as the user
 * needs to sign transactions.
 */

'use strict';

const { generateWallet } = require('../services/wallet.service');
const { sendCreated } = require('../utils/response');
const logger = require('../utils/logger');

/**
 * POST /api/wallets
 *
 * @returns 201 { success: true, wallet: { publicKey, privateKey } }
 */
const createWallet = (req, res, next) => {
  try {
    const wallet = generateWallet();
    logger.info(`Generated wallet: ${wallet.publicKey.slice(0, 16)}...`);
    sendCreated(res, { wallet });
  } catch (err) {
    next(err);
  }
};

module.exports = { createWallet };
