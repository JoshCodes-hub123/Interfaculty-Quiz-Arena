import React from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import {
  ErrorBoundary,
  SupabaseConfigError,
  ToastProvider,
} from './components';
import { AdminLayout } from './features/admin/AdminLayout';
import { CompetitionProvider } from './features/admin/CompetitionContext';
import { LoginPage } from './features/admin/LoginPage';
import { ProtectedAdminRoute } from './features/admin/ProtectedAdminRoute';
import { AdminAuthProvider } from './features/admin/useAdmin';
import { CompetitionPage } from './features/admin/pages/CompetitionPage';
import { DashboardPage } from './features/admin/pages/DashboardPage';
import { GoLivePage } from './features/admin/pages/GoLivePage';
import { LiveControlPage } from './features/admin/pages/LiveControlPage';
import { ParticipantsPage } from './features/admin/pages/ParticipantsPage';
import { QuestionsPage } from './features/admin/pages/QuestionsPage';
import { PlayPage } from './features/play/PlayPage';
import { ProjectorPage } from './features/projector/ProjectorPage';
import { isSupabaseConfigured } from './lib/supabase';
import { NotFoundPage } from './pages/NotFoundPage';

export default function App() {
  if (!isSupabaseConfigured) {
    return (
      <ErrorBoundary>
        <SupabaseConfigError />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <ToastProvider>
        <AdminAuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<PlayPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/play" element={<PlayPage />} />

              <Route
                path="/projector"
                element={
                  <ProtectedAdminRoute>
                    <ProjectorPage />
                  </ProtectedAdminRoute>
                }
              />

              <Route
                path="/admin"
                element={
                  <ProtectedAdminRoute>
                    <CompetitionProvider>
                      <AdminLayout />
                    </CompetitionProvider>
                  </ProtectedAdminRoute>
                }
              >
                <Route index element={<DashboardPage />} />
                <Route path="competition" element={<CompetitionPage />} />
                <Route path="questions" element={<QuestionsPage />} />
                <Route path="participants" element={<ParticipantsPage />} />
                <Route path="go-live" element={<GoLivePage />} />
                <Route path="live" element={<LiveControlPage />} />
                <Route path="*" element={<NotFoundPage embedded />} />
              </Route>

              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </BrowserRouter>
        </AdminAuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
