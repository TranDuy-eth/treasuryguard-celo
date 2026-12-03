'use client';

import React, { useState } from 'react';
import {
  Activity,
  ArrowRightLeft,
  BadgeCheck,
  CheckCircle2,
  ExternalLink,
  Globe,
  KeyRound,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Zap,
} from 'lucide-react';
import type { CorridorQuote } from '@/lib/textile';
import type { MainnetProofsData } from '@/lib/celo-verifier';
import { CONTRACTS, NAMED_USER_CASE } from '@/lib/constants';

interface TelemetrySnapshot {
  chainId: number;
  network: string;
  rpcUrl: string;
  blockNumber: number;
  gasPriceGwei: number;
  celoUsdPrice: number;
  keystoreRegistrationFee: {
    wei: string;
    celo: number;
    usd: number;
    recommendedFundingCelo: number;
  };
  altanaWallet: {
    address: string;
    celoBalance: number;
    usdtBalance: number;
    keystoreKeysCount: number;
    erc8004IdentityCount: number;
    delegatedSmartCodePresent: boolean;
    isFundedForFullLifecycle: boolean;
    celoscanUrl: string;
    altanaExplorerUrl: string;
  };
  payoutWallet: {
    address: string;
    celoBalance: number;
    usdtBalance: number;
    celoscanUrl: string;
  };
  attribution: {
    loopsCode: string;
    sdkAppCode: readonly string[];
    dataSuffixHex: string;
  };
  timestamp: string;
}

interface VerificationResponse {
  hash: string;
  chainId: number;
  celoscanUrl: string;
  from: string;
  to: string | null;
  blockNumber: number | null;
  receiptStatus: string;
  gasUsed: string | null;
  inputLengthBytes: number;
  attribution: {
    decodedCodes: string[];
    hasLoopsTag: boolean;
    expectedLoopsTag: string;
    directSuffix: { codes: string[]; schemaId: number } | null;
    altanaParsed: { codes: string[] } | null;
  };
}

interface Props {
  initialTelemetry: TelemetrySnapshot;
  initialProofs: MainnetProofsData;
  initialCorridors: {
    fetchedAt: string;
    takerFeeBps: number;
    corridors: CorridorQuote[];
  };
}

function shortAddr(addr: string) {
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

export default function DashboardClient({
  initialTelemetry,
  initialProofs,
  initialCorridors,
}: Props) {
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>(initialTelemetry);
  const [proofs, setProofs] = useState<MainnetProofsData>(initialProofs);
  const [corridors, setCorridors] = useState(initialCorridors.corridors);
  const executedCorridorSymbol = initialProofs.textileCorridorSwap?.corridor
    ?.split('->')
    .pop()
    ?.trim();
  const [selectedSymbol, setSelectedSymbol] = useState<string>(
    executedCorridorSymbol || initialCorridors.corridors[0]?.symbol || 'cNGN',
  );
  const [amountInput, setAmountInput] = useState<string>('25');
  const [corridorLoading, setCorridorLoading] = useState(false);

  const preferredDefaultTx =
    initialProofs.textileCorridorSwap?.swapTxHash ||
    initialProofs.transactions.find((t) =>
      t.attributionCodes.includes(initialTelemetry.attribution.loopsCode),
    )?.hash ||
    initialProofs.transactions[0]?.hash ||
    '';
  const [txInput, setTxInput] = useState<string>(preferredDefaultTx);
  const [verifyingTx, setVerifyingTx] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifyResult, setVerifyResult] = useState<VerificationResponse | null>(null);

  const [x402Loading, setX402Loading] = useState(false);
  const [x402Result, setX402Result] = useState<{
    status: number;
    headerPresent: boolean;
    payload: unknown;
  } | null>(null);

  const [refreshingState, setRefreshingState] = useState(false);

  const activeCorridor =
    corridors.find((c) => c.symbol === selectedSymbol) || corridors[0];

  async function refreshTelemetry() {
    setRefreshingState(true);
    try {
      const res = await fetch('/api/live-state', { cache: 'no-store' });
      const data = await res.json();
      if (data.ok) {
        setTelemetry(data.telemetry);
        setProofs(data.proofs);
      }
    } finally {
      setRefreshingState(false);
    }
  }

  async function updateCorridorAmount(nextAmount: string, nextSymbol?: string) {
    setAmountInput(nextAmount);
    if (nextSymbol) setSelectedSymbol(nextSymbol);
    const parsed = Number(nextAmount);
    if (!Number.isFinite(parsed) || parsed <= 0) return;

    setCorridorLoading(true);
    try {
      const target = nextSymbol || selectedSymbol;
      const res = await fetch(
        `/api/corridors?amount=${encodeURIComponent(parsed)}&corridor=${encodeURIComponent(target)}`,
        { cache: 'no-store' },
      );
      const data = await res.json();
      if (data.ok && Array.isArray(data.corridors)) {
        setCorridors(data.corridors);
      }
    } finally {
      setCorridorLoading(false);
    }
  }

  async function runTxVerification(opts: { hash?: string; sampleLatest?: boolean }) {
    setVerifyingTx(true);
    setVerifyError(null);
    try {
      const res = await fetch('/api/verify-tx', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(opts),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setVerifyError(data.error || 'Verification failed');
        setVerifyResult(null);
      } else {
        setVerifyResult(data.verification);
        if (data.verification?.hash) setTxInput(data.verification.hash);
      }
    } catch (e: unknown) {
      setVerifyError(e instanceof Error ? e.message : 'Network error');
    } finally {
      setVerifyingTx(false);
    }
  }

  async function testX402Challenge() {
    setX402Loading(true);
    try {
      const res = await fetch('/api/x402/vendor-audit', { cache: 'no-store' });
      const payload = await res.json();
      setX402Result({
        status: res.status,
        headerPresent: Boolean(res.headers.get('payment-required')),
        payload,
      });
    } finally {
      setX402Loading(false);
    }
  }

  const fundedReady = telemetry.altanaWallet.isFundedForFullLifecycle;

  return (
    <div className="min-h-screen bg-[#070B0A] text-slate-100">
      {/* Top Telemetry Header */}
      <header className="border-b border-emerald-950/70 bg-[#0A110F]/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-4">
          <div className="flex items-center gap-3">
            <img
              src="/logo.png"
              alt="TreasuryGuard"
              className="h-10 w-10 rounded-xl border border-emerald-500/30 bg-[#0E1815] object-cover"
            />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-semibold tracking-tight text-white">
                  TreasuryGuard
                </h1>
                <span className="rounded-full border border-[#35D07F]/40 bg-[#35D07F]/10 px-2.5 py-0.5 text-xs font-medium text-[#35D07F]">
                  Celo Mainnet · 42220
                </span>
                <span className="rounded-full border border-[#FCFF52]/40 bg-[#FCFF52]/10 px-2.5 py-0.5 text-xs font-mono text-[#FCFF52]">
                  {telemetry.attribution.loopsCode}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Altana Smart Agentic Wallet + Textile FX Corridors + ERC-8004 + ERC-8021
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="rounded-lg border border-emerald-900/60 bg-[#0E1614] px-3 py-1.5">
              <span className="text-slate-400">Block </span>
              <span className="font-mono font-semibold text-emerald-300">
                #{telemetry.blockNumber.toLocaleString()}
              </span>
            </div>
            <div className="rounded-lg border border-emerald-900/60 bg-[#0E1614] px-3 py-1.5">
              <span className="text-slate-400">CELO/USD </span>
              <span className="font-mono font-semibold text-white">
                ${telemetry.celoUsdPrice.toFixed(4)}
              </span>
            </div>
            <div className="rounded-lg border border-emerald-900/60 bg-[#0E1614] px-3 py-1.5">
              <span className="text-slate-400">KeyStore Fee </span>
              <span className="font-mono font-semibold text-[#FCFF52]">
                {telemetry.keystoreRegistrationFee.celo} CELO (${telemetry.keystoreRegistrationFee.usd.toFixed(2)})
              </span>
            </div>
            <button
              onClick={refreshTelemetry}
              disabled={refreshingState}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700/60 bg-emerald-900/30 px-3 py-1.5 font-medium text-emerald-200 transition hover:bg-emerald-800/40 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshingState ? 'animate-spin' : ''}`} />
              Refresh RPC
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-5 py-6">
        {/* Status Banner + Named User Value Proposition */}
        <section className="grid gap-5 lg:grid-cols-3">
          <div className="rounded-2xl border border-emerald-900/60 bg-[#0E1513] p-5 lg:col-span-2">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#35D07F]">
                <BadgeCheck className="h-4 w-4" />
                Named User & Real Job Done
              </div>
              <span className="rounded-md bg-emerald-950/80 px-2.5 py-1 text-xs text-emerald-200">
                {NAMED_USER_CASE.role}
              </span>
            </div>
            <h2 className="text-xl font-semibold text-white">
              {NAMED_USER_CASE.userName} — Cross-Border Contractor Treasury Agent
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              {NAMED_USER_CASE.jobDone}
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-emerald-950 bg-[#090F0D] p-3">
                <div className="text-[11px] uppercase tracking-wider text-slate-400">
                  Time Saved
                </div>
                <div className="mt-1 text-sm font-semibold text-[#FCFF52]">
                  4.5 hrs / week
                </div>
                <div className="mt-0.5 text-xs text-slate-400">
                  Zero manual FX quotes or bank cutoffs
                </div>
              </div>
              <div className="rounded-xl border border-emerald-950 bg-[#090F0D] p-3">
                <div className="text-[11px] uppercase tracking-wider text-slate-400">
                  Corridor FX Cost
                </div>
                <div className="mt-1 text-sm font-semibold text-[#35D07F]">
                  0.02% (2 bps)
                </div>
                <div className="mt-0.5 text-xs text-slate-400">
                  vs 3.8%–5.0% card/wire spreads
                </div>
              </div>
              <div className="rounded-xl border border-emerald-950 bg-[#090F0D] p-3">
                <div className="text-[11px] uppercase tracking-wider text-slate-400">
                  Custody Guardrail
                </div>
                <div className="mt-1 text-sm font-semibold text-white">
                  1-Tx Kill Switch
                </div>
                <div className="mt-0.5 text-xs text-slate-400">
                  KeyStore allowlist + daily spend cap
                </div>
              </div>
            </div>
          </div>

          {/* Live Mainnet Wallet State Card */}
          <div className="rounded-2xl border border-emerald-900/60 bg-[#0E1513] p-5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#FCFF52]">
                <KeyRound className="h-4 w-4" />
                Live Altana Agent Wallet
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  proofs.status === 'executed'
                    ? 'bg-[#35D07F]/15 text-[#35D07F]'
                    : 'bg-amber-500/15 text-amber-300'
                }`}
              >
                {proofs.status === 'executed' ? 'Mainnet Executed' : fundedReady ? 'Ready to Run' : 'Awaiting Mainnet Gas'}
              </span>
            </div>

            <div className="mt-3 rounded-xl border border-emerald-950 bg-[#090F0D] p-3">
              <div className="text-[11px] text-slate-400">Agent Smart Account (Celo 42220)</div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <code className="truncate font-mono text-xs text-emerald-200">
                  {telemetry.altanaWallet.address}
                </code>
                <a
                  href={telemetry.altanaWallet.celoscanUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-slate-400 hover:text-white"
                  title="View on Celoscan"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
              <div className="mt-2 flex items-center justify-between text-xs">
                <span className="text-slate-400">CELO Balance</span>
                <span className="font-mono font-semibold text-white">
                  {telemetry.altanaWallet.celoBalance} CELO
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between text-xs">
                <span className="text-slate-400">USD₮ Balance</span>
                <span className="font-mono font-semibold text-[#35D07F]">
                  {telemetry.altanaWallet.usdtBalance} USD₮
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between text-xs">
                <span className="text-slate-400">KeyStore Keys</span>
                <span className="font-mono text-slate-200">
                  {telemetry.altanaWallet.keystoreKeysCount} active
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between text-xs">
                <span className="text-slate-400">ERC-8004 NFT</span>
                {proofs.erc8004.agentId && proofs.erc8004.scanUrl ? (
                  <a
                    href={proofs.erc8004.scanUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono font-semibold text-[#FCFF52] hover:underline"
                  >
                    Agent #{proofs.erc8004.agentId} <ExternalLink className="h-3 w-3" />
                  </a>
                ) : (
                  <span className="font-mono text-slate-200">
                    {telemetry.altanaWallet.erc8004IdentityCount} registered
                  </span>
                )}
              </div>
            </div>

            <div className="mt-3 flex items-center justify-between rounded-xl border border-emerald-950 bg-[#090F0D] px-3 py-2 text-xs">
              <div>
                <div className="text-[11px] text-slate-400">Payout / Contractor Wallet</div>
                <code className="font-mono text-slate-200">
                  {shortAddr(telemetry.payoutWallet.address)}
                </code>
              </div>
              <div className="text-right">
                <div className="font-mono text-emerald-300">
                  {telemetry.payoutWallet.usdtBalance} USD₮
                </div>
                <a
                  href={telemetry.payoutWallet.celoscanUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-white"
                >
                  Celoscan <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* Track 1: Live Textile FX Stablecoin Corridors + Track 4: Session Policy */}
        <section className="grid gap-5 lg:grid-cols-12">
          {/* Textile FX Router (7 cols) */}
          <div className="rounded-2xl border border-emerald-900/60 bg-[#0E1513] p-5 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#35D07F]">
                  <ArrowRightLeft className="h-4 w-4" />
                  Track 1 · Textile FX Stablecoin Corridors
                </div>
                <h3 className="mt-1 text-lg font-semibold text-white">
                  Live Celo Corridor RFQ Router & Attribution Builder
                </h3>
              </div>
              <span className="rounded-lg border border-emerald-900 bg-[#090F0D] px-2.5 py-1 font-mono text-[11px] text-emerald-300">
                Reactor: {shortAddr(CONTRACTS.TEXTILE_LIMIT_ORDER_REACTOR)}
              </span>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <div className="flex-1 min-w-[160px]">
                <label className="mb-1 block text-xs text-slate-400">
                  Invoice Amount (USD₮ on Celo)
                </label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={amountInput}
                  onChange={(e) => updateCorridorAmount(e.target.value)}
                  className="w-full rounded-xl border border-emerald-900/80 bg-[#090F0D] px-3 py-2 font-mono text-sm text-white outline-none focus:border-[#35D07F]"
                />
              </div>
              <div className="flex flex-wrap gap-1.5 pt-5">
                {corridors.map((c) => (
                  <button
                    key={c.symbol}
                    onClick={() => updateCorridorAmount(amountInput, c.symbol)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                      c.symbol === activeCorridor?.symbol
                        ? 'bg-[#35D07F] text-[#070B0A] font-semibold'
                        : 'border border-emerald-900/70 bg-[#090F0D] text-slate-300 hover:border-emerald-700'
                    }`}
                  >
                    {c.symbol}
                  </button>
                ))}
              </div>
            </div>

            {activeCorridor && (
              <div className="mt-4 space-y-3">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-emerald-950 bg-[#090F0D] p-3">
                    <div className="text-[11px] text-slate-400">
                      Live Textile Rate ({activeCorridor.tickerId})
                    </div>
                    <div className="mt-1 font-mono text-base font-semibold text-white">
                      {corridorLoading
                        ? '...'
                        : activeCorridor.liveRate > 0
                        ? `${activeCorridor.liveRate.toLocaleString()} ${activeCorridor.currency}`
                        : 'Onchain RFQ Only'}
                    </div>
                    <div className="mt-0.5 text-[11px] text-emerald-400">
                      {activeCorridor.volume24hUsd > 0
                        ? `24h Vol: $${activeCorridor.volume24hUsd.toLocaleString()}`
                        : 'Celo 42220 corridor'}
                    </div>
                  </div>
                  <div className="rounded-xl border border-emerald-950 bg-[#090F0D] p-3">
                    <div className="text-[11px] text-slate-400">
                      Net Contractor Payout ({activeCorridor.symbol})
                    </div>
                    <div className="mt-1 font-mono text-base font-semibold text-[#FCFF52]">
                      {activeCorridor.estimatedReceiveLocal > 0
                        ? `${activeCorridor.estimatedReceiveLocal.toLocaleString()} ${activeCorridor.symbol}`
                        : `${(activeCorridor.sellAmountUsdt - activeCorridor.takerFeeUsdt).toFixed(4)} USD₮ eq`}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-400">
                      2 bps fee: ${activeCorridor.takerFeeUsdt} USD₮
                      {activeCorridor.rfqPreviewAvailableUsdt !== null
                        ? ` · RFQ depth $${activeCorridor.rfqPreviewAvailableUsdt}`
                        : ''}
                    </div>
                  </div>
                  <div className="rounded-xl border border-emerald-950 bg-[#090F0D] p-3">
                    <div className="text-[11px] text-slate-400">Savings vs Bank FX (3.8%)</div>
                    <div className="mt-1 font-mono text-base font-semibold text-[#35D07F]">
                      +${activeCorridor.estimatedSavingsUsdt} USD
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-400">
                      {activeCorridor.rateSource === 'live_textile_rfq_preview'
                        ? 'Live v2 RFQ preview'
                        : 'Instant single-tx settlement'}
                    </div>
                  </div>
                </div>

                {proofs.textileCorridorSwap ? (
                  <div className="rounded-xl border border-[#35D07F]/40 bg-[#35D07F]/10 p-3.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[#35D07F]">
                        <CheckCircle2 className="h-4 w-4" />
                        Verified Onchain Textile FX Corridor Settlement ({proofs.textileCorridorSwap.corridor})
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          runTxVerification({
                            hash: proofs.textileCorridorSwap?.swapTxHash,
                          })
                        }
                        className="rounded-lg border border-[#35D07F]/50 bg-[#090F0D] px-2.5 py-1 text-[11px] font-medium text-[#35D07F] hover:bg-[#35D07F]/20"
                      >
                        Load Swap Tx into Verifier
                      </button>
                    </div>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      <div className="rounded-lg border border-emerald-950 bg-[#090F0D] p-2.5">
                        <div className="text-[11px] text-slate-400">Settled Conversion</div>
                        <div className="mt-0.5 font-mono font-semibold text-white">
                          {proofs.textileCorridorSwap.sellAmountUsdt} →{' '}
                          <span className="text-[#FCFF52]">
                            {proofs.textileCorridorSwap.buyAmountLocal}
                          </span>
                        </div>
                        <a
                          href={`https://celoscan.io/tx/${proofs.textileCorridorSwap.swapTxHash}`}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1 inline-flex items-center gap-1 font-mono text-[11px] text-emerald-300 hover:underline"
                        >
                          Swap {shortAddr(proofs.textileCorridorSwap.swapTxHash)}{' '}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                      <div className="rounded-lg border border-emerald-950 bg-[#090F0D] p-2.5">
                        <div className="text-[11px] text-slate-400">
                          External Contractor Payout
                        </div>
                        <div className="mt-0.5 font-mono text-emerald-200">
                          {proofs.textileCorridorSwap.recipientAddress
                            ? shortAddr(proofs.textileCorridorSwap.recipientAddress)
                            : 'External Recipient'}
                        </div>
                        <a
                          href={`https://celoscan.io/tx/${proofs.textileCorridorSwap.payoutTxHash}`}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1 inline-flex items-center gap-1 font-mono text-[11px] text-[#FCFF52] hover:underline"
                        >
                          Payout {shortAddr(proofs.textileCorridorSwap.payoutTxHash)}{' '}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-900/60 bg-[#090F0D] px-3 py-2 text-xs">
                    <span className="text-slate-300">
                      Live v2 RFQ Preview Active · Runner ready (<code className="text-[#35D07F]">npm run corridor:run</code>)
                    </span>
                    <span className="font-mono text-[11px] text-amber-300">
                      Awaiting ≥1.05 USD₮ corridor settlement
                    </span>
                  </div>
                )}

                <div className="rounded-xl border border-emerald-950 bg-[#090F0D] p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-slate-400">
                    <span>ERC-8021 Tagged Calldata Suffix (appended to transactions.swap.data)</span>
                    <span className="font-mono text-[#FCFF52]">{activeCorridor.attributionCode}</span>
                  </div>
                  <code className="mt-1.5 block break-all font-mono text-[11px] text-emerald-300">
                    {activeCorridor.attributionSuffixHex}
                  </code>
                </div>
              </div>
            )}
          </div>

          {/* Altana Smart Agentic Wallet Session Guardrails (5 cols) */}
          <div className="rounded-2xl border border-emerald-900/60 bg-[#0E1513] p-5 lg:col-span-5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#FCFF52]">
                <Lock className="h-4 w-4" />
                Track 4 · Altana Session Key Policy
              </span>
              <span className="font-mono text-[11px] text-slate-400">
                KeyStore {shortAddr(CONTRACTS.ALTANA_KEYSTORE)}
              </span>
            </div>
            <h3 className="mt-1 text-lg font-semibold text-white">
              Onchain Enforced Agent Boundaries
            </h3>

            <div className="mt-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between rounded-xl border border-emerald-950 bg-[#090F0D] px-3 py-2.5">
                <span className="text-slate-400">Daily USD₮ Spend Cap</span>
                <span className="font-mono font-semibold text-[#35D07F]">
                  {proofs.sessionPolicy.dailyUsdtCap}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-emerald-950 bg-[#090F0D] px-3 py-2.5">
                <span className="text-slate-400">Relay Gas Headroom</span>
                <span className="font-mono font-semibold text-white">
                  {proofs.sessionPolicy.dailyCeloHeadroom}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-emerald-950 bg-[#090F0D] px-3 py-2.5">
                <span className="text-slate-400">Session Key TTL</span>
                <span className="font-mono text-slate-200">
                  {proofs.sessionPolicy.expiryWindow}
                </span>
              </div>
              <div className="rounded-xl border border-emerald-950 bg-[#090F0D] px-3 py-2.5">
                <div className="text-slate-400">Allowlisted Target Contracts</div>
                <div className="mt-1.5 space-y-1 font-mono text-[11px] text-emerald-300">
                  <div>1. Celo USD₮ · {shortAddr('0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e')}</div>
                  <div>2. Textile Reactor · {shortAddr(CONTRACTS.TEXTILE_LIMIT_ORDER_REACTOR)}</div>
                </div>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-emerald-950 bg-[#090F0D] px-3 py-2.5">
                <span className="text-slate-400">Kill Switch Status</span>
                <span
                  className={`inline-flex items-center gap-1 font-semibold ${
                    proofs.sessionPolicy.revoked ? 'text-rose-400' : 'text-[#FCFF52]'
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {proofs.sessionPolicy.revoked
                    ? 'Revoked in 1 Tx (Monotonic)'
                    : '1-Tx Revoke Ready'}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Live Onchain Verifier & x402 Payment-Required Inspector */}
        <section className="grid gap-5 lg:grid-cols-12">
          {/* Live ERC-8021 Tx Verifier */}
          <div className="rounded-2xl border border-emerald-900/60 bg-[#0E1513] p-5 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#35D07F]">
                <Search className="h-4 w-4" />
                Live Celo Mainnet ERC-8021 Calldata Verifier
              </div>
              <button
                onClick={() => runTxVerification({ sampleLatest: true })}
                disabled={verifyingTx}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-800 bg-[#090F0D] px-2.5 py-1 text-xs text-emerald-300 hover:border-[#35D07F] disabled:opacity-50"
              >
                <Activity className="h-3.5 w-3.5" />
                Inspect Latest Celo Block Tx
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Queries <code className="text-slate-300">forno.celo.org</code> directly using{' '}
              <code className="text-slate-300">@celo/attribution-tags</code> +{' '}
              <code className="text-slate-300">@altananetwork/sdk</code> to decode ERC-8021 suffixes.
            </p>

            <div className="mt-3 flex flex-wrap gap-2">
              <input
                type="text"
                placeholder="Paste any 0x... Celo Mainnet transaction hash"
                value={txInput}
                onChange={(e) => setTxInput(e.target.value)}
                className="min-w-[260px] flex-1 rounded-xl border border-emerald-900/80 bg-[#090F0D] px-3 py-2 font-mono text-xs text-white outline-none focus:border-[#35D07F]"
              />
              <button
                onClick={() => runTxVerification({ hash: txInput })}
                disabled={verifyingTx || !txInput.trim()}
                className="rounded-xl bg-[#35D07F] px-4 py-2 text-xs font-semibold text-[#070B0A] transition hover:bg-[#2cc073] disabled:opacity-50"
              >
                {verifyingTx ? 'Verifying...' : 'Verify Onchain'}
              </button>
            </div>

            {verifyError && (
              <div className="mt-3 rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
                {verifyError}
              </div>
            )}

            {verifyResult && (
              <div className="mt-3 rounded-xl border border-emerald-900/70 bg-[#090F0D] p-3 text-xs space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-emerald-300">
                    Block #{verifyResult.blockNumber ?? 'pending'} · Status: {verifyResult.receiptStatus}
                  </span>
                  <a
                    href={verifyResult.celoscanUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[#FCFF52] hover:underline"
                  >
                    View Tx <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <div className="text-slate-400">
                  From <code className="text-slate-200">{shortAddr(verifyResult.from)}</code> →{' '}
                  <code className="text-slate-200">
                    {verifyResult.to ? shortAddr(verifyResult.to) : 'contract creation'}
                  </code>{' '}
                  ({verifyResult.inputLengthBytes} bytes calldata)
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-slate-400">Decoded ERC-8021 Codes:</span>
                  {verifyResult.attribution.decodedCodes.length > 0 ? (
                    verifyResult.attribution.decodedCodes.map((code) => (
                      <span
                        key={code}
                        className="rounded bg-[#FCFF52]/15 px-2 py-0.5 font-mono text-[#FCFF52]"
                      >
                        {code}
                      </span>
                    ))
                  ) : (
                    <span className="text-slate-500">None attached on this tx</span>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* x402 Celo Mainnet Inspector */}
          <div className="rounded-2xl border border-emerald-900/60 bg-[#0E1513] p-5 lg:col-span-5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#FCFF52]">
                <Zap className="h-4 w-4" />
                x402 Celo Mainnet Metered Endpoint
              </span>
              <span className="font-mono text-[11px] text-slate-400">EIP-3009 USD₮</span>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Calls <code className="text-slate-300">GET /api/x402/vendor-audit</code> and inspects the live{' '}
              <code className="text-slate-300">HTTP 402 Payment Required</code> challenge bound to{' '}
              <code className="text-slate-300">eip155:42220</code>.
            </p>
            <button
              onClick={testX402Challenge}
              disabled={x402Loading}
              className="mt-3 inline-flex items-center gap-2 rounded-xl border border-[#FCFF52]/50 bg-[#FCFF52]/10 px-4 py-2 text-xs font-semibold text-[#FCFF52] transition hover:bg-[#FCFF52]/20 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {x402Loading ? 'Requesting...' : 'Trigger Live HTTP 402 Challenge'}
            </button>

            {x402Result && (
              <div className="mt-3 rounded-xl border border-emerald-950 bg-[#090F0D] p-3">
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="font-mono font-semibold text-amber-300">
                    HTTP {x402Result.status} Payment Required
                  </span>
                  <span className="text-emerald-400">
                    {x402Result.headerPresent ? 'PAYMENT-REQUIRED Header Set' : ''}
                  </span>
                </div>
                <pre className="max-h-40 overflow-auto font-mono text-[11px] text-slate-300">
                  {JSON.stringify(x402Result.payload, null, 2)}
                </pre>
              </div>
            )}
          </div>
        </section>

        {/* Onchain Lifecycle & Activation Runner Section */}
        <section className="rounded-2xl border border-emerald-900/60 bg-[#0E1513] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#35D07F]">
                <Terminal className="h-4 w-4" />
                Onchain Proofs & 1-Command Mainnet Lifecycle Runner
              </div>
              <h3 className="mt-1 text-lg font-semibold text-white">
                {proofs.status === 'executed'
                  ? 'Verified Celo Mainnet Execution & Guardrail Audit'
                  : 'Reproducible Mainnet Lifecycle Activation'}
              </h3>
            </div>
            <div className="flex items-center gap-2 text-xs">
              {proofs.erc8004.scanUrl && (
                <a
                  href={proofs.erc8004.scanUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-[#FCFF52]/40 bg-[#FCFF52]/10 px-3 py-1.5 font-medium text-[#FCFF52] hover:bg-[#FCFF52]/20"
                >
                  8004scan #{proofs.erc8004.agentId} <ExternalLink className="h-3 w-3" />
                </a>
              )}
              <a
                href={telemetry.altanaWallet.altanaExplorerUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-900 bg-[#090F0D] px-3 py-1.5 text-slate-300 hover:text-white"
              >
                <Globe className="h-3.5 w-3.5" />
                Altana Explorer
              </a>
            </div>
          </div>

          {proofs.transactions.length > 0 ? (
            <div className="mt-4 space-y-4">
              <div className="grid gap-3 md:grid-cols-2">
                {proofs.transactions.map((t) => (
                  <div
                    key={t.hash}
                    className="rounded-xl border border-emerald-950 bg-[#090F0D] p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[#35D07F]" />
                        {t.label}
                      </span>
                      <a
                        href={t.celoscanUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="shrink-0 text-[#FCFF52] hover:underline"
                      >
                        Celoscan
                      </a>
                    </div>
                    <div className="mt-1 truncate font-mono text-[11px] text-slate-400">
                      {t.hash} · Block #{t.blockNumber.toLocaleString()}
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {t.attributionCodes.map((c) => (
                        <span
                          key={c}
                          className="rounded bg-emerald-900/50 px-1.5 py-0.5 font-mono text-[10px] text-emerald-200"
                        >
                          {c}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {proofs.guardrailRejections.length > 0 && (
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-rose-300">
                    <ShieldAlert className="h-4 w-4" />
                    Onchain Guardrail & Kill-Switch Rejection Proofs ({proofs.guardrailRejections.length})
                  </div>
                  <div className="grid gap-3 md:grid-cols-3">
                    {proofs.guardrailRejections.map((g) => (
                      <div
                        key={g.rule}
                        className="rounded-xl border border-rose-900/50 bg-rose-950/15 p-3 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-rose-200">{g.rule}</span>
                          <span className="rounded bg-rose-500/20 px-1.5 py-0.5 font-mono text-[10px] text-rose-300">
                            {g.errorCode}
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] text-slate-300">{g.attemptedAction}</div>
                        <div className="mt-1.5 break-all font-mono text-[10px] text-slate-400">
                          {g.reason}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-amber-500/30 bg-amber-950/15 p-4 text-xs">
                <div className="flex items-center gap-2 font-semibold text-amber-300">
                  <ShieldAlert className="h-4 w-4" />
                  Live Onchain Status: Awaiting Mainnet Funding
                </div>
                <p className="mt-1.5 leading-relaxed text-slate-300">
                  Live RPC checks show <code className="text-white">{telemetry.altanaWallet.address}</code> holds{' '}
                  <strong className="text-white">{telemetry.altanaWallet.celoBalance} CELO</strong> and{' '}
                  <strong className="text-white">{telemetry.altanaWallet.usdtBalance} USD₮</strong>. Altana KeyStore on Celo Mainnet currently charges{' '}
                  <strong className="text-[#FCFF52]">
                    {telemetry.keystoreRegistrationFee.celo} CELO (${telemetry.keystoreRegistrationFee.usd.toFixed(2)})
                  </strong>{' '}
                  per key registration.
                </p>
                <div className="mt-3 rounded-lg bg-[#090F0D] p-2.5 font-mono text-[11px] text-emerald-300">
                  npm run mainnet:run
                </div>
              </div>

              <div className="rounded-xl border border-emerald-950 bg-[#090F0D] p-4 text-xs space-y-1.5">
                <div className="font-semibold text-white">
                  What <code className="text-[#35D07F]">scripts/run-mainnet-flow.mts</code> executes on Celo 42220:
                </div>
                <ul className="space-y-1 text-slate-300">
                  <li>1. Grants scoped KeyStore session key + mints ERC-8004 identity</li>
                  <li>2. Executes tagged USD₮ micro-payout carrying ERC-8021 <code className="text-[#FCFF52]">{telemetry.attribution.loopsCode}</code></li>
                  <li>3. Proves over-cap &amp; non-allowlisted contract calls revert via KeyStore</li>
                  <li>4. Executes Textile FX <code className="text-emerald-300">USD₮ → cNGN</code> corridor swap + forward payout</li>
                  <li>5. Executes 1-tx <code className="text-rose-300">revokeSession</code> and proves post-revoke calls fail</li>
                </ul>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
