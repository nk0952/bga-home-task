/**
 * Balance controller.
 *
 * GET /api/balance/:address -> confirmed balance for a wallet address.
 *
 * Address validation is strict: only properly-formed compressed secp256k1
 * public keys are accepted. Anything else returns 400.
 */

'use strict';

const { blockchain } = require('../models');
const { sendSuccess, sendError } = require('../utils/response');
const { isValidAddress, sanitizeAddress } = require('../utils/validator');

const getBalance = (req, res) => {
  const address = sanitizeAddress(req.params.address);

  if (!isValidAddress(address)) {
    return sendError(res, 'Invalid wallet address', 400);
  }

  const balance = blockchain.getBalanceOfAddress(address);
  sendSuccess(res, { address, balance });
};

module.exports = { getBalance };
