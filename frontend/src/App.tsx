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
