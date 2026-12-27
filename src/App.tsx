import React, { lazy, Suspense } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { DesktopProvider } from '@/components/providers/DesktopProvider';
import { DesktopShell } from '@/components/layout/DesktopShell';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { DashboardPage } from '@/pages/DashboardPage';

const GamesPage = lazy(() => import('@/pages/GamesPage').then((m) => ({ default: m.GamesPage })));
const GameDetailPage = lazy(() => import('@/pages/GameDetailPage').then((m) => ({ default: m.GameDetailPage })));
const QueuePage = lazy(() => import('@/pages/QueuePage').then((m) => ({ default: m.QueuePage })));
const OpeningsPage = lazy(() => import('@/pages/OpeningsPage').then((m) => ({ default: m.OpeningsPage })));
const TrainingPage = lazy(() => import('@/pages/TrainingPage').then((m) => ({ default: m.TrainingPage })));
const SettingsPage = lazy(() => import('@/pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const StatisticsPage = lazy(() => import('@/pages/StatisticsPage').then((m) => ({ default: m.StatisticsPage })));
const FeedbackPage = lazy(() => import('@/pages/FeedbackPage').then((m) => ({ default: m.FeedbackPage })));

const PageFallback = () => (
  <div className="space-y-4">
    <div className="h-14 w-64 animate-pulse rounded-2xl bg-slate-200/50 dark:bg-slate-800/40" />
    <div className="h-80 animate-pulse rounded-3xl bg-slate-200/50 dark:bg-slate-800/40" />
  </div>
);

export const App: React.FC = () => {
  return (
    <ErrorBoundary>
      <HashRouter>
        <DesktopProvider>
          <DesktopShell>
            <Suspense fallback={<PageFallback />}>
              <Routes>
                <Route path="/" element={<DashboardPage />} />
                <Route path="/games" element={<GamesPage />} />
                <Route path="/games/:id" element={<GameDetailPage />} />
                <Route path="/analyses" element={<QueuePage />} />
                <Route path="/openings" element={<OpeningsPage />} />
                <Route path="/training" element={<TrainingPage />} />
                <Route path="/statistics" element={<StatisticsPage />} />
                <Route path="/feedback" element={<FeedbackPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </DesktopShell>
        </DesktopProvider>
      </HashRouter>
    </ErrorBoundary>
  );
};
