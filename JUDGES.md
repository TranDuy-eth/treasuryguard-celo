# TreasuryGuard — Judge Guide

A 3-minute path through everything that can be verified. All activity is on **Celo Mainnet (chain 42220)**.

| Live app | Interactive proof sheet | MCP server | ERC-8004 | KarmaGAP |
|---|---|---|---|---|
| [treasuryguard-celo.vercel.app](https://treasuryguard-celo.vercel.app) | [/proof](https://treasuryguard-celo.vercel.app/proof) | `POST /api/mcp` | [Agent #10213](https://8004scan.io/agents/celo/10213) | [Profile](https://www.karmahq.org/project/treasuryguard-celo) |

## Provenance

The repository history starts on **2026-12-02** (`git log --reverse`). The Textile FX corridor swap was made on 2026-12-03 and the v3.0 SDK, MCP server and Self Agent ID verifier on 2026-12-04. The code in this repository was written for the hackathon window.

## What it does

TreasuryGuard lets an AI agent pay contractors in local stablecoins from a USD₮ treasury, while an on-chain Altana KeyStore session key limits what the agent can do. It converts USD₮ to IDRX, cNGN, wBRL, wARS, wMXN or wCOP through Textile FX, sends the result to an external wallet, and returns anything unused to treasury.

Named user: **Minh Nguyen**, Operations Lead at PixelCraft Studio (Ho Chi Minh City), who settles weekly contractor invoices across Indonesia, Nigeria, Brazil, Argentina and Colombia.

## Check the on-chain proof (about 3 minutes)

1. Open [/proof](https://treasuryguard-celo.vercel.app/proof). Click **Verify** on any row. The server re-reads the transaction from Celo RPC and decodes its ERC-8021 attribution codes.
2. **Track 1, Stablecoin Corridors (Textile FX).** RFQ `rfq_2jBlbwVjk7PRMODt`:
   - Swap `1.05 USD₮ → 19,392.09 IDRX`: [`0xd53613f2…4e391b8`](https://celoscan.io/tx/0xd53613f2bab819298bff3f1c6bb2acb26030b65f1a52caf35ae1c0d624e391b8)
   - Payout to external wallet `0x582f911eB9AEdC5D4daC268bDF536e12566C2669`: [`0x968d723e…2bc8a426`](https://celoscan.io/tx/0x968d723e5f1a877971663cfa83a690c694719d3be7636b4bafa6fefb2bc8a426)
   - Surplus `3.9000 USD₮` returned to treasury: [`0x3f7b1187…41f33f37`](https://celoscan.io/tx/0x3f7b1187695e178d0252c5e62f148862255751254321b2715b58507641f33f37)
3. **Track 4, Smart Agentic Wallets (Altana KeyStore).**
   - Session grant with a `$0.10/day` cap, an allowlist and a 24h expiry: [`0x43c3c326…24fd3d55`](https://celoscan.io/tx/0x43c3c3262fe9d27912efc65ee1a696403279d45bd0018312c2c4774d24fd3d55)
   - One-transaction `revokeSession`: [`0x0c330f61…677e6007`](https://celoscan.io/tx/0x0c330f6120ff8de33085f0e0ebc1d152fc601174bf60b292b92c504d677e6007)
   - Three guardrail reverts recorded from the chain: `ExceededSpendLimit`, `UnauthorizedCall`, and a post-revoke `key hash … is unknown`. Their full text is in [`data/mainnet-proofs.json`](data/mainnet-proofs.json).
4. **Identity.** ERC-8004 `Agent #10213` registered in [`0x6263382b…1548202`](https://celoscan.io/tx/0x6263382bef64d0a49a309b220b4aee0889540c508b271f7d38387b5cd1548202). Every tagged transaction carries the Loops attribution code `celo_0c1065e6c683`.
5. **KarmaGAP.** Project attestation [`0x8ca58b85…b497b506`](https://celoscan.io/tx/0x8ca58b85941b2612f00b1c542b75313676f9a603d3e8c29ff058efb5b497b506) (EAS UID `0x494f46dc2a861f99d2998025fd3f852227e540a98a16b15a0cd320b67dc9f29f`).

## Try the open-source SDK and MCP server (no key, no wallet)

```bash
curl -s https://treasuryguard-celo.vercel.app/api/mcp -H "content-type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'

curl -s https://treasuryguard-celo.vercel.app/api/mcp -H "content-type: application/json" \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"evaluate_spend_policy","arguments":{"amountUsdt":145,"dailyCapUsdt":150,"spentTodayUsdt":10,"recipientAddress":"0x582f911eB9AEdC5D4daC268bDF536e12566C2669"}}}'

curl -s https://treasuryguard-celo.vercel.app/.well-known/agent.json
```

The second call returns `allowed: false` with code `EXCEEDED_SPEND_LIMIT`, the same rule the chain enforced in the proof above. The SDK is [`sdk/index.ts`](sdk/index.ts) (`TreasuryGuardClient`) and the Self Agent ID policy gate is [`lib/self-agent-id.ts`](lib/self-agent-id.ts). License: MIT.

## Run the tests

```bash
npm ci
npm run typecheck
npm test        # offline, no network or secrets needed
npm run build
```

GitHub Actions runs the same steps plus `npm audit --omit=dev` on every push.

## What is live and what is only built

| Part | Status |
|---|---|
| Altana KeyStore session grant, two payouts, revoke, three guardrail reverts | **Live on Celo mainnet** (transactions above) |
| ERC-8004 identity `#10213` | **Live** |
| Textile FX USD₮ → IDRX swap, external payout, refund | **Live** (one corridor, small amounts) |
| KarmaGAP attestation | **Live** |
| Other corridors (cNGN, wBRL, wARS, wMXN, wCOP) | **Built and tested**: live quotes work, no real swap executed for them |
| Self Agent ID proof-of-human check | **Built and tested**: header policy gate in code, no Self-verified agent registered yet |
| x402 multi-currency 402 challenge | **Built and tested**: challenge and settlement endpoint respond, no paid third-party call recorded |

## Where to look in the code

- [`lib/invoices.ts`](lib/invoices.ts): invoice parser and session guardrail rules
- [`lib/textile.ts`](lib/textile.ts): Textile FX v2 RFQ client and ERC-8021 suffix
- [`lib/celo-verifier.ts`](lib/celo-verifier.ts): on-chain verification and telemetry
- [`lib/mcp-server.ts`](lib/mcp-server.ts): JSON-RPC MCP handler (6 tools)
- [`scripts/run-mainnet-flow.mts`](scripts/run-mainnet-flow.mts), [`scripts/run-textile-corridor.mts`](scripts/run-textile-corridor.mts): the scripts that produced the transactions
- [`ARCHITECTURE.md`](ARCHITECTURE.md): component diagram
