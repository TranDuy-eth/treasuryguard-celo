import type { Metadata } from 'next';
import { JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'TreasuryGuard v2.0 | Altana Smart Agentic Wallet & Textile FX on Celo Mainnet',
  description:
    'Bounded-authority AI procurement & local stablecoin contractor treasury workbench on Celo Mainnet (42220) using Altana KeyStore session keys, Textile FX corridors, ERC-8004 identity, ERC-8021 attribution, and Celo x402.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${plusJakarta.variable} ${jetbrainsMono.variable}`}>
      <body className="min-h-screen font-sans antialiased">
        {children}
      </body>
    </html>
  );
}
