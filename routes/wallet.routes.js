/**
 * Wallet routes.
 *
 *   POST /api/wallets   -> generate a fresh secp256k1 key pair
 *
 * Key generation is a CPU-bound write operation that produces fresh
 * randomness on every call, so it sits behind the stricter `writeLimiter`.
 */

'use strict';

const { Router } = require('express');
const { createWallet } = require('../controllers/wallet.controller');
const { writeLimiter } = require('../middleware/rateLimit.middleware');

const router = Router();

router.post('/', writeLimiter, createWallet);

module.exports = router;
