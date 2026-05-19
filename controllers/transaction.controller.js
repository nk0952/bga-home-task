/**
 * Transaction controller.
 *
 * After the wallet rework, transactions must arrive at this endpoint already
 * signed by the client. The request body therefore carries:
 *
 *   {
 *     fromAddress:  string  (66-char compressed secp256k1 pubkey hex),
 *     toAddress:    string  (66-char compressed secp256k1 pubkey hex),
 *     amount:       number  (> 0),
 *     timestamp:    number  (Unix ms used when the client computed the hash),
 *     signature:    string  (DER-encoded ECDSA hex)
 *   }
 *
 * The server reconstructs the Transaction with the exact timestamp supplied
 * by the client (otherwise the signed hash would not verify) and hands it
 * to `Blockchain.addTransaction`, which enforces signature validity.
 */

'use strict';

const { blockchain, Transaction } = require('../models');
const { sendSuccess, sendCreated, sendError } = require('../utils/response');
const {
  isValidAddress,
  isValidAmount,
  isValidSignature,
  isValidTimestamp,
  sanitizeAddress,
  sanitizeAmount,
  sanitizeSignature,
} = require('../utils/validator');

const addTransaction = (req, res, next) => {
  try {
    const { fromAddress, toAddress, amount, timestamp, signature } = req.body;

    if (!isValidAddress(fromAddress) || !isValidAddress(toAddress)) {
      return sendError(res, 'Invalid wallet address format', 400);
    }
    if (sanitizeAddress(fromAddress) === sanitizeAddress(toAddress)) {
      return sendError(res, 'fromAddress and toAddress must differ', 400);
    }
    if (!isValidAmount(amount)) {
      return sendError(res, 'Amount must be a positive number', 400);
    }
    if (!isValidTimestamp(timestamp)) {
      return sendError(res, 'Timestamp must be a positive number (ms)', 400);
    }
    if (!isValidSignature(signature)) {
      return sendError(res, 'Signature is required and must be hex', 400);
    }

    const transaction = new Transaction(
      sanitizeAddress(fromAddress),
      sanitizeAddress(toAddress),
      sanitizeAmount(amount),
      timestamp
    );
    transaction.signature = sanitizeSignature(signature);

    blockchain.addTransaction(transaction);

    sendCreated(res, {
      message: 'Transaction added to pending pool',
      transaction,
    });
  } catch (err) {
    if (err && /transaction/i.test(err.message)) {
      return sendError(res, err.message, 400);
    }
    next(err);
  }
};

const getPendingTransactions = (req, res) => {
  sendSuccess(res, {
    pendingTransactions: blockchain.pendingTransactions,
    count: blockchain.pendingTransactions.length,
  });
};

const getAllTransactions = (req, res) => {
  const transactions = blockchain.getAllTransactions();
  sendSuccess(res, { transactions, count: transactions.length });
};

module.exports = { addTransaction, getPendingTransactions, getAllTransactions };
