import axios, { type InternalAxiosRequestConfig } from "axios";
import { expireSession, refreshAccessToken } from "./auth";

const TOKEN_KEY = "pulseworks.token";
const API_BASE_URL = (import.meta.env.VITE_API_URL ?? "").replace(/\/+$/, "");

export type RagFile = {
  id: string;
  filename: string;
  originalName: string;
  url: string;
  size: number;
  mimetype: string;
  uploaderId: string;
  tenantId: string;
  chunkCount: number;
  vectorDimension: number;
  createdAt: string;
};

export type UploadRagFileResponse = {
  message: string;
  file: RagFile;
  indexing: {
    totalChunks: number;
    totalEmbeddings: number;
    vectorDimension: number;
  };
};

export type DocumentQaSource = {
  documentId: string;
  filename: string;
  chunkIndex: number;
  score: number | null;
};

export type DocumentQaResponse = {
  answer: string;
  retrievedChunks: number;
  sources: DocumentQaSource[];
};

const apiClient = axios.create({
  baseURL: API_BASE_URL || undefined,
  withCredentials: true,
});

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  async (error: unknown) => {
    if (!axios.isAxiosError(error)) {
      return Promise.reject(error);
    }

    const originalConfig = error.config as (InternalAxiosRequestConfig & { _retried?: boolean }) | undefined;
    if (error.response?.status === 401 && originalConfig && !originalConfig._retried) {
      originalConfig._retried = true;
      const nextToken = await refreshAccessToken();
      if (nextToken) {
        originalConfig.headers.Authorization = `Bearer ${nextToken}`;
        return apiClient.request(originalConfig);
      }
      expireSession();
    }

    const serverMessage = (error.response?.data as { message?: string } | undefined)?.message;
    if (serverMessage) {
      return Promise.reject(new Error(serverMessage));
    }
    if (!error.response) {
      return Promise.reject(new Error("Can't reach the API server. Please make sure the backend is running."));
    }
    return Promise.reject(new Error(`Request failed (HTTP ${error.response.status}).`));
  },
);

export async function listIndexedFiles(tenantId?: string): Promise<RagFile[]> {
  const response = await apiClient.get<{ files: RagFile[] }>("/api/files", {
    params: tenantId ? { tenantId } : undefined,
  });
  return response.data.files;
}

export async function uploadPdfForRag(file: File, tenantId?: string): Promise<UploadRagFileResponse> {
  const formData = new FormData();
  formData.append("file", file);
  if (tenantId) {
    formData.append("tenantId", tenantId);
  }
  const response = await apiClient.post<UploadRagFileResponse>("/api/files/upload", formData);
  return response.data;
}

export async function deleteIndexedFile(id: string): Promise<{ message: string }> {
  const response = await apiClient.delete<{ message: string }>(`/api/files/${encodeURIComponent(id)}`);
  return response.data;
}

export async function askDocumentQuestion(params: {
  question: string;
  documentId?: string;
  tenantId?: string;
}): Promise<DocumentQaResponse> {
  const payload: { question: string; documentId?: string; tenantId?: string } = {
    question: params.question,
  };
  if (params.documentId) payload.documentId = params.documentId;
  if (params.tenantId) payload.tenantId = params.tenantId;

  const response = await apiClient.post<DocumentQaResponse>("/api/document-qa/ask", payload);
  return response.data;
}
