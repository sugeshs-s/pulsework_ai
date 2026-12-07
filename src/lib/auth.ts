export type UserRole = "user" | "admin";

export type LocalSession = {
  email: string;
  fullName: string;
  profilePhotoUrl?: string | null;
  role: UserRole;
};

export type UserTask = {
  id: string;
  title: string;
  description: string;
  dueDate: string | null;
  priority: "low" | "normal" | "high";
  category: "wellbeing" | "work" | "personal" | "other";
  images: { url: string }[];
  createdAt: string;
  assignee?: { id: string; fullName: string };
  owner?: { fullName: string; email: string };
};

export type AssignableUser = {
  id: string;
  fullName: string;
};

export type EmployeeProfile = {
  id: string;
  fullName: string;
  email: string;
  profilePhotoUrl?: string | null;
};

const SESSION_KEY = "pulseworks.session";
const TOKEN_KEY = "pulseworks.token";

type AuthResponse = {
  token: string;
  user: LocalSession;
}

async function request<T>(
  path: string,
  body?: unknown,
  token?: string,
  method: "GET" | "POST" | "PATCH" = "POST",
): Promise<T> {
  const hasBody = body !== undefined;
  const isFormData = hasBody && body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: {
        ...(hasBody && !isFormData ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: !hasBody ? undefined : isFormData ? body : JSON.stringify(body),
    });
  } catch {
    throw new Error("Can't reach the API server. Make sure MongoDB is running and start the app with `npm run dev`.");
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
      localStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(TOKEN_KEY);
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

export async function createTask(task: {
  title: string;
  description: string;
  dueDate?: string;
  assignedTo?: string;
  priority: string;
  category: string;
  images?: File[];
}) {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Please log in to create a task.");

  const formData = new FormData();
  formData.append("title", task.title);
  formData.append("description", task.description);
  if (task.dueDate) formData.append("dueDate", task.dueDate);
  if (task.assignedTo) formData.append("assignedTo", task.assignedTo);
  formData.append("priority", task.priority);
  formData.append("category", task.category);
  for (const image of task.images ?? []) {
    formData.append("images", image);
  }

  return request<{ task: { id: string } }>("/api/tasks", formData, token);
}

export async function generateTaskDraft(prompt: string) {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Please log in to generate a task draft.");
  return request<{ title: string; description: string }>(
    "/api/ai/task-draft",
    { prompt },
    token,
  );
}

export async function updateTask(
  id: string,
  updates: {
    title: string;
    description: string;
    dueDate: string | null;
    assignedTo: string | null;
    priority: UserTask["priority"];
    category: UserTask["category"];
  },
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

export async function getTasks() {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Please log in to view your tasks.");
  return request<{ tasks: UserTask[] }>("/api/tasks", undefined, token, "GET");
}

export async function getAssignableUsers() {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Please log in to view employees.");
  return request<{ users: AssignableUser[] }>("/api/assignable-users", undefined, token, "GET");
}

export async function getAdminTasks() {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Please log in to view tasks.");
  return request<{ tasks: UserTask[] }>("/api/admin/tasks", undefined, token, "GET");
}

export async function getAdminUsers() {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("Please log in to manage employees.");
  return request<{ users: EmployeeProfile[] }>("/api/admin/users", undefined, token, "GET");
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

export function signOut() {
  localStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(TOKEN_KEY);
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
