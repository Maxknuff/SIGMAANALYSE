'use client';

import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, Cpu, ShieldCheck, TrendingUp } from 'lucide-react';
import { useApp } from '@/components/providers/AppProvider';

export const OnboardingCard: React.FC = () => {
  const { connectAndImportProfile, importProgress, cancelImport } = useApp();
  const [username, setUsername] = useState('');
  const [months, setMonths] = useState(2);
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
      await connectAndImportProfile(clean, months);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Verbindung zu Chess.com fehlgeschlagen.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl py-6 lg:py-12">
      <div className="glass-panel rounded-3xl p-6 sm:p-10">
        <div className="inline-flex items-center gap-2 rounded-full bg-sky-500/10 px-3 py-1 text-xs font-semibold text-sky-700 dark:text-sky-300">
          <span>100 % kostenlos · Stockfish lokal im Browser</span>
        </div>

        <h1 className="mt-4 text-3xl font-bold tracking-tight text-[var(--text-primary)] sm:text-4xl">
          Verstehe deine eigenen Schachpartien.
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
          Gib deinen öffentlichen Chess.com-Benutzernamen ein. SIGMAANALYSE lädt dein Profil,
          importiert deine Partien und analysiert sie direkt in deinem Browser mit Stockfish —
          ohne Passwort, ohne Abo und ohne kostenpflichtige Server.
        </p>

        <form onSubmit={handleSubmit} className="mt-7 space-y-4">
          <div>
            <label
              htmlFor="onboarding-username"
              className="block text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]"
            >
              Chess.com-Benutzername
            </label>
            <div className="mt-1.5 flex flex-col gap-2.5 sm:flex-row">
              <input
                id="onboarding-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="z. B. hikaru oder dein Benutzername"
                autoComplete="username"
                disabled={submitting}
                className="flex-1 rounded-2xl border border-[var(--border-subtle)] bg-white/80 px-4 py-3 text-sm font-medium outline-none transition focus:border-[var(--accent)] focus:ring-2 focus:ring-sky-500/20 disabled:opacity-60 dark:bg-slate-900/70"
              />
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[var(--accent-hover)] disabled:opacity-60"
              >
                <span>{submitting ? 'Lade…' : 'Starten'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)]">
            <span className="font-medium">Erstimport:</span>
            {[
              { val: 1, label: 'Letzter Monat' },
              { val: 2, label: 'Letzte 2 Monate' },
              { val: 6, label: 'Letzte 6 Monate' },
            ].map((opt) => (
              <button
                key={opt.val}
                type="button"
                disabled={submitting}
                onClick={() => setMonths(opt.val)}
                className={`rounded-full px-3 py-1 font-medium transition ${
                  months === opt.val
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'bg-slate-900/5 hover:bg-slate-900/10 dark:bg-white/10'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {error && (
            <div className="rounded-2xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {importProgress.running && (
            <div className="rounded-2xl border border-sky-500/20 bg-sky-500/8 p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-sky-700 dark:text-sky-300">
                <span>{importProgress.message}</span>
                <button
                  type="button"
                  onClick={cancelImport}
                  className="underline hover:opacity-80"
                >
                  Abbrechen
                </button>
              </div>
              {importProgress.archivesTotal > 0 && (
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-sky-500/15">
                  <div
                    className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round(
                          (importProgress.archivesDone / Math.max(1, importProgress.archivesTotal)) * 100
                        )
                      )}%`,
                    }}
                  />
                </div>
              )}
              <div className="mt-2 flex flex-wrap gap-4 text-[11px] text-[var(--text-secondary)]">
                <span>Gefunden: {importProgress.gamesFound}</span>
                <span>Importiert: {importProgress.gamesImported}</span>
              </div>
            </div>
          )}
        </form>

        <div className="mt-8 grid gap-4 border-t border-[var(--border-subtle)] pt-6 sm:grid-cols-3">
          <div className="flex items-start gap-2.5">
            <Cpu className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
            <div>
              <div className="text-xs font-semibold">Lokale Engine</div>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                Stockfish WASM läuft direkt auf deinem Gerät.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <TrendingUp className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <div>
              <div className="text-xs font-semibold">Echte Daten</div>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                Rating-Verlauf, Eröffnungen und Fehler aus deinen Partien.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
            <div>
              <div className="text-xs font-semibold">Ohne Konto</div>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                Alles wird lokal in deinem Browser gespeichert.
              </p>
            </div>
          </div>
        </div>

        <p className="mt-5 flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
          Kein Passwort nötig. Dein Benutzername ist jederzeit änderbar und wird nur lokal gespeichert.
        </p>
      </div>
    </div>
  );
};
