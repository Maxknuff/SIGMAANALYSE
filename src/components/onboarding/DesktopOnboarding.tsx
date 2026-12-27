import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, Cpu, Database, ShieldCheck } from 'lucide-react';
import { useDesktop } from '@/components/providers/DesktopProvider';

export const DesktopOnboarding: React.FC = () => {
  const { connectProfile, importProgress, cancelImport, stockfishStatus } = useDesktop();
  const [username, setUsername] = useState('');
  const [limit, setLimit] = useState(500);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const clean = username.trim();
    if (!clean) {
      setError('Bitte gib deinen öffentlichen Chess.com-Benutzernamen ein.');
      return;
    }
    setSubmitting(true);
    try {
      await connectProfile(clean, limit);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verbindung fehlgeschlagen.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl py-8 lg:py-14">
      <div className="glass-panel rounded-3xl p-8 sm:p-10">
        <div className="inline-flex items-center gap-2 rounded-full bg-sky-500/12 px-3 py-1 text-xs font-semibold text-sky-700 dark:text-sky-300">
          <span>SIGMA-ANALYSE Desktop · 100 % lokal auf deinem PC</span>
        </div>

        <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
          Deine letzten 500 Partien — automatisch analysiert.
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
          Gib deinen öffentlichen Chess.com-Benutzernamen ein. SIGMA-ANALYSE lädt dein Profil,
          importiert die neuesten {limit} Partien in deine lokale SQLite-Datenbank und startet
          automatisch die Hintergrundanalyse mit der nativen Stockfish-19-Engine.
        </p>

        <form onSubmit={handleSubmit} className="mt-7 space-y-4">
          <div>
            <label
              htmlFor="desktop-username"
              className="block text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]"
            >
              Chess.com-Benutzername
            </label>
            <div className="mt-1.5 flex flex-col gap-2.5 sm:flex-row">
              <input
                id="desktop-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="z. B. hikaru oder dein Benutzername"
                disabled={submitting}
                className="flex-1 rounded-2xl border border-[var(--border-subtle)] bg-white/85 px-4 py-3 text-sm font-medium outline-none transition focus:border-[var(--accent)] focus:ring-2 focus:ring-sky-500/20 disabled:opacity-60 dark:bg-slate-900/75"
              />
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[var(--accent-hover)] disabled:opacity-60"
              >
                <span>{submitting ? 'Importiere…' : 'Starten'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs text-[var(--text-secondary)]">
            <span className="font-medium">Rückwirkender Erstimport:</span>
            {[100, 250, 500].map((val) => (
              <button
                key={val}
                type="button"
                disabled={submitting}
                onClick={() => setLimit(val)}
                className={`rounded-full px-3.5 py-1 font-semibold transition ${
                  limit === val
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'bg-slate-900/6 hover:bg-slate-900/10 dark:bg-white/10'
                }`}
              >
                Letzte {val} Partien
              </button>
            ))}
          </div>

          {error && (
            <div className="rounded-2xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {importProgress.running && (
            <div className="rounded-2xl border border-sky-500/25 bg-sky-500/8 p-4 text-xs">
              <div className="flex items-center justify-between font-semibold text-sky-700 dark:text-sky-300">
                <span>{importProgress.message}</span>
                <button type="button" onClick={() => void cancelImport()} className="underline">
                  Abbrechen
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-4 text-[11px] text-[var(--text-secondary)]">
                <span>Gefunden: {importProgress.gamesFound}</span>
                <span>Importiert: {importProgress.gamesImported}</span>
              </div>
            </div>
          )}

          {stockfishStatus?.installing && (
            <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/8 p-4 text-xs">
              <div className="flex justify-between font-semibold text-emerald-700 dark:text-emerald-300">
                <span>{stockfishStatus.installMessage}</span>
                <span>{stockfishStatus.installProgress}%</span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-emerald-500/20">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all"
                  style={{ width: `${stockfishStatus.installProgress}%` }}
                />
              </div>
            </div>
          )}
        </form>

        <div className="mt-8 grid gap-4 border-t border-[var(--border-subtle)] pt-6 sm:grid-cols-3">
          <div className="flex items-start gap-2.5">
            <Cpu className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
            <div>
              <div className="text-xs font-semibold">Native Stockfish 19</div>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                Nutzt mehrere CPU-Kerne direkt im System-Tray.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <Database className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <div>
              <div className="text-xs font-semibold">Lokales SQLite</div>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                Keine Cloud-Datenbank, volle Offline-Nutzung.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
            <div>
              <div className="text-xs font-semibold">Ohne Login</div>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                Nur öffentlicher Benutzername, kein Passwort.
              </p>
            </div>
          </div>
        </div>

        <p className="mt-5 flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
          Deine Partien verlassen deinen PC nicht für externe Analyse-Server.
        </p>
      </div>
    </div>
  );
};
