import {
  ALTANA_WALLET_ADDRESS,
  LOOPS_ATTRIBUTION_CODE,
  PAYOUT_WALLET_ADDRESS,
  TOKENS,
} from './constants';

export const X402_MAINNET_URL = 'https://api.x402.celo.org';

export function buildX402Challenge(resourcePath = '/api/x402/vendor-audit') {
  return {
    x402Version: 2,
    error: 'Payment Required',
    resource: {
      url: resourcePath,
      description:
        'Live Celo Mainnet Altana + Textile FX corridor audit & vendor settlement attestation',
      mimeType: 'application/json',
    },
    accepts: [
      {
        scheme: 'exact',
        network: 'eip155:42220',
        amount: '1000', // 0.001 USD₮ (6 decimals)
        asset: TOKENS.USDT.address,
        payTo: PAYOUT_WALLET_ADDRESS,
        maxTimeoutSeconds: 300,
        extra: {
          name: TOKENS.USDT.name,
          version: TOKENS.USDT.eip712Version,
          assetTransferMethod: 'eip3009',
          facilitator: X402_MAINNET_URL,
          agentWallet: ALTANA_WALLET_ADDRESS,
          loopsAttributionCode: LOOPS_ATTRIBUTION_CODE,
        },
      },
    ],
  };
}

export async function verifyAndSettleX402(paymentHeader: string) {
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

  const requirement = buildX402Challenge().accepts[0];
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
