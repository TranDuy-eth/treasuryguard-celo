import { NextRequest, NextResponse } from 'next/server';
import { getLiveTelemetry } from '@/lib/celo-verifier';
import { buildX402Challenge, verifyAndSettleX402 } from '@/lib/x402';

export const dynamic = 'force-dynamic';

async function handleRequest(req: NextRequest) {
  const currency = req.nextUrl.searchParams.get('currency') || 'USDT';
  const paymentSig = req.headers.get('payment-signature') || req.headers.get('x-payment');

  if (!paymentSig) {
    const challenge = buildX402Challenge(
      `/api/x402/vendor-audit?currency=${encodeURIComponent(currency)}`,
      currency,
    );
    const encodedHeader = Buffer.from(JSON.stringify(challenge), 'utf8').toString('base64');

    return NextResponse.json(challenge, {
      status: 402,
      headers: {
        'PAYMENT-REQUIRED': encodedHeader,
        'Cache-Control': 'no-store',
      },
    });
  }

  const settlement = await verifyAndSettleX402(paymentSig, currency);
  if (!settlement.settled) {
    return NextResponse.json(settlement, { status: settlement.status });
  }

  const telemetry = await getLiveTelemetry();
  return NextResponse.json({
    ok: true,
    settled: true,
    currency,
    settlement: settlement.result,
    auditReport: telemetry,
  });
}

export async function GET(req: NextRequest) {
  return handleRequest(req);
}

export async function POST(req: NextRequest) {
  return handleRequest(req);
}
