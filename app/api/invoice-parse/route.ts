import { NextRequest, NextResponse } from 'next/server';
import { CONTRACTS } from '@/lib/constants';
import {
  buildOffRampUrl,
  evaluateSessionGuardrails,
  parseNaturalLanguageInvoice,
} from '@/lib/invoices';
import { getCorridorQuotes } from '@/lib/textile';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      text?: string;
      dailyCapUsdt?: number;
      spentTodayUsdt?: number;
      sessionRevoked?: boolean;
      targetContract?: string;
    };

    const text = (body.text || '').trim();
    if (!text) {
      return NextResponse.json(
        { ok: false, error: 'Invoice instruction text is required' },
        { status: 400 },
      );
    }

    const parsed = parseNaturalLanguageInvoice(text);
    const quoteBundle = await getCorridorQuotes(parsed.amountUsdt);
    const corridorQuote =
      quoteBundle.corridors.find(
        (c) => c.symbol.toLowerCase() === parsed.corridorSymbol.toLowerCase(),
      ) ?? quoteBundle.corridors[0];

    const verdict = evaluateSessionGuardrails({
      amountUsdt: parsed.amountUsdt,
      dailyCapUsdt:
        typeof body.dailyCapUsdt === 'number' && Number.isFinite(body.dailyCapUsdt)
          ? body.dailyCapUsdt
          : 150,
      spentTodayUsdt:
        typeof body.spentTodayUsdt === 'number' && Number.isFinite(body.spentTodayUsdt)
          ? body.spentTodayUsdt
          : 0,
      targetContract: body.targetContract || CONTRACTS.TEXTILE_LIMIT_ORDER_REACTOR,
      recipientAddress: parsed.recipientAddress,
      sessionRevoked: Boolean(body.sessionRevoked),
    });

    const offRamp = buildOffRampUrl(
      parsed.corridorSymbol,
      corridorQuote?.estimatedReceiveLocal || 100,
      parsed.recipientAddress,
    );

    return NextResponse.json({
      ok: true,
      parsed,
      verdict,
      corridorQuote,
      offRamp,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Invoice parse failed';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
