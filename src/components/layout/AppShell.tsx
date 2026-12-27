'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  BookOpen,
  Cpu,
  GraduationCap,
  LayoutDashboard,
  ListChecks,
  RefreshCw,
  Settings,
  X,
} from 'lucide-react';
import { useApp } from '@/components/providers/AppProvider';

const NAV_ITEMS = [
  { href: '/', label: 'Dashboard', shortLabel: 'Start', icon: LayoutDashboard },
  { href: '/games', label: 'Meine Partien', shortLabel: 'Partien', icon: ListChecks },
  { href: '/analyses', label: 'Analysen', shortLabel: 'Analysen', icon: Cpu },
  { href: '/openings', label: 'Eröffnungen', shortLabel: 'Eröffnung', icon: BookOpen },
  { href: '/training', label: 'Training', shortLabel: 'Training', icon: GraduationCap },
  { href: '/settings', label: 'Profil & Einstellungen', shortLabel: 'Profil', icon: Settings },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const pathname = usePathname();
  const {
    settings,
    profileRecord,
    importProgress,
    analysisQueue,
    toasts,
    dismissToast,
    startImport,
  } = useApp();

  const runningAnalysis = analysisQueue.find(
    (item) => item.status === 'running' || item.status === 'paused'
  );

  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:sticky lg:top-0 lg:h-screen p-4">
        <div className="glass-panel flex flex-1 flex-col rounded-3xl p-4">
          <Link href="/" className="mb-6 flex items-center gap-3 px-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-500 to-blue-700 text-white shadow-sm">
              <span className="text-lg font-bold tracking-tight">Σ</span>
            </div>
            <div>
              <div className="text-sm font-semibold tracking-tight text-[var(--text-primary)]">
                SIGMAANALYSE
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                Schach-Analyse & Training
              </div>
            </div>
          </Link>

          <nav className="flex flex-1 flex-col gap-1">
            {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
              const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-medium transition-all ${
                    active
                      ? 'bg-[var(--accent)] text-white shadow-sm'
                      : 'text-[var(--text-secondary)] hover:bg-slate-900/5 hover:text-[var(--text-primary)] dark:hover:bg-white/8'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Compact Live Status Card */}
          {importProgress.running && (
            <div className="mt-3 rounded-2xl border border-sky-500/20 bg-sky-500/8 p-3 text-xs">
              <div className="flex items-center gap-2 font-semibold text-sky-700 dark:text-sky-300">
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                <span>Import läuft</span>
              </div>
              <p className="mt-1 truncate text-[11px] text-[var(--text-secondary)]">
                {importProgress.message}
              </p>
            </div>
          )}

          {runningAnalysis && (
            <Link
              href="/analyses"
              className="mt-3 block rounded-2xl border border-emerald-500/25 bg-emerald-500/8 p-3 text-xs transition hover:bg-emerald-500/12"
            >
              <div className="flex items-center gap-2 font-semibold text-emerald-700 dark:text-emerald-300">
                <Activity className="h-3.5 w-3.5" />
                <span>{runningAnalysis.status === 'paused' ? 'Analyse pausiert' : 'Stockfish aktiv'}</span>
              </div>
              <p className="mt-1 truncate text-[11px] text-[var(--text-secondary)]">
                vs. {runningAnalysis.opponentName} · {runningAnalysis.currentPly}/{runningAnalysis.totalPlies}
              </p>
            </Link>
          )}

          {/* Local Profile Footer */}
          <div className="mt-4 border-t border-[var(--border-subtle)] pt-3">
            {settings.username ? (
              <div className="flex items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2.5 min-w-0">
                  {profileRecord?.profile.avatar ? (
                    <img
                      src={profileRecord.profile.avatar}
                      alt={profileRecord.profile.username}
                      className="h-8 w-8 rounded-full object-cover ring-1 ring-slate-200 dark:ring-slate-700"
                    />
                  ) : (
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-200 text-xs font-bold uppercase text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      {settings.username.slice(0, 2)}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
                      {profileRecord?.profile.username ?? settings.username}
                    </div>
                    <div className="text-[10px] text-[var(--text-secondary)]">
                      Lokal gespeichert
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void startImport('update')}
                  disabled={importProgress.running}
                  title="Neue Partien abrufen"
                  className="rounded-xl p-1.5 text-[var(--text-secondary)] transition hover:bg-slate-900/5 hover:text-[var(--text-primary)] disabled:opacity-40 dark:hover:bg-white/10"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${importProgress.running ? 'animate-spin' : ''}`} />
                </button>
              </div>
            ) : (
              <Link
                href="/settings"
                className="block rounded-xl bg-slate-900/5 px-3 py-2 text-center text-xs font-medium text-[var(--text-secondary)] transition hover:bg-slate-900/10 hover:text-[var(--text-primary)] dark:bg-white/5 dark:hover:bg-white/10"
              >
                Chess.com verbinden
              </Link>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between px-4 py-3 lg:hidden glass-panel border-x-0 border-t-0 rounded-none">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-blue-700 text-white">
            <span className="text-base font-bold">Σ</span>
          </div>
          <span className="text-sm font-semibold tracking-tight">SIGMAANALYSE</span>
        </Link>
        {settings.username && (
          <button
            type="button"
            onClick={() => void startImport('update')}
            disabled={importProgress.running}
            className="flex items-center gap-1.5 rounded-full bg-slate-900/5 px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] dark:bg-white/10"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${importProgress.running ? 'animate-spin' : ''}`} />
            <span className="max-w-[110px] truncate">{profileRecord?.profile.username ?? settings.username}</span>
          </button>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 px-4 py-5 pb-24 lg:px-8 lg:py-7 lg:pb-10 max-w-[1440px] w-full mx-auto">
        {children}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-6 gap-0.5 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1 py-1.5 backdrop-blur-xl lg:hidden">
        {NAV_ITEMS.map(({ href, shortLabel, icon: Icon }) => {
          const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-medium transition ${
                active ? 'text-[var(--accent)]' : 'text-[var(--text-secondary)]'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="truncate max-w-full px-0.5">{shortLabel}</span>
            </Link>
          );
        })}
      </nav>

      {/* Toast Stack */}
      <div className="fixed bottom-20 right-4 z-50 flex flex-col gap-2 lg:bottom-5 max-w-sm">
        {toasts.map((t) => {
          const toneClass =
            t.tone === 'success'
              ? 'border-emerald-500/30 bg-emerald-50/95 text-emerald-900 dark:bg-emerald-950/90 dark:text-emerald-100'
              : t.tone === 'error'
              ? 'border-rose-500/30 bg-rose-50/95 text-rose-900 dark:bg-rose-950/90 dark:text-rose-100'
              : t.tone === 'warning'
              ? 'border-amber-500/30 bg-amber-50/95 text-amber-900 dark:bg-amber-950/90 dark:text-amber-100'
              : 'border-slate-300/60 bg-white/95 text-slate-900 dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-100';
          return (
            <div
              key={t.id}
              className={`flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-medium shadow-lg backdrop-blur-md ${toneClass}`}
            >
              <span>{t.text}</span>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="opacity-60 hover:opacity-100"
                aria-label="Schließen"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
