import { apiFetch } from "@/lib/api";

export type BookMateRole = "user" | "assistant";

export type BookMateMessage = {
  role: BookMateRole;
  content: string;
};

export type BookMateMode = "fast" | "balanced" | "accurate";

export type MortisResponse = {
  response: string;
  citations?: string[];
};

export type PersistedChatMessage = {
  id: string;
  role: BookMateRole;
  content: string;
  created_at: string;
};

const MORTIS_RESPONSE_PATH = "/mortis/response";
const BOOKMATE_CHAT_PATH = "/bookmate/chat";
const BOOKMATE_MODE_STORAGE_KEY = "bookmate_mode";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readNonEmptyString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}

export function isBookMateEndpointConfigured(): boolean {
  return true;
}

export function getBookMateMode(): BookMateMode {
  if (typeof window === "undefined") return "balanced";
  const raw = window.localStorage.getItem(BOOKMATE_MODE_STORAGE_KEY);
  if (raw === "fast" || raw === "balanced" || raw === "accurate") return raw;
  return "balanced";
}

export function setBookMateMode(mode: BookMateMode) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(BOOKMATE_MODE_STORAGE_KEY, mode);
}

async function parseErrorDetail(response: Response): Promise<string> {
  const text = (await response.text()).trim();
  if (!text) return "";

  try {
    const payload = JSON.parse(text) as unknown;
    if (isRecord(payload)) {
      const detail = readNonEmptyString(payload.detail);
      if (detail) return detail;
    }
  } catch {
    // Fall back to raw text.
  }

  return text;
}

function normalizeMortisResponse(data: unknown): MortisResponse {
  if (!isRecord(data)) {
    throw new Error("Invalid Book Mate response payload.");
  }

  const responseText = readNonEmptyString(data.response);
  if (!responseText) {
    throw new Error("Book Mate response is missing 'response'.");
  }

  const citations = Array.isArray(data.citations)
    ? data.citations.filter((value): value is string => typeof value === "string")
    : [];

  return {
    response: responseText,
    citations,
  };
}

export async function requestMortisResponse(
  msg: string,
  history: Array<{ role: "user" | "assistant"; content: string }> = [],
): Promise<MortisResponse> {
  const trimmed = msg.trim();
  if (!trimmed) {
    throw new Error("Prompt cannot be empty.");
  }

  const normalizedHistory = history
    .map((item) => ({ role: item.role, content: item.content.trim() }))
    .filter((item) => item.content.length > 0);

  const response = await apiFetch(MORTIS_RESPONSE_PATH, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ msg: trimmed, history: normalizedHistory }),
  });

  if (!response.ok) {
    const detail = await parseErrorDetail(response);
    throw new Error(detail || `Book Mate request failed (${response.status})`);
  }

  let data: unknown;
  try {
    data = (await response.json()) as unknown;
  } catch {
    throw new Error("Book Mate returned invalid JSON.");
  }

  return normalizeMortisResponse(data);
}

export async function requestBookMateProjectReply(
  projectId: string,
  message: string,
  mode: BookMateMode = "balanced",
): Promise<string> {
  const response = await apiFetch(BOOKMATE_CHAT_PATH, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      project_id: projectId,
      message: message.trim(),
      mode,
    }),
  });
  if (!response.ok) {
    const detail = await parseErrorDetail(response);
    throw new Error(detail || `Book Mate request failed (${response.status})`);
  }
  let data: unknown;
  try {
    data = (await response.json()) as unknown;
  } catch {
    throw new Error("Book Mate returned invalid JSON.");
  }
  const result = normalizeMortisResponse(data);
  return result.response;
}

export async function fetchProjectChatHistory(
  projectId: string,
  limit = 100,
): Promise<PersistedChatMessage[]> {
  const response = await apiFetch(
    `/bookmate/chat/history?project_id=${encodeURIComponent(projectId)}&limit=${limit}`,
    { cache: "no-store" },
  );
  if (!response.ok) {
    const detail = await parseErrorDetail(response);
    throw new Error(detail || `Book Mate history request failed (${response.status})`);
  }

  let data: unknown;
  try {
    data = (await response.json()) as unknown;
  } catch {
    throw new Error("Book Mate history returned invalid JSON.");
  }

  if (!isRecord(data) || !Array.isArray(data.messages)) {
    throw new Error("Invalid Book Mate history payload.");
  }

  return data.messages
    .filter((item): item is Record<string, unknown> => isRecord(item))
    .map((item) => {
      const role: BookMateRole = item.role === "assistant" ? "assistant" : "user";
      return {
        id: String(item.id ?? ""),
        role,
        content: typeof item.content === "string" ? item.content : "",
        created_at: typeof item.created_at === "string" ? item.created_at : "",
      };
    })
    .filter((item) => item.id && item.content);
}

export async function requestBookMateStatelessReply(prompt: string): Promise<string> {
  const result = await requestMortisResponse(prompt);
  return result.response;
}

export async function requestBookMateReply(messages: BookMateMessage[]): Promise<string> {
  const latestUserIndex = [...messages].map((message) => message.role).lastIndexOf("user");
  const latest = latestUserIndex >= 0 ? messages[latestUserIndex].content.trim() : "";
  if (!latest) {
    throw new Error("No user message to send.");
  }
  const result = await requestMortisResponse(latest);
  return result.response;
}
