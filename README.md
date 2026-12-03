# TreasuryGuard — Bounded-Authority Agentic Procurement on Celo Mainnet

- **Live Production App:** https://treasuryguard-celo.vercel.app
- **Demo Video (1080p Narrated Walkthrough):** https://github.com/TranDuy-eth/treasuryguard-celo/releases/download/v1.1.0/treasuryguard-demo.mp4
- **GitHub Repository:** https://github.com/TranDuy-eth/treasuryguard-celo
- **ERC-8004 Identity (`#10213`):** https://8004scan.io/agents/celo/10213
- **Altana KeyStore Explorer:** https://explorer.altana.network/account/0x5a2E5132001070A7dBce317b53c82f5a8193207F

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
| ERC-8004 Agent Identity (`#10213`) | [`0x6263382bef64d0a49a309b220b4aee0889540c508b271f7d38387b5cd1548202`](https://celoscan.io/tx/0x6263382bef64d0a49a309b220b4aee0889540c508b271f7d38387b5cd1548202) · [8004scan](https://8004scan.io/agents/celo/10213) |
| Altana KeyStore | `0x83b30935f36d6ccf9B1ec3b5E47F2866b97cd27c` |
| Altana KeyStoreController | `0x47bA5fc2A5b0CcB24BA3fAC9D4B59400eE9fd1D6` |
| ERC-8004 Identity Registry | `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432` |
| Textile FX LimitOrderReactor | `0xa9AA0a64769cBed4d3B1Ceb4Df01CdE915C235b3` |
| Celo Native USD₮ (6 decimals) | `0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e` |

## Verified Celo Mainnet Lifecycle Transactions (Executed Dec 2, 2026)

| Step | Celo Mainnet Tx Hash | ERC-8021 Codes | Block |
|---|---|---|---|
| Tagged Uniswap V3 Swap (`3 CELO → 0.1737 USD₮`) | [`0xb9cfb7a6...4c0f2b4`](https://celoscan.io/tx/0xb9cfb7a6fa6c89b8459c7f4ec2a337fe743266ecf6f6f3373400c0d634c0f2b4) | `celo_0c1065e6c683` | `84325252` |
| Altana KeyStore + Scoped Session Key Grant (`$0.10/day`, allowlist, 24h TTL) | [`0x43c3c326...24fd3d55`](https://celoscan.io/tx/0x43c3c3262fe9d27912efc65ee1a696403279d45bd0018312c2c4774d24fd3d55) | `altana` | `84325719` |
| ERC-8004 Agent Identity Mint (`agentId = 10213`) | [`0x6263382b...1548202`](https://celoscan.io/tx/0x6263382bef64d0a49a309b220b4aee0889540c508b271f7d38387b5cd1548202) | `altana` | `84325739` |
| Session Agent Micro-Payout #1 (`0.03 USD₮`) | [`0xf18a23f0...949e366d`](https://celoscan.io/tx/0xf18a23f0a14db9603c7c3251276b7248bbfc5e646364b14d72e177ef949e366d) | `altana`, `treasuryguard`, `celo_0c1065e6c683` | `84325746` |
| Session Agent Micro-Payout #2 (`0.02 USD₮`) | [`0x5f22b301...d720642`](https://celoscan.io/tx/0x5f22b3018dc671c97c44f882794089b6cd42f14a82ce2cdff9315365ad720642) | `altana`, `treasuryguard`, `celo_0c1065e6c683` | `84325759` |
| 1-Tx Emergency KeyStore `revokeSession` | [`0x0c330f61...677e6007`](https://celoscan.io/tx/0x0c330f6120ff8de33085f0e0ebc1d152fc601174bf60b292b92c504d677e6007) | `altana` | `84325765` |
| Tagged Treasury Sweep (`0.1137 USD₮`) | [`0xab8e77a1...8866192d`](https://celoscan.io/tx/0xab8e77a1672afdcd746153acf31ab21bfce7a29ad7ea9a55f0fd694b8866192d) | `celo_0c1065e6c683` | `84325775` |
| Tagged Gas Refund (`9.179 CELO`) | [`0x89beee15...bcef2e11`](https://celoscan.io/tx/0x89beee15a69b764b180f074453cb281981887bdca3acf7052915c78dbcef2e11) | `celo_0c1065e6c683` | `84325777` |
| Textile FX Corridor Swap (`1.05 USD₮ → 19,392.09 IDRX`) | [`0xd53613f2...4e391b8`](https://celoscan.io/tx/0xd53613f2bab819298bff3f1c6bb2acb26030b65f1a52caf35ae1c0d624e391b8) | `celo_0c1065e6c683` | `84408888` |
| External Contractor Payout (`19,392.09 IDRX → 0x582f...2669`) | [`0x968d723e...2bc8a426`](https://celoscan.io/tx/0x968d723e5f1a877971663cfa83a690c694719d3be7636b4bafa6fefb2bc8a426) | `celo_0c1065e6c683` | `84408895` |
| Surplus Treasury Refund (`3.9000 USD₮ → 0x4535...B517`) | [`0x3f7b1187...41f33f37`](https://celoscan.io/tx/0x3f7b1187695e178d0252c5e62f148862255751254321b2715b58507641f33f37) | `celo_0c1065e6c683` | `84408900` |

All three onchain guardrail blocks (`ExceededSpendLimit`, `UnauthorizedCall`, and post-revoke `key hash ... is unknown`) are archived verbatim in [`data/mainnet-proofs.json`](data/mainnet-proofs.json).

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
