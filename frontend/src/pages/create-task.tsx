import { ArrowLeft, ArrowRight, CalendarDays, Check, ClipboardList, Flag, Sparkles } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Brand } from "../components/brand";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import {
  createTask,
  generateTaskDescription,
  getAssignableUsers,
  getTask,
  getTeams,
  getSession,
  updateTask,
  type AssignableUser,
  type UserTask,
} from "../lib/auth";

function localDateString() {
  const today = new Date();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${today.getFullYear()}-${month}-${day}`;
}

export function CreateTaskPage() {
  const { taskId } = useParams();
  const isEditing = Boolean(taskId);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiMessage, setAiMessage] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [priority, setPriority] = useState<UserTask["priority"]>("Medium");
  const [category, setCategory] = useState<UserTask["category"]>("work");
  const [status, setStatus] = useState<UserTask["status"]>("Pending");
  const [assignedTo, setAssignedTo] = useState("");
  const [teamId, setTeamId] = useState("");
  const [teams, setTeams] = useState<Array<{ id: string; name: string }>>([]);
  const [assignableUsers, setAssignableUsers] = useState<AssignableUser[]>([]);
  const [assigneeError, setAssigneeError] = useState("");
  const [selectedImages, setSelectedImages] = useState<File[]>([]);
  const [imagePreviews, setImagePreviews] = useState<string[]>([]);
  const [existingTask, setExistingTask] = useState<UserTask>();
  const existingDueDate = existingTask?.dueDate?.slice(0, 10) ?? "";
  const [loadingTask, setLoadingTask] = useState(isEditing);
  const session = getSession();
  const isAdmin = session?.role === "admin";
  const statusOnly = Boolean(isEditing && !isAdmin && existingTask?.createdByMe === false);
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    Promise.all([
      getTeams(),
      isEditing && taskId ? getTask(taskId) : Promise.resolve(undefined),
    ]).then(([teamResult, taskResult]) => {
      if (!active) return;
      setTeams(teamResult.teams);
      setTeamId(taskResult?.task.team ?? teamResult.teams[0]?.id ?? "");
      if (taskResult) {
        setExistingTask(taskResult.task);
        setTitle(taskResult.task.title);
        setDescription(taskResult.task.description);
        setDueDate(taskResult.task.dueDate?.slice(0, 10) ?? "");
        setPriority(taskResult.task.priority);
        setCategory(taskResult.task.category);
        setStatus(taskResult.task.status);
        setAssignedTo(taskResult.task.assignee?.id ?? "");
      }
    }).catch((error: unknown) => {
      if (active) setMessage(error instanceof Error ? error.message : "Could not load the task form.");
    }).finally(() => {
      if (active) setLoadingTask(false);
    });
    return () => {
      active = false;
    };
  }, [isEditing, taskId]);

  useEffect(() => {
    let active = true;
    if (!isAdmin) {
      setAssignableUsers([]);
      return;
    }
    if (!teamId) return;
    getAssignableUsers(teamId)
      .then(({ users }) => { if (active) setAssignableUsers(users); })
      .catch((error: unknown) => {
        if (active) setAssigneeError(error instanceof Error ? error.message : "Could not load employees.");
      });
    return () => { active = false; };
  }, [isAdmin, teamId]);

  useEffect(() => {
    const urls = selectedImages.map((image) => URL.createObjectURL(image));
    setImagePreviews(urls);
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, [selectedImages]);

  async function handleGenerateDraft() {
    setAiBusy(true);
    setAiMessage("");
    try {
      const draft = await generateTaskDescription(title, aiPrompt);
      setDescription(draft.description);
    } catch (error) {
      setAiMessage(error instanceof Error ? error.message : "Could not generate a task draft. Please try again.");
    } finally {
      setAiBusy(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const today = localDateString();
    if (!statusOnly && dueDate && dueDate < today && dueDate !== existingDueDate) {
      setMessage("Choose today or a future due date.");
      return;
    }
    const supportedTypes = ["image/jpeg", "image/png", "image/webp"];
    if (selectedImages.length > 5) {
      setMessage("Choose up to 5 images.");
      return;
    }
    if (selectedImages.some((image) => !supportedTypes.includes(image.type))) {
      setMessage("Choose JPEG, PNG, or WEBP images.");
      return;
    }
    if (selectedImages.some((image) => image.size > 5 * 1024 * 1024)) {
      setMessage("Each image must be 5 MB or smaller.");
      return;
    }

    setBusy(true);
    setMessage("");

    try {
      if (isEditing && taskId) {
        if (statusOnly) {
          await updateTask(taskId, { status });
        } else {
          await updateTask(taskId, {
            title,
            description,
            dueDate: dueDate || null,
            priority,
            category,
            ...(isAdmin ? { assignedTo: assignedTo || null } : {}),
            status,
          });
        }
      } else {
        await createTask({
          title,
          description,
          dueDate: dueDate || undefined,
          assignedTo: isAdmin ? assignedTo || undefined : undefined,
          priority,
          category,
          team: teamId || undefined,
          images: selectedImages,
        });
      }
      navigate("/dashboard");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Task creation failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f5f8f6]">
      <header className="mx-auto flex w-full max-w-7xl items-center justify-between px-5 py-5 sm:px-8 lg:px-12">
        <Brand />
        <div className="flex items-center gap-3">
          {session && (
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full bg-teal-100 text-sm font-semibold text-teal-800">
                {session.profilePhotoUrl ? (
                  <img
                    src={session.profilePhotoUrl}
                    alt={`${session.fullName}'s profile`}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  session.fullName.slice(0, 1).toUpperCase()
                )}
              </span>
              <span className="hidden text-sm font-medium text-slate-700 sm:inline">{session.fullName}</span>
            </div>
          )}
          <Button variant="outline" size="sm" asChild>
            <Link to="/dashboard"><ArrowLeft size={15} aria-hidden="true" /> Dashboard</Link>
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-5 pb-16 pt-6 sm:px-8 sm:pt-10 lg:px-12">
        <div className="mx-auto max-w-5xl">
          <div className="mb-8 max-w-2xl">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-teal-100 bg-white px-3 py-1.5 text-xs font-semibold text-teal-800">
              <ClipboardList size={14} aria-hidden="true" />
              A plan that works for you
            </div>
            <h1 className="text-3xl font-semibold tracking-[-0.04em] text-slate-950 sm:text-4xl">
              {statusOnly ? "Update task status" : isEditing ? "Edit task" : "Create a task"}
            </h1>
            <p className="mt-3 text-base leading-7 text-slate-600">
              Turn a good intention into one clear next step. Keep it simple, and make it yours.
            </p>
          </div>

          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
            <Card className="border-white/80 shadow-[0_24px_70px_-45px_rgba(15,86,79,0.28)]">
              <CardHeader className="border-b border-slate-100 px-6 py-5 sm:px-8">
                <CardTitle className="text-lg">Task details</CardTitle>
                <CardDescription>Add a title and choose when you’d like to work on it.</CardDescription>
              </CardHeader>
              <CardContent className="px-6 py-6 sm:px-8 sm:py-8">
                {loadingTask ? <p className="py-8 text-center text-sm text-slate-500">Loading task…</p> : (
                <form
                  className="space-y-5"
                  onSubmit={handleSubmit}
                  onReset={() => {
                    setMessage("");
                    setSelectedImages([]);
                    setAssignedTo("");
                    setTitle("");
                    setDescription("");
                    setDueDate("");
                  }}
                >
                  {statusOnly ? (
                    <div className="space-y-2">
                      <Label htmlFor="task-status">Task status</Label>
                      <select id="task-status" value={status} onChange={(event) => setStatus(event.currentTarget.value as UserTask["status"])} className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm">
                        <option value="Pending">Pending</option>
                        <option value="In Progress">In Progress</option>
                        <option value="Completed">Completed</option>
                      </select>
                    </div>
                  ) : (
                    <>
                  <div className="space-y-2">
                    <Label htmlFor="task-title">Task title</Label>
                    <Input
                      id="task-title"
                      name="title"
                      placeholder="e.g. Take a short walk after lunch"
                      value={title}
                      onChange={(event) => setTitle(event.currentTarget.value)}
                      minLength={3}
                      maxLength={120}
                      required
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="task-description">Description</Label>
                    <textarea
                      id="task-description"
                      name="description"
                      rows={4}
                      placeholder="Add a few details to help you get started..."
                      value={description}
                      onChange={(event) => setDescription(event.currentTarget.value)}
                      minLength={10}
                      maxLength={1000}
                      required
                      className="flex w-full resize-y rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-teal-600 focus:ring-4 focus:ring-teal-600/10"
                    />
                  </div>

                  <div className="space-y-3 rounded-xl border border-teal-100 bg-teal-50/60 p-4">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                      <Sparkles size={16} className="text-teal-700" aria-hidden="true" />
                      Draft with Gemini
                    </div>
                    <Label htmlFor="task-idea">Notes for Gemini</Label>
                    <textarea
                      id="task-idea"
                      value={aiPrompt}
                      onChange={(event) => setAiPrompt(event.currentTarget.value)}
                      maxLength={2000}
                      rows={2}
                      placeholder="Add context that Gemini can use to write a concise description..."
                      className="flex w-full resize-y rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-teal-600 focus:ring-4 focus:ring-teal-600/10"
                    />
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-xs text-slate-500">Gemini uses the task title and your notes. Review and edit the result before saving.</p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={aiBusy || !title.trim() || !aiPrompt.trim()}
                        onClick={handleGenerateDraft}
                      >
                        <Sparkles size={14} aria-hidden="true" />
                        {aiBusy ? "Drafting..." : "Generate draft"}
                      </Button>
                    </div>
                    {aiMessage && <p role="alert" className="text-sm text-amber-700">{aiMessage}</p>}
                  </div>

                  <div className="grid gap-5 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="task-date">Due date <span className="font-normal text-slate-400">(optional)</span></Label>
                      <div className="relative">
                        <CalendarDays size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                        <Input id="task-date" name="dueDate" type="date" min={isEditing && existingDueDate && existingDueDate < localDateString() ? undefined : localDateString()} value={dueDate} onChange={(event) => setDueDate(event.currentTarget.value)} className="pl-10" />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="task-priority">Priority</Label>
                      <div className="relative">
                        <Flag size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                        <select
                          id="task-priority"
                          name="priority"
                          value={priority}
                          onChange={(event) => setPriority(event.currentTarget.value as UserTask["priority"])}
                          className="h-11 w-full appearance-none rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 text-sm text-slate-900 shadow-sm outline-none transition focus:border-teal-600 focus:ring-4 focus:ring-teal-600/10"
                        >
                          <option value="Low">Low</option>
                          <option value="Medium">Medium</option>
                          <option value="High">High</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="task-category">Category</Label>
                    <select
                      id="task-category"
                      name="category"
                      value={category}
                      onChange={(event) => setCategory(event.currentTarget.value as UserTask["category"])}
                      className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 shadow-sm outline-none transition focus:border-teal-600 focus:ring-4 focus:ring-teal-600/10"
                    >
                      <option value="wellbeing">Personal wellbeing</option>
                      <option value="work">Work</option>
                      <option value="personal">Personal</option>
                      <option value="other">Other</option>
                    </select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="task-team">Team</Label>
                    <select id="task-team" value={teamId} onChange={(event) => setTeamId(event.currentTarget.value)} required className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm">
                      {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
                    </select>
                  </div>

                  {isAdmin && (
                  <div className="space-y-2">
                    <Label htmlFor="task-assignee">Assign to employee <span className="font-normal text-slate-400">(optional)</span></Label>
                    <select
                      id="task-assignee"
                      name="assignedTo"
                      value={assignedTo}
                      onChange={(event) => setAssignedTo(event.currentTarget.value)}
                      className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 shadow-sm outline-none transition focus:border-teal-600 focus:ring-4 focus:ring-teal-600/10"
                    >
                      <option value="">Unassigned</option>
                      {assignableUsers.map((employee) => (
                        <option key={employee.id} value={employee.id}>{employee.fullName}</option>
                      ))}
                    </select>
                    {assigneeError ? (
                      <p role="alert" className="text-xs text-amber-700">{assigneeError}</p>
                    ) : (
                      <p className="text-xs text-slate-500">Choose an active employee in this team, or leave this unassigned.</p>
                    )}
                  </div>
                  )}

                  {!isEditing && <div className="space-y-2">
                    <Label htmlFor="task-images">
                      Images <span className="font-normal text-slate-400">(optional)</span>
                    </Label>
                    <Input
                      id="task-images"
                      name="images"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      onChange={(event) => {
                        setSelectedImages(Array.from(event.currentTarget.files ?? []));
                        setMessage("");
                      }}
                      className="h-auto cursor-pointer py-2.5 file:mr-3 file:rounded-lg file:border-0 file:bg-teal-50 file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-teal-800"
                    />
                    <p className="text-xs text-slate-500">
                      Up to 5 JPEG, PNG, or WEBP images; each up to 5 MB.
                    </p>
                    {selectedImages.length > 0 && (
                      <ul className="space-y-1 text-sm text-slate-600">
                        {selectedImages.map((image, index) => (
                          <li key={`${image.name}-${image.lastModified}`} className="flex items-center gap-3">
                            {imagePreviews[index] && <img src={imagePreviews[index]} alt={`Preview of ${image.name}`} className="h-12 w-12 rounded-lg object-cover" />}
                            <span className="truncate">{image.name}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>}
                  {isEditing && <div className="space-y-2"><Label htmlFor="edit-task-status">Task status</Label><select id="edit-task-status" value={status} onChange={(event) => setStatus(event.currentTarget.value as UserTask["status"])} className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"><option value="Pending">Pending</option><option value="In Progress">In Progress</option><option value="Completed">Completed</option></select></div>}
                    </>
                  )}

                  {message && (
                    <p role="status" className="text-sm leading-5 text-amber-700">{message}</p>
                  )}

                  <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:justify-end">
                    {!isEditing && <Button variant="outline" type="reset">Clear form</Button>}
                    <Button type="submit" disabled={busy || loadingTask || (isAdmin && !teamId)}>
                      {busy ? "Saving task..." : isEditing ? "Save changes" : "Create task"} <ArrowRight size={16} aria-hidden="true" />
                    </Button>
                  </div>
                </form>
                )}
              </CardContent>
            </Card>

            <aside className="space-y-4">
              <Card className="border-teal-100 bg-[#edf7f3] p-5 shadow-none sm:p-6">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-teal-700">
                  <Sparkles size={19} aria-hidden="true" />
                </span>
                <h2 className="mt-4 font-semibold text-slate-950">Start with one small step</h2>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  A clear, manageable task is easier to begin. You can always add more detail later.
                </p>
              </Card>
              <Card className="p-5 shadow-none sm:p-6">
                <h2 className="text-sm font-semibold text-slate-900">A few helpful reminders</h2>
                <ul className="mt-4 space-y-3">
                  {["Keep your title specific", "Choose a realistic due date", "Progress over perfection"].map((item) => (
                    <li key={item} className="flex items-start gap-2.5 text-sm text-slate-600">
                      <Check size={16} className="mt-0.5 shrink-0 text-teal-700" aria-hidden="true" />
                      {item}
                    </li>
                  ))}
                </ul>
              </Card>
            </aside>
          </div>
        </div>
      </main>
    </div>
  );
}
