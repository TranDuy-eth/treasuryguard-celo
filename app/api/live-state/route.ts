import { NextResponse } from 'next/server';
import { getLiveTelemetry, readStoredProofs } from '@/lib/celo-verifier';
import { NAMED_USER_CASE } from '@/lib/constants';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const [telemetry, proofs] = await Promise.all([
      getLiveTelemetry(),
      Promise.resolve(readStoredProofs()),
    ]);

    return NextResponse.json({
      ok: true,
      namedUser: NAMED_USER_CASE,
      telemetry,
      proofs,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load live Celo telemetry';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
