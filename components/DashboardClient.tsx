'use client';

import React, { useMemo, useState } from 'react';
import Image from 'next/image';
import {
  Activity,
  ArrowRightLeft,
  BadgeCheck,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileCheck2,
  Globe,
  KeyRound,
  Lock,
  Moon,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  Terminal,
  Wallet,
  Zap,
} from 'lucide-react';
import { encodeFunctionData, erc20Abi, parseUnits } from 'viem';
import type { MainnetProofsData } from '@/lib/celo-verifier';
import { CONTRACTS, NAMED_USER_CASE, TOKENS } from '@/lib/constants';
import {
  buildOffRampUrl,
  evaluateSessionGuardrails,
  STUDIO_CONTRACTORS,
  type ContractorInvoice,
  type GuardrailVerdict,
} from '@/lib/invoices';
import type { CorridorQuote } from '@/lib/textile';

type TabId = 'payroll' | 'guardrails' | 'ledger' | 'api';
type LedgerFilter = 'all' | 'loops' | 'altana' | 'textile';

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
  tailHex?: string;
  attribution: {
    decodedCodes: string[];
    hasLoopsTag: boolean;
    expectedLoopsTag: string;
    directSuffix: { codes: string[]; schemaId: number } | null;
    altanaParsed: { codes: string[] } | null;
  };
}

interface EthereumProvider {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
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
  if (!addr || addr.length < 12) return addr;
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

function getEthereumProvider(): EthereumProvider | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as { ethereum?: EthereumProvider };
  return win.ethereum ?? null;
}

export default function DashboardClient({
  initialTelemetry,
  initialProofs,
  initialCorridors,
}: Props) {
  const [darkMode, setDarkMode] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>('payroll');
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>(initialTelemetry);
  const [proofs, setProofs] = useState<MainnetProofsData>(initialProofs);
  const [corridors, setCorridors] = useState<CorridorQuote[]>(initialCorridors.corridors);

  const executedCorridorSymbol =
    initialProofs.textileCorridorSwap?.corridor?.split('->').pop()?.trim() || 'IDRX';
  const [selectedSymbol, setSelectedSymbol] = useState<string>(executedCorridorSymbol);
  const [amountInput, setAmountInput] = useState<string>('25');
  const [recipientInput, setRecipientInput] = useState<string>(
    STUDIO_CONTRACTORS[0].walletAddress,
  );
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>(STUDIO_CONTRACTORS[0].id);
  const [corridorLoading, setCorridorLoading] = useState(false);

  // Smart Invoice Parser state
  const [invoicePrompt, setInvoicePrompt] = useState<string>(
    'Pay 45 USDT to Chidi in cNGN for Lagos motion design deliverables',
  );
  const [parsingInvoice, setParsingInvoice] = useState(false);
  const [parseNotice, setParseNotice] = useState<{
    contractorName: string;
    memo: string;
    verdict: GuardrailVerdict;
  } | null>(null);

  // Non-custodial browser wallet Textile FX execution state
  const [connectedAccount, setConnectedAccount] = useState<string | null>(null);
  const [walletStatus, setWalletStatus] = useState<string | null>(null);
  const [walletError, setWalletError] = useState<string | null>(null);
  const [walletBusy, setWalletBusy] = useState(false);
  const [walletSwapHash, setWalletSwapHash] = useState<string | null>(null);

  // Altana KeyStore interactive simulator state
  const [simDailyCap, setSimDailyCap] = useState<number>(150);
  const [simSpentToday, setSimSpentToday] = useState<number>(15);
  const [simAmount, setSimAmount] = useState<number>(25);
  const [simTarget, setSimTarget] = useState<string>(CONTRACTS.TEXTILE_LIMIT_ORDER_REACTOR);
  const [simRecipient, setSimRecipient] = useState<string>(STUDIO_CONTRACTORS[0].walletAddress);
  const [simRevoked, setSimRevoked] = useState<boolean>(false);

  // Audit Ledger & Verifier state
  const [ledgerFilter, setLedgerFilter] = useState<LedgerFilter>('all');
  const preferredDefaultTx =
    initialProofs.textileCorridorSwap?.swapTxHash ||
    initialProofs.transactions.find((t) =>
      t.attributionCodes.includes(initialTelemetry.attribution.loopsCode),
    )?.hash ||
    '';
  const [txInput, setTxInput] = useState<string>(preferredDefaultTx);
  const [verifyingTx, setVerifyingTx] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifyResult, setVerifyResult] = useState<VerificationResponse | null>(null);

  // ERC-8004 & x402 API state
  const [x402Currency, setX402Currency] = useState<string>('ALL');
  const [x402Loading, setX402Loading] = useState(false);
  const [x402Result, setX402Result] = useState<{
    status: number;
    headerPresent: boolean;
    currency: string;
    payload: unknown;
  } | null>(null);
  const [agentCardData, setAgentCardData] = useState<unknown>(null);
  const [agentCardLoading, setAgentCardLoading] = useState(false);

  const [refreshingState, setRefreshingState] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const activeCorridor =
    corridors.find((c) => c.symbol === selectedSymbol) || corridors[0];

  const liveGuardrailVerdict = useMemo(
    () =>
      evaluateSessionGuardrails({
        amountUsdt: simAmount,
        dailyCapUsdt: simDailyCap,
        spentTodayUsdt: simSpentToday,
        targetContract: simTarget,
        recipientAddress: simRecipient,
        sessionRevoked: simRevoked,
      }),
    [simAmount, simDailyCap, simSpentToday, simTarget, simRecipient, simRevoked],
  );

  const filteredTxs = useMemo(() => {
    return proofs.transactions.filter((tx) => {
      if (ledgerFilter === 'loops') {
        return tx.attributionCodes.includes(telemetry.attribution.loopsCode);
      }
      if (ledgerFilter === 'altana') {
        return tx.attributionCodes.includes('altana');
      }
      if (ledgerFilter === 'textile') {
        return (
          tx.step.toLowerCase().includes('corridor') ||
          tx.step.toLowerCase().includes('textile')
        );
      }
      return true;
    });
  }, [proofs.transactions, ledgerFilter, telemetry.attribution.loopsCode]);

  const weeklyPayrollTotalUsdt = STUDIO_CONTRACTORS.reduce(
    (sum, item) => sum + item.amountUsdt,
    0,
  );
  const annualizedSavingsUsd = Number(
    (weeklyPayrollTotalUsdt * (0.038 - 0.0002) * 52).toFixed(2),
  );

  const offRamp = useMemo(
    () =>
      buildOffRampUrl(
        activeCorridor?.symbol || 'IDRX',
        activeCorridor?.estimatedReceiveLocal || 100,
        recipientInput,
      ),
    [activeCorridor, recipientInput],
  );

  const deskAmountNum = Number(amountInput) || 0;
  const deskGuardrail = useMemo(
    () =>
      evaluateSessionGuardrails({
        amountUsdt: deskAmountNum,
        dailyCapUsdt: simDailyCap,
        spentTodayUsdt: 0,
        targetContract: CONTRACTS.TEXTILE_LIMIT_ORDER_REACTOR,
        recipientAddress: recipientInput,
        sessionRevoked: false,
      }),
    [deskAmountNum, simDailyCap, recipientInput],
  );

  function copyText(id: string, text: string) {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  }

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

  function stageContractorInvoice(inv: ContractorInvoice) {
    setSelectedInvoiceId(inv.id);
    setRecipientInput(inv.walletAddress);
    updateCorridorAmount(String(inv.amountUsdt), inv.corridor);
    setParseNotice({
      contractorName: inv.contractorName,
      memo: inv.memo,
      verdict: evaluateSessionGuardrails({
        amountUsdt: inv.amountUsdt,
        dailyCapUsdt: simDailyCap,
        spentTodayUsdt: 0,
        targetContract: CONTRACTS.TEXTILE_LIMIT_ORDER_REACTOR,
        recipientAddress: inv.walletAddress,
        sessionRevoked: false,
      }),
    });
  }

  async function runInvoiceParser(customText?: string) {
    const promptText = (customText ?? invoicePrompt).trim();
    if (!promptText) return;
    if (customText) setInvoicePrompt(customText);

    setParsingInvoice(true);
    try {
      const res = await fetch('/api/invoice-parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: promptText,
          dailyCapUsdt: simDailyCap,
          spentTodayUsdt: 0,
          targetContract: CONTRACTS.TEXTILE_LIMIT_ORDER_REACTOR,
        }),
      });
      const data = await res.json();
      if (data.ok && data.parsed) {
        setRecipientInput(data.parsed.recipientAddress);
        setSelectedInvoiceId('CUSTOM-PARSED');
        await updateCorridorAmount(
          String(data.parsed.amountUsdt),
          data.parsed.corridorSymbol,
        );
        setParseNotice({
          contractorName: data.parsed.contractorName,
          memo: data.parsed.memo,
          verdict: data.verdict,
        });
      }
    } finally {
      setParsingInvoice(false);
    }
  }

  async function connectCeloWallet(): Promise<string | null> {
    setWalletError(null);
    const eth = getEthereumProvider();
    if (!eth) {
      setWalletError(
        'No browser wallet detected (MetaMask / Rabby). CLI execution via Altana KeyStore remains active.',
      );
      return null;
    }

    try {
      const accounts = (await eth.request({ method: 'eth_requestAccounts' })) as string[];
      try {
        await eth.request({
          method: 'wallet_switchEthereumChain',
          params: [{ chainId: '0xa4ec' }],
        });
      } catch (switchErr: unknown) {
        const code = (switchErr as { code?: number })?.code;
        if (code === 4902) {
          await eth.request({
            method: 'wallet_addEthereumChain',
            params: [
              {
                chainId: '0xa4ec',
                chainName: 'Celo Mainnet',
                nativeCurrency: { name: 'CELO', symbol: 'CELO', decimals: 18 },
                rpcUrls: ['https://forno.celo.org'],
                blockExplorerUrls: ['https://celoscan.io'],
              },
            ],
          });
        }
      }
      const primary = accounts?.[0] || null;
      setConnectedAccount(primary);
      return primary;
    } catch (err: unknown) {
      setWalletError(err instanceof Error ? err.message : 'Wallet connection cancelled');
      return null;
    }
  }

  async function executeWalletCorridorSwap() {
    setWalletError(null);
    setWalletSwapHash(null);
    const eth = getEthereumProvider();
    if (!eth) {
      setWalletError(
        'Install or unlock MetaMask / Rabby on Celo Mainnet to sign non-custodial Textile FX quotes.',
      );
      return;
    }
    if (!activeCorridor || deskAmountNum < 1) {
      setWalletError('Textile FX Celo Mainnet RFQ requires >= 1.00 USD₮.');
      return;
    }

    setWalletBusy(true);
    try {
      const taker = connectedAccount || (await connectCeloWallet());
      if (!taker) return;

      setWalletStatus('1/4 Signing EIP-712 Textile TakerControl challenge...');
      const randBytes = new Uint8Array(32);
      crypto.getRandomValues(randBytes);
      const nonce =
        '0x' +
        Array.from(randBytes)
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
      const issuedAt = Date.now();

      const typedData = {
        types: {
          EIP712Domain: [
            { name: 'name', type: 'string' },
            { name: 'version', type: 'string' },
            { name: 'chainId', type: 'uint256' },
          ],
          TakerControl: [
            { name: 'taker', type: 'address' },
            { name: 'chainId', type: 'uint256' },
            { name: 'nonce', type: 'bytes32' },
            { name: 'issuedAt', type: 'uint256' },
          ],
        },
        domain: {
          name: 'Textile Taker Control',
          version: '1',
          chainId: 42220,
        },
        primaryType: 'TakerControl',
        message: {
          taker,
          chainId: 42220,
          nonce,
          issuedAt,
        },
      };

      const signature = (await eth.request({
        method: 'eth_signTypedData_v4',
        params: [taker, JSON.stringify(typedData)],
      })) as string;

      setWalletStatus('2/4 Locking live Textile FX quote & appending celo_0c1065e6c683...');
      const sellAmountAtomic = parseUnits(
        deskAmountNum.toFixed(6),
        TOKENS.USDT.decimals,
      ).toString();
      const fqRes = await fetch('/api/corridors/firm-quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          buyToken: activeCorridor.tokenAddress,
          sellAmountAtomic,
          taker,
          takerProof: { nonce, issuedAt, signature },
        }),
      });
      const fqData = await fqRes.json();
      if (!fqRes.ok || !fqData.ok) {
        throw new Error(fqData.error || fqData.reason || 'Firm quote unavailable');
      }

      if (fqData.approvalTx) {
        setWalletStatus('3/4 Checking USD₮ allowance & approving LimitOrderReactor...');
        const approveData = encodeFunctionData({
          abi: erc20Abi,
          functionName: 'approve',
          args: [fqData.quote.reactor, BigInt(fqData.quote.takerPays)],
        });
        await eth.request({
          method: 'eth_sendTransaction',
          params: [
            {
              from: taker,
              to: TOKENS.USDT.address,
              data: approveData,
            },
          ],
        });
      }

      setWalletStatus('4/4 Broadcasting ERC-8021 tagged Textile FX swap on Celo...');
      const txHash = (await eth.request({
        method: 'eth_sendTransaction',
        params: [
          {
            from: taker,
            to: fqData.taggedSwapTx.to,
            data: fqData.taggedSwapTx.data,
            value:
              fqData.taggedSwapTx.value && fqData.taggedSwapTx.value !== '0'
                ? `0x${BigInt(fqData.taggedSwapTx.value).toString(16)}`
                : '0x0',
          },
        ],
      })) as string;

      await fetch('/api/corridors/firm-quote', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rfqId: fqData.rfqId,
          claimToken: fqData.claimToken,
          txHash,
        }),
      });

      setWalletSwapHash(txHash);
      setWalletStatus(`Confirmed broadcast (${shortAddr(txHash)}) with ERC-8021 attribution.`);
    } catch (err: unknown) {
      setWalletError(err instanceof Error ? err.message : 'Transaction rejected');
      setWalletStatus(null);
    } finally {
      setWalletBusy(false);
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

  function exportLedgerCsv() {
    const header = ['Step', 'Label', 'Block', 'ERC-8021 Codes', 'TxHash', 'CeloscanURL'];
    const rows = proofs.transactions.map((t) => [
      t.step,
      `"${t.label.replace(/"/g, '""')}"`,
      String(t.blockNumber),
      `"${t.attributionCodes.join('; ')}"`,
      t.hash,
      t.celoscanUrl,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `treasuryguard-celo-audit-${proofs.chainId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function testX402Challenge(currencyOverride?: string) {
    const targetCurrency = currencyOverride || x402Currency;
    setX402Currency(targetCurrency);
    setX402Loading(true);
    try {
      const res = await fetch(
        `/api/x402/vendor-audit?currency=${encodeURIComponent(targetCurrency)}`,
        { cache: 'no-store' },
      );
      const payload = await res.json();
      setX402Result({
        status: res.status,
        headerPresent: Boolean(res.headers.get('payment-required')),
        currency: targetCurrency,
        payload,
      });
    } finally {
      setX402Loading(false);
    }
  }

  async function fetchAgentDiscoveryCard() {
    setAgentCardLoading(true);
    try {
      const res = await fetch('/.well-known/agent.json', { cache: 'no-store' });
      const data = await res.json();
      setAgentCardData(data);
    } finally {
      setAgentCardLoading(false);
    }
  }

  function openVerifierWithTx(hash: string) {
    setActiveTab('ledger');
    setTxInput(hash);
    runTxVerification({ hash });
  }

  // Theme class tokens (Editorial Light default + Deep Obsidian Dark mode)
  const t = darkMode
    ? {
        pageBg: 'bg-[#070B0A] text-slate-100',
        headerBg: 'bg-[#0B1210]/90 border-emerald-950/80',
        card: 'bg-[#0E1513] border-emerald-900/60',
        subCard: 'bg-[#090F0D] border-emerald-950',
        textMain: 'text-white',
        textMuted: 'text-slate-400',
        textBody: 'text-slate-300',
        input: 'bg-[#090F0D] border-emerald-900/80 text-white placeholder:text-slate-500',
        tableHead: 'bg-[#090F0D] text-slate-400 border-emerald-950',
        tableRow: 'border-emerald-950/80 hover:bg-emerald-950/30',
        pillIdle: 'border-emerald-900/70 bg-[#090F0D] text-slate-300 hover:border-emerald-700',
        pillActive: 'bg-[#35D07F] text-[#070B0A] font-semibold',
        accentEmerald: 'text-[#35D07F]',
        accentGold: 'text-[#FCFF52]',
      }
    : {
        pageBg: 'bg-[#F5F6F2] text-[#0F1F18]',
        headerBg: 'bg-white/90 border-[#E2E6DC]',
        card: 'bg-white border-[#E2E6DC] shadow-[0_1px_2px_rgba(15,31,24,0.04)]',
        subCard: 'bg-[#F8F9F6] border-[#E4E8DF]',
        textMain: 'text-[#0F1F18]',
        textMuted: 'text-[#5C6B63]',
        textBody: 'text-[#2D3E36]',
        input: 'bg-white border-[#D4DBD0] text-[#0F1F18] placeholder:text-[#84928B]',
        tableHead: 'bg-[#F3F5F0] text-[#5C6B63] border-[#E2E6DC]',
        tableRow: 'border-[#EAECE6] hover:bg-[#F9FAF7]',
        pillIdle: 'border-[#DCE2D7] bg-[#F8F9F6] text-[#2D3E36] hover:border-[#0B1913]/40',
        pillActive: 'bg-[#0B1913] text-[#FCFF52] font-semibold',
        accentEmerald: 'text-[#0F8A4D]',
        accentGold: 'text-[#6A7000]',
      };

  const navItems: Array<{
    id: TabId;
    label: string;
    hint: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: string;
  }> = [
    {
      id: 'payroll',
      label: 'Payroll & FX Desk',
      hint: 'Textile FX · Track 1',
      icon: ArrowRightLeft,
      badge: 'IDRX Live',
    },
    {
      id: 'guardrails',
      label: 'Altana Guardrails',
      hint: 'KeyStore · Track 4',
      icon: ShieldCheck,
      badge: '1-Tx Kill',
    },
    {
      id: 'ledger',
      label: 'Onchain Audit Ledger',
      hint: 'ERC-8021 Calldata',
      icon: FileCheck2,
      badge: `${proofs.transactions.length} txs`,
    },
    {
      id: 'api',
      label: 'ERC-8004 & x402 API',
      hint: 'agent.json + HTTP 402',
      icon: Terminal,
      badge: `#${proofs.erc8004.agentId || '10213'}`,
    },
  ];

  return (
    <div className={`min-h-screen transition-colors ${t.pageBg}`}>
      <div className="mx-auto grid min-h-screen max-w-[1600px] lg:grid-cols-[276px_minmax(0,1fr)]">
        {/* Left Deep Celo Forest Command Rail */}
        <aside className="flex flex-col justify-between border-b border-emerald-950/60 bg-[#0B1913] p-5 text-slate-100 lg:border-b-0 lg:border-r lg:border-emerald-950">
          <div className="space-y-6">
            {/* Brand */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <Image
                  src="/logo.png"
                  alt="TreasuryGuard"
                  width={40}
                  height={40}
                  className="h-10 w-10 rounded-xl border border-[#35D07F]/40 bg-[#11261D] object-cover"
                />
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-base font-bold tracking-tight text-white">
                      TreasuryGuard
                    </span>
                    <span className="rounded bg-[#FCFF52]/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#FCFF52]">
                      v3.0
                    </span>
                  </div>
                  <div className="text-[11px] text-emerald-300/80">
                    Celo Mainnet · Chain 42220
                  </div>
                </div>
              </div>
            </div>

            {/* Navigation */}
            <nav className="space-y-1.5" aria-label="Workspace navigation">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      if (item.id === 'api' && !agentCardData) {
                        fetchAgentDiscoveryCard();
                      }
                    }}
                    className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left transition ${
                      active
                        ? 'bg-[#143024] text-white ring-1 ring-[#35D07F]/50 shadow-sm'
                        : 'text-slate-300 hover:bg-[#11241C] hover:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          active ? 'text-[#FCFF52]' : 'text-emerald-400/70'
                        }`}
                      />
                      <div>
                        <div className="text-xs font-semibold">{item.label}</div>
                        <div className="text-[10px] text-slate-400">{item.hint}</div>
                      </div>
                    </div>
                    {item.badge && (
                      <span
                        className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] ${
                          active
                            ? 'bg-[#FCFF52] text-[#0B1913] font-bold'
                            : 'bg-emerald-950 text-emerald-300'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Named User Case Card */}
            <div className="rounded-2xl border border-emerald-900/70 bg-[#0F231B] p-4">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#35D07F]">
                <BadgeCheck className="h-3.5 w-3.5" />
                Named User · PixelCraft Studio
              </div>
              <div className="mt-1.5 text-sm font-semibold text-white">
                {NAMED_USER_CASE.userName}
              </div>
              <div className="text-[11px] text-slate-400">
                Ops Lead · Ho Chi Minh City
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-slate-300">
                Automates contractor payouts in IDRX, cNGN, wBRL &amp; wARS under onchain
                KeyStore spend caps.
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2 border-t border-emerald-900/60 pt-2.5 text-[11px]">
                <div>
                  <div className="text-slate-400">Time Saved</div>
                  <div className="font-mono font-semibold text-[#FCFF52]">4.5 hrs/wk</div>
                </div>
                <div>
                  <div className="text-slate-400">FX Fee Drop</div>
                  <div className="font-mono font-semibold text-[#35D07F]">2 bps vs 3.8%</div>
                </div>
              </div>
            </div>
          </div>

          {/* Sidebar Footer Proof Links */}
          <div className="mt-6 space-y-2 border-t border-emerald-900/60 pt-4 text-xs">
            <a
              href="/proof"
              className="flex items-center justify-between rounded-lg bg-[#FCFF52] px-3 py-2 font-semibold text-[#0B1913] transition hover:bg-[#F3F64A]"
            >
              <span>Judge Proof Sheet (/proof)</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <a
              href="https://www.karmahq.org/project/treasuryguard-celo"
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between rounded-lg bg-[#0F231B] px-3 py-2 text-slate-300 transition hover:bg-[#143024] hover:text-white"
            >
              <span>KarmaGAP Profile</span>
              <ExternalLink className="h-3.5 w-3.5 text-emerald-400" />
            </a>
            <a
              href={proofs.erc8004.scanUrl || 'https://8004scan.io/agents/celo/10213'}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between rounded-lg bg-[#0F231B] px-3 py-2 text-emerald-200 transition hover:bg-[#143024]"
            >
              <span className="font-medium">ERC-8004 Identity #{proofs.erc8004.agentId}</span>
              <ExternalLink className="h-3.5 w-3.5 text-[#FCFF52]" />
            </a>
            <a
              href={telemetry.altanaWallet.altanaExplorerUrl}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between rounded-lg bg-[#0F231B] px-3 py-2 text-slate-300 transition hover:bg-[#143024] hover:text-white"
            >
              <span>Altana Smart Wallet</span>
              <ExternalLink className="h-3.5 w-3.5 text-emerald-400" />
            </a>
            <a
              href="https://github.com/TranDuy-eth/treasuryguard-celo"
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between rounded-lg bg-[#0F231B] px-3 py-2 text-slate-300 transition hover:bg-[#143024] hover:text-white"
            >
              <span>GitHub Repository</span>
              <ExternalLink className="h-3.5 w-3.5 text-emerald-400" />
            </a>
          </div>
        </aside>

        {/* Main Workspace Column */}
        <div className="flex min-w-0 flex-col">
          {/* Top Telemetry Bar */}
          <header
            className={`sticky top-0 z-20 border-b px-5 py-3.5 backdrop-blur-md ${t.headerBg}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#35D07F]/40 bg-[#35D07F]/10 px-2.5 py-1 font-mono font-semibold text-[#0F8A4D] dark:text-[#35D07F]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#35D07F]" />
                  Block #{telemetry.blockNumber.toLocaleString()}
                </span>
                <span className={`rounded-lg border px-2.5 py-1 font-mono ${t.subCard}`}>
                  CELO ${telemetry.celoUsdPrice.toFixed(4)}
                </span>
                <button
                  type="button"
                  onClick={() => copyText('loopsTag', telemetry.attribution.loopsCode)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono ${t.subCard}`}
                  title="Copy Loops ERC-8021 Attribution Code"
                >
                  <span className={t.textMuted}>ERC-8021:</span>
                  <strong className={t.accentEmerald}>{telemetry.attribution.loopsCode}</strong>
                  <Copy className="h-3 w-3 opacity-70" />
                  {copiedId === 'loopsTag' && (
                    <span className="text-[10px] text-[#0F8A4D]">Copied</span>
                  )}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDarkMode((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${t.pillIdle}`}
                  title="Toggle Light/Dark Workbench"
                >
                  {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                  {darkMode ? 'Light' : 'Dark'}
                </button>
                <button
                  type="button"
                  onClick={refreshTelemetry}
                  disabled={refreshingState}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition disabled:opacity-50 ${t.pillIdle}`}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${refreshingState ? 'animate-spin' : ''}`} />
                  Sync Celo RPC
                </button>
                <button
                  type="button"
                  onClick={connectCeloWallet}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B1913] px-3.5 py-1.5 text-xs font-semibold text-[#FCFF52] transition hover:bg-[#143024]"
                >
                  <Wallet className="h-3.5 w-3.5" />
                  {connectedAccount
                    ? `Wallet ${shortAddr(connectedAccount)}`
                    : 'Connect Celo Wallet'}
                </button>
              </div>
            </div>
          </header>

          <main className="flex-1 space-y-5 p-5 lg:p-6">
            {/* Top 4 Executive KPI Cards */}
            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <div className={`rounded-2xl border p-4 ${t.card}`}>
                <div className="flex items-center justify-between">
                  <span className={`text-[11px] font-semibold uppercase tracking-wider ${t.textMuted}`}>
                    Track 1 · Settled FX Corridor
                  </span>
                  <span className="rounded-full bg-[#35D07F]/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#0F8A4D]">
                    Verified
                  </span>
                </div>
                <div className={`mt-2 font-mono text-xl font-bold tabular-nums ${t.textMain}`}>
                  {proofs.textileCorridorSwap?.buyAmountLocal || '19,392.09 IDRX'}
                </div>
                <div className={`mt-1 flex items-center justify-between text-xs ${t.textMuted}`}>
                  <span>{proofs.textileCorridorSwap?.sellAmountUsdt || '1.05 USD₮'} via Textile RFQ</span>
                  {proofs.textileCorridorSwap && (
                    <a
                      href={`https://celoscan.io/tx/${proofs.textileCorridorSwap.payoutTxHash}`}
                      target="_blank"
                      rel="noreferrer"
                      className={`inline-flex items-center gap-1 font-mono font-medium hover:underline ${t.accentEmerald}`}
                    >
                      {shortAddr(proofs.textileCorridorSwap.recipientAddress || '')}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>

              <div className={`rounded-2xl border p-4 ${t.card}`}>
                <div className="flex items-center justify-between">
                  <span className={`text-[11px] font-semibold uppercase tracking-wider ${t.textMuted}`}>
                    Track 4 · Altana Smart Wallet
                  </span>
                  <span className="rounded-full bg-emerald-950 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#FCFF52]">
                    {telemetry.altanaWallet.delegatedSmartCodePresent ? 'EIP-7702' : 'Active'}
                  </span>
                </div>
                <div className={`mt-2 font-mono text-xl font-bold tabular-nums ${t.textMain}`}>
                  {proofs.guardrailRejections.length}/3 Guardrails
                </div>
                <div className={`mt-1 flex items-center justify-between text-xs ${t.textMuted}`}>
                  <span>1-Tx Kill Switch Verified</span>
                  <a
                    href={telemetry.altanaWallet.celoscanUrl}
                    target="_blank"
                    rel="noreferrer"
                    className={`inline-flex items-center gap-1 font-mono font-medium hover:underline ${t.accentEmerald}`}
                  >
                    {shortAddr(telemetry.altanaWallet.address)}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>

              <div className={`rounded-2xl border p-4 ${t.card}`}>
                <div className="flex items-center justify-between">
                  <span className={`text-[11px] font-semibold uppercase tracking-wider ${t.textMuted}`}>
                    Annualized FX Cost Saved
                  </span>
                  <span className={`font-mono text-[11px] font-semibold ${t.accentEmerald}`}>
                    99.4% cheaper
                  </span>
                </div>
                <div className={`mt-2 font-mono text-xl font-bold tabular-nums ${t.textMain}`}>
                  +${annualizedSavingsUsd.toFixed(2)} USD/yr
                </div>
                <div className={`mt-1 text-xs ${t.textMuted}`}>
                  2 bps Textile FX vs 3.8% wire (${weeklyPayrollTotalUsdt.toFixed(2)}/wk roster)
                </div>
              </div>

              <div className={`rounded-2xl border p-4 ${t.card}`}>
                <div className="flex items-center justify-between">
                  <span className={`text-[11px] font-semibold uppercase tracking-wider ${t.textMuted}`}>
                    Mainnet Proofs &amp; Identity
                  </span>
                  <span className={`font-mono text-[11px] font-semibold ${t.accentEmerald}`}>
                    Agent #{proofs.erc8004.agentId}
                  </span>
                </div>
                <div className={`mt-2 font-mono text-xl font-bold tabular-nums ${t.textMain}`}>
                  {proofs.transactions.length} Confirmed Txs
                </div>
                <div className={`mt-1 flex items-center justify-between text-xs ${t.textMuted}`}>
                  <span>ERC-8021 {telemetry.attribution.loopsCode}</span>
                  <button
                    type="button"
                    onClick={() => setActiveTab('ledger')}
                    className={`font-semibold hover:underline ${t.accentEmerald}`}
                  >
                    Inspect Ledger →
                  </button>
                </div>
              </div>
            </section>

            {/* TAB 1: PAYROLL & FX DESK */}
            {activeTab === 'payroll' && (
              <section className="grid gap-5 xl:grid-cols-12">
                {/* Left 7 Columns: Smart Invoice Parser + Contractor Payroll Roster */}
                <div className="space-y-5 xl:col-span-7">
                  {/* Natural Language Smart Invoice Parser */}
                  <div className={`rounded-2xl border p-5 ${t.card}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className={`inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider ${t.accentEmerald}`}>
                          <Sparkles className="h-3.5 w-3.5" />
                          Agentic Treasury Copilot
                        </div>
                        <h2 className={`mt-0.5 text-base font-bold ${t.textMain}`}>
                          Natural-Language Contractor Invoice Router
                        </h2>
                      </div>
                      <span className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] ${t.subCard}`}>
                        Pre-checks KeyStore Caps + External Rule
                      </span>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-2">
                      <input
                        type="text"
                        value={invoicePrompt}
                        onChange={(e) => setInvoicePrompt(e.target.value)}
                        placeholder="e.g. Pay 80 USDT to Camila in wBRL for Brazil 3D shader sprint"
                        className={`min-w-[240px] flex-1 rounded-xl border px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#35D07F]/40 ${t.input}`}
                      />
                      <button
                        type="button"
                        onClick={() => runInvoiceParser()}
                        disabled={parsingInvoice}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B1913] px-4 py-2.5 text-xs font-semibold text-[#FCFF52] transition hover:bg-[#143024] disabled:opacity-50"
                      >
                        <Send className="h-3.5 w-3.5" />
                        {parsingInvoice ? 'Parsing...' : 'Parse & Policy Check'}
                      </button>
                    </div>

                    <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px]">
                      {[
                        'Pay 25 USDT to Camila in wBRL for 3D shaders',
                        'Pay 15 USDT to Adi in IDRX for character keyframes',
                        'Send 200 USDT to Mateo in wARS for audio mastering',
                      ].map((sample) => (
                        <button
                          key={sample}
                          type="button"
                          onClick={() => runInvoiceParser(sample)}
                          className={`rounded-lg border px-2.5 py-1 transition ${t.pillIdle}`}
                        >
                          {sample}
                        </button>
                      ))}
                    </div>

                    {parseNotice && (
                      <div
                        className={`mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-xs ${
                          parseNotice.verdict.allowed
                            ? 'border-[#35D07F]/50 bg-[#35D07F]/10'
                            : 'border-rose-500/40 bg-rose-500/10'
                        }`}
                      >
                        <div>
                          <span className="font-semibold">
                            {parseNotice.verdict.allowed ? 'AUTHORIZED:' : `BLOCKED (${parseNotice.verdict.code}):`}
                          </span>{' '}
                          <span className={t.textBody}>
                            Staged for {parseNotice.contractorName} ({parseNotice.memo}) —{' '}
                            {parseNotice.verdict.reason}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] font-semibold">
                          {parseNotice.verdict.rule}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Studio Contractor Payroll Table */}
                  <div className={`overflow-hidden rounded-2xl border ${t.card}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
                      <div>
                        <h3 className={`text-base font-bold ${t.textMain}`}>
                          PixelCraft Studio Global Contractor Payroll
                        </h3>
                        <p className={`text-xs ${t.textMuted}`}>
                          Click any invoice row to stage live Textile FX conversion &amp; local stablecoin settlement
                        </p>
                      </div>
                      <span className={`font-mono text-xs font-semibold ${t.accentEmerald}`}>
                        5 Contractors · 5 Corridors
                      </span>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className={`border-y ${t.tableHead}`}>
                            <th className="px-4 py-2.5 font-semibold">Contractor</th>
                            <th className="px-4 py-2.5 font-semibold">Corridor</th>
                            <th className="px-4 py-2.5 text-right font-semibold">Amount</th>
                            <th className="px-4 py-2.5 font-semibold">Recipient</th>
                            <th className="px-4 py-2.5 font-semibold">Settlement</th>
                            <th className="px-4 py-2.5 text-right font-semibold">Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {STUDIO_CONTRACTORS.map((inv) => {
                            const isSelected = selectedInvoiceId === inv.id;
                            return (
                              <tr
                                key={inv.id}
                                className={`border-b transition ${t.tableRow} ${
                                  isSelected ? 'bg-[#35D07F]/5' : ''
                                }`}
                              >
                                <td className="px-4 py-3">
                                  <div className={`font-semibold ${t.textMain}`}>
                                    {inv.contractorName}
                                  </div>
                                  <div className={`text-[11px] ${t.textMuted}`}>
                                    {inv.role} · {inv.city}
                                  </div>
                                </td>
                                <td className="px-4 py-3">
                                  <span className="rounded-md bg-[#0B1913] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#FCFF52]">
                                    {inv.corridor}
                                  </span>
                                </td>
                                <td className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${t.textMain}`}>
                                  ${inv.amountUsdt.toFixed(2)}
                                </td>
                                <td className={`px-4 py-3 font-mono text-[11px] ${t.textMuted}`}>
                                  {shortAddr(inv.walletAddress)}
                                </td>
                                <td className="px-4 py-3">
                                  {inv.status === 'SETTLED_ONCHAIN' ? (
                                    <div className="space-y-0.5">
                                      <span className="inline-flex items-center gap-1 font-semibold text-[#0F8A4D]">
                                        <CheckCircle2 className="h-3.5 w-3.5" />
                                        {inv.settledLocalDisplay}
                                      </span>
                                      <div className="flex items-center gap-2 text-[10px]">
                                        <a
                                          href={`https://celoscan.io/tx/${inv.swapTxHash}`}
                                          target="_blank"
                                          rel="noreferrer"
                                          className="font-mono text-[#0F8A4D] hover:underline"
                                        >
                                          Swap Tx
                                        </a>
                                        <a
                                          href={`https://celoscan.io/tx/${inv.payoutTxHash}`}
                                          target="_blank"
                                          rel="noreferrer"
                                          className="font-mono text-[#0F8A4D] hover:underline"
                                        >
                                          Payout Tx
                                        </a>
                                      </div>
                                    </div>
                                  ) : (
                                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${t.subCard}`}>
                                      Ready for RFQ
                                    </span>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-right">
                                  {inv.status === 'SETTLED_ONCHAIN' && inv.swapTxHash ? (
                                    <div className="inline-flex gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => openVerifierWithTx(inv.swapTxHash!)}
                                        className="rounded-lg border border-[#35D07F]/50 bg-[#35D07F]/15 px-2.5 py-1 text-[11px] font-semibold text-[#0F8A4D] hover:bg-[#35D07F]/25"
                                      >
                                        Verify Tag
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => stageContractorInvoice(inv)}
                                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium ${t.pillIdle}`}
                                      >
                                        Stage
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => stageContractorInvoice(inv)}
                                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                                        isSelected ? t.pillActive : t.pillIdle
                                      }`}
                                    >
                                      {isSelected ? 'Staged' : 'Stage FX'}
                                    </button>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>

                {/* Right 5 Columns: Live Textile FX v2 Execution Ticket & Proof Card */}
                <div className="space-y-5 xl:col-span-5">
                  <div className={`rounded-2xl border p-5 ${t.card}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className={`inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider ${t.accentEmerald}`}>
                          <ArrowRightLeft className="h-3.5 w-3.5" />
                          Live Textile FX v2 RFQ Desk
                        </div>
                        <h3 className={`mt-0.5 text-base font-bold ${t.textMain}`}>
                          Non-Custodial Conversion &amp; Payout Ticket
                        </h3>
                      </div>
                      <span className={`rounded-lg border px-2 py-1 font-mono text-[10px] ${t.subCard}`}>
                        Reactor {shortAddr(CONTRACTS.TEXTILE_LIMIT_ORDER_REACTOR)}
                      </span>
                    </div>

                    {/* Corridor Pills */}
                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {corridors.map((c) => (
                        <button
                          key={c.symbol}
                          type="button"
                          onClick={() => updateCorridorAmount(amountInput, c.symbol)}
                          className={`rounded-lg border px-3 py-1.5 text-xs transition ${
                            c.symbol === activeCorridor?.symbol ? t.pillActive : t.pillIdle
                          }`}
                        >
                          {c.symbol}
                        </button>
                      ))}
                    </div>

                    {/* Amount & External Recipient Inputs */}
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className={`mb-1 block text-[11px] font-medium ${t.textMuted}`}>
                          Treasury Spend (USD₮)
                        </label>
                        <input
                          type="number"
                          min="1"
                          step="0.5"
                          value={amountInput}
                          onChange={(e) => updateCorridorAmount(e.target.value)}
                          className={`w-full rounded-xl border px-3 py-2 font-mono text-sm tabular-nums outline-none ${t.input}`}
                        />
                      </div>
                      <div>
                        <label className={`mb-1 block text-[11px] font-medium ${t.textMuted}`}>
                          External Contractor Wallet
                        </label>
                        <input
                          type="text"
                          value={recipientInput}
                          onChange={(e) => setRecipientInput(e.target.value)}
                          className={`w-full rounded-xl border px-3 py-2 font-mono text-xs outline-none ${t.input}`}
                        />
                      </div>
                    </div>

                    {/* Live Quote Telemetry Grid */}
                    {activeCorridor && (
                      <div className="mt-4 space-y-3">
                        <div className="grid grid-cols-2 gap-2.5">
                          <div className={`rounded-xl border p-3 ${t.subCard}`}>
                            <div className={`text-[10px] uppercase ${t.textMuted}`}>
                              Maker Rate ({activeCorridor.tickerId})
                            </div>
                            <div className={`mt-1 font-mono text-sm font-bold tabular-nums ${t.textMain}`}>
                              {corridorLoading
                                ? 'Quoting...'
                                : activeCorridor.liveRate > 0
                                ? `${activeCorridor.liveRate.toLocaleString()} ${activeCorridor.currency}`
                                : 'RFQ Quote Only'}
                            </div>
                            <div className={`mt-0.5 text-[10px] ${t.accentEmerald}`}>
                              {activeCorridor.rfqPreviewAvailableUsdt !== null
                                ? `RFQ Depth: $${activeCorridor.rfqPreviewAvailableUsdt.toLocaleString()}`
                                : `24h Vol: $${activeCorridor.volume24hUsd.toLocaleString()}`}
                            </div>
                          </div>

                          <div className={`rounded-xl border p-3 ${t.subCard}`}>
                            <div className={`text-[10px] uppercase ${t.textMuted}`}>
                              Contractor Receives ({activeCorridor.symbol})
                            </div>
                            <div className={`mt-1 font-mono text-sm font-bold tabular-nums ${t.accentEmerald}`}>
                              {activeCorridor.estimatedReceiveLocal > 0
                                ? `${activeCorridor.estimatedReceiveLocal.toLocaleString()} ${activeCorridor.symbol}`
                                : 'Awaiting Depth'}
                            </div>
                            <div className={`mt-0.5 text-[10px] ${t.textMuted}`}>
                              2 bps Fee: ${activeCorridor.takerFeeUsdt} · Saves +${activeCorridor.estimatedSavingsUsdt}
                            </div>
                          </div>
                        </div>

                        {/* Pre-flight KeyStore & Track 1 Check */}
                        <div
                          className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${
                            deskGuardrail.allowed
                              ? 'border-[#35D07F]/40 bg-[#35D07F]/10'
                              : 'border-rose-500/40 bg-rose-500/10'
                          }`}
                        >
                          <span className="font-medium">
                            {deskGuardrail.allowed
                              ? `Policy OK: External wallet & under $${simDailyCap}/day cap`
                              : deskGuardrail.reason}
                          </span>
                          <span className="font-mono text-[10px] font-bold">
                            {deskGuardrail.code}
                          </span>
                        </div>

                        {/* Non-Custodial Wallet Execution CTA + Local Cash-Out */}
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={executeWalletCorridorSwap}
                            disabled={walletBusy || !deskGuardrail.allowed}
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0B1913] px-4 py-2.5 text-xs font-semibold text-[#FCFF52] transition hover:bg-[#143024] disabled:opacity-50"
                          >
                            <Zap className="h-3.5 w-3.5" />
                            {walletBusy
                              ? 'Executing on Celo...'
                              : connectedAccount
                              ? `Swap ${amountInput} USD₮ → ${activeCorridor.symbol}`
                              : 'Sign & Swap via Connected Wallet'}
                          </button>

                          <a
                            href={offRamp.url}
                            target="_blank"
                            rel="noreferrer"
                            className={`inline-flex items-center gap-1 rounded-xl border px-3 py-2.5 text-xs font-semibold ${t.pillIdle}`}
                          >
                            {offRamp.label}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>

                        {walletStatus && (
                          <div className="rounded-xl border border-[#35D07F]/40 bg-[#35D07F]/10 p-2.5 text-xs text-[#0F8A4D]">
                            {walletStatus}{' '}
                            {walletSwapHash && (
                              <a
                                href={`https://celoscan.io/tx/${walletSwapHash}`}
                                target="_blank"
                                rel="noreferrer"
                                className="font-mono font-bold underline"
                              >
                                View on Celoscan
                              </a>
                            )}
                          </div>
                        )}

                        {walletError && (
                          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-800 dark:text-amber-300">
                            {walletError}
                          </div>
                        )}

                        {/* Verified Onchain Track 1 Proof Box */}
                        {proofs.textileCorridorSwap && (
                          <div className="rounded-xl border border-[#35D07F]/45 bg-[#35D07F]/10 p-3.5 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 font-bold text-[#0F8A4D] dark:text-[#35D07F]">
                                <CheckCircle2 className="h-4 w-4" />
                                Verified Mainnet Corridor Settlement
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  openVerifierWithTx(proofs.textileCorridorSwap!.swapTxHash)
                                }
                                className="rounded-md bg-[#0B1913] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#FCFF52]"
                              >
                                Verify Hex
                              </button>
                            </div>
                            <div className={`mt-2 space-y-1 font-mono text-[11px] ${t.textBody}`}>
                              <div>
                                {proofs.textileCorridorSwap.corridor}:{' '}
                                <strong>{proofs.textileCorridorSwap.sellAmountUsdt}</strong> →{' '}
                                <strong>{proofs.textileCorridorSwap.buyAmountLocal}</strong>
                              </div>
                              <div className="flex flex-wrap items-center gap-3">
                                <a
                                  href={`https://celoscan.io/tx/${proofs.textileCorridorSwap.swapTxHash}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className={`inline-flex items-center gap-1 hover:underline ${t.accentEmerald}`}
                                >
                                  Swap #{proofs.textileCorridorSwap.swapBlockNumber}{' '}
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                                <a
                                  href={`https://celoscan.io/tx/${proofs.textileCorridorSwap.payoutTxHash}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className={`inline-flex items-center gap-1 hover:underline ${t.accentEmerald}`}
                                >
                                  Payout #{proofs.textileCorridorSwap.payoutBlockNumber}{' '}
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </section>
            )}

            {/* TAB 2: ALTANA GUARDRAILS */}
            {activeTab === 'guardrails' && (
              <section className="space-y-5">
                <div className="grid gap-5 xl:grid-cols-12">
                  {/* Interactive KeyStore Policy Simulator */}
                  <div className={`rounded-2xl border p-5 xl:col-span-7 ${t.card}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className={`inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider ${t.accentEmerald}`}>
                          <Lock className="h-3.5 w-3.5" />
                          Altana KeyStore Session Policy Engine
                        </div>
                        <h2 className={`mt-0.5 text-base font-bold ${t.textMain}`}>
                          Interactive Onchain Boundary &amp; Kill-Switch Simulator
                        </h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSimRevoked((v) => !v)}
                        className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                          simRevoked
                            ? 'bg-rose-600 text-white'
                            : 'border border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-300'
                        }`}
                      >
                        {simRevoked ? 'Session REVOKED (Click to Reset)' : 'Simulate 1-Tx RevokeSession'}
                      </button>
                    </div>

                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      <div className={`rounded-xl border p-3.5 ${t.subCard}`}>
                        <div className="flex justify-between text-xs">
                          <span className={t.textMuted}>Daily USD₮ Cap</span>
                          <span className={`font-mono font-bold ${t.textMain}`}>${simDailyCap.toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          min="10"
                          max="500"
                          step="10"
                          value={simDailyCap}
                          onChange={(e) => setSimDailyCap(Number(e.target.value))}
                          className="mt-2 w-full accent-[#35D07F]"
                        />
                        <div className="mt-3 flex justify-between text-xs">
                          <span className={t.textMuted}>Already Spent Today</span>
                          <span className={`font-mono font-bold ${t.textMain}`}>${simSpentToday.toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          min="0"
                          max="200"
                          step="5"
                          value={simSpentToday}
                          onChange={(e) => setSimSpentToday(Number(e.target.value))}
                          className="mt-2 w-full accent-[#35D07F]"
                        />
                      </div>

                      <div className={`rounded-xl border p-3.5 space-y-2.5 ${t.subCard}`}>
                        <div>
                          <label className={`mb-1 block text-[11px] font-medium ${t.textMuted}`}>
                            Attempted Payout Size (USD₮)
                          </label>
                          <input
                            type="number"
                            min="0.5"
                            step="5"
                            value={simAmount}
                            onChange={(e) => setSimAmount(Number(e.target.value) || 0)}
                            className={`w-full rounded-lg border px-2.5 py-1.5 font-mono text-xs ${t.input}`}
                          />
                        </div>
                        <div>
                          <label className={`mb-1 block text-[11px] font-medium ${t.textMuted}`}>
                            Target Smart Contract Call
                          </label>
                          <select
                            value={simTarget}
                            onChange={(e) => setSimTarget(e.target.value)}
                            className={`w-full rounded-lg border px-2.5 py-1.5 text-xs ${t.input}`}
                          >
                            <option value={CONTRACTS.TEXTILE_LIMIT_ORDER_REACTOR}>
                              Textile LimitOrderReactor (Allowlisted)
                            </option>
                            <option value={TOKENS.USDT.address}>Celo USD₮ (Allowlisted)</option>
                            <option value={TOKENS.USDC.address}>
                              Celo USDC (NOT Allowlisted — Test Reject)
                            </option>
                          </select>
                        </div>
                        <div>
                          <label className={`mb-1 block text-[11px] font-medium ${t.textMuted}`}>
                            Recipient Classification
                          </label>
                          <select
                            value={simRecipient}
                            onChange={(e) => setSimRecipient(e.target.value)}
                            className={`w-full rounded-lg border px-2.5 py-1.5 text-xs ${t.input}`}
                          >
                            <option value={STUDIO_CONTRACTORS[0].walletAddress}>
                              External Contractor (0x582f...2669)
                            </option>
                            <option value={telemetry.payoutWallet.address}>
                              Internal Team Wallet (Test Anti-Self-Trade Block)
                            </option>
                          </select>
                        </div>
                      </div>
                    </div>

                    {/* Live Guardrail Verdict Output */}
                    <div
                      className={`mt-4 rounded-xl border p-4 text-xs ${
                        liveGuardrailVerdict.allowed
                          ? 'border-[#35D07F]/50 bg-[#35D07F]/10'
                          : 'border-rose-500/50 bg-rose-500/10'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold">
                          {liveGuardrailVerdict.allowed
                            ? 'EXECUTION PERMITTED BY KEYSTORE POLICY'
                            : 'ONCHAIN EXECUTION REVERTED BY GUARDRAIL'}
                        </span>
                        <span className="rounded bg-[#0B1913] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#FCFF52]">
                          {liveGuardrailVerdict.code}
                        </span>
                      </div>
                      <p className={`mt-1.5 ${t.textBody}`}>{liveGuardrailVerdict.reason}</p>
                    </div>
                  </div>

                  {/* Live SDK Configuration Snippet */}
                  <div className={`rounded-2xl border p-5 xl:col-span-5 ${t.card}`}>
                    <div className="flex items-center justify-between">
                      <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider ${t.accentEmerald}`}>
                        <Code2 className="h-3.5 w-3.5" />
                        Generated @altananetwork/sdk Call
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">Celo 42220</span>
                    </div>
                    <pre className="mt-3 overflow-x-auto rounded-xl bg-[#0B1913] p-4 font-mono text-[11px] leading-relaxed text-emerald-200">
{`const session = await client.grantSession({
  wallet,
  signer,
  permissions: {
    calls: [
      { to: '${TOKENS.USDT.address}' }, // USD₮
      { to: '${CONTRACTS.TEXTILE_LIMIT_ORDER_REACTOR}' }, // Textile Reactor
    ],
    spend: [
      {
        limit: ${BigInt(Math.round(simDailyCap * 1_000_000)).toString()}n, // $${simDailyCap.toFixed(2)} USD₮/day
        period: 'day',
        token: '${TOKENS.USDT.address}',
      },
    ],
  },
  expiry: Math.floor(Date.now() / 1000) + 86400,
});`}
                    </pre>
                    <div className={`mt-3 rounded-xl border p-3 text-xs ${t.subCard}`}>
                      <div className={`font-semibold ${t.textMain}`}>
                        KeyStore Registration State on Celo Mainnet
                      </div>
                      <div className={`mt-1 flex justify-between ${t.textMuted}`}>
                        <span>Active Keys Recorded:</span>
                        <span className="font-mono font-semibold">{telemetry.altanaWallet.keystoreKeysCount}</span>
                      </div>
                      <div className={`mt-1 flex justify-between ${t.textMuted}`}>
                        <span>Mainnet Session Grant Tx:</span>
                        <a
                          href="https://celoscan.io/tx/0x43c3c3262fe9d27912efc65ee1a696403279d45bd0018312c2c4774d24fd3d55"
                          target="_blank"
                          rel="noreferrer"
                          className={`font-mono hover:underline ${t.accentEmerald}`}
                        >
                          0x43c3...3d55
                        </a>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Archived Real Mainnet Guardrail Revert Proofs */}
                <div className={`rounded-2xl border p-5 ${t.card}`}>
                  <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-rose-500">
                    <ShieldAlert className="h-4 w-4" />
                    3 Real Celo Mainnet KeyStore Rejection Proofs (`data/mainnet-proofs.json`)
                  </div>
                  <div className="mt-3 grid gap-3 md:grid-cols-3">
                    {proofs.guardrailRejections.map((g) => (
                      <div
                        key={g.rule}
                        className="rounded-xl border border-rose-500/35 bg-rose-500/5 p-3.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className={`font-bold ${t.textMain}`}>{g.rule}</span>
                          <span className="rounded bg-rose-600/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-600 dark:text-rose-300">
                            {g.errorCode}
                          </span>
                        </div>
                        <div className={`mt-1.5 text-[11px] ${t.textBody}`}>{g.attemptedAction}</div>
                        <div className="mt-2 break-all rounded-lg bg-[#0B1913] p-2 font-mono text-[10px] text-rose-200">
                          {g.reason}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            )}

            {/* TAB 3: ONCHAIN AUDIT LEDGER & ERC-8021 INSPECTOR */}
            {activeTab === 'ledger' && (
              <section className="space-y-5">
                {/* Live Byte-Level Calldata Verifier */}
                <div className={`rounded-2xl border p-5 ${t.card}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className={`inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider ${t.accentEmerald}`}>
                        <Search className="h-3.5 w-3.5" />
                        Live Celo Mainnet ERC-8021 Calldata Inspector
                      </div>
                      <h2 className={`mt-0.5 text-base font-bold ${t.textMain}`}>
                        Verify Attribution Suffixes Directly on `forno.celo.org`
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => runTxVerification({ sampleLatest: true })}
                      disabled={verifyingTx}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium ${t.pillIdle}`}
                    >
                      <Activity className="h-3.5 w-3.5" />
                      Sample Latest Celo Block Tx
                    </button>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={txInput}
                      onChange={(e) => setTxInput(e.target.value)}
                      placeholder="Paste any 0x... Celo Mainnet tx hash"
                      className={`min-w-[260px] flex-1 rounded-xl border px-3.5 py-2 font-mono text-xs outline-none ${t.input}`}
                    />
                    <button
                      type="button"
                      onClick={() => runTxVerification({ hash: txInput })}
                      disabled={verifyingTx || !txInput.trim()}
                      className="rounded-xl bg-[#0B1913] px-4 py-2 text-xs font-semibold text-[#FCFF52] transition hover:bg-[#143024] disabled:opacity-50"
                    >
                      {verifyingTx ? 'Inspecting RPC...' : 'Decode Calldata'}
                    </button>
                  </div>

                  {verifyError && (
                    <div className="mt-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-600">
                      {verifyError}
                    </div>
                  )}

                  {verifyResult && (
                    <div className="mt-3 rounded-xl bg-[#0B1913] p-4 text-xs text-slate-200 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-[#35D07F]">
                          Block #{verifyResult.blockNumber ?? 'pending'} · Status: {verifyResult.receiptStatus} ·{' '}
                          {verifyResult.inputLengthBytes} bytes
                        </span>
                        <a
                          href={verifyResult.celoscanUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-[#FCFF52] hover:underline"
                        >
                          Celoscan <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                      <div className="text-slate-300">
                        From <code>{verifyResult.from}</code> →{' '}
                        <code>{verifyResult.to ?? 'contract creation'}</code>
                      </div>
                      {verifyResult.tailHex && (
                        <div className="break-all rounded-lg border border-emerald-900/70 bg-[#070B0A] p-2 font-mono text-[11px] text-emerald-300">
                          Trailing Calldata Bytes: {verifyResult.tailHex}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-slate-400">Decoded ERC-8021 Tags:</span>
                        {verifyResult.attribution.decodedCodes.length > 0 ? (
                          verifyResult.attribution.decodedCodes.map((code) => (
                            <span
                              key={code}
                              className="rounded bg-[#FCFF52] px-2 py-0.5 font-mono text-[11px] font-bold text-[#0B1913]"
                            >
                              {code}
                            </span>
                          ))
                        ) : (
                          <span className="text-slate-400">No ERC-8021 suffix on this tx</span>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* 11-Transaction Verified Proof Table */}
                <div className={`overflow-hidden rounded-2xl border ${t.card}`}>
                  <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: 'all', label: `All Proofs (${proofs.transactions.length})` },
                          { id: 'loops', label: 'Loops Tagged' },
                          { id: 'textile', label: 'Textile FX Corridors' },
                          { id: 'altana', label: 'Altana KeyStore' },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setLedgerFilter(f.id)}
                          className={`rounded-lg border px-3 py-1.5 text-xs ${
                            ledgerFilter === f.id ? t.pillActive : t.pillIdle
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={exportLedgerCsv}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-semibold ${t.pillIdle}`}
                    >
                      <Download className="h-3.5 w-3.5" />
                      Export CSV Audit
                    </button>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className={`border-y ${t.tableHead}`}>
                          <th className="px-4 py-2.5 font-semibold">Lifecycle Step</th>
                          <th className="px-4 py-2.5 font-semibold">Block</th>
                          <th className="px-4 py-2.5 font-semibold">ERC-8021 Codes</th>
                          <th className="px-4 py-2.5 font-semibold">Tx Hash</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Inspect</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredTxs.map((tx) => (
                          <tr key={tx.hash} className={`border-b ${t.tableRow}`}>
                            <td className={`px-4 py-3 font-medium ${t.textMain}`}>{tx.label}</td>
                            <td className={`px-4 py-3 font-mono tabular-nums ${t.textMuted}`}>
                              #{tx.blockNumber.toLocaleString()}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-wrap gap-1">
                                {tx.attributionCodes.map((c) => (
                                  <span
                                    key={c}
                                    className="rounded bg-[#35D07F]/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#0F8A4D] dark:text-[#35D07F]"
                                  >
                                    {c}
                                  </span>
                                ))}
                              </div>
                            </td>
                            <td className="px-4 py-3 font-mono text-[11px]">
                              <a
                                href={tx.celoscanUrl}
                                target="_blank"
                                rel="noreferrer"
                                className={`inline-flex items-center gap-1 hover:underline ${t.accentEmerald}`}
                              >
                                {shortAddr(tx.hash)} <ExternalLink className="h-3 w-3" />
                              </a>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => runTxVerification({ hash: tx.hash })}
                                className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] ${t.pillIdle}`}
                              >
                                Inspect Hex
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>
            )}

            {/* TAB 4: ERC-8004 DISCOVERY & MULTI-CURRENCY x402 API */}
            {activeTab === 'api' && (
              <section className="grid gap-5 xl:grid-cols-12">
                {/* ERC-8004 /.well-known/agent.json Discovery Card */}
                <div className={`rounded-2xl border p-5 xl:col-span-6 ${t.card}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className={`inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider ${t.accentEmerald}`}>
                        <KeyRound className="h-3.5 w-3.5" />
                        ERC-8004 Mainnet Discovery Manifest
                      </div>
                      <h2 className={`mt-0.5 text-base font-bold ${t.textMain}`}>
                        /.well-known/agent.json · Agent #{proofs.erc8004.agentId}
                      </h2>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={fetchAgentDiscoveryCard}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${t.pillIdle}`}
                      >
                        {agentCardLoading ? 'Fetching...' : 'Fetch Live Manifest'}
                      </button>
                      <a
                        href="/.well-known/agent.json"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-[#0B1913] px-3 py-1.5 text-xs font-semibold text-[#FCFF52]"
                      >
                        Open JSON <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                  <pre className="mt-3 max-h-[420px] overflow-auto rounded-xl bg-[#0B1913] p-4 font-mono text-[11px] text-emerald-200">
                    {JSON.stringify(
                      agentCardData ?? {
                        schema: 'erc8004-agent-card/v1',
                        name: 'TreasuryGuard',
                        version: '2.0.0',
                        erc8004AgentId: proofs.erc8004.agentId,
                        wallet: telemetry.altanaWallet.address,
                        attributionCode: telemetry.attribution.loopsCode,
                        note: 'Click "Fetch Live Manifest" to inspect the live endpoint payload.',
                      },
                      null,
                      2,
                    )}
                  </pre>
                </div>

                {/* Multi-Currency Celo x402 API Tester */}
                <div className={`rounded-2xl border p-5 xl:col-span-6 ${t.card}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className={`inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider ${t.accentEmerald}`}>
                        <Zap className="h-3.5 w-3.5" />
                        Celo Native Multi-Currency x402
                      </div>
                      <h2 className={`mt-0.5 text-base font-bold ${t.textMain}`}>
                        HTTP 402 Payment-Required Inspector (`api.x402.celo.org`)
                      </h2>
                    </div>
                    <span className="font-mono text-[11px] text-slate-400">eip155:42220</span>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {['ALL', 'USDT', 'wBRL', 'wARS', 'cNGN', 'wMXN', 'wCOP'].map((cur) => (
                      <button
                        key={cur}
                        type="button"
                        onClick={() => testX402Challenge(cur)}
                        disabled={x402Loading}
                        className={`rounded-lg border px-3 py-1.5 font-mono text-xs ${
                          x402Currency === cur ? t.pillActive : t.pillIdle
                        }`}
                      >
                        {cur}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => testX402Challenge()}
                    disabled={x402Loading}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[#0B1913] px-4 py-2 text-xs font-semibold text-[#FCFF52]"
                  >
                    <Globe className="h-3.5 w-3.5" />
                    {x402Loading
                      ? 'Querying /api/x402/vendor-audit...'
                      : `Trigger HTTP 402 Challenge (${x402Currency})`}
                  </button>

                  {x402Result ? (
                    <div className="mt-3 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono font-bold text-amber-600 dark:text-amber-300">
                          HTTP {x402Result.status} Payment Required · {x402Result.currency}
                        </span>
                        <span className="font-mono text-[#0F8A4D]">
                          {x402Result.headerPresent ? 'PAYMENT-REQUIRED Header Set' : ''}
                        </span>
                      </div>
                      <pre className="max-h-72 overflow-auto rounded-xl bg-[#0B1913] p-4 font-mono text-[11px] text-slate-200">
                        {JSON.stringify(x402Result.payload, null, 2)}
                      </pre>
                    </div>
                  ) : (
                    <div className={`mt-3 rounded-xl border p-4 text-xs ${t.subCard}`}>
                      Select any currency pill above (`ALL`, `USDT`, `wBRL`, `wARS`, `cNGN`,
                      `wMXN`, `wCOP`) to inspect live EIP-3009 / Permit2 `PAYMENT-REQUIRED` headers
                      bound to Celo Mainnet (`eip155:42220`).
                    </div>
                  )}
                </div>
              </section>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
