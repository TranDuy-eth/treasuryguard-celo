import { NextRequest, NextResponse } from 'next/server';
import { getAddress, isAddress } from 'viem';
import { CELO_CHAIN_ID, LOOPS_ATTRIBUTION_CODE, TOKENS } from '@/lib/constants';
import { appendLoopsAttributionSuffix } from '@/lib/textile';

export const dynamic = 'force-dynamic';

const TEXTILE_API_V2 = 'https://api.textilecredit.com/v2';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      buyToken?: string;
      sellAmountAtomic?: string;
      taker?: string;
      takerProof?: { nonce: string; issuedAt: number; signature: string };
    };

    if (!body.buyToken || !isAddress(body.buyToken)) {
      return NextResponse.json({ ok: false, error: 'Invalid buyToken address' }, { status: 400 });
    }
    if (!body.taker || !isAddress(body.taker)) {
      return NextResponse.json({ ok: false, error: 'Invalid taker address' }, { status: 400 });
    }
    if (!body.sellAmountAtomic || !/^\d+$/.test(body.sellAmountAtomic)) {
      return NextResponse.json({ ok: false, error: 'Invalid atomic sellAmount' }, { status: 400 });
    }
    if (!body.takerProof?.signature) {
      return NextResponse.json(
        { ok: false, error: 'Signed EIP-712 takerProof is required' },
        { status: 400 },
      );
    }

    const rfqRes = await fetch(`${TEXTILE_API_V2}/rfq/request`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        chainId: CELO_CHAIN_ID,
        sellToken: TOKENS.USDT.address,
        buyToken: getAddress(body.buyToken),
        sellAmount: body.sellAmountAtomic,
        taker: getAddress(body.taker),
        takerProof: body.takerProof,
      }),
      signal: AbortSignal.timeout(45_000),
    });

    const json = await rfqRes.json();
    if (!rfqRes.ok) {
      return NextResponse.json(
        {
          ok: false,
          status: rfqRes.status,
          error: json?.error?.message || 'Textile FX firm quote rejected',
          details: json?.error?.details ?? json,
        },
        { status: rfqRes.status },
      );
    }

    if (json?.data?.status !== 'quoted' || !json?.data?.transactions?.swap?.data) {
      return NextResponse.json({
        ok: false,
        status: json?.data?.status || 'no_quote',
        reason: json?.data?.reason || 'No active market maker quote available',
        data: json?.data,
      });
    }

    const taggedSwapData = appendLoopsAttributionSuffix(
      json.data.transactions.swap.data,
      LOOPS_ATTRIBUTION_CODE,
    );

    return NextResponse.json({
      ok: true,
      rfqId: json.data.rfqId,
      claimToken: json.data.claimToken,
      attributionCode: LOOPS_ATTRIBUTION_CODE,
      quote: json.data.quote,
      approvalTx: json.data.transactions.approval,
      taggedSwapTx: {
        ...json.data.transactions.swap,
        data: taggedSwapData,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Textile firm quote proxy error';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      rfqId?: string;
      claimToken?: string;
      txHash?: string;
    };

    if (!body.rfqId || !body.claimToken || !body.txHash) {
      return NextResponse.json(
        { ok: false, error: 'rfqId, claimToken, and txHash are required' },
        { status: 400 },
      );
    }

    const submitRes = await fetch(
      `${TEXTILE_API_V2}/rfq/${encodeURIComponent(body.rfqId)}/submit`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Rfq-Claim': body.claimToken,
        },
        body: JSON.stringify({ txHash: body.txHash }),
      },
    );

    const json = await submitRes.json().catch(() => ({}));
    return NextResponse.json({
      ok: submitRes.ok,
      status: submitRes.status,
      data: json,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Textile submit proxy error';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
