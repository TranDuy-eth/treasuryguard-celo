import ProofSheetClient from '@/components/ProofSheetClient';
import { getLiveTelemetry, readStoredProofs } from '@/lib/celo-verifier';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'TreasuryGuard v3.0 — Judge Proof Sheet',
  description:
    'Every Celo Mainnet transaction, on-chain guardrail revert, and live MCP tool for TreasuryGuard, verifiable in one page.',
};

export default async function ProofPage() {
  const proofs = readStoredProofs();
  let blockNumber: number | null = null;
  let celoUsdPrice: number | null = null;
  try {
    const telemetry = await getLiveTelemetry();
    blockNumber = telemetry.blockNumber;
    celoUsdPrice = telemetry.celoUsdPrice;
  } catch {
    // Live RPC unavailable: the static proof sheet still renders from stored receipts.
  }

  return <ProofSheetClient proofs={proofs} blockNumber={blockNumber} celoUsdPrice={celoUsdPrice} />;
}
