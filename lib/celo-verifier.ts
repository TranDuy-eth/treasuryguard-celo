import fs from 'node:fs';
import path from 'node:path';
import { createPublicClient, formatEther, formatUnits, http, type Hex } from 'viem';
import { celo } from 'viem/chains';
import {
  fromDataSuffix,
  toDataSuffix,
  verifyTx,
} from '@celo/attribution-tags';
import { parseAttribution } from '@altananetwork/sdk';
import {
  ALTANA_WALLET_ADDRESS,
  CELO_EXPLORER_URL,
  CELO_RPC_URL,
  CONTRACTS,
  LOOPS_ATTRIBUTION_CODE,
  PAYOUT_WALLET_ADDRESS,
  TOKENS,
} from './constants';

const ERC20_BALANCE_ABI = [
  {
    name: 'balanceOf',
    type: 'function',
    stateMutability: 'view',
    inputs: [{ name: 'owner', type: 'address' }],
    outputs: [{ name: '', type: 'uint256' }],
  },
] as const;

const PRICE_FEED_ABI = [
  {
    name: 'latestRoundData',
    type: 'function',
    stateMutability: 'view',
    inputs: [],
    outputs: [
      { name: 'roundId', type: 'uint80' },
      { name: 'answer', type: 'int256' },
      { name: 'startedAt', type: 'uint256' },
      { name: 'updatedAt', type: 'uint256' },
      { name: 'answeredInRound', type: 'uint80' },
    ],
  },
] as const;

const KEYSTORE_CONTROLLER_ABI = [
  {
    name: 'getRegistrationFeeInWei',
    type: 'function',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint256' }],
  },
] as const;

const KEYSTORE_ABI = [
  {
    name: 'getKeys',
    type: 'function',
    stateMutability: 'view',
    inputs: [{ name: 'user', type: 'address' }],
    outputs: [{ name: '', type: 'bytes32[]' }],
  },
] as const;

export interface MainnetProofsData {
  status: 'awaiting_funding' | 'executed';
  chainId: number;
  network: string;
  altanaWalletAddress: string;
  payoutWalletAddress: string;
  loopsAttributionCode: string;
  erc8004: {
    registry: string;
    agentId: string | null;
    registrationTxHash: string | null;
    scanUrl: string | null;
  };
  sessionPolicy: {
    dailyUsdtCap: string;
    dailyCeloHeadroom: string;
    expiryWindow: string;
    allowlistedContracts: string[];
    revoked: boolean;
  };
  transactions: Array<{
    step: string;
    label: string;
    hash: string;
    blockNumber: number;
    attributionCodes: string[];
    celoscanUrl: string;
  }>;
  guardrailRejections: Array<{
    rule: string;
    attemptedAction: string;
    outcome: 'BLOCKED_ONCHAIN';
    errorCode: string;
    reason: string;
  }>;
  textileCorridorSwap: {
    corridor: string;
    sellAmountUsdt: string;
    buyAmountLocal: string;
    swapTxHash: string;
    payoutTxHash: string;
    recipientAddress?: string;
    swapBlockNumber?: number;
    payoutBlockNumber?: number;
    rfqId?: string;
    attributionVerified?: boolean;
  } | null;
  activationRequirement: string;
  updatedAt: string;
}

export function getPublicCeloClient() {
  return createPublicClient({
    chain: celo,
    transport: http(CELO_RPC_URL),
  });
}

export function readStoredProofs(): MainnetProofsData {
  const filePath = path.resolve(process.cwd(), 'data', 'mainnet-proofs.json');
  const raw = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(raw) as MainnetProofsData;
}

export function getAttributionSuffixHex(code: string = LOOPS_ATTRIBUTION_CODE): Hex {
  return toDataSuffix(code);
}

export async function getLiveTelemetry() {
  const client = getPublicCeloClient();

  const [
    blockNumber,
    gasPriceWei,
    agentCeloWei,
    payoutCeloWei,
    agentUsdtRaw,
    payoutUsdtRaw,
    priceRound,
    regFeeWei,
    keyHashes,
    erc8004Count,
    accountBytecode,
  ] = await Promise.all([
    client.getBlockNumber(),
    client.getGasPrice(),
    client.getBalance({ address: ALTANA_WALLET_ADDRESS }),
    client.getBalance({ address: PAYOUT_WALLET_ADDRESS }),
    client.readContract({
      address: TOKENS.USDT.address,
      abi: ERC20_BALANCE_ABI,
      functionName: 'balanceOf',
      args: [ALTANA_WALLET_ADDRESS],
    }),
    client.readContract({
      address: TOKENS.USDT.address,
      abi: ERC20_BALANCE_ABI,
      functionName: 'balanceOf',
      args: [PAYOUT_WALLET_ADDRESS],
    }),
    client.readContract({
      address: CONTRACTS.ALTANA_PRICE_FEED,
      abi: PRICE_FEED_ABI,
      functionName: 'latestRoundData',
    }),
    client.readContract({
      address: CONTRACTS.ALTANA_KEYSTORE_CONTROLLER,
      abi: KEYSTORE_CONTROLLER_ABI,
      functionName: 'getRegistrationFeeInWei',
    }),
    client.readContract({
      address: CONTRACTS.ALTANA_KEYSTORE,
      abi: KEYSTORE_ABI,
      functionName: 'getKeys',
      args: [ALTANA_WALLET_ADDRESS],
    }),
    client.readContract({
      address: CONTRACTS.ERC8004_REGISTRY,
      abi: ERC20_BALANCE_ABI,
      functionName: 'balanceOf',
      args: [ALTANA_WALLET_ADDRESS],
    }),
    client.getCode({ address: ALTANA_WALLET_ADDRESS }),
  ]);

  const celoUsdPrice = Number(priceRound[1]) / 1e8;
  const regFeeCelo = Number(formatEther(regFeeWei));
  const regFeeUsd = regFeeCelo * celoUsdPrice;
  const agentCelo = Number(formatEther(agentCeloWei));
  const agentUsdt = Number(formatUnits(agentUsdtRaw, TOKENS.USDT.decimals));
  const recommendedCeloTotal = Number((regFeeCelo * 2 + 1.5).toFixed(2));

  return {
    chainId: 42220,
    network: 'Celo Mainnet',
    rpcUrl: CELO_RPC_URL,
    blockNumber: Number(blockNumber),
    gasPriceGwei: Number((Number(gasPriceWei) / 1e9).toFixed(2)),
    celoUsdPrice: Number(celoUsdPrice.toFixed(6)),
    keystoreRegistrationFee: {
      wei: regFeeWei.toString(),
      celo: Number(regFeeCelo.toFixed(4)),
      usd: Number(regFeeUsd.toFixed(4)),
      recommendedFundingCelo: recommendedCeloTotal,
    },
    altanaWallet: {
      address: ALTANA_WALLET_ADDRESS,
      celoBalance: Number(agentCelo.toFixed(6)),
      usdtBalance: Number(agentUsdt.toFixed(6)),
      keystoreKeysCount: keyHashes.length,
      erc8004IdentityCount: Number(erc8004Count),
      delegatedSmartCodePresent: Boolean(accountBytecode && accountBytecode !== '0x'),
      isFundedForFullLifecycle: agentCelo >= regFeeCelo * 2 && agentUsdt >= 0.05,
      celoscanUrl: `${CELO_EXPLORER_URL}/address/${ALTANA_WALLET_ADDRESS}`,
      altanaExplorerUrl: `https://explorer.altana.network/account/${ALTANA_WALLET_ADDRESS}`,
    },
    payoutWallet: {
      address: PAYOUT_WALLET_ADDRESS,
      celoBalance: Number(Number(formatEther(payoutCeloWei)).toFixed(6)),
      usdtBalance: Number(Number(formatUnits(payoutUsdtRaw, TOKENS.USDT.decimals)).toFixed(6)),
      celoscanUrl: `${CELO_EXPLORER_URL}/address/${PAYOUT_WALLET_ADDRESS}`,
    },
    attribution: {
      loopsCode: LOOPS_ATTRIBUTION_CODE,
      sdkAppCode: ['altana', 'treasuryguard', LOOPS_ATTRIBUTION_CODE],
      dataSuffixHex: getAttributionSuffixHex(LOOPS_ATTRIBUTION_CODE),
    },
    timestamp: new Date().toISOString(),
  };
}

export async function verifyTxOnchain(hash: Hex) {
  const client = getPublicCeloClient();
  const [tx, receipt, verified] = await Promise.all([
    client.getTransaction({ hash }),
    client.getTransactionReceipt({ hash }).catch(() => null),
    verifyTx({ client, hash }).catch(() => null),
  ]);

  const directParsed = fromDataSuffix(tx.input);
  const altanaParsed = parseAttribution(tx.input);

  const codesSet = new Set<string>([
    ...(verified?.codes || []),
    ...(directParsed?.codes || []),
    ...(altanaParsed?.codes || []),
  ]);
  const decodedCodes = Array.from(codesSet);

  return {
    hash,
    chainId: 42220,
    celoscanUrl: `${CELO_EXPLORER_URL}/tx/${hash}`,
    from: tx.from,
    to: tx.to,
    blockNumber: tx.blockNumber ? Number(tx.blockNumber) : null,
    receiptStatus: receipt?.status ?? 'pending',
    gasUsed: receipt?.gasUsed ? receipt.gasUsed.toString() : null,
    inputLengthBytes: (tx.input.length - 2) / 2,
    tailHex: tx.input.length > 74 ? `0x...${tx.input.slice(-72)}` : tx.input,
    attribution: {
      verifiedByOrchestratorOrEntryPoint: verified,
      directSuffix: directParsed,
      altanaParsed,
      decodedCodes,
      hasLoopsTag: decodedCodes.includes(LOOPS_ATTRIBUTION_CODE),
      expectedLoopsTag: LOOPS_ATTRIBUTION_CODE,
    },
  };
}
