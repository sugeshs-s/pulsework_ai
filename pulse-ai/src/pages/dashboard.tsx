import { useEffect, useState } from "react";
import { ArrowRight, CalendarDays, ClipboardList, LogOut, Plus, RefreshCw } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { Brand } from "../components/brand";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { getSession, getTasks, signOut, type UserTask } from "../lib/auth";

const priorityStyles: Record<UserTask["priority"], string> = {
  low: "bg-slate-100 text-slate-600",
  normal: "bg-teal-50 text-teal-800",
  high: "bg-amber-50 text-amber-800",
};

const categoryNames: Record<UserTask["category"], string> = {
  wellbeing: "Personal wellbeing",
  work: "Work",
  personal: "Personal",
  other: "Other",
};

function formatDueDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(value));
}

export function DashboardPage() {
  const [tasks, setTasks] = useState<UserTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const session = getSession();
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");

    getTasks()
      .then(({ tasks: userTasks }) => {
        if (active) setTasks(userTasks);
      })
      .catch((requestError: unknown) => {
        if (active) {
          setError(requestError instanceof Error ? requestError.message : "Could not load your tasks.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [reloadKey]);

  function handleSignOut() {
    signOut();
    navigate("/");
  }

  return (
    <div className="min-h-screen bg-[#f5f8f6]">
      <header className="mx-auto flex w-full max-w-7xl items-center justify-between px-5 py-5 sm:px-8 lg:px-12">
        <Brand />
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full bg-teal-100 text-sm font-semibold text-teal-800">
              {session?.profilePhotoUrl ? (
                <img
                  src={session.profilePhotoUrl}
                  alt={`${session.fullName}'s profile`}
                  className="h-full w-full object-cover"
                />
              ) : (
                session?.fullName.slice(0, 1).toUpperCase()
              )}
            </span>
            <span className="hidden text-sm font-medium text-slate-700 sm:inline">
              {session?.fullName}
            </span>
          </div>
          <Button variant="ghost" size="sm" onClick={handleSignOut}>
            <LogOut size={15} aria-hidden="true" /> <span className="hidden sm:inline">Sign out</span>
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-5 pb-16 pt-6 sm:px-8 sm:pt-10 lg:px-12">
        <section className="mb-8 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <p className="mb-2 inline-flex items-center gap-2 rounded-full border border-teal-100 bg-white px-3 py-1.5 text-xs font-semibold text-teal-800">
              <ClipboardList size={14} aria-hidden="true" /> Your personal space
            </p>
            <h1 className="text-3xl font-semibold tracking-[-0.04em] text-slate-950 sm:text-4xl">
              Welcome, {session?.fullName.split(" ")[0] || "back"}
            </h1>
            <p className="mt-2 text-base leading-7 text-slate-600">
              A little progress, one task at a time.
            </p>
          </div>
          <Button asChild>
            <Link to="/tasks/new"><Plus size={17} aria-hidden="true" /> Create a task</Link>
          </Button>
        </section>

        <section aria-label="Task summary" className="mb-6 grid gap-4 sm:grid-cols-2">
          <Card className="border-white/80">
            <CardContent className="flex items-center gap-4 p-5">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                <ClipboardList size={20} aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm text-slate-500">Tasks created</p>
                <p className="text-2xl font-semibold text-slate-950">{loading ? "—" : tasks.length}</p>
              </div>
            </CardContent>
          </Card>
          <Card className="border-white/80">
            <CardContent className="flex items-center gap-4 p-5">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                <CalendarDays size={20} aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm text-slate-500">Tasks with due dates</p>
                <p className="text-2xl font-semibold text-slate-950">
                  {loading ? "—" : tasks.filter((task) => task.dueDate).length}
                </p>
              </div>
            </CardContent>
          </Card>
        </section>

        <Card className="border-white/80 shadow-[0_24px_70px_-45px_rgba(15,86,79,0.28)]">
          <CardHeader className="flex-row items-center justify-between border-b border-slate-100 px-6 py-5 sm:px-8">
            <div>
              <CardTitle className="text-lg">Your tasks</CardTitle>
              <CardDescription className="mt-1">Your saved plans, all in one place.</CardDescription>
            </div>
            {!loading && (
              <Button
                variant="ghost"
                size="sm"
                aria-label="Refresh tasks"
                onClick={() => setReloadKey((key) => key + 1)}
              >
                <RefreshCw size={16} aria-hidden="true" />
              </Button>
            )}
          </CardHeader>
          <CardContent className="p-6 sm:p-8">
            {loading ? (
              <p className="py-8 text-center text-sm text-slate-500">Loading your tasks...</p>
            ) : error ? (
              <div className="py-8 text-center">
                <p role="alert" className="text-sm text-amber-700">{error}</p>
                <Button className="mt-4" variant="outline" onClick={() => setReloadKey((key) => key + 1)}>
                  Try again <RefreshCw size={15} aria-hidden="true" />
                </Button>
              </div>
            ) : tasks.length === 0 ? (
              <div className="py-10 text-center">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
                  <ClipboardList size={22} aria-hidden="true" />
                </span>
                <h2 className="mt-4 font-semibold text-slate-950">No tasks yet</h2>
                <p className="mt-2 text-sm text-slate-500">Create your first small step to get started.</p>
                <Button className="mt-5" asChild>
                  <Link to="/tasks/new">Create your first task <ArrowRight size={16} aria-hidden="true" /></Link>
                </Button>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {tasks.map((task) => (
                  <li key={task.id} className="flex flex-col gap-3 py-5 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <h2 className="font-semibold text-slate-900">{task.title}</h2>
                      {task.description && (
                        <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-600">{task.description}</p>
                      )}
                      {task.images.length > 0 && (
                        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                          {task.images.map((image, index) => (
                            <a
                              key={image.url}
                              href={image.url}
                              target="_blank"
                              rel="noreferrer"
                              aria-label={`Open image ${index + 1} for ${task.title}`}
                              className="overflow-hidden rounded-xl border border-slate-200"
                            >
                              <img
                                src={image.url}
                                alt={`Image ${index + 1} for ${task.title}`}
                                loading="lazy"
                                className="aspect-square w-full object-cover"
                              />
                            </a>
                          ))}
                        </div>
                      )}
                      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span>{categoryNames[task.category]}</span>
                        {task.dueDate && <span>Due {formatDueDate(task.dueDate)}</span>}
                      </div>
                    </div>
                    <span className={`w-fit shrink-0 rounded-full px-3 py-1 text-xs font-semibold capitalize ${priorityStyles[task.priority]}`}>
                      {task.priority} priority
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
