'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  Cpu,
  Download,
  RefreshCw,
  Shield,
  Trash2,
  User,
} from 'lucide-react';
import { useApp } from '@/components/providers/AppProvider';
import { exportAllDataAsJson } from '@/lib/storage/db';
import { clearStockfishCache } from '@/lib/engine/stockfishClient';
import { getMonthlyPgnDownloadUrl } from '@/lib/chesscom/client';
import type { BoardTheme, EngineTier } from '@/types/chess';

export default function SettingsPage() {
  const {
    settings,
    updateSettings,
    resetAppSettings,
    profileRecord,
    games,
    importProgress,
    connectAndImportProfile,
    startImport,
    cancelImport,
    clearAllLocalData,
    pushToast,
  } = useApp();

  const [usernameInput, setUsernameInput] = useState(settings.username);
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [fromMonth, setFromMonth] = useState('2026-01');
  const [toMonth, setToMonth] = useState(new Date().toISOString().slice(0, 7));

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setConnectError(null);
    if (!usernameInput.trim()) {
      setConnectError('Bitte gib einen Chess.com-Benutzernamen ein.');
      return;
    }
    setConnecting(true);
    try {
      await connectAndImportProfile(usernameInput.trim(), 2);
    } catch (err) {
      setConnectError(err instanceof Error ? err.message : 'Verbindung fehlgeschlagen.');
    } finally {
      setConnecting(false);
    }
  };

  const handleExportJson = async () => {
    if (!settings.username) return;
    try {
      const json = await exportAllDataAsJson(settings.username);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sigmaanalyse-backup-${settings.username}-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      pushToast('Vollständiges Backup exportiert.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Export fehlgeschlagen.', 'error');
    }
  };

  const handleExportAllPgn = () => {
    const content = games.map((g) => g.pgn).filter(Boolean).join('\n\n');
    if (!content) {
      pushToast('Keine PGN-Daten vorhanden.', 'warning');
      return;
    }
    const blob = new Blob([content], { type: 'application/x-chess-pgn;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sigmaanalyse-alle-partien-${settings.username}.pgn`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const [pgnYear, pgnMonth] = toMonth.split('-').map(Number);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Profil & Einstellungen</h1>
        <p className="text-xs text-[var(--text-secondary)]">
          Alle Daten und Einstellungen werden ausschließlich lokal in diesem Browser gespeichert (kein Cloud-Konto).
        </p>
      </div>

      {/* Chess.com Profile */}
      <section className="glass-panel rounded-3xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <User className="h-4 w-4 text-sky-600" />
          <h2 className="text-sm font-semibold">Chess.com-Profil (lokal gespeichert)</h2>
        </div>

        <form onSubmit={handleConnect} className="flex flex-col gap-2.5 sm:flex-row">
          <input
            type="text"
            value={usernameInput}
            onChange={(e) => setUsernameInput(e.target.value)}
            placeholder="Chess.com-Benutzername"
            className="flex-1 rounded-2xl border border-[var(--border-subtle)] bg-white/80 px-4 py-2.5 text-sm outline-none focus:border-[var(--accent)] dark:bg-slate-900/70"
          />
          <button
            type="submit"
            disabled={connecting}
            className="rounded-2xl bg-[var(--accent)] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            {connecting ? 'Prüfe…' : settings.username ? 'Benutzer wechseln' : 'Verbinden'}
          </button>
          {settings.username && (
            <button
              type="button"
              onClick={() => {
                updateSettings({ username: '' });
                setUsernameInput('');
              }}
              className="glass-pill rounded-2xl px-4 py-2.5 text-xs font-semibold text-[var(--text-secondary)]"
            >
              Entfernen
            </button>
          )}
        </form>

        {connectError && (
          <p className="text-xs font-medium text-rose-600">{connectError}</p>
        )}

        {profileRecord && (
          <p className="text-[11px] text-[var(--text-secondary)]">
            Aktuell geladen: <strong>{profileRecord.profile.username}</strong> ·{' '}
            {profileRecord.archives.length} verfügbare Monatsarchive · {games.length} Partien im lokalen Speicher.
          </p>
        )}
      </section>

      {/* Import Options */}
      {settings.username && (
        <section className="glass-panel rounded-3xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <RefreshCw className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-semibold">Partien importieren & aktualisieren</h2>
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            <button
              type="button"
              disabled={importProgress.running}
              onClick={() => void startImport('update')}
              className="rounded-2xl bg-[var(--accent)] px-4 py-2 font-semibold text-white disabled:opacity-45"
            >
              Neue Partien aktualisieren
            </button>
            <button
              type="button"
              disabled={importProgress.running}
              onClick={() => void startImport('latest', { maxLatestMonths: 2 })}
              className="glass-pill rounded-2xl px-4 py-2 font-semibold disabled:opacity-45"
            >
              Letzte 2 Monate
            </button>
            <button
              type="button"
              disabled={importProgress.running}
              onClick={() => void startImport('all')}
              className="glass-pill rounded-2xl px-4 py-2 font-semibold disabled:opacity-45"
            >
              Gesamte Spielhistorie
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-4 text-xs">
            <span className="font-medium text-[var(--text-secondary)]">Zeitraum:</span>
            <input
              type="month"
              value={fromMonth}
              onChange={(e) => setFromMonth(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-white/75 px-3 py-1.5 dark:bg-slate-900/60"
            />
            <span>bis</span>
            <input
              type="month"
              value={toMonth}
              onChange={(e) => setToMonth(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-white/75 px-3 py-1.5 dark:bg-slate-900/60"
            />
            <button
              type="button"
              disabled={importProgress.running}
              onClick={() => void startImport('range', { fromMonth, toMonth })}
              className="glass-pill rounded-xl px-3.5 py-1.5 font-semibold disabled:opacity-45"
            >
              Zeitraum laden
            </button>
            {Number.isFinite(pgnYear) && Number.isFinite(pgnMonth) && (
              <a
                href={getMonthlyPgnDownloadUrl(settings.username, pgnYear, pgnMonth)}
                className="inline-flex items-center gap-1 rounded-xl px-3 py-1.5 font-semibold text-[var(--accent)] hover:underline"
              >
                <Download className="h-3.5 w-3.5" />
                Monats-PGN ({toMonth})
              </a>
            )}
          </div>

          {importProgress.phase !== 'idle' && (
            <div className="rounded-2xl border border-sky-500/20 bg-sky-500/6 p-4 text-xs space-y-2">
              <div className="flex items-center justify-between font-semibold">
                <span>{importProgress.message}</span>
                {importProgress.running && (
                  <button
                    type="button"
                    onClick={cancelImport}
                    className="text-rose-600 hover:underline"
                  >
                    Abbrechen
                  </button>
                )}
              </div>
              {importProgress.archivesTotal > 0 && (
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-sky-500/15">
                  <div
                    className="h-full rounded-full bg-[var(--accent)] transition-all"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round((importProgress.archivesDone / importProgress.archivesTotal) * 100)
                      )}%`,
                    }}
                  />
                </div>
              )}
              <div className="flex flex-wrap gap-4 text-[11px] text-[var(--text-secondary)]">
                <span>Gefunden: {importProgress.gamesFound}</span>
                <span>Neu importiert: {importProgress.gamesImported}</span>
                <span>Übersprungen (Duplikate): {importProgress.gamesSkipped}</span>
                <span>Verbleibend: {importProgress.gamesRemaining}</span>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Engine Settings */}
      <section className="glass-panel rounded-3xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Cpu className="h-4 w-4 text-indigo-600" />
          <h2 className="text-sm font-semibold">Stockfish-Engine & Darstellung</h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 text-xs">
          <label className="space-y-1">
            <span className="font-medium text-[var(--text-secondary)]">Standard-Leistungsstufe</span>
            <select
              value={settings.defaultEngineTier}
              onChange={(e) => updateSettings({ defaultEngineTier: e.target.value as EngineTier })}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-white/80 px-3 py-2 font-medium dark:bg-slate-900/60"
            >
              <option value="fast">Schnelle Analyse (Lite WASM, ~1.8 MB)</option>
              <option value="strong">Starke Analyse (Voll WASM, Lazy-Download)</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="font-medium text-[var(--text-secondary)]">Brett-Farbschema</span>
            <select
              value={settings.boardTheme}
              onChange={(e) => updateSettings({ boardTheme: e.target.value as BoardTheme })}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-white/80 px-3 py-2 font-medium dark:bg-slate-900/60"
            >
              <option value="slate">Schieferblau (Modern)</option>
              <option value="wood">Warmes Holz</option>
              <option value="sage">Salbeigrün</option>
              <option value="ocean">Ozean</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="font-medium text-[var(--text-secondary)]">Tiefe (Schnelle Analyse)</span>
            <select
              value={settings.fastDepth}
              onChange={(e) => updateSettings({ fastDepth: Number(e.target.value) })}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-white/80 px-3 py-2 font-medium dark:bg-slate-900/60"
            >
              {[10, 12, 14, 16].map((d) => (
                <option key={d} value={d}>Tiefe {d}</option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="font-medium text-[var(--text-secondary)]">Tiefe (Starke Analyse)</span>
            <select
              value={settings.strongDepth}
              onChange={(e) => updateSettings({ strongDepth: Number(e.target.value) })}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-white/80 px-3 py-2 font-medium dark:bg-slate-900/60"
            >
              {[12, 14, 16, 18, 20].map((d) => (
                <option key={d} value={d}>Tiefe {d}</option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="font-medium text-[var(--text-secondary)]">Alternative Varianten (MultiPV)</span>
            <select
              value={settings.multiPv}
              onChange={(e) => updateSettings({ multiPv: Number(e.target.value) })}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-white/80 px-3 py-2 font-medium dark:bg-slate-900/60"
            >
              {[1, 2, 3, 4].map((v) => (
                <option key={v} value={v}>{v} Linie(n)</option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="font-medium text-[var(--text-secondary)]">Erscheinungsbild</span>
            <select
              value={settings.theme}
              onChange={(e) => updateSettings({ theme: e.target.value as 'light' | 'dark' | 'system' })}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-white/80 px-3 py-2 font-medium dark:bg-slate-900/60"
            >
              <option value="light">Hell</option>
              <option value="dark">Dunkel</option>
              <option value="system">Systemstandard</option>
            </select>
          </label>
        </div>

        <div className="flex flex-wrap gap-4 pt-1 text-xs">
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={settings.showCoordinates}
              onChange={(e) => updateSettings({ showCoordinates: e.target.checked })}
            />
            Koordinaten anzeigen
          </label>
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={settings.showEvalBar}
              onChange={(e) => updateSettings({ showEvalBar: e.target.checked })}
            />
            Bewertungsbalken anzeigen
          </label>
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={settings.showBestMoveArrow}
              onChange={(e) => updateSettings({ showBestMoveArrow: e.target.checked })}
            />
            Best-Move-Pfeile anzeigen
          </label>
        </div>

        <button
          type="button"
          onClick={async () => {
            await clearStockfishCache();
            pushToast('Stockfish-Browsercache geleert.', 'info');
          }}
          className="text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline"
        >
          Zwischengespeicherte Stockfish-Dateien (Cache) leeren
        </button>
      </section>

      {/* Export & Reset */}
      <section className="glass-panel rounded-3xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-slate-600" />
          <h2 className="text-sm font-semibold">Datensicherung & Datenschutz</h2>
        </div>

        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-500/25 bg-amber-500/8 p-3.5 text-xs text-amber-800 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            Deine Partien, Analysen und Trainingsdaten liegen lokal in IndexedDB/LocalStorage dieses
            Browsers. Bei einem Browserwechsel oder dem Löschen der Website-Daten gehen sie verloren —
            erstelle bei Bedarf regelmäßig einen Export.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          <button
            type="button"
            disabled={!settings.username}
            onClick={() => void handleExportJson()}
            className="glass-pill inline-flex items-center gap-1.5 rounded-2xl px-4 py-2 font-semibold disabled:opacity-45"
          >
            <Download className="h-3.5 w-3.5" />
            Backup als JSON exportieren
          </button>
          <button
            type="button"
            disabled={games.length === 0}
            onClick={handleExportAllPgn}
            className="glass-pill inline-flex items-center gap-1.5 rounded-2xl px-4 py-2 font-semibold disabled:opacity-45"
          >
            <Download className="h-3.5 w-3.5" />
            Alle Partien als PGN
          </button>
          <button
            type="button"
            onClick={() => {
              if (window.confirm('Alle importierten Partien und Analysen für diesen Benutzer löschen?')) {
                void clearAllLocalData(true);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-rose-500/12 px-4 py-2 font-semibold text-rose-700 hover:bg-rose-500/20 dark:text-rose-300"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Daten löschen
          </button>
          <button
            type="button"
            onClick={() => {
              if (window.confirm('Alle Einstellungen zurücksetzen?')) {
                resetAppSettings();
              }
            }}
            className="rounded-2xl px-4 py-2 font-semibold text-[var(--text-secondary)] hover:bg-slate-900/5"
          >
            Einstellungen zurücksetzen
          </button>
        </div>

        <div className="border-t border-[var(--border-subtle)] pt-4 text-[11px] text-[var(--text-secondary)]">
          <strong>Lizenzhinweis Stockfish:</strong> Diese Anwendung nutzt{' '}
          <a
            href="/stockfish/STOCKFISH_LICENSE.txt"
            target="_blank"
            rel="noreferrer"
            className="underline hover:text-[var(--text-primary)]"
          >
            Stockfish (GPL-3.0)
          </a>{' '}
          über das WebAssembly-Paket{' '}
          <a
            href="https://github.com/nmrugg/stockfish.js"
            target="_blank"
            rel="noreferrer"
            className="underline hover:text-[var(--text-primary)]"
          >
            stockfish.js
          </a>
          . Offizieller Stockfish-Quellcode:{' '}
          <a
            href="https://github.com/official-stockfish/Stockfish"
            target="_blank"
            rel="noreferrer"
            className="underline hover:text-[var(--text-primary)]"
          >
            github.com/official-stockfish/Stockfish
          </a>
          .
        </div>
      </section>
    </div>
  );
}
