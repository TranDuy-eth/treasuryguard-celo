import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fromDataSuffix, toDataSuffix } from '@celo/attribution-tags';
import {
  ALTANA_WALLET_ADDRESS,
  CONTRACTS,
  LOOPS_ATTRIBUTION_CODE,
  PAYOUT_WALLET_ADDRESS,
  TOKENS,
} from '../lib/constants';
import {
  buildOffRampUrl,
  evaluateSessionGuardrails,
  parseNaturalLanguageInvoice,
  STUDIO_CONTRACTORS,
} from '../lib/invoices';
import { appendLoopsAttributionSuffix } from '../lib/textile';
import { buildX402Challenge } from '../lib/x402';
import { verifyAgentIdentityPolicy } from '../lib/self-agent-id';
import { TreasuryGuardClient } from '../sdk/index';
import { handleMcpRequest } from '../lib/mcp-server';

test('ERC-8021 attribution suffix encodes cleanly and prevents double-tagging', () => {
  const sampleCalldata = '0x3f62192e0000000000000000000000001234' as const;
  const once = appendLoopsAttributionSuffix(sampleCalldata, LOOPS_ATTRIBUTION_CODE);
  const twice = appendLoopsAttributionSuffix(once, LOOPS_ATTRIBUTION_CODE);

  assert.equal(once, twice, 'appendLoopsAttributionSuffix must be idempotent');
  assert.ok(once.endsWith(toDataSuffix(LOOPS_ATTRIBUTION_CODE).slice(2)));

  const parsed = fromDataSuffix(once);
  assert.ok(parsed?.codes.includes(LOOPS_ATTRIBUTION_CODE));
});

test('parseNaturalLanguageInvoice extracts amount, corridor, and external recipient', () => {
  const brlIntent = parseNaturalLanguageInvoice(
    'Pay 42.5 USDT to 0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC in Brazilian Real wBRL for 3D shaders',
  );
  assert.equal(brlIntent.amountUsdt, 42.5);
  assert.equal(brlIntent.corridorSymbol, 'wBRL');
  assert.equal(brlIntent.recipientAddress, '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC');
  assert.equal(brlIntent.memo, '3D shaders');

  const idrIntent = parseNaturalLanguageInvoice(
    'Send 15 USDT to Adi in Jakarta IDRX for character keyframes',
  );
  assert.equal(idrIntent.amountUsdt, 15);
  assert.equal(idrIntent.corridorSymbol, 'IDRX');
  assert.equal(idrIntent.contractorName, 'Adi Pratama');
});

test('evaluateSessionGuardrails enforces all KeyStore & Track 1 safety policies', () => {
  const extAddr = '0x582f911eB9AEdC5D4daC268bDF536e12566C2669';

  const authorized = evaluateSessionGuardrails({
    amountUsdt: 25,
    dailyCapUsdt: 150,
    spentTodayUsdt: 10,
    targetContract: CONTRACTS.TEXTILE_LIMIT_ORDER_REACTOR,
    recipientAddress: extAddr,
    sessionRevoked: false,
  });
  assert.equal(authorized.allowed, true);
  assert.equal(authorized.code, 'AUTHORIZED');

  const overCap = evaluateSessionGuardrails({
    amountUsdt: 145,
    dailyCapUsdt: 150,
    spentTodayUsdt: 10,
    targetContract: CONTRACTS.TEXTILE_LIMIT_ORDER_REACTOR,
    recipientAddress: extAddr,
  });
  assert.equal(overCap.allowed, false);
  assert.equal(overCap.code, 'EXCEEDED_SPEND_LIMIT');

  const unlisted = evaluateSessionGuardrails({
    amountUsdt: 10,
    dailyCapUsdt: 150,
    targetContract: TOKENS.USDC.address,
    recipientAddress: extAddr,
  });
  assert.equal(unlisted.allowed, false);
  assert.equal(unlisted.code, 'UNAUTHORIZED_CALL');

  const selfTransfer = evaluateSessionGuardrails({
    amountUsdt: 10,
    dailyCapUsdt: 150,
    targetContract: TOKENS.USDT.address,
    recipientAddress: PAYOUT_WALLET_ADDRESS,
  });
  assert.equal(selfTransfer.allowed, false);
  assert.equal(selfTransfer.code, 'SELF_TRANSFER_FORBIDDEN');

  const revoked = evaluateSessionGuardrails({
    amountUsdt: 5,
    dailyCapUsdt: 150,
    targetContract: TOKENS.USDT.address,
    recipientAddress: extAddr,
    sessionRevoked: true,
  });
  assert.equal(revoked.allowed, false);
  assert.equal(revoked.code, 'SESSION_REVOKED');
});

test('buildOffRampUrl and x402 multi-currency challenges support local corridors', () => {
  const ripio = buildOffRampUrl('wBRL', 450, '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC');
  assert.ok(ripio.url.includes('https://ramp.ripio.com/?country=BR&chain=42220&token=WBRL'));

  const multiX402 = buildX402Challenge('/api/x402/vendor-audit?currency=ALL', 'ALL');
  assert.equal(multiX402.x402Version, 2);
  assert.equal(multiX402.accepts.length, 6);
  assert.ok(multiX402.accepts.some((a) => a.currency === 'wBRL' && a.network === 'eip155:42220'));
  assert.ok(multiX402.accepts.some((a) => a.currency === 'cNGN'));
});

test('data/mainnet-proofs.json and contractor ledger match verified Celo Mainnet receipts', () => {
  const raw = fs.readFileSync(path.resolve(process.cwd(), 'data', 'mainnet-proofs.json'), 'utf8');
  const proofs = JSON.parse(raw);

  assert.equal(proofs.chainId, 42220);
  assert.equal(proofs.altanaWalletAddress, ALTANA_WALLET_ADDRESS);
  assert.equal(proofs.erc8004.agentId, '10213');
  assert.equal(proofs.transactions.length, 12);
  assert.ok(
    proofs.transactions.some(
      (t: { step: string; hash: string }) =>
        t.step === 'karmaGapAttestation' &&
        t.hash === '0x8ca58b85941b2612f00b1c542b75313676f9a603d3e8c29ff058efb5b497b506',
    ),
  );
  assert.equal(
    proofs.textileCorridorSwap.swapTxHash,
    '0xd53613f2bab819298bff3f1c6bb2acb26030b65f1a52caf35ae1c0d624e391b8',
  );
  assert.equal(
    proofs.textileCorridorSwap.payoutTxHash,
    '0x968d723e5f1a877971663cfa83a690c694719d3be7636b4bafa6fefb2bc8a426',
  );
  assert.equal(STUDIO_CONTRACTORS[0].swapTxHash, proofs.textileCorridorSwap.swapTxHash);
});

test('verifyAgentIdentityPolicy enforces ERC-8004 and Self Agent ID trust tiers', () => {
  const erc8004Only = verifyAgentIdentityPolicy({
    agentId: '10213',
    walletAddress: ALTANA_WALLET_ADDRESS,
  });
  assert.equal(erc8004Only.allowed, true);
  assert.equal(erc8004Only.tier, 'ERC8004_VERIFIED');
  assert.equal(erc8004Only.allowedMaxDailyUsdt, 150);

  const strictBlocked = verifyAgentIdentityPolicy({
    agentId: '10213',
    walletAddress: ALTANA_WALLET_ADDRESS,
    requireSelfId: true,
  });
  assert.equal(strictBlocked.allowed, false);

  const selfVerified = verifyAgentIdentityPolicy({
    agentId: '10213',
    walletAddress: ALTANA_WALLET_ADDRESS,
    requireSelfId: true,
    selfHeaders: {
      'x-self-agent-address': ALTANA_WALLET_ADDRESS,
      'x-self-agent-signature': '0xdeadbeef',
      'x-self-agent-timestamp': '1796400000',
    },
  });
  assert.equal(selfVerified.allowed, true);
  assert.equal(selfVerified.tier, 'SELF_ID_VERIFIED');
  assert.equal(selfVerified.sybilResistant, true);
  assert.equal(selfVerified.allowedMaxDailyUsdt, 2500);
});

test('TreasuryGuardClient SDK and /api/mcp JSON-RPC handler work cohesively', async () => {
  const sdk = new TreasuryGuardClient();
  const parsed = sdk.parseContractorInvoice(
    'Pay 30 USDT to 0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC in wBRL for 3D shaders',
  );
  const verdict = sdk.evaluateSpendPolicy({
    amountUsdt: parsed.amountUsdt,
    dailyCapUsdt: 150,
    recipientAddress: parsed.recipientAddress,
  });
  assert.equal(verdict.allowed, true);

  const initRes = await handleMcpRequest({ jsonrpc: '2.0', id: 1, method: 'initialize' });
  assert.equal((initRes as { result?: { serverInfo?: { version?: string } } }).result?.serverInfo?.version, '3.0.0');

  const listRes = await handleMcpRequest({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  const tools = (listRes as { result?: { tools?: Array<{ name: string }> } }).result?.tools ?? [];
  assert.equal(tools.length, 6);
  assert.ok(tools.some((t) => t.name === 'evaluate_spend_policy'));

  const callRes = await handleMcpRequest({
    jsonrpc: '2.0',
    id: 3,
    method: 'tools/call',
    params: {
      name: 'tag_erc8021_calldata',
      arguments: { calldata: '0x3f62192e0000000000000000000000001234' },
    },
  });
  const tagged = (callRes as { result?: { structuredContent?: { taggedCalldata?: string } } }).result
    ?.structuredContent?.taggedCalldata;
  assert.ok(tagged && tagged.startsWith('0x3f62192e'));
  assert.ok(fromDataSuffix(tagged as `0x${string}`)?.codes.includes(LOOPS_ATTRIBUTION_CODE));
});

test('MCP tools/call evaluates spend policy and parses invoices end to end', async () => {
  const blocked = await handleMcpRequest({
    jsonrpc: '2.0',
    id: 10,
    method: 'tools/call',
    params: {
      name: 'evaluate_spend_policy',
      arguments: {
        amountUsdt: 145,
        dailyCapUsdt: 150,
        spentTodayUsdt: 10,
        recipientAddress: '0x582f911eB9AEdC5D4daC268bDF536e12566C2669',
      },
    },
  });
  const verdict = (blocked as { result?: { structuredContent?: { allowed?: boolean; code?: string } } }).result
    ?.structuredContent;
  assert.equal(verdict?.allowed, false);
  assert.equal(verdict?.code, 'EXCEEDED_SPEND_LIMIT');

  const parsed = await handleMcpRequest({
    jsonrpc: '2.0',
    id: 11,
    method: 'tools/call',
    params: {
      name: 'parse_contractor_invoice',
      arguments: { prompt: 'Pay 42.5 USDT to 0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC in wBRL for 3D shaders' },
    },
  });
  const intent = (parsed as { result?: { structuredContent?: { amountUsdt?: number; corridorSymbol?: string } } })
    .result?.structuredContent;
  assert.equal(intent?.amountUsdt, 42.5);
  assert.equal(intent?.corridorSymbol, 'wBRL');

  const unknown = await handleMcpRequest({
    jsonrpc: '2.0',
    id: 12,
    method: 'tools/call',
    params: { name: 'does_not_exist', arguments: {} },
  });
  assert.equal((unknown as { error?: { code?: number } }).error?.code, -32602);
});

test('JUDGES.md exists and references the verified identity and attribution tag', () => {
  const judges = fs.readFileSync(path.resolve(process.cwd(), 'JUDGES.md'), 'utf8');
  assert.ok(judges.includes('celo_0c1065e6c683'));
  assert.ok(judges.includes('#10213'));
  assert.ok(judges.includes('0xd53613f2bab819298bff3f1c6bb2acb26030b65f1a52caf35ae1c0d624e391b8'));
});
