# Altana SDK Product Review & Reproducible Bug Report (`5,000 Altana XP`)

**Project:** TreasuryGuard — Cross-Border Contractor Treasury Agent (`https://treasuryguard-celo.vercel.app`)  
**Altana Agent Wallet (Celo Mainnet `42220`):** `0x5a2E5132001070A7dBce317b53c82f5a8193207F`  
**ERC-8004 Identity:** Agent `#10213` (`https://8004scan.io/agents/celo/10213`)  
**KeyStore Grant Tx:** `0x43c3c3262fe9d27912efc65ee1a696403279d45bd0018312c2c4774d24fd3d55`  
**1-Tx Revoke Tx:** `0x0c330f6120ff8de33085f0e0ebc1d152fc601174bf60b292b92c504d677e6007`  

---

### What We Tried & Built
We integrated `@altananetwork/sdk` (`^1.2.0`) on Celo Mainnet (`42220`) to power **TreasuryGuard**: a non-custodial smart agentic wallet that issues bounded session keys (`$0.10/day` USD₮ cap, contract allowlist for USD₮ + Textile FX `LimitOrderReactor`, `24h` TTL) with auto-minted ERC-8004 agent identity and a 1-tx emergency kill switch.

### What Worked Well
- `client.grantSession` cleanly enforced all KeyStore boundaries onchain:
  - Over-cap transfer (`0.15 USD₮` vs `$0.10/day`) rejected with `ExceededSpendLimit`.
  - Non-allowlisted token (`USDC`) rejected with `UnauthorizedCall`.
  - `client.revokeSession` permanently invalidated the session key in 1 tx (`0x0c330f6120ff8de33085f0e0ebc1d152fc601174bf60b292b92c504d677e6007`), and subsequent `client.execute` calls reverted with `key hash ... is unknown`.
- Auto ERC-8004 registration (`Agent #10213`, tx `0x6263382bef64d0a49a309b220b4aee0889540c508b271f7d38387b5cd1548202`) and native ERC-8021 calldata attribution tags worked seamlessly on `forno.celo.org`.

### Reproducible Bug Found: Stale EIP-7702 Authorization Nonce in `relay.altana.network`
**Symptoms:**  
`client.grantSession(...)` fails inside `wallet_sendPreparedCalls` with:  
`AltanaError: Invalid auth item nonce, expected 2, got 0`

**Root Cause:**  
Calling `client.createWallet({ signer })` caches an EIP-7702 delegation authorization tuple signed at `nonce: 0` against `https://relay.altana.network`. If the EOA submits direct transactions before `grantSession` (e.g., swapping `CELO -> USD₮` on Uniswap V3 so EOA nonce advances from `0` to `2`), the relay reuses the stale `nonce: 0` EIP-7702 tuple instead of re-reading `eth_getTransactionCount` or invalidating its cached tuple.

**Steps to Reproduce:**
1. Create a fresh EOA (`nonce = 0`) and call `await client.createWallet({ signer })` (which prepares/caches EIP-7702 auth for `nonce = 0`).
2. Before `grantSession`, execute 2 direct EOA txs on Celo Mainnet (e.g., `approve` + `Uniswap V3 exactInputSingle`, tx `0xb9cfb7a6fa6c89b8459c7f4ec2a337fe743266ecf6f6f3373400c0d634c0f2b4`, bumping EOA nonce to `2`).
3. Call `await client.grantSession({ wallet, signer, ... })`. Observe `Invalid auth item nonce, expected 2, got 0`.

**Workaround & Fix Suggestion:**
- **Our Verified Workaround:** Send an explicit EIP-7702 type `0x04` self-delegation tx on Celo Mainnet pointing `0x5a2E5132001070A7dBce317b53c82f5a8193207F` to Porto `accountProxy` (`0xc0f16888f4198f53892c53af859f673e23f26fa3`) — tx `0xad1b80d2f1609265fcd87bdf9458c2b076fec2f675391d63f70167e5e689824a`. Once `eth_getCode` shows `0xef0100...`, `grantSession` succeeds immediately (`0x43c3c3262fe9d27912efc65ee1a696403279d45bd0018312c2c4774d24fd3d55`).
- **SDK/Relay Suggestion:** Have `grantSession` re-check `eth_getTransactionCount` + `eth_getCode` before invoking `wallet_sendPreparedCalls` and refresh the EIP-7702 authorization nonce automatically when cached nonce != chain nonce.
