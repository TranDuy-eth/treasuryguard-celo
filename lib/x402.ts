import {
  ALTANA_WALLET_ADDRESS,
  LOOPS_ATTRIBUTION_CODE,
  PAYOUT_WALLET_ADDRESS,
  TOKENS,
} from './constants';

export const X402_MAINNET_URL = 'https://api.x402.celo.org';

export type X402CurrencyKey = 'USDT' | 'cNGN' | 'wBRL' | 'wARS' | 'wMXN' | 'wCOP';

interface X402CurrencySpec {
  key: X402CurrencyKey;
  amountAtomic: string;
  displayPrice: string;
  asset: string;
  name: string;
  version: string;
  assetTransferMethod: 'eip3009' | 'permit2';
}

export const X402_CURRENCY_SPECS: Record<X402CurrencyKey, X402CurrencySpec> = {
  USDT: {
    key: 'USDT',
    amountAtomic: '1000', // 0.001 USD₮ (6 dec)
    displayPrice: '0.001 USD₮',
    asset: TOKENS.USDT.address,
    name: TOKENS.USDT.name,
    version: TOKENS.USDT.eip712Version,
    assetTransferMethod: 'eip3009',
  },
  cNGN: {
    key: 'cNGN',
    amountAtomic: '1500', // 0.0015 cNGN (6 dec)
    displayPrice: '0.0015 cNGN',
    asset: TOKENS.cNGN.address,
    name: 'cNGN',
    version: '1',
    assetTransferMethod: 'permit2',
  },
  wBRL: {
    key: 'wBRL',
    amountAtomic: '6000000000000000', // 0.006 wBRL (18 dec)
    displayPrice: '0.006 wBRL',
    asset: TOKENS.wBRL.address,
    name: TOKENS.wBRL.name,
    version: '1',
    assetTransferMethod: 'permit2',
  },
  wARS: {
    key: 'wARS',
    amountAtomic: '1800000000000000000', // 1.80 wARS (18 dec)
    displayPrice: '1.80 wARS',
    asset: TOKENS.wARS.address,
    name: TOKENS.wARS.name,
    version: '1',
    assetTransferMethod: 'permit2',
  },
  wMXN: {
    key: 'wMXN',
    amountAtomic: '20000000000000000', // 0.02 wMXN (18 dec)
    displayPrice: '0.02 wMXN',
    asset: TOKENS.wMXN.address,
    name: TOKENS.wMXN.name,
    version: '1',
    assetTransferMethod: 'permit2',
  },
  wCOP: {
    key: 'wCOP',
    amountAtomic: '4000000000000000000', // 4.00 wCOP (18 dec)
    displayPrice: '4.00 wCOP',
    asset: TOKENS.wCOP.address,
    name: TOKENS.wCOP.name,
    version: '1',
    assetTransferMethod: 'permit2',
  },
};

export function buildX402Challenge(
  resourcePath = '/api/x402/vendor-audit',
  currencyParam = 'USDT',
) {
  const normalized = currencyParam.trim().toUpperCase();
  const keysToInclude: X402CurrencyKey[] =
    normalized === 'ALL'
      ? ['USDT', 'wBRL', 'wARS', 'cNGN', 'wMXN', 'wCOP']
      : [
          (Object.keys(X402_CURRENCY_SPECS).find((k) => k.toUpperCase() === normalized) as
            | X402CurrencyKey
            | undefined) ?? 'USDT',
        ];

  return {
    x402Version: 2,
    error: 'Payment Required',
    resource: {
      url: resourcePath,
      description:
        'Live Celo Mainnet Altana + Textile FX corridor audit & vendor settlement attestation',
      mimeType: 'application/json',
    },
    accepts: keysToInclude.map((key) => {
      const spec = X402_CURRENCY_SPECS[key];
      return {
        scheme: 'exact',
        network: 'eip155:42220',
        currency: spec.key,
        displayPrice: spec.displayPrice,
        amount: spec.amountAtomic,
        asset: spec.asset,
        payTo: PAYOUT_WALLET_ADDRESS,
        maxTimeoutSeconds: 300,
        extra: {
          name: spec.name,
          version: spec.version,
          assetTransferMethod: spec.assetTransferMethod,
          facilitator: X402_MAINNET_URL,
          agentWallet: ALTANA_WALLET_ADDRESS,
          loopsAttributionCode: LOOPS_ATTRIBUTION_CODE,
        },
      };
    }),
  };
}

export async function verifyAndSettleX402(paymentHeader: string, currencyParam = 'USDT') {
  const apiKey = process.env.X402_API_KEY;
  if (!apiKey) {
    return {
      settled: false,
      status: 402,
      error: 'X402_API_KEY not configured on server; returning HTTP 402 challenge specification.',
    };
  }

  let parsedPayload: unknown;
  try {
    const decoded = Buffer.from(paymentHeader, 'base64').toString('utf8');
    parsedPayload = JSON.parse(decoded);
  } catch {
    try {
      parsedPayload = JSON.parse(paymentHeader);
    } catch {
      return {
        settled: false,
        status: 400,
        error: 'Malformed PAYMENT-SIGNATURE payload',
      };
    }
  }

  const requirement = buildX402Challenge('/api/x402/vendor-audit', currencyParam).accepts[0];
  const settleRes = await fetch(`${X402_MAINNET_URL}/settle`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': apiKey,
    },
    body: JSON.stringify({
      x402Version: 2,
      paymentPayload: parsedPayload,
      paymentRequirements: requirement,
    }),
  });

  const body = await settleRes.json();
  return {
    settled: settleRes.ok && Boolean(body?.success),
    status: settleRes.status,
    result: body,
  };
}
