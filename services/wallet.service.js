/**
 * Wallet service.
 *
 * Generates a fresh secp256k1 key pair using Node's built-in `crypto`
 * primitives, then exports the pair as raw hex strings compatible with
 * the `elliptic` library used elsewhere in this codebase:
 *
 *   - publicKey  : compressed point, 33 bytes => 66 hex chars  (the "address")
 *   - privateKey : raw scalar,        32 bytes => 64 hex chars  (kept client-side)
 *
 * Returning raw bytes (rather than PEM or DER) keeps the wire format small
 * and makes the keys easy to sign with from a browser using `elliptic`.
 */

'use strict';

const crypto = require('crypto');
const EC = require('elliptic').ec;

const ec = new EC('secp256k1');

/**
 * Generates a new secp256k1 wallet.
 *
 * Step 1: produce cryptographically-strong key material with Node's
 * built-in `crypto.generateKeyPairSync`. Step 2: re-encode it to the
 * compact hex form that the rest of the application speaks.
 *
 * @returns {{ publicKey: string, privateKey: string }}
 */
const generateWallet = () => {
  // 1. Use Node's built-in CSPRNG-backed keygen.
  const { privateKey } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'secp256k1',
  });

  // 2. Export as JWK and pull out the raw 32-byte scalar (`d`).
  const jwk = privateKey.export({ format: 'jwk' });
  const rawPrivate = Buffer.from(jwk.d, 'base64url').toString('hex');

  // 3. Derive the compressed public key from the scalar.
  const key = ec.keyFromPrivate(rawPrivate, 'hex');
  const rawPublic = key.getPublic(true, 'hex');

  return {
    publicKey: rawPublic,
    privateKey: rawPrivate,
  };
};

module.exports = { generateWallet };
