/**
 * Mining controller.
 *
 * POST /api/mine -> seals all pending transactions into a new block.
 * The miner's reward address must be a valid wallet address; the client
 * typically passes the public key of the currently-connected wallet.
 */

'use strict';

const { blockchain } = require('../models');
const { sendSuccess, sendError } = require('../utils/response');
const { isValidAddress, sanitizeAddress } = require('../utils/validator');
const logger = require('../utils/logger');

const mineBlock = (req, res, next) => {
  try {
    const raw = req.body.miningRewardAddress;
    if (!isValidAddress(raw)) {
      return sendError(res, 'miningRewardAddress must be a valid wallet address', 400);
    }
    const miningRewardAddress = sanitizeAddress(raw);

    logger.info(`Mining block for reward address: ${miningRewardAddress.slice(0, 16)}...`);
    blockchain.minePendingTransactions(miningRewardAddress);
    logger.info(`Block mined successfully: ${blockchain.getLatestBlock().hash}`);

    sendSuccess(res, {
      message: 'Block mined successfully',
      latestBlock: blockchain.getLatestBlock(),
      chainLength: blockchain.chain.length,
    });
  } catch (err) {
    next(err);
  }
};

module.exports = { mineBlock };
