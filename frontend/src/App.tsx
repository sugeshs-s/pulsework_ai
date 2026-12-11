<<<<<<< HEAD
import { useState } from 'react';
import { Loader2, LogOut } from 'lucide-react';
import { Header } from '@/components/Header';
import { DataProvider, useData, type View } from '@/lib/DataContext';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import { HomeView } from '@/views/HomeView';
import { DashboardView } from '@/views/DashboardView';
import { TasksView } from '@/views/TasksView';
import { TeamView } from '@/views/TeamView';
import { DirectoryView } from '@/views/DirectoryView';
import { AuthView } from '@/views/AuthView';

function Shell() {
  const [view, setView] = useState<View>('home');

  function navigate(next: View) {
    setView(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <div className="min-h-screen bg-[#FFFBF5] text-neutral-900 antialiased">
      <Header view={view} onNavigate={navigate} />
      {view === 'home' && <HomeView onNavigate={navigate} />}
      {view === 'dashboard' && <DashboardView onNavigate={navigate} />}
      {view === 'tasks' && <TasksView />}
      {view === 'team' && <TeamView />}
      {view === 'directory' && <DirectoryView />}
    </div>
  );
}

function Gate() {
  const { session, loading, signOut } = useAuth();
  const { loading: dataLoading } = useData();

  if (loading || (session && dataLoading)) {
    return (
      <div className="min-h-screen bg-[#FFFBF5] flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-red-500" />
      </div>
    );
  }

  if (!session) return <AuthView />;

  return (
    <div className="relative">
      <button
        onClick={() => {
          (async () => {
            await signOut();
          })();
        }}
        className="fixed bottom-5 right-5 z-50 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-neutral-900 text-white text-xs font-semibold shadow-lg hover:bg-neutral-800 transition-colors"
        title={`Signed in as ${session.email ?? 'user'}`}
      >
        <LogOut className="h-3.5 w-3.5" />
        Sign out
      </button>
      <Shell />
    </div>
  );
}

function App() {
  return (
    <AuthProvider>
      <DataProvider>
        <Gate />
      </DataProvider>
    </AuthProvider>
  );
}

export default App;
=======
import { type ReactNode, useEffect, useState } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { LandingPage } from "./pages/landing";
import { LoginPage, RegisterPage } from "./pages/auth";
import { CreateTaskPage } from "./pages/create-task";
import { DashboardPage } from "./pages/dashboard";
import { getCurrentUser, getSession } from "./lib/auth";
import { ProjectPlannerPage } from "./pages/project-planner";
import { AdminEmployeesPage, AdminNotificationsPage, AdminUsersPage } from "./pages/admin";
import { RealtimeProvider, RealtimeStatusIndicator } from "./lib/realtime";

function ProtectedRoute({ children, admin = false }: { children: ReactNode; admin?: boolean }) {
  useLocation();
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState("");
  const [role, setRole] = useState(getSession()?.role);
  useEffect(() => {
    let active = true;
    if (!getSession()) {
      setChecked(true);
      return;
    }
    getCurrentUser()
      .then((user) => {
        if (active) setRole(user.role);
      })
      .catch((requestError: unknown) => {
        if (active && getSession()) {
          setError(requestError instanceof Error ? requestError.message : "Could not verify your session.");
        }
      })
      .finally(() => {
        if (active) setChecked(true);
      });
    return () => {
      active = false;
    };
  }, []);

  if (!getSession()) return <Navigate to="/login" replace />;
  if (!checked) return <main className="p-8 text-center text-sm text-slate-600">Checking your session…</main>;
  if (error) return <main role="alert" className="mx-auto max-w-lg p-8 text-center text-sm text-amber-800">{error}</main>;
  if (admin && role !== "admin") return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}

function SessionExpiryRedirect() {
  const navigate = useNavigate();
  useEffect(() => {
    const onExpired = () => navigate("/login", { replace: true });
    window.addEventListener("pulsework:session-expired", onExpired);
    return () => window.removeEventListener("pulsework:session-expired", onExpired);
  }, [navigate]);
  return null;
}

export default function App() {
  return (
    <RealtimeProvider>
      <SessionExpiryRedirect />
      <RealtimeStatusIndicator />
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/dashboard" element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />
        <Route path="/tasks" element={<ProtectedRoute><CreateTaskPage /></ProtectedRoute>} />
        <Route path="/tasks/new" element={<ProtectedRoute><CreateTaskPage /></ProtectedRoute>} />
        <Route path="/tasks/:taskId/edit" element={<ProtectedRoute><CreateTaskPage /></ProtectedRoute>} />
        <Route path="/ai/planner" element={<ProtectedRoute><ProjectPlannerPage /></ProtectedRoute>} />
        <Route path="/admin/employees" element={<ProtectedRoute admin><AdminEmployeesPage /></ProtectedRoute>} />
        <Route path="/admin/users" element={<ProtectedRoute admin><AdminUsersPage /></ProtectedRoute>} />
        <Route path="/admin/notifications" element={<ProtectedRoute admin><AdminNotificationsPage /></ProtectedRoute>} />
        <Route path="*" element={<main className="p-8 text-center"><h1 className="text-xl font-semibold">Page not found</h1><a className="mt-4 inline-block underline" href="/">Return home</a></main>} />
      </Routes>
    </RealtimeProvider>
  );
}
>>>>>>> f419748 (sugi 1)
