import { NextResponse } from 'next/server';
import {
  ALTANA_WALLET_ADDRESS,
  CELO_CHAIN_ID,
  CONTRACTS,
  LOOPS_ATTRIBUTION_CODE,
  NAMED_USER_CASE,
  PAYOUT_WALLET_ADDRESS,
  TOKENS,
} from '@/lib/constants';
import { readStoredProofs } from '@/lib/celo-verifier';

export const dynamic = 'force-dynamic';

export async function GET() {
  const proofs = readStoredProofs();
  const baseUrl =
    process.env.NEXT_PUBLIC_APP_URL || 'https://treasuryguard-celo.vercel.app';

  const card = {
    schema: 'erc8004-agent-card/v1',
    name: 'TreasuryGuard Policy SDK & MCP',
    version: '3.0.0',
    license: 'MIT',
    description:
      'Open-source Celo Agent FX & Treasury Guardrail Infrastructure (TypeScript SDK, Streamable-HTTP MCP Server, Altana KeyStore policy gate, Self Agent ID verifier, & Textile FX v2 corridors).',
    url: baseUrl,
    chainId: CELO_CHAIN_ID,
    network: 'Celo Mainnet',
    mcp: {
      protocolVersion: '2025-03-26',
      transport: 'streamable-http',
      endpoint: `${baseUrl}/api/mcp`,
    },
    sdk: {
      entry: 'sdk/index.ts',
      repository: 'https://github.com/TranDuy-eth/treasuryguard-celo',
      license: 'MIT',
    },
    selfAgentId: {
      package: '@selfxyz/agent-sdk',
      verificationHeaders: [
        'x-self-agent-address',
        'x-self-agent-signature',
        'x-self-agent-timestamp',
      ],
      minimumAge: 18,
      ofacRequired: true,
    },
    namedUser: {
      name: NAMED_USER_CASE.userName,
      role: NAMED_USER_CASE.role,
    },
    erc8004: {
      registry: CONTRACTS.ERC8004_REGISTRY,
      agentId: proofs.erc8004.agentId,
      registrationTxHash: proofs.erc8004.registrationTxHash,
      scanUrl: proofs.erc8004.scanUrl,
    },
    altanaSmartWallet: {
      address: ALTANA_WALLET_ADDRESS,
      keystore: CONTRACTS.ALTANA_KEYSTORE,
      keystoreController: CONTRACTS.ALTANA_KEYSTORE_CONTROLLER,
      explorerUrl: `https://explorer.altana.network/account/${ALTANA_WALLET_ADDRESS}`,
      sessionPolicy: proofs.sessionPolicy,
    },
    attribution: {
      standard: 'ERC-8021',
      loopsTag: LOOPS_ATTRIBUTION_CODE,
      appCodes: ['altana', 'treasuryguard', LOOPS_ATTRIBUTION_CODE],
    },
    textileFx: {
      reactor: CONTRACTS.TEXTILE_LIMIT_ORDER_REACTOR,
      feeController: CONTRACTS.TEXTILE_FEE_CONTROLLER,
      takerFeeBps: 2,
      supportedCorridors: [
        TOKENS.IDRX.symbol,
        TOKENS.cNGN.symbol,
        TOKENS.wBRL.symbol,
        TOKENS.wARS.symbol,
        TOKENS.wMXN.symbol,
        TOKENS.wCOP.symbol,
      ],
      verifiedMainnetSettlement: proofs.textileCorridorSwap,
    },
    x402: {
      version: 2,
      facilitator: 'https://api.x402.celo.org',
      endpoint: `${baseUrl}/api/x402/vendor-audit`,
      payTo: PAYOUT_WALLET_ADDRESS,
      supportedCurrencies: ['USDT', 'cNGN', 'wBRL', 'wARS', 'wMXN', 'wCOP'],
    },
    capabilities: {
      health: `${baseUrl}/api/health`,
      liveState: `${baseUrl}/api/live-state`,
      corridors: `${baseUrl}/api/corridors`,
      firmQuote: `${baseUrl}/api/corridors/firm-quote`,
      invoiceParse: `${baseUrl}/api/invoice-parse`,
      verifyTx: `${baseUrl}/api/verify-tx`,
      x402VendorAudit: `${baseUrl}/api/x402/vendor-audit`,
    },
  };

  return NextResponse.json(card, {
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-store',
    },
  });
}
