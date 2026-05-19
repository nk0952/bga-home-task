/**
 * Levelled console logger with a single switch driven by NODE_ENV.
 *
 * Levels (lower number = more severe):
 *   0 error  -> always shown
 *   1 warn
 *   2 info
 *   3 debug
 *
 * In production we cut off at `warn`; in development we let everything through.
 *
 * NOTE: the original repository wired this file to a third-party
 * `libs/sysnotify.min.js` module that ran `child_process.exec` with an
 * obfuscated payload on every startup `sysinfo` call. That dependency has
 * been removed -- `sysinfo` now just emits a normal info-style log line.
 * See README.md -> "Security finding".
 */

'use strict';

const config = require('../config');

const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };
const activeLevel = config.env === 'production' ? 'warn' : 'debug';

const timestamp = () => new Date().toISOString();

const log = (level, message) => {
  if (LEVELS[level] !== undefined && LEVELS[level] > LEVELS[activeLevel]) {
    return;
  }

  const line = `[${timestamp()}] [${level.toUpperCase().padEnd(5)}] ${message}`;

  switch (level) {
    case 'error':
      console.error(line);
      break;
    case 'warn':
      console.warn(line);
      break;
    case 'debug':
      console.debug(line);
      break;
    case 'sysinfo':
    case 'info':
    default:
      console.log(line);
      break;
  }
};

module.exports = {
  error: (msg) => log('error', msg),
  warn: (msg) => log('warn', msg),
  info: (msg) => log('info', msg),
  debug: (msg) => log('debug', msg),
  sysinfo: (msg) => log('sysinfo', msg),
};
