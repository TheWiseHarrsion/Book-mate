import { requireUser } from "@/lib/auth";

const BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";
export const API_ROOT = `${BASE_URL}/api`;

export async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  const user = requireUser();
  const headers = new Headers(init?.headers);
  headers.set("X-DEV-USER-ID", user.id);

  return fetch(`${API_ROOT}${path}`, {
    ...init,
    headers,
  });
}

export async function publicApiFetch(path: string, init?: RequestInit): Promise<Response> {
  return fetch(`${API_ROOT}${path}`, init);
}
