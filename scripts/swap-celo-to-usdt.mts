import fs from 'node:fs';
import path from 'node:path';
import { withAttribution, verifyTx } from '@celo/attribution-tags';
import {
  createPublicClient,
  createWalletClient,
  erc20Abi,
  formatEther,
  formatUnits,
  http,
  parseEther,
  type Hex,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { celo } from 'viem/chains';
import { LOOPS_ATTRIBUTION_CODE, TOKENS } from '../lib/constants';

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
  const pk = process.env.ADMIN_PRIVATE_KEY as Hex | undefined;
  const code = process.env.LOOPS_ATTRIBUTION_CODE || LOOPS_ATTRIBUTION_CODE;
  if (!pk) throw new Error('Missing ADMIN_PRIVATE_KEY in .env.local');

  const account = privateKeyToAccount(pk);
  const rpcUrl = process.env.CELO_RPC_URL || 'https://forno.celo.org';
  const publicClient = createPublicClient({ chain: celo, transport: http(rpcUrl) });
  const walletClient = createWalletClient({
    account,
    chain: celo,
    transport: http(rpcUrl),
  }).extend(withAttribution(code));

  const usdtBefore = await publicClient.readContract({
    address: TOKENS.USDT.address,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: [account.address],
  });

  if (Number(formatUnits(usdtBefore, TOKENS.USDT.decimals)) >= 0.12) {
    console.log(
      JSON.stringify({
        skipped: true,
        address: account.address,
        usdtBalance: formatUnits(usdtBefore, TOKENS.USDT.decimals),
      }),
    );
    return;
  }

  const amountIn = parseEther('3');
  console.log('1/2 Approving 3 CELO on Uniswap V3 SwapRouter02 (with ERC-8021 tag)...');
  const approveHash = await walletClient.writeContract({
    address: CELO_ERC20,
    abi: erc20Abi,
    functionName: 'approve',
    args: [UNISWAP_V3_ROUTER02, amountIn],
  });
  await publicClient.waitForTransactionReceipt({ hash: approveHash });
  console.log('Approve confirmed:', approveHash);

  console.log('2/2 Swapping 3 CELO -> USD₮ via Uniswap V3 fee=100 pool (with ERC-8021 tag)...');
  const swapHash = await walletClient.writeContract({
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
        amountOutMinimum: 100_000n,
        sqrtPriceLimitX96: 0n,
      },
    ],
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash: swapHash });
  const [celoAfter, usdtAfter, verified] = await Promise.all([
    publicClient.getBalance({ address: account.address }),
    publicClient.readContract({
      address: TOKENS.USDT.address,
      abi: erc20Abi,
      functionName: 'balanceOf',
      args: [account.address],
    }),
    verifyTx({ client: publicClient, hash: swapHash }),
  ]);

  console.log(
    JSON.stringify(
      {
        status: receipt.status,
        blockNumber: Number(receipt.blockNumber),
        approveHash,
        swapHash,
        verifiedCodes: verified?.codes || [],
        celoBalance: formatEther(celoAfter),
        usdtBalance: formatUnits(usdtAfter, TOKENS.USDT.decimals),
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error('swap-celo-to-usdt failed:', err?.message || err);
  process.exit(1);
});
