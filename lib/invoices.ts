import {
  ALTANA_WALLET_ADDRESS,
  CONTRACTS,
  PAYOUT_WALLET_ADDRESS,
  TOKENS,
} from './constants';

export type CorridorSymbol = 'cNGN' | 'IDRX' | 'wBRL' | 'wARS' | 'wMXN' | 'wCOP';

export interface ContractorInvoice {
  id: string;
  contractorName: string;
  role: string;
  city: string;
  countryCode: string;
  corridor: CorridorSymbol;
  walletAddress: `0x${string}`;
  amountUsdt: number;
  memo: string;
  status: 'SETTLED_ONCHAIN' | 'READY_FOR_RFQ';
  settledLocalDisplay?: string;
  swapTxHash?: string;
  payoutTxHash?: string;
}

export const STUDIO_CONTRACTORS: ContractorInvoice[] = [
  {
    id: 'INV-2026-104',
    contractorName: 'Adi Pratama',
    role: 'Senior Illustrator',
    city: 'Jakarta, ID',
    countryCode: 'ID',
    corridor: 'IDRX',
    walletAddress: '0x582f911eB9AEdC5D4daC268bDF536e12566C2669',
    amountUsdt: 1.05,
    memo: 'Character keyframes & sprint deliverables',
    status: 'SETTLED_ONCHAIN',
    settledLocalDisplay: '19,392.09 IDRX',
    swapTxHash: '0xd53613f2bab819298bff3f1c6bb2acb26030b65f1a52caf35ae1c0d624e391b8',
    payoutTxHash: '0x968d723e5f1a877971663cfa83a690c694719d3be7636b4bafa6fefb2bc8a426',
  },
  {
    id: 'INV-2026-105',
    contractorName: 'Chidi Okonkwo',
    role: 'Motion Designer',
    city: 'Lagos, NG',
    countryCode: 'NG',
    corridor: 'cNGN',
    walletAddress: '0x71C95911E9a5D330f4D621842EC243EE1343292e',
    amountUsdt: 45,
    memo: 'Launch reel & motion bumpers',
    status: 'READY_FOR_RFQ',
  },
  {
    id: 'INV-2026-106',
    contractorName: 'Camila Silva',
    role: '3D Environment Artist',
    city: 'São Paulo, BR',
    countryCode: 'BR',
    corridor: 'wBRL',
    walletAddress: '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC',
    amountUsdt: 80,
    memo: 'Blender shader kit & interactive scenes',
    status: 'READY_FOR_RFQ',
  },
  {
    id: 'INV-2026-107',
    contractorName: 'Mateo Gómez',
    role: 'Audio & Foley Producer',
    city: 'Buenos Aires, AR',
    countryCode: 'AR',
    corridor: 'wARS',
    walletAddress: '0x90F79bf6EB2c4f870365E785982E1f101E93b906',
    amountUsdt: 35,
    memo: 'Spatial soundpack & mastering',
    status: 'READY_FOR_RFQ',
  },
  {
    id: 'INV-2026-108',
    contractorName: 'Valentina Ríos',
    role: 'Localization Lead',
    city: 'Bogotá, CO',
    countryCode: 'CO',
    corridor: 'wCOP',
    walletAddress: '0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65',
    amountUsdt: 25,
    memo: 'LATAM Spanish copy QA',
    status: 'READY_FOR_RFQ',
  },
];

export interface ParsedInvoiceIntent {
  amountUsdt: number;
  corridorSymbol: CorridorSymbol;
  recipientAddress: string;
  contractorName: string;
  memo: string;
  rawInput: string;
}

const CORRIDOR_HINTS: Array<{ symbol: CorridorSymbol; pattern: RegExp }> = [
  { symbol: 'wBRL', pattern: /\b(wbrl|brl|brazil(?:ian)?|reais|real|sao paulo|são paulo|camila)\b/i },
  { symbol: 'wARS', pattern: /\b(wars|ars|argentin(?:a|e)|pesos?|buenos aires|mateo)\b/i },
  { symbol: 'cNGN', pattern: /\b(cngn|ngn|nigeri(?:a|an)|naira|lagos|chidi)\b/i },
  { symbol: 'IDRX', pattern: /\b(idrx|idr|indonesi(?:a|an)|rupiah|jakarta|adi)\b/i },
  { symbol: 'wMXN', pattern: /\b(wmxn|mxn|mexic(?:o|an))\b/i },
  { symbol: 'wCOP', pattern: /\b(wcop|cop|colombi(?:a|an)|bogot(?:a|á)|valentina)\b/i },
];

export function parseNaturalLanguageInvoice(input: string): ParsedInvoiceIntent {
  const rawInput = input.trim();
  const addressMatch = rawInput.match(/0x[a-fA-F0-9]{40}/);

  let amountUsdt = 25;
  const amountMatch =
    rawInput.match(/(?:pay|send|transfer|invoice|settle)?\s*\$?\s*(\d+(?:\.\d+)?)\s*(?:usd₮|usdt|usd|\$)?/i);
  if (amountMatch) {
    const parsedNum = Number(amountMatch[1]);
    if (Number.isFinite(parsedNum) && parsedNum > 0) {
      amountUsdt = Number(parsedNum.toFixed(2));
    }
  }

  let corridorSymbol: CorridorSymbol = 'IDRX';
  for (const hint of CORRIDOR_HINTS) {
    if (hint.pattern.test(rawInput)) {
      corridorSymbol = hint.symbol;
      break;
    }
  }

  const matchedContractor = STUDIO_CONTRACTORS.find(
    (c) =>
      (addressMatch && c.walletAddress.toLowerCase() === addressMatch[0].toLowerCase()) ||
      c.corridor === corridorSymbol ||
      rawInput.toLowerCase().includes(c.contractorName.toLowerCase().split(' ')[0]),
  );

  const recipientAddress =
    addressMatch?.[0] ||
    matchedContractor?.walletAddress ||
    '0x582f911eB9AEdC5D4daC268bDF536e12566C2669';

  const contractorName = matchedContractor?.contractorName || 'External Studio Contractor';
  const memoMatch = rawInput.match(/\bfor\s+(.+)$/i);
  const memo = memoMatch?.[1]?.trim() || matchedContractor?.memo || 'Sprint invoice settlement';

  return {
    amountUsdt,
    corridorSymbol,
    recipientAddress,
    contractorName,
    memo,
    rawInput,
  };
}

export interface GuardrailVerdict {
  allowed: boolean;
  code:
    | 'AUTHORIZED'
    | 'SESSION_REVOKED'
    | 'UNAUTHORIZED_CALL'
    | 'SELF_TRANSFER_FORBIDDEN'
    | 'EXCEEDED_SPEND_LIMIT'
    | 'BELOW_MAINNET_MIN';
  rule: string;
  reason: string;
}

export function evaluateSessionGuardrails(opts: {
  amountUsdt: number;
  dailyCapUsdt: number;
  spentTodayUsdt?: number;
  targetContract: string;
  allowlistedContracts?: string[];
  recipientAddress: string;
  sessionRevoked?: boolean;
}): GuardrailVerdict {
  const allowlist = (
    opts.allowlistedContracts ?? [
      TOKENS.USDT.address,
      CONTRACTS.TEXTILE_LIMIT_ORDER_REACTOR,
    ]
  ).map((a) => a.toLowerCase());

  if (opts.sessionRevoked) {
    return {
      allowed: false,
      code: 'SESSION_REVOKED',
      rule: 'Monotonic Onchain Session Revocation',
      reason: 'KeyStore session key hash is permanently revoked onchain; execute() reverts.',
    };
  }

  if (!allowlist.includes(opts.targetContract.toLowerCase())) {
    return {
      allowed: false,
      code: 'UNAUTHORIZED_CALL',
      rule: 'KeyStore Contract Allowlist',
      reason: `Target ${opts.targetContract} is outside the Altana KeyStore allowlist (USD₮ + Textile Reactor only).`,
    };
  }

  const normalizedRecipient = opts.recipientAddress.trim().toLowerCase();
  if (
    normalizedRecipient === ALTANA_WALLET_ADDRESS.toLowerCase() ||
    normalizedRecipient === PAYOUT_WALLET_ADDRESS.toLowerCase()
  ) {
    return {
      allowed: false,
      code: 'SELF_TRANSFER_FORBIDDEN',
      rule: 'Track 1 External Recipient Guard',
      reason:
        'Recipient matches an internal team wallet. Textile FX corridor payouts must reach an external contractor address.',
    };
  }

  const projectedSpend = (opts.spentTodayUsdt ?? 0) + opts.amountUsdt;
  if (projectedSpend > opts.dailyCapUsdt) {
    return {
      allowed: false,
      code: 'EXCEEDED_SPEND_LIMIT',
      rule: 'KeyStore Daily USD₮ Spend Cap',
      reason: `Projected daily spend $${projectedSpend.toFixed(2)} exceeds KeyStore cap $${opts.dailyCapUsdt.toFixed(2)} USD₮/day.`,
    };
  }

  if (
    opts.targetContract.toLowerCase() === CONTRACTS.TEXTILE_LIMIT_ORDER_REACTOR.toLowerCase() &&
    opts.amountUsdt < 1
  ) {
    return {
      allowed: false,
      code: 'BELOW_MAINNET_MIN',
      rule: 'Textile FX $1.00 Mainnet Floor',
      reason: 'Textile FX Celo Mainnet RFQ requires at least $1.00 USD₮ per settlement.',
    };
  }

  return {
    allowed: true,
    code: 'AUTHORIZED',
    rule: 'All KeyStore & Corridor Policies Passed',
    reason: `Within $${opts.dailyCapUsdt.toFixed(2)}/day cap, allowlisted target, external recipient verified.`,
  };
}

export function buildOffRampUrl(
  symbol: string,
  amountLocal: number,
  recipientAddress: string,
): { label: string; url: string } {
  const upper = symbol.toUpperCase();
  const safeAmount = Math.max(1, Math.round(Number.isFinite(amountLocal) ? amountLocal : 100));

  const ripioCountries: Record<string, string> = {
    WARS: 'AR',
    WBRL: 'BR',
    WMXN: 'MX',
    WCOP: 'CO',
  };

  if (ripioCountries[upper]) {
    const url = `https://ramp.ripio.com/?country=${ripioCountries[upper]}&chain=42220&token=${upper}&amount=${safeAmount}&address=${recipientAddress}`;
    return { label: `Cash out via Ripio (${ripioCountries[upper]})`, url };
  }

  if (upper === 'IDRX') {
    return { label: 'Redeem IDR Bank via IDRX', url: 'https://app.idrx.co' };
  }

  if (upper === 'CNGN') {
    return { label: 'Redeem NGN via cNGN Partners', url: 'https://cngn.co' };
  }

  return { label: 'View on Celoscan', url: `https://celoscan.io/address/${recipientAddress}` };
}
