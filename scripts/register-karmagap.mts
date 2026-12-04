import fs from 'node:fs';
import path from 'node:path';
import {
  createPublicClient,
  createWalletClient,
  encodeAbiParameters,
  http,
  parseAbi,
  parseEventLogs,
  type Hex,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { celo } from 'viem/chains';

const ZERO_BYTES32 = '0x0000000000000000000000000000000000000000000000000000000000000000' as const;
const MULTI_ATTESTER = '0x8791ac8c099314bb1d1514d76de13a1e80275950' as const;
const SLUG = 'treasuryguard-celo';

const MULTI_ATTESTER_ABI = parseAbi([
  'struct AttestationRequestData { address recipient; uint64 expirationTime; bool revocable; bytes32 refUID; bytes data; uint256 value; }',
  'struct MultiAttestationRequest { bytes32 schema; AttestationRequestData[] data; }',
  'struct AttestationRequestNode { bytes32 uid; MultiAttestationRequest multiRequest; uint256 refIdx; }',
  'function multiSequentialAttest(AttestationRequestNode[] requestNodes) external',
  'event GapAttested(address indexed attester, bytes32 uid)',
]);

function readEnvKey(name: string): string {
  if (process.env[name]) return process.env[name]!;
  const envPath = path.resolve(process.cwd(), '.env.local');
  const raw = fs.readFileSync(envPath, 'utf8');
  const match = raw.match(new RegExp(`^${name}=(.+)$`, 'm'));
  if (!match) {
    throw new Error(`Missing ${name} in .env.local or environment`);
  }
  return match[1].trim().replace(/^['"]|['"]$/g, '');
}

async function main() {
  // 1. Check idempotently if already indexed on KarmaGAP
  const existingRes = await fetch(`https://gapapi.karmahq.xyz/projects/${SLUG}`);
  if (existingRes.ok) {
    const existing = (await existingRes.json()) as { uid?: string; txid?: string };
    if (existing?.uid) {
      console.log(
        JSON.stringify(
          {
            alreadyRegistered: true,
            txHash: existing.txid ?? null,
            projectUid: existing.uid,
            karmaUrlByUid: `https://www.karmahq.org/project/${existing.uid}`,
            karmaUrlBySlug: `https://www.karmahq.org/project/${SLUG}`,
          },
          null,
          2,
        ),
      );
      return;
    }
  }

  const rawPk = readEnvKey('ADMIN_PRIVATE_KEY');
  const privateKey = (rawPk.startsWith('0x') ? rawPk : `0x${rawPk}`) as Hex;
  const account = privateKeyToAccount(privateKey);

  const rpcUrl = process.env.CELO_RPC_URL || 'https://forno.celo.org';
  const publicClient = createPublicClient({ chain: celo, transport: http(rpcUrl) });
  const walletClient = createWalletClient({ account, chain: celo, transport: http(rpcUrl) });

  const detailsJson = JSON.stringify({
    title: 'TreasuryGuard Policy SDK & MCP',
    description:
      'Open-source Celo Agent FX & Treasury Guardrail Infrastructure (MIT TypeScript SDK, Streamable-HTTP MCP Server at /api/mcp, Self Agent ID policy verifier, Altana KeyStore session guardrails, ERC-8004 Agent #10213, and Textile FX v2 local-stablecoin corridors).',
    problem:
      'Autonomous AI agents on Celo lack composable, non-custodial pre-execution FX slippage bounds, daily spend caps, and sybil-resistant identity verification across local stablecoin corridors.',
    solution:
      'A 5-line TypeScript SDK and hosted Streamable-HTTP MCP Server combining Altana KeyStore session limits, Textile FX v2 2bps firm quotes (IDRX, cNGN, wBRL, wARS, wMXN, wCOP), Self Agent ID policy tiers, x402 v2 settlement, and ERC-8021 builder attribution.',
    missionSummary:
      'Make Celo Mainnet the safest composable treasury and local-currency settlement layer for autonomous AI agents.',
    locationOfImpact: 'Global',
    imageURL: 'https://treasuryguard-celo.vercel.app/logo.png',
    links: [
      { type: 'website', url: 'https://treasuryguard-celo.vercel.app' },
      { type: 'github', url: 'https://github.com/TranDuy-eth/treasuryguard-celo' },
      { type: 'twitter', url: 'https://x.com/FPTUmuonnam' },
      {
        type: 'demoVideo',
        url: 'https://github.com/TranDuy-eth/treasuryguard-celo/releases/download/v2.0.0/treasuryguard-demo-v2.mp4',
      },
    ],
    slug: SLUG,
    type: 'project-details',
  });

  const nodes = [
    {
      uid: ZERO_BYTES32,
      multiRequest: {
        schema: '0xf3f753b41e04d1052b5a5ec7624d1dfdb6c2da288a985120e477ddbcac071022' as Hex,
        data: [
          {
            recipient: account.address,
            expirationTime: 0n,
            revocable: true,
            refUID: ZERO_BYTES32,
            data: encodeAbiParameters([{ type: 'bool' }], [true]),
            value: 0n,
          },
        ],
      },
      refIdx: 0n,
    },
    {
      uid: ZERO_BYTES32,
      multiRequest: {
        schema: '0x9895e82115987d8e3e02b35ced92e6a0509293890333f58f50ec291b34853dac' as Hex,
        data: [
          {
            recipient: account.address,
            expirationTime: 0n,
            revocable: true,
            refUID: ZERO_BYTES32,
            data: encodeAbiParameters([{ type: 'string' }], [detailsJson]),
            value: 0n,
          },
        ],
      },
      refIdx: 0n,
    },
    {
      uid: ZERO_BYTES32,
      multiRequest: {
        schema: '0xb4186a2401f40a4c78768941ef9140e1fbe5fe595053a65d44f31d6df180b712' as Hex,
        data: [
          {
            recipient: account.address,
            expirationTime: 0n,
            revocable: true,
            refUID: ZERO_BYTES32,
            data: encodeAbiParameters([{ type: 'bool' }], [true]),
            value: 0n,
          },
        ],
      },
      refIdx: 0n,
    },
  ];

  const txHash = await walletClient.writeContract({
    address: MULTI_ATTESTER,
    abi: MULTI_ATTESTER_ABI,
    functionName: 'multiSequentialAttest',
    args: [nodes],
  });

  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
  if (receipt.status !== 'success') {
    throw new Error(`KarmaGAP multiSequentialAttest reverted: ${txHash}`);
  }

  const events = parseEventLogs({
    abi: MULTI_ATTESTER_ABI,
    logs: receipt.logs,
    eventName: 'GapAttested',
  });
  const projectUid = events[0]?.args?.uid ?? null;
  const karmaUrlByUid = projectUid ? `https://www.karmahq.org/project/${projectUid}` : null;
  const karmaUrlBySlug = `https://www.karmahq.org/project/${SLUG}`;

  // Wait briefly for KarmaGAP indexer & check HTTP 200
  await new Promise((r) => setTimeout(r, 3500));
  const slugCheck = await fetch(karmaUrlBySlug).catch(() => null);

  console.log(
    JSON.stringify(
      {
        alreadyRegistered: false,
        attester: account.address,
        txHash,
        blockNumber: Number(receipt.blockNumber),
        projectUid,
        karmaUrlByUid,
        karmaUrlBySlug,
        slugPageStatus: slugCheck?.status ?? null,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
