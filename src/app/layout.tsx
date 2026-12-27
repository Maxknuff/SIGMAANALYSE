import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import { AppProvider } from '@/components/providers/AppProvider';
import { AppShell } from '@/components/layout/AppShell';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'SIGMAANALYSE — Schach-Analyse & Training',
  description:
    'Kostenlose, browserbasierte Schach-Analyseplattform mit Chess.com-Import, lokaler Stockfish-WASM-Engine, Statistiken und personalisiertem Eröffnungstraining.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="de" suppressHydrationWarning>
      <body className={`${inter.className} min-h-screen antialiased`}>
        <ErrorBoundary>
          <AppProvider>
            <AppShell>{children}</AppShell>
          </AppProvider>
        </ErrorBoundary>
      </body>
    </html>
  );
}
