# TreasuryGuard v2.0 Architecture

```mermaid
flowchart LR
  Ops["Ops Lead (Minh Nguyen)\nPixelCraft Studio"] --> UI["Next.js 15 Workbench\n4 Tabs · Wallet Connect"]
  UI --> Parser["POST /api/invoice-parse\nNL Parser + Policy Gate"]
  UI --> RFQ["POST /api/corridors/firm-quote\nTextile v2 + ERC-8021 Suffix"]
  UI --> Altana["@altananetwork/sdk\nEIP-7702 + KeyStore 0x83b3...7c"]

  Altana --> KeyStore["Altana KeyStore Guardrails\nDaily Cap · Allowlist · 1-Tx Revoke"]
  KeyStore --> ERC8004["ERC-8004 Identity #10213\n0x8004...432 + /.well-known/agent.json"]
  RFQ --> Reactor["Textile FX LimitOrderReactor\n0xa9AA...5b3 · 2 bps"]
  Reactor --> Contractor["External Contractor Wallet\n19,392.09 IDRX Settled"]
  Contractor --> Ramp["Ripio / IDRX / cNGN\nLocal Cash-Out Rails"]
  Reactor --> Verifier["POST /api/verify-tx\nERC-8021 celo_0c1065e6c683"]
  UI --> X402["GET /api/x402/vendor-audit\neip155:42220 Multi-Currency"]
```

## Security & Custody Boundaries

1. **Zero Root Key Exposure During Execution:** Scoped session keys granted via Altana KeyStore can call only allowlisted contracts (`Tokens.USDT` and `CONTRACTS.TEXTILE_LIMIT_ORDER_REACTOR`) up to an onchain daily USD₮ cap and 24-hour expiration.
2. **Instant Monotonic Kill Switch:** Executing `revokeSession()` permanently invalidates the session key hash inside KeyStore in a single Celo Mainnet transaction (`0x0c330f61...677e6007`), enforced onchain.
3. **Track 1 Anti-Self-Trading Enforcement:** Both `evaluateSessionGuardrails()` (`lib/invoices.ts`) and `scripts/run-textile-corridor.mts` block payouts targeting internal team or admin addresses.
4. **Idempotent ERC-8021 Attribution Tagging:** `appendLoopsAttributionSuffix()` (`lib/textile.ts`) verifies whether `transactions.swap.data` already ends with the `celo_0c1065e6c683` trailer so indexers never encounter duplicate attribution suffixes.
