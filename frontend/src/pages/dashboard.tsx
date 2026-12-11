import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { ArrowRight, Bell, Check, ClipboardList, Download, FileUp, LogOut, Pencil, Plus, RefreshCw, Save, Trash2, Users, X } from "lucide-react";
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
  getNotifications,
  getUploads,
  getSession,
  getTasks,
  deleteTask,
  deleteUpload,
  downloadUpload,
  markNotificationRead,
  signOut,
  uploadFile,
  updateAdminUser,
  updateTask,
  type AssignableUser,
  type EmployeeProfile,
  type UserTask,
  type AppNotification,
  type UserUpload,
} from "../lib/auth";
import { useRealtime } from "../lib/realtime";

type TaskEdits = Pick<UserTask, "title" | "description" | "priority" | "category"> & {
  dueDate: string;
  assignedTo: string;
  status: UserTask["status"];
};

const priorityStyles: Record<UserTask["priority"], string> = {
  Low: "bg-slate-100 text-slate-600",
  Medium: "bg-teal-50 text-teal-800",
  High: "bg-amber-50 text-amber-800",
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
  const { socket, status: realtimeStatus } = useRealtime();
  const [tasks, setTasks] = useState<UserTask[]>([]);
  const [scope, setScope] = useState<"mine" | "created" | "assigned" | "team">(
    () => getSession()?.role === "admin" ? "team" : "mine",
  );
  const [statusFilter, setStatusFilter] = useState<"All" | UserTask["status"]>("All");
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
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [notificationError, setNotificationError] = useState("");
  const [uploads, setUploads] = useState<UserUpload[]>([]);
  const [uploadError, setUploadError] = useState("");
  const [uploadBusy, setUploadBusy] = useState(false);
  const [uploadMessage, setUploadMessage] = useState("");
  const session = getSession();
  const navigate = useNavigate();
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");

    (session?.role === "admin" && scope === "team" ? getAdminTasks() : getTasks(scope))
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
  }, [reloadKey, session?.role, scope]);

  useEffect(() => {
    if (!socket) return;
    const refetchTasks = () => setReloadKey((current) => current + 1);
    socket.on("connect", refetchTasks);
    socket.on("task:created", refetchTasks);
    socket.on("task:updated", refetchTasks);
    socket.on("task:deleted", refetchTasks);
    return () => {
      socket.off("connect", refetchTasks);
      socket.off("task:created", refetchTasks);
      socket.off("task:updated", refetchTasks);
      socket.off("task:deleted", refetchTasks);
    };
  }, [socket]);

  useEffect(() => {
    let active = true;
    (session?.role === "admin" ? getAssignableUsers() : Promise.resolve({ users: [] }))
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
  }, [session?.role]);

  useEffect(() => {
    let active = true;
    const loadNotifications = () => getNotifications()
      .then(({ notifications: userNotifications }) => {
        if (active) {
          setNotifications(userNotifications);
          setNotificationError("");
        }
      })
      .catch((requestError: unknown) => {
        if (active) setNotificationError(requestError instanceof Error ? requestError.message : "Could not load notifications.");
      });
    void loadNotifications();
    const timer = realtimeStatus === "disconnected"
      ? window.setInterval(() => { void loadNotifications(); }, 30000)
      : undefined;
    const onNewNotification = (notification: AppNotification) => {
      if (active) {
        setNotifications((current) => [
          notification,
          ...current.filter((item) => item.id !== notification.id),
        ].slice(0, 100));
      }
    };
    const onReadNotification = (notification: AppNotification) => {
      if (active) {
        setNotifications((current) => current.map((item) =>
          item.id === notification.id ? notification : item,
        ));
      }
    };
    const onDeletedNotification = ({ id }: { id: string }) => {
      if (active) setNotifications((current) => current.filter((item) => item.id !== id));
    };
    socket?.on("notification:new", onNewNotification);
    socket?.on("notification:read", onReadNotification);
    socket?.on("notification:deleted", onDeletedNotification);
    return () => {
      active = false;
      if (timer !== undefined) window.clearInterval(timer);
      socket?.off("notification:new", onNewNotification);
      socket?.off("notification:read", onReadNotification);
      socket?.off("notification:deleted", onDeletedNotification);
    };
  }, [realtimeStatus, socket]);

  useEffect(() => {
    let active = true;
    getUploads()
      .then(({ uploads: userUploads }) => { if (active) setUploads(userUploads); })
      .catch((requestError: unknown) => {
        if (active) setUploadError(requestError instanceof Error ? requestError.message : "Could not load files.");
      });
    return () => { active = false; };
  }, []);

  async function handleSignOut() {
    setSigningOut(true);
    setSignOutError("");
    try {
      await signOut();
      navigate("/");
    } catch (requestError) {
      if (!getSession()) {
        navigate("/");
      } else {
        setSignOutError(
          requestError instanceof Error ? requestError.message : "Could not securely sign out.",
        );
      }
    } finally {
      setSigningOut(false);
    }
  }

  function startEditing(task: UserTask) {
    if (session?.role !== "admin" && !task.createdByMe) return;
    setEditingTaskId(task.id);
    setTaskEdits({
      title: task.title,
      description: task.description,
      dueDate: task.dueDate?.slice(0, 10) ?? "",
      assignedTo: task.assignee?.id ?? "",
      priority: task.priority,
      category: task.category,
      status: task.status,
    });
    setEditError("");
    if (session?.role === "admin") {
      setLoadingAssignableUsers(true);
      setAssignableUsersError("");
      getAssignableUsers(task.team)
        .then(({ users }) => setAssignableUsers(users))
        .catch((requestError: unknown) => setAssignableUsersError(
          requestError instanceof Error ? requestError.message : "Could not load employees.",
        ))
        .finally(() => setLoadingAssignableUsers(false));
    }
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
        title: taskEdits.title,
        description: taskEdits.description,
        dueDate: taskEdits.dueDate || null,
        priority: taskEdits.priority,
        category: taskEdits.category,
        status: taskEdits.status,
        ...(session?.role === "admin" ? { assignedTo: taskEdits.assignedTo || null } : {}),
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

  async function handleTaskStatus(task: UserTask, nextStatus: UserTask["status"]) {
    try {
      const { task: updatedTask } = await updateTask(task.id, { status: nextStatus });
      setTasks((current) => current.map((item) => item.id === task.id ? updatedTask : item));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not update task status.");
    }
  }

  async function handleDeleteTask(task: UserTask) {
    if (!window.confirm(`Delete "${task.title}"? This cannot be undone.`)) return;
    try {
      await deleteTask(task.id);
      setTasks((current) => current.filter((item) => item.id !== task.id));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not delete this task.");
    }
  }

  async function handleMarkRead(notification: AppNotification) {
    try {
      const { notification: updated } = await markNotificationRead(notification.id);
      setNotifications((current) => current.map((item) => item.id === notification.id ? updated : item));
    } catch (requestError) {
      setNotificationError(requestError instanceof Error ? requestError.message : "Could not update notification.");
    }
  }

  async function handleUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    if (!["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setUploadError("Choose a PDF, JPEG, PNG, or WEBP file up to 5 MB.");
      return;
    }
    setUploadBusy(true);
    setUploadError("");
    setUploadMessage("");
    try {
      const { upload } = await uploadFile(file);
      setUploads((current) => [upload, ...current]);
      setUploadMessage("File uploaded.");
    } catch (requestError) {
      setUploadError(requestError instanceof Error ? requestError.message : "Could not upload this file.");
    } finally {
      setUploadBusy(false);
    }
  }

  async function handleDeleteUpload(upload: UserUpload) {
    if (!window.confirm(`Delete "${upload.name}"?`)) return;
    try {
      await deleteUpload(upload.id);
      setUploads((current) => current.filter((item) => item.id !== upload.id));
    } catch (requestError) {
      setUploadError(requestError instanceof Error ? requestError.message : "Could not delete this file.");
    }
  }

  const visibleTasks = tasks.filter((task) => statusFilter === "All" || task.status === statusFilter);
  const today = new Date().toISOString().slice(0, 10);
  const overdueCount = tasks.filter((task) =>
    task.dueDate && task.dueDate.slice(0, 10) < today && task.status !== "Completed",
  ).length;
  const completedCount = tasks.filter((task) => task.status === "Completed").length;
  const completionPercent = tasks.length ? Math.round((completedCount / tasks.length) * 100) : 0;
  const upcomingTasks = tasks.filter((task) => {
    if (!task.dueDate || task.status === "Completed") return false;
    const daysUntil = (new Date(`${task.dueDate.slice(0, 10)}T00:00:00Z`).getTime() - Date.now()) / 86400000;
    return daysUntil >= 0 && daysUntil <= 7;
  }).sort((left, right) => (left.dueDate ?? "").localeCompare(right.dueDate ?? ""));
  const workload = tasks.reduce<Record<string, { name: string; count: number }>>((result, task) => {
    if (task.assignee) {
      const current = result[task.assignee.id] ?? { name: task.assignee.fullName, count: 0 };
      current.count += task.status === "Completed" ? 0 : 1;
      result[task.assignee.id] = current;
    }
    return result;
  }, {});

  return (
    <div className="min-h-screen bg-[#f5f8f6]">
      <header className="mx-auto flex w-full max-w-7xl items-center justify-between px-5 py-5 sm:px-8 lg:px-12">
        <Brand />
        <nav className="hidden items-center gap-2 lg:flex" aria-label="Workspace navigation">
          <Link className="rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-white" to="/dashboard">Dashboard</Link>
          <Link className="rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-white" to="/tasks">Create task</Link>
          <Link className="rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-white" to="/ai/planner">AI planner</Link>
          <Link className="rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-white" to="/ai/documents">Document Q&amp;A</Link>
          {session?.role === "admin" && <>
            <Link className="rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-white" to="/admin/employees">Employees</Link>
            <Link className="rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-white" to="/admin/users">Users</Link>
            <Link className="rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-white" to="/admin/notifications">Notifications</Link>
          </>}
        </nav>
        <div className="flex items-center gap-2 sm:gap-3">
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
          <Button variant="ghost" size="sm" onClick={handleSignOut} disabled={signingOut}>
            <LogOut size={15} aria-hidden="true" /> <span className="hidden sm:inline">Sign out</span>
          </Button>
        </div>
      </header>
      {signOutError && (
        <p className="mx-auto max-w-7xl px-5 text-sm text-red-700 sm:px-8 lg:px-12" role="alert">
          {signOutError}
        </p>
      )}

      <main className="mx-auto max-w-7xl px-5 pb-16 pt-6 sm:px-8 sm:pt-10 lg:px-12">
        <section className="mb-8 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <p className="mb-2 inline-flex items-center gap-2 rounded-full border border-teal-100 bg-white px-3 py-1.5 text-xs font-semibold text-teal-800">
              <ClipboardList size={14} aria-hidden="true" />
              {session?.role === "admin" ? "Admin workspace" : "Employee workspace"}
            </p>
            <h1 className="text-3xl font-semibold tracking-[-0.04em] text-slate-950 sm:text-4xl">
              {greeting}, {session?.fullName.split(" ")[0] || "there"}
            </h1>
            <p className="mt-2 text-base leading-7 text-slate-600">
              Keep your projects moving, one clear next step at a time.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild><Link to="/ai/documents">Ask Docs (RAG)</Link></Button>
          <Button variant="outline" asChild><Link to="/ai/planner"><Plus size={16} aria-hidden="true" /> Plan a project</Link></Button>
          <Button asChild>
            <Link to="/tasks/new"><Plus size={17} aria-hidden="true" /> Create a task</Link>
          </Button>
          </div>
        </section>

        <section aria-label="Task summary" className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {[
            { label: "Total tasks", value: tasks.length },
            { label: "Pending", value: tasks.filter((task) => task.status === "Pending").length },
            { label: "In progress", value: tasks.filter((task) => task.status === "In Progress").length },
            { label: "Completed", value: completedCount },
            { label: "Overdue", value: overdueCount },
          ].map(({ label, value }) => (
            <Card key={label} className="border-white/80">
              <CardContent className="p-4">
                <p className="text-sm text-slate-500">{label}</p>
                <p className="mt-1 text-2xl font-semibold text-slate-950">{loading ? "—" : value}</p>
              </CardContent>
            </Card>
          ))}
        </section>
        <section className="mb-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
          <Card className="border-white/80">
            <CardContent className="p-5">
              <div className="flex items-center justify-between gap-4">
                <div><p className="text-sm text-slate-500">Overall completion</p><p className="mt-1 text-lg font-semibold text-slate-950">{loading ? "—" : `${completionPercent}%`}</p></div>
                <p className="text-sm text-slate-500">{completedCount} of {tasks.length} complete</p>
              </div>
              <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-teal-700 transition-[width]" style={{ width: `${completionPercent}%` }} /></div>
            </CardContent>
          </Card>
          <Card className="border-white/80">
            <CardContent className="p-5">
              <p className="text-sm font-semibold text-slate-900">Upcoming deadlines</p>
              {upcomingTasks.length ? <ul className="mt-3 space-y-2">{upcomingTasks.slice(0, 3).map((task) => <li key={task.id} className="flex justify-between gap-2 text-sm"><span className="truncate text-slate-700">{task.title}</span><span className="shrink-0 text-slate-500">{task.dueDate ? formatDueDate(task.dueDate) : ""}</span></li>)}</ul> : <p className="mt-3 text-sm text-slate-500">No deadlines in the next 7 days.</p>}
            </CardContent>
          </Card>
        </section>

        <Card className="border-white/80 shadow-[0_24px_70px_-45px_rgba(15,86,79,0.28)]">
          <CardHeader className="flex-col items-start justify-between gap-4 border-b border-slate-100 px-6 py-5 sm:flex-row sm:items-center sm:px-8">
            <div className="min-w-0">
              <CardTitle className="text-lg">
                {scope === "team" ? "Team tasks" : scope === "created" ? "Created by me" : scope === "assigned" ? "Assigned to me" : "My tasks"}
              </CardTitle>
              <CardDescription className="mt-1">
                Browse tasks by ownership, assignment, or team membership.
              </CardDescription>
            </div>
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              <select aria-label="Task scope" value={scope} onChange={(event) => setScope(event.currentTarget.value as typeof scope)} className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-sm sm:flex-none">
                <option value="mine">My tasks</option>
                <option value="created">Created by me</option>
                <option value="assigned">Assigned to me</option>
                {session?.role === "admin" && <option value="team">All team tasks</option>}
              </select>
              <select aria-label="Filter by status" value={statusFilter} onChange={(event) => setStatusFilter(event.currentTarget.value as typeof statusFilter)} className="h-10 rounded-lg border border-slate-200 bg-white px-2 text-sm">
                <option value="All">All statuses</option>
                <option value="Pending">Pending</option>
                <option value="In Progress">In progress</option>
                <option value="Completed">Completed</option>
              </select>
              <Button variant="ghost" size="sm" aria-label="Refresh tasks" onClick={() => setReloadKey((key) => key + 1)}>
                <RefreshCw size={16} aria-hidden="true" />
              </Button>
            </div>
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
              visibleTasks.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">No tasks match this status filter.</p> : <ul className="divide-y divide-slate-100">
                {visibleTasks.map((task) => (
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
                            minLength={3}
                            maxLength={120}
                            onChange={(event) => setTaskEdits({ ...taskEdits, title: event.currentTarget.value })}
                            required
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor={`edit-description-${task.id}`}>Description</Label>
                          <textarea
                            id={`edit-description-${task.id}`}
                            value={taskEdits.description}
                            minLength={10}
                            maxLength={1000}
                            rows={3}
                            required
                            onChange={(event) => setTaskEdits({ ...taskEdits, description: event.currentTarget.value })}
                            className="flex w-full resize-y rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-900 shadow-sm outline-none transition focus:border-teal-600 focus:ring-4 focus:ring-teal-600/10"
                          />
                        </div>
                        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
                              <option value="Low">Low</option>
                              <option value="Medium">Medium</option>
                              <option value="High">High</option>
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
                          <div className="space-y-2">
                            <Label htmlFor={`edit-status-${task.id}`}>Status</Label>
                            <select
                              id={`edit-status-${task.id}`}
                              value={taskEdits.status}
                              onChange={(event) => setTaskEdits({ ...taskEdits, status: event.currentTarget.value as UserTask["status"] })}
                              className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900"
                            >
                              <option value="Pending">Pending</option>
                              <option value="In Progress">In progress</option>
                              <option value="Completed">Completed</option>
                            </select>
                          </div>
                        </div>
                        {session?.role === "admin" && <div className="space-y-2">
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
                        </div>}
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
                          <select
                            aria-label={`Status for ${task.title}`}
                            value={task.status}
                            onChange={(event) => void handleTaskStatus(task, event.currentTarget.value as UserTask["status"])}
                            className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs"
                          >
                            <option value="Pending">Pending</option>
                            <option value="In Progress">In progress</option>
                            <option value="Completed">Completed</option>
                          </select>
                          {(session?.role === "admin" || task.createdByMe) && <Button
                            variant="outline"
                            size="sm"
                            onClick={() => startEditing(task)}
                            aria-label={`Edit ${task.title}`}
                          >
                            <Pencil size={14} aria-hidden="true" /> Edit
                          </Button>}
                          {(session?.role === "admin" || task.createdByMe) && <Button
                            variant="outline"
                            size="sm"
                            onClick={() => void handleDeleteTask(task)}
                            aria-label={`Delete ${task.title}`}
                          >
                            <Trash2 size={14} aria-hidden="true" />
                          </Button>}
                        </div>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <section className="mt-6 grid gap-6 lg:grid-cols-2">
          <Card className="border-white/80">
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-lg"><Bell size={18} /> Notifications</CardTitle>
              <span className="rounded-full bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-800">{notifications.filter((item) => !item.readAt).length} unread</span>
            </CardHeader>
            <CardContent>
              {notificationError ? <p role="alert" className="text-sm text-amber-800">{notificationError}</p> : notifications.length === 0 ? <p className="py-3 text-sm text-slate-500">You’re all caught up.</p> : (
                <ul className="divide-y divide-slate-100">{notifications.slice(0, 8).map((notification) => (
                  <li key={notification.id} className="flex items-start justify-between gap-3 py-3">
                    <div><p className={`text-sm ${notification.readAt ? "text-slate-500" : "font-medium text-slate-900"}`}>{notification.message}</p><time className="mt-1 block text-xs text-slate-400" dateTime={notification.createdAt}>{new Date(notification.createdAt).toLocaleString()}</time></div>
                    {!notification.readAt && <Button variant="ghost" size="sm" aria-label="Mark notification as read" onClick={() => void handleMarkRead(notification)}><Check size={15} /></Button>}
                  </li>
                ))}</ul>
              )}
            </CardContent>
          </Card>
          {session?.role === "admin" && <Card className="border-white/80">
            <CardHeader><CardTitle className="flex items-center gap-2 text-lg"><Users size={18} /> Team workload</CardTitle></CardHeader>
            <CardContent>{Object.keys(workload).length ? <ul className="space-y-3">{Object.entries(workload).map(([id, member]) => <li key={id} className="flex items-center justify-between text-sm"><span>{member.name}</span><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600">{member.count} open</span></li>)}</ul> : <p className="text-sm text-slate-500">No assigned team tasks.</p>}</CardContent>
          </Card>}
        </section>
        <Card className="mt-6 border-white/80">
          <CardHeader className="flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
            <div><CardTitle className="flex items-center gap-2 text-lg"><FileUp size={18} /> Your files</CardTitle><CardDescription className="mt-1">Private files are only visible to your account. PDF, JPEG, PNG, or WEBP up to 5 MB.</CardDescription></div>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800">
              <input type="file" accept="application/pdf,image/jpeg,image/png,image/webp,.pdf" className="sr-only" onChange={(event) => void handleUpload(event)} disabled={uploadBusy} />
              <FileUp size={15} /> {uploadBusy ? "Uploading…" : "Upload file"}
            </label>
          </CardHeader>
          <CardContent>
            {uploadError && <p role="alert" className="mb-3 text-sm text-amber-800">{uploadError}</p>}
            {uploadMessage && <p role="status" className="mb-3 text-sm text-teal-800">{uploadMessage}</p>}
            {uploads.length ? <ul className="divide-y divide-slate-100">{uploads.map((upload) => <li key={upload.id} className="flex items-center justify-between gap-3 py-3"><div className="min-w-0"><p className="truncate text-sm font-medium text-slate-900">{upload.name}</p><p className="text-xs text-slate-500">{Math.ceil(upload.size / 1024)} KB · {new Date(upload.createdAt).toLocaleDateString()}</p></div><div className="flex shrink-0 gap-2"><Button variant="outline" size="sm" aria-label={`Download ${upload.name}`} onClick={() => void downloadUpload(upload.id, upload.name).catch((requestError: unknown) => setUploadError(requestError instanceof Error ? requestError.message : "Could not download file."))}><Download size={14} /></Button><Button variant="outline" size="sm" aria-label={`Delete ${upload.name}`} onClick={() => void handleDeleteUpload(upload)}><Trash2 size={14} /></Button></div></li>)}</ul> : <p className="py-3 text-sm text-slate-500">No files uploaded yet.</p>}
          </CardContent>
        </Card>
        {session?.role === "admin" && <AdminEmployeesPanel />}
      </main>
    </div>
  );
}
