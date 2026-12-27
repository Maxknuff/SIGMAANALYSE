'use client';

import React from 'react';
import type { MoveClassification } from '@/types/chess';

const META: Record<
  MoveClassification,
  { label: string; shortLabel: string; symbol: string; bg: string; text: string; ring: string; barColor: string }
> = {
  brilliant: {
    label: 'Brilliant',
    shortLabel: 'Brilliant',
    symbol: '!!',
    bg: 'bg-cyan-500/18',
    text: 'text-cyan-700 dark:text-cyan-300',
    ring: 'ring-cyan-500/35',
    barColor: '#06b6d4',
  },
  best: {
    label: 'Bester Zug',
    shortLabel: 'Bester',
    symbol: '★',
    bg: 'bg-emerald-500/14',
    text: 'text-emerald-700 dark:text-emerald-300',
    ring: 'ring-emerald-500/25',
    barColor: '#10b981',
  },
  excellent: {
    label: 'Sehr guter Zug',
    shortLabel: 'Sehr gut',
    symbol: '!',
    bg: 'bg-teal-500/14',
    text: 'text-teal-700 dark:text-teal-300',
    ring: 'ring-teal-500/25',
    barColor: '#14b8a6',
  },
  good: {
    label: 'Guter Zug',
    shortLabel: 'Gut',
    symbol: '✓',
    bg: 'bg-sky-500/12',
    text: 'text-sky-700 dark:text-sky-300',
    ring: 'ring-sky-500/20',
    barColor: '#0ea5e9',
  },
  ok: {
    label: 'Okay',
    shortLabel: 'Okay',
    symbol: '○',
    bg: 'bg-slate-500/12',
    text: 'text-slate-700 dark:text-slate-300',
    ring: 'ring-slate-500/20',
    barColor: '#94a3b8',
  },
  inaccuracy: {
    label: 'Ungenauigkeit',
    shortLabel: 'Ungenau',
    symbol: '?!',
    bg: 'bg-amber-500/15',
    text: 'text-amber-700 dark:text-amber-300',
    ring: 'ring-amber-500/25',
    barColor: '#f59e0b',
  },
  mistake: {
    label: 'Fehler',
    shortLabel: 'Fehler',
    symbol: '?',
    bg: 'bg-orange-500/15',
    text: 'text-orange-700 dark:text-orange-300',
    ring: 'ring-orange-500/25',
    barColor: '#f97316',
  },
  blunder: {
    label: 'Blunder',
    shortLabel: 'Blunder',
    symbol: '??',
    bg: 'bg-rose-500/15',
    text: 'text-rose-700 dark:text-rose-300',
    ring: 'ring-rose-500/25',
    barColor: '#ef4444',
  },
};

export const CLASSIFICATION_ORDER: MoveClassification[] = [
  'brilliant',
  'best',
  'excellent',
  'good',
  'ok',
  'inaccuracy',
  'mistake',
  'blunder',
];

export function classificationMeta(c: MoveClassification) {
  return META[c];
}

export const MoveBadge: React.FC<{
  classification: MoveClassification;
  compact?: boolean;
}> = ({ classification, compact = false }) => {
  const m = META[classification];
  // Brilliant is ALWAYS spelled out in full text as required!
  const alwaysSpell = classification === 'brilliant';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${m.bg} ${m.text} ${m.ring}`}
      title={m.label}
    >
      {alwaysSpell ? (
        <span>Brilliant</span>
      ) : (
        <>
          <span>{m.symbol}</span>
          {!compact && <span>{m.label}</span>}
        </>
      )}
    </span>
  );
};
