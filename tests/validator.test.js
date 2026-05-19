/**
 * Tests for utils/validator.js - the small but security-relevant gatekeeper
 * that decides which strings the API will treat as wallet addresses.
 */

'use strict';

const test = require('node:test');
const assert = require('node:assert');

const {
  isValidAddress,
  isValidAmount,
  isValidSignature,
  isValidTimestamp,
} = require('../utils/validator');

test('isValidAddress accepts a 66-char hex string', () => {
  const pubkey = '02' + 'a'.repeat(64);
  assert.strictEqual(isValidAddress(pubkey), true);
});

test('isValidAddress rejects short / long / non-hex strings', () => {
  assert.strictEqual(isValidAddress(''), false);
  assert.strictEqual(isValidAddress('miner1'), false);
  assert.strictEqual(isValidAddress('0xdeadbeef'), false);
  assert.strictEqual(isValidAddress('z'.repeat(66)), false);
  assert.strictEqual(isValidAddress('a'.repeat(65)), false);
  assert.strictEqual(isValidAddress('a'.repeat(67)), false);
  assert.strictEqual(isValidAddress(null), false);
  assert.strictEqual(isValidAddress(undefined), false);
  assert.strictEqual(isValidAddress(42), false);
});

test('isValidAmount accepts positive finite numbers (and numeric strings)', () => {
  assert.strictEqual(isValidAmount(1), true);
  assert.strictEqual(isValidAmount(0.5), true);
  assert.strictEqual(isValidAmount('10'), true);
});

test('isValidAmount rejects zero, negative, NaN, Infinity, and garbage', () => {
  assert.strictEqual(isValidAmount(0), false);
  assert.strictEqual(isValidAmount(-1), false);
  assert.strictEqual(isValidAmount('abc'), false);
  assert.strictEqual(isValidAmount(Infinity), false);
  assert.strictEqual(isValidAmount(NaN), false);
});

test('isValidSignature requires non-empty hex', () => {
  assert.strictEqual(isValidSignature('abcd1234'), true);
  assert.strictEqual(isValidSignature(''), false);
  assert.strictEqual(isValidSignature('zzzz'), false);
});

test('isValidTimestamp requires a positive number', () => {
  assert.strictEqual(isValidTimestamp(Date.now()), true);
  assert.strictEqual(isValidTimestamp(0), false);
  assert.strictEqual(isValidTimestamp(-1), false);
  assert.strictEqual(isValidTimestamp('123'), false);
});
