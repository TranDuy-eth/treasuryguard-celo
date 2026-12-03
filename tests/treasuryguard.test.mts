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
  assert.equal(proofs.transactions.length, 11);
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
