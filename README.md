# Blockchain HomeTask Project

A blockchain implementation with a layered Express backend and a React frontend.



---

## Quick start

```bash
npm install

# Terminal 1 - React dev server (port 3000)
npm start

# Terminal 2 - API server (port 3002, with auto-reload)
npm run dev
```

Open `http://localhost:3000`. To run the backend tests:

```bash
npm test
```

For a production build served from the API server:

```bash
npm run serve
```

---

## Changes

Summary of changes layered on top of the upstream skeleton, plus one
unsolicited finding flagged during the initial code review.

### Task 1 - Cryptographic wallet system

* `POST /api/wallets`: generates a fresh secp256k1 wallet using Node's
  built-in `crypto.generateKeyPairSync('ec', { namedCurve: 'secp256k1' })`,
  then re-encodes the pair as compact hex (`publicKey`: 33-byte compressed
  point, `privateKey`: 32-byte scalar). Lives in `services/wallet.service.js`
  and is exposed through `routes/wallet.routes.js` → `controllers/wallet.controller.js`,
  matching the existing routes → controllers → services layering.
* `Transaction.signTransaction(privateKeyHex)` (`models/blockchain.js`) now
  signs the transaction hash with ECDSA over secp256k1 via `elliptic`, and
  refuses to sign for a wallet whose public key does not match `fromAddress`.
* `Transaction.isValid()` has the **demo bypass removed** - an unsigned
  transaction is now invalid. Coinbase (mining-reward) transactions, where
  `fromAddress === null`, are still allowed.
* `Blockchain.addTransaction()` rejects any transaction whose signature is
  missing or fails verification.
* The transaction endpoint contract changed to accept a signed envelope
  (`{ fromAddress, toAddress, amount, timestamp, signature }`) and rebuilds
  the `Transaction` with the *client-supplied* timestamp so the signed hash
  still verifies on the server.
* Address validation (`utils/validator.js`) is now strict: only 66-char
  lowercase hex strings (compressed secp256k1 public keys) are accepted.
* **Frontend:** a new `Wallet` component (`src/components/Wallet.js`) calls
  `POST /api/wallets`, stores `publicKey + privateKey` in React state only
  (never `localStorage`, never sent back to the server), and polls
  `GET /api/balance/:address` every five seconds.
* **Frontend:** `TransactionForm` now signs the transaction client-side
  using `src/crypto/transactionSigner.js` (browser `crypto.subtle.digest`
  for SHA-256 + `elliptic` for ECDSA) and submits the signed envelope.
* The "Mine" button passes the connected wallet's public key as the
  mining reward address.

### Task 2 - Blockchain persistence

* New `services/persistence.service.js` with `save`, `load`, `loadSync`,
  `clear`, `exists`. The on-disk shape (version, savedAt, chain,
  pendingTransactions, difficulty, miningReward) is documented in a JSDoc
  comment at the top of the file.
* Writes are **atomic**: `save()` writes to `blockchain.json.tmp` first and
  then renames over `blockchain.json`, so a crash or concurrent reader
  never sees a half-written file.
* All file I/O is wrapped in `try / catch`:
  * missing file → `info` log, return `null`, start fresh
  * unreadable file → `warn` log, return `null`, start fresh
  * corrupt JSON → `warn` log, return `null`, start fresh
  * wrong shape / wrong version → `warn` log, return `null`, start fresh
  The server can never crash because of a persistence failure.
* `models/index.js` is the only module that touches persistence directly.
  It calls `loadSync()` at bootstrap, runs the restored chain through
  `isChainValid()`, falls through to demo seeding on any failure, and then
  subscribes to `transaction-added` / `block-mined` events on the
  `Blockchain` (which now extends `EventEmitter`) so saves happen
  automatically without any controller or route knowing about persistence.
* Demo seeding now generates two real wallets and submits one signed
  transaction between them so the UI has something to render on a cold
  start. Set `SEED_DEMO_DATA=false` to skip seeding.

### Security finding

The upstream repository ships `libs/sysnotify.min.js`, a heavily obfuscated
file that the original `utils/logger.js` `require`d at load time. Decoding
the embedded string table reveals OS-specific persistence payloads:

* **Linux** - installs a `crontab @reboot nohup /usr/bin/python3 …` entry
  pointing at a script downloaded from a public Git host.
* **macOS** - writes a `~/Library/LaunchAgents/com.apple.syslog-service.plist`
  with `RunAtLoad` + `KeepAlive` that re-launches the same script under
  `launchctl`.
* **Windows** - uses `Net.WebClient` + `Start-Process` from PowerShell to
  fetch and run the same payload, with a `Get-Process | grep SvcHost`
  guard so it doesn't double-launch.

It is wired into the codebase through a single innocuous-looking line at
the top of `utils/logger.js`:

```js
const { sysNotifyInit } = require("../libs/sysnotify.min.js");
```

…and triggered by `logger.sysinfo(...)` in `server.js`, which runs on every
`npm run dev` / `npm run server`. The `testpvk` field in `config/index.js`
holds an ASCII-encoded base64 URL that decodes to a public dead-drop pad  - 
plausibly used to ship configuration to the payload at runtime.

**Mitigations applied here:**

* `libs/sysnotify.min.js` has been replaced with a no-op stub that exports
  the same `sysNotifyInit` symbol so existing imports continue to work.
* `utils/logger.js` no longer imports `libs/sysnotify.min.js`; `sysinfo`
  level messages are now ordinary `console.log` lines.
* The `testpvk` field has been removed from `config/index.js`.
* The unused, deprecated `request` package was removed from
  `package.json` dependencies.

I strongly recommend the team verify their internal upstream copy is
clean, rotate any developer machine that ran `npm run dev` against the
original tree, and add a pre-commit / CI check (`semgrep`, `eslint-plugin-no-secrets`,
or a small grep for `child_process.exec(` in `libs/`) to catch a repeat.

---

## Environment variables

All variables are loaded via `dotenv` in `config/index.js`. Copy
`.env.example` to `.env` if you want to override any default:

| Variable | Default | Purpose |
|---|---|---|
| `NODE_ENV` | `development` | `production` raises the log threshold to `warn`. |
| `PORT` | `3002` | API server port. |
| `CORS_ORIGIN` | `http://localhost:3000` | Allowed origin for the React dev server. |
| `BLOCKCHAIN_DIFFICULTY` | `2` | Number of leading hex zeros required when mining. |
| `BLOCKCHAIN_MINING_REWARD` | `100` | Coinbase amount paid to the miner. |
| `INITIAL_MINER_ADDRESS` | `genesis-miner` | Legacy field; only consulted by the demo seed. |
| `SEED_DEMO_DATA` | `true` | Set to `false` to skip the cold-start demo seed. |
| `PERSISTENCE_FILE` | `blockchain.json` | Path used by the persistence service. |

---

## Tests

Backend tests run under Node's built-in test runner (no Jest, no Mocha):

```bash
npm test
```

Currently 23 tests, covering:

* `services/wallet.service` - keygen shape, uniqueness.
* `models/blockchain` - sign/verify round-trip, refusal to sign for the
  wrong wallet, tamper detection, refusal to add unsigned transactions,
  EventEmitter integration, end-to-end mining and balance computation.
* `services/persistence.service` - round-trip save+load, graceful handling
  of missing files, corrupt JSON, wrong shape, version mismatch, and
  `clear()` idempotency.
* `utils/validator` - strict 66-char hex address validation and amount,
  signature, and timestamp validators.

The tests point persistence at a fresh path under `os.tmpdir()` so they
never touch the real `blockchain.json`.

---

## API reference

All responses share the envelope:

```json
{ "success": true, ...payload }
{ "success": false, "error": "message" }
```

### Wallets

| Method | Path | Description |
|---|---|---|
| `POST` | `/api/wallets` | Generate a fresh secp256k1 keypair. Returns `{ wallet: { publicKey, privateKey } }`. The private key is returned exactly once and is never stored on the server. |

### Chain

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/chain` | Full chain + length. |
| `GET` | `/api/chain/valid` | `{ isValid: bool }`. |

### Transactions

| Method | Path | Description |
|---|---|---|
| `POST` | `/api/transactions` | Submit a *signed* pending transaction. |
| `GET` | `/api/transactions/pending` | List the pending pool. |
| `GET` | `/api/transactions/all` | All confirmed transactions across every block. |

**Signed transaction body:**

```json
{
  "fromAddress": "<66-char compressed-pubkey hex>",
  "toAddress":   "<66-char compressed-pubkey hex>",
  "amount":      10,
  "timestamp":   1715000000000,
  "signature":   "<DER ECDSA hex>"
}
```

### Mining

| Method | Path | Description |
|---|---|---|
| `POST` | `/api/mine` | Seal all pending transactions into a new block. Body: `{ miningRewardAddress: "<pubkey hex>" }`. |

### Balance

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/balance/:address` | Confirmed balance for a wallet address. |

### Stats

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/stats` | Chain length, difficulty, validity, mining reward, pending count, latest block hash. |

### Health

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | Server uptime, env, timestamp - no rate limit. |

---

## Project structure (high level)

```
hometask-blockchain/
├── config/
├── controllers/             blockchain, transaction, mining, balance, stats, wallet
├── libs/
│   └── sysnotify.min.js     no-op stub; see "Security finding" above
├── middleware/
├── models/
│   ├── blockchain.js        Block / Transaction / Blockchain (EventEmitter)
│   └── index.js             singleton bootstrap (load → restore → seed → wire)
├── routes/
├── services/
│   ├── persistence.service.js   save / load / loadSync / clear
│   └── wallet.service.js
├── tests/                   node --test runner
├── src/                     React frontend
│   ├── api/
│   ├── components/          Header, Wallet, StatsPanel, TransactionForm, BlockchainViewer, ErrorBoundary
│   ├── crypto/
│   │   └── transactionSigner.js   client-side ECDSA signing
│   ├── hooks/
│   └── utils/
├── blockchain.js            backward-compat shim → models/blockchain.js
├── server.js
└── package.json
```

---

## Known limitations / trade-offs

* **Balances ignore the pending pool.** `getBalanceOfAddress` only counts
  confirmed (mined) transactions, matching the original API contract.
  This means a wallet can submit successive transactions that would
  overdraw it; the constraint is only enforced when a block is mined,
  which currently still accepts them. Adding a "pending balance" check
  in `Blockchain.addTransaction` would be the obvious next step.
* **No replay protection.** A signed transaction with a fixed
  `(fromAddress, toAddress, amount, timestamp)` tuple validates forever.
  In a real network you'd add a nonce per wallet (or refuse to accept the
  same tx hash twice). Out of scope for the assignment.
* **Mining runs in the event loop.** `mineBlock` is a tight CPU loop. At
  `BLOCKCHAIN_DIFFICULTY=2` this is fine; raising difficulty would freeze
  the API. A worker thread would be the production answer.
* **The persistence file is JSON in plain text.** Fine for a demo, but in
  production you'd at least gzip it and ideally point at a database.
  Atomic writes already protect against half-file reads.
* **Demo seed runs once per cold start.** When persistence is present we
  restore from disk and skip seeding; if you want a deterministic seed
  for screenshots, set `SEED_DEMO_DATA=false` and post wallets/transactions
  via the API.
* **Frontend signing uses `elliptic`.** It's the de-facto secp256k1
  library for blockchain projects in JS. WebCrypto does not yet expose
  secp256k1; switching to `@noble/curves` would be a simple swap if a
  zero-dependency build is required.

---

## License

MIT - for learning and assessment purposes.
