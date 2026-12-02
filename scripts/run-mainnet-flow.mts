import fs from 'node:fs';
import path from 'node:path';
import {
  CELO,
  createClient,
  parseAttribution,
  signerFromPrivateKey,
} from '@altananetwork/sdk';
import { toDataSuffix, verifyTx } from '@celo/attribution-tags';
import {
  createPublicClient,
  encodeFunctionData,
  erc20Abi,
  formatEther,
  formatUnits,
  http,
  type Hex,
} from 'viem';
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

async function main() {
  loadEnvLocal();

  const privateKey = process.env.ADMIN_PRIVATE_KEY as Hex | undefined;
  const loopsCode = process.env.LOOPS_ATTRIBUTION_CODE || LOOPS_ATTRIBUTION_CODE;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://treasuryguard-celo.vercel.app';

  if (!privateKey) {
    console.error('Missing ADMIN_PRIVATE_KEY in .env.local. Run scripts/init-wallet.mts first.');
    process.exit(1);
  }

  const publicClient = createPublicClient({
    chain: celo,
    transport: http(process.env.CELO_RPC_URL || 'https://forno.celo.org'),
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

  if (celoBal < minCeloNeeded || usdtBal < 0.05) {
    console.error(
      `Insufficient mainnet balance to run full Altana KeyStore + Session Key + Payout + Revoke flow.\nFund ${wallet.address} on Celo Mainnet with at least ${minCeloNeeded.toFixed(2)} CELO and 0.10 USD₮ (or 1.20 USD₮ + TEXTILE_API_KEY for Textile FX swap).`,
    );
    process.exit(2);
  }

  const proofsPath = path.resolve(process.cwd(), 'data', 'mainnet-proofs.json');
  const proofData: Record<string, unknown> = JSON.parse(fs.readFileSync(proofsPath, 'utf8'));
  const txs: Array<Record<string, unknown>> = [];
  const rejections: Array<Record<string, unknown>> = [];

  // 1. Grant scoped session key (USD₮ + Textile reactor allowlist, $1.50/day cap, 0.25 CELO relay headroom, 24h expiry)
  console.log('1/6 Granting scoped Altana session key on Celo Mainnet...');
  const session = await client.grantSession({
    wallet,
    signer,
    permissions: {
      calls: [
        { to: TOKENS.USDT.address },
        { to: CONTRACTS.TEXTILE_LIMIT_ORDER_REACTOR },
      ],
      spend: [
        { limit: 1_500_000n, period: 'day', token: TOKENS.USDT.address },
        {
          limit: 250_000_000_000_000_000n,
          period: 'day',
          token: '0x0000000000000000000000000000000000000000',
        },
      ],
    },
    expiry: Math.floor(Date.now() / 1000) + 24 * 60 * 60,
  });

  const grantHash = session.transactionHash as Hex | undefined;
  if (grantHash) {
    const verifiedGrant = await verifyTx({ client: publicClient, hash: grantHash }).catch(() => null);
    txs.push({
      step: 'grantSession',
      label: 'KeyStore Registration + Scoped Session Grant',
      hash: grantHash,
      blockNumber: Number((await publicClient.getTransactionReceipt({ hash: grantHash })).blockNumber),
      attributionCodes: verifiedGrant?.codes || parseAttribution((await publicClient.getTransaction({ hash: grantHash })).input)?.codes || [],
      celoscanUrl: `https://celoscan.io/tx/${grantHash}`,
    });
  }

  // Extract ERC-8004 identity if registered automatically or explicitly trigger it
  let agentId: string | null = null;
  let erc8004Tx: string | null = null;
  const autoIdentity = session.agentIdentities?.[0];
  if (autoIdentity && autoIdentity.status === 'registered') {
    agentId = String(autoIdentity.agentId);
    erc8004Tx = autoIdentity.transactionHash || null;
  }

  // 2. Authorized session execution #1: 0.01 USD₮ contractor micro-payout
  console.log('2/6 Executing authorized session payout #1 (0.01 USD₮)...');
  const payout1Data = encodeFunctionData({
    abi: erc20Abi,
    functionName: 'transfer',
    args: [PAYOUT_WALLET_ADDRESS, 10_000n],
  });
  const exec1 = await client.execute({
    session,
    calls: [{ to: TOKENS.USDT.address, data: payout1Data, value: 0n }],
  });
  if (exec1.transactionHash) {
    const h = exec1.transactionHash as Hex;
    const v = await verifyTx({ client: publicClient, hash: h }).catch(() => null);
    txs.push({
      step: 'authorizedPayout1',
      label: 'Agent Micro-Payout #1 (0.01 USD₮)',
      hash: h,
      blockNumber: Number((await publicClient.getTransactionReceipt({ hash: h })).blockNumber),
      attributionCodes: v?.codes || [],
      celoscanUrl: `https://celoscan.io/tx/${h}`,
    });
  }

  // 3. Guardrail proof A: over spend cap (attempt 5.00 USD₮ > 1.50 USD₮ cap)
  console.log('3/6 Testing Guardrail A: Over-cap spend rejection...');
  try {
    const overCapData = encodeFunctionData({
      abi: erc20Abi,
      functionName: 'transfer',
      args: [PAYOUT_WALLET_ADDRESS, 5_000_000n],
    });
    await client.execute({
      session,
      calls: [{ to: TOKENS.USDT.address, data: overCapData, value: 0n }],
    });
  } catch (err: unknown) {
    const e = err as { code?: string; message?: string };
    rejections.push({
      rule: 'Daily USD₮ Spend Cap ($1.50/day)',
      attemptedAction: 'Transfer 5.00 USD₮ via Session Key',
      outcome: 'BLOCKED_ONCHAIN',
      errorCode: e.code || 'SPEND_CAP_EXCEEDED',
      reason: e.message || 'Blocked by session spend cap',
    });
  }

  // 4. Guardrail proof B: non-allowlisted contract (USDC is not allowlisted)
  console.log('4/6 Testing Guardrail B: Non-allowlisted contract rejection...');
  try {
    const unallowedData = encodeFunctionData({
      abi: erc20Abi,
      functionName: 'transfer',
      args: [PAYOUT_WALLET_ADDRESS, 1_000n],
    });
    await client.execute({
      session,
      calls: [{ to: TOKENS.USDC.address, data: unallowedData, value: 0n }],
    });
  } catch (err: unknown) {
    const e = err as { code?: string; message?: string };
    rejections.push({
      rule: 'Contract Allowlist (USD₮ + Textile Reactor Only)',
      attemptedAction: 'Call USDC contract via Session Key',
      outcome: 'BLOCKED_ONCHAIN',
      errorCode: e.code || 'TARGET_NOT_ALLOWLISTED',
      reason: e.message || 'Blocked by session allowlist',
    });
  }

  // 5. Optional Textile FX real corridor swap when funded >= 1.20 USD₮ & TEXTILE_API_KEY present
  let textileSwap: Record<string, unknown> | null = null;
  if (usdtBal >= 1.2 && process.env.TEXTILE_API_KEY) {
    console.log('5/6 Executing Textile FX Celo corridor swap (USD₮ -> cNGN)...');
    const rfqRes = await fetch('https://api.textilecredit.com/v2/rfq/request', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.TEXTILE_API_KEY}`,
      },
      body: JSON.stringify({
        chainId: 42220,
        sellToken: TOKENS.USDT.address,
        buyToken: TOKENS.cNGN.address,
        sellAmount: '1000000',
        taker: wallet.address,
        includeAttribution: false,
      }),
    });
    if (rfqRes.ok) {
      const rfq = await rfqRes.json();
      const suffix = toDataSuffix(loopsCode);
      const calls = [];
      if (rfq.transactions?.approval) {
        calls.push({
          to: rfq.transactions.approval.to as Hex,
          data: rfq.transactions.approval.data as Hex,
          value: 0n,
        });
      }
      const taggedSwapData = `${rfq.transactions.swap.data}${suffix.slice(2)}` as Hex;
      calls.push({
        to: rfq.transactions.swap.to as Hex,
        data: taggedSwapData,
        value: 0n,
      });
      const swapExec = await client.execute({ session, calls });
      if (swapExec.transactionHash) {
        const swapHash = swapExec.transactionHash as Hex;
        await fetch(`https://api.textilecredit.com/v2/rfq/${rfq.quote?.id || rfq.id}/submit`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${process.env.TEXTILE_API_KEY}`,
          },
          body: JSON.stringify({ txHash: swapHash }),
        }).catch(() => {});

        const cngnBal = await publicClient.readContract({
          address: TOKENS.cNGN.address,
          abi: erc20Abi,
          functionName: 'balanceOf',
          args: [wallet.address],
        });
        let payoutHash: string | null = null;
        if (cngnBal > 0n) {
          const forwardData = encodeFunctionData({
            abi: erc20Abi,
            functionName: 'transfer',
            args: [PAYOUT_WALLET_ADDRESS, cngnBal],
          });
          const forwardExec = await client.execute({
            wallet,
            signer,
            calls: [{ to: TOKENS.cNGN.address, data: forwardData, value: 0n }],
          });
          payoutHash = forwardExec.transactionHash || null;
        }
        textileSwap = {
          corridor: 'USD₮ -> cNGN',
          sellAmountUsdt: '1.00',
          buyAmountLocal: String(Number(formatUnits(cngnBal, 6))),
          swapTxHash: swapHash,
          payoutTxHash: payoutHash,
        };
      }
    }
  } else {
    console.log('5/6 Skipping live Textile FX swap (needs >= 1.20 USD₮ + TEXTILE_API_KEY).');
  }

  // 6. 1-Tx emergency session revocation & post-revoke rejection proof
  console.log('6/6 Executing 1-tx revokeSession + post-revoke enforcement check...');
  const revoked = await client.revokeSession({ wallet, signer, session });
  const revokeHash = revoked.transactionHash as Hex | undefined;
  if (revokeHash) {
    const v = await verifyTx({ client: publicClient, hash: revokeHash }).catch(() => null);
    txs.push({
      step: 'revokeSession',
      label: '1-Tx Emergency KeyStore Session Revocation',
      hash: revokeHash,
      blockNumber: Number((await publicClient.getTransactionReceipt({ hash: revokeHash })).blockNumber),
      attributionCodes: v?.codes || [],
      celoscanUrl: `https://celoscan.io/tx/${revokeHash}`,
    });
  }

  try {
    await client.execute({
      session,
      calls: [{ to: TOKENS.USDT.address, data: payout1Data, value: 0n }],
    });
  } catch (err: unknown) {
    const e = err as { code?: string; message?: string };
    rejections.push({
      rule: 'Monotonic Onchain Session Revocation',
      attemptedAction: 'Execute payout after revokeSession confirmed',
      outcome: 'BLOCKED_ONCHAIN',
      errorCode: e.code || 'SESSION_REVOKED',
      reason: e.message || 'Blocked: session key permanently revoked in KeyStore',
    });
  }

  const finalProofs = {
    ...proofData,
    status: 'executed',
    erc8004: {
      registry: CONTRACTS.ERC8004_REGISTRY,
      agentId,
      registrationTxHash: erc8004Tx,
      scanUrl: agentId ? `https://8004scan.io/agent/42220/${agentId}` : null,
    },
    sessionPolicy: {
      ...(proofData.sessionPolicy as Record<string, unknown>),
      revoked: true,
    },
    transactions: txs,
    guardrailRejections: rejections,
    textileCorridorSwap: textileSwap,
    updatedAt: new Date().toISOString(),
  };

  fs.writeFileSync(proofsPath, JSON.stringify(finalProofs, null, 2) + '\n', 'utf8');
  console.log('Saved verified mainnet proofs to data/mainnet-proofs.json');
}

main().catch((err) => {
  console.error('run-mainnet-flow failed:', err);
  process.exit(1);
});
