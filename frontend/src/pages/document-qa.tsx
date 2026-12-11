import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import {
  ArrowLeft,
  ExternalLink,
  FileText,
  FileUp,
  LoaderCircle,
  MessageSquareText,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Brand } from "../components/brand";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { getTeams } from "../lib/auth";
import {
  askDocumentQuestion,
  deleteIndexedFile,
  listIndexedFiles,
  uploadPdfForRag,
  type DocumentQaResponse,
  type RagFile,
} from "../lib/documentQaApi";

export function DocumentQaPage() {
  const [teams, setTeams] = useState<Array<{ id: string; name: string }>>([]);
  const [selectedTenantId, setSelectedTenantId] = useState("");
  const [files, setFiles] = useState<RagFile[]>([]);
  const [selectedDocumentId, setSelectedDocumentId] = useState("");
  const [loadingFiles, setLoadingFiles] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState("");
  const [uploadStatus, setUploadStatus] = useState("");

  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [qaError, setQaError] = useState("");
  const [qaResult, setQaResult] = useState<DocumentQaResponse | null>(null);

  useEffect(() => {
    let active = true;
    getTeams()
      .then(({ teams: availableTeams }) => {
        if (!active) return;
        setTeams(availableTeams);
        if (availableTeams.length > 0) {
          setSelectedTenantId((current) => current || availableTeams[0].id);
        }
      })
      .catch(() => {
        // Teams are optional in single-tenant setups; backend resolves the primary tenant.
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoadingFiles(true);
    setUploadError("");
    listIndexedFiles(selectedTenantId || undefined)
      .then((loadedFiles) => {
        if (!active) return;
        setFiles(loadedFiles);
        if (selectedDocumentId && !loadedFiles.some((file) => file.id === selectedDocumentId)) {
          setSelectedDocumentId("");
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setUploadError(error instanceof Error ? error.message : "Could not load indexed documents.");
        }
      })
      .finally(() => {
        if (active) setLoadingFiles(false);
      });
    return () => {
      active = false;
    };
  }, [selectedTenantId]);

  async function handleFileUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;

    if (file.type !== "application/pdf" || file.size > 10 * 1024 * 1024) {
      setUploadError("Choose a valid text-based PDF document up to 10 MB.");
      return;
    }

    setUploading(true);
    setUploadError("");
    setUploadStatus("");
    try {
      const response = await uploadPdfForRag(file, selectedTenantId || undefined);
      setFiles((current) => [response.file, ...current]);
      setSelectedDocumentId(response.file.id);
      setUploadStatus(
        `"${response.file.originalName}" uploaded and indexed (${response.indexing.totalChunks} chunks).`,
      );
    } catch (error: unknown) {
      setUploadError(error instanceof Error ? error.message : "Could not upload and index this PDF.");
    } finally {
      setUploading(false);
    }
  }

  async function handleDeleteFile(file: RagFile) {
    if (!window.confirm(`Delete "${file.originalName}" and its Pinecone vectors?`)) return;
    setDeletingId(file.id);
    setUploadError("");
    setUploadStatus("");
    try {
      await deleteIndexedFile(file.id);
      setFiles((current) => current.filter((item) => item.id !== file.id));
      if (selectedDocumentId === file.id) {
        setSelectedDocumentId("");
      }
      setUploadStatus(`Deleted "${file.originalName}" and removed its vectors.`);
    } catch (error: unknown) {
      setUploadError(error instanceof Error ? error.message : "Could not delete this document.");
    } finally {
      setDeletingId(null);
    }
  }

  async function handleAskQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = question.trim();
    if (!trimmed) {
      setQaError("Enter a question about your uploaded documents.");
      return;
    }

    setAsking(true);
    setQaError("");
    setQaResult(null);
    try {
      const response = await askDocumentQuestion({
        question: trimmed,
        documentId: selectedDocumentId || undefined,
        tenantId: selectedTenantId || undefined,
      });
      setQaResult(response);
    } catch (error: unknown) {
      setQaError(error instanceof Error ? error.message : "Could not answer your question.");
    } finally {
      setAsking(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f5f8f6]">
      <header className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5 sm:px-8">
        <Brand />
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link to="/ai/planner">AI planner</Link>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link to="/dashboard">
              <ArrowLeft size={15} /> Dashboard
            </Link>
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-5 pb-16 pt-6 sm:px-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="inline-flex items-center gap-2 text-sm font-semibold text-teal-700">
              <Sparkles size={16} /> Document Q&amp;A (RAG + Pinecone)
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">
              Ask questions on PDF attachments
            </h1>
            <p className="mt-2 text-slate-600">
              Upload PDF documents to index chunks in Pinecone and ask grounded questions isolated to your tenant.
            </p>
          </div>
          {teams.length > 1 && (
            <div className="min-w-[220px] space-y-1.5">
              <Label htmlFor="rag-tenant-select">Active tenant</Label>
              <select
                id="rag-tenant-select"
                value={selectedTenantId}
                onChange={(event) => setSelectedTenantId(event.currentTarget.value)}
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900"
              >
                {teams.map((team) => (
                  <option key={team.id} value={team.id}>
                    {team.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <Card className="border-white/80">
            <CardHeader className="flex-row items-start justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <FileText size={18} /> Tenant PDF documents
                </CardTitle>
                <CardDescription className="mt-1">
                  Only PDFs belonging to your authorized tenant are visible and searchable.
                </CardDescription>
              </div>
              <label className="inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-xl bg-teal-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-teal-800">
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  className="sr-only"
                  onChange={(event) => void handleFileUpload(event)}
                  disabled={uploading}
                />
                {uploading ? <LoaderCircle className="animate-spin" size={15} /> : <FileUp size={15} />}
                {uploading ? "Indexing…" : "Upload PDF"}
              </label>
            </CardHeader>
            <CardContent className="space-y-4">
              {uploadError && (
                <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                  {uploadError}
                </p>
              )}
              {uploadStatus && (
                <p role="status" className="rounded-xl border border-teal-100 bg-teal-50 p-3 text-sm text-teal-900">
                  {uploadStatus}
                </p>
              )}

              {loadingFiles ? (
                <p className="py-6 text-center text-sm text-slate-500">Loading indexed documents…</p>
              ) : files.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500">
                  No PDF documents indexed for this tenant yet.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {files.map((file) => {
                    const isSelected = selectedDocumentId === file.id;
                    return (
                      <li key={file.id} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                        <button
                          type="button"
                          onClick={() => setSelectedDocumentId(isSelected ? "" : file.id)}
                          className={`min-w-0 flex-1 rounded-xl border p-3 text-left transition ${
                            isSelected
                              ? "border-teal-600 bg-teal-50/60"
                              : "border-transparent hover:border-slate-200 hover:bg-slate-50"
                          }`}
                        >
                          <p className="truncate text-sm font-semibold text-slate-900">{file.originalName}</p>
                          <p className="mt-1 text-xs text-slate-500">
                            {Math.ceil(file.size / 1024)} KB · {file.chunkCount} chunks ·{" "}
                            {new Date(file.createdAt).toLocaleDateString()}
                          </p>
                          <p className="mt-1 text-xs font-medium text-teal-700">
                            {isSelected ? "Selected for Q&A (click to search all)" : "Click to scope Q&A to this file"}
                          </p>
                        </button>
                        <div className="flex shrink-0 items-center gap-1.5 pt-1">
                          <a
                            href={file.url}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`Open ${file.originalName}`}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                          >
                            <ExternalLink size={14} />
                          </a>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            aria-label={`Delete ${file.originalName}`}
                            disabled={deletingId === file.id}
                            onClick={() => void handleDeleteFile(file)}
                          >
                            {deletingId === file.id ? (
                              <LoaderCircle className="animate-spin" size={14} />
                            ) : (
                              <Trash2 size={14} />
                            )}
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card className="border-white/80">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <MessageSquareText size={18} /> Ask a question
              </CardTitle>
              <CardDescription>
                {selectedDocumentId
                  ? `Searching inside "${files.find((item) => item.id === selectedDocumentId)?.originalName ?? "selected document"}".`
                  : "Searching across all uploaded PDFs in your authorized tenant."}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form className="space-y-4" onSubmit={(event) => void handleAskQuestion(event)}>
                <div className="space-y-2">
                  <Label htmlFor="rag-document-scope">Document scope</Label>
                  <select
                    id="rag-document-scope"
                    value={selectedDocumentId}
                    onChange={(event) => setSelectedDocumentId(event.currentTarget.value)}
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900"
                  >
                    <option value="">All tenant documents ({files.length})</option>
                    {files.map((file) => (
                      <option key={file.id} value={file.id}>
                        {file.originalName}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="rag-question">Your question</Label>
                  <Input
                    id="rag-question"
                    value={question}
                    onChange={(event) => setQuestion(event.currentTarget.value)}
                    placeholder="e.g., What are the key milestones and deliverables in this PDF?"
                    maxLength={2000}
                    required
                  />
                </div>

                <Button type="submit" disabled={asking || files.length === 0 || !question.trim()}>
                  {asking ? <LoaderCircle className="animate-spin" size={16} /> : <Sparkles size={16} />}
                  {asking ? "Searching & answering…" : "Ask AI"}
                </Button>
              </form>

              {qaError && (
                <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                  {qaError}
                </p>
              )}

              {qaResult && (
                <div className="space-y-3 rounded-xl border border-teal-100 bg-white p-4 shadow-sm">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-slate-900">AI Answer</h2>
                    <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-medium text-teal-800">
                      {qaResult.retrievedChunks} chunk{qaResult.retrievedChunks === 1 ? "" : "s"} retrieved
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap text-sm leading-6 text-slate-700">{qaResult.answer}</p>
                  {qaResult.sources.length > 0 && (
                    <div className="border-t border-slate-100 pt-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Sources</p>
                      <ul className="mt-1.5 space-y-1 text-xs text-slate-600">
                        {qaResult.sources.map((source, index) => (
                          <li key={`${source.documentId}-${source.chunkIndex}-${index}`}>
                            {source.filename} · chunk {source.chunkIndex}
                            {source.score !== null ? ` (similarity ${source.score})` : ""}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
