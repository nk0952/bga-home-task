/**
 * Lightweight, framework-free validators and sanitisers.
 *
 * Pure functions only: no I/O, no logging. They are called from middleware
 * (validateRequest) and from controllers when finer-grained checks are needed.
 */

'use strict';

const HEX_RE = /^[0-9a-fA-F]+$/;
/** secp256k1 compressed public key: 33 bytes -> 66 hex chars. */
const COMPRESSED_PUBKEY_LEN = 66;

const isNonEmptyString = (value) =>
  typeof value === 'string' && value.trim().length > 0;

/**
 * A wallet address is a 66-character lowercase hex string (compressed
 * secp256k1 public key). We accept any case but lower-case it for storage.
 *
 * @param {unknown} address
 * @returns {boolean}
 */
const isValidAddress = (address) => {
  if (!isNonEmptyString(address)) return false;
  const trimmed = address.trim();
  return trimmed.length === COMPRESSED_PUBKEY_LEN && HEX_RE.test(trimmed);
};

const isValidAmount = (amount) => {
  const parsed = parseFloat(amount);
  return !isNaN(parsed) && isFinite(parsed) && parsed > 0;
};

/**
 * A signature is a DER-encoded ECDSA signature as a hex string. DER signatures
 * for secp256k1 are typically 140-144 hex chars but can be shorter; we
 * therefore only enforce "non-empty hex" here and let the crypto library
 * reject malformed signatures during verification.
 */
const isValidSignature = (signature) =>
  isNonEmptyString(signature) && HEX_RE.test(signature.trim());

const isValidTimestamp = (ts) =>
  typeof ts === 'number' && Number.isFinite(ts) && ts > 0;

const sanitizeAddress = (address) => String(address).trim().toLowerCase();
const sanitizeAmount = (amount) => parseFloat(amount);
const sanitizeSignature = (sig) => String(sig).trim().toLowerCase();

module.exports = {
  isNonEmptyString,
  isValidAddress,
  isValidAmount,
  isValidSignature,
  isValidTimestamp,
  sanitizeAddress,
  sanitizeAmount,
  sanitizeSignature,
};
