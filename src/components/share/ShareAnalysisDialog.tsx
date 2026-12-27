import React, { useState } from 'react';
import { FileCode2, FileText, Printer, ShieldCheck, X } from 'lucide-react';
import type { ShareOptions, StoredAnalysis, StoredGame } from '@/types/chess';
import { buildAnnotatedPgn, buildStandaloneShareHtml } from '@/lib/share/exportGameShare';

interface Props {
  game: StoredGame;
  analysis: StoredAnalysis | null;
  onClose: () => void;
  onToast: (text: string, tone?: 'info' | 'success' | 'warning' | 'error') => void;
}

const OPTION_LABELS: Array<{ key: keyof ShareOptions; label: string }> = [
  { key: 'includeInfo', label: 'Partieinformationen (Spieler, Datum, Ergebnis, Eröffnung)' },
  { key: 'includeBoard', label: 'Interaktives Schachbrett (Vor/Zurück/Drehen)' },
  { key: 'includeMoves', label: 'Zugfolge' },
  { key: 'includeEvals', label: 'Zugbewertungen' },
  { key: 'includeBrilliants', label: 'Brilliant-Züge & Begründungen' },
  { key: 'includeCritical', label: 'Kritische Momente' },
  { key: 'includeGraph', label: 'Bewertungsgraph' },
  { key: 'includeSummary', label: 'Analysezusammenfassung' },
];

export const ShareAnalysisDialog: React.FC<Props> = ({ game, analysis, onClose, onToast }) => {
  const [options, setOptions] = useState<ShareOptions>({
    includeInfo: true,
    includeBoard: true,
    includeMoves: true,
    includeEvals: true,
    includeBrilliants: true,
    includeCritical: true,
    includeGraph: true,
    includeSummary: true,
  });
  const [busy, setBusy] = useState<string | null>(null);

  const safeName = `${game.whiteName}-vs-${game.blackName}-${game.dateIso.slice(0, 10)}`
    .replace(/[^a-zA-Z0-9_-]/g, '_');

  const toggle = (k: keyof ShareOptions) =>
    setOptions((prev) => ({ ...prev, [k]: !prev[k] }));

  const handleExportHtml = async () => {
    if (!window.sigmaApi) return;
    setBusy('html');
    try {
      const html = buildStandaloneShareHtml(game, analysis, options);
      const res = await window.sigmaApi.exportHtmlFile(html, `${safeName}.html`);
      if (res.ok) {
        onToast('Interaktive HTML-Analyse gespeichert — direkt im Browser teilbar.', 'success');
        onClose();
      } else if (res.error) {
        onToast(res.error, 'error');
      }
    } finally {
      setBusy(null);
    }
  };

  const handleExportPgn = async () => {
    if (!window.sigmaApi) return;
    setBusy('pgn');
    try {
      const pgn = buildAnnotatedPgn(game, options.includeEvals ? analysis : null);
      const res = await window.sigmaApi.exportPgnFile(pgn, `${safeName}.pgn`);
      if (res.ok) {
        onToast('Annotierte PGN-Datei gespeichert.', 'success');
        onClose();
      } else if (res.error) {
        onToast(res.error, 'error');
      }
    } finally {
      setBusy(null);
    }
  };

  const handleExportPdf = async () => {
    if (!window.sigmaApi) return;
    setBusy('pdf');
    try {
      const html = buildStandaloneShareHtml(game, analysis, { ...options, includeBoard: false });
      const res = await window.sigmaApi.exportPdfFromHtml(html, `${safeName}.pdf`);
      if (res.ok) {
        onToast('PDF-Analysebericht gespeichert.', 'success');
        onClose();
      } else if (res.error) {
        onToast(res.error, 'error');
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
      <div className="glass-panel w-full max-w-lg rounded-3xl bg-white/95 p-6 shadow-2xl dark:bg-slate-900/95 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold">Analyse teilen</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {game.whiteName} vs. {game.blackName} ({game.dateIso.slice(0, 10)})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-[var(--text-secondary)] hover:bg-slate-900/8 dark:hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-semibold text-[var(--text-secondary)]">
            Welche Inhalte sollen exportiert werden?
          </div>
          <div className="grid gap-1.5 sm:grid-cols-2 text-xs">
            {OPTION_LABELS.map(({ key, label }) => (
              <label
                key={key}
                className="flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-subtle)] px-3 py-2 hover:bg-slate-900/3 dark:hover:bg-white/5"
              >
                <input
                  type="checkbox"
                  checked={options[key]}
                  onChange={() => toggle(key)}
                />
                <span className="leading-snug">{label}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-2 pt-1 text-xs">
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void handleExportHtml()}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[var(--accent)] px-4 py-2.5 font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            <FileCode2 className="h-4 w-4" />
            {busy === 'html' ? 'Erstelle…' : 'Interaktive HTML'}
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void handleExportPgn()}
            className="glass-pill inline-flex items-center justify-center gap-1.5 rounded-2xl px-4 py-2.5 font-semibold disabled:opacity-50"
          >
            <FileText className="h-4 w-4" />
            {busy === 'pgn' ? 'Exportiere…' : 'PGN'}
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void handleExportPdf()}
            className="glass-pill inline-flex items-center justify-center gap-1.5 rounded-2xl px-4 py-2.5 font-semibold disabled:opacity-50"
          >
            <Printer className="h-4 w-4" />
            {busy === 'pdf' ? 'Drucke…' : 'PDF'}
          </button>
        </div>

        <p className="flex items-start gap-2 rounded-2xl bg-emerald-500/10 p-3 text-[11px] text-emerald-800 dark:text-emerald-200">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            <strong>Datenschutz:</strong> Exportiert werden ausschließlich Daten dieser einzelnen Partie — kein vollständiges Chess.com-Profil, keine anderen Partien und keine lokalen Einstellungen.
          </span>
        </p>
      </div>
    </div>
  );
};
