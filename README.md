# TreasuryGuard — Bounded-Authority Agentic Procurement on Celo Mainnet

- **Live Production App:** https://treasuryguard-celo.vercel.app
- **Demo Video (1080p Narrated Walkthrough):** https://github.com/TranDuy-eth/treasuryguard-celo/releases/download/v1.0.0/treasuryguard-demo.mp4
- **GitHub Repository:** https://github.com/TranDuy-eth/treasuryguard-celo

**TreasuryGuard** is an autonomous cross-border contractor treasury and SaaS procurement agent built for **Celo Mainnet (`42220`)**. It combines **Altana Smart Agentic Wallets** (onchain KeyStore session keys, contract allowlists, daily USD₮ spend caps, ERC-8004 agent identity, and 1-tx global session revocation), **Textile FX** instant local-stablecoin corridors (`cNGN`, `wBRL`, `wARS`, `IDRX`, `wMXN`, `wCOP`), **ERC-8021** attribution tagging (`celo_0c1065e6c683`), and **x402** pay-per-request verification.

---

## Named User & Business Problem Solved

- **Named User:** **Minh Nguyen**, Operations Lead at **PixelCraft Studio** (Ho Chi Minh City)
- **Real Job Done:** Automates weekly micro-payouts to remote creative contractors in Nigeria (`cNGN`), Brazil (`wBRL`), Argentina (`wARS`), and Indonesia (`IDRX`) from USD₮ treasury funds on Celo Mainnet without exposing admin private keys to the AI agent runtime.
- **Measurable Savings:**
  - **4.5 hours/week** eliminated from manual OTC FX quotes, bank cutoffs, and multi-sig approval pings.
  - **0.02% (2 bps)** Textile FX taker fee + ~\$0.0005 Celo gas vs **3.8%–5.0%** bank/card FX spreads.
  - **Bounded Custody:** Session keys are locked onchain inside Altana's KeyStore to a daily USD₮ cap, allowlisted targets (`USD₮` + Textile `LimitOrderReactor`), 24h TTL, and an instant 1-tx emergency kill switch (`revokeSession`).

---

## Architecture Overview

```
Human Ops Lead (Admin Signer)
   │
   ├── 1. grantSession() ──▶ Altana KeyStore (0x83b3...7c) + Controller (0x47bA...D6)
   │      • Allowlist: Celo USD₮ (0x4806...3D5e) + Textile LimitOrderReactor (0xa9AA...5b3)
   │      • Daily Spend Cap: 1.50 USD₮ / day + 0.25 CELO relay headroom
   │      • Auto ERC-8004 Identity Registration (0x8004...432)
   │
   ├── 2. Autonomous Execution (Session Key + ERC-8021 Tag `celo_0c1065e6c683`)
   │      ├── Live Textile FX Corridors: GET api.textilecredit.com/tickers + POST /v2/rfq/request
   │      ├── Append ERC-8021 suffix (`@celo/attribution-tags`) to `transactions.swap.data`
   │      └── Settle local stablecoins directly to contractor Payout Wallet
   │
   └── 3. 1-Tx Emergency Kill Switch
          └── revokeSession() ──▶ Monotonically invalidates session key onchain
```

---

## Verified Celo Mainnet Contracts & Identifiers (Chain ID `42220`)

| Component | Address / Identifier |
|---|---|
| Altana Agent Smart Wallet | [`0x5a2E5132001070A7dBce317b53c82f5a8193207F`](https://celoscan.io/address/0x5a2E5132001070A7dBce317b53c82f5a8193207F) |
| Contractor / Payout Wallet | [`0x45351CD73e5ba8a0Ce1e3C395720316b53E2B517`](https://celoscan.io/address/0x45351CD73e5ba8a0Ce1e3C395720316b53E2B517) |
| Loops Attribution Tag (ERC-8021) | `celo_0c1065e6c683` (`["altana", "treasuryguard", "celo_0c1065e6c683"]`) |
| Altana KeyStore | `0x83b30935f36d6ccf9B1ec3b5E47F2866b97cd27c` |
| Altana KeyStoreController | `0x47bA5fc2A5b0CcB24BA3fAC9D4B59400eE9fd1D6` |
| ERC-8004 Identity Registry | `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432` |
| Textile FX LimitOrderReactor | `0xa9AA0a64769cBed4d3B1Ceb4Df01CdE915C235b3` |
| Celo Native USD₮ (6 decimals) | `0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e` |

---

## Quick Start & Verification

### 1. Run the Dashboard Locally
```bash
npm install
npm run build
npm run start
```
Open `http://localhost:3000` to inspect live Celo Mainnet telemetry (`forno.celo.org`), real-time Textile FX corridor quotes (`api.textilecredit.com/tickers`), the interactive ERC-8021 calldata verifier (`POST /api/verify-tx`), and the x402 HTTP `402` challenge inspector (`GET /api/x402/vendor-audit`).

### 2. Run the Full Celo Mainnet Agent Lifecycle
Configure `.env.local` with `ADMIN_PRIVATE_KEY`, fund `0x5a2E5132001070A7dBce317b53c82f5a8193207F` on Celo Mainnet with ~20 CELO (covers KeyStore admin + session registration fees) and USD₮, and execute:
```bash
npm run mainnet:run
```
This executes the full `grantSession` -> tagged execution -> guardrail rejection tests -> optional Textile FX swap -> 1-tx `revokeSession` flow and records verified transaction hashes in [`data/mainnet-proofs.json`](data/mainnet-proofs.json).

---

## API Endpoints

- `GET /api/health` — Live Celo block height, Chainlink CELO/USD feed, and KeyStore registration fee
- `GET /api/live-state` — Live wallet balances, KeyStore key count, ERC-8004 count, and stored proofs
- `GET /api/corridors?amount=25&corridor=cNGN` — Live Textile FX rates, 2 bps fee math, and ERC-8021 calldata suffix
- `POST /api/verify-tx` — Verifies any Celo Mainnet transaction hash via `forno.celo.org` and decodes ERC-8021 attribution tags
- `GET /api/x402/vendor-audit` — Returns x402 v2 Celo Mainnet (`eip155:42220`) USD₮ `402 Payment Required` challenge (and settles via `api.x402.celo.org` when `PAYMENT-SIGNATURE` + `X402_API_KEY` are supplied)
