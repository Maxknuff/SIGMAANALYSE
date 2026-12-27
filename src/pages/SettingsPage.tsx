import React, { useEffect, useState } from 'react';
import {
  Cpu,
  Database,
  Download,
  FolderOpen,
  Monitor,
  RefreshCw,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import { useDesktop } from '@/components/providers/DesktopProvider';
import type { BoardTheme, ResourceProfile } from '@/types/chess';

const RESOURCE_LABELS: Record<ResourceProfile, { title: string; desc: string }> = {
  quiet: { title: 'Energiesparend', desc: '1 Thread · ~5 % Gesamt-CPU' },
  balanced: { title: 'Ausgewogen', desc: '1 Thread · ~10 % CPU (Standard)' },
  fast: { title: 'Schnell', desc: 'Bis 2 Threads · ~25 % CPU' },
  max: { title: 'Maximal', desc: 'Hohe CPU-Leistung (Opt-in)' },
  custom: { title: 'Manuell', desc: 'Eigene Grenzwerte' },
};

export const SettingsPage: React.FC = () => {
  const {
    settings,
    updateSettings,
    resetSettings,
    systemResources,
    stockfishStatus,
    ensureStockfish,
    connectProfile,
    importGames,
    importProgress,
    cancelImport,
    clearAllData,
    pushToast,
  } = useDesktop();

  const [usernameInput, setUsernameInput] = useState(settings.username);
  const [connecting, setConnecting] = useState(false);
  const [paths, setPaths] = useState<{ dbPath: string; userDataDir: string; stockfishDir: string } | null>(null);

  useEffect(() => {
    setUsernameInput(settings.username);
  }, [settings.username]);

  useEffect(() => {
    void window.sigmaApi?.getPathsInfo().then(setPaths);
  }, []);

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!usernameInput.trim()) return;
    setConnecting(true);
    try {
      await connectProfile(usernameInput.trim(), settings.backfillLimit);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Verbindung fehlgeschlagen.', 'error');
    } finally {
      setConnecting(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Einstellungen & Engine</h1>
        <p className="text-xs text-[var(--text-secondary)]">
          Konfiguriere Chess.com-Import, native Stockfish-19-Leistung, System-Tray, Dark Mode und lokale SQLite-Backups.
        </p>
      </div>

      {/* Chess.com Account */}
      <section className="glass-panel rounded-3xl p-6 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <User className="h-4 w-4 text-sky-600" /> Chess.com-Benutzername & 500-Partien-Import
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
            className="rounded-2xl bg-[var(--accent)] px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-50"
          >
            {connecting ? 'Prüfe…' : 'Speichern & Importieren'}
          </button>
        </form>

        <div className="grid gap-3 sm:grid-cols-3 text-xs">
          <label className="space-y-1">
            <span className="text-[var(--text-secondary)]">Rückwirkendes Limit</span>
            <input
              type="number"
              min={10}
              max={2000}
              value={settings.backfillLimit}
              onChange={(e) => void updateSettings({ backfillLimit: Number(e.target.value) })}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-white/80 px-3 py-2 font-medium dark:bg-slate-900/65"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[var(--text-secondary)]">Automatik-Modus</span>
            <select
              value={settings.autoMode}
              onChange={(e) => void updateSettings({ autoMode: e.target.value as 'watch_new' | 'backfill_then_watch' })}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-white/80 px-3 py-2 font-medium dark:bg-slate-900/65"
            >
              <option value="backfill_then_watch">Modus B → A (500 rückwirkend, dann neu)</option>
              <option value="watch_new">Modus A (nur neue Partien)</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[var(--text-secondary)]">Sync-Intervall (Minuten)</span>
            <input
              type="number"
              min={5}
              max={240}
              value={settings.autoCheckIntervalMinutes}
              onChange={(e) => void updateSettings({ autoCheckIntervalMinutes: Number(e.target.value) })}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-white/80 px-3 py-2 font-medium dark:bg-slate-900/65"
            />
          </label>
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          <button type="button" disabled={importProgress.running || !settings.username} onClick={() => void importGames({ mode: 'update' })} className="rounded-xl bg-[var(--accent)] px-4 py-2 font-semibold text-white disabled:opacity-45">
            Neue Partien aktualisieren
          </button>
          <button type="button" disabled={importProgress.running || !settings.username} onClick={() => void importGames({ mode: 'backfill', limit: settings.backfillLimit })} className="glass-pill rounded-xl px-4 py-2 font-semibold disabled:opacity-45">
            Letzte {settings.backfillLimit} nachladen
          </button>
          <button type="button" disabled={importProgress.running || !settings.username} onClick={() => void importGames({ mode: 'all' })} className="glass-pill rounded-xl px-4 py-2 font-semibold disabled:opacity-45">
            Gesamte Historie importieren
          </button>
          {importProgress.running && (
            <button type="button" onClick={() => void cancelImport()} className="rounded-xl bg-rose-500/15 px-3 py-2 font-semibold text-rose-600">
              Abbrechen
            </button>
          )}
        </div>
        {importProgress.phase !== 'idle' && (
          <p className="text-[11px] text-[var(--text-secondary)]">
            Status: {importProgress.message} (Gefunden: {importProgress.gamesFound} · Neu: {importProgress.gamesImported} · Duplikate: {importProgress.gamesSkipped})
          </p>
        )}
      </section>

      {/* Native Stockfish & Resources */}
      <section className="glass-panel rounded-3xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Cpu className="h-4 w-4 text-emerald-600" /> Stockfish 19 (Nativ) & Ressourcenverwaltung
          </div>
          <button
            type="button"
            disabled={stockfishStatus?.installing}
            onClick={() => void ensureStockfish(Boolean(stockfishStatus?.installed))}
            className="glass-pill inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold disabled:opacity-45"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${stockfishStatus?.installing ? 'animate-spin' : ''}`} />
            {stockfishStatus?.installed ? 'Engine neu prüfen/updaten' : 'Stockfish installieren'}
          </button>
        </div>

        <div className="rounded-2xl bg-slate-900/4 p-3.5 text-xs dark:bg-white/6">
          <div><strong>Status:</strong> {stockfishStatus?.installed ? `Installiert — ${stockfishStatus.version}` : stockfishStatus?.installMessage || 'Nicht installiert'}</div>
          {systemResources && (
            <div className="mt-1 text-[11px] text-[var(--text-secondary)]">
              Erkannte Hardware: {systemResources.cpuCores} logische CPU-Threads · {Math.round(systemResources.totalRamMb / 1024)} GB RAM · {systemResources.cpuModel}
            </div>
          )}
        </div>

        {/* Resource Profiles */}
        <div>
          <div className="mb-2 text-xs font-semibold text-[var(--text-secondary)]">
            Ressourcenprofil (begrenzt ausschließlich Stockfish, nicht die Oberfläche)
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 text-xs">
            {(['quiet', 'balanced', 'fast', 'max', 'custom'] as ResourceProfile[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => {
                  const cpu = p === 'quiet' ? 5 : p === 'balanced' ? 10 : p === 'fast' ? 25 : p === 'max' ? 100 : settings.cpuLimitPercent;
                  const thr = p === 'quiet' || p === 'balanced' ? 1 : p === 'fast' ? Math.min(2, systemResources?.cpuCores ?? 2) : p === 'max' ? Math.max(1, (systemResources?.cpuCores ?? 4) - 1) : settings.engineThreads;
                  const hash = p === 'quiet' ? 64 : p === 'balanced' ? 128 : p === 'fast' ? 256 : p === 'max' ? 512 : settings.engineHashMb;
                  void updateSettings({
                    resourceProfile: p,
                    cpuLimitPercent: cpu,
                    engineThreads: thr,
                    engineHashMb: hash,
                  });
                }}
                className={`rounded-2xl border p-2.5 text-left transition ${
                  settings.resourceProfile === p
                    ? 'border-[var(--accent)] bg-sky-500/12'
                    : 'border-[var(--border-subtle)] bg-white/50 dark:bg-slate-900/40'
                }`}
              >
                <div className="font-semibold">{RESOURCE_LABELS[p].title}</div>
                <div className="mt-0.5 text-[10px] text-[var(--text-secondary)]">{RESOURCE_LABELS[p].desc}</div>
              </button>
            ))}
          </div>
        </div>

        {/* True CPU Limit Slider */}
        <div className="rounded-2xl bg-slate-900/4 p-3.5 text-xs dark:bg-white/6">
          <div className="flex items-center justify-between">
            <span className="font-semibold">Stockfish CPU-Grenzwert (% der gesamten PC-Leistung)</span>
            <span className="font-mono font-bold text-sky-600">≤ {settings.cpuLimitPercent} %</span>
          </div>
          <input
            type="range"
            min={5}
            max={100}
            step={5}
            value={settings.cpuLimitPercent}
            onChange={(e) =>
              void updateSettings({
                resourceProfile: 'custom',
                cpuLimitPercent: Number(e.target.value),
              })
            }
            className="mt-2 w-full accent-sky-600"
          />
          <p className="mt-1 text-[10px] text-[var(--text-secondary)]">
            Standardwert: 10 %. Wird über niedrige Windows-Prozesspriorität und exakte Duty-Cycle-Pausen zwischen den Stellungen durchgesetzt.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 text-xs">
          <label className="space-y-1">
            <span className="text-[var(--text-secondary)]">Tiefe (Erst-Analyse)</span>
            <input type="number" min={7} max={14} value={settings.quickDepth ?? 10} onChange={(e) => void updateSettings({ quickDepth: Number(e.target.value) })} className="w-full rounded-xl border border-[var(--border-subtle)] bg-white/80 px-3 py-2 dark:bg-slate-900/65" />
          </label>
          <label className="space-y-1">
            <span className="text-[var(--text-secondary)]">Tiefe (Vertiefend)</span>
            <input type="number" min={12} max={24} value={settings.engineDepth} onChange={(e) => void updateSettings({ engineDepth: Number(e.target.value) })} className="w-full rounded-xl border border-[var(--border-subtle)] bg-white/80 px-3 py-2 dark:bg-slate-900/65" />
          </label>
          <label className="space-y-1">
            <span className="text-[var(--text-secondary)]">Suchzeit (ms, 0=Tiefe)</span>
            <input type="number" min={0} max={30000} step={250} value={settings.engineMoveTimeMs} onChange={(e) => void updateSettings({ engineMoveTimeMs: Number(e.target.value) })} className="w-full rounded-xl border border-[var(--border-subtle)] bg-white/80 px-3 py-2 dark:bg-slate-900/65" />
          </label>
          <label className="space-y-1">
            <span className="text-[var(--text-secondary)]">Threads (Std: 1)</span>
            <input type="number" min={1} max={systemResources?.cpuCores ?? 32} value={settings.engineThreads} onChange={(e) => void updateSettings({ resourceProfile: 'custom', engineThreads: Number(e.target.value) })} className="w-full rounded-xl border border-[var(--border-subtle)] bg-white/80 px-3 py-2 dark:bg-slate-900/65" />
          </label>
          <label className="space-y-1">
            <span className="text-[var(--text-secondary)]">Hash (MB)</span>
            <input type="number" min={32} max={4096} step={32} value={settings.engineHashMb} onChange={(e) => void updateSettings({ resourceProfile: 'custom', engineHashMb: Number(e.target.value) })} className="w-full rounded-xl border border-[var(--border-subtle)] bg-white/80 px-3 py-2 dark:bg-slate-900/65" />
          </label>
        </div>

        <label className="inline-flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={settings.enableDeepPass !== false}
            onChange={(e) => void updateSettings({ enableDeepPass: e.target.checked })}
          />
          Nach Schnell-Analysen automatisch Phase 3 (vertiefende Analyse mit niedriger Priorität) ausführen
        </label>
      </section>

      {/* Appearance & Desktop Tray */}
      <section className="glass-panel rounded-3xl p-6 space-y-4 text-xs">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Monitor className="h-4 w-4 text-indigo-600" /> Darstellung, Dark Mode & Hintergrundbetrieb
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="space-y-1">
            <span className="text-[var(--text-secondary)]">Farbschema</span>
            <select value={settings.theme} onChange={(e) => void updateSettings({ theme: e.target.value as 'light' | 'dark' | 'system' })} className="w-full rounded-xl border border-[var(--border-subtle)] bg-white/80 px-3 py-2 dark:bg-slate-900/65">
              <option value="light">Hell</option>
              <option value="dark">Dunkel</option>
              <option value="system">Systemstandard</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[var(--text-secondary)]">Schachbrett-Theme</span>
            <select value={settings.boardTheme} onChange={(e) => void updateSettings({ boardTheme: e.target.value as BoardTheme })} className="w-full rounded-xl border border-[var(--border-subtle)] bg-white/80 px-3 py-2 dark:bg-slate-900/65">
              <option value="slate">Schieferblau</option>
              <option value="wood">Warmes Holz</option>
              <option value="sage">Salbeigrün</option>
              <option value="ocean">Ozean</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[var(--text-secondary)]">MultiPV-Varianten</span>
            <select value={settings.multiPv} onChange={(e) => void updateSettings({ multiPv: Number(e.target.value) })} className="w-full rounded-xl border border-[var(--border-subtle)] bg-white/80 px-3 py-2 dark:bg-slate-900/65">
              {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} Linie(n)</option>)}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap gap-4 pt-1">
          <label className="inline-flex items-center gap-2"><input type="checkbox" checked={settings.minimizeToTray} onChange={(e) => void updateSettings({ minimizeToTray: e.target.checked })} /> Beim Schließen in System-Tray minimieren</label>
          <label className="inline-flex items-center gap-2"><input type="checkbox" checked={settings.launchAtStartup} onChange={(e) => void updateSettings({ launchAtStartup: e.target.checked })} /> Mit Windows starten (optional)</label>
          <label className="inline-flex items-center gap-2"><input type="checkbox" checked={settings.autoCheckNewGames} onChange={(e) => void updateSettings({ autoCheckNewGames: e.target.checked })} /> Automatisch auf neue Chess.com-Partien prüfen</label>
          <label className="inline-flex items-center gap-2"><input type="checkbox" checked={settings.showEvalBar} onChange={(e) => void updateSettings({ showEvalBar: e.target.checked })} /> Bewertungsbalken</label>
          <label className="inline-flex items-center gap-2"><input type="checkbox" checked={settings.showBestMoveArrow} onChange={(e) => void updateSettings({ showBestMoveArrow: e.target.checked })} /> Best-Move-Pfeile</label>
          <label className="inline-flex items-center gap-2"><input type="checkbox" checked={settings.showCoordinates} onChange={(e) => void updateSettings({ showCoordinates: e.target.checked })} /> Koordinaten</label>
        </div>
      </section>

      {/* Database, Backups & Licenses */}
      <section className="glass-panel rounded-3xl p-6 space-y-4 text-xs">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Database className="h-4 w-4 text-slate-600" /> Lokale SQLite-Datenbank & Backups
        </div>

        {paths && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-900/4 p-3.5 text-[11px] dark:bg-white/6">
            <div className="min-w-0">
              <div className="truncate font-mono">{paths.dbPath}</div>
            </div>
            <button type="button" onClick={() => void window.sigmaApi?.openPathInExplorer(paths.userDataDir)} className="glass-pill inline-flex items-center gap-1 rounded-xl px-3 py-1.5 font-semibold">
              <FolderOpen className="h-3.5 w-3.5" /> Ordner öffnen
            </button>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={async () => {
              const r = await window.sigmaApi?.backupDatabase();
              if (r?.ok) pushToast('SQLite-Backup gespeichert.', 'success');
              else if (r?.error) pushToast(r.error, 'error');
            }}
            className="glass-pill inline-flex items-center gap-1.5 rounded-xl px-4 py-2 font-semibold"
          >
            <Download className="h-3.5 w-3.5" /> Datenbank sichern (.sqlite)
          </button>
          <button
            type="button"
            onClick={async () => {
              if (window.confirm('Backup wiederherstellen? Die Anwendung startet danach neu.')) {
                const r = await window.sigmaApi?.restoreDatabase();
                if (r?.error) pushToast(r.error, 'error');
              }
            }}
            className="glass-pill inline-flex items-center gap-1.5 rounded-xl px-4 py-2 font-semibold"
          >
            <Upload className="h-3.5 w-3.5" /> Backup wiederherstellen
          </button>
          <button
            type="button"
            onClick={async () => {
              const r = await window.sigmaApi?.exportAllJson();
              if (r?.ok) pushToast('JSON-Export gespeichert.', 'success');
            }}
            className="glass-pill inline-flex items-center gap-1.5 rounded-xl px-4 py-2 font-semibold"
          >
            <Download className="h-3.5 w-3.5" /> Analysen als JSON
          </button>
          <button
            type="button"
            onClick={() => {
              if (window.confirm('Alle lokalen Partien, Analysen und Warteschlangeneinträge löschen?')) {
                void clearAllData(true);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500/12 px-4 py-2 font-semibold text-rose-700 dark:text-rose-300"
          >
            <Trash2 className="h-3.5 w-3.5" /> Daten zurücksetzen
          </button>
          <button type="button" onClick={() => void resetSettings()} className="rounded-xl px-3 py-2 font-semibold text-[var(--text-secondary)]">
            Einstellungen zurücksetzen
          </button>
        </div>

        <p className="border-t border-[var(--border-subtle)] pt-3 text-[11px] text-[var(--text-secondary)]">
          <strong>Lizenzhinweis:</strong> Nutzt offizielles Stockfish (GPL-3.0,{' '}
          <button type="button" onClick={() => void window.sigmaApi?.openExternalUrl('https://github.com/official-stockfish/Stockfish')} className="underline">
            github.com/official-stockfish/Stockfish
          </button>
          ). Alle Analysedaten bleiben lokal auf deinem PC.
        </p>
      </section>
    </div>
  );
};
