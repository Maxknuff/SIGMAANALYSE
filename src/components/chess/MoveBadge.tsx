'use client';

import React from 'react';
import type { MoveClassification } from '@/types/chess';

const META: Record<
  MoveClassification,
  { label: string; symbol: string; bg: string; text: string; ring: string }
> = {
  best: {
    label: 'Bester Zug',
    symbol: '★',
    bg: 'bg-emerald-500/14',
    text: 'text-emerald-700 dark:text-emerald-300',
    ring: 'ring-emerald-500/25',
  },
  excellent: {
    label: 'Sehr guter Zug',
    symbol: '!',
    bg: 'bg-teal-500/14',
    text: 'text-teal-700 dark:text-teal-300',
    ring: 'ring-teal-500/25',
  },
  good: {
    label: 'Guter Zug',
    symbol: '✓',
    bg: 'bg-sky-500/12',
    text: 'text-sky-700 dark:text-sky-300',
    ring: 'ring-sky-500/20',
  },
  inaccuracy: {
    label: 'Ungenauigkeit',
    symbol: '?!',
    bg: 'bg-amber-500/15',
    text: 'text-amber-700 dark:text-amber-300',
    ring: 'ring-amber-500/25',
  },
  mistake: {
    label: 'Fehler',
    symbol: '?',
    bg: 'bg-orange-500/15',
    text: 'text-orange-700 dark:text-orange-300',
    ring: 'ring-orange-500/25',
  },
  blunder: {
    label: 'Schwerer Fehler',
    symbol: '??',
    bg: 'bg-rose-500/15',
    text: 'text-rose-700 dark:text-rose-300',
    ring: 'ring-rose-500/25',
  },
};

export function classificationMeta(c: MoveClassification) {
  return META[c];
}

export const MoveBadge: React.FC<{
  classification: MoveClassification;
  compact?: boolean;
}> = ({ classification, compact = false }) => {
  const m = META[classification];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${m.bg} ${m.text} ${m.ring}`}
      title={m.label}
    >
      <span>{m.symbol}</span>
      {!compact && <span>{m.label}</span>}
    </span>
  );
};
