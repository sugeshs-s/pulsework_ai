import { io } from "socket.io-client";

export type UserRole = "user" | "admin";

export type LocalSession = {
  id?: string;
  email: string;
  fullName: string;
  profilePhotoUrl?: string | null;
  role: UserRole;
};

export type TaskStatus = "Pending" | "In Progress" | "Completed";

export type UserTask = {
  id: string;
  title: string;
  description: string;
  dueDate: string | null;
  priority: "Low" | "Medium" | "High";
  status: TaskStatus;
  category: "wellbeing" | "work" | "personal" | "other";
  team?: string;
  images: { url: string }[];
  createdAt: string;
  assignee?: { id: string; fullName: string };
  owner?: { fullName: string; email: string };
  createdByMe?: boolean;
};

export type AssignableUser = {
  id: string;
  fullName: string;
};

export type EmployeeProfile = {
  id: string;
  source?: "account";
  fullName: string;
  email: string;
  profilePhotoUrl?: string | null;
  department?: string;
  designation?: string;
  status?: "active" | "inactive";
  account?: { id: string; fullName: string; email: string; isActive: boolean } | null;
};

export type AdminUser = LocalSession & { id: string; isActive: boolean };
export type AppNotification = {
  id: string;
  message: string;
  readAt: string | null;
  taskId: string | null;
  createdAt: string;
};
export type UserUpload = {
  id: string;
  name: string;
  contentType: string;
  size: number;
  createdAt: string;
};

const SESSION_KEY = "pulseworks.session";
const TOKEN_KEY = "pulseworks.token";
const CSRF_KEY = "pulseworks.csrf";
const API_BASE_URL = (import.meta.env.VITE_API_URL ?? "").replace(/\/+$/, "");
let refreshInFlight: Promise<string | null> | null = null;

type AuthResponse = {
  token: string;
  csrfToken: string;
  user: LocalSession;
}

export function expireSession() {
  localStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(CSRF_KEY);
  window.dispatchEvent(new Event("pulsework:session-changed"));
  window.dispatchEvent(new Event("pulsework:session-expired"));
}

export async function refreshAccessToken(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    const csrfToken = localStorage.getItem(CSRF_KEY);
    if (!csrfToken) return null;
    let response: Response;
    try {
      response = await fetch(`${API_BASE_URL}/api/auth/refresh`, {
        method: "POST",
        headers: { "X-CSRF-Token": csrfToken },
        credentials: "include",
      });
    } catch {
      throw new Error("Can't reach the API server. Make sure MongoDB is running and start the app with `npm run dev`.");
    }
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) return null;
      throw new Error("Could not refresh your session. Please try again.");
    }
    const result = await response.json() as { token?: string; csrfToken?: string };
    if (!result.token || !result.csrfToken) return null;
    localStorage.setItem(TOKEN_KEY, result.token);
    localStorage.setItem(CSRF_KEY, result.csrfToken);
    return result.token;
  })().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

async function request<T>(
  path: string,
  body?: unknown,
  token?: string,
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE" = "POST",
): Promise<T> {
  const hasBody = body !== undefined;
  const isFormData = hasBody && body instanceof FormData;
  const send = (activeToken?: string) => fetch(`${API_BASE_URL}${path}`, {
    method,
    headers: {
      ...(hasBody && !isFormData ? { "Content-Type": "application/json" } : {}),
      ...(activeToken ? { Authorization: `Bearer ${activeToken}` } : {}),
    },
    body: !hasBody ? undefined : isFormData ? body : JSON.stringify(body),
    credentials: "include",
  });
  let response: Response;
  try {
    response = await send(token);
  } catch {
    throw new Error("Can't reach the API server. Make sure MongoDB is running and start the app with `npm run dev`.");
  }
  if (
    response.status === 401 &&
    token &&
    !["/api/auth/login", "/api/auth/register", "/api/auth/refresh"].includes(path)
  ) {
    const refreshedToken = await refreshAccessToken();
    if (refreshedToken) {
      try {
        response = await send(refreshedToken);
      } catch {
        throw new Error("Can't reach the API server. Make sure MongoDB is running and start the app with `npm run dev`.");
      }
    } else {
      expireSession();
    }
  }

  const responseText = await response.text();
  let result: (T & { message?: string }) | undefined;
  if (responseText) {
    try {
      result = JSON.parse(responseText) as T & { message?: string };
    } catch {
      if (response.ok) {
        throw new Error("The API server returned an invalid response. Check the API terminal for errors.");
      }
    }
  }

  if (!response.ok) {
    if (response.status === 401) {
      expireSession();
    }
    throw new Error(result?.message || `The API request failed (HTTP ${response.status}). Check that the API server is running.`);
  }

  if (!result) {
    throw new Error("The API returned an empty response. Check the API terminal for errors.");
  }

  return result;
}

function saveAuth(response: AuthResponse) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(response.user));
  localStorage.setItem(TOKEN_KEY, response.token);
  localStorage.setItem(CSRF_KEY, response.csrfToken);
  window.dispatchEvent(new Event("pulsework:session-changed"));
  return response.user;
}

export async function createAccount(fullName: string, email: string, password: string, profilePhoto?: File) {
  const formData = new FormData();
  formData.append("fullName", fullName);
  formData.append("email", email);
  formData.append("password", password);
  if (profilePhoto) formData.append("profilePhoto", profilePhoto);

  const response = await request<AuthResponse>("/api/auth/register", formData);
  return saveAuth(response);
}

export async function signIn(email: string, password: string) {
  const response = await request<AuthResponse>("/api/auth/login", { email, password });
  return saveAuth(response);
}

export async function getCurrentUser() {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Please log in to continue.");
  const response = await request<{ user: LocalSession }>("/api/auth/me", undefined, token, "GET");
  localStorage.setItem(SESSION_KEY, JSON.stringify(response.user));
  return response.user;
}

export async function updateProfilePhoto(profilePhoto: File) {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Please log in to update your profile photo.");
  const formData = new FormData();
  formData.append("profilePhoto", profilePhoto);
  const response = await request<{ user: LocalSession }>("/api/auth/profile-photo", formData, token, "PUT");
  localStorage.setItem(SESSION_KEY, JSON.stringify(response.user));
  return response.user;
}

export async function createTask(task: {
  title: string;
  description: string;
  dueDate?: string;
  assignedTo?: string;
  priority: UserTask["priority"];
  category: string;
  team?: string;
  subtasks?: string[];
  images?: File[];
}) {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Please log in to create a task.");

  const formData = new FormData();
  formData.append("title", task.title);
  formData.append("description", task.description);
  if (task.dueDate) formData.append("dueDate", task.dueDate);
  if (task.assignedTo) formData.append("assignedTo", task.assignedTo);
  if (task.team) formData.append("team", task.team);
  formData.append("priority", task.priority);
  formData.append("category", task.category);
  if (task.subtasks) formData.append("subtasks", JSON.stringify(task.subtasks));
  for (const image of task.images ?? []) {
    formData.append("images", image);
  }

  return request<{ task: { id: string } }>("/api/tasks", formData, token);
}

export async function generateTaskDescription(title: string, notes: string) {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Please log in to generate a task description.");
  return request<{ description: string }>(
    "/api/ai/task-description",
    { title, notes },
    token,
  );
}

export async function generateProjectPlan(input: {
  projectTitle: string;
  description: string;
  targetDate: string;
  syllabus?: File;
}) {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Please log in to generate a project plan.");
  const formData = new FormData();
  formData.append("projectTitle", input.projectTitle);
  formData.append("description", input.description);
  if (input.targetDate) formData.append("targetDate", input.targetDate);
  if (input.syllabus) formData.append("syllabus", input.syllabus);
  return request<{
    saved: false;
    plan: {
      projectTitle: string;
      tasks: Array<{
        title: string;
        description: string;
        priority: UserTask["priority"];
        dueDate: string;
        subtasks: string[];
      }>;
    };
  }>("/api/ai/project-plan", formData, token);
}

export async function updateTask(
  id: string,
  updates: Partial<{
    title: string;
    description: string;
    dueDate: string | null;
    assignedTo: string | null;
    priority: UserTask["priority"];
    category: UserTask["category"];
    status?: UserTask["status"];
  }>,
) {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Please log in to update a task.");
  return request<{ task: UserTask }>(
    `/api/tasks/${encodeURIComponent(id)}`,
    updates,
    token,
    "PATCH",
  );
}

export async function getTask(id: string) {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Please log in to view this task.");
  return request<{ task: UserTask }>(`/api/tasks/${encodeURIComponent(id)}`, undefined, token, "GET");
}

export async function deleteTask(id: string) {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Please log in to delete this task.");
  return request<{ message: string }>(`/api/tasks/${encodeURIComponent(id)}`, undefined, token, "DELETE");
}

export async function getTasks(scope: "mine" | "created" | "assigned" | "team" = "mine") {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Please log in to view your tasks.");
  return request<{ tasks: UserTask[] }>(`/api/tasks?scope=${scope}`, undefined, token, "GET");
}

export async function getAssignableUsers(teamId?: string) {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Please log in to view employees.");
  const query = teamId ? `?teamId=${encodeURIComponent(teamId)}` : "";
  return request<{ users: AssignableUser[] }>(`/api/assignable-users${query}`, undefined, token, "GET");
}

export async function getAdminTasks() {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Please log in to view tasks.");
  return request<{ tasks: UserTask[] }>("/api/admin/tasks", undefined, token, "GET");
}

export async function getAdminUsers() {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Please log in to manage employees.");
  return request<{ users: AdminUser[] }>("/api/admin/users", undefined, token, "GET");
}

export async function updateAdminUser(
  id: string,
  updates: { fullName: string; email: string },
) {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Please log in to manage employees.");
  return request<{ user: EmployeeProfile }>(
    `/api/admin/users/${encodeURIComponent(id)}`,
    updates,
    token,
    "PATCH",
  );
}

export async function updateAdminUserRole(id: string, role: UserRole) {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Please log in to manage accounts.");
  return request<{ user: AdminUser }>(`/api/admin/users/${encodeURIComponent(id)}/role`, { role }, token, "PATCH");
}

export async function updateAdminUserStatus(id: string, isActive: boolean) {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Please log in to manage accounts.");
  return request<{ user: AdminUser }>(`/api/admin/users/${encodeURIComponent(id)}/status`, { isActive }, token, "PATCH");
}

export async function getEmployees(filters: { q?: string; department?: string; status?: "active" | "inactive" | "all" } = {}) {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Please log in to view employees.");
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value) query.set(key, value);
  }
  return request<{ employees: EmployeeProfile[] }>(`/api/employees?${query}`, undefined, token, "GET");
}

export async function saveEmployee(
  employee: Partial<Pick<EmployeeProfile, "fullName" | "email" | "department" | "designation" | "status">> & { user?: string | null },
  id?: string,
) {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Please log in to manage employees.");
  return request<{ employee: EmployeeProfile }>(
    id ? `/api/employees/${encodeURIComponent(id)}` : "/api/employees",
    employee,
    token,
    id ? "PATCH" : "POST",
  );
}

export async function removeEmployee(id: string) {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Please log in to manage employees.");
  return request<{ message: string }>(`/api/employees/${encodeURIComponent(id)}`, undefined, token, "DELETE");
}

export async function getTeams() {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Please log in to view teams.");
  return request<{ teams: Array<{ id: string; name: string; owner: string; members: string[] }> }>("/api/teams", undefined, token, "GET");
}

export async function createTeam(name: string) {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Please log in to create a team.");
  return request<{ team: { id: string; name: string; owner: string; members: string[] } }>("/api/teams", { name }, token);
}

export async function updateTeamMember(teamId: string, userId: string, action: "add" | "remove") {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Please log in to manage team members.");
  return request<{ team: { id: string; name: string; owner: string; members: string[] } }>(
    `/api/teams/${encodeURIComponent(teamId)}/members`,
    { userId, action },
    token,
    "PATCH",
  );
}

export async function getNotifications() {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Please log in to view notifications.");
  return request<{ notifications: AppNotification[] }>("/api/notifications", undefined, token, "GET");
}

export function connectNotificationSocket() {
  return io(API_BASE_URL || undefined, {
    autoConnect: false,
    auth: (callback) => {
      const token = localStorage.getItem(TOKEN_KEY);
      callback(token ? { token } : {});
    },
  });
}

export async function markNotificationRead(id: string) {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Please log in to update notifications.");
  return request<{ notification: AppNotification }>(
    `/api/notifications/${encodeURIComponent(id)}/read`,
    {},
    token,
    "PATCH",
  );
}

export async function sendNotification(userId: string, message: string) {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Please log in to send notifications.");
  return request<{ notification: AppNotification }>(
    "/api/notifications",
    { userId, message },
    token,
  );
}

export async function getUploads() {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Please log in to view files.");
  return request<{ uploads: UserUpload[] }>("/api/uploads", undefined, token, "GET");
}

export async function uploadFile(file: File) {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Please log in to upload files.");
  const formData = new FormData();
  formData.append("file", file);
  return request<{ upload: UserUpload }>("/api/uploads", formData, token);
}

export async function deleteUpload(id: string) {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Please log in to delete files.");
  return request<{ message: string }>(`/api/uploads/${encodeURIComponent(id)}`, undefined, token, "DELETE");
}

export async function downloadUpload(id: string, originalName: string) {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Please log in to download files.");
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/api/uploads/${encodeURIComponent(id)}/download`, {
      headers: { Authorization: `Bearer ${token}` },
      credentials: "include",
    });
  } catch {
    throw new Error("Can't reach the API server. Please try again.");
  }
  if (!response.ok) {
    if (response.status === 401) {
      expireSession();
    }
    let message = `Could not download the file (HTTP ${response.status}).`;
    try {
      const body = await response.json() as { message?: string };
      message = body.message || message;
    } catch {}
    throw new Error(message);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = originalName;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export async function signOut() {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    await request<{ message: string }>("/api/auth/logout", undefined, token);
  }
  localStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(CSRF_KEY);
  window.dispatchEvent(new Event("pulsework:session-changed"));
}

export function getSession(): LocalSession | null {
  if (!localStorage.getItem(TOKEN_KEY)) return null;
  const value = localStorage.getItem(SESSION_KEY);
  if (!value) return null;

  try {
    const session = JSON.parse(value) as Partial<LocalSession>;
    if (typeof session.email !== "string" || typeof session.fullName !== "string") return null;
    return {
      ...session,
      email: session.email,
      fullName: session.fullName,
      role: session.role === "admin" ? "admin" : "user",
    };
  } catch {
    return null;
  }
}
