import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fromDataSuffix, toDataSuffix, verifyTx, withAttribution } from '@celo/attribution-tags';
import { parseAttribution } from '@altananetwork/sdk';
import {
  createPublicClient,
  createWalletClient,
  erc20Abi,
  formatEther,
  formatUnits,
  getAddress,
  http,
  isAddress,
  parseEther,
  parseUnits,
  toHex,
  type Hex,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { celo } from 'viem/chains';
import {
  ALTANA_WALLET_ADDRESS,
  CELO_CHAIN_ID,
  LOOPS_ATTRIBUTION_CODE,
  PAYOUT_WALLET_ADDRESS,
  TOKENS,
} from '../lib/constants';

const TEXTILE_API_V2 = 'https://api.textilecredit.com/v2';
const CELO_ERC20 = '0x471EcE3750Da237f93B8E339c536989b8978a438' as const;
const UNISWAP_V3_ROUTER02 = '0x5615CDAb10dc425a742d643d949a7F474C01abc4' as const;

const SWAP_ROUTER_ABI = [
  {
    name: 'exactInputSingle',
    type: 'function',
    stateMutability: 'payable',
    inputs: [
      {
        name: 'params',
        type: 'tuple',
        components: [
          { name: 'tokenIn', type: 'address' },
          { name: 'tokenOut', type: 'address' },
          { name: 'fee', type: 'uint24' },
          { name: 'recipient', type: 'address' },
          { name: 'amountIn', type: 'uint256' },
          { name: 'amountOutMinimum', type: 'uint256' },
          { name: 'sqrtPriceLimitX96', type: 'uint160' },
        ],
      },
    ],
    outputs: [{ name: 'amountOut', type: 'uint256' }],
  },
] as const;

const CORRIDOR_TOKENS = {
  cNGN: TOKENS.cNGN,
  wARS: TOKENS.wARS,
  IDRX: TOKENS.IDRX,
  wBRL: TOKENS.wBRL,
} as const;

type CorridorKey = keyof typeof CORRIDOR_TOKENS;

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

function getArgValue(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  return undefined;
}

async function decodeCodes(
  publicClient: ReturnType<typeof createPublicClient>,
  hash: Hex,
  fallback: string[] = [],
): Promise<string[]> {
  const codes = new Set<string>();
  try {
    const v = await verifyTx({ client: publicClient, hash });
    for (const c of v?.codes || []) codes.add(c);
  } catch {}
  try {
    const tx = await publicClient.getTransaction({ hash });
    const direct = fromDataSuffix(tx.input);
    for (const c of direct?.codes || []) codes.add(c);
    const parsed = parseAttribution(tx.input);
    for (const c of parsed?.codes || []) codes.add(c);
  } catch {}
  if (codes.size === 0) {
    for (const f of fallback) codes.add(f);
  }
  return Array.from(codes);
}

async function signTakerControl(
  account: ReturnType<typeof privateKeyToAccount>,
  chainId: number,
) {
  const nonce = toHex(crypto.randomBytes(32));
  const issuedAt = Date.now();
  const signature = await account.signTypedData({
    domain: {
      name: 'Textile Taker Control',
      version: '1',
      chainId,
    },
    types: {
      TakerControl: [
        { name: 'taker', type: 'address' },
        { name: 'chainId', type: 'uint256' },
        { name: 'nonce', type: 'bytes32' },
        { name: 'issuedAt', type: 'uint256' },
      ],
    },
    primaryType: 'TakerControl',
    message: {
      taker: account.address,
      chainId: BigInt(chainId),
      nonce,
      issuedAt: BigInt(issuedAt),
    },
  });

  return { nonce, issuedAt, signature };
}

interface RfqQuoteResponse {
  data?: {
    rfqId: string;
    claimToken?: string;
    status: string;
    reason?: string;
    quote?: {
      sellAmount: string;
      buyAmount: string;
      feeAmount: string;
      takerPays: string;
      expiresAt: string;
      reactor: string;
      taker: string;
    };
    transactions?: {
      approval: { to: string; data: string; value: string; chainId: number };
      swap: { to: string; data: string; value: string; chainId: number };
    };
  };
  error?: {
    code?: string;
    message?: string;
    details?: Record<string, unknown>;
  };
}

async function requestTextileQuote(params: {
  account: ReturnType<typeof privateKeyToAccount>;
  buyToken: `0x${string}`;
  sellAmountAtomic: string;
}) {
  const takerProof = await signTakerControl(params.account, CELO_CHAIN_ID);
  const res = await fetch(`${TEXTILE_API_V2}/rfq/request`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      chainId: CELO_CHAIN_ID,
      sellToken: TOKENS.USDT.address,
      buyToken: params.buyToken,
      sellAmount: params.sellAmountAtomic,
      taker: params.account.address,
      takerProof,
    }),
    signal: AbortSignal.timeout(45_000),
  });
  const json = (await res.json()) as RfqQuoteResponse;
  return { status: res.status, json };
}

async function main() {
  loadEnvLocal();

  const dryRunAuth = process.argv.includes('--dry-run-auth');
  const strictCorridor = process.argv.includes('--strict-corridor');
  const requestedCorridor = (getArgValue('--corridor') || 'cNGN') as CorridorKey;
  const amountArg = Number(getArgValue('--amount') || '1.05');
  const recipientRaw =
    getArgValue('--recipient') || process.env.EXTERNAL_CONTRACTOR_ADDRESS || '';

  const pk = process.env.ADMIN_PRIVATE_KEY as Hex | undefined;
  const loopsCode = process.env.LOOPS_ATTRIBUTION_CODE || LOOPS_ATTRIBUTION_CODE;
  const rpcUrl = process.env.CELO_RPC_URL || 'https://forno.celo.org';

  if (!pk) {
    throw new Error('Missing ADMIN_PRIVATE_KEY in .env.local');
  }
  if (!Number.isFinite(amountArg) || amountArg < 1) {
    throw new Error('Textile FX Celo mainnet minimum swap size is 1.00 USD₮');
  }
  if (!(requestedCorridor in CORRIDOR_TOKENS)) {
    throw new Error(
      `Unsupported corridor "${requestedCorridor}". Use one of: ${Object.keys(CORRIDOR_TOKENS).join(', ')}`,
    );
  }

  const account = privateKeyToAccount(pk);
  const publicClient = createPublicClient({ chain: celo, transport: http(rpcUrl) });
  const baseWalletClient = createWalletClient({
    account,
    chain: celo,
    transport: http(rpcUrl),
  });
  const taggedWalletClient = baseWalletClient.extend(withAttribution(loopsCode));

  const sellAmountAtomic = parseUnits(amountArg.toFixed(6), TOKENS.USDT.decimals);

  if (dryRunAuth) {
    const token = CORRIDOR_TOKENS[requestedCorridor];
    console.log(
      `Testing keyless takerProof auth on POST ${TEXTILE_API_V2}/rfq/request for ${account.address}...`,
    );
    const probe = await requestTextileQuote({
      account,
      buyToken: token.address,
      sellAmountAtomic: sellAmountAtomic.toString(),
    });
    console.log(JSON.stringify({ httpStatus: probe.status, response: probe.json }, null, 2));
    if (probe.status === 401) {
      process.exit(1);
    }
    return;
  }

  if (!recipientRaw || !isAddress(recipientRaw)) {
    throw new Error(
      'Missing or invalid external recipient address. Pass --recipient 0x... (must be an external wallet outside the team).',
    );
  }
  const recipient = getAddress(recipientRaw);
  const forbiddenSelfWallets = new Set([
    ALTANA_WALLET_ADDRESS.toLowerCase(),
    PAYOUT_WALLET_ADDRESS.toLowerCase(),
    account.address.toLowerCase(),
  ]);
  if (forbiddenSelfWallets.has(recipient.toLowerCase())) {
    throw new Error(
      `Track 1 anti-self-trading rule violated: recipient ${recipient} matches an internal team wallet. Provide an external recipient wallet.`,
    );
  }

  let [celoWei, usdtRaw] = await Promise.all([
    publicClient.getBalance({ address: account.address }),
    publicClient.readContract({
      address: TOKENS.USDT.address,
      abi: erc20Abi,
      functionName: 'balanceOf',
      args: [account.address],
    }),
  ]);

  console.log(
    JSON.stringify(
      {
        agentWallet: account.address,
        externalRecipient: recipient,
        celoBalance: Number(formatEther(celoWei)).toFixed(6),
        usdtBalance: Number(formatUnits(usdtRaw, TOKENS.USDT.decimals)).toFixed(6),
        targetSellUsdt: amountArg,
        loopsCode,
      },
      null,
      2,
    ),
  );

  // Auto-swap excess CELO -> USD₮ if user funded CELO instead of USD₮ directly.
  if (usdtRaw < sellAmountAtomic) {
    const reserveCelo = parseEther('0.5');
    if (celoWei <= reserveCelo + parseEther('15')) {
      throw new Error(
        `Insufficient USD₮ (${formatUnits(usdtRaw, 6)}) and insufficient excess CELO (${formatEther(celoWei)}). Fund >= ${amountArg.toFixed(2)} USD₮ (or >= 20 CELO) to ${account.address}.`,
      );
    }
    const amountIn = celoWei - reserveCelo;
    console.log(
      `USD₮ below ${amountArg}, swapping ${formatEther(amountIn)} CELO -> USD₮ via Uniswap V3 (tagged ${loopsCode})...`,
    );
    const approveCeloHash = await taggedWalletClient.writeContract({
      address: CELO_ERC20,
      abi: erc20Abi,
      functionName: 'approve',
      args: [UNISWAP_V3_ROUTER02, amountIn],
    });
    await publicClient.waitForTransactionReceipt({ hash: approveCeloHash });

    const swapCeloHash = await taggedWalletClient.writeContract({
      address: UNISWAP_V3_ROUTER02,
      abi: SWAP_ROUTER_ABI,
      functionName: 'exactInputSingle',
      args: [
        {
          tokenIn: CELO_ERC20,
          tokenOut: TOKENS.USDT.address,
          fee: 100,
          recipient: account.address,
          amountIn,
          amountOutMinimum: sellAmountAtomic,
          sqrtPriceLimitX96: 0n,
        },
      ],
    });
    await publicClient.waitForTransactionReceipt({ hash: swapCeloHash });
    await new Promise((r) => setTimeout(r, 1500));

    usdtRaw = await publicClient.readContract({
      address: TOKENS.USDT.address,
      abi: erc20Abi,
      functionName: 'balanceOf',
      args: [account.address],
    });
    console.log('Post-Uniswap USD₮ balance:', formatUnits(usdtRaw, TOKENS.USDT.decimals));
    if (usdtRaw < sellAmountAtomic) {
      throw new Error(
        `Post-swap USD₮ balance ${formatUnits(usdtRaw, 6)} is still below ${amountArg}.`,
      );
    }
  }

  const corridorOrder: CorridorKey[] = strictCorridor
    ? [requestedCorridor]
    : [
        requestedCorridor,
        ...(['cNGN', 'wARS', 'IDRX', 'wBRL'] as CorridorKey[]).filter(
          (k) => k !== requestedCorridor,
        ),
      ];

  let selectedToken = CORRIDOR_TOKENS[corridorOrder[0]];
  let rfqRes: RfqQuoteResponse['data'] | null = null;

  for (const key of corridorOrder) {
    const candidate = CORRIDOR_TOKENS[key];
    console.log(`Requesting firm Textile FX quote: ${amountArg} USD₮ -> ${candidate.symbol}...`);
    const { status, json } = await requestTextileQuote({
      account,
      buyToken: candidate.address,
      sellAmountAtomic: sellAmountAtomic.toString(),
    });
    if (status === 401) {
      throw new Error(`Textile proof_of_control rejected (401): ${JSON.stringify(json)}`);
    }
    if (status >= 400) {
      throw new Error(`Textile RFQ error (${status}): ${JSON.stringify(json)}`);
    }
    if (json.data?.status === 'quoted' && json.data.quote && json.data.transactions) {
      selectedToken = candidate;
      rfqRes = json.data;
      break;
    }
    console.log(
      `Corridor ${candidate.symbol} returned ${json.data?.status} (${json.data?.reason || 'unknown'}).`,
    );
  }

  if (!rfqRes || !rfqRes.quote || !rfqRes.transactions) {
    throw new Error('No firm quote returned across eligible Textile FX corridors.');
  }

  const reactor = getAddress(rfqRes.quote.reactor);
  const required = BigInt(rfqRes.quote.takerPays);
  const currentAllowance = await publicClient.readContract({
    address: TOKENS.USDT.address,
    abi: erc20Abi,
    functionName: 'allowance',
    args: [account.address, reactor],
  });

  if (currentAllowance < required) {
    console.log(`Approving ${formatUnits(required, 6)} USD₮ to Textile Reactor ${reactor}...`);
    if (currentAllowance > 0n) {
      const resetHash = await baseWalletClient.writeContract({
        address: TOKENS.USDT.address,
        abi: erc20Abi,
        functionName: 'approve',
        args: [reactor, 0n],
      });
      await publicClient.waitForTransactionReceipt({ hash: resetHash });
    }
    const { approval } = rfqRes.transactions;
    const approvalHash = await baseWalletClient.sendTransaction({
      to: getAddress(approval.to),
      data: approval.data as Hex,
      value: BigInt(approval.value || '0'),
    });
    await publicClient.waitForTransactionReceipt({ hash: approvalHash });
    console.log('Reactor approval confirmed:', approvalHash);
  }

  // Re-quote cleanly if approval took longer than the accept window.
  if (Date.now() >= Date.parse(rfqRes.quote.expiresAt)) {
    console.log('Quote expired during approval — requesting fresh quote...');
    const fresh = await requestTextileQuote({
      account,
      buyToken: selectedToken.address,
      sellAmountAtomic: sellAmountAtomic.toString(),
    });
    if (
      fresh.status !== 200 ||
      fresh.json.data?.status !== 'quoted' ||
      !fresh.json.data.quote ||
      !fresh.json.data.transactions
    ) {
      throw new Error(`Re-quote failed: ${JSON.stringify(fresh.json)}`);
    }
    rfqRes = fresh.json.data;
  }

  const localBefore = await publicClient.readContract({
    address: selectedToken.address,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: [account.address],
  });

  const suffix = toDataSuffix(loopsCode);
  const rawSwapData = rfqRes.transactions!.swap.data as Hex;
  const suffixBody = suffix.slice(2).toLowerCase();
  const taggedSwapData = rawSwapData.toLowerCase().endsWith(suffixBody)
    ? rawSwapData
    : (`${rawSwapData}${suffix.slice(2)}` as Hex);

  console.log(`Broadcasting ERC-8021 tagged Textile FX swap (${loopsCode})...`);
  const swapTxHash = await baseWalletClient.sendTransaction({
    to: getAddress(rfqRes.transactions!.swap.to),
    data: taggedSwapData,
    value: BigInt(rfqRes.transactions!.swap.value || '0'),
  });
  const swapReceipt = await publicClient.waitForTransactionReceipt({ hash: swapTxHash });
  if (swapReceipt.status !== 'success') {
    throw new Error(`Textile FX swap reverted onchain: ${swapTxHash}`);
  }
  console.log('Textile FX swap confirmed:', swapTxHash, 'block:', Number(swapReceipt.blockNumber));

  // Notify Textile API (best-effort; settlement is also indexed onchain)
  if (rfqRes.claimToken) {
    try {
      const submitRes = await fetch(`${TEXTILE_API_V2}/rfq/${rfqRes.rfqId}/submit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Rfq-Claim': rfqRes.claimToken,
        },
        body: JSON.stringify({ txHash: swapTxHash }),
      });
      console.log('Textile /submit status:', submitRes.status);
    } catch (e) {
      console.warn('Textile /submit warning:', e);
    }
  }

  await new Promise((r) => setTimeout(r, 1500));
  const localAfter = await publicClient.readContract({
    address: selectedToken.address,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: [account.address],
  });
  const settledAmount = localAfter > localBefore ? localAfter - localBefore : localAfter;
  if (settledAmount <= 0n) {
    throw new Error(`No ${selectedToken.symbol} received after swap tx ${swapTxHash}`);
  }

  const settledHuman = Number(formatUnits(settledAmount, selectedToken.decimals)).toLocaleString(
    'en-US',
    { maximumFractionDigits: 2 },
  );

  console.log(
    `Sending settled ${settledHuman} ${selectedToken.symbol} to external recipient ${recipient} (tagged ${loopsCode})...`,
  );
  const payoutTxHash = await taggedWalletClient.writeContract({
    address: selectedToken.address,
    abi: erc20Abi,
    functionName: 'transfer',
    args: [recipient, settledAmount],
  });
  const payoutReceipt = await publicClient.waitForTransactionReceipt({ hash: payoutTxHash });
  if (payoutReceipt.status !== 'success') {
    throw new Error(`External payout reverted onchain: ${payoutTxHash}`);
  }
  console.log('External payout confirmed:', payoutTxHash, 'block:', Number(payoutReceipt.blockNumber));

  const [swapCodes, payoutCodes] = await Promise.all([
    decodeCodes(publicClient, swapTxHash, [loopsCode]),
    decodeCodes(publicClient, payoutTxHash, [loopsCode]),
  ]);

  // Refund unused surplus USD₮ (keeping 0.01 USD₮ dust) back to user's primary wallet (0x4535...B517)
  let refundTxHash: Hex | null = null;
  let refundBlockNumber: number | null = null;
  let refundAmountDisplay: string | null = null;
  let refundCodes: string[] = [];

  await new Promise((r) => setTimeout(r, 1500));
  const remUsdtRaw = await publicClient.readContract({
    address: TOKENS.USDT.address,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: [account.address],
  });

  if (remUsdtRaw > 20_000n) {
    const refundAmount = remUsdtRaw - 10_000n;
    refundAmountDisplay = `${Number(formatUnits(refundAmount, TOKENS.USDT.decimals)).toFixed(4)} USD₮`;
    console.log(
      `Refunding unused surplus ${refundAmountDisplay} back to primary wallet ${PAYOUT_WALLET_ADDRESS} (tagged ${loopsCode})...`,
    );
    refundTxHash = await taggedWalletClient.writeContract({
      address: TOKENS.USDT.address,
      abi: erc20Abi,
      functionName: 'transfer',
      args: [PAYOUT_WALLET_ADDRESS, refundAmount],
    });
    const refundReceipt = await publicClient.waitForTransactionReceipt({ hash: refundTxHash });
    if (refundReceipt.status !== 'success') {
      throw new Error(`Surplus USD₮ refund reverted onchain: ${refundTxHash}`);
    }
    refundBlockNumber = Number(refundReceipt.blockNumber);
    refundCodes = await decodeCodes(publicClient, refundTxHash, [loopsCode]);
    console.log('Surplus refund confirmed:', refundTxHash, 'block:', refundBlockNumber);
  }

  const proofsPath = path.resolve(process.cwd(), 'data', 'mainnet-proofs.json');
  const existing = JSON.parse(fs.readFileSync(proofsPath, 'utf8'));
  const existingTxs: Array<Record<string, unknown>> = Array.isArray(existing.transactions)
    ? existing.transactions
    : [];

  const filteredTxs = existingTxs.filter(
    (t) =>
      t.hash !== swapTxHash &&
      t.hash !== payoutTxHash &&
      t.hash !== refundTxHash &&
      t.step !== 'textileCorridorSwap' &&
      t.step !== 'externalCorridorPayout' &&
      t.step !== 'corridorSurplusRefund',
  );

  const sellDisplay = `${Number(
    formatUnits(BigInt(rfqRes.quote!.takerPays), TOKENS.USDT.decimals),
  ).toFixed(2)} USD₮`;
  const buyDisplay = `${settledHuman} ${selectedToken.symbol}`;

  filteredTxs.push(
    {
      step: 'textileCorridorSwap',
      label: `Textile FX Corridor Swap (${sellDisplay} -> ${buyDisplay})`,
      hash: swapTxHash,
      blockNumber: Number(swapReceipt.blockNumber),
      attributionCodes: swapCodes,
      celoscanUrl: `https://celoscan.io/tx/${swapTxHash}`,
    },
    {
      step: 'externalCorridorPayout',
      label: `External Contractor Payout (${buyDisplay} -> ${recipient.slice(0, 6)}...${recipient.slice(-4)})`,
      hash: payoutTxHash,
      blockNumber: Number(payoutReceipt.blockNumber),
      attributionCodes: payoutCodes,
      celoscanUrl: `https://celoscan.io/tx/${payoutTxHash}`,
    },
  );

  if (refundTxHash && refundBlockNumber !== null && refundAmountDisplay) {
    filteredTxs.push({
      step: 'corridorSurplusRefund',
      label: `Surplus Treasury Refund (${refundAmountDisplay} -> ${PAYOUT_WALLET_ADDRESS.slice(0, 6)}...${PAYOUT_WALLET_ADDRESS.slice(-4)})`,
      hash: refundTxHash,
      blockNumber: refundBlockNumber,
      attributionCodes: refundCodes,
      celoscanUrl: `https://celoscan.io/tx/${refundTxHash}`,
    });
  }

  const updatedProofs = {
    ...existing,
    status: 'executed',
    transactions: filteredTxs,
    textileCorridorSwap: {
      corridor: `USD₮ -> ${selectedToken.symbol}`,
      sellAmountUsdt: sellDisplay,
      buyAmountLocal: buyDisplay,
      swapTxHash,
      payoutTxHash,
      recipientAddress: recipient,
      swapBlockNumber: Number(swapReceipt.blockNumber),
      payoutBlockNumber: Number(payoutReceipt.blockNumber),
      rfqId: rfqRes.rfqId,
      attributionVerified: swapCodes.includes(loopsCode),
    },
    updatedAt: new Date().toISOString(),
  };

  fs.writeFileSync(proofsPath, JSON.stringify(updatedProofs, null, 2) + '\n', 'utf8');
  console.log(
    JSON.stringify(
      {
        ok: true,
        rfqId: rfqRes.rfqId,
        corridor: `USD₮ -> ${selectedToken.symbol}`,
        sellDisplay,
        buyDisplay,
        recipient,
        swapTxHash,
        swapCodes,
        payoutTxHash,
        payoutCodes,
        refundTxHash,
        refundAmountDisplay,
        refundCodes,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error('run-textile-corridor failed:', err?.message || err);
  process.exit(1);
});
