import { formatUnits, parseUnits, type Hex } from 'viem';
import { toDataSuffix } from '@celo/attribution-tags';
import {
  CELO_CHAIN_ID,
  CONTRACTS,
  LOOPS_ATTRIBUTION_CODE,
  PAYOUT_WALLET_ADDRESS,
  TOKENS,
} from './constants';

export interface TextileTicker {
  ticker_id: string;
  base_currency: string;
  target_currency: string;
  last_price: string;
  base_volume: string;
  target_volume: string;
  bid: string;
  ask: string;
  high: string;
  low: string;
}

interface TextileRfqPreviewData {
  status?: string;
  sellAmount?: string;
  buyAmount?: string;
  feeAmount?: string;
  takerPays?: string;
  availableSellAmount?: string;
}

export interface CorridorQuote {
  symbol: string;
  name: string;
  region: string;
  currency: string;
  tokenAddress: string;
  decimals: number;
  tickerId: string;
  liveRate: number;
  bid: number;
  ask: number;
  volume24hUsd: number;
  sellAmountUsdt: number;
  takerFeeBps: number;
  takerFeeUsdt: number;
  estimatedReceiveLocal: number;
  rfqPreviewAvailableUsdt: number | null;
  rfqPreviewReceiveLocal: number | null;
  traditionalBankCostUsdt: number;
  estimatedSavingsUsdt: number;
  settlementContract: string;
  attributionCode: string;
  attributionSuffixHex: string;
  payoutRecipient: string;
  rateSource: 'live_textile_rfq_preview' | 'live_textile_api' | 'corridor_directory';
}

const CORRIDOR_LIST = [
  TOKENS.cNGN,
  TOKENS.wBRL,
  TOKENS.wARS,
  TOKENS.IDRX,
  TOKENS.wMXN,
  TOKENS.wCOP,
] as const;

export async function fetchLiveTextileTickers(): Promise<TextileTicker[]> {
  const res = await fetch('https://api.textilecredit.com/tickers', {
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`Textile tickers endpoint returned HTTP ${res.status}`);
  }
  return (await res.json()) as TextileTicker[];
}

export async function fetchTextileRfqPreview(
  buyToken: string,
  sellAmountAtomic: string,
): Promise<TextileRfqPreviewData | null> {
  try {
    const res = await fetch('https://api.textilecredit.com/v2/rfq/preview', {
      method: 'POST',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        chainId: CELO_CHAIN_ID,
        sellToken: TOKENS.USDT.address,
        buyToken,
        sellAmount: sellAmountAtomic,
      }),
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { data?: TextileRfqPreviewData };
    return json?.data ?? null;
  } catch {
    return null;
  }
}

export async function getCorridorQuotes(amountUsdt = 25): Promise<{
  fetchedAt: string;
  takerFeeBps: number;
  corridors: CorridorQuote[];
}> {
  const safeAmount = Number.isFinite(amountUsdt) && amountUsdt > 0 ? amountUsdt : 25;
  const suffixHex = toDataSuffix(LOOPS_ATTRIBUTION_CODE);

  let tickers: TextileTicker[] = [];
  try {
    tickers = await fetchLiveTextileTickers();
  } catch {
    tickers = [];
  }

  // Textile FX mainnet RFQ requires >= $1.00 USD₮ sellAmount.
  const canQueryPreview = safeAmount >= 1;
  const sellAmountAtomic = canQueryPreview
    ? parseUnits(safeAmount.toFixed(6), TOKENS.USDT.decimals).toString()
    : '1000000';

  const previews = canQueryPreview
    ? await Promise.all(
        CORRIDOR_LIST.map((token) =>
          fetchTextileRfqPreview(token.address, sellAmountAtomic),
        ),
      )
    : CORRIDOR_LIST.map(() => null);

  const byId = new Map(tickers.map((t) => [t.ticker_id.toUpperCase(), t]));
  const takerFeeBps = 2; // Celo (42220) official Textile FX taker fee = 0.02% (2 bps)

  const corridors: CorridorQuote[] = CORRIDOR_LIST.map((token, idx) => {
    const match =
      byId.get(token.tickerId.toUpperCase()) ??
      tickers.find(
        (t) =>
          t.base_currency.toUpperCase() === 'USDT' &&
          t.target_currency.toUpperCase() === token.currency.toUpperCase(),
      );

    const preview = previews[idx];
    const rfqPreviewReceiveLocal =
      preview?.status === 'preview' && preview.buyAmount
        ? Number(
            Number(formatUnits(BigInt(preview.buyAmount), token.decimals)).toFixed(2),
          )
        : null;
    const rfqPreviewAvailableUsdt = preview?.availableSellAmount
      ? Number(
          Number(
            formatUnits(BigInt(preview.availableSellAmount), TOKENS.USDT.decimals),
          ).toFixed(4),
        )
      : null;

    const liveRate = match ? Number(match.last_price) : 0;
    const bid = match ? Number(match.bid) : 0;
    const ask = match ? Number(match.ask) : 0;
    const volume24hUsd = match ? Number(match.base_volume) : 0;

    const takerFeeUsdt =
      preview?.status === 'preview' && preview.feeAmount
        ? Number(
            Number(
              formatUnits(BigInt(preview.feeAmount), TOKENS.USDT.decimals),
            ).toFixed(4),
          )
        : Number(((safeAmount * takerFeeBps) / 10_000).toFixed(4));
    const netUsdt = safeAmount - takerFeeUsdt;
    const estimatedReceiveLocal =
      rfqPreviewReceiveLocal !== null
        ? rfqPreviewReceiveLocal
        : liveRate > 0
        ? Number((netUsdt * liveRate).toFixed(2))
        : 0;
    const traditionalBankCostUsdt = Number((safeAmount * 0.038).toFixed(4));
    const estimatedSavingsUsdt = Number((traditionalBankCostUsdt - takerFeeUsdt).toFixed(4));

    return {
      symbol: token.symbol,
      name: token.name,
      region: token.region,
      currency: token.currency,
      tokenAddress: token.address,
      decimals: token.decimals,
      tickerId: match?.ticker_id ?? token.tickerId,
      liveRate,
      bid,
      ask,
      volume24hUsd,
      sellAmountUsdt: safeAmount,
      takerFeeBps,
      takerFeeUsdt,
      estimatedReceiveLocal,
      rfqPreviewAvailableUsdt,
      rfqPreviewReceiveLocal,
      traditionalBankCostUsdt,
      estimatedSavingsUsdt,
      settlementContract: CONTRACTS.TEXTILE_LIMIT_ORDER_REACTOR,
      attributionCode: LOOPS_ATTRIBUTION_CODE,
      attributionSuffixHex: suffixHex,
      payoutRecipient: PAYOUT_WALLET_ADDRESS,
      rateSource:
        rfqPreviewReceiveLocal !== null
          ? 'live_textile_rfq_preview'
          : liveRate > 0
          ? 'live_textile_api'
          : 'corridor_directory',
    };
  });

  return {
    fetchedAt: new Date().toISOString(),
    takerFeeBps,
    corridors,
  };
}

/**
 * Appends an ERC-8021 attribution tag suffix idempotently onto raw swap calldata.
 * Prevents duplicate trailing suffixes so onchain indexers decode the intended tag.
 */
export function appendLoopsAttributionSuffix(
  calldata: Hex,
  code: string = LOOPS_ATTRIBUTION_CODE,
): Hex {
  const suffix = toDataSuffix(code);
  const suffixBody = suffix.slice(2).toLowerCase();
  if (calldata.toLowerCase().endsWith(suffixBody)) {
    return calldata;
  }
  return `${calldata}${suffix.slice(2)}` as Hex;
}
