import React, { useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  BookOpen,
  Cpu,
  GraduationCap,
  LayoutDashboard,
  ListChecks,
  Monitor,
  Moon,
  RefreshCw,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import { useDesktop } from '@/components/providers/DesktopProvider';

const NAV_ITEMS = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/games', label: 'Meine Partien', icon: ListChecks },
  { href: '/analyses', label: 'Analysewarteschlange', icon: Cpu },
  { href: '/openings', label: 'Eröffnungen & Lexikon', icon: BookOpen },
  { href: '/training', label: 'Training', icon: GraduationCap },
  { href: '/settings', label: 'Einstellungen & Engine', icon: Settings },
];

export const DesktopShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    settings,
    updateSettings,
    profileRecord,
    queueStatus,
    stockfishStatus,
    importProgress,
    importGames,
    toasts,
    dismissToast,
  } = useDesktop();

  useEffect(() => {
    if (!window.sigmaApi) return;
    return window.sigmaApi.onNavigate((target) => {
      navigate(target);
    });
  }, [navigate]);

  const cycleTheme = () => {
    const next = settings.theme === 'light' ? 'dark' : settings.theme === 'dark' ? 'system' : 'light';
    void updateSettings({ theme: next });
  };

  return (
    <div className="min-h-screen flex bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Sidebar */}
      <aside className="hidden md:flex md:w-64 md:shrink-0 md:flex-col md:sticky md:top-0 md:h-screen p-3.5">
        <div className="glass-panel flex flex-1 flex-col rounded-3xl p-4">
          <Link to="/" className="mb-5 flex items-center gap-3 px-1.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-500 to-blue-700 text-white shadow-sm">
              <span className="text-lg font-bold tracking-tight">Σ</span>
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight">SIGMA-ANALYSE</div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                Lokal · Stockfish 19
              </div>
            </div>
          </Link>

          <nav className="flex flex-1 flex-col gap-1">
            {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
              const active = href === '/' ? location.pathname === '/' : location.pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  to={href}
                  className={`flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-xs font-semibold transition-all ${
                    active
                      ? 'bg-[var(--accent)] text-white shadow-sm'
                      : 'text-[var(--text-secondary)] hover:bg-slate-900/5 hover:text-[var(--text-primary)] dark:hover:bg-white/8'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{label}</span>
                  {href === '/analyses' && queueStatus && queueStatus.pendingCount > 0 && (
                    <span
                      className={`ml-auto rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                        active ? 'bg-white/25 text-white' : 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                      }`}
                    >
                      {queueStatus.pendingCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Engine Install Banner */}
          {stockfishStatus?.installing && (
            <div className="mt-3 rounded-2xl border border-sky-500/25 bg-sky-500/10 p-3 text-[11px]">
              <div className="font-semibold text-sky-700 dark:text-sky-300">
                Stockfish wird eingerichtet…
              </div>
              <div className="mt-1 truncate text-[var(--text-secondary)]">
                {stockfishStatus.installMessage}
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-sky-500/20">
                <div
                  className="h-full rounded-full bg-[var(--accent)] transition-all"
                  style={{ width: `${stockfishStatus.installProgress}%` }}
                />
              </div>
            </div>
          )}

          {/* Import Status */}
          {importProgress.running && (
            <div className="mt-3 rounded-2xl border border-sky-500/20 bg-sky-500/8 p-3 text-[11px]">
              <div className="flex items-center gap-1.5 font-semibold text-sky-700 dark:text-sky-300">
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                <span>Chess.com-Import</span>
              </div>
              <p className="mt-1 truncate text-[var(--text-secondary)]">{importProgress.message}</p>
            </div>
          )}

          {/* Live Background Worker Card */}
          {queueStatus && (queueStatus.currentGameId || queueStatus.pendingCount > 0) && (
            <Link
              to="/analyses"
              className="mt-3 block rounded-2xl border border-emerald-500/25 bg-emerald-500/8 p-3 text-[11px] transition hover:bg-emerald-500/14"
            >
              <div className="flex items-center justify-between font-semibold text-emerald-700 dark:text-emerald-300">
                <span className="inline-flex items-center gap-1.5">
                  <Activity className="h-3.5 w-3.5" />
                  {queueStatus.paused ? 'Pausiert' : 'Hintergrund aktiv'}
                </span>
                <span>{queueStatus.pendingCount} offen</span>
              </div>
              {queueStatus.currentGameId && (
                <>
                  <p className="mt-1 truncate text-[var(--text-secondary)]">
                    vs. {queueStatus.currentOpponent} ({queueStatus.currentPly}/{queueStatus.totalPlies})
                  </p>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-emerald-500/20">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round(
                            (queueStatus.currentPly / Math.max(1, queueStatus.totalPlies)) * 100
                          )
                        )}%`,
                      }}
                    />
                  </div>
                </>
              )}
            </Link>
          )}

          {/* Footer: Theme Toggle + Profile */}
          <div className="mt-4 flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-3">
            <button
              type="button"
              onClick={cycleTheme}
              className="flex items-center justify-between rounded-xl px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] transition hover:bg-slate-900/5 hover:text-[var(--text-primary)] dark:hover:bg-white/8"
              title="Darstellung umschalten (Hell / Dunkel / System)"
            >
              <span className="inline-flex items-center gap-2">
                {settings.theme === 'dark' ? (
                  <Moon className="h-3.5 w-3.5" />
                ) : settings.theme === 'light' ? (
                  <Sun className="h-3.5 w-3.5" />
                ) : (
                  <Monitor className="h-3.5 w-3.5" />
                )}
                <span>
                  {settings.theme === 'dark'
                    ? 'Dunkelmodus'
                    : settings.theme === 'light'
                    ? 'Hellmodus'
                    : 'Systemstandard'}
                </span>
              </span>
              <span className="text-[10px] opacity-60">Wechseln</span>
            </button>

            {settings.username ? (
              <div className="flex items-center justify-between gap-2 px-1.5">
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
                    <div className="truncate text-xs font-semibold">
                      {profileRecord?.profile.username ?? settings.username}
                    </div>
                    <div className="text-[10px] text-[var(--text-secondary)]">
                      SQLite lokal
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void importGames({ mode: 'update' })}
                  disabled={importProgress.running}
                  title="Auf neue Partien prüfen"
                  className="rounded-xl p-1.5 text-[var(--text-secondary)] hover:bg-slate-900/5 hover:text-[var(--text-primary)] disabled:opacity-40 dark:hover:bg-white/10"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${importProgress.running ? 'animate-spin' : ''}`} />
                </button>
              </div>
            ) : (
              <Link
                to="/settings"
                className="rounded-xl bg-slate-900/5 px-3 py-2 text-center text-xs font-semibold text-[var(--text-secondary)] hover:bg-slate-900/10 dark:bg-white/8"
              >
                Chess.com verbinden
              </Link>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 px-4 py-5 lg:px-8 lg:py-6 max-w-[1480px] w-full mx-auto">
        {children}
      </main>

      {/* Toast Notifications */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm">
        {toasts.map((t) => {
          const toneClass =
            t.tone === 'success'
              ? 'border-emerald-500/30 bg-emerald-50/95 text-emerald-900 dark:bg-emerald-950/92 dark:text-emerald-100'
              : t.tone === 'error'
              ? 'border-rose-500/30 bg-rose-50/95 text-rose-900 dark:bg-rose-950/92 dark:text-rose-100'
              : t.tone === 'warning'
              ? 'border-amber-500/30 bg-amber-50/95 text-amber-900 dark:bg-amber-950/92 dark:text-amber-100'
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
