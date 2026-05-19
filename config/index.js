/**
 * Centralised application configuration.
 *
 * Every setting is sourced from environment variables (loaded via dotenv)
 * with sensible defaults for local development. Keeping config in one place
 * means routes, models, and middleware never read process.env directly.
 */

require('dotenv').config();

module.exports = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT, 10) || 3002,
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:3000',

  blockchain: {
    difficulty: parseInt(process.env.BLOCKCHAIN_DIFFICULTY, 10) || 2,
    miningReward: parseFloat(process.env.BLOCKCHAIN_MINING_REWARD) || 100,
    /**
     * Address that receives the mining reward when demo data is seeded on a
     * cold start. When persistence restores a saved chain this is ignored.
     */
    initialMinerAddress:
      process.env.INITIAL_MINER_ADDRESS || 'genesis-miner',
  },

  demoData: {
    /**
     * When true, seed two freshly-generated wallets and one signed
     * transaction between them on cold start (no saved chain on disk).
     * Set SEED_DEMO_DATA=false to start with an empty chain instead.
     */
    enabled: process.env.SEED_DEMO_DATA !== 'false',
  },

  persistence: {
    /**
     * Absolute or project-relative path to the JSON file used to persist
     * the blockchain state between restarts.
     */
    file: process.env.PERSISTENCE_FILE || 'blockchain.json',
  },
};
