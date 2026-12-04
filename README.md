# TreasuryGuard v3.0 — Open-Source Celo Agent FX & Treasury Guardrail Infrastructure

[![CI](https://github.com/TranDuy-eth/treasuryguard-celo/actions/workflows/ci.yml/badge.svg)](https://github.com/TranDuy-eth/treasuryguard-celo/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Network](https://img.shields.io/badge/network-Celo%20mainnet%20(42220)-FCFF52)
![ERC-8004](https://img.shields.io/badge/ERC--8004-%2310213-35D07F)

**For judges:** [Judge guide (`JUDGES.md`)](JUDGES.md) · [Interactive proof sheet (`/proof`)](https://treasuryguard-celo.vercel.app/proof) · [KarmaGAP profile](https://www.karmahq.org/project/treasuryguard-celo)

> **Build window:** this repository's first commit is dated 2026-12-02. The Textile FX corridor swap was made on 2026-12-03 and the v3.0 SDK, MCP server and Self Agent ID verifier were added on 2026-12-04.

- **License:** MIT ([`LICENSE`](LICENSE))
- **Live Production App:** https://treasuryguard-celo.vercel.app
- **Hosted Streamable-HTTP MCP Server:** `https://treasuryguard-celo.vercel.app/api/mcp`
- **Composable TypeScript SDK:** [`sdk/index.ts`](sdk/index.ts) (`TreasuryGuardClient`) & [`lib/self-agent-id.ts`](lib/self-agent-id.ts)
- **Demo Video (Dual-Track Walkthrough):** https://github.com/TranDuy-eth/treasuryguard-celo/releases/download/v2.0.0/treasuryguard-demo-v2.mp4
- **GitHub Repository:** https://github.com/TranDuy-eth/treasuryguard-celo
- **ERC-8004 Discovery Card:** https://treasuryguard-celo.vercel.app/.well-known/agent.json
- **ERC-8004 Identity (`#10213`):** https://8004scan.io/agents/celo/10213
- **Altana Smart Wallet Explorer:** https://explorer.altana.network/account/0x5a2E5132001070A7dBce317b53c82f5a8193207F

## TreasuryGuard v3.0: Composable Infrastructure for Celo AI Agents

TreasuryGuard v3.0 packages Celo Mainnet local-stablecoin FX execution and non-custodial session guardrails into drop-in infrastructure that any Celo agent (`AbaPay`, `Celina`, `Aigora`, `Altana` session wallets, `MiniPay` agents) can integrate in 5 lines of code:

1. **MIT TypeScript SDK (`sdk/index.ts`):** `TreasuryGuardClient` exposes `getCorridorQuote`, `evaluateSpendPolicy`, `parseContractorInvoice`, `tagCalldataWithErc8021`, `getX402Challenge`, and `verifyAgentIdentity`.
2. **Streamable-HTTP MCP Server (`POST /api/mcp`):** Zero-key JSON-RPC `2.0` Model Context Protocol endpoint (`initialize`, `tools/list`, `tools/call`) exposing 6 agent treasury/FX/identity tools over CORS.
3. **Self Agent ID + ERC-8004 Policy Gate (`lib/self-agent-id.ts`):** Tiered sybil-resistance check pairing Celo Mainnet ERC-8004 registration (`#10213`) with `@selfxyz/agent-sdk` proof-of-human verification headers (`x-self-agent-*`).

```ts
import { TreasuryGuardClient } from 'treasuryguard-celo';

const guard = new TreasuryGuardClient();
const identity = guard.verifyAgentIdentity({ agentId: '10213', walletAddress: '0x5a2E5132001070A7dBce317b53c82f5a8193207F' });
const verdict = guard.evaluateSpendPolicy({ amountUsdt: 25, dailyCapUsdt: identity.allowedMaxDailyUsdt, recipientAddress: '0x582f911eB9AEdC5D4daC268bDF536e12566C2669' });
const quote = await guard.getCorridorQuote('IDRX', 25);
```

---

### TreasuryGuard Core Workbench Overview (v2.0 → v3.0)

---

## Named User & Measurable Impact

- **Named User:** **Minh Nguyen**, Operations Lead at **PixelCraft Studio** (Ho Chi Minh City)
- **Real Job Done:** Automates weekly local-currency contractor invoice settlements across Indonesia (`IDRX`), Nigeria (`cNGN`), Brazil (`wBRL`), Argentina (`wARS`), and Colombia (`wCOP`) from USD₮ treasury reserves without exposing root admin keys to the AI runtime.
- **Verified Mainnet Settlement:** Converted **`1.05 USD₮ → 19,392.09 IDRX`** via **Textile FX v2 RFQ** (`rfq_2jBlbwVjk7PRMODt`) and delivered **`19,392.09 IDRX`** to external contractor wallet `0x582f911eB9AEdC5D4daC268bDF536e12566C2669`, returning unused surplus **`3.9000 USD₮`** cleanly to treasury.
- **Measured Time & Cost Savings:**
  - **4.5 hours/week** saved replacing manual OTC quotes, bank cutoffs, and multi-sig approval pings.
  - **0.02% (2 bps)** Textile FX taker fee + ~\$0.0005 Celo gas vs **3.8%–5.0%** wire/card FX spreads (99.4% FX cost reduction).
  - **Onchain Guardrails:** Altana KeyStore session keys enforce daily USD₮ spend caps, allowlists (`USD₮` + `Textile LimitOrderReactor`), 24h TTL, and a monotonic **1-tx emergency kill switch (`revokeSession`)**.

---

## Architecture Overview

See full component diagrams in [`ARCHITECTURE.md`](ARCHITECTURE.md).

```
Ops Lead (Minh Nguyen)
  ├── Wallet / Admin Signer ──▶ Altana KeyStore (0x83b3...7c) + ERC-8004 Identity #10213
  │     • Daily USD₮ spend cap + allowlist (USD₮ + LimitOrderReactor 0xa9AA...5b3)
  │     • 1-tx emergency kill switch: revokeSession() monotonically invalidates key hash
  │
  ├── Payroll & FX Desk (Track 1: Textile FX)
  │     • Natural-language invoice parser (`POST /api/invoice-parse`) + guardrail gate
  │     • Keyless Textile FX v2 RFQ (`POST /api/corridors/firm-quote`) with TakerControl EIP-712
  │     • Appends ERC-8021 `celo_0c1065e6c683` cleanly onto `transactions.swap.data`
  │     • Transfers settled local stablecoin to external contractor wallet + Ripio/IDRX cash-out
  │
  └── Verification & Discovery (`/.well-known/agent.json`, `/api/verify-tx`, `/api/x402/vendor-audit`)
        • Byte-level ERC-8021 calldata verification directly via `forno.celo.org`
        • Multi-currency Celo native x402 (`USD₮`, `wBRL`, `wARS`, `cNGN`, `wMXN`, `wCOP`)
```

---

## Verified Celo Mainnet Transactions (Chain `42220` · 12 Confirmed Txs)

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
| KarmaGAP On-Chain Project Attestation (EAS UID `0x494f46dc...f29f`) | [`0x8ca58b85...b497b506`](https://celoscan.io/tx/0x8ca58b85941b2612f00b1c542b75313676f9a603d3e8c29ff058efb5b497b506) | `karmagap-eas` | `84481812` |

All three real onchain KeyStore guardrail blocks (`ExceededSpendLimit`, `UnauthorizedCall`, and post-revoke `key hash ... is unknown`) are archived verbatim in [`data/mainnet-proofs.json`](data/mainnet-proofs.json).

---

## Quick Start, Tests & Reproducible Scripts

```bash
npm install
npm test        # Runs unit tests across ERC-8021 tagging, invoice parsing, guardrails, x402, & proofs
npm run build
npm run start
```

### Run Mainnet Automation Scripts
- `npm run mainnet:run` — Full Altana KeyStore session grant -> tagged payout -> onchain guardrail revert proofs -> 1-tx `revokeSession`.
- `npm run corridor:run -- --corridor IDRX --amount 1.05 --recipient 0x...` — Keyless Textile FX v2 RFQ conversion with ERC-8021 `celo_0c1065e6c683` tagging + external contractor payout + surplus USD₮ refund.

---

## API Endpoints

- `GET /.well-known/agent.json` — Standards-compliant ERC-8004 agent discovery manifest (`Agent #10213`)
- `GET /api/health` — Live Celo block height, Chainlink CELO/USD price feed, and KeyStore registration fee
- `GET /api/live-state` — Live wallet balances, KeyStore active key count, ERC-8004 count, and 11 mainnet proofs
- `GET /api/corridors?amount=25&corridor=IDRX` — Live Textile FX rates + v2 RFQ preview depth + 2 bps fee math
- `POST / PUT /api/corridors/firm-quote` — Non-custodial Textile FX v2 firm quote proxy + ERC-8021 suffix builder
- `POST /api/invoice-parse` — Parses natural-language contractor payment instructions + validates KeyStore policy
- `POST /api/verify-tx` — Verifies any Celo Mainnet tx on `forno.celo.org` and decodes trailing ERC-8021 tags
- `GET / POST /api/x402/vendor-audit?currency=ALL|USDT|wBRL|wARS|cNGN|wMXN|wCOP` — Celo native `x402.celo.org` multi-currency HTTP `402` challenge & settlement endpoint
