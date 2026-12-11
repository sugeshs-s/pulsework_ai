import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Bell, Plus, Save, Send, Shield, Trash2, Users, X } from "lucide-react";
import {
  createTeam,
  getAdminUsers,
  getEmployees,
  getSession,
  getTeams,
  removeEmployee,
  saveEmployee,
  sendNotification,
  updateAdminUserRole,
  updateAdminUserStatus,
  updateTeamMember,
  type AdminUser,
  type EmployeeProfile,
} from "../lib/auth";
import { Brand } from "../components/brand";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";

type EmployeeDraft = {
  fullName: string;
  email: string;
  department: string;
  designation: string;
  status: "active" | "inactive";
  user: string;
};

const blankEmployee: EmployeeDraft = {
  fullName: "",
  email: "",
  department: "",
  designation: "",
  status: "active",
  user: "",
};

function AdminLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-[#f5f8f6]">
      <header className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5 sm:px-8">
        <Brand />
        <nav className="flex items-center gap-2 text-sm">
          <a className="rounded-lg px-3 py-2 text-slate-600 hover:bg-white" href="/admin/employees">Employees & teams</a>
          <a className="rounded-lg px-3 py-2 text-slate-600 hover:bg-white" href="/admin/users">User accounts</a>
          <a className="rounded-lg px-3 py-2 text-slate-600 hover:bg-white" href="/admin/notifications">Notifications</a>
          <a className="rounded-lg px-3 py-2 text-slate-600 hover:bg-white" href="/dashboard">Dashboard</a>
        </nav>
      </header>
      <main className="mx-auto max-w-7xl space-y-6 px-5 pb-16 pt-6 sm:px-8">
        <h1 className="text-3xl font-semibold tracking-tight text-slate-950">{title}</h1>
        {children}
      </main>
    </div>
  );
}

export function AdminEmployeesPage() {
  const [employees, setEmployees] = useState<EmployeeProfile[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [teams, setTeams] = useState<Array<{ id: string; name: string; owner: string; members: string[] }>>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"active" | "inactive" | "all">("all");
  const [draft, setDraft] = useState<EmployeeDraft>(blankEmployee);
  const [editingId, setEditingId] = useState<string>();
  const [showForm, setShowForm] = useState(false);
  const [teamName, setTeamName] = useState("");
  const [selectedTeam, setSelectedTeam] = useState("");
  const [memberId, setMemberId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function loadAll() {
    setLoading(true);
    setError("");
    try {
      const [employeeResult, userResult, teamResult] = await Promise.all([
        getEmployees({ status: "all" }),
        getAdminUsers(),
        getTeams(),
      ]);
      const representedAccountIds = new Set(
        employeeResult.employees.flatMap((employee) => employee.account ? [employee.account.id] : []),
      );
      const representedEmails = new Set(
        employeeResult.employees.map((employee) => employee.email.toLowerCase()),
      );
      const query = search.trim().toLowerCase();
      const profileRows = employeeResult.employees.filter((employee) => {
        const status = employee.status ?? "active";
        const matchesStatus = statusFilter === "all" || status === statusFilter;
        const matchesSearch = !query || [
          employee.fullName,
          employee.email,
          employee.designation ?? "",
        ].some((value) => value.toLowerCase().includes(query));
        return matchesStatus && matchesSearch;
      });
      const accountRows: EmployeeProfile[] = userResult.users
        .filter((user) => {
          const represented = representedAccountIds.has(user.id) ||
            representedEmails.has(user.email.toLowerCase());
          const status = user.isActive ? "active" : "inactive";
          const matchesStatus = statusFilter === "all" || status === statusFilter;
          const matchesSearch = !query ||
            user.fullName.toLowerCase().includes(query) ||
            user.email.toLowerCase().includes(query);
          return !represented && matchesStatus && matchesSearch;
        })
        .map((user) => ({
          id: `account:${user.id}`,
          source: "account",
          fullName: user.fullName,
          email: user.email,
          status: user.isActive ? "active" : "inactive",
          account: {
            id: user.id,
            fullName: user.fullName,
            email: user.email,
            isActive: user.isActive,
          },
        }));
      setEmployees(
        [...profileRows, ...accountRows].sort((left, right) =>
          left.fullName.localeCompare(right.fullName),
        ),
      );
      setUsers(userResult.users);
      setTeams(teamResult.teams);
      if (!selectedTeam && teamResult.teams[0]) setSelectedTeam(teamResult.teams[0].id);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load employee records.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, [statusFilter]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadAll(); }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  function editEmployee(employee?: EmployeeProfile) {
    setShowForm(true);
    setEditingId(employee && employee.source !== "account" ? employee.id : undefined);
    setDraft(employee ? {
      fullName: employee.fullName,
      email: employee.email,
      department: employee.department ?? "",
      designation: employee.designation ?? "",
      status: employee.status ?? "active",
      user: employee.account?.id ?? "",
    } : blankEmployee);
    setError("");
    setMessage("");
  }

  async function saveRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    let addedToTeam = false;
    try {
      let employeeId = editingId;
      let teamNameForMessage = "";
      if (draft.user) {
        const team = teams.find((item) => item.id === selectedTeam);
        if (!team) throw new Error("Create or select a team before linking this account.");
        teamNameForMessage = team.name;

        if (!team.members.includes(draft.user)) {
          const result = await updateTeamMember(selectedTeam, draft.user, "add");
          setTeams((current) => current.map((item) => item.id === result.team.id ? result.team : item));
          addedToTeam = true;
        }

        if (!employeeId) {
          const { employees: visibleEmployees } = await getEmployees({ status: "all" });
          const email = draft.email.trim().toLowerCase();
          employeeId = visibleEmployees.find((employee) =>
            employee.account?.id === draft.user ||
            (!employee.account && employee.email.trim().toLowerCase() === email)
          )?.id;
        }
      }

      const updatingExisting = Boolean(employeeId);
      await saveEmployee({
        ...draft,
        user: draft.user || null,
      }, employeeId);
      setShowForm(false);
      setEditingId(undefined);
      setDraft(blankEmployee);
      await loadAll();
      setMessage(draft.user && teamNameForMessage
        ? `Employee saved and linked to ${teamNameForMessage}; this account can now be assigned team tasks.`
        : updatingExisting ? "Employee record updated." : "Employee record created.");
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : "Could not save this employee.";
      setError(addedToTeam
        ? `The account was added to the team, but its employee profile could not be saved: ${message}`
        : message);
    } finally {
      setSaving(false);
    }
  }

  async function deleteRecord(employee: EmployeeProfile) {
    if (!window.confirm(`Delete or deactivate ${employee.fullName}?`)) return;
    setError("");
    try {
      const result = await removeEmployee(employee.id);
      setMessage(result.message);
      await loadAll();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not remove this employee.");
    }
  }

  async function addTeam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    try {
      const result = await createTeam(teamName);
      setTeams((current) => [...current, result.team]);
      setSelectedTeam(result.team.id);
      setTeamName("");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not create team.");
    }
  }

  async function changeMembership(action: "add" | "remove", userId: string) {
    if (!selectedTeam) return;
    setError("");
    try {
      const result = await updateTeamMember(selectedTeam, userId, action);
      setTeams((current) => current.map((team) => team.id === result.team.id ? result.team : team));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not update team membership.");
    }
  }

  const activeUsers = users.filter((user) => user.isActive && user.email.toLowerCase() === draft.email.trim().toLowerCase());
  const currentTeam = teams.find((team) => team.id === selectedTeam);

  return (
    <AdminLayout title="Employees and teams">
      <p className="text-sm text-slate-600">Employee records are separate from sign-in accounts. Only active accounts with matching email addresses can be linked or assigned.</p>
      {error && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{error}</p>}
      {message && <p role="status" className="rounded-xl border border-teal-100 bg-teal-50 p-3 text-sm text-teal-900">{message}</p>}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(320px,.7fr)]">
        <Card>
          <CardHeader className="flex-row items-center justify-between gap-4">
            <CardTitle>Employee directory</CardTitle>
            <Button size="sm" onClick={() => editEmployee()}><Plus size={15} /> Add employee</Button>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
              <Input aria-label="Search employees" placeholder="Search name, email, or designation" value={search} onChange={(event) => setSearch(event.currentTarget.value)} />
              <select aria-label="Filter employee status" value={statusFilter} onChange={(event) => setStatusFilter(event.currentTarget.value as typeof statusFilter)} className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm">
                <option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option>
              </select>
            </div>
            {showForm ? (
              <form className="space-y-3 rounded-xl border border-slate-200 p-4" onSubmit={saveRecord}>
                <h2 className="font-semibold">{editingId ? "Edit employee" : "Add employee"}</h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1"><Label htmlFor="employee-name">Name</Label><Input id="employee-name" value={draft.fullName} onChange={(event) => setDraft({ ...draft, fullName: event.currentTarget.value })} required maxLength={100} /></div>
                  <div className="space-y-1"><Label htmlFor="employee-email">Email</Label><Input id="employee-email" type="email" value={draft.email} onChange={(event) => setDraft({ ...draft, email: event.currentTarget.value, user: "" })} required maxLength={254} /></div>
                  <div className="space-y-1"><Label htmlFor="employee-department">Department</Label><Input id="employee-department" value={draft.department} onChange={(event) => setDraft({ ...draft, department: event.currentTarget.value })} required maxLength={100} /></div>
                  <div className="space-y-1"><Label htmlFor="employee-designation">Designation</Label><Input id="employee-designation" value={draft.designation} onChange={(event) => setDraft({ ...draft, designation: event.currentTarget.value })} required maxLength={100} /></div>
                  <div className="space-y-1"><Label htmlFor="employee-status">Status</Label><select id="employee-status" value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.currentTarget.value as EmployeeDraft["status"] })} className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"><option value="active">Active</option><option value="inactive">Inactive</option></select></div>
                  <div className="space-y-1"><Label htmlFor="employee-account">Linked account (optional)</Label><select id="employee-account" value={draft.user} onChange={(event) => setDraft({ ...draft, user: event.currentTarget.value })} className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"><option value="">Not linked</option>{activeUsers.map((user) => <option value={user.id} key={user.id}>{user.fullName} · {user.email}</option>)}</select></div>
                </div>
                <div className="flex gap-2"><Button type="submit" disabled={saving}><Save size={15} />{saving ? "Saving…" : "Save employee"}</Button><Button type="button" variant="outline" onClick={() => editEmployee()} disabled={saving}><X size={15} /> Cancel</Button></div>
              </form>
            ) : null}
            {loading ? <p className="py-5 text-center text-sm text-slate-500">Loading employees…</p> : employees.length === 0 ? <p className="py-5 text-center text-sm text-slate-500">No employee records match this search.</p> : (
              <ul className="divide-y divide-slate-100">
                {employees.map((employee) => (
                  <li key={employee.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0"><p className="font-medium text-slate-900">{employee.fullName}</p><p className="text-sm text-slate-500">{employee.email}{employee.designation || employee.department ? ` · ${employee.designation ?? ""} · ${employee.department ?? ""}` : ""}</p><p className="text-xs text-slate-500">{employee.source === "account" ? `${employee.status} · Account only; no employee profile yet` : `${employee.status} · ${employee.account ? `Linked to ${employee.account.email}` : "No linked account"}`}</p></div>
                    <div className="flex gap-2">{employee.source === "account" ? <Button size="sm" variant="outline" onClick={() => editEmployee(employee)}>Create profile</Button> : <><Button size="sm" variant="outline" onClick={() => editEmployee(employee)}>Edit</Button><Button size="sm" variant="outline" aria-label={`Delete ${employee.fullName}`} onClick={() => void deleteRecord(employee)}><Trash2 size={14} /></Button></>}</div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><Users size={18} /> Team access</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <form className="flex gap-2" onSubmit={addTeam}><Input aria-label="New team name" placeholder="Team name" value={teamName} onChange={(event) => setTeamName(event.currentTarget.value)} required maxLength={100} /><Button type="submit" aria-label="Create team"><Plus size={16} /></Button></form>
              {teams.length > 0 ? (
                <>
                  <select aria-label="Select team" value={selectedTeam} onChange={(event) => setSelectedTeam(event.currentTarget.value)} className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm">{teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</select>
                  <div className="flex gap-2"><select aria-label="Choose account to add" value={memberId} onChange={(event) => setMemberId(event.currentTarget.value)} className="h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-sm"><option value="">Add an account…</option>{users.filter((user) => user.isActive && !currentTeam?.members.includes(user.id)).map((user) => <option key={user.id} value={user.id}>{user.fullName} · {user.email}</option>)}</select><Button type="button" disabled={!memberId} onClick={() => { void changeMembership("add", memberId); setMemberId(""); }}>Add</Button></div>
                  <ul className="space-y-2">{currentTeam?.members.map((userId) => { const user = users.find((item) => item.id === userId); return <li key={userId} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm"><span>{user?.fullName ?? "Account"} {currentTeam.owner === userId && <span className="text-xs text-slate-500">(owner)</span>}</span><Button variant="ghost" size="sm" disabled={currentTeam.owner === userId} aria-label={`Remove ${user?.fullName ?? "member"}`} onClick={() => void changeMembership("remove", userId)}><X size={14} /></Button></li>; })}</ul>
                </>
              ) : <p className="text-sm text-slate-500">Create a team before adding members.</p>}
            </CardContent>
          </Card>
          <Card className="bg-teal-50/60 shadow-none">
            <CardContent className="flex gap-3 p-5"><Shield className="mt-0.5 shrink-0 text-teal-700" size={18} /><p className="text-sm leading-6 text-slate-600">Saving an employee linked to an account adds it to the selected team. Regular users see tasks they created or are assigned to; admins can manage tasks within teams they belong to.</p></CardContent>
          </Card>
        </div>
      </div>
    </AdminLayout>
  );
}

export function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const currentUserId = getSession()?.id;

  useEffect(() => {
    getAdminUsers().then(({ users: results }) => setUsers(results))
      .catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : "Could not load accounts."))
      .finally(() => setLoading(false));
  }, []);

  async function changeRole(user: AdminUser, role: "user" | "admin") {
    setError("");
    try {
      const result = await updateAdminUserRole(user.id, role);
      setUsers((current) => current.map((item) => item.id === user.id ? result.user : item));
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : "Could not update role."); }
  }

  async function toggleStatus(user: AdminUser) {
    setError("");
    try {
      const result = await updateAdminUserStatus(user.id, !user.isActive);
      setUsers((current) => current.map((item) => item.id === user.id ? result.user : item));
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : "Could not update account status."); }
  }

  return (
    <AdminLayout title="User accounts">
      <Card><CardHeader><CardTitle>Account access</CardTitle><p className="text-sm text-slate-500">New registrations receive the regular user role. Role and account status changes apply immediately to API authorization.</p></CardHeader><CardContent>
        {error && <p role="alert" className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{error}</p>}
        {loading ? <p className="py-6 text-center text-sm text-slate-500">Loading accounts…</p> : users.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">No accounts found.</p> : (
          <ul className="divide-y divide-slate-100">{users.map((user) => {
            const isSelf = user.id === currentUserId;
            return <li key={user.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-medium text-slate-900">{user.fullName}{isSelf ? " (you)" : ""}</p><p className="text-sm text-slate-500">{user.email}</p><p className="mt-1 text-xs text-slate-500">{user.role} · {user.isActive ? "Active" : "Disabled"}</p></div><div className="flex flex-wrap gap-2"><select aria-label={`Role for ${user.fullName}`} value={user.role} disabled={isSelf} onChange={(event) => void changeRole(user, event.currentTarget.value as "user" | "admin")} className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm disabled:opacity-50"><option value="user">User</option><option value="admin">Admin</option></select><Button size="sm" variant="outline" disabled={isSelf} onClick={() => void toggleStatus(user)}>{user.isActive ? "Disable" : "Enable"}</Button></div></li>;
          })}</ul>
        )}
      </CardContent></Card>
    </AdminLayout>
  );
}

export function AdminNotificationsPage() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [userId, setUserId] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    getAdminUsers()
      .then(({ users: results }) => {
        const activeUsers = results.filter((user) => user.isActive);
        setUsers(activeUsers);
        if (activeUsers[0]) setUserId(activeUsers[0].id);
      })
      .catch((requestError: unknown) => setError(
        requestError instanceof Error ? requestError.message : "Could not load accounts.",
      ))
      .finally(() => setLoading(false));
  }, []);

  async function submitNotification(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setSending(true);
    try {
      await sendNotification(userId, message);
      setMessage("");
      setSuccess("Notification sent.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not send this notification.");
    } finally {
      setSending(false);
    }
  }

  return (
    <AdminLayout title="Send a notification">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Bell size={18} /> Notify one account</CardTitle>
          <p className="text-sm text-slate-500">The recipient will see this message in the Notifications section of their dashboard.</p>
        </CardHeader>
        <CardContent>
          {error && <p role="alert" className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{error}</p>}
          {success && <p role="status" className="mb-4 rounded-lg bg-teal-50 p-3 text-sm text-teal-900">{success}</p>}
          {loading ? <p className="py-4 text-sm text-slate-500">Loading accounts…</p> : users.length === 0 ? (
            <p className="py-4 text-sm text-slate-500">There are no active accounts to notify.</p>
          ) : (
            <form className="max-w-2xl space-y-4" onSubmit={submitNotification}>
              <div className="space-y-2">
                <Label htmlFor="notification-recipient">Recipient</Label>
                <select
                  id="notification-recipient"
                  value={userId}
                  onChange={(event) => setUserId(event.currentTarget.value)}
                  required
                  className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"
                >
                  {users.map((user) => (
                    <option key={user.id} value={user.id}>{user.fullName} · {user.email}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="notification-message">Message</Label>
                <textarea
                  id="notification-message"
                  value={message}
                  onChange={(event) => setMessage(event.currentTarget.value)}
                  required
                  maxLength={500}
                  rows={4}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                />
                <p className="text-right text-xs text-slate-500">{message.length}/500</p>
              </div>
              <Button type="submit" disabled={sending || !userId}>
                <Send size={15} />{sending ? "Sending…" : "Send notification"}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </AdminLayout>
  );
}
