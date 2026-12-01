import { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw, Contact } from 'lucide-react';
import { fetchUsers, type ApiUser } from '@/lib/api';

export function DirectoryView() {
  const [users, setUsers] = useState<ApiUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setUsers(await fetchUsers());
    } catch {
      setError('Failed to load data from the API. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="max-w-6xl mx-auto px-6 py-14">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-extrabold text-neutral-900 flex items-center gap-2">
          <Contact className="h-6 w-6 text-orange-500" /> Directory
        </h1>
        <button
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-white text-sm font-semibold disabled:opacity-40"
          style={{ background: 'linear-gradient(135deg, #F97316, #DC2626)' }}
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {loading && (
        <div className="min-h-[40vh] flex items-center justify-center">
          <Loader2 className="h-7 w-7 animate-spin text-red-500" />
        </div>
      )}

      {error && !loading && (
        <div className="mt-6 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {!loading && !error && (
        <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {users.map((u) => (
            <div key={u.id} className="rounded-2xl bg-white border border-amber-100 p-6 shadow-lg shadow-orange-500/5">
              <h3 className="font-bold text-neutral-900">{u.name}</h3>
              <p className="text-xs text-orange-600">{u.company.name}</p>
              <p className="mt-3 text-sm text-neutral-600">{u.email}</p>
              <p className="text-sm text-neutral-500">{u.phone}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
