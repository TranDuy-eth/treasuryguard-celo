import { NextRequest, NextResponse } from 'next/server';
import type { Hex } from 'viem';
import { getPublicCeloClient, verifyTxOnchain } from '@/lib/celo-verifier';

export const dynamic = 'force-dynamic';

const TX_HASH_REGEX = /^0x[0-9a-fA-F]{64}$/;

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as { hash?: string; sampleLatest?: boolean };

    let targetHash = body.hash?.trim();
    if (!targetHash && body.sampleLatest) {
      const client = getPublicCeloClient();
      const latestBlock = await client.getBlock({ blockTag: 'latest' });
      const firstHash = latestBlock.transactions[0];
      if (!firstHash) {
        return NextResponse.json(
          { ok: false, error: 'Latest Celo block contained no transactions; retry in 1s.' },
          { status: 404 },
        );
      }
      targetHash = firstHash;
    }

    if (!targetHash || !TX_HASH_REGEX.test(targetHash)) {
      return NextResponse.json(
        { ok: false, error: 'Provide a valid 32-byte Celo Mainnet transaction hash (0x...64 hex).' },
        { status: 400 },
      );
    }

    const result = await verifyTxOnchain(targetHash as Hex);
    return NextResponse.json({ ok: true, verification: result });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Onchain transaction verification failed';
    return NextResponse.json({ ok: false, error: message }, { status: 404 });
  }
}
