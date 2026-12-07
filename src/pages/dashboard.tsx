import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, CalendarDays, ClipboardList, LogOut, Pencil, Plus, RefreshCw, Save, Users, X } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { Brand } from "../components/brand";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import {
  getAdminTasks,
  getAdminUsers,
  getAssignableUsers,
  getSession,
  getTasks,
  signOut,
  updateAdminUser,
  updateTask,
  type AssignableUser,
  type EmployeeProfile,
  type UserTask,
} from "../lib/auth";

type TaskEdits = Pick<UserTask, "title" | "description" | "priority" | "category"> & {
  dueDate: string;
  assignedTo: string;
};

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

function AdminEmployeesPanel() {
  const [employees, setEmployees] = useState<EmployeeProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ fullName: string; email: string } | null>(null);
  const [editError, setEditError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    getAdminUsers()
      .then(({ users }) => {
        if (active) setEmployees(users);
      })
      .catch((requestError: unknown) => {
        if (active) {
          setError(requestError instanceof Error ? requestError.message : "Could not load employee accounts.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  function startEditing(employee: EmployeeProfile) {
    setEditingId(employee.id);
    setDraft({ fullName: employee.fullName, email: employee.email });
    setEditError("");
  }

  function cancelEditing() {
    setEditingId(null);
    setDraft(null);
    setEditError("");
  }

  async function saveEmployee(event: FormEvent<HTMLFormElement>, employeeId: string) {
    event.preventDefault();
    if (!draft) return;

    setSaving(true);
    setEditError("");
    try {
      const { user } = await updateAdminUser(employeeId, draft);
      setEmployees((current) => current.map((employee) => employee.id === user.id ? user : employee));
      cancelEditing();
    } catch (requestError) {
      setEditError(requestError instanceof Error ? requestError.message : "Could not update this employee.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="mt-6 border-white/80 shadow-[0_24px_70px_-45px_rgba(15,86,79,0.28)]">
      <CardHeader className="border-b border-slate-100 px-6 py-5 sm:px-8">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
            <Users size={18} aria-hidden="true" />
          </span>
          <div>
            <CardTitle className="text-lg">Employee accounts</CardTitle>
            <CardDescription className="mt-1">Edit employee names and email addresses.</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="p-6 sm:p-8">
        {loading ? (
          <p className="py-4 text-center text-sm text-slate-500">Loading employees...</p>
        ) : error ? (
          <p role="alert" className="py-4 text-center text-sm text-amber-700">{error}</p>
        ) : employees.length === 0 ? (
          <p className="py-4 text-center text-sm text-slate-500">No employee accounts yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {employees.map((employee) => (
              <li key={employee.id} className="py-4 first:pt-0 last:pb-0">
                {editingId === employee.id && draft ? (
                  <form className="space-y-4" onSubmit={(event) => saveEmployee(event, employee.id)}>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor={`employee-name-${employee.id}`}>Full name</Label>
                        <Input
                          id={`employee-name-${employee.id}`}
                          value={draft.fullName}
                          maxLength={100}
                          onChange={(event) => setDraft({ ...draft, fullName: event.currentTarget.value })}
                          required
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor={`employee-email-${employee.id}`}>Email address</Label>
                        <Input
                          id={`employee-email-${employee.id}`}
                          type="email"
                          value={draft.email}
                          maxLength={254}
                          onChange={(event) => setDraft({ ...draft, email: event.currentTarget.value })}
                          required
                        />
                      </div>
                    </div>
                    {editError && <p role="alert" className="text-sm text-amber-700">{editError}</p>}
                    <div className="flex gap-2">
                      <Button type="submit" size="sm" disabled={saving || !draft.fullName.trim() || !draft.email.trim()}>
                        <Save size={15} aria-hidden="true" /> {saving ? "Saving..." : "Save details"}
                      </Button>
                      <Button type="button" variant="outline" size="sm" onClick={cancelEditing} disabled={saving}>
                        <X size={15} aria-hidden="true" /> Cancel
                      </Button>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900">{employee.fullName}</p>
                      <p className="mt-1 truncate text-sm text-slate-500">{employee.email}</p>
                    </div>
                    <Button type="button" variant="outline" size="sm" onClick={() => startEditing(employee)}>
                      <Pencil size={14} aria-hidden="true" /> Edit details
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export function DashboardPage() {
  const [tasks, setTasks] = useState<UserTask[]>([]);
  const [assignableUsers, setAssignableUsers] = useState<AssignableUser[]>([]);
  const [loadingAssignableUsers, setLoadingAssignableUsers] = useState(true);
  const [assignableUsersError, setAssignableUsersError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [taskEdits, setTaskEdits] = useState<TaskEdits | null>(null);
  const [editError, setEditError] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const session = getSession();
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");

    (session?.role === "admin" ? getAdminTasks() : getTasks())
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
  }, [reloadKey, session?.role]);

  useEffect(() => {
    let active = true;
    getAssignableUsers()
      .then(({ users }) => {
        if (active) setAssignableUsers(users);
      })
      .catch((requestError: unknown) => {
        if (active) {
          setAssignableUsersError(requestError instanceof Error ? requestError.message : "Could not load employees.");
        }
      })
      .finally(() => {
        if (active) setLoadingAssignableUsers(false);
      });

    return () => {
      active = false;
    };
  }, []);

  function handleSignOut() {
    signOut();
    navigate("/");
  }

  function startEditing(task: UserTask) {
    setEditingTaskId(task.id);
    setTaskEdits({
      title: task.title,
      description: task.description,
      dueDate: task.dueDate?.slice(0, 10) ?? "",
      assignedTo: task.assignee?.id ?? "",
      priority: task.priority,
      category: task.category,
    });
    setEditError("");
  }

  function cancelEditing() {
    setEditingTaskId(null);
    setTaskEdits(null);
    setEditError("");
  }

  async function handleUpdateTask(event: FormEvent<HTMLFormElement>, taskId: string) {
    event.preventDefault();
    if (!taskEdits) return;

    setSavingEdit(true);
    setEditError("");
    try {
      const { task: updatedTask } = await updateTask(taskId, {
        ...taskEdits,
        dueDate: taskEdits.dueDate || null,
        assignedTo: taskEdits.assignedTo || null,
      });
      setTasks((currentTasks) =>
        currentTasks.map((task) => task.id === updatedTask.id ? updatedTask : task),
      );
      cancelEditing();
    } catch (requestError) {
      setEditError(requestError instanceof Error ? requestError.message : "Could not update this task.");
    } finally {
      setSavingEdit(false);
    }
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
              <ClipboardList size={14} aria-hidden="true" />
              {session?.role === "admin" ? "Admin workspace" : "Employee workspace"}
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
                <p className="text-sm text-slate-500">
                  {session?.role === "admin" ? "All tasks" : "Tasks in your list"}
                </p>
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
              <CardTitle className="text-lg">
                {session?.role === "admin" ? "All user tasks" : "Your tasks"}
              </CardTitle>
              <CardDescription className="mt-1">
                {session?.role === "admin"
                  ? "Review and edit tasks across all accounts."
                  : "Tasks you created or that have been assigned to you."}
              </CardDescription>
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
                  <li key={task.id} className="flex flex-col gap-4 py-5 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between">
                    {editingTaskId === task.id && taskEdits ? (
                      <form
                        className="min-w-0 flex-1 space-y-4"
                        onSubmit={(event) => handleUpdateTask(event, task.id)}
                      >
                        <div className="space-y-2">
                          <Label htmlFor={`edit-title-${task.id}`}>Task title</Label>
                          <Input
                            id={`edit-title-${task.id}`}
                            value={taskEdits.title}
                            maxLength={160}
                            onChange={(event) => setTaskEdits({ ...taskEdits, title: event.currentTarget.value })}
                            required
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor={`edit-description-${task.id}`}>Description</Label>
                          <textarea
                            id={`edit-description-${task.id}`}
                            value={taskEdits.description}
                            maxLength={2000}
                            rows={3}
                            onChange={(event) => setTaskEdits({ ...taskEdits, description: event.currentTarget.value })}
                            className="flex w-full resize-y rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-900 shadow-sm outline-none transition focus:border-teal-600 focus:ring-4 focus:ring-teal-600/10"
                          />
                        </div>
                        <div className="grid gap-4 sm:grid-cols-3">
                          <div className="space-y-2">
                            <Label htmlFor={`edit-date-${task.id}`}>Due date</Label>
                            <Input
                              id={`edit-date-${task.id}`}
                              type="date"
                              value={taskEdits.dueDate}
                              onChange={(event) => setTaskEdits({ ...taskEdits, dueDate: event.currentTarget.value })}
                            />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor={`edit-priority-${task.id}`}>Priority</Label>
                            <select
                              id={`edit-priority-${task.id}`}
                              value={taskEdits.priority}
                              onChange={(event) => setTaskEdits({ ...taskEdits, priority: event.currentTarget.value as UserTask["priority"] })}
                              className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 shadow-sm outline-none focus:border-teal-600 focus:ring-4 focus:ring-teal-600/10"
                            >
                              <option value="low">Low</option>
                              <option value="normal">Normal</option>
                              <option value="high">High</option>
                            </select>
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor={`edit-category-${task.id}`}>Category</Label>
                            <select
                              id={`edit-category-${task.id}`}
                              value={taskEdits.category}
                              onChange={(event) => setTaskEdits({ ...taskEdits, category: event.currentTarget.value as UserTask["category"] })}
                              className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 shadow-sm outline-none focus:border-teal-600 focus:ring-4 focus:ring-teal-600/10"
                            >
                              <option value="wellbeing">Personal wellbeing</option>
                              <option value="work">Work</option>
                              <option value="personal">Personal</option>
                              <option value="other">Other</option>
                            </select>
                          </div>
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor={`edit-assignee-${task.id}`}>Assign to employee</Label>
                          <select
                            id={`edit-assignee-${task.id}`}
                            value={taskEdits.assignedTo}
                            onChange={(event) => setTaskEdits({ ...taskEdits, assignedTo: event.currentTarget.value })}
                            disabled={loadingAssignableUsers || Boolean(assignableUsersError)}
                            className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 shadow-sm outline-none focus:border-teal-600 focus:ring-4 focus:ring-teal-600/10 disabled:cursor-not-allowed disabled:bg-slate-50"
                          >
                            <option value="">Unassigned</option>
                            {[
                              ...(task.assignee && !assignableUsers.some((employee) => employee.id === task.assignee?.id)
                                ? [task.assignee]
                                : []),
                              ...assignableUsers,
                            ].map((employee) => (
                              <option key={employee.id} value={employee.id}>{employee.fullName}</option>
                            ))}
                          </select>
                          {assignableUsersError ? (
                            <p role="alert" className="text-xs text-amber-700">{assignableUsersError}</p>
                          ) : loadingAssignableUsers ? (
                            <p className="text-xs text-slate-500">Loading employees...</p>
                          ) : null}
                        </div>
                        {editError && <p role="alert" className="text-sm text-amber-700">{editError}</p>}
                        <div className="flex gap-2">
                          <Button type="submit" size="sm" disabled={savingEdit || !taskEdits.title.trim()}>
                            <Save size={15} aria-hidden="true" />
                            {savingEdit ? "Saving..." : "Save changes"}
                          </Button>
                          <Button type="button" variant="outline" size="sm" onClick={cancelEditing} disabled={savingEdit}>
                            <X size={15} aria-hidden="true" /> Cancel
                          </Button>
                        </div>
                      </form>
                    ) : (
                      <>
                        <div className="min-w-0 flex-1">
                          <h2 className="font-semibold text-slate-900">{task.title}</h2>
                          {task.description && (
                            <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-600">{task.description}</p>
                          )}
                          {session?.role === "admin" && task.owner && (
                            <p className="mt-2 text-xs text-slate-500">
                              Created by {task.owner.fullName} · {task.owner.email}
                            </p>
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
                            {task.assignee && <span>Assigned to {task.assignee.fullName}</span>}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className={`w-fit rounded-full px-3 py-1 text-xs font-semibold capitalize ${priorityStyles[task.priority]}`}>
                            {task.priority} priority
                          </span>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => startEditing(task)}
                            aria-label={`Edit ${task.title}`}
                          >
                            <Pencil size={14} aria-hidden="true" /> Edit
                          </Button>
                        </div>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        {session?.role === "admin" && <AdminEmployeesPanel />}
      </main>
    </div>
  );
}
