/**
 * Transaction routes.
 *
 *   POST /api/transactions          add a signed pending transaction
 *   GET  /api/transactions/pending  list pending transactions
 *   GET  /api/transactions/all      list all confirmed transactions
 */

'use strict';

const { Router } = require('express');
const {
  addTransaction,
  getPendingTransactions,
  getAllTransactions,
} = require('../controllers/transaction.controller');
const { validateBody } = require('../middleware/validateRequest.middleware');
const { writeLimiter } = require('../middleware/rateLimit.middleware');

const router = Router();

router.post(
  '/',
  writeLimiter,
  validateBody(['fromAddress', 'toAddress', 'amount', 'timestamp', 'signature']),
  addTransaction
);
router.get('/pending', getPendingTransactions);
router.get('/all', getAllTransactions);

module.exports = router;
