import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'TreasuryGuard | Altana Smart Agentic Wallet & Textile FX on Celo Mainnet',
  description:
    'Bounded-authority AI procurement & local stablecoin contractor payout agent on Celo Mainnet (42220) using Altana KeyStore session keys, Textile FX corridors, ERC-8004 identity, ERC-8021 attribution, and x402.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#070B0A] text-slate-100 antialiased">
        {children}
      </body>
    </html>
  );
}
