import fs from 'node:fs';
import path from 'node:path';
import { createClient, CELO, signerFromPrivateKey } from '@altananetwork/sdk';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

const PAYOUT_WALLET = '0x45351CD73e5ba8a0Ce1e3C395720316b53E2B517';
const CELO_RPC_URL = 'https://forno.celo.org';
const ENV_PATH = path.resolve(process.cwd(), '.env.local');

function parseEnv(content: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    out[key] = val;
  }
  return out;
}

function serializeEnv(env: Record<string, string>): string {
  return Object.entries(env)
    .map(([k, v]) => `${k}=${v}`)
    .join('\n') + '\n';
}

async function main() {
  const existing = fs.existsSync(ENV_PATH)
    ? parseEnv(fs.readFileSync(ENV_PATH, 'utf8'))
    : {};

  const privateKey = (existing.ADMIN_PRIVATE_KEY || generatePrivateKey()) as `0x${string}`;
  const adminAccount = privateKeyToAccount(privateKey);

  const client = createClient({ chains: [CELO] });
  const signer = signerFromPrivateKey(privateKey);
  const wallet = await client.createWallet({ signer });

  const updated: Record<string, string> = {
    ...existing,
    ADMIN_PRIVATE_KEY: privateKey,
    ADMIN_EOA_ADDRESS: adminAccount.address,
    ALTANA_WALLET_ADDRESS: wallet.address,
    PAYOUT_WALLET_ADDRESS: PAYOUT_WALLET,
    CELO_RPC_URL,
  };

  fs.writeFileSync(ENV_PATH, serializeEnv(updated), 'utf8');

  // Output ONLY public addresses (never print private keys).
  console.log(JSON.stringify({
    status: 'ok',
    altanaWalletAddress: wallet.address,
    adminEoaAddress: adminAccount.address,
    payoutWalletAddress: PAYOUT_WALLET,
    chainId: 42220,
    envSaved: '.env.local',
  }, null, 2));
}

main().catch((err) => {
  console.error('init-wallet failed:', err?.message || err);
  process.exit(1);
});
