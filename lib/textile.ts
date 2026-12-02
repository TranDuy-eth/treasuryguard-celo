import { toDataSuffix } from '@celo/attribution-tags';
import {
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
  traditionalBankCostUsdt: number;
  estimatedSavingsUsdt: number;
  settlementContract: string;
  attributionCode: string;
  attributionSuffixHex: string;
  payoutRecipient: string;
  rateSource: 'live_textile_api' | 'corridor_directory';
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

  const byId = new Map(tickers.map((t) => [t.ticker_id.toUpperCase(), t]));
  const takerFeeBps = 2; // Celo (42220) official Textile FX taker fee = 0.02% (2 bps)

  const corridors: CorridorQuote[] = CORRIDOR_LIST.map((token) => {
    const match =
      byId.get(token.tickerId.toUpperCase()) ??
      tickers.find(
        (t) =>
          t.base_currency.toUpperCase() === 'USDT' &&
          t.target_currency.toUpperCase() === token.currency.toUpperCase(),
      );

    const liveRate = match ? Number(match.last_price) : 0;
    const bid = match ? Number(match.bid) : 0;
    const ask = match ? Number(match.ask) : 0;
    const volume24hUsd = match ? Number(match.base_volume) : 0;

    const takerFeeUsdt = Number(((safeAmount * takerFeeBps) / 10_000).toFixed(4));
    const netUsdt = safeAmount - takerFeeUsdt;
    const estimatedReceiveLocal = liveRate > 0 ? Number((netUsdt * liveRate).toFixed(2)) : 0;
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
      traditionalBankCostUsdt,
      estimatedSavingsUsdt,
      settlementContract: CONTRACTS.TEXTILE_LIMIT_ORDER_REACTOR,
      attributionCode: LOOPS_ATTRIBUTION_CODE,
      attributionSuffixHex: suffixHex,
      payoutRecipient: PAYOUT_WALLET_ADDRESS,
      rateSource: liveRate > 0 ? 'live_textile_api' : 'corridor_directory',
    };
  });

  return {
    fetchedAt: new Date().toISOString(),
    takerFeeBps,
    corridors,
  };
}
