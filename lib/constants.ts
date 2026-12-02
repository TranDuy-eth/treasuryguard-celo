export const CELO_CHAIN_ID = 42220;
export const CELO_RPC_URL = process.env.CELO_RPC_URL || 'https://forno.celo.org';
export const CELO_EXPLORER_URL = 'https://celoscan.io';

export const ALTANA_WALLET_ADDRESS =
  (process.env.ALTANA_WALLET_ADDRESS || '0x5a2E5132001070A7dBce317b53c82f5a8193207F') as `0x${string}`;

export const PAYOUT_WALLET_ADDRESS =
  (process.env.PAYOUT_WALLET_ADDRESS || '0x45351CD73e5ba8a0Ce1e3C395720316b53E2B517') as `0x${string}`;

export const LOOPS_ATTRIBUTION_CODE =
  process.env.LOOPS_ATTRIBUTION_CODE || 'celo_0c1065e6c683';

export const APP_ATTRIBUTION_CODES = ['altana', 'treasuryguard', LOOPS_ATTRIBUTION_CODE] as const;

export const CONTRACTS = {
  ALTANA_KEYSTORE: '0x83b30935f36d6ccf9B1ec3b5E47F2866b97cd27c' as `0x${string}`,
  ALTANA_KEYSTORE_CONTROLLER: '0x47bA5fc2A5b0CcB24BA3fAC9D4B59400eE9fd1D6' as `0x${string}`,
  ALTANA_PRICE_FEED: '0x0568fD19986748cEfF3301e55c0eb1E729E0Ab7e' as `0x${string}`,
  ERC8004_REGISTRY: '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432' as `0x${string}`,
  TEXTILE_LIMIT_ORDER_REACTOR: '0xa9AA0a64769cBed4d3B1Ceb4Df01CdE915C235b3' as `0x${string}`,
  TEXTILE_FEE_CONTROLLER: '0x356f4FBe18893997D2F893AE8860eD6060b4521d' as `0x${string}`,
  TEXTILE_VAULT_EXECUTOR: '0x01b006d5c687bde182aa36F542f1f014144742e2' as `0x${string}`,
  PERMIT2: '0x000000000022D473030F116dDEE9F6B43aC78BA3' as `0x${string}`,
} as const;

export const TOKENS = {
  USDT: {
    symbol: 'USD₮',
    name: 'Tether USD',
    eip712Version: '1',
    address: '0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e' as `0x${string}`,
    decimals: 6,
  },
  USDC: {
    symbol: 'USDC',
    name: 'USDC',
    eip712Version: '2',
    address: '0xcebA9300f2b948710d2653dD7B07f33A8B32118C' as `0x${string}`,
    decimals: 6,
  },
  cNGN: {
    symbol: 'cNGN',
    name: 'Compliant Naira',
    region: 'Nigeria',
    currency: 'NGN',
    tickerId: 'USDT_NGN',
    address: '0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f' as `0x${string}`,
    decimals: 6,
  },
  wBRL: {
    symbol: 'wBRL',
    name: 'Ripio Wrapped BRL',
    region: 'Brazil',
    currency: 'BRL',
    tickerId: 'USDT_WBRL',
    address: '0xD76f5Faf6888e24D9F04Bf92a0c8B921FE4390e0' as `0x${string}`,
    decimals: 18,
  },
  wARS: {
    symbol: 'wARS',
    name: 'Ripio Wrapped ARS',
    region: 'Argentina',
    currency: 'ARS',
    tickerId: 'USDT_WARS',
    address: '0x0DC4F92879B7670e5f4e4e6e3c801D229129D90D' as `0x${string}`,
    decimals: 18,
  },
  IDRX: {
    symbol: 'IDRX',
    name: 'Indonesian Rupiah Stablecoin',
    region: 'Indonesia',
    currency: 'IDR',
    tickerId: 'USDT_IDRX',
    address: '0x18Bc5bcC660cf2B9cE3cd51a404aFe1a0cBD3C22' as `0x${string}`,
    decimals: 2,
  },
  wMXN: {
    symbol: 'wMXN',
    name: 'Ripio Wrapped MXN',
    region: 'Mexico',
    currency: 'MXN',
    tickerId: 'USDT_WMXN',
    address: '0x337E7456B420bD3481e7FA61fA9850343d610d34' as `0x${string}`,
    decimals: 18,
  },
  wCOP: {
    symbol: 'wCOP',
    name: 'Ripio Wrapped COP',
    region: 'Colombia',
    currency: 'COP',
    tickerId: 'USDT_WCOP',
    address: '0x8a1D45e102e886510e891d2Ec656a708991e2D76' as `0x${string}`,
    decimals: 18,
  },
} as const;

export const NAMED_USER_CASE = {
  userName: 'Minh Nguyen',
  role: 'Operations Lead, PixelCraft Studio (Ho Chi Minh City)',
  jobDone:
    'Automates weekly micro-payouts and invoice settlements to remote creative contractors across Nigeria (cNGN), Brazil (wBRL), Argentina (wARS), and Indonesia (IDRX) using an Altana Smart Agentic Wallet strictly capped by onchain KeyStore rules and instant 1-tx session revocation.',
  timeSavedPerWeek: '4.5 hrs/week eliminated from manual FX quotes, bank cutoffs, and multi-sig approval pings',
  costSaved: '0.02% (2 bps) Textile FX taker fee + ~$0.0005 Celo gas vs 3.8%–5.0% card/wire FX spreads',
  riskMitigation: 'Zero admin key exposure; onchain spend cap ($1.50 USD₮/day), allowlist-only targets, 24h expiry, and 1-tx global kill switch',
} as const;
