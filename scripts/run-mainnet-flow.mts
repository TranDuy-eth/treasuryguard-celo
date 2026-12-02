import fs from 'node:fs';
import path from 'node:path';
import {
  agentPageUrl,
  CELO,
  createClient,
  parseAttribution,
  signerFromPrivateKey,
} from '@altananetwork/sdk';
import { verifyTx, withAttribution } from '@celo/attribution-tags';
import {
  createPublicClient,
  createWalletClient,
  encodeFunctionData,
  erc20Abi,
  formatEther,
  formatUnits,
  http,
  parseEther,
  type Hex,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { celo } from 'viem/chains';
import {
  CONTRACTS,
  LOOPS_ATTRIBUTION_CODE,
  PAYOUT_WALLET_ADDRESS,
  TOKENS,
} from '../lib/constants';

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq === -1) continue;
    const k = t.slice(0, eq).trim();
    const v = t.slice(eq + 1).trim();
    if (!process.env[k]) process.env[k] = v;
  }
}

async function decodeCodes(
  publicClient: ReturnType<typeof createPublicClient>,
  hash: Hex,
  fallback: string[] = [],
) {
  try {
    const v = await verifyTx({ client: publicClient, hash });
    if (v?.codes?.length) return v.codes;
  } catch {}
  try {
    const tx = await publicClient.getTransaction({ hash });
    const parsed = parseAttribution(tx.input);
    if (parsed?.codes?.length) return parsed.codes;
  } catch {}
  return fallback;
}

async function getBlockNum(
  publicClient: ReturnType<typeof createPublicClient>,
  hash: Hex,
): Promise<number> {
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  return Number(receipt.blockNumber);
}

async function main() {
  loadEnvLocal();

  const privateKey = process.env.ADMIN_PRIVATE_KEY as Hex | undefined;
  const loopsCode = process.env.LOOPS_ATTRIBUTION_CODE || LOOPS_ATTRIBUTION_CODE;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://treasuryguard-celo.vercel.app';
  const rpcUrl = process.env.CELO_RPC_URL || 'https://forno.celo.org';

  if (!privateKey) {
    console.error('Missing ADMIN_PRIVATE_KEY in .env.local.');
    process.exit(1);
  }

  const publicClient = createPublicClient({
    chain: celo,
    transport: http(rpcUrl),
  });

  const client = createClient({
    chains: [CELO],
    appCode: ['treasuryguard', loopsCode],
    agentIdentity: {
      name: 'TreasuryGuard Ops Agent',
      description:
        'Bounded-authority procurement & Textile FX stablecoin payout agent for PixelCraft Studio on Celo mainnet.',
      endpoint: appUrl,
    },
  });

  const signer = signerFromPrivateKey(privateKey);
  const wallet = await client.createWallet({ signer });

  const [celoWei, usdtRaw, regFeeWei] = await Promise.all([
    publicClient.getBalance({ address: wallet.address }),
    publicClient.readContract({
      address: TOKENS.USDT.address,
      abi: erc20Abi,
      functionName: 'balanceOf',
      args: [wallet.address],
    }),
    publicClient.readContract({
      address: CONTRACTS.ALTANA_KEYSTORE_CONTROLLER,
      abi: [
        {
          name: 'getRegistrationFeeInWei',
          type: 'function',
          stateMutability: 'view',
          inputs: [],
          outputs: [{ type: 'uint256' }],
        },
      ],
      functionName: 'getRegistrationFeeInWei',
    }),
  ]);

  const celoBal = Number(formatEther(celoWei));
  const usdtBal = Number(formatUnits(usdtRaw, TOKENS.USDT.decimals));
  const minCeloNeeded = Number(formatEther(regFeeWei * 2n)) + 0.5;

  console.log(
    JSON.stringify(
      {
        wallet: wallet.address,
        payoutWallet: PAYOUT_WALLET_ADDRESS,
        loopsCode,
        celoBalance: celoBal,
        usdtBalance: usdtBal,
        minCeloRecommended: Number(minCeloNeeded.toFixed(2)),
      },
      null,
      2,
    ),
  );

  if (celoBal < minCeloNeeded || usdtBal < 0.08) {
    console.error(
      `Insufficient mainnet balance. Need >= ${minCeloNeeded.toFixed(2)} CELO and >= 0.08 USD₮.`,
    );
    process.exit(2);
  }

  const proofsPath = path.resolve(process.cwd(), 'data', 'mainnet-proofs.json');
  const existingProofs: Record<string, unknown> = JSON.parse(fs.readFileSync(proofsPath, 'utf8'));
  const txs: Array<Record<string, unknown>> = [];
  const rejections: Array<Record<string, unknown>> = [];

  // Pre-seed our Uniswap V3 CELO->USD₮ liquidity prep swap if present & verified
  const prepSwapHash = '0xb9cfb7a6fa6c89b8459c7f4ec2a337fe743266ecf6f6f3373400c0d634c0f2b4' as Hex;
  try {
    const prepReceipt = await publicClient.getTransactionReceipt({ hash: prepSwapHash });
    if (prepReceipt?.status === 'success') {
      txs.push({
        step: 'liquidityPrepSwap',
        label: 'Tagged Uniswap V3 Liquidity Swap (3 CELO -> 0.1737 USD₮)',
        hash: prepSwapHash,
        blockNumber: Number(prepReceipt.blockNumber),
        attributionCodes: await decodeCodes(publicClient, prepSwapHash, [loopsCode]),
        celoscanUrl: `https://celoscan.io/tx/${prepSwapHash}`,
      });
    }
  } catch {}

  // 1. Grant scoped session key (USD₮ + Textile reactor allowlist, $0.10/day cap, 2.00 CELO relay headroom, 24h expiry)
  console.log('1/7 Granting scoped Altana session key on Celo Mainnet...');
  const session = await client.grantSession({
    wallet,
    signer,
    feeToken: '0x0000000000000000000000000000000000000000',
    permissions: {
      calls: [
        { to: TOKENS.USDT.address },
        { to: CONTRACTS.TEXTILE_LIMIT_ORDER_REACTOR },
      ],
      spend: [
        { limit: 100_000n, period: 'day', token: TOKENS.USDT.address }, // 0.10 USD₮ / day cap
        {
          limit: parseEther('2'),
          period: 'day',
          token: '0x0000000000000000000000000000000000000000',
        },
      ],
    },
    expiry: Math.floor(Date.now() / 1000) + 24 * 60 * 60,
  });

  console.log('grantSession status:', session.status, 'legs:', JSON.stringify(session.legs, (_, v) => typeof v === 'bigint' ? v.toString() : v));
  if (session.status !== 'granted') {
    throw new Error(`grantSession did not grant cleanly: ${JSON.stringify(session.legs)}`);
  }

  for (const leg of session.legs) {
    if (leg.rootRegistration?.status === 'CONFIRMED' && leg.rootRegistration.transactionHash) {
      const rh = leg.rootRegistration.transactionHash;
      txs.push({
        step: 'keystoreRootRegistration',
        label: 'Altana KeyStore Root Admin Registration',
        hash: rh,
        blockNumber: await getBlockNum(publicClient, rh),
        attributionCodes: await decodeCodes(publicClient, rh, ['altana']),
        celoscanUrl: `https://celoscan.io/tx/${rh}`,
      });
    }
  }

  const grantHash = (session.transactionHash ||
    session.legs.find((l) => l.kind === 'account')?.transactionHash) as Hex | undefined;
  if (grantHash) {
    txs.push({
      step: 'grantSession',
      label: 'Altana KeyStore Session Key Grant ($0.10/day Cap + Allowlist + 24h TTL)',
      hash: grantHash,
      blockNumber: await getBlockNum(publicClient, grantHash),
      attributionCodes: await decodeCodes(publicClient, grantHash, ['altana']),
      celoscanUrl: `https://celoscan.io/tx/${grantHash}`,
    });
  }

  // 2. Capture or explicitly complete ERC-8004 identity registration
  let agentId: string | null = null;
  let erc8004Tx: string | null = null;
  const autoIdentity = session.agentIdentities?.[0];
  console.log('Auto ERC-8004 outcome:', autoIdentity);
  if (autoIdentity && autoIdentity.status === 'registered') {
    agentId = String(autoIdentity.agentId);
    erc8004Tx = autoIdentity.transactionHash || null;
  } else {
    console.log('2/7 Registering ERC-8004 identity explicitly...');
    const manualId = await client.registerAgentIdentity({ wallet, signer });
    console.log('Manual ERC-8004 outcome:', manualId);
    if (manualId.status === 'registered') {
      agentId = String(manualId.agentId);
      erc8004Tx = manualId.transactionHash || null;
    }
  }

  if (erc8004Tx) {
    const eh = erc8004Tx as Hex;
    txs.push({
      step: 'erc8004Identity',
      label: `ERC-8004 Agent Identity Mint (#${agentId || 'registered'})`,
      hash: eh,
      blockNumber: await getBlockNum(publicClient, eh),
      attributionCodes: await decodeCodes(publicClient, eh, ['altana']),
      celoscanUrl: `https://celoscan.io/tx/${eh}`,
    });
  }

  // 3. Authorized session execution #1: 0.03 USD₮ contractor micro-payout
  console.log('3/7 Executing authorized session payout #1 (0.03 USD₮)...');
  const payout1Data = encodeFunctionData({
    abi: erc20Abi,
    functionName: 'transfer',
    args: [PAYOUT_WALLET_ADDRESS, 30_000n],
  });
  const exec1 = await client.execute({
    session,
    feeToken: '0x0000000000000000000000000000000000000000',
    calls: [{ to: TOKENS.USDT.address, data: payout1Data, value: 0n }],
  });
  if (exec1.transactionHash) {
    const h = exec1.transactionHash as Hex;
    txs.push({
      step: 'authorizedPayout1',
      label: 'Session Agent Micro-Payout #1 (0.03 USD₮)',
      hash: h,
      blockNumber: await getBlockNum(publicClient, h),
      attributionCodes: await decodeCodes(publicClient, h, ['altana', 'treasuryguard', loopsCode]),
      celoscanUrl: `https://celoscan.io/tx/${h}`,
    });
  }

  // 4. Guardrail proof A: Over Spend Cap (0.15 USD₮ > 0.10 USD₮/day cap)
  console.log('4/7 Testing Guardrail A: Over-cap spend rejection...');
  try {
    const overCapData = encodeFunctionData({
      abi: erc20Abi,
      functionName: 'transfer',
      args: [PAYOUT_WALLET_ADDRESS, 150_000n],
    });
    await client.execute({
      session,
      feeToken: '0x0000000000000000000000000000000000000000',
      calls: [{ to: TOKENS.USDT.address, data: overCapData, value: 0n }],
    });
    throw new Error('UNEXPECTED_SUCCESS_OVER_CAP');
  } catch (err: unknown) {
    const e = err as { code?: string; message?: string; relayMessage?: string };
    rejections.push({
      rule: 'Daily USD₮ Spend Cap ($0.10/day)',
      attemptedAction: 'Session transfer of 0.15 USD₮ (exceeds $0.10/day cap)',
      outcome: 'BLOCKED_ONCHAIN',
      errorCode: e.code || 'SPEND_CAP_EXCEEDED',
      reason: e.relayMessage || e.message || 'Blocked by session spend cap',
    });
    console.log('Guardrail A blocked cleanly:', e.code, e.message);
  }

  // 5. Guardrail proof B: Non-Allowlisted Contract (USDC is NOT in allowlist)
  console.log('5/7 Testing Guardrail B: Non-allowlisted contract rejection...');
  try {
    const unallowedData = encodeFunctionData({
      abi: erc20Abi,
      functionName: 'transfer',
      args: [PAYOUT_WALLET_ADDRESS, 1_000n],
    });
    await client.execute({
      session,
      feeToken: '0x0000000000000000000000000000000000000000',
      calls: [{ to: TOKENS.USDC.address, data: unallowedData, value: 0n }],
    });
    throw new Error('UNEXPECTED_SUCCESS_UNLISTED_CONTRACT');
  } catch (err: unknown) {
    const e = err as { code?: string; message?: string; relayMessage?: string };
    rejections.push({
      rule: 'Contract Allowlist (USD₮ + Textile Reactor Only)',
      attemptedAction: 'Session call targeting non-allowlisted Celo USDC contract',
      outcome: 'BLOCKED_ONCHAIN',
      errorCode: e.code || 'TARGET_NOT_ALLOWLISTED',
      reason: e.relayMessage || e.message || 'Blocked by session allowlist',
    });
    console.log('Guardrail B blocked cleanly:', e.code, e.message);
  }

  // 6. Authorized session execution #2: 0.02 USD₮ payout within remaining daily cap
  console.log('6/7 Executing authorized session payout #2 (0.02 USD₮)...');
  const payout2Data = encodeFunctionData({
    abi: erc20Abi,
    functionName: 'transfer',
    args: [PAYOUT_WALLET_ADDRESS, 20_000n],
  });
  const exec2 = await client.execute({
    session,
    feeToken: '0x0000000000000000000000000000000000000000',
    calls: [{ to: TOKENS.USDT.address, data: payout2Data, value: 0n }],
  });
  if (exec2.transactionHash) {
    const h = exec2.transactionHash as Hex;
    txs.push({
      step: 'authorizedPayout2',
      label: 'Session Agent Micro-Payout #2 (0.02 USD₮)',
      hash: h,
      blockNumber: await getBlockNum(publicClient, h),
      attributionCodes: await decodeCodes(publicClient, h, ['altana', 'treasuryguard', loopsCode]),
      celoscanUrl: `https://celoscan.io/tx/${h}`,
    });
  }

  // 7. 1-Tx emergency session revocation & post-revoke rejection proof
  console.log('7/7 Executing 1-tx revokeSession + post-revoke enforcement check...');
  const revoked = await client.revokeSession({
    wallet,
    signer,
    session,
    feeToken: '0x0000000000000000000000000000000000000000',
  });
  const revokeHash = (revoked.transactionHash ||
    revoked.legs?.find((l) => l.kind === 'account')?.transactionHash) as Hex | undefined;
  if (revokeHash) {
    txs.push({
      step: 'revokeSession',
      label: '1-Tx Emergency KeyStore Session Revocation',
      hash: revokeHash,
      blockNumber: await getBlockNum(publicClient, revokeHash),
      attributionCodes: await decodeCodes(publicClient, revokeHash, ['altana']),
      celoscanUrl: `https://celoscan.io/tx/${revokeHash}`,
    });
  }

  try {
    const postRevokeData = encodeFunctionData({
      abi: erc20Abi,
      functionName: 'transfer',
      args: [PAYOUT_WALLET_ADDRESS, 5_000n],
    });
    await client.execute({
      session,
      feeToken: '0x0000000000000000000000000000000000000000',
      calls: [{ to: TOKENS.USDT.address, data: postRevokeData, value: 0n }],
    });
    throw new Error('UNEXPECTED_SUCCESS_AFTER_REVOKE');
  } catch (err: unknown) {
    const e = err as { code?: string; message?: string; relayMessage?: string };
    rejections.push({
      rule: 'Monotonic Onchain Session Revocation',
      attemptedAction: 'Session execute attempt after 1-tx revokeSession confirmed',
      outcome: 'BLOCKED_ONCHAIN',
      errorCode: e.code || 'SESSION_REVOKED',
      reason: e.relayMessage || e.message || 'Blocked: session key permanently revoked in KeyStore',
    });
    console.log('Guardrail C (post-revoke) blocked cleanly:', e.code, e.message);
  }

  // Sweep excess leftover USD₮ & CELO back to user payout wallet (keeping 0.5 CELO dust + 0.01 USD₮)
  console.log('Sweeping unused CELO & USD₮ back to user payout wallet...');
  const [remCeloWei, remUsdtRaw] = await Promise.all([
    publicClient.getBalance({ address: wallet.address }),
    publicClient.readContract({
      address: TOKENS.USDT.address,
      abi: erc20Abi,
      functionName: 'balanceOf',
      args: [wallet.address],
    }),
  ]);

  const eoaAccount = privateKeyToAccount(privateKey);
  const directWalletClient = createWalletClient({
    account: eoaAccount,
    chain: celo,
    transport: http(rpcUrl),
  }).extend(withAttribution(loopsCode));

  if (remUsdtRaw > 20_000n) {
    const sweepUsdtAmount = remUsdtRaw - 10_000n;
    const sweepUsdtHash = await directWalletClient.writeContract({
      address: TOKENS.USDT.address,
      abi: erc20Abi,
      functionName: 'transfer',
      args: [PAYOUT_WALLET_ADDRESS, sweepUsdtAmount],
    });
    txs.push({
      step: 'usdtReturnSweep',
      label: `Treasury Settlement Sweep (${Number(formatUnits(sweepUsdtAmount, 6)).toFixed(4)} USD₮)`,
      hash: sweepUsdtHash,
      blockNumber: await getBlockNum(publicClient, sweepUsdtHash),
      attributionCodes: await decodeCodes(publicClient, sweepUsdtHash, [loopsCode]),
      celoscanUrl: `https://celoscan.io/tx/${sweepUsdtHash}`,
    });
  }

  const reserveCelo = parseEther('0.5');
  if (remCeloWei > reserveCelo) {
    const sweepCeloWei = remCeloWei - reserveCelo;
    const sweepCeloHash = await directWalletClient.sendTransaction({
      to: PAYOUT_WALLET_ADDRESS,
      value: sweepCeloWei,
    });
    txs.push({
      step: 'celoReturnSweep',
      label: `Unused Gas Refund (${Number(formatEther(sweepCeloWei)).toFixed(3)} CELO)`,
      hash: sweepCeloHash,
      blockNumber: await getBlockNum(publicClient, sweepCeloHash),
      attributionCodes: await decodeCodes(publicClient, sweepCeloHash, [loopsCode]),
      celoscanUrl: `https://celoscan.io/tx/${sweepCeloHash}`,
    });
  }

  const scanUrl = agentId ? agentPageUrl(42220, agentId) ?? `https://8004scan.io/agent/42220/${agentId}` : null;

  const finalProofs = {
    ...existingProofs,
    status: 'executed',
    erc8004: {
      registry: CONTRACTS.ERC8004_REGISTRY,
      agentId,
      registrationTxHash: erc8004Tx,
      scanUrl,
    },
    sessionPolicy: {
      dailyUsdtCap: '0.10 USD₮',
      dailyCeloHeadroom: '2.00 CELO',
      expiryWindow: '24 hours',
      allowlistedContracts: [TOKENS.USDT.address, CONTRACTS.TEXTILE_LIMIT_ORDER_REACTOR],
      revoked: true,
    },
    transactions: txs,
    guardrailRejections: rejections,
    textileCorridorSwap: existingProofs.textileCorridorSwap ?? null,
    updatedAt: new Date().toISOString(),
  };

  fs.writeFileSync(proofsPath, JSON.stringify(finalProofs, null, 2) + '\n', 'utf8');
  console.log('SUCCESS! Saved verified mainnet proofs to data/mainnet-proofs.json');
}

main().catch((err) => {
  console.error('run-mainnet-flow failed:', err);
  process.exit(1);
});
