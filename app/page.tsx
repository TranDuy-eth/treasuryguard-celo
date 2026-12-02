import DashboardClient from '@/components/DashboardClient';
import { getLiveTelemetry, readStoredProofs } from '@/lib/celo-verifier';
import { getCorridorQuotes } from '@/lib/textile';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const [telemetry, corridors] = await Promise.all([
    getLiveTelemetry(),
    getCorridorQuotes(25),
  ]);
  const proofs = readStoredProofs();

  return (
    <DashboardClient
      initialTelemetry={telemetry}
      initialProofs={proofs}
      initialCorridors={corridors}
    />
  );
}
