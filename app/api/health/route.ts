import { NextResponse } from 'next/server';
import { getLiveTelemetry } from '@/lib/celo-verifier';
import { CONTRACTS, LOOPS_ATTRIBUTION_CODE } from '@/lib/constants';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const telemetry = await getLiveTelemetry();
    return NextResponse.json({
      ok: true,
      service: 'TreasuryGuard Celo Ops Agent',
      chainId: telemetry.chainId,
      network: telemetry.network,
      blockNumber: telemetry.blockNumber,
      celoUsdPrice: telemetry.celoUsdPrice,
      keystoreRegistrationFeeCelo: telemetry.keystoreRegistrationFee.celo,
      keystoreRegistrationFeeUsd: telemetry.keystoreRegistrationFee.usd,
      loopsAttributionCode: LOOPS_ATTRIBUTION_CODE,
      contracts: CONTRACTS,
      altanaWallet: telemetry.altanaWallet,
      payoutWallet: telemetry.payoutWallet,
      timestamp: telemetry.timestamp,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Health check failed';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
