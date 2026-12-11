import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, Check, LoaderCircle, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import {
  createTask,
  generateProjectPlan,
  getAssignableUsers,
  getTeams,
  getSession,
  type AssignableUser,
  type UserTask,
} from "../lib/auth";
import { Brand } from "../components/brand";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";

type PlannedTask = {
  title: string;
  description: string;
  priority: UserTask["priority"];
  dueDate: string;
  subtasks: string[];
};

function plannedTaskKey(task: PlannedTask) {
  return JSON.stringify([
    task.title.trim().toLowerCase(),
    task.description.trim().toLowerCase(),
    task.dueDate,
    task.priority,
    task.subtasks.map((subtask) => subtask.trim().toLowerCase()),
  ]);
}

export function ProjectPlannerPage() {
  const session = getSession();
  const isAdmin = session?.role === "admin";
  const [projectTitle, setProjectTitle] = useState("");
  const [description, setDescription] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [syllabus, setSyllabus] = useState<File>();
  const [tasks, setTasks] = useState<PlannedTask[]>([]);
  const [selected, setSelected] = useState<boolean[]>([]);
  const [assignees, setAssignees] = useState<AssignableUser[]>([]);
  const [teams, setTeams] = useState<Array<{ id: string; name: string }>>([]);
  const [teamId, setTeamId] = useState("");
  const [assignments, setAssignments] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [savedTaskKeys, setSavedTaskKeys] = useState<Set<string>>(() => new Set());
  const saveInProgress = useRef(false);

  useEffect(() => {
    if (!isAdmin) return;
    getTeams().then(({ teams: availableTeams }) => {
      setTeams(availableTeams);
      if (availableTeams[0]) setTeamId(availableTeams[0].id);
    }).catch((requestError: unknown) => {
      setError(requestError instanceof Error ? requestError.message : "Could not load teams.");
    });
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin || !teamId) {
      setAssignees([]);
      return;
    }
    getAssignableUsers(teamId).then(({ users }) => setAssignees(users)).catch((requestError: unknown) => {
      setError(requestError instanceof Error ? requestError.message : "Could not load assignable employees.");
    });
  }, [isAdmin, teamId]);

  async function handleGenerate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (syllabus && (syllabus.type !== "application/pdf" || syllabus.size > 5 * 1024 * 1024)) {
      setError("Choose a text-based PDF up to 5 MB.");
      return;
    }
    setLoading(true);
    setError("");
    setMessage("");
    setTasks([]);
    try {
      const result = await generateProjectPlan({ projectTitle, description, targetDate, syllabus });
      setTasks(result.plan.tasks);
      setSelected(result.plan.tasks.map(() => true));
      setAssignments({});
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not generate the plan.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveSelected() {
    if (saveInProgress.current) return;
    const approved = tasks
      .map((task, index) => ({ task, index }))
      .filter(({ task, index }) => selected[index] && !savedTaskKeys.has(plannedTaskKey(task)));
    if (!approved.length) {
      setError(selected.some(Boolean) ? "The selected planned tasks have already been saved." : "Select at least one task to save.");
      return;
    }
    saveInProgress.current = true;
    setSaving(true);
    setError("");
    let saved = 0;
    const newlySavedKeys: string[] = [];
    const failures: string[] = [];
    for (const { task, index } of approved) {
      try {
        await createTask({
          title: task.title,
          description: task.description,
          priority: task.priority,
          category: "work",
          dueDate: task.dueDate,
          subtasks: task.subtasks,
          assignedTo: isAdmin ? assignments[index] : undefined,
          team: isAdmin ? teamId : undefined,
        });
        saved += 1;
        newlySavedKeys.push(plannedTaskKey(task));
      } catch (saveError) {
        failures.push(saveError instanceof Error ? saveError.message : `Could not save "${task.title}".`);
      }
    }
    setMessage(`${saved} of ${approved.length} approved tasks saved.`);
    if (failures.length) setError(failures[0]);
    setSavedTaskKeys((current) => new Set([...current, ...newlySavedKeys]));
    saveInProgress.current = false;
    setSaving(false);
  }

  return (
    <div className="min-h-screen bg-[#f5f8f6]">
      <header className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5 sm:px-8">
        <Brand />
        <Button variant="outline" size="sm" asChild><Link to="/dashboard"><ArrowLeft size={15} /> Dashboard</Link></Button>
      </header>
      <main className="mx-auto max-w-4xl space-y-6 px-5 pb-16 pt-6 sm:px-8">
        <div>
          <p className="inline-flex items-center gap-2 text-sm font-semibold text-teal-700"><Sparkles size={16} /> AI project planner</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Turn a brief into a plan</h1>
          <p className="mt-2 text-slate-600">Review and approve every task before anything is saved.</p>
        </div>
        <Card>
          <CardHeader><CardTitle>Project brief</CardTitle></CardHeader>
          <CardContent>
            <form className="space-y-4" onSubmit={handleGenerate}>
              <div className="space-y-2">
                <Label htmlFor="project-title">Project title</Label>
                <Input id="project-title" value={projectTitle} onChange={(event) => setProjectTitle(event.currentTarget.value)} maxLength={160} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="project-description">Description or notes</Label>
                <textarea id="project-description" value={description} onChange={(event) => setDescription(event.currentTarget.value)} maxLength={2000} rows={4} className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm focus-visible:outline-teal-700" />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="target-date">Target date (optional)</Label>
                  <Input id="target-date" type="date" value={targetDate} onChange={(event) => setTargetDate(event.currentTarget.value)} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="syllabus">Syllabus PDF (optional)</Label>
                  <Input id="syllabus" type="file" accept="application/pdf,.pdf" onChange={(event) => setSyllabus(event.currentTarget.files?.[0])} />
                </div>
              </div>
              {isAdmin && (
                <div className="space-y-2">
                  <Label htmlFor="plan-team">Team for approved tasks</Label>
                  <select id="plan-team" value={teamId} onChange={(event) => setTeamId(event.currentTarget.value)} required className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm">
                    {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
                  </select>
                </div>
              )}
              <Button type="submit" disabled={loading || saving || !projectTitle.trim()}>
                {loading ? <LoaderCircle className="animate-spin" size={16} /> : <Sparkles size={16} />}
                {loading ? "Drafting plan…" : "Generate draft plan"}
              </Button>
            </form>
          </CardContent>
        </Card>

        {error && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{error}</p>}
        {message && <p role="status" className="rounded-xl border border-teal-100 bg-teal-50 p-3 text-sm text-teal-900">{message}</p>}

        {tasks.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Review the draft</CardTitle>
              <p className="text-sm text-slate-500">Nothing has been saved. Select the tasks you approve.</p>
            </CardHeader>
            <CardContent className="space-y-4">
              {tasks.map((task, index) => (
                <article key={`${task.title}-${index}`} className="rounded-xl border border-slate-200 p-4">
                  <label className="flex items-start gap-3">
                    <input type="checkbox" checked={selected[index] ?? false} disabled={savedTaskKeys.has(plannedTaskKey(task))} onChange={(event) => setSelected((current) => current.map((value, i) => i === index ? event.currentTarget.checked : value))} className="mt-1 accent-teal-700" />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2 font-semibold text-slate-950">{task.title}<span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">{task.priority}</span>{savedTaskKeys.has(plannedTaskKey(task)) && <span className="rounded-full bg-teal-50 px-2 py-0.5 text-xs font-medium text-teal-700">Saved</span>}</span>
                      <span className="mt-1 block text-sm leading-6 text-slate-600">{task.description}</span>
                      <span className="mt-2 block text-xs text-slate-500">Due {task.dueDate}</span>
                    </span>
                  </label>
                  {task.subtasks.length > 0 && <ul className="ml-8 mt-3 list-disc space-y-1 text-sm text-slate-600">{task.subtasks.map((subtask) => <li key={subtask}>{subtask}</li>)}</ul>}
                  {isAdmin && selected[index] && (
                    <div className="ml-8 mt-3 space-y-2">
                      <Label htmlFor={`assignee-${index}`}>Assign to employee (optional)</Label>
                      <select id={`assignee-${index}`} value={assignments[index] ?? ""} onChange={(event) => setAssignments((current) => ({ ...current, [index]: event.currentTarget.value }))} className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm">
                        <option value="">Unassigned</option>
                        {assignees.map((assignee) => <option key={assignee.id} value={assignee.id}>{assignee.fullName}</option>)}
                      </select>
                    </div>
                  )}
                </article>
              ))}
              <Button onClick={handleSaveSelected} disabled={saving || !tasks.some((task, index) => selected[index] && !savedTaskKeys.has(plannedTaskKey(task)))}>
                <Check size={16} /> {saving ? "Saving approved tasks…" : "Save approved tasks"}
              </Button>
            </CardContent>
          </Card>
        )}
      </main>
    </div>
  );
}
