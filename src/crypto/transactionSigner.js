/**
 * Client-side transaction signing.
 *
 * Mirrors the server's hashing scheme so the signature produced here can
 * be verified by `Transaction.isValid()` on the backend without any
 * server-side knowledge of the private key.
 *
 *   serverHash = sha256(fromAddress + toAddress + amount + timestamp)
 *
 * The browser's WebCrypto API provides SHA-256, and `elliptic` provides the
 * secp256k1 ECDSA implementation. Together they let us sign a transaction
 * without sending the private key anywhere.
 */

import EC from 'elliptic';

const ec = new EC.ec('secp256k1');

/**
 * SHA-256 over a UTF-8 string, returned as lowercase hex (matches Node's
 * `crypto.createHash('sha256').update(str).digest('hex')`).
 *
 * @param {string} message
 * @returns {Promise<string>}
 */
const sha256Hex = async (message) => {
  const buffer = new TextEncoder().encode(message);
  const hashBuffer = await window.crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
};

/**
 * Signs an unsigned transaction with the given private key.
 *
 * @param {object} tx        { fromAddress, toAddress, amount, timestamp }
 * @param {string} privateKeyHex 32-byte secp256k1 private scalar as hex.
 * @returns {Promise<object>} the original fields plus `signature`.
 * @throws if the derived public key does not match `tx.fromAddress`.
 */
export const signTransaction = async (tx, privateKeyHex) => {
  const key = ec.keyFromPrivate(privateKeyHex, 'hex');
  if (key.getPublic(true, 'hex') !== tx.fromAddress) {
    throw new Error('Private key does not match the From address.');
  }

  const message = `${tx.fromAddress}${tx.toAddress}${tx.amount}${tx.timestamp}`;
  const hash = await sha256Hex(message);
  const sig = key.sign(hash, 'base64').toDER('hex');

  return { ...tx, signature: sig };
};

/**
 * Derives the compressed-hex public key from a private key. Handy when the
 * UI receives a private key and wants to confirm which address it controls.
 *
 * @param {string} privateKeyHex
 * @returns {string} compressed-hex public key
 */
export const derivePublicKey = (privateKeyHex) => {
  const key = ec.keyFromPrivate(privateKeyHex, 'hex');
  return key.getPublic(true, 'hex');
};
