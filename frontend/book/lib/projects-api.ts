import type { JSONContent } from "@tiptap/react";
import { apiFetch } from "@/lib/api";

export class ApiError extends Error {
  status: number;
  body: string;

  constructor(message: string, status: number, body: string) {
    super(message);
    this.status = status;
    this.body = body;
    this.name = "ApiError";
  }
}

export type ProjectRecord = {
  id: string;
  user_id: string;
  title: string;
  icon_key: string | null;
  content: JSONContent;
  word_count: number;
  page_size: string;
  status: string;
  version: number;
  is_deleted: boolean;
  created_at: string;
  updated_at: string;
  last_opened_at: string | null;
};

export type VersionRecord = {
  id: string;
  project_id: string;
  content: JSONContent;
  created_at: string;
};

export type ProjectIndexResult = {
  chunks_total: number;
  embedded_new: number;
  embedded_updated: number;
  deleted: number;
  memory_updated_at: string;
};

async function parseResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const body = await response.text();
    let message = body || `Request failed (${response.status})`;
    try {
      const parsed = JSON.parse(body) as { detail?: string };
      if (parsed.detail) {
        message = parsed.detail;
      }
    } catch {
      // Keep original body as message when non-JSON.
    }
    throw new ApiError(message, response.status, body);
  }
  return (await response.json()) as T;
}

export async function createProject(payload: {
  title: string;
  content: JSONContent;
  page_size: string;
}): Promise<ProjectRecord> {
  const response = await apiFetch("/projects", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseResponse<ProjectRecord>(response);
}

export async function listProjects(): Promise<ProjectRecord[]> {
  const response = await apiFetch("/projects", { cache: "no-store" });
  return parseResponse<ProjectRecord[]>(response);
}

export async function getProject(projectId: string): Promise<ProjectRecord> {
  const response = await apiFetch(`/projects/${projectId}`, { cache: "no-store" });
  return parseResponse<ProjectRecord>(response);
}

export async function patchProject(
  projectId: string,
  payload: Record<string, unknown>,
): Promise<ProjectRecord> {
  const response = await apiFetch(`/projects/${projectId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseResponse<ProjectRecord>(response);
}

export async function deleteProject(projectId: string): Promise<{ ok: boolean }> {
  const response = await apiFetch(`/projects/${projectId}`, {
    method: "DELETE",
  });
  return parseResponse<{ ok: boolean }>(response);
}

export async function createVersion(projectId: string, content?: JSONContent): Promise<VersionRecord> {
  const response = await apiFetch(`/projects/${projectId}/versions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content }),
  });
  return parseResponse<VersionRecord>(response);
}

export async function listVersions(projectId: string): Promise<VersionRecord[]> {
  const response = await apiFetch(`/projects/${projectId}/versions`, { cache: "no-store" });
  return parseResponse<VersionRecord[]>(response);
}

export async function restoreVersion(projectId: string, versionId: string): Promise<ProjectRecord> {
  const response = await apiFetch(`/projects/${projectId}/versions/${versionId}/restore`, {
    method: "POST",
  });
  const payload = await parseResponse<{ project: ProjectRecord }>(response);
  return payload.project;
}

export async function exportProjectDocx(projectId: string): Promise<Blob> {
  const response = await apiFetch(`/projects/${projectId}/export?format=docx`);
  if (!response.ok) {
    const body = await response.text();
    throw new ApiError(body || `Request failed (${response.status})`, response.status, body);
  }
  return response.blob();
}

export async function importProjectDocx(projectId: string, file: File): Promise<ProjectRecord> {
  const formData = new FormData();
  formData.append("file", file);
  const response = await apiFetch(`/projects/${projectId}/import`, {
    method: "POST",
    body: formData,
  });
  return parseResponse<ProjectRecord>(response);
}

export async function indexProject(projectId: string): Promise<ProjectIndexResult> {
  const response = await apiFetch(`/projects/${projectId}/index`, {
    method: "POST",
  });
  return parseResponse<ProjectIndexResult>(response);
}
