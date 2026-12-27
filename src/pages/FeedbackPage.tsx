import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCopy,
  FileArchive,
  FileCode2,
  FileText,
  MessageSquarePlus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { useDesktop } from '@/components/providers/DesktopProvider';
import type {
  DiagnosticBundle,
  FeedbackCategory,
  FeedbackReport,
  FeedbackStatus,
} from '@/types/chess';

const CATEGORY_LABELS: Record<FeedbackCategory, string> = {
  import: 'Importproblem',
  crash: 'Absturz',
  performance: 'Performance',
  stockfish: 'Stockfish / Engine',
  training: 'Training',
  statistics: 'Statistiken',
  ui: 'Benutzeroberfläche',
  suggestion: 'Verbesserungsvorschlag',
  other: 'Sonstiges',
};

const STATUS_BADGE: Record<FeedbackStatus, { label: string; cls: string }> = {
  open: { label: 'Offen', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' },
  exported: { label: 'Exportiert', cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300' },
  resolved: { label: 'Behoben', cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' },
};

export const FeedbackPage: React.FC = () => {
  const { pushToast } = useDesktop();
  const [category, setCategory] = useState<FeedbackCategory>('import');
  const [description, setDescription] = useState('');
  const [redactUsername, setRedactUsername] = useState(true);
  const [previewBundle, setPreviewBundle] = useState<DiagnosticBundle | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reports, setReports] = useState<FeedbackReport[]>([]);

  const loadReports = async () => {
    const list = await window.sigmaApi?.getFeedbackReports();
    if (list) setReports(list);
  };

  useEffect(() => {
    void loadReports();
  }, []);

  const handleGeneratePreview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!window.sigmaApi) return;
    if (!description.trim()) {
      pushToast('Bitte beschreibe kurz das Problem oder deinen Vorschlag.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const { bundle } = await window.sigmaApi.createFeedbackReport({
        category,
        description: description.trim(),
        redactUsername,
      });
      setPreviewBundle(bundle);
      setConfirmed(false);
      await loadReports();
      pushToast('Diagnosebericht lokal erstellt — bitte Vorschau prüfen und Export bestätigen.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Bericht konnte nicht erstellt werden.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const requireConfirm = (): boolean => {
    if (!previewBundle) return false;
    if (!confirmed) {
      pushToast('Bitte bestätige zuerst die Datenschutzkontrolle über das Kontrollkästchen.', 'warning');
      return false;
    }
    return true;
  };

  const handleExportZip = async () => {
    if (!requireConfirm() || !previewBundle || !window.sigmaApi) return;
    const res = await window.sigmaApi.exportDiagnosticZip(previewBundle);
    if (res.ok) {
      pushToast('Diagnose-ZIP gespeichert (inkl. JSON, Markdown & Logs).', 'success');
      await loadReports();
    } else if (res.error) pushToast(res.error, 'error');
  };

  const handleExportJson = async () => {
    if (!requireConfirm() || !previewBundle || !window.sigmaApi) return;
    const res = await window.sigmaApi.exportDiagnosticJson(previewBundle);
    if (res.ok) {
      pushToast('Diagnose-JSON gespeichert.', 'success');
      await loadReports();
    } else if (res.error) pushToast(res.error, 'error');
  };

  const handleExportMd = async () => {
    if (!requireConfirm() || !previewBundle || !window.sigmaApi) return;
    const res = await window.sigmaApi.exportDiagnosticMarkdown(previewBundle);
    if (res.ok) {
      pushToast('Diagnose-Markdown gespeichert.', 'success');
      await loadReports();
    } else if (res.error) pushToast(res.error, 'error');
  };

  const handleCopyClipboard = async () => {
    if (!requireConfirm() || !previewBundle) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(previewBundle, null, 2));
      pushToast('Diagnosebericht in die Zwischenablage kopiert.', 'success');
    } catch {
      pushToast('Kopieren in Zwischenablage fehlgeschlagen.', 'error');
    }
  };

  const handleImportResult = async () => {
    const res = await window.sigmaApi?.importFeedbackResultJson();
    if (!res || res.cancelled) return;
    if (res.ok) {
      await loadReports();
      pushToast(`${res.count ?? 0} Rückmeldung(en) aus Ergebnisbericht aktualisiert.`, 'success');
    } else if (res.error) {
      pushToast(res.error, 'error');
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <MessageSquarePlus className="h-6 w-6 text-sky-600" /> Feedback & Diagnose
        </h1>
        <p className="text-xs text-[var(--text-secondary)]">
          Erstelle lokale Fehler- & Diagnoseberichte (ZIP, JSON, Markdown) zur Weitergabe an spätere Coding-Sitzungen. Es wird nichts ohne deine Zustimmung nach außen übertragen.
        </p>
      </div>

      {/* Create Feedback & Auto-Diagnostics */}
      <form onSubmit={handleGeneratePreview} className="glass-panel rounded-3xl p-6 space-y-4 text-xs">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1">
            <span className="font-semibold text-[var(--text-secondary)]">Kategorie</span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as FeedbackCategory)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-white/85 px-3 py-2 font-medium dark:bg-slate-900/70"
            >
              {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-end pb-2 gap-2">
            <input
              type="checkbox"
              checked={redactUsername}
              onChange={(e) => setRedactUsername(e.target.checked)}
            />
            <span>Chess.com-Benutzernamen schwärzen (<code>PLAYER_REDACTED</code>)</span>
          </label>
        </div>

        <label className="block space-y-1">
          <span className="font-semibold text-[var(--text-secondary)]">Beschreibung</span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={4}
            placeholder="z. B. Der Import bricht nach 530 Partien ab…"
            className="w-full rounded-2xl border border-[var(--border-subtle)] bg-white/85 p-3 outline-none focus:border-[var(--accent)] dark:bg-slate-900/70"
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-300">
            <ShieldCheck className="h-4 w-4" />
            Keine Passwörter, Tokens oder privaten PGNs enthalten.
          </span>
          <button
            type="submit"
            disabled={busy}
            className="rounded-2xl bg-[var(--accent)] px-5 py-2 font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            {busy ? 'Sammle Diagnosedaten…' : 'Diagnosebericht erstellen & prüfen'}
          </button>
        </div>
      </form>

      {/* Preview & Export with explicit privacy confirmation */}
      {previewBundle && (
        <section className="glass-panel rounded-3xl p-6 space-y-4 text-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold">Vorschau vor dem Export ({previewBundle.reportId})</h2>
            <span className="rounded-full bg-slate-500/12 px-2.5 py-0.5 font-mono text-[10px]">
              v{previewBundle.appVersion} · {previewBundle.gitCommit}
            </span>
          </div>

          <pre className="max-h-72 overflow-auto rounded-2xl bg-slate-950 p-4 font-mono text-[11px] text-slate-200">
            {JSON.stringify(previewBundle, null, 2)}
          </pre>

          <label className="flex items-start gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] text-amber-900 dark:text-amber-100">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              Ich habe die Vorschau geprüft und bestätige den lokalen Export dieses Diagnoseberichts. (Es erfolgt keine Übertragung an externe Server.)
            </span>
          </label>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!confirmed}
              onClick={() => void handleExportZip()}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-[var(--accent)] px-4 py-2 font-semibold text-white disabled:opacity-45"
            >
              <FileArchive className="h-4 w-4" /> Als ZIP exportieren
            </button>
            <button
              type="button"
              disabled={!confirmed}
              onClick={() => void handleExportJson()}
              className="glass-pill inline-flex items-center gap-1.5 rounded-2xl px-4 py-2 font-semibold disabled:opacity-45"
            >
              <FileCode2 className="h-4 w-4" /> JSON
            </button>
            <button
              type="button"
              disabled={!confirmed}
              onClick={() => void handleExportMd()}
              className="glass-pill inline-flex items-center gap-1.5 rounded-2xl px-4 py-2 font-semibold disabled:opacity-45"
            >
              <FileText className="h-4 w-4" /> Markdown
            </button>
            <button
              type="button"
              disabled={!confirmed}
              onClick={() => void handleCopyClipboard()}
              className="glass-pill inline-flex items-center gap-1.5 rounded-2xl px-4 py-2 font-semibold disabled:opacity-45"
            >
              <ClipboardCopy className="h-4 w-4" /> Kopieren
            </button>
          </div>
        </section>
      )}

      {/* Local Feedback History */}
      <section className="glass-panel rounded-3xl p-6 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold">Lokaler Feedbackverlauf ({reports.length})</h2>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handleImportResult()}
              className="glass-pill inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-semibold"
            >
              <Upload className="h-3.5 w-3.5" /> Ergebnisbericht einlesen (JSON)
            </button>
            <button
              type="button"
              onClick={() => void loadReports()}
              className="glass-pill inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5"
              title="Aktualisieren"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {reports.length === 0 ? (
          <p className="py-6 text-center text-[var(--text-secondary)]">
            Noch keine lokalen Feedbackberichte erstellt.
          </p>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {reports.map((r) => {
              const badge = STATUS_BADGE[r.status];
              return (
                <div key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}>
                        {badge.label}
                      </span>
                      <span className="font-semibold">{CATEGORY_LABELS[r.category]}</span>
                      <span className="font-mono text-[10px] text-[var(--text-secondary)]">
                        v{r.appVersion} · {new Date(r.createdAt).toLocaleString('de-DE')}
                      </span>
                    </div>
                    <p className="mt-1 text-[var(--text-secondary)]">{r.description}</p>
                    {r.resolutionNote && (
                      <p className="mt-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                        Lösung{r.resolvedInVersion ? ` (v${r.resolvedInVersion})` : ''}: {r.resolutionNote}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    {r.status !== 'resolved' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await window.sigmaApi?.updateFeedbackStatus(r.id, 'resolved');
                          await loadReports();
                        }}
                        title="Als behoben markieren"
                        className="rounded-xl p-1.5 text-emerald-600 hover:bg-emerald-500/12"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        await window.sigmaApi?.deleteFeedbackReport(r.id);
                        await loadReports();
                      }}
                      title="Löschen"
                      className="rounded-xl p-1.5 text-[var(--text-secondary)] hover:bg-rose-500/12 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
