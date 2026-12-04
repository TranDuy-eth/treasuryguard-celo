'use client';

import React, { useState } from 'react';
import type { MainnetProofsData } from '@/lib/celo-verifier';

interface Props {
  proofs: MainnetProofsData;
  blockNumber: number | null;
  celoUsdPrice: number | null;
}

interface TxVerification {
  ok: boolean;
  error?: string;
  verification?: {
    receiptStatus: string;
    blockNumber: number | null;
    attribution: { decodedCodes: string[]; hasLoopsTag: boolean };
  };
}

const KARMA_URL = 'https://www.karmahq.org/project/treasuryguard-celo';

const MCP_PRESETS: Array<{ id: string; label: string; body: Record<string, unknown> }> = [
  {
    id: 'list',
    label: 'tools/list',
    body: { jsonrpc: '2.0', id: 1, method: 'tools/list' },
  },
  {
    id: 'policy-ok',
    label: 'evaluate_spend_policy (25 USD₮, allowed)',
    body: {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'evaluate_spend_policy',
        arguments: {
          amountUsdt: 25,
          dailyCapUsdt: 150,
          recipientAddress: '0x582f911eB9AEdC5D4daC268bDF536e12566C2669',
        },
      },
    },
  },
  {
    id: 'policy-block',
    label: 'evaluate_spend_policy (145 USD₮ over cap, blocked)',
    body: {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'evaluate_spend_policy',
        arguments: {
          amountUsdt: 145,
          dailyCapUsdt: 150,
          spentTodayUsdt: 10,
          recipientAddress: '0x582f911eB9AEdC5D4daC268bDF536e12566C2669',
        },
      },
    },
  },
  {
    id: 'identity',
    label: 'verify_celo_agent_identity (ERC-8004 #10213)',
    body: {
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: {
        name: 'verify_celo_agent_identity',
        arguments: {
          walletAddress: '0x5a2E5132001070A7dBce317b53c82f5a8193207F',
          agentId: '10213',
        },
      },
    },
  },
];

function short(hash: string) {
  return `${hash.slice(0, 10)}…${hash.slice(-8)}`;
}

export default function ProofSheetClient({ proofs, blockNumber, celoUsdPrice }: Props) {
  const [verifications, setVerifications] = useState<Record<string, TxVerification | 'loading'>>({});
  const [mcpOutput, setMcpOutput] = useState<string>('');
  const [mcpLoading, setMcpLoading] = useState<string | null>(null);

  const swap = proofs.textileCorridorSwap;
  const byStep = (step: string) => proofs.transactions.find((t) => t.step === step);
  const grant = byStep('grantSession');
  const revoke = byStep('revokeSession');
  const payout1 = byStep('authorizedPayout1');
  const payout2 = byStep('authorizedPayout2');
  const refund = byStep('corridorSurplusRefund');

  async function verifyTx(hash: string) {
    setVerifications((prev) => ({ ...prev, [hash]: 'loading' }));
    try {
      const res = await fetch('/api/verify-tx', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hash }),
      });
      const data = (await res.json()) as TxVerification;
      setVerifications((prev) => ({ ...prev, [hash]: data }));
    } catch (err) {
      setVerifications((prev) => ({
        ...prev,
        [hash]: { ok: false, error: err instanceof Error ? err.message : 'Request failed' },
      }));
    }
  }

  async function runMcp(preset: (typeof MCP_PRESETS)[number]) {
    setMcpLoading(preset.id);
    try {
      const res = await fetch('/api/mcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(preset.body),
      });
      const data = await res.json();
      setMcpOutput(JSON.stringify(data, null, 2));
    } catch (err) {
      setMcpOutput(`Request failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setMcpLoading(null);
    }
  }

  const card = 'rounded-2xl border border-[#E2E6DC] bg-white p-5 shadow-[0_1px_2px_rgba(15,31,24,0.04)]';
  const mono = 'font-mono text-[11px]';

  return (
    <div className="min-h-screen bg-[#F5F6F2] text-[#0F1F18]">
      <header className="border-b border-[#E2E6DC] bg-white/90 px-6 py-4 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold tracking-tight">TreasuryGuard v3.0 — Judge Proof Sheet</h1>
              <span className="rounded bg-[#0B1913] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#FCFF52]">
                Celo Mainnet · 42220
              </span>
            </div>
            <p className="text-xs text-[#5C6B63]">
              Everything below is checkable on-chain or by calling the live API. No wallet needed.
            </p>
          </div>
          <a
            href="/"
            className="rounded-lg border border-[#D4DBD0] bg-white px-3 py-1.5 text-xs font-semibold hover:border-[#0B1913]/40"
          >
            ← Back to Workbench
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-6 py-6">
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className={card}>
            <div className="text-[11px] text-[#5C6B63]">Live Celo block</div>
            <div className="mt-1 font-mono text-lg font-bold">
              {blockNumber ? `#${blockNumber.toLocaleString()}` : 'n/a'}
            </div>
            <div className="text-[11px] text-[#5C6B63]">
              {celoUsdPrice ? `CELO/USD ${celoUsdPrice.toFixed(4)} (Chainlink)` : 'RPC unavailable'}
            </div>
          </div>
          <div className={card}>
            <div className="text-[11px] text-[#5C6B63]">ERC-8004 identity</div>
            <a
              className="mt-1 block font-mono text-lg font-bold text-[#0F8A4D] underline"
              href={proofs.erc8004.scanUrl || 'https://8004scan.io/agents/celo/10213'}
              target="_blank"
              rel="noreferrer"
            >
              Agent #{proofs.erc8004.agentId}
            </a>
          </div>
          <div className={card}>
            <div className="text-[11px] text-[#5C6B63]">Loops attribution tag</div>
            <div className="mt-1 font-mono text-sm font-bold">{proofs.loopsAttributionCode}</div>
            <div className="text-[11px] text-[#5C6B63]">ERC-8021 on every tagged tx</div>
          </div>
          <div className={card}>
            <div className="text-[11px] text-[#5C6B63]">KarmaGAP (on-chain)</div>
            <a
              className="mt-1 block text-sm font-bold text-[#0F8A4D] underline"
              href={KARMA_URL}
              target="_blank"
              rel="noreferrer"
            >
              karmahq.org project
            </a>
            <div className="text-[11px] text-[#5C6B63]">EAS attestation on Celo</div>
          </div>
          <div className={card}>
            <div className="text-[11px] text-[#5C6B63]">Open source</div>
            <div className="mt-1 text-sm font-bold">MIT SDK + MCP v3.0.0</div>
            <a
              className="text-[11px] text-[#0F8A4D] underline"
              href="https://github.com/TranDuy-eth/treasuryguard-celo"
              target="_blank"
              rel="noreferrer"
            >
              github.com/TranDuy-eth/treasuryguard-celo
            </a>
          </div>
        </section>

        <section className="grid gap-4 lg:grid-cols-2">
          <div className={card}>
            <h2 className="text-sm font-bold">Track 1 · Stablecoin Corridors (Textile FX)</h2>
            <p className="mt-1 text-xs text-[#2D3E36]">
              One real USD₮ to IDRX conversion through a Textile FX v2 RFQ, a payout to an external wallet, and the
              unused balance returned to treasury.
            </p>
            {swap ? (
              <dl className="mt-3 space-y-2 text-xs">
                <div className="flex justify-between gap-3">
                  <dt className="text-[#5C6B63]">Converted</dt>
                  <dd className="font-semibold">
                    {swap.sellAmountUsdt} → {swap.buyAmountLocal}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[#5C6B63]">RFQ id</dt>
                  <dd className={mono}>{swap.rfqId}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[#5C6B63]">Swap tx</dt>
                  <dd>
                    <a
                      className={`${mono} text-[#0F8A4D] underline`}
                      href={`https://celoscan.io/tx/${swap.swapTxHash}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {short(swap.swapTxHash)}
                    </a>
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[#5C6B63]">External payout tx</dt>
                  <dd>
                    <a
                      className={`${mono} text-[#0F8A4D] underline`}
                      href={`https://celoscan.io/tx/${swap.payoutTxHash}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {short(swap.payoutTxHash)}
                    </a>
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[#5C6B63]">Recipient</dt>
                  <dd className={mono}>{swap.recipientAddress}</dd>
                </div>
                {refund && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-[#5C6B63]">Surplus refund tx</dt>
                    <dd>
                      <a
                        className={`${mono} text-[#0F8A4D] underline`}
                        href={refund.celoscanUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {short(refund.hash)}
                      </a>
                    </dd>
                  </div>
                )}
              </dl>
            ) : (
              <p className="mt-3 text-xs text-[#5C6B63]">No corridor swap recorded.</p>
            )}
            <p className="mt-3 text-[11px] text-[#5C6B63]">
              Cost: 2 bps Textile taker fee plus Celo gas, against the 3.8% to 5.0% a wire or card FX spread costs.
            </p>
          </div>

          <div className={card}>
            <h2 className="text-sm font-bold">Track 4 · Smart Agentic Wallets (Altana KeyStore)</h2>
            <p className="mt-1 text-xs text-[#2D3E36]">
              A scoped session key with a daily cap, a contract allowlist and a 24h expiry, then a one-transaction
              kill switch.
            </p>
            <dl className="mt-3 space-y-2 text-xs">
              <div className="flex justify-between gap-3">
                <dt className="text-[#5C6B63]">Daily cap</dt>
                <dd className="font-semibold">{proofs.sessionPolicy.dailyUsdtCap}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[#5C6B63]">Expiry</dt>
                <dd className="font-semibold">{proofs.sessionPolicy.expiryWindow}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[#5C6B63]">Session revoked</dt>
                <dd className="font-semibold">{proofs.sessionPolicy.revoked ? 'Yes' : 'No'}</dd>
              </div>
              {[
                ['Session grant', grant],
                ['Payout #1', payout1],
                ['Payout #2', payout2],
                ['revokeSession (1 tx)', revoke],
              ].map(([label, tx]) =>
                tx ? (
                  <div key={(tx as { hash: string }).hash} className="flex justify-between gap-3">
                    <dt className="text-[#5C6B63]">{label as string}</dt>
                    <dd>
                      <a
                        className={`${mono} text-[#0F8A4D] underline`}
                        href={(tx as { celoscanUrl: string }).celoscanUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {short((tx as { hash: string }).hash)}
                      </a>
                    </dd>
                  </div>
                ) : null,
              )}
            </dl>
            <h3 className="mt-4 text-xs font-bold">On-chain guardrail rejections (verbatim)</h3>
            <ul className="mt-2 space-y-2">
              {proofs.guardrailRejections.map((r) => (
                <li key={r.rule} className="rounded-lg border border-[#E4E8DF] bg-[#F8F9F6] p-2.5">
                  <div className="text-[11px] font-semibold">{r.rule}</div>
                  <div className="text-[11px] text-[#5C6B63]">{r.attemptedAction}</div>
                  <div className={`${mono} mt-1 break-all text-[#9A3412]`}>
                    {r.outcome} · {r.errorCode}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className={card}>
          <h2 className="text-sm font-bold">
            All {proofs.transactions.length} Celo Mainnet transactions
          </h2>
          <p className="mt-1 text-xs text-[#5C6B63]">
            “Verify” re-reads the transaction from Celo RPC and decodes its trailing ERC-8021 attribution codes.
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E6DC] text-[#5C6B63]">
                  <th className="py-2 pr-3 font-semibold">Step</th>
                  <th className="py-2 pr-3 font-semibold">Block</th>
                  <th className="py-2 pr-3 font-semibold">Tx</th>
                  <th className="py-2 pr-3 font-semibold">Codes</th>
                  <th className="py-2 font-semibold">Live check</th>
                </tr>
              </thead>
              <tbody>
                {proofs.transactions.map((tx) => {
                  const v = verifications[tx.hash];
                  return (
                    <tr key={tx.hash} className="border-b border-[#EAECE6] align-top">
                      <td className="py-2 pr-3">{tx.label}</td>
                      <td className={`py-2 pr-3 ${mono}`}>{tx.blockNumber}</td>
                      <td className="py-2 pr-3">
                        <a
                          className={`${mono} text-[#0F8A4D] underline`}
                          href={tx.celoscanUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {short(tx.hash)}
                        </a>
                      </td>
                      <td className={`py-2 pr-3 ${mono}`}>{tx.attributionCodes.join(', ')}</td>
                      <td className="py-2">
                        <button
                          type="button"
                          onClick={() => verifyTx(tx.hash)}
                          disabled={v === 'loading'}
                          className="rounded-md border border-[#D4DBD0] bg-[#F8F9F6] px-2 py-1 text-[11px] font-semibold hover:border-[#0B1913]/40 disabled:opacity-60"
                        >
                          {v === 'loading' ? 'Checking…' : 'Verify'}
                        </button>
                        {v && v !== 'loading' && (
                          <div className="mt-1 text-[11px]">
                            {v.ok && v.verification ? (
                              <span className="text-[#0F8A4D]">
                                status {v.verification.receiptStatus} · block {v.verification.blockNumber} · codes:{' '}
                                {v.verification.attribution.decodedCodes.join(', ') || 'none'}
                              </span>
                            ) : (
                              <span className="text-[#9A3412]">{v.error || 'Verification failed'}</span>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className={card}>
          <h2 className="text-sm font-bold">Live MCP server · POST /api/mcp</h2>
          <p className="mt-1 text-xs text-[#5C6B63]">
            Any MCP client can call these 6 treasury, FX and identity tools with no API key. Run a request below.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {MCP_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => runMcp(preset)}
                disabled={mcpLoading !== null}
                className="rounded-lg border border-[#D4DBD0] bg-[#F8F9F6] px-3 py-1.5 text-xs font-semibold hover:border-[#0B1913]/40 disabled:opacity-60"
              >
                {mcpLoading === preset.id ? 'Running…' : preset.label}
              </button>
            ))}
          </div>
          <pre className="mt-3 max-h-96 overflow-auto rounded-xl bg-[#0B1913] p-4 font-mono text-[11px] leading-relaxed text-emerald-100">
            {mcpOutput || '// Choose a request above to see the live JSON-RPC response.'}
          </pre>
        </section>
      </main>
    </div>
  );
}
