import React from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { DesktopProvider } from '@/components/providers/DesktopProvider';
import { DesktopShell } from '@/components/layout/DesktopShell';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { DashboardPage } from '@/pages/DashboardPage';
import { GamesPage } from '@/pages/GamesPage';
import { GameDetailPage } from '@/pages/GameDetailPage';
import { QueuePage } from '@/pages/QueuePage';
import { OpeningsPage } from '@/pages/OpeningsPage';
import { TrainingPage } from '@/pages/TrainingPage';
import { SettingsPage } from '@/pages/SettingsPage';

export const App: React.FC = () => {
  return (
    <ErrorBoundary>
      <HashRouter>
        <DesktopProvider>
          <DesktopShell>
            <Routes>
              <Route path="/" element={<DashboardPage />} />
              <Route path="/games" element={<GamesPage />} />
              <Route path="/games/:id" element={<GameDetailPage />} />
              <Route path="/analyses" element={<QueuePage />} />
              <Route path="/openings" element={<OpeningsPage />} />
              <Route path="/training" element={<TrainingPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </DesktopShell>
        </DesktopProvider>
      </HashRouter>
    </ErrorBoundary>
  );
};
