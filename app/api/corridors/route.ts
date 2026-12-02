import { NextRequest, NextResponse } from 'next/server';
import { getCorridorQuotes } from '@/lib/textile';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const rawAmount = req.nextUrl.searchParams.get('amount') ?? '25';
    const selectedSymbol = req.nextUrl.searchParams.get('corridor');
    const amount = Number(rawAmount);

    const data = await getCorridorQuotes(Number.isFinite(amount) && amount > 0 ? amount : 25);
    const activeCorridor = selectedSymbol
      ? data.corridors.find(
          (c) => c.symbol.toLowerCase() === selectedSymbol.toLowerCase(),
        ) ?? data.corridors[0]
      : data.corridors[0];

    return NextResponse.json({
      ok: true,
      ...data,
      activeCorridor,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to fetch Textile FX corridors';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
