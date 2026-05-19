/**
 * Persistence service for the in-memory blockchain.
 *
 * Reads and writes the chain state to a single JSON file on disk. The
 * service is intentionally narrow: it knows about file I/O and the wire
 * shape of the JSON document, and nothing about HTTP, controllers, or
 * Express. Hooking it into the rest of the app happens in `models/index.js`
 * by subscribing to events emitted by the Blockchain instance.
 *
 * File shape (version 1):
 * {
 *   "version": 1,
 *   "savedAt": "2026-05-18T17:33:00.000Z",
 *   "chain": [
 *     {
 *       "timestamp": <number>,
 *       "transactions": [
 *         {
 *           "fromAddress": <string|null>,
 *           "toAddress":   <string>,
 *           "amount":      <number>,
 *           "timestamp":   <number>,
 *           "signature":   <string>
 *         },
 *         ...
 *       ],
 *       "previousHash": <string>,
 *       "nonce":        <number>,
 *       "hash":         <string>
 *     },
 *     ...
 *   ],
 *   "pendingTransactions": [ ...same shape as transactions... ],
 *   "difficulty":    <number>,
 *   "miningReward":  <number>
 * }
 *
 * Error handling strategy:
 *   - The server must NEVER crash because of a persistence failure. Every
 *     filesystem call is wrapped in try/catch; failures are logged at
 *     `warn`/`error` and the caller continues with in-memory state.
 *   - `load()` returns `null` for missing file, corrupt JSON, or an
 *     invalid restored chain. Callers treat `null` as "no saved state".
 */

'use strict';

const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');

const config = require('../config');
const logger = require('../utils/logger');

/** Absolute path to the persistence file. */
const FILE_PATH = path.isAbsolute(config.persistence.file)
  ? config.persistence.file
  : path.join(process.cwd(), config.persistence.file);

const CURRENT_VERSION = 1;

/**
 * Atomically writes the blockchain state to disk.
 *
 * Atomicity is achieved by writing to a temporary file first and then
 * renaming it on top of the target - this guarantees that another process
 * (or a crash mid-write) will never see a half-written `blockchain.json`.
 *
 * @param {{toJSON: () => object}} blockchain
 *        Any object exposing a `toJSON()` method that returns the
 *        serialisable snapshot (see file shape above).
 * @returns {Promise<boolean>} true on success, false on (logged) failure.
 */
const save = async (blockchain) => {
  const payload = {
    version: CURRENT_VERSION,
    savedAt: new Date().toISOString(),
    ...blockchain.toJSON(),
  };

  const tmpPath = `${FILE_PATH}.tmp`;

  try {
    await fsp.writeFile(tmpPath, JSON.stringify(payload), 'utf8');
    await fsp.rename(tmpPath, FILE_PATH);
    logger.debug(`Persistence: saved ${payload.chain.length} blocks to ${FILE_PATH}`);
    return true;
  } catch (err) {
    logger.error(`Persistence: failed to save (${err.message})`);
    // Best-effort cleanup of the temp file, ignore any error from this.
    try { await fsp.unlink(tmpPath); } catch (_) { /* ignore */ }
    return false;
  }
};

/**
 * Reads and parses the persistence file.
 *
 * @returns {Promise<object|null>} the parsed state object, or `null` when
 *   no file exists, the file cannot be read, or the JSON is invalid.
 *   Validation that the chain itself is well-formed is the caller's job  - 
 *   we only deal with file I/O and JSON parsing here.
 */
const load = async () => {
  let raw;
  try {
    raw = await fsp.readFile(FILE_PATH, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') {
      logger.info('Persistence: no saved state on disk; starting fresh.');
    } else {
      logger.warn(`Persistence: cannot read ${FILE_PATH} (${err.message}); starting fresh.`);
    }
    return null;
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    logger.warn(`Persistence: ${FILE_PATH} is corrupt JSON (${err.message}); starting fresh.`);
    return null;
  }

  // Shallow shape check - full chain validity is enforced in models/index.js.
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    !Array.isArray(parsed.chain) ||
    !Array.isArray(parsed.pendingTransactions)
  ) {
    logger.warn(`Persistence: ${FILE_PATH} has unexpected shape; starting fresh.`);
    return null;
  }

  if (parsed.version !== CURRENT_VERSION) {
    logger.warn(
      `Persistence: file version ${parsed.version} != ${CURRENT_VERSION}; starting fresh.`
    );
    return null;
  }

  logger.info(`Persistence: loaded ${parsed.chain.length} blocks from ${FILE_PATH}`);
  return parsed;
};

/**
 * Deletes the persistence file if it exists. Used by tests and by an
 * operator who wants a clean restart.
 *
 * @returns {Promise<boolean>} true if the file was deleted, false otherwise
 *   (including "file did not exist"). Never throws.
 */
const clear = async () => {
  try {
    await fsp.unlink(FILE_PATH);
    logger.info(`Persistence: cleared ${FILE_PATH}`);
    return true;
  } catch (err) {
    if (err.code !== 'ENOENT') {
      logger.warn(`Persistence: clear() failed (${err.message})`);
    }
    return false;
  }
};

/**
 * Synchronous existence check - useful for tests.
 * @returns {boolean}
 */
const exists = () => {
  try {
    fs.accessSync(FILE_PATH, fs.constants.F_OK);
    return true;
  } catch {
    return false;
  }
};

/**
 * Synchronous counterpart of `load()`. Used during bootstrap (`models/index.js`)
 * so the singleton Blockchain is fully restored before the HTTP server starts
 * accepting requests. Same return semantics as `load()`.
 *
 * @returns {object|null}
 */
const loadSync = () => {
  let raw;
  try {
    raw = fs.readFileSync(FILE_PATH, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') {
      logger.info('Persistence: no saved state on disk; starting fresh.');
    } else {
      logger.warn(`Persistence: cannot read ${FILE_PATH} (${err.message}); starting fresh.`);
    }
    return null;
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    logger.warn(`Persistence: ${FILE_PATH} is corrupt JSON (${err.message}); starting fresh.`);
    return null;
  }

  if (
    !parsed ||
    typeof parsed !== 'object' ||
    !Array.isArray(parsed.chain) ||
    !Array.isArray(parsed.pendingTransactions)
  ) {
    logger.warn(`Persistence: ${FILE_PATH} has unexpected shape; starting fresh.`);
    return null;
  }

  if (parsed.version !== CURRENT_VERSION) {
    logger.warn(
      `Persistence: file version ${parsed.version} != ${CURRENT_VERSION}; starting fresh.`
    );
    return null;
  }

  logger.info(`Persistence: loaded ${parsed.chain.length} blocks from ${FILE_PATH}`);
  return parsed;
};

module.exports = { save, load, loadSync, clear, exists, FILE_PATH };
