'use client';

import React, { useMemo } from 'react';
import {
  Area,
  AreaChart,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AnalyzedMove } from '@/types/chess';
import { formatScore, scoreToChartValue } from '@/lib/chess/evalMath';

interface EvalChartProps {
  moves: AnalyzedMove[];
  selectedPly: number;
  onSelectPly: (ply: number) => void;
}

interface ChartPoint {
  ply: number;
  label: string;
  evalVal: number;
  scoreText: string;
  san: string;
  classification?: string;
  isBlunder?: boolean;
  isMistake?: boolean;
  isUserMove?: boolean;
}

export const EvalChart: React.FC<EvalChartProps> = ({ moves, selectedPly, onSelectPly }) => {
  const data = useMemo<ChartPoint[]>(() => {
    if (moves.length === 0) return [];
    const points: ChartPoint[] = [
      {
        ply: 0,
        label: 'Start',
        evalVal: scoreToChartValue(moves[0].evalBefore),
        scoreText: formatScore(moves[0].evalBefore),
        san: 'Startstellung',
      },
    ];
    for (const m of moves) {
      points.push({
        ply: m.ply,
        label: `${m.moveNumber}.${m.color === 'black' ? '..' : ''} ${m.san}`,
        evalVal: scoreToChartValue(m.evalAfter),
        scoreText: formatScore(m.evalAfter),
        san: m.san,
        classification: m.classification,
        isBlunder: m.classification === 'blunder',
        isMistake: m.classification === 'mistake',
        isUserMove: m.isUserMove,
      });
    }
    return points;
  }, [moves]);

  if (data.length === 0) return null;

  const blunders = data.filter((d) => d.isBlunder);
  const mistakes = data.filter((d) => d.isMistake && d.isUserMove);
  const activePoint = data.find((d) => d.ply === selectedPly);

  return (
    <div className="h-44 w-full select-none">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={data}
          margin={{ top: 10, right: 12, left: -24, bottom: 0 }}
          onClick={(state) => {
            const idx = typeof state?.activeTooltipIndex === 'number' ? state.activeTooltipIndex : -1;
            if (idx >= 0 && data[idx]) {
              onSelectPly(data[idx].ply);
            }
          }}
        >
          <defs>
            <linearGradient id="evalFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0ea5e9" stopOpacity={0.35} />
              <stop offset="50%" stopColor="#94a3b8" stopOpacity={0.08} />
              <stop offset="100%" stopColor="#1e293b" stopOpacity={0.35} />
            </linearGradient>
          </defs>
          <XAxis
            dataKey="ply"
            tickFormatter={(v) => (v === 0 ? '0' : String(Math.ceil(v / 2)))}
            tick={{ fontSize: 10, fill: '#64748b' }}
            axisLine={false}
            tickLine={false}
            minTickGap={22}
          />
          <YAxis
            domain={[-10, 10]}
            ticks={[-6, -3, 0, 3, 6]}
            tick={{ fontSize: 10, fill: '#64748b' }}
            axisLine={false}
            tickLine={false}
          />
          <ReferenceLine y={0} stroke="#64748b" strokeDasharray="3 3" strokeOpacity={0.6} />
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const p = payload[0].payload as ChartPoint;
              return (
                <div className="rounded-xl border border-slate-200 bg-white/95 px-3 py-2 text-xs shadow-lg backdrop-blur dark:border-slate-700 dark:bg-slate-900/95">
                  <div className="font-semibold text-[var(--text-primary)]">{p.label}</div>
                  <div className="mt-0.5 text-[var(--text-secondary)]">
                    Bewertung (Weiß): <span className="font-mono font-semibold text-[var(--text-primary)]">{p.scoreText}</span>
                  </div>
                </div>
              );
            }}
          />
          <Area
            type="monotone"
            dataKey="evalVal"
            stroke="#0284c7"
            strokeWidth={2}
            fill="url(#evalFill)"
            isAnimationActive={false}
            baseValue={0}
          />
          {mistakes.map((p) => (
            <ReferenceDot
              key={`m-${p.ply}`}
              x={p.ply}
              y={p.evalVal}
              r={3}
              fill="#f97316"
              stroke="#ffffff"
              strokeWidth={1}
              style={{ cursor: 'pointer' }}
              onClick={() => onSelectPly(p.ply)}
            />
          ))}
          {blunders.map((p) => (
            <ReferenceDot
              key={`b-${p.ply}`}
              x={p.ply}
              y={p.evalVal}
              r={4}
              fill="#ef4444"
              stroke="#ffffff"
              strokeWidth={1.2}
              style={{ cursor: 'pointer' }}
              onClick={() => onSelectPly(p.ply)}
            />
          ))}
          {activePoint && (
            <ReferenceDot
              x={activePoint.ply}
              y={activePoint.evalVal}
              r={5}
              fill="#0071e3"
              stroke="#ffffff"
              strokeWidth={2}
            />
          )}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
};
