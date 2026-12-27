import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Bell,
  BookOpen,
  CheckCheck,
  Cpu,
  GraduationCap,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  MessageSquarePlus,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Sun,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useDesktop } from '@/components/providers/DesktopProvider';
import type { GameSearchHit, TimeClass } from '@/types/chess';

const NAV_ITEMS = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/games', label: 'Meine Partien', icon: ListChecks },
  { href: '/analyses', label: 'Analysen', icon: Cpu },
  { href: '/openings', label: 'Eröffnungen', icon: BookOpen },
  { href: '/training', label: 'Training', icon: GraduationCap },
  { href: '/statistics', label: 'Statistiken', icon: BarChart3 },
  { href: '/feedback', label: 'Feedback & Diagnose', icon: MessageSquarePlus },
  { href: '/settings', label: 'Einstellungen', icon: Settings },
];

const TIME_SHORT: Record<TimeClass, string> = {
  rapid: 'Rapid',
  blitz: 'Blitz',
  bullet: 'Bullet',
  daily: 'Täglich',
  other: 'Sonstige',
};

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
    refreshProfile,
    disconnectProfile,
    notifications,
    unreadCount,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification,
    toasts,
    dismissToast,
  } = useDesktop();

  const collapsed = Boolean(settings.sidebarCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);

  // Instant SQLite opponent/game search
  const [searchText, setSearchText] = useState('');
  const [searchHits, setSearchHits] = useState<GameSearchHit[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searching, setSearching] = useState(false);

  const searchRef = useRef<HTMLDivElement>(null);
  const bellRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!window.sigmaApi) return;
    return window.sigmaApi.onNavigate((target) => {
      navigate(target);
    });
  }, [navigate]);

  // Close popovers on outside click
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (searchRef.current && !searchRef.current.contains(target)) setSearchOpen(false);
      if (bellRef.current && !bellRef.current.contains(target)) setBellOpen(false);
      if (profileRef.current && !profileRef.current.contains(target)) setProfileOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  // Debounced SQLite search (never re-scans or loads all games into frontend)
  useEffect(() => {
    const q = searchText.trim();
    if (!q || !settings.username || !window.sigmaApi) {
      setSearchHits([]);
      setSearching(false);
      return;
    }
    let alive = true;
    setSearching(true);
    const t = setTimeout(() => {
      void window.sigmaApi!
        .searchGames(q, 12)
        .then((hits) => {
          if (alive) setSearchHits(hits);
        })
        .catch(() => {
          if (alive) setSearchHits([]);
        })
        .finally(() => {
          if (alive) setSearching(false);
        });
    }, 120);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [searchText, settings.username]);

  const cycleTheme = () => {
    const next = settings.theme === 'light' ? 'dark' : settings.theme === 'dark' ? 'system' : 'light';
    void updateSettings({ theme: next });
  };

  const toggleCollapse = () => {
    void updateSettings({ sidebarCollapsed: !collapsed });
  };

  const handleOpenNotification = (id: string, gameId?: string, ply?: number) => {
    void markNotificationRead(id);
    setBellOpen(false);
    if (gameId) {
      const q = typeof ply === 'number' ? `?ply=${ply}` : '';
      navigate(`/games/${encodeURIComponent(gameId)}${q}`);
    }
  };

  const ratings = profileRecord?.stats;
  const topRatingLabel = useMemo(() => {
    if (!ratings) return null;
    if (ratings.blitz?.last) return `Blitz ${ratings.blitz.last}`;
    if (ratings.rapid?.last) return `Rapid ${ratings.rapid.last}`;
    if (ratings.bullet?.last) return `Bullet ${ratings.bullet.last}`;
    return null;
  }, [ratings]);

  const renderSidebarInner = (isMobileDrawer = false) => {
    const isNarrow = !isMobileDrawer && collapsed;
    return (
      <div className="glass-panel flex h-full flex-col rounded-3xl p-3">
        {/* Brand + Collapse Toggle */}
        <div className={`mb-4 flex items-center ${isNarrow ? 'justify-center' : 'justify-between'} px-1`}>
          <Link
            to="/"
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-2.5 min-w-0"
            title="SIGMA-ANALYSE"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-500 to-blue-700 text-white shadow-sm">
              <span className="text-base font-bold tracking-tight">Σ</span>
            </div>
            {!isNarrow && (
              <div className="min-w-0">
                <div className="truncate text-sm font-bold tracking-tight">SIGMA-ANALYSE</div>
                <div className="text-[10px] text-[var(--text-secondary)]">
                  Lokal · Stockfish 19
                </div>
              </div>
            )}
          </Link>
          {!isMobileDrawer && !isNarrow && (
            <button
              type="button"
              onClick={toggleCollapse}
              title="Sidebar einklappen"
              className="rounded-xl p-1.5 text-[var(--text-secondary)] hover:bg-slate-900/6 hover:text-[var(--text-primary)] dark:hover:bg-white/10"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
          {isMobileDrawer && (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="rounded-xl p-1.5 text-[var(--text-secondary)]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {!isMobileDrawer && isNarrow && (
          <button
            type="button"
            onClick={toggleCollapse}
            title="Sidebar ausklappen"
            className="mb-3 flex items-center justify-center rounded-xl p-2 text-[var(--text-secondary)] hover:bg-slate-900/6 dark:hover:bg-white/10"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        )}

        {/* Instant Opponent / Game Search inside Sidebar */}
        {settings.username && !isNarrow && (
          <div ref={searchRef} className="relative mb-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-secondary)]" />
              <input
                type="text"
                value={searchText}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setSearchText(e.target.value);
                  setSearchOpen(true);
                }}
                placeholder="Gegner, Eröffnung, Datum…"
                className="w-full rounded-2xl border border-[var(--border-subtle)] bg-white/75 py-2 pl-8 pr-7 text-[11px] outline-none focus:border-[var(--accent)] dark:bg-slate-900/60"
              />
              {searchText && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchText('');
                    setSearchHits([]);
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            {searchOpen && searchText.trim().length > 0 && (
              <div className="absolute left-0 right-0 top-full z-40 mt-1.5 max-h-80 overflow-y-auto rounded-2xl border border-[var(--border-subtle)] bg-white/98 p-1.5 shadow-2xl backdrop-blur-md dark:bg-slate-900/98">
                {searching ? (
                  <div className="px-3 py-3 text-[11px] text-[var(--text-secondary)]">
                    Suche in lokaler Datenbank…
                  </div>
                ) : searchHits.length === 0 ? (
                  <div className="px-3 py-3 text-[11px] text-[var(--text-secondary)]">
                    Keine Treffer für „{searchText.trim()}“.
                  </div>
                ) : (
                  searchHits.map((hit) => (
                    <button
                      key={hit.id}
                      type="button"
                      onClick={() => {
                        setSearchOpen(false);
                        setMobileOpen(false);
                        navigate(`/games/${encodeURIComponent(hit.id)}`);
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-[11px] hover:bg-slate-900/6 dark:hover:bg-white/10"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-semibold">
                          <span
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                              hit.result === 'win'
                                ? 'bg-emerald-500'
                                : hit.result === 'loss'
                                ? 'bg-rose-500'
                                : 'bg-slate-400'
                            }`}
                          />
                          <span className="truncate">vs. {hit.opponentName}</span>
                          {Boolean(hit.brilliantCount && hit.brilliantCount > 0) && (
                            <span className="rounded bg-cyan-500/20 px-1 text-[9px] font-bold text-cyan-700 dark:text-cyan-300">
                              Brilliant
                            </span>
                          )}
                        </div>
                        <div className="truncate text-[10px] text-[var(--text-secondary)]">
                          {hit.dateIso.slice(0, 10)} · {TIME_SHORT[hit.timeClass]} · {hit.openingName}
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-[10px] text-[var(--text-secondary)]">
                        {hit.result === 'win' ? 'S' : hit.result === 'loss' ? 'N' : 'R'}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        )}

        {/* Nav Links */}
        <nav className="flex flex-1 flex-col gap-1 overflow-y-auto">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active =
              href === '/' ? location.pathname === '/' : location.pathname.startsWith(href);
            return (
              <Link
                key={href}
                to={href}
                onClick={() => setMobileOpen(false)}
                title={isNarrow ? label : undefined}
                className={`flex items-center ${isNarrow ? 'justify-center px-2' : 'gap-3 px-3'} rounded-2xl py-2.5 text-xs font-semibold transition-all ${
                  active
                    ? 'bg-[var(--accent)] text-white shadow-sm'
                    : 'text-[var(--text-secondary)] hover:bg-slate-900/5 hover:text-[var(--text-primary)] dark:hover:bg-white/8'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!isNarrow && <span className="truncate">{label}</span>}
                {!isNarrow && href === '/analyses' && queueStatus && queueStatus.pendingCount > 0 && (
                  <span
                    className={`ml-auto rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      active
                        ? 'bg-white/25 text-white'
                        : 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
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
        {!isNarrow && stockfishStatus?.installing && (
          <div className="mt-2 rounded-2xl border border-sky-500/25 bg-sky-500/10 p-2.5 text-[11px]">
            <div className="font-semibold text-sky-700 dark:text-sky-300">
              Stockfish wird eingerichtet…
            </div>
            <div className="mt-0.5 truncate text-[var(--text-secondary)]">
              {stockfishStatus.installMessage}
            </div>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-sky-500/20">
              <div
                className="h-full rounded-full bg-[var(--accent)] transition-all"
                style={{ width: `${stockfishStatus.installProgress}%` }}
              />
            </div>
          </div>
        )}

        {/* Import Status */}
        {!isNarrow && importProgress.running && (
          <div className="mt-2 rounded-2xl border border-sky-500/20 bg-sky-500/8 p-2.5 text-[11px]">
            <div className="flex items-center gap-1.5 font-semibold text-sky-700 dark:text-sky-300">
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              <span>Chess.com-Import</span>
            </div>
            <p className="mt-0.5 truncate text-[10px] text-[var(--text-secondary)]">
              {importProgress.message}
            </p>
          </div>
        )}

        {/* Live Background Worker Card */}
        {!isNarrow && queueStatus && (queueStatus.currentGameId || queueStatus.pendingCount > 0) && (
          <Link
            to="/analyses"
            onClick={() => setMobileOpen(false)}
            className="mt-2 block rounded-2xl border border-emerald-500/25 bg-emerald-500/8 p-2.5 text-[11px] transition hover:bg-emerald-500/14"
          >
            <div className="flex items-center justify-between font-semibold text-emerald-700 dark:text-emerald-300">
              <span className="inline-flex items-center gap-1.5">
                <Activity className="h-3.5 w-3.5" />
                {queueStatus.paused ? 'Pausiert' : 'Top-10-Analyse'}
              </span>
              <span>{queueStatus.pendingCount} offen</span>
            </div>
            {queueStatus.currentGameId && (
              <>
                <p className="mt-0.5 truncate text-[10px] text-[var(--text-secondary)]">
                  vs. {queueStatus.currentOpponent} ({queueStatus.currentPly}/{queueStatus.totalPlies})
                </p>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-emerald-500/20">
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

        {/* Footer: Theme Toggle + User Profile Menu */}
        <div className="mt-3 flex flex-col gap-1.5 border-t border-[var(--border-subtle)] pt-2.5">
          <button
            type="button"
            onClick={cycleTheme}
            className={`flex items-center ${isNarrow ? 'justify-center' : 'justify-between'} rounded-xl px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] transition hover:bg-slate-900/5 hover:text-[var(--text-primary)] dark:hover:bg-white/8`}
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
              {!isNarrow && (
                <span>
                  {settings.theme === 'dark'
                    ? 'Dunkel'
                    : settings.theme === 'light'
                    ? 'Hell'
                    : 'System'}
                </span>
              )}
            </span>
          </button>

          {settings.username ? (
            <div ref={profileRef} className="relative">
              <button
                type="button"
                onClick={() => setProfileOpen((p) => !p)}
                className={`flex w-full items-center ${isNarrow ? 'justify-center' : 'gap-2.5'} rounded-2xl p-1.5 text-left transition hover:bg-slate-900/6 dark:hover:bg-white/10`}
                title={profileRecord?.profile.username ?? settings.username}
              >
                {profileRecord?.profile.avatar ? (
                  <img
                    src={profileRecord.profile.avatar}
                    alt={profileRecord.profile.username}
                    className="h-8 w-8 shrink-0 rounded-full object-cover ring-1 ring-slate-200 dark:ring-slate-700"
                  />
                ) : (
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sky-500/20 text-xs font-bold uppercase text-sky-700 dark:text-sky-300">
                    {settings.username.slice(0, 2)}
                  </div>
                )}
                {!isNarrow && (
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold">
                      {profileRecord?.profile.username ?? settings.username}
                    </div>
                    <div className="truncate text-[10px] text-[var(--text-secondary)]">
                      {topRatingLabel ?? 'Chess.com lokal'}
                    </div>
                  </div>
                )}
              </button>

              {profileOpen && (
                <div
                  className={`absolute bottom-full z-50 mb-2 w-64 rounded-2xl border border-[var(--border-subtle)] bg-white/98 p-3 shadow-2xl backdrop-blur-md dark:bg-slate-900/98 ${
                    isNarrow ? 'left-0' : 'left-0 right-0 w-auto min-w-[230px]'
                  }`}
                >
                  <div className="border-b border-[var(--border-subtle)] pb-2.5 mb-2">
                    <div className="flex items-center gap-2 font-bold text-xs">
                      <User className="h-3.5 w-3.5 text-sky-600" />
                      <span>{profileRecord?.profile.username ?? settings.username}</span>
                    </div>
                    {ratings && (
                      <div className="mt-1.5 grid grid-cols-3 gap-1 text-center text-[10px]">
                        <div className="rounded-lg bg-slate-900/5 py-1 dark:bg-white/8">
                          <div className="text-[var(--text-secondary)]">Rapid</div>
                          <div className="font-bold">{ratings.rapid?.last ?? '—'}</div>
                        </div>
                        <div className="rounded-lg bg-slate-900/5 py-1 dark:bg-white/8">
                          <div className="text-[var(--text-secondary)]">Blitz</div>
                          <div className="font-bold">{ratings.blitz?.last ?? '—'}</div>
                        </div>
                        <div className="rounded-lg bg-slate-900/5 py-1 dark:bg-white/8">
                          <div className="text-[var(--text-secondary)]">Bullet</div>
                          <div className="font-bold">{ratings.bullet?.last ?? '—'}</div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="space-y-1 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        void refreshProfile();
                        void importGames({ mode: 'update' });
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 hover:bg-slate-900/6 dark:hover:bg-white/10"
                    >
                      <RefreshCw className="h-3.5 w-3.5" /> Daten aktualisieren
                    </button>
                    <Link
                      to="/settings"
                      onClick={() => {
                        setProfileOpen(false);
                        setMobileOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 hover:bg-slate-900/6 dark:hover:bg-white/10"
                    >
                      <Settings className="h-3.5 w-3.5" /> Profileinstellungen
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        if (window.confirm('Profilverbindung trennen? Deine gespeicherten Partien bleiben lokal erhalten.')) {
                          void disconnectProfile();
                        }
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-rose-600 hover:bg-rose-500/10"
                    >
                      <LogOut className="h-3.5 w-3.5" /> Profil entfernen
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <Link
              to="/settings"
              className="rounded-xl bg-slate-900/5 px-2.5 py-2 text-center text-[11px] font-semibold text-[var(--text-secondary)] hover:bg-slate-900/10 dark:bg-white/8"
            >
              {isNarrow ? '+' : 'Chess.com verbinden'}
            </Link>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen flex bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden md:flex md:shrink-0 md:flex-col md:sticky md:top-0 md:h-screen p-3 transition-all duration-200 ${
          collapsed ? 'md:w-[84px]' : 'md:w-64'
        }`}
      >
        {renderSidebarInner(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div className="fixed inset-0 bg-slate-900/45 backdrop-blur-xs" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10 h-full w-72 p-3">{renderSidebarInner(true)}</div>
        </div>
      )}

      {/* Right column: compact top utility bar + main view */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 px-4 pt-3 lg:px-8">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="glass-pill inline-flex h-9 w-9 items-center justify-center rounded-2xl md:hidden"
              aria-label="Menü öffnen"
            >
              <Menu className="h-4 w-4" />
            </button>
          </div>

          {/* Right Utility Controls: Notification Bell */}
          <div ref={bellRef} className="relative flex items-center gap-2">
            <button
              type="button"
              onClick={() => setBellOpen((o) => !o)}
              className="glass-pill relative inline-flex h-9 w-9 items-center justify-center rounded-2xl transition hover:opacity-85"
              title="Benachrichtigungen & Brilliant-Meldungen"
              aria-label="Benachrichtigungen"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white shadow">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>

            {bellOpen && (
              <div className="absolute right-0 top-full z-50 mt-2 w-[340px] max-w-[calc(100vw-2rem)] rounded-3xl border border-[var(--border-subtle)] bg-white/98 p-3 shadow-2xl backdrop-blur-md dark:bg-slate-900/98">
                <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2 px-1">
                  <span className="text-xs font-bold">
                    Benachrichtigungen {unreadCount > 0 ? `(${unreadCount} neu)` : ''}
                  </span>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={() => void markAllNotificationsRead()}
                      className="inline-flex items-center gap-1 text-[10px] font-semibold text-sky-600 hover:underline"
                    >
                      <CheckCheck className="h-3 w-3" /> Alle gelesen
                    </button>
                  )}
                </div>

                <div className="mt-2 max-h-96 space-y-1.5 overflow-y-auto pr-0.5">
                  {notifications.length === 0 ? (
                    <p className="py-8 text-center text-xs text-[var(--text-secondary)]">
                      Noch keine Benachrichtigungen vorhanden.
                    </p>
                  ) : (
                    notifications.map((n) => (
                      <div
                        key={n.id}
                        className={`group flex items-start gap-2.5 rounded-2xl p-2.5 text-xs transition ${
                          n.kind === 'brilliant'
                            ? n.read
                              ? 'bg-cyan-500/6'
                              : 'bg-cyan-500/14 ring-1 ring-cyan-500/30'
                            : n.read
                            ? 'bg-slate-900/2 dark:bg-white/3'
                            : 'bg-sky-500/10'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleOpenNotification(n.id, n.gameId, n.ply)}
                          className="flex flex-1 items-start gap-2.5 text-left min-w-0"
                        >
                          {n.kind === 'brilliant' ? (
                            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-cyan-600 dark:text-cyan-300" />
                          ) : (
                            <Bell className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 font-semibold">
                              <span className="truncate">{n.title}</span>
                              {!n.read && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sky-500" />}
                            </div>
                            <p className="mt-0.5 text-[11px] text-[var(--text-secondary)] leading-snug">
                              {n.body}
                            </p>
                            <div className="mt-1 text-[10px] text-[var(--text-secondary)] opacity-75">
                              {new Date(n.createdAt).toLocaleString('de-DE')}
                              {n.gameId ? ' · Klicken zum Öffnen' : ''}
                            </div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteNotification(n.id)}
                          title="Entfernen"
                          className="rounded-lg p-1 text-[var(--text-secondary)] opacity-60 hover:bg-rose-500/15 hover:text-rose-600 hover:opacity-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 min-w-0 px-4 py-4 lg:px-8 lg:py-5 max-w-[1480px] w-full mx-auto">
          {children}
        </main>
      </div>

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
