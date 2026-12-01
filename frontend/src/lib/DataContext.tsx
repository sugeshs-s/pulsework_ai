import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase, type ActivityEntry, type Task, type TeamMember } from '@/lib/supabase';

export type View = 'home' | 'dashboard' | 'tasks' | 'team' | 'directory';

interface DataState {
  tasks: Task[];
  members: TeamMember[];
  activity: ActivityEntry[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  addActivity: (actor: string, action: string, target: string) => Promise<void>;
}

const DataContext = createContext<DataState | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    const [tasksRes, membersRes, activityRes] = await Promise.all([
      supabase.from('tasks').select('*').order('created_at', { ascending: false }),
      supabase.from('team_members').select('*').order('name'),
      supabase.from('activity_log').select('*').order('created_at', { ascending: false }).limit(12),
    ]);
    if (tasksRes.error || membersRes.error || activityRes.error) {
      setError('Could not load workspace data. Please try again.');
      setLoading(false);
      return;
    }
    setTasks(tasksRes.data ?? []);
    setMembers(membersRes.data ?? []);
    setActivity(activityRes.data ?? []);
    setError(null);
    setLoading(false);
  }

  async function addActivity(actor: string, action: string, target: string) {
    await supabase.from('activity_log').insert({ actor, action, target });
  }

  useEffect(() => {
    (async () => {
      await refresh();
    })();
  }, []);

  return (
    <DataContext.Provider value={{ tasks, members, activity, loading, error, refresh, addActivity }}>
      {children}
    </DataContext.Provider>
  );
}

export function useData(): DataState {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used inside DataProvider');
  return ctx;
}
